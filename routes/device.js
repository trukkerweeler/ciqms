const express = require("express");
const router = express.Router();
const mysql = require("mysql2");
const fs = require("fs");
const path = require("path");
// update for updating

function validateDeviceType(connection, deviceType, callback) {
  if (!deviceType) {
    callback(null);
    return;
  }

  connection.query(
    "SELECT DEVICE_TYPE FROM DEVICE_TYPE WHERE DEVICE_TYPE = ?",
    [deviceType],
    (err, rows) => {
      if (err) {
        callback(err);
        return;
      }

      if (rows.length === 0) {
        const validationError = new Error(
          "DEVICE_TYPE must be selected from the available values",
        );
        validationError.code = "INVALID_DEVICE_TYPE";
        callback(validationError);
        return;
      }

      callback(null);
    },
  );
}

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

      const query = `UPDATE DEVICES SET NEXT_DATE = ? WHERE DEVICE_ID = ?`;

      const values = [req.body.NEXT_DATE, req.body.DEVICE_ID];

      connection.query(query, values, (err) => {
        if (err) {
          console.error("Failed to update device: " + err);
          res.sendStatus(500);
          return;
        }
        res.sendStatus(204);
      });

      connection.end();
    });
  } catch (err) {
    console.error("Error connecting to DB: ", err);
    res.sendStatus(500);
  }
});

// ==================================================
// Get all records
router.get("/", async (req, res) => {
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

      // const query = `SELECT * FROM DEVICES`;
      const query = `SELECT * FROM DEVICES WHERE STATUS != 'D' ORDER BY DEVICE_ID`;

      connection.query(query, (err, rows) => {
        if (err) {
          console.error("Failed to query for devices: " + err);
          res.sendStatus(500);
          return;
        }
        if (rows.length === 0) {
          res.json([]);
        } else {
          res.json(rows);
        }
      });

      connection.end();
    });
  } catch (err) {
    console.error("Error connecting to DB: ", err);
    res.sendStatus(500);
  }
});

// ==================================================
// Get a single record by id
router.get("/:id", async (req, res) => {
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

      const query = `SELECT d.*, dn.DEVICE_NOTE FROM DEVICES d LEFT JOIN DEVICE_NOTES dn ON d.DEVICE_ID = dn.DEVICE_ID WHERE d.DEVICE_ID = ?`;

      connection.query(query, [req.params.id], (err, rows) => {
        if (err) {
          console.error("Failed to query for device: " + err);
          res.sendStatus(500);
          return;
        }
        if (rows.length === 0) {
          res.json([]);
        } else {
          res.json(rows[0]);
        }
      });

      connection.end();
    });
  } catch (err) {
    console.error("Error connecting to DB: ", err);
    res.sendStatus(500);
  }
});

// ==================================================
// Create a new record
router.post("/create", async (req, res) => {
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

      const deviceType = String(req.body.DEVICE_TYPE || "")
        .trim()
        .toUpperCase();

      validateDeviceType(connection, deviceType, (validationError) => {
        if (validationError) {
          connection.end();
          if (validationError.code === "INVALID_DEVICE_TYPE") {
            return res.status(400).json({ error: validationError.message });
          }
          console.error("Failed to validate device type: " + validationError);
          return res.sendStatus(500);
        }

        const query = `INSERT INTO DEVICES (DEVICE_ID, NAME, STATUS, DEVICE_TYPE, MANUFACTURER_NAME, MODEL, SERIAL_NUMBER, MAJOR_LOCATION, MINOR_LOCATION, PURCHASE_DATE, NEXT_DATE, CREATE_BY, CREATE_DATE, PURCHASE_PRICE) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        const values = [
          req.body.DEVICE_ID,
          req.body.NAME,
          req.body.STATUS,
          deviceType || null,
          req.body.MANUFACTURER_NAME,
          req.body.MODEL,
          req.body.SERIAL_NUMBER,
          req.body.MAJOR_LOCATION,
          req.body.MINOR_LOCATION,
          req.body.PURCHASE_DATE,
          req.body.NEXT_DATE,
          req.body.CREATE_BY,
          req.body.CREATE_DATE,
          req.body.PURCHASE_PRICE,
        ];

        connection.query(query, values, (err) => {
          if (err) {
            console.error("Failed to insert device: " + err);
            res.sendStatus(500);
            connection.end();
            return;
          }

          // After successful device creation, check/create calibration folder
          const deviceId = req.body.DEVICE_ID;
          const calibrationBasePath =
            "K:\\Quality - Records\\7150 - Calibration\\Calibration";

          try {
            // Check if the base calibration directory exists
            if (fs.existsSync(calibrationBasePath)) {
              // Read all folders in the calibration directory
              const folders = fs
                .readdirSync(calibrationBasePath, { withFileTypes: true })
                .filter((dirent) => dirent.isDirectory())
                .map((dirent) => dirent.name);

              // Check if any folder starts with the DEVICE_ID
              const existingFolder = folders.find((folder) =>
                folder.startsWith(deviceId),
              );

              if (!existingFolder) {
                // Create new folder with DEVICE_ID name
                const newFolderPath = path.join(calibrationBasePath, deviceId);
                fs.mkdirSync(newFolderPath, { recursive: true });
                console.log(`Created calibration folder: ${newFolderPath}`);
              } else {
                console.log(
                  `Calibration folder already exists: ${existingFolder}`,
                );
              }
            } else {
              console.warn(
                `Calibration base directory does not exist: ${calibrationBasePath}`,
              );
            }
          } catch (folderError) {
            console.error(
              "Error checking/creating calibration folder: " + folderError,
            );
            // Don't fail the device creation if folder operations fail
          }

          res.json({ message: "Record created successfully" });
          connection.end();
        });
      });
    });
  } catch (err) {
    console.error("Error connecting to DB: ", err);
    res.sendStatus(500);
  }
});

// ==================================================
// Update a record by id
router.put("/editdevice", async (req, res) => {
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

      const query = `UPDATE DEVICES SET NAME = ?, DEVICE_TYPE = ?, MANUFACTURER_NAME = ?, MODEL = ?, SERIAL_NUMBER = ?, MAJOR_LOCATION = ?, MINOR_LOCATION = ?, PURCHASE_DATE = ?, PURCHASE_PRICE = ?, MODIFIED_BY = ?, MODIFIED_DATE = ? WHERE DEVICE_ID = ?`;

      const values = [
        req.body.NAME,
        req.body.DEVICE_TYPE,
        req.body.MANUFACTURER_NAME,
        req.body.MODEL,
        req.body.SERIAL_NUMBER,
        req.body.MAJOR_LOCATION,
        req.body.MINOR_LOCATION,
        req.body.PURCHASE_DATE,
        req.body.PURCHASE_PRICE,
        req.body.MODIFIED_BY,
        req.body.MODIFIED_DATE,
        req.body.DEVICE_ID,
      ];

      connection.query(query, values, (err) => {
        if (err) {
          console.error("Failed to update device: " + err);
          res.sendStatus(500);
          return;
        }
        res.json({ message: "Record updated successfully" });
      });

      connection.end();
    });
  } catch (err) {
    console.error("Error connecting to DB: ", err);
    res.sendStatus(500);
  }
});

// ==================================================
// Edit devcal record
router.put("/editdevcal", async (req, res) => {
  // console.log("Request body: ", req.body); // Log the request body for debugging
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

      // Build dynamic SET clause and values array based on req.body
      const allowedFields = [
        "ASSI_EMPLOYEE_ID",
        "DAYS_REMAINING",
        "STATUS",
        "NEXT_DATE",
        "SPECIAL_INTERVAL",
        "STANDARD_INTERVAL",
        "WARNING_INTERVAL",
        "MODIFIED_BY",
        "MODIFIED_DATE",
      ];

      const setClauses = [];
      const values = [];

      allowedFields.forEach((field) => {
        if (req.body[field] !== undefined) {
          setClauses.push(`${field} = ?`);
          values.push(req.body[field]);
        }
      });

      // Always require DEVICE_ID for WHERE clause
      if (!req.body.DEVICE_ID) {
        res.status(400).json({ error: "DEVICE_ID is required" });
        connection.end();
        return;
      }

      // Ensure at least one field is being updated
      if (setClauses.length === 0) {
        res.status(400).json({ error: "No valid fields provided for update" });
        connection.end();
        return;
      }

      const query = `UPDATE DEVICES SET ${setClauses.join(
        ", ",
      )} WHERE DEVICE_ID = ?`;
      values.push(req.body.DEVICE_ID);

      connection.query(query, values, (err) => {
        if (err) {
          console.error("Failed to update device calibration: " + err);
          res.sendStatus(500);
          connection.end();
          return;
        }
        res.json({ message: "Record updated successfully" });
        connection.end();
      });
    });
  } catch (err) {
    console.error("Error connecting to DB: ", err);
    res.sendStatus(500);
  }
});

// ==================================================
// Delete a record by id
router.delete("/delete", async (req, res) => {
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

      const query = `DELETE FROM DEVICES WHERE DEVICE_ID = ?`;

      connection.query(query, [req.body.DEVICE_ID], (err) => {
        if (err) {
          console.error("Failed to delete device: " + err);
          res.sendStatus(500);
          return;
        }
        res.json({ message: "Record deleted successfully" });
      });

      connection.end();
    });
  } catch (err) {
    console.error("Error connecting to DB: ", err);
    res.sendStatus(500);
  }
});

router.put("/savenote", async (req, res) => {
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

      const { id, notes } = req.body;

      const upsertQuery = `
        INSERT INTO DEVICE_NOTES (DEVICE_ID, DEVICE_NOTE)
        VALUES (?, ?)
        ON DUPLICATE KEY UPDATE DEVICE_NOTE = VALUES(DEVICE_NOTE)
      `;
      connection.query(upsertQuery, [id, notes], (err) => {
        if (err) {
          console.error("Failed to save device note: " + err);
          res.sendStatus(500);
          connection.end();
          return;
        }
        res.json({ message: "Note saved successfully" });
        connection.end();
      });
      return;
    });
  } catch (err) {
    console.error("Error connecting to DB: ", err);
    res.sendStatus(500);
  }
});

// ==================================================
// Get device instruction (single record per device)
router.get("/instructions/:id", async (req, res) => {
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
        return res.status(500).json({ error: "Database connection failed" });
      }

      const query = `
        SELECT DEVICE_ID, INSTRUCTIONS, CREATE_DATE, CREATE_BY
        FROM DEVICE_INSTR
        WHERE DEVICE_ID = ?
      `;

      connection.query(query, [req.params.id], (err, results) => {
        connection.end();

        if (err) {
          console.error("Error fetching instruction: " + err);
          return res.status(500).json({ error: "Failed to fetch instruction" });
        }

        res.json({ instructions: results || [] });
      });
    });
  } catch (err) {
    console.error("Error: ", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ==================================================
// Save device instruction (prepend new to existing, maintaining history)
router.post("/instructions", async (req, res) => {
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
        return res.status(500).json({ error: "Database connection failed" });
      }

      // First, fetch existing instructions
      const selectQuery = `
        SELECT INSTRUCTIONS
        FROM DEVICE_INSTR
        WHERE DEVICE_ID = ?
        LIMIT 1
      `;

      connection.query(selectQuery, [req.body.DEVICE_ID], (err, results) => {
        if (err) {
          connection.end();
          console.error("Error fetching existing instruction: " + err);
          return res.status(500).json({ error: "Failed to fetch instruction" });
        }

        // Get existing instructions or empty string
        const existingInstructions =
          results.length > 0 ? results[0].INSTRUCTIONS : "";

        // Create timestamp
        const now = new Date();
        const timestamp = now.toLocaleString();
        const createDate = now.toISOString().slice(0, 19).replace("T", " ");

        // Prepend new instruction with timestamp and separator
        let combinedInstructions = `${timestamp} - Added by ${req.body.CREATE_BY}\n${req.body.INSTRUCTIONS}`;

        if (existingInstructions && existingInstructions.trim()) {
          combinedInstructions += `\n\n${"─".repeat(60)}\n\n${existingInstructions}`;
        }

        // Now insert or update with combined instructions
        const upsertQuery = `
          INSERT INTO DEVICE_INSTR 
          (DEVICE_ID, INSTRUCTIONS, CREATE_DATE, CREATE_BY)
          VALUES (?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
          INSTRUCTIONS = VALUES(INSTRUCTIONS),
          CREATE_DATE = VALUES(CREATE_DATE),
          CREATE_BY = VALUES(CREATE_BY)
        `;

        const values = [
          req.body.DEVICE_ID,
          combinedInstructions,
          createDate,
          req.body.CREATE_BY,
        ];

        connection.query(upsertQuery, values, (err) => {
          connection.end();

          if (err) {
            console.error("Error saving instruction: " + err);
            return res
              .status(500)
              .json({ error: "Failed to save instruction" });
          }

          res.json({ message: "Instruction saved successfully" });
        });
      });
    });
  } catch (err) {
    console.error("Error: ", err);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
