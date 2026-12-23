import { getApiUrl, loadHeaderFooter } from "./utils.mjs";

loadHeaderFooter();

const apiUrl = await getApiUrl();
const url = `${apiUrl}/device-type`;

let isEditMode = false;
let originalDeviceType = null;
let allTypes = [];
let successToastTimer = null;

function showError(message) {
  const errorDiv = document.getElementById("errorMessage");
  errorDiv.textContent = message;
  errorDiv.classList.add("show");
  document.getElementById("successMessage").classList.remove("show");

  if (!document.getElementById("modal").classList.contains("open")) {
    window.alert(message);
  }
}

function showSuccess(message) {
  const toast = document.getElementById("successToast");
  toast.textContent = message;
  toast.classList.add("show");
  document.getElementById("successMessage").classList.remove("show");
  document.getElementById("errorMessage").classList.remove("show");

  if (successToastTimer) {
    clearTimeout(successToastTimer);
  }
  successToastTimer = setTimeout(() => {
    toast.classList.remove("show");
    successToastTimer = null;
  }, 2000);
}

function hideMessages() {
  document.getElementById("errorMessage").classList.remove("show");
  document.getElementById("successMessage").classList.remove("show");
}

function openModal() {
  isEditMode = false;
  originalDeviceType = null;
  document.getElementById("deviceTypeForm").reset();
  hideMessages();
  document.getElementById("formTitle").textContent = "Add New Device Type";
  document.getElementById("device_type").disabled = false;
  document.getElementById("deleteButton").style.display = "none";
  document.getElementById("saveButton").textContent = "Save";
  document.getElementById("backdrop").classList.add("open");
  document.getElementById("modal").classList.add("open");
}

function closeModal() {
  document.getElementById("backdrop").classList.remove("open");
  document.getElementById("modal").classList.remove("open");
  document.getElementById("deviceTypeForm").reset();
  hideMessages();
  isEditMode = false;
  originalDeviceType = null;
}

async function readError(response, fallback) {
  const error = await response.json().catch(() => null);
  return error?.error || fallback;
}

async function loadAllTypes() {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(await readError(response, "Failed to load device types"));
    }
    allTypes = await response.json();
  } catch (error) {
    console.error("Error loading device types:", error);
    allTypes = [];
    showError(error.message);
  }

  renderTable();
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function renderTable() {
  const container = document.getElementById("tableContainer");

  if (allTypes.length === 0) {
    container.innerHTML =
      '<div class="empty-message">No device types found. Create one to get started.</div>';
    return;
  }

  container.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Device Type</th>
          <th>Description</th>
          <th style="width: 120px">Actions</th>
        </tr>
      </thead>
      <tbody>
        ${allTypes
          .map(
            (type) => `
          <tr>
            <td>${escapeHtml(type.DEVICE_TYPE)}</td>
            <td>${escapeHtml(type.DESCRIPTION || "")}</td>
            <td>
              <div class="table-actions">
                <button class="btn-sm btn-sm-edit" data-type="${escapeHtml(type.DEVICE_TYPE)}">Edit</button>
                <button class="btn-sm btn-sm-delete" data-type="${escapeHtml(type.DEVICE_TYPE)}">Delete</button>
              </div>
            </td>
          </tr>
        `,
          )
          .join("")}
      </tbody>
    </table>
  `;

  container.querySelectorAll(".btn-sm-edit").forEach((button) => {
    button.addEventListener("click", () => {
      openEditModal(button.dataset.type);
    });
  });

  container.querySelectorAll(".btn-sm-delete").forEach((button) => {
    button.addEventListener("click", () => {
      deleteType(button.dataset.type);
    });
  });
}

async function openEditModal(deviceType) {
  try {
    const response = await fetch(`${url}/${encodeURIComponent(deviceType)}`);
    if (!response.ok) {
      throw new Error(await readError(response, "Device type not found"));
    }

    const data = await response.json();
    isEditMode = true;
    originalDeviceType = data.DEVICE_TYPE;

    document.getElementById("deviceTypeForm").reset();
    hideMessages();
    document.getElementById("formTitle").textContent =
      `Edit Device Type: ${data.DEVICE_TYPE}`;
    document.getElementById("device_type").value = data.DEVICE_TYPE;
    document.getElementById("device_type").disabled = true;
    document.getElementById("description").value = data.DESCRIPTION || "";
    document.getElementById("deleteButton").style.display = "inline-block";
    document.getElementById("saveButton").textContent = "Update";
    document.getElementById("backdrop").classList.add("open");
    document.getElementById("modal").classList.add("open");
  } catch (error) {
    console.error("Error loading device type:", error);
    showError(error.message);
  }
}

async function saveDeviceType() {
  const deviceType = document
    .getElementById("device_type")
    .value.trim()
    .toUpperCase();
  const description = document.getElementById("description").value.trim();

  if (!deviceType) {
    showError("Device type is required");
    return;
  }

  const method = isEditMode ? "PUT" : "POST";
  const saveUrl = isEditMode
    ? `${url}/${encodeURIComponent(originalDeviceType)}`
    : url;
  const successMessage = isEditMode
    ? "Device type updated successfully"
    : "Device type created successfully";

  try {
    const response = await fetch(saveUrl, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        device_type: deviceType,
        description,
      }),
    });

    if (!response.ok) {
      throw new Error(await readError(response, "Failed to save device type"));
    }

    closeModal();
    showSuccess(successMessage);
    await loadAllTypes();
  } catch (error) {
    console.error("Error saving device type:", error);
    showError(error.message);
  }
}

async function deleteType(deviceType) {
  if (
    !window.confirm(
      `Are you sure you want to delete Device Type "${deviceType}"?`,
    )
  ) {
    return;
  }

  try {
    const response = await fetch(`${url}/${encodeURIComponent(deviceType)}`, {
      method: "DELETE",
    });

    if (!response.ok) {
      throw new Error(
        await readError(response, "Failed to delete device type"),
      );
    }

    closeModal();
    showSuccess("Device type deleted successfully");
    await loadAllTypes();
  } catch (error) {
    console.error("Error deleting device type:", error);
    showError(error.message);
  }
}

function initializePage() {
  document.getElementById("btnAdd").addEventListener("click", openModal);
  document.getElementById("backdrop").addEventListener("click", closeModal);
  document.getElementById("closeModal").addEventListener("click", closeModal);
  document.getElementById("cancelButton").addEventListener("click", closeModal);
  document.getElementById("deleteButton").addEventListener("click", () => {
    if (originalDeviceType) {
      deleteType(originalDeviceType);
    }
  });
  document.getElementById("deviceTypeForm").addEventListener("submit", (e) => {
    e.preventDefault();
    saveDeviceType();
  });
  document.getElementById("device_type").addEventListener("input", (e) => {
    if (!e.target.disabled) {
      e.target.value = e.target.value.toUpperCase();
    }
  });

  loadAllTypes();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializePage);
} else {
  initializePage();
}
