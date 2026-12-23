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

router.get("/", (req, res) => {
  const connection = createConnection();

  connection.connect((err) => {
    if (err) {
      console.error("Database connection failed:", err);
      return res.status(500).json({ error: "Database connection failed" });
    }

    connection.query(
      "SELECT SUBJECT, DESCRIPTION FROM INPUT_SUBJECT ORDER BY SUBJECT",
      (err, results) => {
        connection.end();

        if (err) {
          console.error("Database query failed:", err);
          return res.status(500).json({ error: "Failed to load input subjects" });
        }

        res.json(results);
      },
    );
  });
});

router.get("/:subject", (req, res) => {
  const connection = createConnection();
  const subject = req.params.subject.trim().toUpperCase();

  connection.connect((err) => {
    if (err) {
      console.error("Database connection failed:", err);
      return res.status(500).json({ error: "Database connection failed" });
    }

    connection.query(
      "SELECT SUBJECT, DESCRIPTION FROM INPUT_SUBJECT WHERE SUBJECT = ?",
      [subject],
      (err, results) => {
        connection.end();

        if (err) {
          console.error("Database query failed:", err);
          return res
            .status(500)
            .json({ error: "Failed to load input subject" });
        }

        if (results.length === 0) {
          return res.status(404).json({ error: "Input subject not found" });
        }

        res.json(results[0]);
      },
    );
  });
});

router.post("/", (req, res) => {
  const subject = String(req.body.subject || "").trim().toUpperCase();
  const description = String(req.body.description || "").trim();

  if (!subject) {
    return res.status(400).json({ error: "Input subject is required" });
  }

  if (subject.length > 16) {
    return res
      .status(400)
      .json({ error: "Input subject cannot exceed 16 characters" });
  }

  if (description.length > 100) {
    return res
      .status(400)
      .json({ error: "Description cannot exceed 100 characters" });
  }

  const connection = createConnection();

  connection.connect((err) => {
    if (err) {
      console.error("Database connection failed:", err);
      return res.status(500).json({ error: "Database connection failed" });
    }

    connection.query(
      "INSERT INTO INPUT_SUBJECT (SUBJECT, DESCRIPTION) VALUES (?, ?)",
      [subject, description || null],
      (err) => {
        connection.end();

        if (err) {
          if (err.code === "ER_DUP_ENTRY") {
            return res.status(409).json({ error: "Input subject already exists" });
          }
          console.error("Database insert failed:", err);
          return res.status(500).json({ error: "Failed to create input subject" });
        }

        res.status(201).json({
          message: "Input subject created successfully",
          SUBJECT: subject,
        });
      },
    );
  });
});

router.put("/:subject", (req, res) => {
  const subject = req.params.subject.trim().toUpperCase();
  const description = String(req.body.description || "").trim();

  if (description.length > 100) {
    return res
      .status(400)
      .json({ error: "Description cannot exceed 100 characters" });
  }

  const connection = createConnection();

  connection.connect((err) => {
    if (err) {
      console.error("Database connection failed:", err);
      return res.status(500).json({ error: "Database connection failed" });
    }

    connection.query(
      "UPDATE INPUT_SUBJECT SET DESCRIPTION = ? WHERE SUBJECT = ?",
      [description || null, subject],
      (err, result) => {
        connection.end();

        if (err) {
          console.error("Database update failed:", err);
          return res
            .status(500)
            .json({ error: "Failed to update input subject" });
        }

        if (result.affectedRows === 0) {
          return res.status(404).json({ error: "Input subject not found" });
        }

        res.json({
          message: "Input subject updated successfully",
          SUBJECT: subject,
        });
      },
    );
  });
});

router.delete("/:subject", (req, res) => {
  const subject = req.params.subject.trim().toUpperCase();
  const connection = createConnection();

  connection.connect((err) => {
    if (err) {
      console.error("Database connection failed:", err);
      return res.status(500).json({ error: "Database connection failed" });
    }

    connection.query(
      "SELECT COUNT(*) AS count FROM PEOPLE_INPUT WHERE SUBJECT = ?",
      [subject],
      (err, results) => {
        if (err) {
          connection.end();
          console.error("Database query failed:", err);
          return res
            .status(500)
            .json({ error: "Failed to check input subject usage" });
        }

        if (results[0].count > 0) {
          connection.end();
          return res.status(409).json({
            error: "Cannot delete input subject because it is used by inputs",
          });
        }

        connection.query(
          "DELETE FROM INPUT_SUBJECT WHERE SUBJECT = ?",
          [subject],
          (err, result) => {
            connection.end();

            if (err) {
              console.error("Database delete failed:", err);
              return res
                .status(500)
                .json({ error: "Failed to delete input subject" });
            }

            if (result.affectedRows === 0) {
              return res.status(404).json({ error: "Input subject not found" });
            }

            res.json({
              message: "Input subject deleted successfully",
              SUBJECT: subject,
            });
          },
        );
      },
    );
  });
});

module.exports = router;
