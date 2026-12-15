const express = require("express");
const mysql = require("mysql2");
const path = require("path");
const { execFile } = require("child_process");

const router = express.Router();

const AUDIT_REQUIREMENTS = {
  PASSM2: {
    specification: "AMS 2700 Method 2 Citric Acid Passivation",
    formDefinitionId: "9440-01",
  },
  FT1C1A: {
    specification: "MIL-DTL-5541 Type I Class 1A",
    formDefinitionId: "9450-11",
  },
  FT1C3: {
    specification: "MIL-DTL-5541 Type I Class 3",
    formDefinitionId: "9450-13c",
  },
  FT1C3A: {
    specification: "MIL-DTL-5541 Type I Class 3A / Gold",
    formDefinitionId: "9450-17",
  },
  FT2C1A: {
    specification: "MIL-DTL-5541 Type II Class 1A",
    formDefinitionId: "9450-21",
  },
  FT2C3: {
    specification: "MIL-DTL-5541 Type II Class 3",
    formDefinitionId: "9450-23",
  },
};

function getCscript32() {
  return process.env.SYSTEMROOT
    ? path.join(process.env.SYSTEMROOT, "SysWOW64", "cscript.exe")
    : "C:/Windows/SysWOW64/cscript.exe";
}

function callVBS(vbsPath, args) {
  return new Promise((resolve, reject) => {
    execFile(
      getCscript32(),
      ["//Nologo", vbsPath, ...args],
      {
        windowsHide: true,
        env: {
          ...process.env,
          CIQMS_GLOBAL_DSN: process.env.GLOBAL_DSN || "",
          CIQMS_GLOBAL_UID: process.env.GLOBAL_UID || "",
          CIQMS_GLOBAL_PWD: process.env.GLOBAL_PWD || "",
        },
      },
      (err, stdout, stderr) => {
        if (err) {
          reject(
            new Error(
              `VBS execution failed: ${(stderr || stdout || "").trim()}`,
            ),
          );
          return;
        }

        try {
          resolve(JSON.parse((stdout || "").trim()));
        } catch {
          reject(
            new Error(
              `Failed to parse VBS JSON output: ${(stdout || "").substring(0, 500)}`,
            ),
          );
        }
      },
    );
  });
}

function getMonthWindow(monthInput) {
  const match = String(monthInput || "").match(
    /^(\d{4})-(0[1-9]|1[0-2])$/,
  );
  if (!match) {
    throw new Error("Invalid month format. Use YYYY-MM.");
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;

  return {
    month: `${year}-${String(month).padStart(2, "0")}`,
    startDateYY: `${String(year % 100).padStart(2, "0")}${String(month).padStart(2, "0")}01`,
    endDateExclusiveYY: `${String(nextYear % 100).padStart(2, "0")}${String(nextMonth).padStart(2, "0")}01`,
  };
}

function isPreviousTwelveMonthsIncludingCurrent(monthInput, now = new Date()) {
  const requested = String(monthInput || "");
  for (let offset = 0; offset < 12; offset += 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const allowed = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    if (requested === allowed) return true;
  }
  return false;
}

function toIsoDateFromCompact(rawDate) {
  const digits = String(rawDate || "").replace(/\D/g, "");
  if (/^\d{8}$/.test(digits)) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  }
  if (!/^\d{6}$/.test(digits)) return null;

  const yearValue = Number(digits.slice(0, 2));
  const century = yearValue >= 80 ? 1900 : 2000;
  return `${century + yearValue}-${digits.slice(2, 4)}-${digits.slice(4, 6)}`;
}

function workOrderKey(job, suffix) {
  return `${String(job || "").trim()}-${String(suffix || "").trim().padStart(3, "0")}`;
}

function normalizeErpRows(vbsRows) {
  const uniqueRows = new Map();

  for (const raw of vbsRows) {
    const operation = String(raw.OPERATION || "").trim().toUpperCase();
    const requirement = AUDIT_REQUIREMENTS[operation];
    if (!requirement) continue;

    const job = String(raw.JOB || "").trim();
    const suffix = String(raw.SUFFIX || "").trim().padStart(3, "0");
    const seq = String(raw.SEQ || "").trim();
    const key = `${job}|${suffix}|${seq}|${operation}`;

    if (uniqueRows.has(key)) continue;
    uniqueRows.set(key, {
      sourceTable: String(raw.SOURCE_TABLE || "").trim(),
      job,
      suffix,
      workOrder: workOrderKey(job, suffix),
      seq,
      operation,
      description: String(raw.DESCRIPTION || "").trim(),
      specification: requirement.specification,
      expectedFormDefinitionId: requirement.formDefinitionId,
      dateCompletedRaw: String(raw.DATE_COMPLETED || "").trim(),
      dateCompleted: toIsoDateFromCompact(raw.DATE_COMPLETED),
      part: String(raw.PART || "").trim(),
      partDescription: String(raw.PART_DESCRIPTION || "").trim(),
      quantity: Number(raw.UNITS_COMPLETE) || Number(raw.UNITS_OPEN) || 0,
      unitsComplete: Number(raw.UNITS_COMPLETE) || 0,
      unitsScrap: Number(raw.UNITS_SCRAP) || 0,
    });
  }

  return Array.from(uniqueRows.values()).filter(
    (row) => row.dateCompleted,
  );
}

function createAuditRows(erpRows, savedRecords) {
  const recordsByWorkOrder = new Map();
  for (const record of savedRecords) {
    const key = workOrderKey(record.WORK_ORDER_JOB, record.WORK_ORDER_SUFFIX);
    if (!recordsByWorkOrder.has(key)) recordsByWorkOrder.set(key, []);
    recordsByWorkOrder.get(key).push(record);
  }

  return erpRows.map((row) => {
    const workOrderRecords = recordsByWorkOrder.get(row.workOrder) || [];
    const exactOperationRecords = workOrderRecords.filter(
      (record) =>
        record.ERP_OPERATION_CODE === row.operation &&
        String(record.ERP_OPERATION_SEQ || "").trim() === row.seq,
    );
    const exactRecords = exactOperationRecords
      .filter(
        (record) =>
          record.FORM_DEFINITION_ID === row.expectedFormDefinitionId,
      )
      .sort(
        (a, b) =>
          new Date(b.UPDATED_AT || 0).getTime() -
          new Date(a.UPDATED_AT || 0).getTime(),
      );
    const legacyRecords = workOrderRecords
      .filter(
        (record) =>
          !record.ERP_OPERATION_CODE &&
          !record.ERP_OPERATION_SEQ &&
          record.FORM_DEFINITION_ID === row.expectedFormDefinitionId,
      )
      .sort(
        (a, b) =>
          new Date(b.UPDATED_AT || 0).getTime() -
          new Date(a.UPDATED_AT || 0).getTime(),
      );
    const matchingRecord = exactRecords[0] || legacyRecords[0] || null;
    const otherRecord =
      (exactOperationRecords.length > 0
        ? exactOperationRecords
        : workOrderRecords
      )
        .slice()
        .sort(
          (a, b) =>
            new Date(b.UPDATED_AT || 0).getTime() -
            new Date(a.UPDATED_AT || 0).getTime(),
        )[0] || null;
    const displayedRecord = matchingRecord || otherRecord;

    let auditStatus = "MISSING";
    if (matchingRecord) auditStatus = "MATCHED";
    else if (otherRecord) auditStatus = "WRONG_FORM";

    return {
      ...row,
      auditStatus,
      matchType: matchingRecord
        ? exactRecords[0]
          ? "EXACT_OPERATION"
          : "LEGACY_WORK_ORDER"
        : "NONE",
      recordId: displayedRecord?.FORM_INSTANCE_ID || "",
      recordFormDefinitionId: displayedRecord?.FORM_DEFINITION_ID || "",
      recordFormLabel: displayedRecord?.FORM_LABEL || "",
      recordProcessType: displayedRecord?.PROCESS_TYPE || "",
      recordProcessDate: displayedRecord?.PROCESS_DATE || null,
      recordUpdatedAt: displayedRecord?.UPDATED_AT || null,
      recordUpdatedBy:
        displayedRecord?.UPDATED_BY || displayedRecord?.CREATED_BY || "",
      totalWorkOrderRecords: workOrderRecords.length,
    };
  });
}

async function loadSavedRecords() {
  const connection = mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    port: 3306,
    database: "quality",
  });

  try {
    const [records] = await connection.promise().query(
      `SELECT
         FORM_RECORD_ID,
         FORM_INSTANCE_ID,
         FORM_DEFINITION_ID,
         FORM_LABEL,
         PROCESS_TYPE,
         WORK_ORDER_JOB,
         WORK_ORDER_SUFFIX,
         PROCESS_DATE,
         ERP_OPERATION_CODE,
         ERP_OPERATION_SEQ,
         STATUS,
         CREATED_BY,
         UPDATED_BY,
         UPDATED_AT
       FROM SPECIAL_PROCESS_FORM
       WHERE STATUS = 'SAVED'
         AND PROCESS_TYPE IN ('chem-film', 'passivation')
       ORDER BY UPDATED_AT DESC, FORM_RECORD_ID DESC`,
    );
    return records;
  } finally {
    connection.end();
  }
}

router.get("/", async (req, res) => {
  let window;
  try {
    window = getMonthWindow(req.query.month);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  if (!isPreviousTwelveMonthsIncludingCurrent(window.month)) {
    return res.status(400).json({
      error: "Select a month from the latest 12 months.",
    });
  }

  try {
    const vbsPath = path.join(__dirname, "operation-jobs-report.vbs");
    const vbsResult = await callVBS(vbsPath, [
      window.startDateYY,
      window.endDateExclusiveYY,
      Object.keys(AUDIT_REQUIREMENTS).join(","),
    ]);

    if (!vbsResult.success || !Array.isArray(vbsResult.rows)) {
      throw new Error("Unexpected ERP payload for chem audit");
    }

    const erpRows = normalizeErpRows(vbsResult.rows);
    const savedRecords = await loadSavedRecords();
    const rows = createAuditRows(erpRows, savedRecords).sort((a, b) => {
      const dateCompare = String(a.dateCompleted).localeCompare(
        String(b.dateCompleted),
      );
      if (dateCompare !== 0) return dateCompare;
      return a.workOrder.localeCompare(b.workOrder);
    });

    const summary = rows.reduce(
      (totals, row) => {
        totals.total += 1;
        totals[row.auditStatus.toLowerCase()] += 1;
        return totals;
      },
      { total: 0, matched: 0, missing: 0, wrong_form: 0 },
    );

    res.json({
      success: true,
      criteria: {
        month: window.month,
        startDateInclusive: window.startDateYY,
        endDateExclusive: window.endDateExclusiveYY,
        operationCodes: Object.keys(AUDIT_REQUIREMENTS),
        matchLevel: "exact-operation-with-legacy-fallback",
      },
      requirements: AUDIT_REQUIREMENTS,
      summary,
      rows,
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[chem-audit] Error:", error.message);
    res.status(500).json({
      error: "Failed to build chem audit",
      details: error.message,
    });
  }
});

module.exports = router;
module.exports._test = {
  getMonthWindow,
  isPreviousTwelveMonthsIncludingCurrent,
  normalizeErpRows,
  createAuditRows,
};
