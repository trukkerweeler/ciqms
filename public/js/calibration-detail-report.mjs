import { getApiUrl, loadHeaderFooter } from "./utils.mjs";

const reportType = document.body.dataset.calibrationDetail;
const reportConfig = {
  completed: {
    fields: [
      ["CALIBRATION_ID", "Calibration ID"],
      ["DEVICE_ID", "Device ID"],
      ["DEVICE_NAME", "Device Name"],
      ["COMPLETED_DATE", "Completed"],
      ["NEXT_DUE", "Next Due"],
      ["CALIBRATED_BY", "Calibrated By"],
      ["SUPPLIER_ID", "Supplier ID"],
      ["EMPLOYEE_ID", "Employee ID"],
      ["RESULT", "Result"],
    ],
    noun: "completed calibrations",
  },
  overdue: {
    fields: [
      ["DEVICE_ID", "Device ID"],
      ["DEVICE_NAME", "Device Name"],
      ["DEVICE_TYPE", "Device Type"],
      ["MODEL", "Model"],
      ["MAJOR_LOCATION", "Major Location"],
      ["MINOR_LOCATION", "Minor Location"],
      ["NEXT_DUE", "Next Due"],
      ["DAYS_OVERDUE", "Days Overdue"],
    ],
    noun: "overdue calibrations",
  },
};

loadHeaderFooter();

window.addEventListener("DOMContentLoaded", async () => {
  const monthInput = document.getElementById("reportMonth");
  const loadButton = document.getElementById("loadReport");
  const requestedMonth = new window.URLSearchParams(window.location.search).get(
    "month",
  );
  const currentMonth = new Date().toISOString().slice(0, 7);

  monthInput.value = /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth || "")
    ? requestedMonth
    : currentMonth;

  loadButton.addEventListener("click", loadDetails);
  monthInput.addEventListener("change", loadDetails);
  await loadDetails();
});

async function loadDetails() {
  const monthInput = document.getElementById("reportMonth");
  const body = document.getElementById("detailBody");
  const summary = document.getElementById("detailSummary");
  const errorElement = document.getElementById("reportError");
  const config = reportConfig[reportType];
  const month = monthInput.value;

  errorElement.hidden = true;
  body.innerHTML = '<tr><td colspan="100">Loading report...</td></tr>';

  try {
    const apiUrl = await getApiUrl();
    const response = await fetch(
      `${apiUrl}/calibrate/report-details/${reportType}?${new window.URLSearchParams(
        { month },
      ).toString()}`,
    );

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || `Report request failed (${response.status}).`);
    }

    const rows = await response.json();
    renderHeader(config.fields);
    renderRows(rows, config.fields);
    summary.textContent = `${rows.length} ${config.noun} for ${formatMonth(month)}.`;

    const url = new window.URL(window.location.href);
    url.searchParams.set("month", month);
    window.history.replaceState({}, "", url);
  } catch (error) {
    console.error(`Error loading ${reportType} calibration details:`, error);
    body.innerHTML = '<tr><td colspan="100">Unable to load report.</td></tr>';
    errorElement.textContent = error.message;
    errorElement.hidden = false;
    summary.textContent = "";
  }
}

function renderHeader(fields) {
  document.getElementById("detailHeader").replaceChildren(
    ...fields.map(([, label]) => {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = label;
      return th;
    }),
  );
}

function renderRows(rows, fields) {
  const body = document.getElementById("detailBody");

  if (rows.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = fields.length;
    cell.textContent = "No records found for this period.";
    row.appendChild(cell);
    body.replaceChildren(row);
    return;
  }

  body.replaceChildren(
    ...rows.map((record) => {
      const row = document.createElement("tr");

      fields.forEach(([field]) => {
        const cell = document.createElement("td");
        const value = record[field];

        if (field === "DEVICE_ID") {
          const link = document.createElement("a");
          link.href = `/device.html?id=${encodeURIComponent(value || "")}`;
          link.textContent = value ?? "";
          cell.appendChild(link);
        } else {
          cell.textContent = field.endsWith("_DATE") || field === "NEXT_DUE"
            ? formatDate(value)
            : value ?? "";
        }

        row.appendChild(cell);
      });

      return row;
    }),
  );
}

function formatDate(value) {
  if (!value) return "";
  const datePart = String(value).slice(0, 10);
  const date = new Date(`${datePart}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleDateString("en-US");
}

function formatMonth(month) {
  return new Date(`${month}-01T00:00:00`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}
