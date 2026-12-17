const express = require("express");
const multer = require("multer");
const mysql = require("mysql2/promise");

const router = express.Router();
const MAX_FILE_SIZE = 25 * 1024 * 1024;
const ORIGINS = new Set(["Internal", "External", "Industry"]);
const DOCUMENT_TYPES = new Set([
  "Drawing",
  "Specification",
  "Communication",
  "Other",
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
});

function createDbConnection() {
  return mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    port: 3306,
    database: "quality",
  });
}

function getCurrentUser(req) {
  return (
    req.session?.user?.username ||
    req.session?.user_id ||
    req.user ||
    "SYSTEM"
  );
}

function encodeFileName(fileName) {
  return encodeURIComponent(fileName).replace(/['()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function parseUpload(req, res, callback) {
  upload.single("file")(req, res, (error) => {
    if (!error) {
      callback();
      return;
    }

    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({
        error: `File exceeds the ${MAX_FILE_SIZE / 1024 / 1024} MB limit.`,
      });
      return;
    }

    console.error("Product document upload error:", error);
    res.status(400).json({ error: "Unable to process the uploaded file." });
  });
}

router.get("/:productId", async (req, res) => {
  let connection;
  try {
    connection = await createDbConnection();
    const [rows] = await connection.execute(
      `SELECT DOCUMENT_ID, PRODUCT_ID, DOCUMENT_NAME, FILE_NAME, MIME_TYPE, FILE_SIZE,
              DOCUMENT_ORIGIN, DOCUMENT_TYPE, CREATE_BY, CREATE_DATE
       FROM PRODUCT_DOCUMENT
       WHERE PRODUCT_ID = ?
       ORDER BY CREATE_DATE DESC, DOCUMENT_ID DESC`,
      [req.params.productId],
    );
    res.json(rows);
  } catch (error) {
    console.error("Failed to retrieve product documents:", error);
    res.status(500).json({ error: "Unable to retrieve product documents." });
  } finally {
    if (connection) await connection.end();
  }
});

router.post("/", (req, res) => {
  parseUpload(req, res, async () => {
    const productId = String(req.body?.productId || "").trim();
    const documentName = String(req.body?.documentName || "").trim();
    const origin = String(req.body?.origin || "").trim();
    const documentType = String(req.body?.documentType || "").trim();

    if (!productId) {
      res.status(400).json({ error: "Product ID is required." });
      return;
    }
    if (!ORIGINS.has(origin)) {
      res.status(400).json({ error: "A valid document origin is required." });
      return;
    }
    if (!DOCUMENT_TYPES.has(documentType)) {
      res.status(400).json({ error: "A valid document type is required." });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: "A file is required." });
      return;
    }
    if (req.file.size === 0) {
      res.status(400).json({ error: "The selected file is empty." });
      return;
    }
    if (documentName.length > 255) {
      res.status(400).json({ error: "Document name cannot exceed 255 characters." });
      return;
    }

    let connection;
    try {
      connection = await createDbConnection();
      await connection.beginTransaction();

      const [products] = await connection.execute(
        "SELECT PRODUCT_ID FROM PRODUCT WHERE PRODUCT_ID = ?",
        [productId],
      );
      if (products.length === 0) {
        await connection.rollback();
        res.status(404).json({ error: "Product not found." });
        return;
      }

      const [idRows] = await connection.execute(
        "SELECT CURRENT_ID FROM SYSTEM_IDS WHERE TABLE_NAME = ? FOR UPDATE",
        ["PRODUCT_DOCUMENT"],
      );
      if (idRows.length === 0) {
        throw new Error(
          "PRODUCT_DOCUMENT is missing from SYSTEM_IDS. Run sql/create_product_document.sql.",
        );
      }

      const nextDocumentId = parseInt(idRows[0].CURRENT_ID, 10) + 1;
      if (
        !Number.isInteger(nextDocumentId) ||
        nextDocumentId < 1 ||
        nextDocumentId > 9999999
      ) {
        throw new Error("PRODUCT_DOCUMENT has exhausted its document IDs.");
      }
      const documentId = nextDocumentId
        .toString()
        .padStart(7, "0");
      await connection.execute(
        "UPDATE SYSTEM_IDS SET CURRENT_ID = ? WHERE TABLE_NAME = ?",
        [documentId, "PRODUCT_DOCUMENT"],
      );
      await connection.execute(
        `INSERT INTO PRODUCT_DOCUMENT
          (DOCUMENT_ID, PRODUCT_ID, DOCUMENT_NAME, FILE_NAME, MIME_TYPE, FILE_SIZE,
           DOCUMENT_ORIGIN, DOCUMENT_TYPE, FILE_DATA, CREATE_BY)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          documentId,
          productId,
          documentName || req.file.originalname,
          req.file.originalname,
          req.file.mimetype || "application/octet-stream",
          req.file.size,
          origin,
          documentType,
          req.file.buffer,
          getCurrentUser(req),
        ],
      );

      await connection.commit();
      res.status(201).json({
        DOCUMENT_ID: documentId,
        PRODUCT_ID: productId,
        DOCUMENT_NAME: documentName || req.file.originalname,
        FILE_NAME: req.file.originalname,
        MIME_TYPE: req.file.mimetype || "application/octet-stream",
        FILE_SIZE: req.file.size,
        DOCUMENT_ORIGIN: origin,
        DOCUMENT_TYPE: documentType,
      });
    } catch (error) {
      if (connection) await connection.rollback();
      console.error("Failed to create product document:", error);
      res.status(500).json({
        error: error.message || "Unable to save the product document.",
      });
    } finally {
      if (connection) await connection.end();
    }
  });
});

router.get("/:productId/:documentId/view", async (req, res) => {
  let connection;
  try {
    connection = await createDbConnection();
    const [rows] = await connection.execute(
      `SELECT FILE_NAME, MIME_TYPE, FILE_DATA
       FROM PRODUCT_DOCUMENT
       WHERE PRODUCT_ID = ? AND DOCUMENT_ID = ?`,
      [req.params.productId, req.params.documentId],
    );
    if (rows.length === 0) {
      res.status(404).json({ error: "Product document not found." });
      return;
    }

    const document = rows[0];
    const safeFileName = String(document.FILE_NAME)
      .replace(/[\r\n"]/g, "_")
      .slice(-255);
    const inlineMimeTypes = /^(?:application\/pdf|image\/(?:png|jpeg|gif|webp)|text\/plain)(?:;|$)/i;
    const mimeType = inlineMimeTypes.test(document.MIME_TYPE || "")
      ? document.MIME_TYPE
      : "application/octet-stream";

    res.setHeader("Content-Type", mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${safeFileName}"; filename*=UTF-8''${encodeFileName(safeFileName)}`,
    );
    res.send(document.FILE_DATA);
  } catch (error) {
    console.error("Failed to display product document:", error);
    res.status(500).json({ error: "Unable to display the product document." });
  } finally {
    if (connection) await connection.end();
  }
});

module.exports = router;
