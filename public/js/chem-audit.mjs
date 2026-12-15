import { loadHeaderFooter } from "./utils.mjs";

loadHeaderFooter();

const form = document.getElementById("audit-form");
const yearInput = document.getElementById("year-input");
const monthInput = document.getElementById("month-input");
const statusFilter = document.getElementById("status-filter");
const statusEl = document.getElementById("status");
const summarySection = document.getElementById("summary-section");
const criteriaSection = document.getElementById("criteria-section");
const criteriaEl = document.getElementById("criteria");
const rowsSection = document.getElementById("rows-section");
const auditBody = document.getElementById("audit-body");
const exportButton = document.getElementById("export-btn");

let currentRows = [];
let currentMonth = "";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function setStatus(message, type = "info") {
  statusEl.textContent = message;
  statusEl.className = `ops-report-status ${type}`;
}

const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function previousTwelveMonthsIncludingCurrent() {
  const now = new Date();
  const months = [];
  for (let offset = 0; offset < 12; offset += 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    months.push({
      year: String(date.getFullYear()),
      month: String(date.getMonth() + 1).padStart(2, "0"),
    });
  }
  return months;
}

function populateFilters() {
  const availableMonths = previousTwelveMonthsIncludingCurrent();
  const years = Array.from(new Set(availableMonths.map((item) => item.year)));

  for (const year of years) {
    const option = document.createElement("option");
    option.value = year;
    option.textContent = year;
    yearInput.appendChild(option);
  }

  function populateAvailableMonthOptions(preferredMonth = "") {
    monthInput.innerHTML = "";
    const monthsForYear = availableMonths.filter(
      (item) => item.year === yearInput.value,
    );
    for (const item of monthsForYear) {
      const index = Number(item.month) - 1;
      const option = document.createElement("option");
      option.value = item.month;
      option.textContent = `${item.month} - ${monthNames[index]}`;
      monthInput.appendChild(option);
    }
    if (monthsForYear.some((item) => item.month === preferredMonth)) {
      monthInput.value = preferredMonth;
    }
  }

  const initial = availableMonths[0];
  yearInput.value = initial.year;
  populateAvailableMonthOptions(initial.month);
  yearInput.addEventListener("change", () => {
    populateAvailableMonthOptions();
  });
}

function setInitialStatus() {
  setStatus(
    "Select a month from the latest 12 months, then run the audit.",
    "info",
  );
}

function statusLabel(value) {
  if (value === "WRONG_FORM") return "Wrong Form";
  return String(value || "")
    .toLowerCase()
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

function filteredRows() {
  const filter = statusFilter.value;
  if (filter === "all") return currentRows;
  if (filter === "exceptions") {
    return currentRows.filter((row) => row.auditStatus !== "MATCHED");
  }
  return currentRows.filter((row) => row.auditStatus === filter);
}

function renderSummary(summary) {
  const cards = [
    ["Total", summary.total, ""],
    ["Matched", summary.matched, "matched"],
    ["Missing", summary.missing, "missing"],
    ["Wrong Form", summary.wrong_form, "wrong-form"],
  ];

  summarySection.innerHTML = cards
    .map(
      ([label, value, cssClass]) => `
        <div class="chem-summary-card ${cssClass}">
          <span>${escapeHtml(label)}</span>
          <strong>${escapeHtml(value)}</strong>
        </div>
      `,
    )
    .join("");
  summarySection.hidden = false;
}

function renderRows() {
  const rows = filteredRows();
  if (rows.length === 0) {
    auditBody.innerHTML =
      '<tr><td colspan="14" class="audit-empty">No operations match the selected filter.</td></tr>';
    return;
  }

  auditBody.innerHTML = rows
    .map((row) => {
      const statusClass = row.auditStatus.toLowerCase().replace("_", "-");
      const recordLink = row.recordId
        ? `<a href="/special-process-records.html">${escapeHtml(row.recordId)}</a>`
        : "-";
      return `
        <tr>
          <td><span class="audit-status ${statusClass}">${escapeHtml(statusLabel(row.auditStatus))}</span></td>
          <td>${escapeHtml(row.dateCompleted || "")}</td>
          <td>${escapeHtml(row.workOrder || "")}</td>
          <td>${escapeHtml(row.seq || "")}</td>
          <td>${escapeHtml(row.operation || "")}</td>
          <td>${escapeHtml(row.specification || "")}</td>
          <td>${escapeHtml(row.part || "")}</td>
          <td>${escapeHtml(row.quantity)}</td>
          <td>${escapeHtml(row.expectedFormDefinitionId || "")}</td>
          <td>${escapeHtml(row.recordFormLabel || row.recordFormDefinitionId || "-")}</td>
          <td>${escapeHtml(row.matchType === "LEGACY_WORK_ORDER" ? "Legacy work-order" : row.matchType === "EXACT_OPERATION" ? "Exact operation" : "-")}</td>
          <td>${escapeHtml(row.recordProcessDate ? String(row.recordProcessDate).slice(0, 10) : "-")}</td>
          <td>${escapeHtml(row.recordUpdatedBy || "-")}</td>
          <td>${recordLink}</td>
        </tr>
      `;
    })
    .join("");
}

function renderPayload(payload) {
  currentRows = payload.rows || [];
  currentMonth = payload.criteria.month;
  renderSummary(payload.summary);
  criteriaEl.innerHTML = `
    <div><strong>Month:</strong> ${escapeHtml(payload.criteria.month)}</div>
    <div><strong>Operations:</strong> ${escapeHtml(payload.criteria.operationCodes.join(", "))}</div>
    <div><strong>ERP date field:</strong> DATE_COMPLETED</div>
    <div><strong>ERP rows:</strong> ${escapeHtml(currentRows.length)}</div>
  `;
  criteriaSection.hidden = false;
  rowsSection.hidden = false;
  renderRows();
}

function csvValue(value) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

function exportCsv() {
  const headers = [
    "Status",
    "Completed",
    "Work Order",
    "Seq",
    "Operation",
    "Specification",
    "Part",
    "Quantity",
    "Expected Form",
    "Found Form",
    "Match Type",
    "Process Date",
    "Saved By",
    "Record ID",
  ];
  const lines = filteredRows().map((row) =>
    [
      statusLabel(row.auditStatus),
      row.dateCompleted,
      row.workOrder,
      row.seq,
      row.operation,
      row.specification,
      row.part,
      row.quantity,
      row.expectedFormDefinitionId,
      row.recordFormLabel || row.recordFormDefinitionId,
      row.matchType,
      row.recordProcessDate,
      row.recordUpdatedBy,
      row.recordId,
    ]
      .map(csvValue)
      .join(","),
  );
  const blob = new window.Blob(
    [[headers.map(csvValue).join(","), ...lines].join("\r\n")],
    { type: "text/csv;charset=utf-8" },
  );
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `chem-audit-${currentMonth || "report"}.csv`;
  link.click();
  window.URL.revokeObjectURL(url);
}

async function runAudit() {
  if (!yearInput.value || !monthInput.value) {
    setStatus("Select a year and month.", "error");
    return;
  }

  const month = `${yearInput.value}-${monthInput.value}`;
  setStatus("Loading ERP operations and saved process records...", "loading");
  summarySection.hidden = true;
  criteriaSection.hidden = true;
  rowsSection.hidden = true;

  try {
    const response = await fetch(
      `/chem-audit?${new window.URLSearchParams({ month }).toString()}`,
      { credentials: "include" },
    );
    const payload = await response.json();
    if (!response.ok || !payload.success) {
      throw new Error(payload.error || "Audit request failed.");
    }

    renderPayload(payload);
    setStatus(
      `Audited ${payload.summary.total} special-process operation(s): ${payload.summary.matched} matched, ${payload.summary.missing} missing, ${payload.summary.wrong_form} wrong form.`,
      "success",
    );
  } catch (error) {
    setStatus(`Error: ${error.message}`, "error");
  }
}

populateFilters();
form.addEventListener("submit", (event) => {
  event.preventDefault();
  runAudit();
});
statusFilter.addEventListener("change", renderRows);
exportButton.addEventListener("click", exportCsv);
setInitialStatus();
