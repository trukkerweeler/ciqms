const express = require("express");
const mysql = require("mysql2");
const router = express.Router();

function createConnection() {
  return mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    port: 3306,
    database: "quality",
  });
}

function normalizeDeviceType(value) {
  return String(value || "")
    .trim()
    .toUpperCase();
}

router.get("/", (req, res) => {
  const connection = createConnection();

  connection.connect((err) => {
    if (err) {
      console.error("Database connection failed:", err);
      return res.status(500).json({ error: "Database connection failed" });
    }

    connection.query(
      "SELECT DEVICE_TYPE, DESCRIPTION FROM DEVICE_TYPE ORDER BY DEVICE_TYPE",
      (err, results) => {
        connection.end();

        if (err) {
          console.error("Failed to load device types:", err);
          return res
            .status(500)
            .json({ error: "Failed to load device types" });
        }

        res.json(results);
      },
    );
  });
});

router.get("/:deviceType", (req, res) => {
  const connection = createConnection();
  const deviceType = normalizeDeviceType(req.params.deviceType);

  connection.connect((err) => {
    if (err) {
      console.error("Database connection failed:", err);
      return res.status(500).json({ error: "Database connection failed" });
    }

    connection.query(
      "SELECT DEVICE_TYPE, DESCRIPTION FROM DEVICE_TYPE WHERE DEVICE_TYPE = ?",
      [deviceType],
      (err, results) => {
        connection.end();

        if (err) {
          console.error("Failed to load device type:", err);
          return res
            .status(500)
            .json({ error: "Failed to load device type" });
        }

        if (results.length === 0) {
          return res.status(404).json({ error: "Device type not found" });
        }

        res.json(results[0]);
      },
    );
  });
});

router.post("/", (req, res) => {
  const deviceType = normalizeDeviceType(req.body.device_type);
  const description = String(req.body.description || "").trim();

  if (!deviceType) {
    return res.status(400).json({ error: "Device type is required" });
  }

  if (deviceType.length > 16) {
    return res
      .status(400)
      .json({ error: "Device type cannot exceed 16 characters" });
  }

  if (description.length > 40) {
    return res
      .status(400)
      .json({ error: "Description cannot exceed 40 characters" });
  }

  const connection = createConnection();
  connection.connect((err) => {
    if (err) {
      console.error("Database connection failed:", err);
      return res.status(500).json({ error: "Database connection failed" });
    }

    connection.query(
      "INSERT INTO DEVICE_TYPE (DEVICE_TYPE, DESCRIPTION) VALUES (?, ?)",
      [deviceType, description || null],
      (err) => {
        connection.end();

        if (err) {
          if (err.code === "ER_DUP_ENTRY") {
            return res.status(409).json({ error: "Device type already exists" });
          }
          console.error("Failed to create device type:", err);
          return res
            .status(500)
            .json({ error: "Failed to create device type" });
        }

        res.status(201).json({
          message: "Device type created successfully",
          DEVICE_TYPE: deviceType,
        });
      },
    );
  });
});

router.put("/:deviceType", (req, res) => {
  const deviceType = normalizeDeviceType(req.params.deviceType);
  const description = String(req.body.description || "").trim();

  if (description.length > 40) {
    return res
      .status(400)
      .json({ error: "Description cannot exceed 40 characters" });
  }

  const connection = createConnection();
  connection.connect((err) => {
    if (err) {
      console.error("Database connection failed:", err);
      return res.status(500).json({ error: "Database connection failed" });
    }

    connection.query(
      "UPDATE DEVICE_TYPE SET DESCRIPTION = ? WHERE DEVICE_TYPE = ?",
      [description || null, deviceType],
      (err, result) => {
        connection.end();

        if (err) {
          console.error("Failed to update device type:", err);
          return res
            .status(500)
            .json({ error: "Failed to update device type" });
        }

        if (result.affectedRows === 0) {
          return res.status(404).json({ error: "Device type not found" });
        }

        res.json({ message: "Device type updated successfully" });
      },
    );
  });
});

router.delete("/:deviceType", (req, res) => {
  const deviceType = normalizeDeviceType(req.params.deviceType);
  const connection = createConnection();

  connection.connect((err) => {
    if (err) {
      console.error("Database connection failed:", err);
      return res.status(500).json({ error: "Database connection failed" });
    }

    connection.query(
      "SELECT DEVICE_ID FROM DEVICES WHERE DEVICE_TYPE = ? LIMIT 1",
      [deviceType],
      (err, devices) => {
        if (err) {
          connection.end();
          console.error("Failed to check device type usage:", err);
          return res.status(500).json({ error: "Failed to delete device type" });
        }

        if (devices.length > 0) {
          connection.end();
          return res.status(409).json({
            error: "Device type is in use and cannot be deleted",
          });
        }

        connection.query(
          "DELETE FROM DEVICE_TYPE WHERE DEVICE_TYPE = ?",
          [deviceType],
          (err, result) => {
            connection.end();

            if (err) {
              console.error("Failed to delete device type:", err);
              return res
                .status(500)
                .json({ error: "Failed to delete device type" });
            }

            if (result.affectedRows === 0) {
              return res.status(404).json({ error: "Device type not found" });
            }

            res.json({ message: "Device type deleted successfully" });
          },
        );
      },
    );
  });
});

module.exports = router;
