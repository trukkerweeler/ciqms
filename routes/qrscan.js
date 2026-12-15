const express = require("express");
const router = express.Router();
const mysql = require("mysql2");
const fs = require("fs");
const path = require("path");
const { execSync, spawn } = require("child_process");
const autofilerScriptPath = "C:\\Users\\TimK\\Documents\\FILING\\autofiler2.py";
let autofilerProcessRunning = false;

// ==================================================
// Filing-location helpers
// ==================================================

function normalizeFilingLocationPath(location = "") {
  const trimmedLocation = String(location || "").trim();
  if (!trimmedLocation) return "";
  if (trimmedLocation.startsWith("\\\\fs1\\Quality - Records")) {
    return trimmedLocation.replace(
      "\\\\fs1\\Quality - Records",
      "\\\\fs1\\Common\\Quality - Records",
    );
  }
  return trimmedLocation;
}

function readFilingLocations() {
  const filePath = path.join(__dirname, "..", "data", "filing-locations.json");
  if (!fs.existsSync(filePath)) return {};
  try {
    const rawLocations = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return Object.fromEntries(
      Object.entries(rawLocations || {}).map(([code, location]) => [
        code,
        normalizeFilingLocationPath(location),
      ]),
    );
  } catch (error) {
    console.error("Unable to read filing locations file", error.message);
    return {};
  }
}

function getFilingLocation(subject = "") {
  if (!subject) return "";
  const normalizedSubject = String(subject).trim().toUpperCase();
  const locations = readFilingLocations();
  return locations[normalizedSubject] || "";
}

// ==================================================
// Date/timestamp helpers
// ==================================================

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatResponseTimestamp(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  let hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds} ${ampm}`;
}

function parseDateFromFilename(fileName, fallbackTimestamp = "") {
  const normalizedName = (fileName || "").toString().toUpperCase();
  const dateCandidates = [];

  const prefixRemoved = normalizedName
    .replace(/^(SKM|SKN|SCAN|SCANNER)[^A-Z0-9]*/i, "")
    .replace(/^C\d{3}/, "");
  const cleanedName = prefixRemoved.replace(/[^A-Z0-9]/g, "");

  const nameWithoutExtension = normalizedName.replace(/\.[A-Z0-9]+$/, "");
  const afterFirstEight = nameWithoutExtension.slice(8);
  const yyMMddMatch = afterFirstEight.match(/(\d{6})/);
  if (yyMMddMatch) {
    const digits = yyMMddMatch[1];
    const yearCandidate = Number(`20${digits.slice(0, 2)}`);
    const monthCandidate = Number(digits.slice(2, 4));
    const dayCandidate = Number(digits.slice(4, 6));
    if (
      yearCandidate >= 1900 &&
      yearCandidate <= 2099 &&
      monthCandidate >= 1 &&
      monthCandidate <= 12 &&
      dayCandidate >= 1 &&
      dayCandidate <= 31
    ) {
      dateCandidates.push({
        year: yearCandidate,
        month: monthCandidate,
        day: dayCandidate,
        dateString: `${yearCandidate}-${String(monthCandidate).padStart(2, "0")}-${String(dayCandidate).padStart(2, "0")}`,
      });
    }
  }

  const compactDateMatch = cleanedName.match(/(\d{8})(\d{4})?/);
  if (compactDateMatch) {
    const digits = compactDateMatch[1];
    const firstFour = Number(digits.slice(0, 4));
    const monthCandidate = Number(digits.slice(4, 6));
    const dayCandidate = Number(digits.slice(6, 8));
    if (
      firstFour >= 1900 &&
      firstFour <= 2099 &&
      monthCandidate >= 1 &&
      monthCandidate <= 12 &&
      dayCandidate >= 1 &&
      dayCandidate <= 31
    ) {
      dateCandidates.push({
        year: firstFour,
        month: monthCandidate,
        day: dayCandidate,
        dateString: `${firstFour}-${String(monthCandidate).padStart(2, "0")}-${String(dayCandidate).padStart(2, "0")}`,
      });
    }

    const yyYear = Number(`20${digits.slice(0, 2)}`);
    const yyMonth = Number(digits.slice(2, 4));
    const yyDay = Number(digits.slice(4, 6));
    if (
      yyYear >= 1900 &&
      yyYear <= 2099 &&
      yyMonth >= 1 &&
      yyMonth <= 12 &&
      yyDay >= 1 &&
      yyDay <= 31
    ) {
      dateCandidates.push({
        year: yyYear,
        month: yyMonth,
        day: yyDay,
        dateString: `${yyYear}-${String(yyMonth).padStart(2, "0")}-${String(yyDay).padStart(2, "0")}`,
      });
    }
  }

  const dashedMatch = normalizedName.match(/(\d{4})[-_.]?(\d{2})[-_.]?(\d{2})/);
  if (dashedMatch) {
    const year = Number(dashedMatch[1]);
    const month = Number(dashedMatch[2]);
    const day = Number(dashedMatch[3]);
    if (
      year >= 1900 &&
      year <= 2099 &&
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= 31
    ) {
      dateCandidates.push({
        year,
        month,
        day,
        dateString: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      });
    }
  }

  const eightDigitMatch = normalizedName.match(/(\d{8})/);
  if (eightDigitMatch) {
    const digits = eightDigitMatch[1];
    const firstFour = Number(digits.slice(0, 4));
    const monthCandidate = Number(digits.slice(4, 6));
    const dayCandidate = Number(digits.slice(6, 8));
    if (
      firstFour >= 1900 &&
      firstFour <= 2099 &&
      monthCandidate >= 1 &&
      monthCandidate <= 12 &&
      dayCandidate >= 1 &&
      dayCandidate <= 31
    ) {
      dateCandidates.push({
        year: firstFour,
        month: monthCandidate,
        day: dayCandidate,
        dateString: `${firstFour}-${String(monthCandidate).padStart(2, "0")}-${String(dayCandidate).padStart(2, "0")}`,
      });
    }

    const yyYear = Number(`20${digits.slice(0, 2)}`);
    const yyMonth = Number(digits.slice(2, 4));
    const yyDay = Number(digits.slice(4, 6));
    if (
      yyYear >= 1900 &&
      yyYear <= 2099 &&
      yyMonth >= 1 &&
      yyMonth <= 12 &&
      yyDay >= 1 &&
      yyDay <= 31
    ) {
      dateCandidates.push({
        year: yyYear,
        month: yyMonth,
        day: yyDay,
        dateString: `${yyYear}-${String(yyMonth).padStart(2, "0")}-${String(yyDay).padStart(2, "0")}`,
      });
    }
  }

  if (dateCandidates.length > 0) return dateCandidates[0];

  const fallbackDate = new Date(fallbackTimestamp || "");
  if (!Number.isNaN(fallbackDate.getTime())) {
    const fallbackYear = fallbackDate.getFullYear();
    const fallbackMonth = fallbackDate.getMonth() + 1;
    const fallbackDay = fallbackDate.getDate();
    return {
      year: fallbackYear,
      month: fallbackMonth,
      day: fallbackDay,
      dateString: `${fallbackYear}-${String(fallbackMonth).padStart(2, "0")}-${String(fallbackDay).padStart(2, "0")}`,
    };
  }

  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
    dateString: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`,
  };
}

// ==================================================
// File-copy helpers (source is deleted by /process only after a verified copy)
// ==================================================

function normalizeWindowsPath(filePath = "") {
  if (!filePath) return "";
  const normalizedPath = String(filePath).replace(/\//g, "\\").trim();
  if (!normalizedPath) return "";
  if (normalizedPath.startsWith("\\\\")) return normalizedPath;

  const driveMatch = normalizedPath.match(/^([A-Za-z]):\\/);
  if (!driveMatch) return normalizedPath;

  const driveLetter = driveMatch[1].toUpperCase();
  const pathAfterDrive = normalizedPath.slice(3).replace(/^\\+/, "");

  if (
    driveLetter === "K" &&
    pathAfterDrive.toLowerCase().startsWith("quality - records")
  ) {
    return path.win32.join("\\\\fs1\\Common", pathAfterDrive);
  }

  try {
    const output = execSync("net use", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const mappingLine = output
      .split(/\r?\n/)
      .find(
        (line) => line.includes(`${driveLetter}:`) && line.includes("\\\\"),
      );
    if (!mappingLine) return normalizedPath;
    const uncMatch = mappingLine.match(/([A-Za-z]:)\s+(\\\\[^\s]+)/);
    if (!uncMatch) return normalizedPath;
    return path.win32.join(uncMatch[2], pathAfterDrive);
  } catch {
    return normalizedPath;
  }
}

function toMappedDrivePath(destinationPath = "") {
  const normalizedPath = String(destinationPath || "").trim();
  if (!normalizedPath) return "";
  const commonShareMatch = normalizedPath.match(/^\\\\fs1\\Common\\(.*)$/i);
  if (!commonShareMatch) return normalizedPath;
  const suffix = commonShareMatch[1].replace(/^\\+/, "");
  if (!suffix) return normalizedPath;
  return `K:\\${suffix}`;
}

// Copy source to destination; source is deleted only after a verified copy.
function copyFileToDestination(sourcePath = "", destinationPath = "") {
  if (!sourcePath || !destinationPath) {
    return {
      copiedFile: false,
      targetPath: "",
      error: "Missing source or destination path",
    };
  }

  const normalizedSourcePath = normalizeWindowsPath(sourcePath);
  const normalizedDestinationPath = normalizeWindowsPath(destinationPath);
  const mappedDestinationPath = toMappedDrivePath(normalizedDestinationPath);

  if (!normalizedSourcePath || !normalizedDestinationPath) {
    return { copiedFile: false, targetPath: "", error: "Invalid file path" };
  }

  if (!fs.existsSync(normalizedSourcePath)) {
    return {
      copiedFile: false,
      targetPath: "",
      error: "Source file does not exist",
    };
  }

  const basePath = path.extname(normalizedDestinationPath)
    ? normalizedDestinationPath
    : path.win32.join(
        mappedDestinationPath || normalizedDestinationPath,
        path.win32.basename(normalizedSourcePath),
      );
  const targetDir = path.win32.dirname(basePath);

  try {
    fs.mkdirSync(targetDir, { recursive: true });

    if (path.resolve(normalizedSourcePath) === path.resolve(basePath)) {
      return {
        copiedFile: false,
        targetPath: basePath,
        error: "Destination matches the source path",
      };
    }

    // Find a non-colliding name rather than overwriting anything
    let finalTargetPath = basePath;
    if (fs.existsSync(basePath)) {
      const parsed = path.parse(basePath);
      let i = 1;
      do {
        finalTargetPath = path.win32.join(
          targetDir,
          `${parsed.name} (${i})${parsed.ext}`,
        );
        i += 1;
      } while (fs.existsSync(finalTargetPath));
    }

    fs.copyFileSync(normalizedSourcePath, finalTargetPath);

    if (!fs.existsSync(finalTargetPath)) {
      return {
        copiedFile: false,
        targetPath: "",
        error: "Destination file was not created after copy",
      };
    }

    return { copiedFile: true, targetPath: finalTargetPath, error: "" };
  } catch (err) {
    return { copiedFile: false, targetPath: "", error: err.message };
  }
}

// ==================================================
// Direct-file codes: skip review and move straight to the filing location
// ==================================================

const DIRECT_FILE_QR_CODES = new Set(["F7200-1"]);

function getDefaultScanFilePath() {
  return (
    process.env.QR_SCAN_FILE_PATH ||
    "C:\\Users\\TimK\\Desktop\\TKSCANS\\qr_scan.jsonl"
  );
}

function normalizeQueueSourceKey(value = "") {
  return String(value || "")
    .replace(/\//g, "\\")
    .trim()
    .toLowerCase();
}

function queueEntryMatchesSource(entry, payload) {
  const entryPdfPath = normalizeQueueSourceKey(entry.pdfPath);
  const payloadPdfPath = normalizeQueueSourceKey(payload.pdfPath);
  if (entryPdfPath && payloadPdfPath) {
    return entryPdfPath === payloadPdfPath;
  }

  const entryNames = new Set(
    [entry.originalFile, entry.sourceName]
      .map(normalizeQueueSourceKey)
      .filter(Boolean),
  );
  return [payload.originalFile, payload.sourceName]
    .map(normalizeQueueSourceKey)
    .some((name) => entryNames.has(name));
}

function isDirectFileEntry(entry) {
  const code = String(entry?.qrData || "")
    .trim()
    .toUpperCase();
  return DIRECT_FILE_QR_CODES.has(code);
}

// Copy each direct-file entry's PDF to its destination, delete the source once
// the copy is verified, and drop the entry from the queue. Entries that fail
// stay in the queue and are retried on the next call.
function autoFileDirectEntries(scanFilePath = getDefaultScanFilePath()) {
  const summary = { moved: [], failed: [] };
  if (!fs.existsSync(scanFilePath)) return summary;

  const entries = fs
    .readFileSync(scanFilePath, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);

  if (!entries.some(isDirectFileEntry)) return summary;

  const remaining = [];
  for (const entry of entries) {
    if (!isDirectFileEntry(entry)) {
      remaining.push(entry);
      continue;
    }

    const sourcePath = entry.pdfPath || "";
    const label = entry.originalFile || sourcePath;
    const destinationDir = getFilingLocation(entry.qrData);

    if (!sourcePath || !destinationDir) {
      summary.failed.push({ file: label, error: "Missing source or destination" });
      remaining.push(entry);
      continue;
    }

    const normalizedSource = normalizeWindowsPath(sourcePath);
    if (!fs.existsSync(normalizedSource)) {
      // Source already gone; nothing left to file
      continue;
    }

    const copyResult = copyFileToDestination(sourcePath, destinationDir);
    if (!copyResult.copiedFile) {
      summary.failed.push({ file: label, error: copyResult.error });
      remaining.push(entry);
      continue;
    }

    try {
      fs.unlinkSync(normalizedSource);
      summary.moved.push({ file: label, target: copyResult.targetPath });
    } catch (delErr) {
      // Copy is safe at the destination; drop the entry to avoid re-copying duplicates
      summary.failed.push({
        file: label,
        error: `Copied to ${copyResult.targetPath} but could not delete source: ${delErr.message}`,
      });
    }
  }

  fs.writeFileSync(
    scanFilePath,
    remaining.map((e) => JSON.stringify(e)).join("\n") +
      (remaining.length ? "\n" : ""),
  );

  summary.failed.forEach((f) =>
    console.error(`QR auto-file failed for ${f.file}: ${f.error}`),
  );
  return summary;
}

// ==================================================
// POST /qrscan/run-autofiler — run the FILING queue producer
// ==================================================
router.post("/run-autofiler", (req, res) => {
  const requestingUser = String(
    req.session?.user_id || req.user || "",
  ).toUpperCase();
  if (requestingUser !== "TKENT") {
    return res.status(403).json({
      success: false,
      error: "Only user TKENT may run the autofiler script.",
    });
  }

  if (autofilerProcessRunning) {
    return res.status(409).json({
      success: false,
      error: "The autofiler script is already running.",
    });
  }

  if (!fs.existsSync(autofilerScriptPath)) {
    return res.status(404).json({
      success: false,
      error: `Autofiler script was not found: ${autofilerScriptPath}`,
    });
  }

  autofilerProcessRunning = true;
  const pythonCommand = process.env.PYTHON_PATH || "python";
  const child = spawn(pythonCommand, [autofilerScriptPath], {
    cwd: path.dirname(autofilerScriptPath),
    windowsHide: true,
  });
  let stdout = "";
  let stderr = "";
  let responseSent = false;

  child.stdout.on("data", (data) => {
    stdout += data.toString();
  });
  child.stderr.on("data", (data) => {
    stderr += data.toString();
  });
  child.on("error", (error) => {
    if (responseSent) return;
    responseSent = true;
    autofilerProcessRunning = false;
    res.status(500).json({
      success: false,
      error: `Unable to start autofiler script: ${error.message}`,
      stdout,
      stderr,
    });
  });
  child.on("close", (code) => {
    if (responseSent) return;
    responseSent = true;
    autofilerProcessRunning = false;
    const success = code === 0;
    if (success) {
      try {
        autoFileDirectEntries();
      } catch (autoErr) {
        console.error("QR auto-file after autofiler failed:", autoErr.message);
      }
    }
    res.status(success ? 200 : 500).json({
      success,
      exitCode: code,
      message: success
        ? "Autofiler script completed successfully."
        : "Autofiler script failed.",
      stdout,
      stderr,
    });
  });
});

// ==================================================
// GET /qrscan — list queue entries with matched input records
// ==================================================
router.get("/", (req, res) => {
  try {
    const scanFilePath = getDefaultScanFilePath();

    if (!fs.existsSync(scanFilePath)) {
      res
        .status(404)
        .json({ error: "QR scan file not found", path: scanFilePath });
      return;
    }

    try {
      autoFileDirectEntries(scanFilePath);
    } catch (autoErr) {
      console.error("QR auto-file failed:", autoErr.message);
    }

    const rawContent = fs.readFileSync(scanFilePath, "utf8");
    const entries = rawContent
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .filter((entry) => !isDirectFileEntry(entry));
    const seenQueueEntries = new Set();
    const uniqueEntries = entries.filter((entry) => {
      const sourceKey = String(
        entry.pdfPath || entry.originalFile || entry.qrData || "",
      )
        .trim()
        .toLowerCase();
      if (!sourceKey || seenQueueEntries.has(sourceKey)) return false;
      seenQueueEntries.add(sourceKey);
      return true;
    });

    const connection = mysql.createConnection({
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASS,
      port: 3306,
      database: "quality",
    });

    connection.connect(function (err) {
      if (err) {
        console.error(
          "Error connecting to database for QR scan lookup: " + err.stack,
        );
        res.status(500).json({ error: "Database connection failed" });
        return;
      }

      if (uniqueEntries.length === 0) {
        res.json([]);
        connection.end();
        return;
      }

      const results = [];

      function processEntry(index) {
        if (index >= uniqueEntries.length) {
          res.json(results);
          connection.end();
          return;
        }

        const entry = uniqueEntries[index];
        const qrCode = (entry.qrData || "").toString().trim();
        const sourceName = entry.originalFile || entry.pdfPath || "";
        const dateInfo = parseDateFromFilename(sourceName, entry.timestamp);
        if (!qrCode) {
          const pdfPath = entry.pdfPath || "";
          results[index] = {
            ...entry,
            sourceName,
            month: dateInfo.month,
            year: dateInfo.year,
            monthLabel: `${dateInfo.year}-${String(dateInfo.month).padStart(2, "0")}`,
            inputId: null,
            inputCandidates: [],
            inputDate: null,
            subject: null,
            pdfMissing: pdfPath ? !fs.existsSync(pdfPath) : false,
            destinationPath: "",
            pdfViewerUrl: `/qrscan/view?file=${encodeURIComponent(pdfPath)}`,
          };
          processEntry(index + 1);
          return;
        }
        const query = `SELECT INPUT_ID, INPUT_DATE, SUBJECT FROM PEOPLE_INPUT WHERE SUBJECT LIKE ? AND (CLOSED = 'N' OR CLOSED IS NULL) ORDER BY INPUT_DATE DESC`;

        connection.query(query, [`%${qrCode}%`], (queryErr, rows) => {
          if (queryErr) {
            console.error(
              `Failed to query QR scan match for ${qrCode}: ${queryErr.message}`,
            );
          }

          const pdfPath = entry.pdfPath || "";
          results[index] = {
            ...entry,
            sourceName,
            month: dateInfo.month,
            year: dateInfo.year,
            monthLabel: `${dateInfo.year}-${String(dateInfo.month).padStart(2, "0")}`,
            inputId: null,
            inputCandidates: rows || [],
            inputDate: null,
            subject: qrCode || null,
            pdfMissing: pdfPath ? !fs.existsSync(pdfPath) : false,
            destinationPath: getFilingLocation(qrCode || ""),
            pdfViewerUrl: `/qrscan/view?file=${encodeURIComponent(pdfPath)}`,
          };

          processEntry(index + 1);
        });
      }

      processEntry(0);
    });
  } catch (error) {
    console.error("Error in QR scan endpoint:", error);
    res.status(500).json({ error: "Failed to process QR scan file" });
  }
});

// ==================================================
// DELETE /qrscan/missing — remove entries whose PDF no longer exists
// ==================================================
router.delete("/missing", (req, res) => {
  try {
    const scanFilePath =
      process.env.QR_SCAN_FILE_PATH ||
      "C:\\Users\\TimK\\Desktop\\TKSCANS\\qr_scan.jsonl";

    if (!fs.existsSync(scanFilePath)) {
      res.json({ removed: 0, removedFiles: [] });
      return;
    }

    const rawContent = fs.readFileSync(scanFilePath, "utf8");
    const lines = rawContent
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    const removedFiles = [];
    const kept = lines.filter((entry) => {
      const pdfPath = entry.pdfPath || "";
      if (pdfPath && !fs.existsSync(pdfPath)) {
        removedFiles.push(entry.originalFile || pdfPath);
        return false;
      }
      return true;
    });

    fs.writeFileSync(
      scanFilePath,
      kept.map((e) => JSON.stringify(e)).join("\n") + (kept.length ? "\n" : ""),
    );

    res.json({ removed: removedFiles.length, removedFiles });
  } catch (error) {
    console.error("Error purging missing QR scan entries:", error);
    res.status(500).json({ error: "Failed to purge missing entries" });
  }
});

// ==================================================
// POST /qrscan/process — save disposition, close input, copy file
// ==================================================
router.post("/process", (req, res) => {
  try {
    const payload = req.body || {};
    const inputId = payload.inputId;
    const selectedOption = payload.selectedOption;
    const responseDate = String(payload.responseDate || "").trim();
    const modifiedBy = payload.MODIFIED_BY || payload.user || "SYSTEM";
    const destinationPath = payload.destinationPath || "";
    const sourcePath = payload.pdfPath || payload.sourcePath || "";
    const sourceName =
      payload.originalFile || payload.sourceName || payload.pdfPath || "";

    // Build QMS filename: SUBJECT_YYYY-MM-DD_INPUTID.pdf
    const subjectCode = (payload.subject || payload.qrData || "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
    const dateStr = String(payload.inputDate || "").slice(0, 10);
    const idStr = String(inputId || "").padStart(7, "0");
    const qmsFileName =
      subjectCode && dateStr && idStr
        ? `${subjectCode}_${dateStr}_${idStr}.pdf`
        : path.basename(sourcePath || "scan.pdf");
    const filedDestinationPath = destinationPath
      ? path.win32.join(destinationPath, qmsFileName)
      : "";

    if (
      !inputId ||
      !selectedOption ||
      !/^\d{4}-\d{2}-\d{2}$/.test(responseDate)
    ) {
      res.status(400).json({
        error: "inputId, selectedOption, and a valid responseDate are required",
      });
      return;
    }

    const connection = mysql.createConnection({
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASS,
      port: 3306,
      database: "quality",
    });

    connection.connect(function (err) {
      if (err) {
        console.error(
          "Error connecting to database for QR scan process: " + err.stack,
        );
        res.status(500).json({ error: "Database connection failed" });
        return;
      }

      const closedDate = getLocalDateString();
      const timestamp = formatResponseTimestamp(new Date());
      const prefixedResponse = `TKENT - ${timestamp}\n${String(selectedOption).trim()}`;

      const responseQuery = `
        INSERT INTO PPL_INPT_RSPN (INPUT_ID, RESPONSE_TEXT)
        VALUES (?, ?)
        ON DUPLICATE KEY UPDATE RESPONSE_TEXT = VALUES(RESPONSE_TEXT)
      `;

      connection.query(
        responseQuery,
        [String(inputId), prefixedResponse],
        (responseErr) => {
          if (responseErr) {
            console.error(
              "Failed to save QR scan response:",
              responseErr.message,
            );
            connection.end();
            res.status(500).json({ error: "Failed to save response" });
            return;
          }

          const updateQuery = `UPDATE PEOPLE_INPUT SET CLOSED = 'Y', CLOSED_DATE = ?, RESPONSE_DATE = ?, MODIFIED_BY = ?, MODIFIED_DATE = ? WHERE INPUT_ID = ?`;

          connection.query(
            updateQuery,
            [closedDate, responseDate, modifiedBy, closedDate, inputId],
            (updateErr) => {
              if (updateErr) {
                console.error(
                  "Failed to close QR scan input:",
                  updateErr.message,
                );
                connection.end();
                res.status(500).json({ error: "Failed to close input" });
                return;
              }

              const scanFilePath =
                process.env.QR_SCAN_FILE_PATH ||
                "C:\\Users\\TimK\\Desktop\\TKSCANS\\qr_scan.jsonl";

              let copiedFile = false;
              let resolvedDestinationPath = "";
              let fileCopyError = "";
              let removedFromJsonl = false;
              let sourceDeleted = false;
              let sourceDeleteError = "";

              try {
                const copyResult = copyFileToDestination(
                  sourcePath,
                  filedDestinationPath || destinationPath,
                );
                copiedFile = Boolean(copyResult.copiedFile);
                resolvedDestinationPath = copyResult.targetPath || "";
                fileCopyError = copyResult.error || "";

                // Only remove the queue entry once the copy succeeds
                if (copiedFile && fs.existsSync(scanFilePath)) {
                  const rawContent = fs.readFileSync(scanFilePath, "utf8");
                  const lines = rawContent
                    .split(/\r?\n/)
                    .filter(Boolean)
                    .map((line) => {
                      try {
                        return JSON.parse(line);
                      } catch {
                        return null;
                      }
                    })
                    .filter(Boolean);

                  const filteredLines = lines.filter((entry) => {
                    const matches = queueEntryMatchesSource(entry, {
                      originalFile: payload.originalFile,
                      sourceName,
                      pdfPath: sourcePath,
                    });
                    if (matches) removedFromJsonl = true;
                    return !matches;
                  });

                  fs.writeFileSync(
                    scanFilePath,
                    filteredLines.map((e) => JSON.stringify(e)).join("\n") +
                      (filteredLines.length ? "\n" : ""),
                  );

                  // Delete source only after copy is confirmed and queue entry removed
                  if (!removedFromJsonl) {
                    sourceDeleteError =
                      "Queue entry was not found, so the source PDF was not deleted";
                  } else if (!sourcePath || !resolvedDestinationPath) {
                    sourceDeleteError =
                      "Missing source or destination path, so the source PDF was not deleted";
                  } else {
                    const normalizedSource = normalizeWindowsPath(sourcePath);
                    const normalizedDest = normalizeWindowsPath(
                      resolvedDestinationPath,
                    );
                    if (
                      path.resolve(normalizedSource) ===
                      path.resolve(normalizedDest)
                    ) {
                      sourceDeleteError =
                        "Source and destination are the same file";
                    } else if (!fs.existsSync(normalizedDest)) {
                      sourceDeleteError = `Filed copy could not be verified at ${normalizedDest}; source PDF kept`;
                    } else if (!fs.existsSync(normalizedSource)) {
                      // Already gone; nothing to clean up
                      sourceDeleted = true;
                    } else {
                      try {
                        fs.unlinkSync(normalizedSource);
                        sourceDeleted = true;
                      } catch (delErr) {
                        sourceDeleteError = `Could not delete source PDF: ${delErr.message}`;
                      }
                    }
                  }
                  if (sourceDeleteError) {
                    console.error(
                      `QR scan source cleanup (input ${inputId}): ${sourceDeleteError}`,
                    );
                  }
                }
              } catch (fileErr) {
                sourceDeleteError = `Failed to update scan queue: ${fileErr.message}`;
                console.error(
                  "Failed to update QR scan file state:",
                  fileErr.message,
                );
              }

              connection.end();
              res.json({
                success: true,
                copiedFile,
                removedFromJsonl,
                sourceDeleted,
                sourceDeleteError,
                fileCopyError,
                inputId,
                selectedOption,
                destinationPath: destinationPath || "",
                resolvedDestinationPath,
              });
            },
          );
        },
      );
    });
  } catch (error) {
    console.error("Error processing QR scan save:", error);
    res.status(500).json({ error: "Failed to process QR scan save" });
  }
});

// ==================================================
// GET /qrscan/view — serve PDF from disk
// ==================================================
router.get("/view", (req, res) => {
  try {
    const requestedFile = req.query.file;
    if (!requestedFile) {
      res.status(400).send("Missing file parameter");
      return;
    }

    const filePath = decodeURIComponent(requestedFile);
    if (!fs.existsSync(filePath)) {
      res.status(404).send("PDF file not found");
      return;
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${path.basename(filePath)}"`,
    );

    const stream = fs.createReadStream(filePath);
    stream.on("error", () => {
      if (!res.headersSent) res.status(500).send("Unable to read PDF file");
    });
    stream.pipe(res);
  } catch (error) {
    console.error("Error serving QR scan PDF:", error);
    res.status(500).send("Unable to serve PDF");
  }
});

module.exports = router;
