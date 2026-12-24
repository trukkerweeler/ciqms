const express = require("express");
const path = require("path");
const { spawn } = require("child_process");

const router = express.Router();

function getCscript32() {
  return process.env.SYSTEMROOT
    ? path.join(process.env.SYSTEMROOT, "SysWOW64", "cscript.exe")
    : "C:\\Windows\\SysWOW64\\cscript.exe";
}

function parseDate(dateInput) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateInput || ""));
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return {
    iso: `${match[1]}-${match[2]}-${match[3]}`,
    compact: `${match[1].slice(-2)}${match[2]}${match[3]}`,
  };
}

function callGlobalOperationsVbs(compactDate) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      getCscript32(),
      [
        "//Nologo",
        path.join(__dirname, "global-operations.vbs"),
        compactDate,
      ],
      {
        windowsHide: true,
        env: {
          ...process.env,
          CIQMS_GLOBAL_DSN: process.env.GLOBAL_DSN || "",
          CIQMS_GLOBAL_UID: process.env.GLOBAL_UID || "",
          CIQMS_GLOBAL_PWD: process.env.GLOBAL_PWD || "",
        },
      },
    );

    let output = "";
    let errorOutput = "";

    child.stdout.on("data", (data) => {
      output += data.toString();
    });

    child.stderr.on("data", (data) => {
      errorOutput += data.toString();
    });

    child.on("error", (err) => {
      reject(new Error(`Unable to execute VBScript: ${err.message}`));
    });

    child.on("close", (code) => {
      const sanitized = output
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "")
        .trim();

      if (sanitized) {
        try {
          const payload = JSON.parse(sanitized);
          if (!payload.success) {
            reject(
              new Error(
                payload.error || "Global operations query returned an error.",
              ),
            );
            return;
          }
          resolve(payload);
          return;
        } catch (err) {
          reject(new Error(`Invalid VBScript response: ${err.message}`));
          return;
        }
      }

      reject(
        new Error(
          `VBScript failed (code ${code}): ${errorOutput.trim() || "No output"}`,
        ),
      );
    });
  });
}

function compactDateToIso(compactDate) {
  const value = String(compactDate || "").replace(/\D/g, "");
  if (!/^\d{6}$/.test(value)) return "";

  const year = Number(value.slice(0, 2));
  return `${year >= 80 ? 1900 + year : 2000 + year}-${value.slice(2, 4)}-${value.slice(4, 6)}`;
}

function normalizePerson(row) {
  const candidates = [
    row.EMPLOYEE,
    row.TASK_SIGNOFF_BY,
    row.DETAIL_LAST_CHG_BY,
  ];

  for (const candidate of candidates) {
    const value = String(candidate || "").trim();
    if (value && !/^0+$/.test(value.replace(/\s/g, ""))) {
      return value.replace(/\s+/g, " ");
    }
  }

  return "";
}

router.get("/", async (req, res) => {
  const selectedDate = parseDate(req.query.date);
  if (!selectedDate) {
    return res.status(400).json({
      error: "Invalid date. Use YYYY-MM-DD.",
    });
  }

  try {
    const payload = await callGlobalOperationsVbs(selectedDate.compact);
    if (!Array.isArray(payload.rows)) {
      throw new Error("Global operations query returned an invalid row set.");
    }

    const operationMap = new Map();

    for (const row of payload.rows) {
      const normalizedRow = {
        sourceTable: String(row.SOURCE_TABLE || "").trim(),
        job: String(row.JOB || "").trim(),
        suffix: String(row.SUFFIX || "").trim(),
        seq: String(row.SEQ || "").trim(),
        operation: String(row.OPERATION || "").trim(),
        description: String(row.DESCRIPTION || "").trim(),
        part: String(row.PART || "").trim(),
        router: String(row.ROUTER || "").trim(),
        employee: normalizePerson(row),
        dateCompleted: compactDateToIso(row.DATE_COMPLETED),
        unitsOpen: Number(row.UNITS_OPEN) || 0,
        unitsComplete: Number(row.UNITS_COMPLETE) || 0,
        unitsScrap: Number(row.UNITS_SCRAP) || 0,
        lmo: String(row.LMO || "").trim(),
      };
      const key = [
        normalizedRow.sourceTable,
        normalizedRow.job,
        normalizedRow.suffix,
        normalizedRow.seq,
        normalizedRow.operation,
      ].join("|");
      const existing = operationMap.get(key);

      if (!existing) {
        operationMap.set(key, {
          ...normalizedRow,
          people: normalizedRow.employee ? new Set([normalizedRow.employee]) : new Set(),
        });
      } else if (normalizedRow.employee) {
        existing.people.add(normalizedRow.employee);
      }
    }

    const rows = Array.from(operationMap.values())
      .map((row) => ({
        ...row,
        employee: Array.from(row.people).sort().join(", "),
        people: undefined,
      }))
      .sort((a, b) => {
        const jobCompare = a.job.localeCompare(b.job);
        if (jobCompare) return jobCompare;
        const suffixCompare = a.suffix.localeCompare(b.suffix);
        if (suffixCompare) return suffixCompare;
        return a.seq.localeCompare(b.seq);
      });

    return res.json({
      success: true,
      date: selectedDate.iso,
      dateGlobal: selectedDate.compact,
      rowCount: rows.length,
      rows,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[global-operations] Error:", err.message);
    return res.status(500).json({
      error: "Failed to retrieve operations from the global database.",
      details: err.message,
    });
  }
});

module.exports = router;
