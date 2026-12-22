const express = require("express");
const mysql = require("mysql2");
const router = express.Router();

// ==================================================
// Set next due for device
router.post("/nextdue", async (req, res) => {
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
        console.error("Error connecting: " + err.stack);
        res.sendStatus(500);
        return;
      }

      // First, get the current NEXT_DATE for the device
      const selectQuery = `SELECT NEXT_DATE FROM DEVICES WHERE DEVICE_ID = ?`;

      connection.query(selectQuery, [req.body.DEVICE_ID], (err, rows) => {
        if (err) {
          console.error("Failed to query current device date: " + err);
          res.sendStatus(500);
          connection.end();
          return;
        }

        const newDate = new Date(req.body.NEXT_DATE);
        let shouldUpdate = true;

        // If device exists and has a current NEXT_DATE, compare dates
        if (rows.length > 0 && rows[0].NEXT_DATE) {
          const currentDate = new Date(rows[0].NEXT_DATE);
          // Only update if the new date is later than the current date
          shouldUpdate = newDate > currentDate;
        }

        if (shouldUpdate) {
          // Update the device with the new date
          const updateQuery = `UPDATE DEVICES SET NEXT_DATE = ? WHERE DEVICE_ID = ?`;
          const values = [req.body.NEXT_DATE, req.body.DEVICE_ID];

          connection.query(updateQuery, values, (err) => {
            if (err) {
              console.error("Failed to update device: " + err);
              res.sendStatus(500);
            } else {
              res.sendStatus(204);
            }
            connection.end();
          });
        } else {
          // Don't update, but return success since the calibration was still recorded
          console.log(
            `Skipped updating device ${req.body.DEVICE_ID} - new date ${req.body.NEXT_DATE} is not later than current date ${rows[0].NEXT_DATE}`
          );
          res.sendStatus(204);
          connection.end();
        }
      });
    });
  } catch (err) {
    console.error("Error connecting to DB: ", err);
    res.sendStatus(500);
  }
});

// ==================================================
// Get all records
router.get("/", async (_, res) => {
  try {
    const connection = mysql.createConnection({
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASS,
      port: 3306,
      database: "quality",
    });

    const query = `SELECT * FROM CALIBRATIONS`;

    connection.query(query, (err, rows) => {
      if (err) {
        console.error("Failed to query for getallcalibrations: " + err);
        res.sendStatus(500);
        return;
      }
      res.json(rows);
    });

    connection.end();
  } catch (err) {
    console.error("Error connecting to DB:", err);
    res.sendStatus(500);
  }
});

// ==================================================
// Get completed and overdue calibration counts for the last 12 months
router.get("/report-12months", async (_, res) => {
  try {
    const connection = mysql.createConnection({
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASS,
      port: 3306,
      database: "quality",
    });

    const query = `
      WITH RECURSIVE report_months AS (
        SELECT DATE_FORMAT(CURDATE(), '%Y-%m-01') AS month_start
        UNION ALL
        SELECT DATE_SUB(month_start, INTERVAL 1 MONTH)
        FROM report_months
        WHERE month_start > DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 11 MONTH), '%Y-%m-01')
      ),
      device_snapshots AS (
        SELECT
          rm.month_start,
          d.DEVICE_ID,
          d.NEXT_DATE AS device_next_date,
          c.CALIBRATION_ID,
          c.CALIBRATE_DATE AS calibration_due_date,
          ROW_NUMBER() OVER (
            PARTITION BY rm.month_start, d.DEVICE_ID
            ORDER BY c.CREATE_DATE DESC, c.CALIBRATION_ID DESC
          ) AS snapshot_rank
        FROM report_months rm
        CROSS JOIN DEVICES d
        LEFT JOIN CALIBRATIONS c
          ON c.DEVICE_ID = d.DEVICE_ID
          AND c.CREATE_DATE < rm.month_start
        WHERE COALESCE(d.STATUS, '') <> 'D'
          AND UPPER(TRIM(COALESCE(d.MAJOR_LOCATION, ''))) <> 'LOCKUP'
      )
      SELECT
        DATE_FORMAT(rm.month_start, '%Y-%m') AS month_key,
        DATE_FORMAT(rm.month_start, '%b %Y') AS month_label,
        (
          SELECT COUNT(*)
          FROM CALIBRATIONS c
          INNER JOIN DEVICES d ON d.DEVICE_ID = c.DEVICE_ID
          WHERE COALESCE(d.STATUS, '') <> 'D'
            AND UPPER(TRIM(COALESCE(d.MAJOR_LOCATION, ''))) <> 'LOCKUP'
            AND c.CREATE_DATE >= rm.month_start
            AND c.CREATE_DATE < DATE_ADD(rm.month_start, INTERVAL 1 MONTH)
        ) AS completed,
        (
          SELECT COUNT(*)
          FROM device_snapshots ds
          WHERE ds.month_start = rm.month_start
            AND ds.snapshot_rank = 1
            AND CASE
              WHEN ds.CALIBRATION_ID IS NOT NULL
                THEN ds.calibration_due_date
              ELSE ds.device_next_date
            END IS NOT NULL
            AND YEAR(
              CASE
                WHEN ds.CALIBRATION_ID IS NOT NULL
                  THEN ds.calibration_due_date
                ELSE ds.device_next_date
              END
            ) > 0
            AND CASE
              WHEN ds.CALIBRATION_ID IS NOT NULL
                THEN ds.calibration_due_date
              ELSE ds.device_next_date
            END < rm.month_start
        ) AS overdue
      FROM report_months rm
      ORDER BY rm.month_start
    `;

    connection.query(query, (err, rows) => {
      connection.end();

      if (err) {
        console.error(
          "Failed to query the 12-month calibration report: " + err,
        );
        res.sendStatus(500);
        return;
      }

      res.json({
        labels: rows.map((row) => row.month_label),
        months: rows.map((row) => row.month_key),
        completed: rows.map((row) => Number(row.completed)),
        overdue: rows.map((row) => Number(row.overdue)),
      });
    });
  } catch (err) {
    console.error("Error connecting to DB for calibration report: ", err);
    res.sendStatus(500);
  }
});

// ==================================================
// Get records behind the completed and overdue report trend lines
router.get("/report-details/:reportType", async (req, res) => {
  const { reportType } = req.params;
  const { month } = req.query;

  if (!["completed", "overdue"].includes(reportType)) {
    res.status(400).json({ error: "Invalid calibration report type." });
    return;
  }

  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || "")) {
    res.status(400).json({ error: "A month in YYYY-MM format is required." });
    return;
  }

  const monthStart = `${month}-01`;
  const completedQuery = `
    SELECT
      c.CALIBRATION_ID,
      c.DEVICE_ID,
      c.CREATE_DATE AS COMPLETED_DATE,
      c.CALIBRATE_DATE AS NEXT_DUE,
      c.CALIBRATED_BY,
      c.SUPPLIER_ID,
      c.EMPLOYEE_ID,
      c.RESULT,
      d.NAME AS DEVICE_NAME
    FROM CALIBRATIONS c
    INNER JOIN DEVICES d ON d.DEVICE_ID = c.DEVICE_ID
    WHERE COALESCE(d.STATUS, '') <> 'D'
      AND UPPER(TRIM(COALESCE(d.MAJOR_LOCATION, ''))) <> 'LOCKUP'
      AND c.CREATE_DATE >= ?
      AND c.CREATE_DATE < DATE_ADD(?, INTERVAL 1 MONTH)
    ORDER BY c.CREATE_DATE DESC, c.CALIBRATION_ID DESC
  `;
  const overdueQuery = `
    WITH device_snapshots AS (
      SELECT
        d.DEVICE_ID,
        d.NAME AS DEVICE_NAME,
        d.DEVICE_TYPE,
        d.MODEL,
        d.MAJOR_LOCATION,
        d.MINOR_LOCATION,
        d.NEXT_DATE AS DEVICE_NEXT_DATE,
        c.CALIBRATION_ID,
        c.CALIBRATE_DATE AS CALIBRATION_DUE_DATE,
        ROW_NUMBER() OVER (
          PARTITION BY d.DEVICE_ID
          ORDER BY c.CREATE_DATE DESC, c.CALIBRATION_ID DESC
        ) AS snapshot_rank
      FROM DEVICES d
      LEFT JOIN CALIBRATIONS c
        ON c.DEVICE_ID = d.DEVICE_ID
        AND c.CREATE_DATE < ?
      WHERE COALESCE(d.STATUS, '') <> 'D'
        AND UPPER(TRIM(COALESCE(d.MAJOR_LOCATION, ''))) <> 'LOCKUP'
    )
    SELECT
      ds.DEVICE_ID,
      ds.DEVICE_NAME,
      ds.DEVICE_TYPE,
      ds.MODEL,
      ds.MAJOR_LOCATION,
      ds.MINOR_LOCATION,
      CASE
        WHEN ds.CALIBRATION_ID IS NOT NULL
          THEN ds.CALIBRATION_DUE_DATE
        ELSE ds.DEVICE_NEXT_DATE
      END AS NEXT_DUE,
      DATEDIFF(
        ?,
        CASE
          WHEN ds.CALIBRATION_ID IS NOT NULL
            THEN ds.CALIBRATION_DUE_DATE
          ELSE ds.DEVICE_NEXT_DATE
        END
      ) AS DAYS_OVERDUE
    FROM device_snapshots ds
    WHERE ds.snapshot_rank = 1
      AND CASE
        WHEN ds.CALIBRATION_ID IS NOT NULL
          THEN ds.CALIBRATION_DUE_DATE
        ELSE ds.DEVICE_NEXT_DATE
      END IS NOT NULL
      AND YEAR(
        CASE
          WHEN ds.CALIBRATION_ID IS NOT NULL
            THEN ds.CALIBRATION_DUE_DATE
          ELSE ds.DEVICE_NEXT_DATE
        END
      ) > 0
      AND CASE
        WHEN ds.CALIBRATION_ID IS NOT NULL
          THEN ds.CALIBRATION_DUE_DATE
        ELSE ds.DEVICE_NEXT_DATE
      END < ?
    ORDER BY NEXT_DUE, ds.DEVICE_ID
  `;

  try {
    const connection = mysql.createConnection({
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASS,
      port: 3306,
      database: "quality",
    });
    const query =
      reportType === "completed" ? completedQuery : overdueQuery;
    const params =
      reportType === "completed"
        ? [monthStart, monthStart]
        : [monthStart, monthStart, monthStart];

    connection.query(query, params, (err, rows) => {
      connection.end();

      if (err) {
        console.error(
          `Failed to query calibration ${reportType} report details: ${err}`,
        );
        res.sendStatus(500);
        return;
      }

      res.json(rows);
    });
  } catch (err) {
    console.error("Error connecting to DB for calibration details:", err);
    res.sendStatus(500);
  }
});

// ==================================================
// Get records by ID
router.get("/:id", async (req, res) => {
  const id = req.params.id;
  try {
    const connection = mysql.createConnection({
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASS,
      port: 3306,
      database: "quality",
    });

    const query = `SELECT * FROM CALIBRATIONS c WHERE c.DEVICE_ID = ? ORDER BY c.CALIBRATION_ID DESC`;

    connection.query(query, [id], (err, rows) => {
      if (err) {
        console.error("Failed to query for calibrations by device ID: " + err);
        res.sendStatus(500);
        return;
      }
      res.json(rows);
    });

    connection.end();
  } catch (err) {
    console.error("Error connecting to DB:", err);
    res.sendStatus(500);
  }
});

// ==================================================
// Create a new record
router.post("/", async (req, res) => {
  try {
    const connection = mysql.createConnection({
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASS,
      port: 3306,
      database: "quality",
    });
    // console.log('Creating new calibration record:', req.body);

    const query = `INSERT INTO CALIBRATIONS (CALIBRATION_ID, DEVICE_ID, CALIBRATE_DATE, CALIBRATED_BY, SUPPLIER_ID, EMPLOYEE_ID, RESULT, CREATE_DATE, CREATE_BY) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    const queryParams = [
      req.body.CALIBRATION_ID || null,
      req.body.DEVICE_ID,
      req.body.CALIBRATE_DATE,
      req.body.CALIBRATED_BY,
      req.body.SUPPLIER_ID || null,
      req.body.EMPLOYEE_ID || null,
      req.body.RESULT,
      req.body.CREATE_DATE,
      req.body.CREATE_BY,
    ];

    connection.query(query, queryParams, (err, result) => {
      if (err) {
        console.error("Failed to insert new calibration record: " + err);
        res.sendStatus(500);
        return;
      }
      res
        .status(201)
        .json({ message: "Record created successfully", id: result.insertId });
    });

    connection.end();
  } catch (err) {
    console.error("Error connecting to DB:", err);
    res.sendStatus(500);
  }
});

module.exports = router;
