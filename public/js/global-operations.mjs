import { getApiUrl, loadHeaderFooter } from "./utils.mjs";

loadHeaderFooter();

const form = document.getElementById("operations-form");
const dateInput = document.getElementById("operations-date");
const statusEl = document.getElementById("operations-status");
const headingEl = document.getElementById("operations-heading");
const countEl = document.getElementById("operations-count");
const tableBody = document.getElementById("operations-body");
const emptyEl = document.getElementById("operations-empty");

function localIsoDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDate(dateValue) {
  const [year, month, day] = dateValue.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(year, month - 1, day));
}

function setStatus(message, type = "") {
  statusEl.textContent = message;
  statusEl.className = `global-operations-status ${type}`.trim();
}

function appendCell(row, value, className = "") {
  const cell = document.createElement("td");
  cell.textContent = value ?? "";
  if (className) cell.className = className;
  row.appendChild(cell);
}

function renderRows(rows) {
  tableBody.replaceChildren();

  for (const operation of rows) {
    const row = document.createElement("tr");
    appendCell(row, operation.job);
    appendCell(row, operation.suffix);
    appendCell(row, operation.seq);
    appendCell(row, operation.operation);
    appendCell(row, operation.description);
    appendCell(row, operation.employee);
    appendCell(row, operation.part);
    appendCell(row, operation.router);
    appendCell(row, operation.unitsOpen, "number");
    appendCell(row, operation.unitsComplete, "number");
    appendCell(row, operation.unitsScrap, "number");
    appendCell(row, operation.sourceTable);
    tableBody.appendChild(row);
  }

  emptyEl.hidden = rows.length !== 0;
}

async function loadOperations() {
  if (!dateInput.value) {
    setStatus("Choose a date.", "error");
    return;
  }

  setStatus("Loading operations...", "loading");
  countEl.textContent = "";
  tableBody.replaceChildren();
  emptyEl.hidden = true;

  try {
    const apiUrl = await getApiUrl();
    const params = new URLSearchParams({ date: dateInput.value });
    const response = await fetch(
      `${apiUrl}/global-operations?${params.toString()}`,
      { credentials: "include" },
    );
    const payload = await response.json().catch(() => ({}));

    if (!response.ok || !payload.success) {
      throw new Error(payload.error || "Unable to load operations.");
    }

    renderRows(payload.rows || []);
    headingEl.textContent = `Operations completed ${formatDate(payload.date)}`;
    countEl.textContent = `${payload.rowCount} operation${payload.rowCount === 1 ? "" : "s"}`;
    setStatus(
      payload.rowCount
        ? "Live Global data loaded."
        : "The selected date contains no completed operations.",
      payload.rowCount ? "success" : "",
    );
  } catch (err) {
    headingEl.textContent = `Operations completed ${formatDate(dateInput.value)}`;
    countEl.textContent = "";
    renderRows([]);
    emptyEl.hidden = true;
    setStatus(`Error: ${err.message}`, "error");
  }
}

dateInput.value = localIsoDate();
form.addEventListener("submit", (event) => {
  event.preventDefault();
  loadOperations();
});
dateInput.addEventListener("change", loadOperations);

loadOperations();
