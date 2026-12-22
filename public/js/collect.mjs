import { getApiUrl, getSessionUser, loadHeaderFooter } from "./utils.mjs";

loadHeaderFooter();

let collectionId = null;
let currentUser = null;
let collectionHeader = null;

function escapeHtml(value) {
  const element = document.createElement("div");
  element.textContent = value ?? "";
  return element.innerHTML;
}

function formatId(value) {
  return String(value ?? "").padStart(7, "0");
}

function formatDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString();
}

function formatSpecificationValue(value, decimalPlaces) {
  if (value === null || value === undefined || value === "") return "-";
  const numericValue = Number(value);
  const places = Number.parseInt(decimalPlaces, 10);
  if (!Number.isFinite(numericValue)) return String(value);
  if (!Number.isInteger(places) || places < 0 || places > 100) {
    return numericValue.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  }
  return numericValue.toFixed(places);
}

function renderHeader(header) {
  collectionHeader = header;
  document.getElementById("collection-title").textContent =
    `Collection ${formatId(header.PRODUCT_COLLECT_ID)}`;
  document.getElementById("collection-header").innerHTML = `
    <h2>Collection Header</h2>
    <div class="collection-header-grid">
      <div><span>Product</span><strong>${escapeHtml(header.PRODUCT_ID || "-")}</strong></div>
      <div><span>Product Revision</span><strong>${escapeHtml(header.PRODUCT_REV_LEVEL || "-")}</strong></div>
      <div><span>Operation</span><strong>${escapeHtml(header.OPERATION_NO || "-")}</strong></div>
      <div><span>Lot Number</span><strong>${escapeHtml(header.LOT_NUMBER || "-")}</strong></div>
      <div><span>Lot Size</span><strong>${escapeHtml(header.LOT_SIZE ?? "-")}</strong></div>
      <div><span>Accepted</span><strong>${escapeHtml(header.ACCEPTED ?? "-")}</strong></div>
      <div><span>Rejected</span><strong>${escapeHtml(header.REJECTED ?? "-")}</strong></div>
      <div><span>Collection Date</span><strong>${escapeHtml(formatDate(header.COLLECTION_DATE))}</strong></div>
      <div><span>Inspection Plan</span><strong>${escapeHtml(header.PRD_INSP_PLN_SYSID ? formatId(header.PRD_INSP_PLN_SYSID) : "No plan associated")}</strong></div>
      <div><span>Plan Name</span><strong>${escapeHtml(header.PLAN_NAME || "-")}</strong></div>
      <div><span>Assigned To</span><strong>${escapeHtml(header.ASSIGNED_TO || "-")}</strong></div>
      <div><span>Plan Revision</span><strong>${escapeHtml(header.PLAN_REV_LEVEL || "-")}</strong></div>
      <div><span>Status</span><strong>${header.CLOSED === "Y" ? `Closed ${escapeHtml(formatDate(header.CLOSED_DATE))}` : "Open"}</strong></div>
    </div>
  `;
}

function renderCharacteristics(characteristics, hasPlan, isClosed) {
  const container = document.getElementById("collection-inspection");
  if (!hasPlan) {
    container.innerHTML = `
      <h2>Inspection Information</h2>
      <div class="empty-message">
        This collection header has no inspection plan associated with it.
      </div>
    `;
    return;
  }
  if (!characteristics.length) {
    container.innerHTML = `
      <h2>Inspection Information</h2>
      <div class="empty-message">The associated plan has no characteristics.</div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="collection-inspection-heading">
      <h2>Inspection Information</h2>
      <div class="collection-inspection-actions">
        <button type="button" id="save-collection-results" class="button" ${isClosed ? "disabled" : ""}>
          Save Results
        </button>
        <button type="button" id="close-collection" class="button collection-close-button" ${isClosed ? "disabled" : ""}>
          ${isClosed ? "Collection Closed" : "Close Collection"}
        </button>
      </div>
    </div>
    <div class="collection-results-scroll">
      <table class="collection-results-table">
        <thead>
          <tr>
            <th>Characteristic</th>
            <th>Name</th>
            <th>Nominal</th>
            <th>Lower</th>
            <th>Upper</th>
            <th>Units</th>
            <th>Sample Plan</th>
            <th>Planned Sample</th>
            <th>Sample Size</th>
            <th>Tool ID</th>
            <th>Results</th>
          </tr>
        </thead>
        <tbody>
          ${characteristics
            .map(
              (characteristic) => `
                <tr data-char-number="${escapeHtml(characteristic.CHAR_NUMBER)}">
                  <td>${escapeHtml(characteristic.CHAR_NUMBER)}</td>
                  <td>${escapeHtml(characteristic.CHAR_NAME || "-")}</td>
                  <td>${escapeHtml(formatSpecificationValue(characteristic.NOMINAL, characteristic.SIGNIFICAT_DIGITS))}</td>
                  <td>${escapeHtml(formatSpecificationValue(characteristic.LOWER, characteristic.SIGNIFICAT_DIGITS))}</td>
                  <td>${escapeHtml(formatSpecificationValue(characteristic.UPPER, characteristic.SIGNIFICAT_DIGITS))}</td>
                  <td>${escapeHtml(characteristic.UNITS || "-")}</td>
                  <td>${escapeHtml(characteristic.SAMPLE_PLAN_ID || "-")}</td>
                  <td>${escapeHtml(characteristic.CALCULATED_SAMPLE_SIZE ?? characteristic.PLANNED_SAMPLE_SIZE ?? "-")}</td>
                  <td>
                    <input
                      class="collection-sample-size"
                      type="number"
                      min="0"
                      step="1"
                      value="${escapeHtml(characteristic.SAMPLE_SIZE ?? characteristic.CALCULATED_SAMPLE_SIZE ?? characteristic.PLANNED_SAMPLE_SIZE ?? "")}"
                      ${isClosed ? "disabled" : ""}
                    />
                  </td>
                  <td>
                    <input
                      class="collection-tool-id"
                      type="text"
                      maxlength="16"
                      value="${escapeHtml(characteristic.DEVICE_ID ?? characteristic.PLANNED_DEVICE_ID ?? "")}"
                      ${isClosed ? "disabled" : ""}
                    />
                  </td>
                  <td>
                    <select
                      class="collection-result"
                      ${isClosed ? "disabled" : ""}
                    >
                      <option value="Pending" ${normalizeResult(characteristic.RESULT) === "Pending" ? "selected" : ""}>Pending</option>
                      <option value="Pass" ${normalizeResult(characteristic.RESULT) === "Pass" ? "selected" : ""}>Pass</option>
                      <option value="Fail" ${normalizeResult(characteristic.RESULT) === "Fail" ? "selected" : ""}>Fail</option>
                    </select>
                  </td>
                </tr>
              `,
            )
            .join("")}
        </tbody>
      </table>
    </div>
    <div id="collection-save-status" class="collection-save-status"></div>
  `;

  document
    .getElementById("save-collection-results")
    .addEventListener("click", saveResults);
  document
    .getElementById("close-collection")
    .addEventListener("click", closeCollection);
}

function normalizeResult(value) {
  const result = String(value || "").trim().toLowerCase();
  if (result === "pass" || result === "p" || result === "accepted") {
    return "Pass";
  }
  if (result === "fail" || result === "f" || result === "rejected") {
    return "Fail";
  }
  return "Pending";
}

async function saveResults() {
  const status = document.getElementById("collection-save-status");
  const button = document.getElementById("save-collection-results");

  button.disabled = true;
  status.textContent = "Saving...";
  status.className = "collection-save-status";
  try {
    const result = await saveCurrentResults();
    status.textContent = `Saved ${result.saved} characteristic row(s).`;
    status.classList.add("success");
  } catch (error) {
    status.textContent = error.message;
    status.classList.add("error");
  } finally {
    button.disabled = false;
  }
}

function isCloseBalanceValid() {
  const accepted = Number.parseInt(
    document.getElementById("close-accepted").value,
    10,
  );
  const rejected = Number.parseInt(
    document.getElementById("close-rejected").value,
    10,
  );
  const lotSize = Number.parseInt(collectionHeader?.LOT_SIZE, 10);
  return (
    Number.isInteger(accepted) &&
    Number.isInteger(rejected) &&
    accepted >= 0 &&
    rejected >= 0 &&
    Number.isInteger(lotSize) &&
    accepted + rejected === lotSize
  );
}

function updateCloseBalanceStatus() {
  const status = document.getElementById("close-balance-status");
  const accepted = Number.parseInt(
    document.getElementById("close-accepted").value,
    10,
  );
  const rejected = Number.parseInt(
    document.getElementById("close-rejected").value,
    10,
  );
  const lotSize = Number.parseInt(collectionHeader?.LOT_SIZE, 10);
  const valid = isCloseBalanceValid();
  status.textContent = valid
    ? "Accepted + Rejected = Lot Size"
    : `Current total: ${accepted + rejected || 0}; required: ${lotSize || "-"}`;
  status.className = `collection-save-status ${valid ? "balance-match" : "balance-mismatch"}`;
}

async function saveCurrentResults() {
  const rows = Array.from(
    document.querySelectorAll(".collection-results-table tbody tr"),
  );
  const results = rows.map((row) => ({
    CHAR_NUMBER: row.dataset.charNumber,
    SAMPLE_SIZE: row.querySelector(".collection-sample-size").value,
    DEVICE_ID: row.querySelector(".collection-tool-id").value.trim(),
    RESULT: row.querySelector(".collection-result").value.trim(),
  }));
  const apiUrl = await getApiUrl();
  const response = await fetch(
    `${apiUrl}/collect/prod-plan-data/${collectionId}/results`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ results, modifiedBy: currentUser }),
    },
  );
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(result.error || "Failed to save inspection results.");
  }
  return result;
}

async function initialize() {
  collectionId = new URLSearchParams(window.location.search).get("id");
  if (!collectionId) {
    document.getElementById("collection-header").innerHTML =
      '<div class="empty-message">No collection ID provided.</div>';
    document.getElementById("collection-inspection").innerHTML = "";
    return;
  }

  try {
    currentUser = await getSessionUser();
    const apiUrl = await getApiUrl();
    const response = await fetch(
      `${apiUrl}/collect/prod-plan-data/${encodeURIComponent(collectionId)}/details`,
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || "Failed to load collection.");
    }

    renderHeader(data.header);
    renderCharacteristics(
      data.characteristics || [],
      Boolean(data.header.PRD_INSP_PLN_SYSID),
      data.header.CLOSED === "Y",
    );
  } catch (error) {
    document.getElementById("collection-header").innerHTML =
      `<div class="empty-message">${escapeHtml(error.message)}</div>`;
    document.getElementById("collection-inspection").innerHTML = "";
  }
}

document.addEventListener("DOMContentLoaded", initialize);

document
  .getElementById("close-collection-form")
  .addEventListener("submit", (event) => {
    event.preventDefault();
    confirmCloseCollection();
  });
document
  .getElementById("cancel-close-collection")
  .addEventListener("click", () => {
    document.getElementById("close-collection-dialog").close();
  });
["close-accepted", "close-rejected"].forEach((fieldId) => {
  document.getElementById(fieldId).addEventListener("input", updateCloseBalanceStatus);
});

async function closeCollection() {
  document.getElementById("close-accepted").value =
    collectionHeader?.ACCEPTED ?? 0;
  document.getElementById("close-rejected").value =
    collectionHeader?.REJECTED ?? 0;
  document.getElementById("close-lot-size").textContent =
    `Lot Size: ${collectionHeader?.LOT_SIZE ?? "-"}`;
  updateCloseBalanceStatus();
  document.getElementById("close-collection-dialog").showModal();
}

async function confirmCloseCollection() {
  const status = document.getElementById("collection-save-status");
  const button = document.getElementById("close-collection");
  const accepted = Number.parseInt(
    document.getElementById("close-accepted").value,
    10,
  );
  const rejected = Number.parseInt(
    document.getElementById("close-rejected").value,
    10,
  );
  if (!isCloseBalanceValid()) {
    updateCloseBalanceStatus();
    return;
  }

  button.disabled = true;
  status.textContent = "Closing collection...";
  status.className = "collection-save-status";

  try {
    await saveCurrentResults();
    const apiUrl = await getApiUrl();
    const response = await fetch(
      `${apiUrl}/collect/prod-plan-data/${collectionId}/close`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accepted, rejected, closedBy: currentUser }),
      },
    );
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.error || "Failed to close collection.");
    }
    window.location.reload();
  } catch (error) {
    status.textContent = error.message;
    status.classList.add("error");
    button.disabled = false;
  }
}
