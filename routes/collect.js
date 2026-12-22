const express = require("express");
const router = express.Router();
const mysql = require("mysql2");

// ==================================================
// PRODUCT PLAN DATA endpoints - Collection Request Handling
// ==================================================

// GET all product plan data records
router.get("/prod-plan-data", (req, res) => {
  try {
    const connection = mysql.createConnection({
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASS,
      port: 3306,
      database: "quality",
    });

    connection.connect((err) => {
      if (err) {
        console.error("ERROR connecting to DB:", err.message);
        return res
          .status(500)
          .json({ error: "DB connection failed", detail: err.message });
      }

      // Get table structure info for debugging
      const infoQuery = `DESCRIBE PRODUCT_PLAN_DATA`;
      connection.query(infoQuery, (err, columns) => {
        if (err) {
          console.error("ERROR describing table:", err.message);
        }

        // Now run the actual select query
        const query = `SELECT * FROM PRODUCT_PLAN_DATA ORDER BY COLLECTION_DATE DESC`;

        connection.query(query, (err, rows) => {
          if (err) {
            console.error("ERROR executing query:", err.message);
            return res
              .status(500)
              .json({ error: "Query failed", detail: err.message });
          } else {
            res.json(rows);
          }
          connection.end();
        });
      });
    });
  } catch (err) {
    console.error("EXCEPTION in /prod-plan-data:", err.message);
    res.status(500).json({ error: "Exception occurred", detail: err.message });
  }
});

// GET product plan data by ID (PRODUCT_ID or PRODUCT_COLLECT_ID)
router.get("/prod-plan-data/:id", (req, res) => {
  const id = req.params.id;
  try {
    const connection = mysql.createConnection({
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASS,
      port: 3306,
      database: "quality",
    });

    connection.connect((err) => {
      if (err) {
        console.error(
          "Error connecting to DB for PRODUCT_PLAN_DATA by id: " + err.stack,
        );
        return res.sendStatus(500);
      }

      const query = `SELECT * FROM PRODUCT_PLAN_DATA p WHERE p.PRODUCT_ID = ? OR p.PRODUCT_COLLECT_ID = ? ORDER BY p.COLLECTION_DATE DESC`;
      connection.query(query, [id, id], (err, rows) => {
        if (err) {
          console.error("Failed to query PRODUCT_PLAN_DATA by id: " + err);
          res.sendStatus(500);
        } else {
          res.json(rows);
        }
        connection.end();
      });
    });
  } catch (err) {
    console.error("Error in /prod-plan-data/:id:", err);
    res.sendStatus(500);
  }
});

// POST - Create a new PRODUCT_PLAN_DATA record
router.post("/prod-plan-data", (req, res) => {
  try {
    const connection = mysql.createConnection({
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASS,
      port: 3306,
      database: "quality",
    });

    connection.connect((err) => {
      if (err) {
        console.error(
          "Error connecting to DB for PRODUCT_PLAN_DATA: " + err.stack,
        );
        return res.sendStatus(500);
      }

      const {
        PRD_INSP_PLN_SYSID,
        PRODUCT_ID,
        PRODUCT_REV_LEVEL,
        PLAN_REV_LEVEL,
        OPERATION_NO,
        COLLECTION_DATE,
        PO_NUMBER,
        LOT_NUMBER,
        LOT_SIZE,
        ASSIGNED_TO,
        DUE_DATE,
        ACCEPTED,
        REJECTED,
        NCM_ID,
        CREATE_DATE,
      } = req.body;

      // Prefer the client-supplied user, then session/IP-mapped user from server middleware
      const CREATE_BY =
        req.body.CREATE_BY ||
        req.session?.user?.username ||
        req.session?.user_id ||
        req.user ||
        null;

      if (!CREATE_BY) {
        connection.end();
        return res.status(400).json({
          success: false,
          error:
            "Unable to determine the current user (no session and this IP is not mapped to a user).",
        });
      }

      const lotSize = Number.parseInt(LOT_SIZE, 10);
      if (!Number.isInteger(lotSize) || lotSize < 1) {
        connection.end();
        return res.status(400).json({
          success: false,
          error: "LOT_SIZE is required and must be at least 1.",
        });
      }

      const query = `INSERT INTO PRODUCT_PLAN_DATA (
        PRD_INSP_PLN_SYSID,
        PRODUCT_ID,
        PRODUCT_REV_LEVEL,
        PLAN_REV_LEVEL,
        OPERATION_NO,
        COLLECTION_DATE,
        PO_NUMBER,
        LOT_NUMBER,
        LOT_SIZE,
        ASSIGNED_TO,
        DUE_DATE,
        ACCEPTED,
        REJECTED,
        NCM_ID,
        CREATE_BY,
        CREATE_DATE
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

      let resolvedPlanRevision = PLAN_REV_LEVEL || null;
      const values = [
        PRD_INSP_PLN_SYSID || null,
        PRODUCT_ID || null,
        PRODUCT_REV_LEVEL || null,
        resolvedPlanRevision,
        OPERATION_NO || null,
        COLLECTION_DATE || null,
        PO_NUMBER || null,
        LOT_NUMBER || null,
        lotSize,
        ASSIGNED_TO || null,
        DUE_DATE || null,
        ACCEPTED || null,
        REJECTED || null,
        NCM_ID || null,
        CREATE_BY,
        CREATE_DATE || null,
      ];

      const insertCollection = () => {
        values[3] = resolvedPlanRevision;
        connection.beginTransaction((transactionError) => {
          if (transactionError) {
            connection.end();
            console.error(
              "Failed to start collection transaction:",
              transactionError,
            );
            res.status(500).json({ error: "Failed to create collection." });
            return;
          }

          connection.query(query, values, (insertError, result) => {
            if (insertError) {
              connection.rollback(() => connection.end());
              console.error("Error inserting PRODUCT_PLAN_DATA:", insertError);
              res.status(500).json({
                success: false,
                error: "Failed to insert record: " + insertError.message,
              });
              return;
            }

            const PRODUCT_COLLECT_ID = result.insertId
              .toString()
              .padStart(7, "0");
            const sampleSizeInsert = `
              INSERT INTO PRODUCT_PLAN_DATA_CHAR
                (PRODUCT_COLLECT_ID, CHAR_NUMBER, SAMPLE_SIZE, DEVICE_ID,
                 RESULT, CREATE_BY, MODIFIED_BY)
              SELECT ?, pic.CHAR_NUMBER,
                     LEAST(CAST(? AS UNSIGNED), CAST(samp_lot.SAMPLE_SIZE AS UNSIGNED)),
                     pic.DEVICE_ID, 'Pending', ?, ?
              FROM PRD_INSP_PLN_CHR pic
              JOIN PRODUCT_CHAR pc
                ON pc.PRODUCT_ID = ?
               AND pc.CHAR_NO = pic.CHAR_NUMBER
              JOIN SAMPLING_PLAN sp
                ON sp.SAMP_PLAN_ID = COALESCE(
                  NULLIF(pic.SAMP_PLAN_ID, ''),
                  NULLIF(pic.SAMPLING_PLAN, ''),
                  NULLIF(pc.SAMP_PLAN_ID, ''),
                  NULLIF(pc.INSP_PLN_SAMP_PLAN, '')
                )
              JOIN SAMP_SIZE_LOT samp_lot
                ON samp_lot.SAMP_SZ_LOT_SYSID = (
                  SELECT matching.SAMP_SZ_LOT_SYSID
                  FROM SAMP_SIZE_LOT matching
                  WHERE matching.SAMP_PLAN_ID = sp.SAMP_PLAN_ID
                    AND CAST(? AS UNSIGNED) BETWEEN matching.LOT_SIZE_FROM
                                                AND matching.LOT_SIZE_TO
                  ORDER BY matching.LOT_SIZE_FROM DESC
                  LIMIT 1
                )
              WHERE pic.PRD_INSP_PLN_SYSID = ?
                AND samp_lot.SAMPLE_SIZE IS NOT NULL`;

            connection.query(
              sampleSizeInsert,
              [
                PRODUCT_COLLECT_ID,
                lotSize,
                CREATE_BY,
                CREATE_BY,
                PRODUCT_ID,
                lotSize,
                PRD_INSP_PLN_SYSID,
              ],
              (sampleError) => {
                if (sampleError) {
                  connection.rollback(() => connection.end());
                  console.error(
                    "Error initializing collection sample sizes:",
                    sampleError,
                  );
                  res.status(500).json({
                    error: "Failed to initialize collection sample sizes.",
                  });
                  return;
                }

                connection.commit((commitError) => {
                  if (commitError) {
                    connection.rollback(() => connection.end());
                    console.error("Failed to commit collection:", commitError);
                    res.status(500).json({
                      error: "Failed to create collection.",
                    });
                    return;
                  }
                  connection.end();
                  res.json({
                    success: true,
                    record: {
                      PRODUCT_COLLECT_ID,
                      PRD_INSP_PLN_SYSID,
                      PRODUCT_ID,
                      PRODUCT_REV_LEVEL,
                      PLAN_REV_LEVEL: resolvedPlanRevision,
                      OPERATION_NO,
                      COLLECTION_DATE,
                      PO_NUMBER,
                      LOT_NUMBER,
                      LOT_SIZE,
                      ASSIGNED_TO,
                      DUE_DATE,
                      ACCEPTED,
                      REJECTED,
                      NCM_ID,
                      CREATE_BY,
                      CREATE_DATE,
                    },
                  });
                });
              },
            );
          });
        });
      };

      if (!PRD_INSP_PLN_SYSID) {
        insertCollection();
        return;
      }

      connection.query(
        `SELECT PLAN_REV_LEVEL
         FROM PRODUCT_INSP_PLAN
         WHERE PRD_INSP_PLN_SYSID = ?
           AND PRODUCT_ID = ?
           AND PRODUCT_REV_LEVEL = ?
           AND OPERATION_NO = ?`,
        [
          PRD_INSP_PLN_SYSID,
          PRODUCT_ID,
          PRODUCT_REV_LEVEL,
          OPERATION_NO,
        ],
        (planError, plans) => {
          if (planError) {
            console.error("Error validating inspection plan:", planError);
            connection.end();
            res.status(500).json({
              success: false,
              error: "Failed to validate the selected inspection plan.",
            });
            return;
          }
          if (!plans || plans.length === 0) {
            connection.end();
            res.status(400).json({
              success: false,
              error:
                "The selected inspection plan does not match the collection.",
            });
            return;
          }

          resolvedPlanRevision = plans[0].PLAN_REV_LEVEL || null;
          insertCollection();
        },
      );
    });
  } catch (err) {
    console.error("Error in POST /prod-plan-data:", err);
    res.sendStatus(500);
  }
});

router.get("/prod-plan-data/:collectId/details", (req, res) => {
  const connection = mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    port: 3306,
    database: "quality",
  });
  const collectId = parseInt(req.params.collectId, 10);
  if (!Number.isInteger(collectId) || collectId < 1) {
    res.status(400).json({ error: "Invalid collection ID." });
    return;
  }

  connection.query(
    `SELECT pd.*, pip.PLAN_NAME
     FROM PRODUCT_PLAN_DATA pd
     LEFT JOIN PRODUCT_INSP_PLAN pip
       ON pip.PRD_INSP_PLN_SYSID = pd.PRD_INSP_PLN_SYSID
     WHERE pd.PRODUCT_COLLECT_ID = ?`,
    [collectId],
    (headerError, headers) => {
      if (headerError) {
        connection.end();
        console.error("Failed to retrieve collection header:", headerError);
        res.status(500).json({ error: "Failed to retrieve collection." });
        return;
      }
      if (headers.length === 0) {
        connection.end();
        res.status(404).json({ error: "Collection not found." });
        return;
      }

      const header = headers[0];
      if (!header.PRD_INSP_PLN_SYSID) {
        connection.end();
        res.json({ header, characteristics: [] });
        return;
      }

      connection.query(
        `SELECT pic.CHAR_NUMBER,
                pc.NAME AS CHAR_NAME,
                pc.TYPE,
                pc.NOMINAL,
                pc.LOWER,
                pc.UPPER,
                pc.UNITS,
                pc.SIGNIFICAT_DIGITS,
                COALESCE(
                  NULLIF(pic.SAMP_PLAN_ID, ''),
                  NULLIF(pic.SAMPLING_PLAN, ''),
                  NULLIF(pc.SAMP_PLAN_ID, ''),
                  NULLIF(pc.INSP_PLN_SAMP_PLAN, '')
                ) AS SAMPLE_PLAN_ID,
                pic.SAMPLE_SIZE AS PLANNED_SAMPLE_SIZE,
                CASE
                  WHEN samp_lot.SAMPLE_SIZE IS NOT NULL
                    THEN LEAST(
                      CAST(? AS UNSIGNED),
                      CAST(samp_lot.SAMPLE_SIZE AS UNSIGNED)
                    )
                  ELSE NULL
                END AS CALCULATED_SAMPLE_SIZE,
                pic.DEVICE_ID AS PLANNED_DEVICE_ID,
                result.SAMPLE_SIZE,
                result.DEVICE_ID,
                result.RESULT,
                result.MODIFIED_BY,
                result.MODIFIED_DATE
         FROM PRD_INSP_PLN_CHR pic
         LEFT JOIN PRODUCT_CHAR pc
           ON pc.PRODUCT_ID = ?
          AND pc.CHAR_NO = pic.CHAR_NUMBER
         LEFT JOIN SAMPLING_PLAN sp
           ON sp.SAMP_PLAN_ID = COALESCE(
             NULLIF(pic.SAMP_PLAN_ID, ''),
             NULLIF(pic.SAMPLING_PLAN, ''),
             NULLIF(pc.SAMP_PLAN_ID, ''),
             NULLIF(pc.INSP_PLN_SAMP_PLAN, '')
           )
         LEFT JOIN SAMP_SIZE_LOT samp_lot
           ON samp_lot.SAMP_PLAN_ID = sp.SAMP_PLAN_ID
          AND CAST(? AS UNSIGNED) BETWEEN samp_lot.LOT_SIZE_FROM
                                      AND samp_lot.LOT_SIZE_TO
         LEFT JOIN PRODUCT_PLAN_DATA_CHAR result
           ON result.PRODUCT_COLLECT_ID = ?
          AND result.CHAR_NUMBER = pic.CHAR_NUMBER
         WHERE pic.PRD_INSP_PLN_SYSID = ?
         ORDER BY pic.CHAR_NUMBER`,
        [
          header.LOT_SIZE,
          header.PRODUCT_ID,
          header.LOT_SIZE,
          collectId,
          header.PRD_INSP_PLN_SYSID,
        ],
        (characteristicError, characteristics) => {
          connection.end();
          if (characteristicError) {
            console.error(
              "Failed to retrieve collection characteristics:",
              characteristicError,
            );
            res
              .status(500)
              .json({ error: "Failed to retrieve inspection characteristics." });
            return;
          }
          res.json({ header, characteristics: characteristics || [] });
        },
      );
    },
  );
});

router.put("/prod-plan-data/:collectId/results", (req, res) => {
  const collectId = parseInt(req.params.collectId, 10);
  const results = Array.isArray(req.body.results) ? req.body.results : [];
  if (!Number.isInteger(collectId) || collectId < 1) {
    res.status(400).json({ error: "Invalid collection ID." });
    return;
  }
  if (results.length === 0) {
    res.status(400).json({ error: "At least one characteristic is required." });
    return;
  }

  const connection = mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    port: 3306,
    database: "quality",
  });
  const actor =
    req.session?.user?.username ||
    req.session?.user_id ||
    req.user ||
    req.body.modifiedBy ||
    "SYSTEM";

  connection.query(
    "SELECT PRODUCT_COLLECT_ID, PRD_INSP_PLN_SYSID, CLOSED FROM PRODUCT_PLAN_DATA WHERE PRODUCT_COLLECT_ID = ? AND PRD_INSP_PLN_SYSID IS NOT NULL",
    [collectId],
    (headerError, headers) => {
      if (headerError || headers.length === 0) {
        connection.end();
        if (headerError) {
          console.error("Failed to validate collection header:", headerError);
          res.status(500).json({ error: "Failed to validate collection." });
        } else {
          res.status(404).json({
            error: "Collection not found or no inspection plan is associated.",
          });
        }
        return;
      }
      if (headers[0].CLOSED === "Y") {
        connection.end();
        res
          .status(409)
          .json({ error: "This collection is closed and cannot be edited." });
        return;
      }

      connection.query(
        "SELECT CHAR_NUMBER FROM PRD_INSP_PLN_CHR WHERE PRD_INSP_PLN_SYSID = ?",
        [headers[0].PRD_INSP_PLN_SYSID],
        (planError, planCharacteristics) => {
          if (planError) {
            connection.end();
            console.error("Failed to validate plan characteristics:", planError);
            res.status(500).json({
              error: "Failed to validate inspection plan characteristics.",
            });
            return;
          }

          const validCharacteristics = new Set(
            planCharacteristics.map((row) => String(row.CHAR_NUMBER)),
          );
          const invalidCharacteristic = results.find(
            (row) => !validCharacteristics.has(String(row.CHAR_NUMBER || "").trim()),
          );
          if (invalidCharacteristic) {
            connection.end();
            res.status(400).json({
              error: `Characteristic ${invalidCharacteristic.CHAR_NUMBER || "-"} is not in the associated inspection plan.`,
            });
            return;
          }

          for (const row of results) {
            const charNumber = String(row.CHAR_NUMBER || "").trim();
            const result = String(row.RESULT || "").trim();
            const deviceId = String(row.DEVICE_ID || "").trim();
            const sampleSize =
              row.SAMPLE_SIZE === "" ||
              row.SAMPLE_SIZE === null ||
              row.SAMPLE_SIZE === undefined
                ? null
                : Number.parseInt(row.SAMPLE_SIZE, 10);
            if (
              !charNumber ||
              charNumber.length > 8 ||
              deviceId.length > 16 ||
              !["Pending", "Pass", "Fail"].includes(result) ||
              (sampleSize !== null &&
                (!Number.isInteger(sampleSize) || sampleSize < 0))
            ) {
              connection.end();
              res.status(400).json({
                error: `Invalid sample size or characteristic: ${charNumber || "-"}.`,
              });
              return;
            }
          }

          let index = 0;
          const saveNext = () => {
            if (index >= results.length) {
              connection.end();
              res.json({ success: true, saved: results.length });
              return;
            }

            const row = results[index++];
            const charNumber = String(row.CHAR_NUMBER || "").trim();
            const sampleSize =
              row.SAMPLE_SIZE === "" ||
              row.SAMPLE_SIZE === null ||
              row.SAMPLE_SIZE === undefined
                ? null
                : Number.parseInt(row.SAMPLE_SIZE, 10);
            const deviceId = String(row.DEVICE_ID || "").trim() || null;
            const result = String(row.RESULT).trim();

            connection.query(
              `INSERT INTO PRODUCT_PLAN_DATA_CHAR
                 (PRODUCT_COLLECT_ID, CHAR_NUMBER, SAMPLE_SIZE, DEVICE_ID, RESULT, CREATE_BY, MODIFIED_BY)
               VALUES (?, ?, ?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE
                 SAMPLE_SIZE = VALUES(SAMPLE_SIZE),
                 DEVICE_ID = VALUES(DEVICE_ID),
                 RESULT = VALUES(RESULT),
                 MODIFIED_BY = VALUES(MODIFIED_BY)`,
              [collectId, charNumber, sampleSize, deviceId, result, actor, actor],
              (saveError) => {
                if (saveError) {
                  connection.end();
                  console.error("Failed to save collection result:", saveError);
                  res
                    .status(500)
                    .json({ error: "Failed to save collection results." });
                  return;
                }
                saveNext();
              },
            );
          };
          saveNext();
        },
      );
    },
  );
});

router.post("/prod-plan-data/:collectId/close", (req, res) => {
  const collectId = parseInt(req.params.collectId, 10);
  const accepted = Number.parseInt(req.body.accepted, 10);
  const rejected = Number.parseInt(req.body.rejected, 10);
  if (!Number.isInteger(collectId) || collectId < 1) {
    res.status(400).json({ error: "Invalid collection ID." });
    return;
  }

  const connection = mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    port: 3306,
    database: "quality",
  });
  const actor =
    req.session?.user?.username ||
    req.session?.user_id ||
    req.user ||
    req.body.closedBy ||
    "SYSTEM";

  connection.query(
    `SELECT PRODUCT_COLLECT_ID, PRD_INSP_PLN_SYSID, CLOSED, LOT_SIZE
     FROM PRODUCT_PLAN_DATA
     WHERE PRODUCT_COLLECT_ID = ?`,
    [collectId],
    (headerError, headers) => {
      if (headerError || headers.length === 0) {
        connection.end();
        if (headerError) {
          console.error("Failed to validate collection close:", headerError);
          res.status(500).json({ error: "Failed to validate collection." });
        } else {
          res.status(404).json({ error: "Collection not found." });
        }
        return;
      }

      const header = headers[0];
      if (
        !Number.isInteger(accepted) ||
        !Number.isInteger(rejected) ||
        accepted < 0 ||
        rejected < 0 ||
        accepted + rejected !== Number(header.LOT_SIZE)
      ) {
        connection.end();
        res.status(400).json({
          error: "Accepted plus Rejected must equal the collection Lot Size.",
        });
        return;
      }
      if (header.CLOSED === "Y") {
        connection.end();
        res.status(409).json({ error: "This collection is already closed." });
        return;
      }
      if (!header.PRD_INSP_PLN_SYSID) {
        connection.end();
        res.status(400).json({
          error: "A collection cannot be closed without an inspection plan.",
        });
        return;
      }

      connection.query(
        `SELECT pic.CHAR_NUMBER,
                result.SAMPLE_SIZE,
                result.RESULT
         FROM PRD_INSP_PLN_CHR pic
         LEFT JOIN PRODUCT_PLAN_DATA_CHAR result
           ON result.PRODUCT_COLLECT_ID = ?
          AND result.CHAR_NUMBER = pic.CHAR_NUMBER
         WHERE pic.PRD_INSP_PLN_SYSID = ?`,
        [collectId, header.PRD_INSP_PLN_SYSID],
        (characteristicError, characteristics) => {
          if (characteristicError) {
            connection.end();
            console.error(
              "Failed to validate collection characteristics:",
              characteristicError,
            );
            res.status(500).json({
              error: "Failed to validate collection characteristics.",
            });
            return;
          }
          if (characteristics.length === 0) {
            connection.end();
            res
              .status(400)
              .json({ error: "The associated plan has no characteristics." });
            return;
          }

          const incomplete = characteristics.filter(
            (row) =>
              row.SAMPLE_SIZE === null ||
              row.SAMPLE_SIZE === undefined ||
              !["Pass", "Fail"].includes(String(row.RESULT || "").trim()),
          );
          if (incomplete.length > 0) {
            connection.end();
            res.status(409).json({
              error: `${incomplete.length} characteristic row(s) still need a sample size and a Pass or Fail result.`,
              incompleteCharacteristics: incomplete.map(
                (row) => row.CHAR_NUMBER,
              ),
            });
            return;
          }

          connection.query(
            `UPDATE PRODUCT_PLAN_DATA
             SET CLOSED = 'Y',
                 CLOSED_DATE = NOW(),
                 ACCEPTED = ?,
                 REJECTED = ?,
                 MODIFIED_BY = ?,
                 MODIFIED_DATE = NOW()
             WHERE PRODUCT_COLLECT_ID = ?
               AND (CLOSED IS NULL OR CLOSED <> 'Y')`,
            [accepted, rejected, actor, collectId],
            (closeError, result) => {
              connection.end();
              if (closeError) {
                console.error("Failed to close collection:", closeError);
                res
                  .status(500)
                  .json({ error: "Failed to close collection." });
                return;
              }
              if (result.affectedRows === 0) {
                res.status(409).json({
                  error: "Collection was closed by another request.",
                });
                return;
              }
              res.json({ success: true, closedBy: actor });
            },
          );
        },
      );
    },
  );
});

// GET - List inspection plans, optionally narrowed by collection header fields
router.get("/insp-plans", (req, res) => {
  const productId = String(req.query.productId || "").trim();
  const productRevLevel = String(req.query.productRevLevel || "").trim();
  const operationNo = String(req.query.operationNo || "").trim();
  const connection = mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    port: 3306,
    database: "quality",
  });

  const conditions = [];
  const values = [];
  if (productId) {
    conditions.push("PRODUCT_ID LIKE ?");
    values.push(`%${productId}%`);
  }
  if (productRevLevel) {
    conditions.push("PRODUCT_REV_LEVEL LIKE ?");
    values.push(`%${productRevLevel}%`);
  }
  if (operationNo) {
    conditions.push("OPERATION_NO LIKE ?");
    values.push(`%${operationNo}%`);
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";
  connection.query(
    `SELECT PRD_INSP_PLN_SYSID, PRODUCT_ID, PRODUCT_REV_LEVEL,
            OPERATION_NO, PLAN_NAME, PLAN_REV_LEVEL
     FROM PRODUCT_INSP_PLAN
     ${whereClause}
     ORDER BY PRODUCT_ID, OPERATION_NO, PRODUCT_REV_LEVEL, PRD_INSP_PLN_SYSID`,
    values,
    (error, rows) => {
      connection.end();
      if (error) {
        console.error("Failed to retrieve inspection plans:", error);
        res.status(500).json({ error: "Failed to retrieve inspection plans." });
        return;
      }
      res.json(rows || []);
    },
  );
});

// GET - Check if PRODUCT_INSP_PLAN exists with matching PRODUCT_ID and REVISION
router.get(
  "/insp-plan/:productId/:productRevLevel/:operationNo",
  (req, res) => {
    const productId = req.params.productId;
    const productRevLevel = req.params.productRevLevel;
    const operationNo = req.params.operationNo;

    try {
      const connection = mysql.createConnection({
        host: process.env.DB_HOST,
        user: process.env.DB_USER,
        password: process.env.DB_PASS,
        port: 3306,
        database: "quality",
      });

      connection.connect((err) => {
        if (err) {
          console.error("Error connecting to DB:", err.message);
          return res
            .status(500)
            .json({ error: "DB connection failed", detail: err.message });
        }

        const query = `SELECT * FROM PRODUCT_INSP_PLAN WHERE PRODUCT_ID = ? AND PRODUCT_REV_LEVEL = ? AND OPERATION_NO = ?`;
        connection.query(
          query,
          [productId, productRevLevel, operationNo],
          (err, rows) => {
            if (err) {
              console.error("Failed to query PRODUCT_INSP_PLAN:", err);
              return res
                .status(500)
                .json({ error: "Query failed", detail: err.message });
            }
            res.json({ found: rows.length > 0, records: rows });
            connection.end();
          },
        );
      });
    } catch (err) {
      console.error("Exception in /insp-plan:", err.message);
      res
        .status(500)
        .json({ error: "Exception occurred", detail: err.message });
    }
  },
);

module.exports = router;
