/**
 * Product Detail Module
 * Shows details for a specific product with its characteristics
 */

import { loadHeaderFooter } from "./utils.mjs";
import { getCurrentUser } from "./auth-utils.mjs";

loadHeaderFooter();

const PRODUCT_API_URL = "/products";
const CHAR_API_URL = "/product-char";
const DOCUMENT_API_URL = "/product-document";
let currentProductId = null;
let currentProduct = null;
let allCharacteristics = [];
let allProductDocuments = [];
let allCharacteristicTypes = [];
let editingCharacteristic = null;

/**
 * Get product ID from URL query parameter
 */
function getProductIdFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get("productId");
}

/**
 * Initialize - load product and characteristics
 */
export async function initialize() {
  const productId = getProductIdFromUrl();

  if (!productId) {
    document.getElementById("mainContent").innerHTML =
      '<div class="content"><div class="empty-message">No product selected. <a href="products.html">← Back to Products</a></div></div>';
    return;
  }

  currentProductId = productId;
  document.getElementById("pageTitle").textContent = `Product - ${productId}`;

  // Set up event listeners for edit product modal controls
  document
    .getElementById("editBtnCancel")
    .addEventListener("click", closeEditModal);
  document
    .getElementById("editBackdrop")
    .addEventListener("click", closeEditModal);
  document
    .getElementById("editBtnSave")
    .addEventListener("click", saveProductEdit);

  // Set up event listeners for add characteristic
  document
    .getElementById("btnAddChar")
    .addEventListener("click", openCharModal);
  document
    .getElementById("btnCancel")
    .addEventListener("click", closeCharModal);
  document.getElementById("backdrop").addEventListener("click", closeCharModal);
  document
    .getElementById("btnSave")
    .addEventListener("click", saveCharacteristic);

  // Set up event listeners for edit characteristic modal
  document
    .getElementById("editCharBtnCancel")
    .addEventListener("click", closeEditCharModal);
  document
    .getElementById("editCharBackdrop")
    .addEventListener("click", closeEditCharModal);
  document
    .getElementById("editCharBtnSave")
    .addEventListener("click", saveEditCharacteristic);

  document
    .getElementById("btnAddDocument")
    .addEventListener("click", openDocumentModal);
  document
    .getElementById("documentBtnCancel")
    .addEventListener("click", closeDocumentModal);
  document
    .getElementById("documentBackdrop")
    .addEventListener("click", closeDocumentModal);
  document
    .getElementById("documentBtnSave")
    .addEventListener("click", saveProductDocument);

  // Load product, characteristics, and documents
  await loadProduct();
  await loadCharacteristics();
  await loadCharacteristicTypes();
  await loadProductDocuments();
}

/**
 * Load product details
 */
async function loadProduct() {
  try {
    const response = await fetch(
      `${PRODUCT_API_URL}/${encodeURIComponent(currentProductId)}`,
    );

    if (!response.ok) {
      showError("Failed to load product");
      return;
    }

    currentProduct = await response.json();
    renderProductDetails();
  } catch (error) {
    showError(`Error loading product: ${error.message}`);
  }
}

/**
 * Render product details
 */
function renderProductDetails() {
  if (!currentProduct) return;

  const p = currentProduct;
  const statusBadge =
    p.STATUS === "C"
      ? '<span class="badge badge-ok">Current</span>'
      : p.STATUS === "O"
        ? '<span class="badge badge-no">Obsolete</span>'
        : p.STATUS === "D"
          ? '<span class="badge">Development</span>'
          : "-";

  const html = `
    <div class="product-info-header">
      <h3>Product Information</h3>
      <button class="btn-sm btn-primary" id="btnEdit">Edit</button>
    </div>
    <div class="detail-grid">
      <div class="detail-field">
        <span class="detail-label">Product ID</span>
        <span class="detail-value">${escapeHtml(p.PRODUCT_ID)}</span>
      </div>
      <div class="detail-field">
        <span class="detail-label">Name</span>
        <span class="detail-value ${!p.NAME ? "empty" : ""}">${p.NAME ? escapeHtml(p.NAME) : "—"}</span>
      </div>
      <div class="detail-field">
        <span class="detail-label">Type</span>
        <span class="detail-value ${!p.PRODUCT_TYPE ? "empty" : ""}">${p.PRODUCT_TYPE ? escapeHtml(p.PRODUCT_TYPE) : "—"}</span>
      </div>
      <div class="detail-field">
        <span class="detail-label">Status</span>
        <span class="detail-value">${statusBadge}</span>
      </div>
      <div class="detail-field">
        <span class="detail-label">Revision Level</span>
        <span class="detail-value ${!p.REVISION_LEVEL ? "empty" : ""}">${p.REVISION_LEVEL ? escapeHtml(p.REVISION_LEVEL) : "—"}</span>
      </div>
      <div class="detail-field">
        <span class="detail-label">Drawing Number</span>
        <span class="detail-value ${!p.DRAWING_NUMBER ? "empty" : ""}">${p.DRAWING_NUMBER ? escapeHtml(p.DRAWING_NUMBER) : "—"}</span>
      </div>
      <div class="detail-field">
        <span class="detail-label">Reference</span>
        <span class="detail-value ${!p.REFERENCE ? "empty" : ""}">${p.REFERENCE ? escapeHtml(p.REFERENCE) : "—"}</span>
      </div>
      <div class="detail-field">
        <span class="detail-label">Created By</span>
        <span class="detail-value">${escapeHtml(p.CREATE_BY)}</span>
      </div>
      <div class="detail-field">
        <span class="detail-label">Created Date</span>
        <span class="detail-value">${p.CREATE_DATE ? p.CREATE_DATE.split("T")[0] : "—"}</span>
      </div>
      <div class="detail-field">
        <span class="detail-label">Modified Date</span>
        <span class="detail-value">${p.MODIFIED_DATE ? p.MODIFIED_DATE.split("T")[0] : "—"}</span>
      </div>
    </div>
  `;

  document.getElementById("detailsContainer").innerHTML = html;

  // Re-attach event listener for Edit button after rendering
  document.getElementById("btnEdit").addEventListener("click", openEditModal);
}

/**
 * Load characteristics for this product
 */
async function loadCharacteristics() {
  try {
    const response = await fetch(
      `${CHAR_API_URL}/${encodeURIComponent(currentProductId)}`,
    );

    if (!response.ok) {
      allCharacteristics = [];
      renderCharacteristics();
      return;
    }

    allCharacteristics = (await response.json()) || [];
    renderCharacteristics();
  } catch (error) {
    console.error("Error loading characteristics:", error);
    allCharacteristics = [];
    renderCharacteristics();
  }
}

/**
 * Load characteristic types from PRD_CHAR_TYPE table
 */
async function loadCharacteristicTypes() {
  try {
    const response = await fetch(`${CHAR_API_URL}/types`);

    if (!response.ok) {
      console.error("Failed to load characteristic types");
      allCharacteristicTypes = [];
      return;
    }

    allCharacteristicTypes = (await response.json()) || [];
  } catch (error) {
    console.error("Error loading characteristic types:", error);
    allCharacteristicTypes = [];
  }
}

/**
 * Populate TYPE dropdown with characteristic types
 */
function populateTypeSelects() {
  const typeSelects = [
    document.getElementById("TYPE"),
    document.getElementById("editCharTYPE"),
  ];

  for (const select of typeSelects) {
    if (!select) continue;

    // Keep the empty option and add type options
    const currentValue = select.value;
    select.innerHTML = '<option value="">--</option>';

    if (allCharacteristicTypes.length > 0) {
      allCharacteristicTypes.forEach((type) => {
        const option = document.createElement("option");
        option.value = type.PRD_CHAR_TYPE;
        option.textContent = `${type.PRD_CHAR_TYPE}${type.DESCRIPTION ? " - " + type.DESCRIPTION : ""}`;
        select.appendChild(option);
      });
    }

    // Restore the previous value if it exists
    if (currentValue) {
      select.value = currentValue;
    }
  }
}

/**
 * Render characteristics table
 */
function renderCharacteristics() {
  const container = document.getElementById("charContainer");

  if (!allCharacteristics || allCharacteristics.length === 0) {
    container.innerHTML = `
      <div class="empty-message">
        No characteristics found for this product.
      </div>
    `;
    return;
  }

  const html = `
    <table>
      <thead>
        <tr>
          <th>Char No</th>
          <th>Characteristic Name</th>
          <th>Type</th>
          <th>Nominal</th>
          <th>Lower</th>
          <th>Upper</th>
          <th>Sig Digits</th>
          <th>Units</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        ${allCharacteristics
          .map(
            (c) => `
          <tr>
            <td><span class="badge badge-char" style="cursor: pointer;" data-char-no="${c.CHAR_NO}">${c.CHAR_NO}</span></td>
            <td>${c.NAME || "-"}</td>
            <td>${c.TYPE || "-"}</td>
            <td>${formatNumberWithDecimalPlaces(c.NOMINAL, c.SIGNIFICAT_DIGITS)}</td>
            <td>${formatNumberWithDecimalPlaces(c.LOWER, c.SIGNIFICAT_DIGITS)}</td>
            <td>${formatNumberWithDecimalPlaces(c.UPPER, c.SIGNIFICAT_DIGITS)}</td>
            <td>${c.SIGNIFICAT_DIGITS || "-"}</td>
            <td>${c.UNITS || "-"}</td>
            <td>${
              c.STATUS === "A"
                ? '<span class="badge badge-ok">Active</span>'
                : c.STATUS === "I"
                  ? '<span class="badge badge-no">Inactive</span>'
                  : "-"
            }</td>
          </tr>
        `,
          )
          .join("")}
      </tbody>
    </table>
  `;

  container.innerHTML = html;

  // Add click event listeners to all Char No badges
  document.querySelectorAll(".badge-char[data-char-no]").forEach((badge) => {
    badge.addEventListener("click", (e) => {
      const charNo = e.target.getAttribute("data-char-no");
      const char = allCharacteristics.find((c) => c.CHAR_NO === charNo);
      if (char) {
        openEditCharModal(char);
      }
    });
  });
}

async function loadProductDocuments() {
  try {
    const response = await fetch(
      `${DOCUMENT_API_URL}/${encodeURIComponent(currentProductId)}`,
    );
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || "Failed to load product documents");
    }

    allProductDocuments = (await response.json()) || [];
    renderProductDocuments();
  } catch (error) {
    console.error("Error loading product documents:", error);
    allProductDocuments = [];
    renderProductDocuments(error.message);
  }
}

function renderProductDocuments(errorMessage = "") {
  const container = document.getElementById("documentContainer");

  if (errorMessage) {
    container.innerHTML = `<div class="empty-message">${escapeHtml(errorMessage)}</div>`;
    return;
  }
  if (!allProductDocuments.length) {
    container.innerHTML = `
      <div class="empty-message">
        No product documents found. Click "+ Add" to upload one.
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="documents-table-container">
      <table>
        <thead>
          <tr>
            <th>Document</th>
            <th>Origin</th>
            <th>Type</th>
            <th>Size</th>
            <th>Added By</th>
            <th>Added Date</th>
            <th>Display</th>
          </tr>
        </thead>
        <tbody>
          ${allProductDocuments
            .map((document) => {
              const viewUrl = `${DOCUMENT_API_URL}/${encodeURIComponent(
                document.PRODUCT_ID,
              )}/${encodeURIComponent(document.DOCUMENT_ID)}/view`;
              const createdDate = document.CREATE_DATE
                ? new Date(document.CREATE_DATE).toLocaleDateString()
                : "-";

              return `
                <tr>
                  <td>${escapeHtml(document.DOCUMENT_NAME || document.FILE_NAME)}</td>
                  <td>${escapeHtml(document.DOCUMENT_ORIGIN)}</td>
                  <td>${escapeHtml(document.DOCUMENT_TYPE)}</td>
                  <td>${formatFileSize(document.FILE_SIZE)}</td>
                  <td>${escapeHtml(document.CREATE_BY || "-")}</td>
                  <td>${escapeHtml(createdDate)}</td>
                  <td>
                    <a href="${viewUrl}" target="_blank" rel="noopener">View</a>
                  </td>
                </tr>
              `;
            })
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function formatFileSize(bytes) {
  const size = Number(bytes);
  if (!Number.isFinite(size) || size < 0) return "-";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export function openDocumentModal() {
  document.getElementById("documentForm").reset();
  document.getElementById("documentErrorBox").classList.remove("show");
  document.getElementById("documentProductId").value = currentProductId;
  document.getElementById("documentBackdrop").classList.add("open");
  document.getElementById("documentModal").classList.add("open");
  document.getElementById("documentOrigin").focus();
}

export function closeDocumentModal() {
  document.getElementById("documentBackdrop").classList.remove("open");
  document.getElementById("documentModal").classList.remove("open");
  document.getElementById("documentErrorBox").classList.remove("show");
  document.getElementById("documentForm").reset();
}

export async function saveProductDocument() {
  const form = document.getElementById("documentForm");
  const fileInput = document.getElementById("documentFile");
  const origin = document.getElementById("documentOrigin").value;
  const documentType = document.getElementById("documentType").value;
  const saveButton = document.getElementById("documentBtnSave");
  const errorBox = document.getElementById("documentErrorBox");

  errorBox.classList.remove("show");
  errorBox.textContent = "";

  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }
  if (!fileInput.files.length) {
    showDocumentError("A file is required.");
    return;
  }

  const formData = new window.FormData();
  formData.append("productId", currentProductId);
  formData.append(
    "documentName",
    document.getElementById("documentName").value.trim(),
  );
  formData.append("origin", origin);
  formData.append("documentType", documentType);
  formData.append("file", fileInput.files[0]);

  saveButton.disabled = true;
  try {
    const response = await fetch(DOCUMENT_API_URL, {
      method: "POST",
      body: formData,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      showDocumentError(result.error || "Failed to save product document.");
      return;
    }

    closeDocumentModal();
    await loadProductDocuments();
  } catch (error) {
    showDocumentError(`Error: ${error.message}`);
  } finally {
    saveButton.disabled = false;
  }
}

function showDocumentError(message) {
  const errorBox = document.getElementById("documentErrorBox");
  errorBox.textContent = message;
  errorBox.classList.add("show");
}

/**
 * Helper: Format numbers
 */
function formatNumber(val) {
  if (!val) return "-";
  if (typeof val === "number") {
    return val.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  }
  return val;
}

/**
 * Helper: Format number with specific precision based on significant digits
 */
function formatNumberWithPrecision(val, sigDigs) {
  if (val === null || val === undefined || val === "") return "-";
  if (typeof val !== "number") return val;
  if (val === 0) return "0";

  // If significant digits is specified, format to that precision
  if (sigDigs && sigDigs > 0) {
    return val.toPrecision(sigDigs);
  }
  // Otherwise, use default formatting (6 decimals with trailing zeros removed)
  return val.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
}

function formatNumberWithDecimalPlaces(val, decimalPlaces) {
  if (val === null || val === undefined || val === "") return "-";

  const numericVal = Number(val);
  const places = Number.parseInt(decimalPlaces, 10);
  if (!Number.isFinite(numericVal)) return val;
  if (!Number.isInteger(places) || places < 0 || places > 100) {
    return formatNumberWithPrecision(numericVal, decimalPlaces);
  }

  return numericVal.toFixed(places);
}

/**
 * Open edit product modal
 */
export async function openEditModal() {
  if (!currentProduct) return;

  const editModal = document.getElementById("editModal");
  const editBackdrop = document.getElementById("editBackdrop");
  const editForm = document.getElementById("editForm");
  const editErrorBox = document.getElementById("editErrorBox");

  editForm.reset();
  editErrorBox.classList.remove("show");
  editBackdrop.classList.add("open");
  editModal.classList.add("open");

  // Pre-fill with current product data
  document.getElementById("editPRODUCT_ID").value = currentProduct.PRODUCT_ID;
  document.getElementById("editSTATUS").value = currentProduct.STATUS || "C";
  document.getElementById("editNAME").value = currentProduct.NAME || "";
  document.getElementById("editPRODUCT_TYPE").value =
    currentProduct.PRODUCT_TYPE || "";
  document.getElementById("editREVISION_LEVEL").value =
    currentProduct.REVISION_LEVEL || "";
  document.getElementById("editDRAWING_NUMBER").value =
    currentProduct.DRAWING_NUMBER || "";
  document.getElementById("editREFERENCE").value =
    currentProduct.REFERENCE || "";

  document.getElementById("editNAME").focus();
}

/**
 * Close edit product modal
 */
export function closeEditModal() {
  const editModal = document.getElementById("editModal");
  const editBackdrop = document.getElementById("editBackdrop");
  const editErrorBox = document.getElementById("editErrorBox");

  editBackdrop.classList.remove("open");
  editModal.classList.remove("open");
  editErrorBox.classList.remove("show");
  document.getElementById("editForm").reset();
}

/**
 * Save product edits
 */
export async function saveProductEdit() {
  const productId = document.getElementById("editPRODUCT_ID").value;
  const status = (document.getElementById("editSTATUS").value || "").trim();
  const name = (document.getElementById("editNAME").value || "").trim();
  const productType = (
    document.getElementById("editPRODUCT_TYPE").value || ""
  ).trim();
  const revisionLevel = (
    document.getElementById("editREVISION_LEVEL").value || ""
  ).trim();
  const drawingNumber = (
    document.getElementById("editDRAWING_NUMBER").value || ""
  ).trim();
  const reference = (
    document.getElementById("editREFERENCE").value || ""
  ).trim();
  const editErrorBox = document.getElementById("editErrorBox");

  editErrorBox.classList.remove("show");
  editErrorBox.textContent = "";

  if (!status) {
    showEditError("Status is required");
    return;
  }

  const currentUser = await getCurrentUser();

  const data = {
    PRODUCT_ID: productId,
    STATUS: status,
    NAME: name || null,
    PRODUCT_TYPE: productType || null,
    REVISION_LEVEL: revisionLevel || null,
    DRAWING_NUMBER: drawingNumber || null,
    REFERENCE: reference || null,
    MODIFIED_BY: currentUser?.name || "SYSTEM",
  };

  try {
    const response = await fetch(
      `${PRODUCT_API_URL}/${encodeURIComponent(productId)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
    );

    if (!response.ok) {
      const error = await response.json();
      showEditError(error.error || "Failed to save product");
      return;
    }

    closeEditModal();
    await loadProduct();
  } catch (error) {
    showEditError(`Error: ${error.message}`);
  }
}

/**
 * Open add characteristic modal
 */
export async function openCharModal() {
  const modal = document.getElementById("modal");
  const backdrop = document.getElementById("backdrop");
  const form = document.getElementById("form");
  const errorBox = document.getElementById("errorBox");

  form.reset();
  errorBox.classList.remove("show");
  backdrop.classList.add("open");
  modal.classList.add("open");

  document.getElementById("PRODUCT_ID").value = currentProductId;

  // Set current date as default issue date
  const today = new Date();
  const todayString = today.toISOString().split("T")[0];
  document.getElementById("ISSUE_DATE").value = todayString;

  // Set default status to Active
  document.getElementById("STATUS").value = "A";

  // Populate TYPE dropdown
  populateTypeSelects();

  document.getElementById("REVISION_LEVEL").focus();
}

/**
 * Open edit characteristic modal
 */
export async function openEditCharModal(characteristic) {
  editingCharacteristic = characteristic;

  const editCharModal = document.getElementById("editCharModal");
  const editCharBackdrop = document.getElementById("editCharBackdrop");
  const editCharForm = document.getElementById("editCharForm");
  const editCharErrorBox = document.getElementById("editCharErrorBox");

  editCharForm.reset();
  editCharErrorBox.classList.remove("show");
  editCharBackdrop.classList.add("open");
  editCharModal.classList.add("open");

  // Populate TYPE dropdown
  populateTypeSelects();

  // Pre-fill with current characteristic data
  document.getElementById("editCharPRODUCT_ID").value =
    characteristic.PRODUCT_ID;
  document.getElementById("editCharCHAR_NO").value = characteristic.CHAR_NO;
  document.getElementById("editCharREVISION_LEVEL").value =
    characteristic.REVISION_LEVEL || "";
  document.getElementById("editCharSTATUS").value =
    characteristic.STATUS || "A";
  document.getElementById("editCharNOMINAL").value =
    characteristic.NOMINAL || "";
  document.getElementById("editCharLOWER").value = characteristic.LOWER || "";
  document.getElementById("editCharUPPER").value = characteristic.UPPER || "";
  document.getElementById("editCharNAME").value = characteristic.NAME || "";
  document.getElementById("editCharTYPE").value = characteristic.TYPE || "";
  document.getElementById("editCharUNITS").value = characteristic.UNITS || "";
  document.getElementById("editCharSIGNIFICAT_DIGITS").value =
    characteristic.SIGNIFICAT_DIGITS || "";

  document.getElementById("editCharREVISION_LEVEL").focus();
}

/**
 * Close edit characteristic modal
 */
export function closeEditCharModal() {
  const editCharModal = document.getElementById("editCharModal");
  const editCharBackdrop = document.getElementById("editCharBackdrop");
  const editCharErrorBox = document.getElementById("editCharErrorBox");

  editCharBackdrop.classList.remove("open");
  editCharModal.classList.remove("open");
  editCharErrorBox.classList.remove("show");
  document.getElementById("editCharForm").reset();
  editingCharacteristic = null;
}

/**
 * Save edited characteristic
 */
export async function saveEditCharacteristic() {
  if (!editingCharacteristic) return;

  const charNo = document.getElementById("editCharCHAR_NO").value;
  const productId = document.getElementById("editCharPRODUCT_ID").value;
  const revisionLevel = (
    document.getElementById("editCharREVISION_LEVEL").value || ""
  ).trim();
  const status = (document.getElementById("editCharSTATUS").value || "").trim();
  const nominal = document.getElementById("editCharNOMINAL").value
    ? parseFloat(document.getElementById("editCharNOMINAL").value)
    : null;
  const lower = document.getElementById("editCharLOWER").value
    ? parseFloat(document.getElementById("editCharLOWER").value)
    : null;
  const upper = document.getElementById("editCharUPPER").value
    ? parseFloat(document.getElementById("editCharUPPER").value)
    : null;
  const name = (document.getElementById("editCharNAME").value || "").trim();
  const type = (document.getElementById("editCharTYPE").value || "").trim();
  const units = (document.getElementById("editCharUNITS").value || "").trim();
  const sigDigs = document.getElementById("editCharSIGNIFICAT_DIGITS").value
    ? parseInt(document.getElementById("editCharSIGNIFICAT_DIGITS").value)
    : null;
  const editCharErrorBox = document.getElementById("editCharErrorBox");

  editCharErrorBox.classList.remove("show");
  editCharErrorBox.textContent = "";

  if (!revisionLevel) {
    showEditCharError("Revision Level is required");
    return;
  }

  const currentUser = await getCurrentUser();

  const data = {
    PRODUCT_ID: productId,
    CHAR_NO: charNo,
    REVISION_LEVEL: revisionLevel,
    STATUS: status || null,
    NOMINAL: nominal,
    LOWER: lower,
    UPPER: upper,
    NAME: name || null,
    TYPE: type || null,
    UNITS: units ? units.toUpperCase() : null,
    SIGNIFICAT_DIGITS: sigDigs,
    MODIFIED_BY: currentUser?.name || "SYSTEM",
  };

  try {
    const response = await fetch(
      `${CHAR_API_URL}/${encodeURIComponent(productId)}/${encodeURIComponent(charNo)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
    );

    if (!response.ok) {
      const error = await response.json();
      showEditCharError(error.error || "Failed to save characteristic");
      return;
    }

    closeEditCharModal();
    await loadCharacteristics();
  } catch (error) {
    showEditCharError(`Error: ${error.message}`);
  }
}

/**
 * Close add characteristic modal
 */
export function closeCharModal() {
  const modal = document.getElementById("modal");
  const backdrop = document.getElementById("backdrop");
  const errorBox = document.getElementById("errorBox");

  backdrop.classList.remove("open");
  modal.classList.remove("open");
  errorBox.classList.remove("show");
  document.getElementById("form").reset();
}

/**
 * Save characteristic
 */
export async function saveCharacteristic() {
  const productId = document.getElementById("PRODUCT_ID").value;
  const revisionLevel = (
    document.getElementById("REVISION_LEVEL").value || ""
  ).trim();
  const errorBox = document.getElementById("errorBox");

  errorBox.classList.remove("show");
  errorBox.textContent = "";

  if (!revisionLevel) {
    showErrorBox("Revision Level is required");
    return;
  }

  const name = (document.getElementById("NAME").value || "").trim();
  if (!name) {
    showErrorBox("Name is required");
    return;
  }

  const currentUser = await getCurrentUser();

  const data = {
    PRODUCT_ID: productId,
    REVISION_LEVEL: revisionLevel,
    CREATE_BY: currentUser?.name || "SYSTEM",
  };

  // Add optional fields
  const fields = [
    "NAME",
    "TYPE",
    "DRAWING_NO",
    "INSP_PLAN_EQUIP_ID",
    "ISSUE_DATE",
    "STANDARD_TYPE",
    "VARIABLE_STANDARD",
    "UNITS",
    "PAGE",
    "ZONE",
    "STATUS",
    "CATEGORY",
    "CLASS",
    "INSP_PLAN_EQP_TYPE",
    "INSP_PLN_SAMP_PLAN",
    "INSP_PLAN_AQL",
    "INSP_PLAN_LEVEL",
    "INSP_PLAN_DEV_ID",
    "INSP_PLAN_DEV_TYPE",
    "INSP_PLAN_CHT_TYPE",
    "INSP_PLAN_MEAS_BY",
    "INSP_PLAN_FREQ",
    "INSP_PLAN_CHART_BY",
    "SIGNIFICAT_DIGITS",
    "SAMP_PLAN_ID",
  ];

  for (const field of fields) {
    const el = document.getElementById(field);
    if (el) {
      const value = el.value.trim();
      data[field] =
        field === "UNITS" && value ? value.toUpperCase() : value || null;
    }
  }

  // Handle numeric fields
  const numFields = ["NOMINAL", "LOWER", "UPPER", "INSP_PLN_SAMP_SIZE"];
  for (const field of numFields) {
    const el = document.getElementById(field);
    if (el) {
      const value = el.value.trim();
      data[field] = value ? parseFloat(value) : null;
    }
  }

  try {
    const response = await fetch(CHAR_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });

    const result = await response.json();

    if (response.status === 202 && result.requiresConfirmation) {
      const proceed = confirm(`${result.warning}\n\nProceed anyway?`);
      if (!proceed) return;

      data.confirmWarning = true;
      const retryResponse = await fetch(CHAR_API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      if (!retryResponse.ok) {
        const error = await retryResponse.json();
        showErrorBox(error.error || "Failed to save");
        return;
      }

      closeCharModal();
      await loadCharacteristics();
      return;
    } else if (!response.ok) {
      const error = await response.json();
      showErrorBox(error.error || "Failed to save");
      return;
    }

    closeCharModal();
    await loadCharacteristics();
  } catch (error) {
    showErrorBox(`Error: ${error.message}`);
  }
}

/**
 * Escape HTML special characters
 */
function escapeHtml(text) {
  if (!text) return "";
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

/**
 * Show error in modal
 */
function showErrorBox(msg) {
  const errorBox = document.getElementById("errorBox");
  errorBox.textContent = msg;
  errorBox.classList.add("show");
}

/**
 * Show error in edit product modal
 */
function showEditError(msg) {
  const editErrorBox = document.getElementById("editErrorBox");
  editErrorBox.textContent = msg;
  editErrorBox.classList.add("show");
}

/**
 * Show error in edit characteristic modal
 */
function showEditCharError(msg) {
  const editCharErrorBox = document.getElementById("editCharErrorBox");
  editCharErrorBox.textContent = msg;
  editCharErrorBox.classList.add("show");
}

/**
 * Show error message
 */
function showError(msg) {
  console.error(msg);
  document.getElementById("mainContent").innerHTML = `
    <div class="content">
      <div class="details-section" style="color: #721c24; background: #f8d7da; border: 1px solid #f5c6cb;">
        ${escapeHtml(msg)}
      </div>
    </div>
  `;
}
