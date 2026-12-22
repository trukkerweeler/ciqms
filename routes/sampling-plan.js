const express = require("express");
const mysql = require("mysql2/promise");
const router = express.Router();

const STRING_FIELDS = [
  ["NAME", 40],
  ["SAMP_PLAN_TYPE", 16],
  ["AQL_TYPE", 16],
  ["AQL_LEVEL", 16],
  ["PASS_TO_SAMP_PLAN", 16],
  ["FAIL_TO_SAMP_PLAN", 16],
  ["USER_DEFINED_1", 16],
  ["USER_DEFINED_2", 16],
  ["USER_DEFINED_3", 16],
  ["REFERENCE_1", 32],
  ["REFERENCE_2", 32],
  ["REFERENCE_3", 32],
  ["ENTITY_ID", 8],
];

const FLAG_FIELDS = [
  "MOVE_MODE_AUTO",
  "AQL_OVERRIDE_C0",
  "PASS_NUM_LOTS_ON",
  "PASS_NUM_PRODS_ON",
  "PASS_NUM_DAYS_ON",
  "FAIL_NUM_LOTS_ON",
  "FAIL_NUM_PRODS_ON",
  "FAIL_NUM_DAYS_ON",
  "TIME_PERIOD_ON",
];

const REQUIRED_INTEGER_FIELDS = [
  ["REQ_PASS_NUM_LOTS", 5],
  ["REQ_PASS_NUM_PRODS", 15],
  ["REQ_PASS_NUM_DAYS", 5],
  ["ALW_FAIL_NUM_LOTS", 5],
  ["ALW_FAIL_NUM_PRODS", 15],
  ["ALW_FAIL_NUM_DAYS", 5],
  ["TIME_PERIOD_DAYS", 5],
  ["NUM_LOTS_TO_CHECK", 5],
  ["NUM_LOTS_TO_SKIP", 5],
  ["NUM_PRODS_TO_CHECK", 15],
  ["NUM_PRODS_TO_SKIP", 15],
];

const DECIMAL_FIELDS = [
  ["AQL", 5, 3, true],
  ["NUM_REFERENCE_1", 11, 4, false],
  ["NUM_REFERENCE_2", 11, 4, false],
  ["NUM_REFERENCE_3", 11, 4, false],
];

const EDITABLE_FIELDS = [
  ...STRING_FIELDS.map(([field]) => field),
  ...FLAG_FIELDS,
  ...REQUIRED_INTEGER_FIELDS.map(([field]) => field),
  ...DECIMAL_FIELDS.map(([field]) => field),
];

function createConnection() {
  return mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    port: 3306,
    database: "quality",
  });
}

function validationError(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function normalizeText(value) {
  const text = value == null ? "" : String(value).trim();
  return text || null;
}

function normalizePayload(body, isCreate) {
  const data = {};
  const id = String(body.SAMP_PLAN_ID || "")
    .trim()
    .toUpperCase();

  if (isCreate && !id) {
    throw validationError("Sampling plan ID is required");
  }
  if (id.length > 16) {
    throw validationError("Sampling plan ID cannot exceed 16 characters");
  }
  data.SAMP_PLAN_ID = id;

  for (const [field, maxLength] of STRING_FIELDS) {
    const value = normalizeText(body[field]);
    if (value && value.length > maxLength) {
      throw validationError(
        `${field.replaceAll("_", " ")} cannot exceed ${maxLength} characters`,
      );
    }
    data[field] = value;
  }

  for (const field of FLAG_FIELDS) {
    const value = String(body[field] || "")
      .trim()
      .toUpperCase();
    if (value && value !== "Y" && value !== "N") {
      throw validationError(`${field.replaceAll("_", " ")} must be Y or N`);
    }
    data[field] = value || "N";
  }

  for (const [field, digits] of REQUIRED_INTEGER_FIELDS) {
    const rawValue = body[field];
    const value =
      rawValue === "" || rawValue == null ? 0 : Number(rawValue);
    const max = 10 ** digits - 1;
    if (!Number.isInteger(value) || value < 0 || value > max) {
      throw validationError(
        `${field.replaceAll("_", " ")} must be a whole number from 0 to ${max}`,
      );
    }
    data[field] = value;
  }

  for (const [field, integerDigits, scale, nonNegative] of DECIMAL_FIELDS) {
    const rawValue = body[field];
    if (rawValue === "" || rawValue == null) {
      data[field] = null;
      continue;
    }
    const value = Number(rawValue);
    if (!Number.isFinite(value)) {
      throw validationError(
        `${field.replaceAll("_", " ")} must be a valid number`,
      );
    }
    const max = 10 ** integerDigits - 10 ** -scale;
    const scaledValue = value * 10 ** scale;
    if (
      Math.abs(value) > max ||
      (nonNegative && value < 0) ||
      Math.abs(scaledValue - Math.round(scaledValue)) > 1e-7
    ) {
      throw validationError(
        `${field.replaceAll("_", " ")} must fit DECIMAL(${
          integerDigits + scale
        },${scale})${nonNegative ? " and cannot be negative" : ""}`,
      );
    }
    data[field] = value;
  }

  return data;
}

function sendRouteError(res, error, action) {
  console.error(`Failed to ${action} sampling plan:`, error);
  res.status(error.status || 500).json({
    error: error.status ? error.message : `Failed to ${action} sampling plan`,
  });
}

function normalizeLotSizeBracket(body) {
  const fields = [
    ["SAMPLE_SIZE", 99999],
    ["LOT_SIZE_FROM", 9999999999],
    ["LOT_SIZE_TO", 9999999999],
  ];
  const data = {};

  for (const [field, max] of fields) {
    const value = Number(body[field]);
    if (
      body[field] === "" ||
      body[field] == null ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > max
    ) {
      throw validationError(
        `${field.replaceAll("_", " ")} must be a whole number from 0 to ${max}`,
      );
    }
    data[field] = value;
  }

  if (data.LOT_SIZE_FROM > data.LOT_SIZE_TO) {
    throw validationError("Lot Size From cannot exceed Lot Size To");
  }

  return data;
}

async function validateBracketOverlap(
  connection,
  planId,
  bracket,
  excludedId = null,
) {
  const [rows] = await connection.query(
    `SELECT SAMP_SZ_LOT_SYSID
     FROM SAMP_SIZE_LOT
     WHERE SAMP_PLAN_ID = ?
       AND LOT_SIZE_FROM <= ?
       AND LOT_SIZE_TO >= ?
       AND (? IS NULL OR SAMP_SZ_LOT_SYSID <> ?)
     LIMIT 1`,
    [
      planId,
      bracket.LOT_SIZE_TO,
      bracket.LOT_SIZE_FROM,
      excludedId,
      excludedId,
    ],
  );
  if (rows.length > 0) {
    throw validationError(
      `Lot range overlaps bracket ${rows[0].SAMP_SZ_LOT_SYSID}`,
    );
  }
}

router.get("/", async (req, res) => {
  let connection;
  try {
    connection = await createConnection();
    const [rows] = await connection.query(
      "SELECT * FROM SAMPLING_PLAN ORDER BY SAMP_PLAN_ID",
    );
    res.json(rows);
  } catch (error) {
    sendRouteError(res, error, "load");
  } finally {
    if (connection) await connection.end();
  }
});

router.get("/:id/lots", async (req, res) => {
  let connection;
  try {
    connection = await createConnection();
    const [rows] = await connection.query(
      `SELECT SAMP_SZ_LOT_SYSID, SAMP_PLAN_ID, SAMPLE_SIZE,
              LOT_SIZE_FROM, LOT_SIZE_TO
       FROM SAMP_SIZE_LOT
       WHERE SAMP_PLAN_ID = ?
       ORDER BY LOT_SIZE_FROM, LOT_SIZE_TO`,
      [req.params.id.trim().toUpperCase()],
    );
    res.json(rows);
  } catch (error) {
    sendRouteError(res, error, "load lot-size bracket");
  } finally {
    if (connection) await connection.end();
  }
});

router.post("/:id/lots", async (req, res) => {
  let connection;
  try {
    const planId = req.params.id.trim().toUpperCase();
    const bracket = normalizeLotSizeBracket(req.body || {});
    connection = await createConnection();

    const [plans] = await connection.query(
      "SELECT 1 FROM SAMPLING_PLAN WHERE SAMP_PLAN_ID = ?",
      [planId],
    );
    if (plans.length === 0) {
      return res.status(404).json({ error: "Sampling plan not found" });
    }

    await connection.beginTransaction();
    await validateBracketOverlap(connection, planId, bracket);
    const [idRows] = await connection.query(
      `SELECT CURRENT_ID
       FROM SYSTEM_IDS
       WHERE TABLE_NAME = 'SAMP_SIZE_LOT'
       FOR UPDATE`,
    );
    if (idRows.length === 0) {
      throw new Error("SAMP_SIZE_LOT is missing from SYSTEM_IDS");
    }
    const lotId = (Number.parseInt(idRows[0].CURRENT_ID, 10) + 1)
      .toString()
      .padStart(7, "0");
    await connection.query(
      "UPDATE SYSTEM_IDS SET CURRENT_ID = ? WHERE TABLE_NAME = 'SAMP_SIZE_LOT'",
      [lotId],
    );
    await connection.query(
      `INSERT INTO SAMP_SIZE_LOT
         (SAMP_SZ_LOT_SYSID, SAMP_PLAN_ID, SAMPLE_SIZE, LOT_SIZE_FROM, LOT_SIZE_TO)
       VALUES (?, ?, ?, ?, ?)`,
      [
        lotId,
        planId,
        bracket.SAMPLE_SIZE,
        bracket.LOT_SIZE_FROM,
        bracket.LOT_SIZE_TO,
      ],
    );
    await connection.commit();

    res.status(201).json({
      message: "Lot-size bracket created successfully",
      SAMP_SZ_LOT_SYSID: lotId,
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    sendRouteError(res, error, "create lot-size bracket");
  } finally {
    if (connection) await connection.end();
  }
});

router.put("/:id/lots/:lotId", async (req, res) => {
  let connection;
  try {
    const planId = req.params.id.trim().toUpperCase();
    const lotId = req.params.lotId.trim();
    const bracket = normalizeLotSizeBracket(req.body || {});
    connection = await createConnection();
    await validateBracketOverlap(connection, planId, bracket, lotId);
    const [result] = await connection.query(
      `UPDATE SAMP_SIZE_LOT
       SET SAMPLE_SIZE = ?, LOT_SIZE_FROM = ?, LOT_SIZE_TO = ?
       WHERE SAMP_SZ_LOT_SYSID = ? AND SAMP_PLAN_ID = ?`,
      [
        bracket.SAMPLE_SIZE,
        bracket.LOT_SIZE_FROM,
        bracket.LOT_SIZE_TO,
        lotId,
        planId,
      ],
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Lot-size bracket not found" });
    }
    res.json({ message: "Lot-size bracket updated successfully" });
  } catch (error) {
    sendRouteError(res, error, "update lot-size bracket");
  } finally {
    if (connection) await connection.end();
  }
});

router.delete("/:id/lots/:lotId", async (req, res) => {
  let connection;
  try {
    const [result] = await (connection = await createConnection()).query(
      `DELETE FROM SAMP_SIZE_LOT
       WHERE SAMP_SZ_LOT_SYSID = ? AND SAMP_PLAN_ID = ?`,
      [req.params.lotId.trim(), req.params.id.trim().toUpperCase()],
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Lot-size bracket not found" });
    }
    res.json({ message: "Lot-size bracket deleted successfully" });
  } catch (error) {
    sendRouteError(res, error, "delete lot-size bracket");
  } finally {
    if (connection) await connection.end();
  }
});

router.get("/:id", async (req, res) => {
  let connection;
  try {
    connection = await createConnection();
    const [rows] = await connection.query(
      "SELECT * FROM SAMPLING_PLAN WHERE SAMP_PLAN_ID = ?",
      [req.params.id.trim().toUpperCase()],
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: "Sampling plan not found" });
    }
    res.json(rows[0]);
  } catch (error) {
    sendRouteError(res, error, "load");
  } finally {
    if (connection) await connection.end();
  }
});

router.post("/", async (req, res) => {
  let connection;
  try {
    const data = normalizePayload(req.body || {}, true);
    const user = String(req.user || "SYSTEM").slice(0, 16);
    const fields = ["SAMP_PLAN_ID", ...EDITABLE_FIELDS, "CREATE_BY"];
    const placeholders = fields.map(() => "?").join(", ");
    const values = fields.map((field) =>
      field === "CREATE_BY" ? user : data[field],
    );

    connection = await createConnection();
    await connection.query(
      `INSERT INTO SAMPLING_PLAN (${fields.join(", ")}) VALUES (${placeholders})`,
      values,
    );
    res.status(201).json({
      message: "Sampling plan created successfully",
      SAMP_PLAN_ID: data.SAMP_PLAN_ID,
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "Sampling plan already exists" });
    }
    sendRouteError(res, error, "create");
  } finally {
    if (connection) await connection.end();
  }
});

router.put("/:id", async (req, res) => {
  let connection;
  try {
    const id = req.params.id.trim().toUpperCase();
    const data = normalizePayload(
      { ...(req.body || {}), SAMP_PLAN_ID: id },
      false,
    );
    const user = String(req.user || "SYSTEM").slice(0, 16);
    const assignments = EDITABLE_FIELDS.map((field) => `${field} = ?`);
    assignments.push("MODIFIED_BY = ?", "MODIFIED_DATE = CURRENT_TIMESTAMP");
    const values = EDITABLE_FIELDS.map((field) => data[field]);
    values.push(user, id);

    connection = await createConnection();
    const [result] = await connection.query(
      `UPDATE SAMPLING_PLAN SET ${assignments.join(", ")} WHERE SAMP_PLAN_ID = ?`,
      values,
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Sampling plan not found" });
    }
    res.json({ message: "Sampling plan updated successfully" });
  } catch (error) {
    sendRouteError(res, error, "update");
  } finally {
    if (connection) await connection.end();
  }
});

router.delete("/:id", async (req, res) => {
  let connection;
  try {
    const id = req.params.id.trim().toUpperCase();
    connection = await createConnection();

    const [productUses] = await connection.query(
      `SELECT 1
       FROM PRODUCT_CHAR
       WHERE SAMP_PLAN_ID = ? OR INSP_PLN_SAMP_PLAN = ?
       LIMIT 1`,
      [id, id],
    );
    const [inspectionPlanUses] = await connection.query(
      `SELECT 1
       FROM PRD_INSP_PLN_CHR
       WHERE SAMP_PLAN_ID = ? OR SAMPLING_PLAN = ?
       LIMIT 1`,
      [id, id],
    );
    const [planUses] = await connection.query(
      `SELECT 1
       FROM SAMPLING_PLAN
       WHERE PASS_TO_SAMP_PLAN = ? OR FAIL_TO_SAMP_PLAN = ?
       LIMIT 1`,
      [id, id],
    );
    if (
      productUses.length > 0 ||
      inspectionPlanUses.length > 0 ||
      planUses.length > 0
    ) {
      return res.status(409).json({
        error: "Sampling plan is in use and cannot be deleted",
      });
    }

    await connection.beginTransaction();
    await connection.query(
      "DELETE FROM SAMP_SIZE_LOT WHERE SAMP_PLAN_ID = ?",
      [id],
    );
    const [result] = await connection.query(
      "DELETE FROM SAMPLING_PLAN WHERE SAMP_PLAN_ID = ?",
      [id],
    );
    if (result.affectedRows === 0) {
      await connection.rollback();
      return res.status(404).json({ error: "Sampling plan not found" });
    }
    await connection.commit();
    res.json({ message: "Sampling plan deleted successfully" });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    sendRouteError(res, error, "delete");
  } finally {
    if (connection) await connection.end();
  }
});

module.exports = router;
