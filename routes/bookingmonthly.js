const express = require("express");
const { spawn } = require("child_process");
const path = require("path");

const router = express.Router();

function runBookingQuery(res, args, description) {
  const vbsFilePath = path.join(__dirname, "bookingmonthly.vbs");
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
    console.error(`Error running booking query for ${description}:`, error);
    if (!res.headersSent) {
      res.status(500).json({ error: `Error retrieving ${description}` });
    }
  });

  child.on("close", (code) => {
    if (res.headersSent) return;
    if (code !== 0 || errorOutput.trim()) {
      console.error(
        `Booking VBScript failed for ${description} (code=${code}): ${errorOutput.trim()}`,
      );
      return res.status(500).json({ error: `Error retrieving ${description}` });
    }

    try {
      const data = JSON.parse(output.trim());
      if (data?.error) {
        console.error(`Booking VBScript error for ${description}:`, data.error);
        return res.status(500).json({ error: data.error });
      }
      res.json(data);
    } catch (error) {
      console.error(`Error parsing booking ${description}:`, error.message);
      res.status(500).json({ error: `Invalid ${description} response` });
    }
  });
}

function validInteger(value) {
  return /^[-+]?\d+$/.test(String(value));
}

router.post("/category-details", (req, res) => {
  const { year, month } = req.body;
  if (!validInteger(year) || !validInteger(month)) {
    return res
      .status(400)
      .json({ error: "Missing or invalid year/month in request body" });
  }

  runBookingQuery(
    res,
    ["category-details", String(Number(year)), String(Number(month))],
    "order booking details",
  );
});

router.post("/category-orders", (req, res) => {
  const { year, month, category } = req.body;
  if (!validInteger(year) || !validInteger(month) || !category) {
    return res.status(400).json({
      error: "Missing or invalid year/month/category in request body",
    });
  }

  runBookingQuery(
    res,
    [
      "category-orders",
      String(Number(year)),
      String(Number(month)),
      String(category),
    ],
    "category orders",
  );
});

router.post("/yearly-trend", (req, res) => {
  const { year } = req.body;
  if (!validInteger(year)) {
    return res
      .status(400)
      .json({ error: "Missing or invalid year in request body" });
  }

  runBookingQuery(
    res,
    ["yearly-trend", String(Number(year))],
    "order booking yearly trend",
  );
});

router.post("/yoy-data", (req, res) => {
  const { startYear, endYear } = req.body;
  if (
    !validInteger(startYear) ||
    !validInteger(endYear) ||
    Number(startYear) > Number(endYear)
  ) {
    return res.status(400).json({
      error: "Missing or invalid startYear/endYear in request body",
    });
  }

  runBookingQuery(
    res,
    ["yoy-data", String(Number(startYear)), String(Number(endYear))],
    "order booking YoY data",
  );
});

module.exports = router;
