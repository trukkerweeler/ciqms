const express = require("express");
const mysql = require("mysql2");
const path = require("path");
const { spawn } = require("child_process");

const router = express.Router();

function validInteger(value) {
  return /^[-+]?\d+$/.test(String(value));
}

function runGlobalQuery(res, args, description, transform = (data) => data) {
  const vbsFilePath = path.join(__dirname, "pnlmonthly.vbs");
  const cscriptPath = process.env.SYSTEMROOT
    ? path.join(process.env.SYSTEMROOT, "SysWOW64", "cscript.exe")
    : "C:/Windows/SysWOW64/cscript.exe";
  const child = spawn(cscriptPath, ["//Nologo", vbsFilePath, ...args], {
    windowsHide: true,
  });
  let output = "";
  let errorOutput = "";

  child.stdout.on("data", (data) => {
    output += data.toString();
  });
  child.stderr.on("data", (data) => {
    errorOutput += data.toString();
  });
  child.on("error", (error) => {
    console.error(`Error running P&L query for ${description}:`, error);
    if (!res.headersSent) {
      res.status(500).json({ error: `Error retrieving ${description}` });
    }
  });
  child.on("close", (code) => {
    if (res.headersSent) return;

    let data;
    try {
      data = JSON.parse(output.trim());
    } catch (error) {
      console.error(
        `Invalid P&L VBScript response for ${description}:`,
        error.message,
        errorOutput.trim(),
      );
      return res.status(500).json({ error: `Invalid ${description} response` });
    }

    if (code !== 0 || errorOutput.trim() || data?.error) {
      const message = data?.error || errorOutput.trim() || "Unknown ODBC error";
      console.error(`P&L VBScript failed for ${description}: ${message}`);
      return res.status(500).json({ error: `Error retrieving ${description}` });
    }

    res.json(transform(data));
  });
}

function normalizeAccountDetails(rows) {
  return rows.map((row) => ({
    GL_ACCOUNT: row.GL_ACCOUNT,
    AccountDisplay: `${row.GL_ACCOUNT} - ${row.ACCOUNT_DESCR || "Unknown"}`,
    Category: row.CATEGORY,
    Total: Number(row.TOTAL) || 0,
    TransactionCount: Number(row.TRANSACTION_COUNT) || 0,
  }));
}

function normalizeTrendRows(rows) {
  return rows.map((row) => ({
    Month: Number(row.MONTH),
    Year: Number(row.YEAR),
    Category: row.CATEGORY,
    Total: Number(row.TOTAL) || 0,
  }));
}

function addMetrics(data) {
  return data.map((item) => {
    const grossProfit = item.revenue - item.cogs;
    const operatingIncome = grossProfit - item.sga;
    const preIncomeExpense = operatingIncome + item.otherExpense;
    const netIncome = preIncomeExpense - item.taxes;
    return {
      ...item,
      grossProfit,
      grossMarginPercent:
        item.revenue !== 0
          ? ((grossProfit / item.revenue) * 100).toFixed(2)
          : 0,
      operatingIncome,
      operatingMarginPercent:
        item.revenue !== 0
          ? ((operatingIncome / item.revenue) * 100).toFixed(2)
          : 0,
      netIncome,
      netMarginPercent:
        item.revenue !== 0
          ? ((netIncome / item.revenue) * 100).toFixed(2)
          : 0,
    };
  });
}

function addCategory(target, category, amount) {
  switch (category) {
    case "Revenue":
      target.revenue += amount;
      break;
    case "COGS":
      target.cogs += amount;
      break;
    case "SG&A":
      target.sga += amount;
      break;
    case "Other Income/Expense":
      target.otherExpense += amount;
      break;
    case "Taxes":
      target.taxes += amount;
      break;
  }
}

function createMetrics() {
  return {
    revenue: 0,
    cogs: 0,
    sga: 0,
    otherExpense: 0,
    taxes: 0,
  };
}

function transformMonthlyTrend(rows) {
  const monthlyData = {};
  for (let month = 1; month <= 12; month++) {
    monthlyData[month] = { month, ...createMetrics() };
  }
  for (const row of normalizeTrendRows(rows)) {
    if (monthlyData[row.Month]) {
      addCategory(monthlyData[row.Month], row.Category, row.Total);
    }
  }
  return addMetrics(Object.values(monthlyData));
}

function transformAnnualTrend(rows) {
  const annualData = {};
  for (const row of normalizeTrendRows(rows)) {
    if (!row.Year) continue;
    annualData[row.Year] ||= { year: row.Year, ...createMetrics() };
    addCategory(annualData[row.Year], row.Category, row.Total);
  }
  return addMetrics(
    Object.values(annualData).sort((left, right) => left.year - right.year),
  );
}

router.post("/account-details", (req, res) => {
  const { year, month } = req.body;
  if (!validInteger(year) || !validInteger(month)) {
    return res
      .status(400)
      .json({ error: "Missing or invalid year/month in request body" });
  }
  runGlobalQuery(
    res,
    [
      "account-details",
      String(Number(year)),
      String(Number(month)),
    ],
    "P&L account details",
    normalizeAccountDetails,
  );
});

router.post("/account-transactions", (req, res) => {
  const { year, month, glAccount } = req.body;
  if (
    !validInteger(year) ||
    !validInteger(month) ||
    !validInteger(glAccount)
  ) {
    return res
      .status(400)
      .json({ error: "Missing or invalid parameters in request body" });
  }
  runGlobalQuery(
    res,
    [
      "account-transactions",
      String(Number(year)),
      String(Number(month)),
      String(Number(glAccount)),
    ],
    "GL account transactions",
  );
});

router.post("/yearly-trend", (req, res) => {
  const { year } = req.body;
  if (!validInteger(year)) {
    return res
      .status(400)
      .json({ error: "Missing or invalid year in request body" });
  }
  runGlobalQuery(
    res,
    ["yearly-trend", String(Number(year))],
    "yearly P&L trend",
    transformMonthlyTrend,
  );
});

router.post("/annual-trend", (req, res) => {
  runGlobalQuery(
    res,
    ["annual-trend", "2011"],
    "annual P&L trend",
    transformAnnualTrend,
  );
});

router.post("/annual-account-details", (req, res) => {
  const { year } = req.body;
  if (!validInteger(year)) {
    return res
      .status(400)
      .json({ error: "Missing or invalid year in request body" });
  }
  runGlobalQuery(
    res,
    ["annual-account-details", String(Number(year))],
    "annual account details",
    normalizeAccountDetails,
  );
});

router.post("/annual-account-transactions", (req, res) => {
  const { year, glAccount } = req.body;
  if (!validInteger(year) || !validInteger(glAccount)) {
    return res
      .status(400)
      .json({ error: "Missing or invalid parameters in request body" });
  }
  runGlobalQuery(
    res,
    [
      "annual-account-transactions",
      String(Number(year)),
      String(Number(glAccount)),
    ],
    "annual GL account transactions",
  );
});

function createGlobalMySqlConnection() {
  return mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    port: 3306,
    database: "global",
  });
}

router.post("/adjustments", (req, res) => {
  const { year, month } = req.body;
  if (!validInteger(year) || !validInteger(month)) {
    return res
      .status(400)
      .json({ error: "Missing or invalid year/month in request body" });
  }

  const connection = createGlobalMySqlConnection();
  connection.query(
    `SELECT
       DATE_FORMAT(POST_DATE, '%Y-%m') AS Month,
       GL_ACCOUNT, POST_DATE, BATCH_NUM, BATCH_LINE, T_DATE,
       REFERENCE, AMOUNT, DB_CR_FLAG, DESCR, VENDOR, AR_CODE
     FROM GL_DETAIL_MANUAL
     WHERE YEAR(POST_DATE) = ? AND MONTH(POST_DATE) = ? AND GL_ACCOUNT >= 400
     ORDER BY POST_DATE, GL_ACCOUNT`,
    [Number(year), Number(month)],
    (error, rows) => {
      connection.end();
      if (error) {
        console.error("Failed to query P&L adjustments:", error);
        return res.sendStatus(500);
      }
      res.json(rows);
    },
  );
});

router.post("/yearly-adjustments", (req, res) => {
  const { year } = req.body;
  if (!validInteger(year)) {
    return res
      .status(400)
      .json({ error: "Missing or invalid year in request body" });
  }

  const connection = createGlobalMySqlConnection();
  connection.query(
    `SELECT
       MONTH(POST_DATE) AS Month,
       CASE
         WHEN GL_ACCOUNT BETWEEN 400 AND 499 THEN 'Revenue'
         WHEN GL_ACCOUNT BETWEEN 500 AND 599 THEN 'COGS'
         WHEN GL_ACCOUNT BETWEEN 600 AND 799 THEN 'SG&A'
         WHEN GL_ACCOUNT BETWEEN 445 AND 447
           OR GL_ACCOUNT BETWEEN 707 AND 750 THEN 'Other Income/Expense'
         WHEN GL_ACCOUNT BETWEEN 900 AND 999 THEN 'Taxes'
         ELSE NULL
       END AS Category,
       SUM(CASE
         WHEN GL_ACCOUNT BETWEEN 400 AND 499 THEN ABS(AMOUNT)
         WHEN GL_ACCOUNT BETWEEN 445 AND 447
           OR GL_ACCOUNT BETWEEN 707 AND 750 THEN
           CASE WHEN DB_CR_FLAG = 'C' THEN ABS(AMOUNT) ELSE -ABS(AMOUNT) END
         ELSE CASE WHEN DB_CR_FLAG = 'C' THEN -ABS(AMOUNT) ELSE ABS(AMOUNT) END
       END) AS Total
     FROM GL_DETAIL_MANUAL
     WHERE YEAR(POST_DATE) = ? AND GL_ACCOUNT >= 400
     GROUP BY MONTH(POST_DATE), Category
     ORDER BY Month, Category`,
    [Number(year)],
    (error, rows) => {
      connection.end();
      if (error) {
        console.error("Failed to query yearly P&L adjustments:", error);
        return res.sendStatus(500);
      }

      const result = {};
      for (let month = 1; month <= 12; month++) {
        result[month] = { ...createMetrics() };
      }
      for (const row of rows) {
        if (result[row.Month] && row.Category) {
          addCategory(result[row.Month], row.Category, Number(row.Total) || 0);
        }
      }
      res.json(result);
    },
  );
});

router.delete("/adjustments/:batch_num/:batch_line", (req, res) => {
  const { batch_num, batch_line } = req.params;
  const connection = createGlobalMySqlConnection();
  connection.query(
    "DELETE FROM GL_DETAIL_MANUAL WHERE BATCH_NUM = ? AND BATCH_LINE = ?",
    [batch_num, batch_line],
    (error, result) => {
      connection.end();
      if (error) {
        console.error("Failed to delete manual GL entry:", error);
        return res.sendStatus(500);
      }
      if (result.affectedRows === 0) {
        return res.status(404).json({ error: "Manual GL entry not found" });
      }
      res.json({ message: "Manual GL entry deleted successfully" });
    },
  );
});

module.exports = router;
