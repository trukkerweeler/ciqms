import { getApiUrl, loadHeaderFooter } from "./utils.mjs";

loadHeaderFooter();

const apiUrl = await getApiUrl();
const url = `${apiUrl}/sampling-plan`;
const flagFields = [
  "MOVE_MODE_AUTO",
  "AQL_OVERRIDE_C0",
  "PASS_NUM_LOTS_ON",
  "PASS_NUM_PRODS_ON",
  "PASS_NUM_DAYS_ON",
  "FAIL_NUM_LOTS_ON",
  "FAIL_NUM_PRODS_ON",
  "FAIL_NUM_DAYS_ON",
  "TIME_PERIOD_ON",
];
const editableFields = [
  "NAME",
  "SAMP_PLAN_TYPE",
  "AQL",
  "AQL_TYPE",
  "AQL_LEVEL",
  "PASS_TO_SAMP_PLAN",
  "FAIL_TO_SAMP_PLAN",
  "REQ_PASS_NUM_LOTS",
  "REQ_PASS_NUM_PRODS",
  "REQ_PASS_NUM_DAYS",
  "ALW_FAIL_NUM_LOTS",
  "ALW_FAIL_NUM_PRODS",
  "ALW_FAIL_NUM_DAYS",
  "TIME_PERIOD_DAYS",
  "NUM_LOTS_TO_CHECK",
  "NUM_LOTS_TO_SKIP",
  "NUM_PRODS_TO_CHECK",
  "NUM_PRODS_TO_SKIP",
  "USER_DEFINED_1",
  "USER_DEFINED_2",
  "USER_DEFINED_3",
  "REFERENCE_1",
  "REFERENCE_2",
  "REFERENCE_3",
  "NUM_REFERENCE_1",
  "NUM_REFERENCE_2",
  "NUM_REFERENCE_3",
  "ENTITY_ID",
  ...flagFields,
];

let editingId = null;
let editingLotId = null;
let plans = [];
let lotBrackets = [];

function byId(id) {
  return document.getElementById(id);
}

function showMessage(type, message) {
  const errorMessage = byId("errorMessage");
  const successMessage = byId("successMessage");
  errorMessage.classList.remove("show");
  successMessage.classList.remove("show");
  const target = type === "error" ? errorMessage : successMessage;
  target.textContent = message;
  target.classList.add("show");
  if (!byId("modal").classList.contains("open")) {
    window.alert(message);
  }
}

function hideMessages() {
  byId("errorMessage").classList.remove("show");
  byId("successMessage").classList.remove("show");
}

async function readError(response, fallback) {
  const data = await response.json().catch(() => null);
  return data?.error || fallback;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatDate(value) {
  return value ? new Date(value).toLocaleString() : "";
}

function renderTable() {
  const container = byId("tableContainer");
  if (plans.length === 0) {
    container.innerHTML =
      '<div class="empty-message">No sampling plans found. Create one to get started.</div>';
    return;
  }

  container.innerHTML = `
    <table class="sampling-table">
      <thead>
        <tr>
          <th>ID</th>
          <th>Name</th>
          <th>Type</th>
          <th>AQL</th>
          <th>Auto Move</th>
          <th>Pass To</th>
          <th>Fail To</th>
          <th>Modified</th>
          <th style="width: 120px">Actions</th>
        </tr>
      </thead>
      <tbody>
        ${plans
          .map(
            (plan) => `
          <tr>
            <td>${escapeHtml(plan.SAMP_PLAN_ID)}</td>
            <td>${escapeHtml(plan.NAME)}</td>
            <td>${escapeHtml(plan.SAMP_PLAN_TYPE)}</td>
            <td>${escapeHtml(plan.AQL)}</td>
            <td>${plan.MOVE_MODE_AUTO === "Y" ? "Yes" : "No"}</td>
            <td>${escapeHtml(plan.PASS_TO_SAMP_PLAN)}</td>
            <td>${escapeHtml(plan.FAIL_TO_SAMP_PLAN)}</td>
            <td>${escapeHtml(formatDate(plan.MODIFIED_DATE || plan.CREATE_DATE))}</td>
            <td>
              <div class="table-actions">
                <button class="btn-sm btn-sm-edit" data-id="${escapeHtml(plan.SAMP_PLAN_ID)}" type="button">Edit</button>
                <button class="btn-sm btn-sm-delete" data-id="${escapeHtml(plan.SAMP_PLAN_ID)}" type="button">Delete</button>
              </div>
            </td>
          </tr>`,
          )
          .join("")}
      </tbody>
    </table>`;

  container.querySelectorAll(".btn-sm-edit").forEach((button) => {
    button.addEventListener("click", () => openEditModal(button.dataset.id));
  });
  container.querySelectorAll(".btn-sm-delete").forEach((button) => {
    button.addEventListener("click", () => deletePlan(button.dataset.id));
  });
}

async function loadPlans() {
  try {
    const response = await fetch(url, { credentials: "include" });
    if (!response.ok) {
      throw new Error(await readError(response, "Failed to load sampling plans"));
    }
    plans = await response.json();
  } catch (error) {
    console.error("Error loading sampling plans:", error);
    plans = [];
    showMessage("error", error.message);
  }
  renderTable();
}

function openModal() {
  editingId = null;
  editingLotId = null;
  lotBrackets = [];
  byId("samplingPlanForm").reset();
  hideMessages();
  byId("formTitle").textContent = "Add Sampling Plan";
  byId("SAMP_PLAN_ID").disabled = false;
  byId("deleteButton").style.display = "none";
  byId("saveButton").textContent = "Save";
  resetLotBracketEditor();
  byId("lotBracketHelp").textContent =
    "Save the sampling plan before adding lot-size brackets.";
  byId("lotBracketEditor").classList.remove("open");
  renderLotBrackets();
  byId("backdrop").classList.add("open");
  byId("modal").classList.add("open");
  byId("SAMP_PLAN_ID").focus();
}

function closeModal() {
  byId("backdrop").classList.remove("open");
  byId("modal").classList.remove("open");
  byId("samplingPlanForm").reset();
  hideMessages();
  editingId = null;
  editingLotId = null;
  lotBrackets = [];
}

async function openEditModal(id) {
  try {
    const response = await fetch(`${url}/${encodeURIComponent(id)}`, {
      credentials: "include",
    });
    if (!response.ok) {
      throw new Error(await readError(response, "Sampling plan not found"));
    }
    const plan = await response.json();
    editingId = plan.SAMP_PLAN_ID;
    byId("samplingPlanForm").reset();
    hideMessages();
    byId("formTitle").textContent = `Edit Sampling Plan: ${plan.SAMP_PLAN_ID}`;
    byId("SAMP_PLAN_ID").value = plan.SAMP_PLAN_ID;
    byId("SAMP_PLAN_ID").disabled = true;
    editableFields.forEach((field) => {
      const control = byId(field);
      if (flagFields.includes(field)) {
        control.checked = plan[field] === "Y";
      } else {
        control.value = plan[field] ?? (control.type === "number" ? 0 : "");
      }
    });
    byId("deleteButton").style.display = "inline-block";
    byId("saveButton").textContent = "Update";
    byId("lotBracketHelp").textContent =
      "Ranges are inclusive and cannot overlap.";
    byId("lotBracketEditor").classList.add("open");
    resetLotBracketEditor();
    await loadLotBrackets(plan.SAMP_PLAN_ID);
    byId("backdrop").classList.add("open");
    byId("modal").classList.add("open");
  } catch (error) {
    console.error("Error loading sampling plan:", error);
    showMessage("error", error.message);
  }
}

async function savePlan() {
  const form = byId("samplingPlanForm");
  if (!form.reportValidity()) return;

  const payload = { SAMP_PLAN_ID: byId("SAMP_PLAN_ID").value.trim().toUpperCase() };
  editableFields.forEach((field) => {
    const control = byId(field);
    payload[field] = flagFields.includes(field)
      ? control.checked
        ? "Y"
        : "N"
      : control.value.trim();
  });

  const saveUrl = editingId
    ? `${url}/${encodeURIComponent(editingId)}`
    : url;
  const wasEditing = Boolean(editingId);
  try {
    const response = await fetch(saveUrl, {
      method: editingId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error(await readError(response, "Failed to save sampling plan"));
    }
    closeModal();
    showMessage(
      "success",
      wasEditing
        ? "Sampling plan updated successfully"
        : "Sampling plan created successfully",
    );
    await loadPlans();
  } catch (error) {
    console.error("Error saving sampling plan:", error);
    showMessage("error", error.message);
  }
}

async function deletePlan(id) {
  if (!window.confirm(`Are you sure you want to delete sampling plan "${id}"?`)) {
    return;
  }
  try {
    const response = await fetch(`${url}/${encodeURIComponent(id)}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (!response.ok) {
      throw new Error(
        await readError(response, "Failed to delete sampling plan"),
      );
    }
    closeModal();
    showMessage("success", "Sampling plan deleted successfully");
    await loadPlans();
  } catch (error) {
    console.error("Error deleting sampling plan:", error);
    showMessage("error", error.message);
  }
}

function resetLotBracketEditor() {
  editingLotId = null;
  byId("LOT_SIZE_FROM").value = "";
  byId("LOT_SIZE_TO").value = "";
  byId("BRACKET_SAMPLE_SIZE").value = "";
  byId("saveLotBracket").textContent = "Add Bracket";
  byId("cancelLotBracket").style.display = "none";
}

function renderLotBrackets() {
  const container = byId("lotBracketTable");
  if (lotBrackets.length === 0) {
    container.innerHTML =
      '<div class="empty-message">No lot-size brackets defined.</div>';
    return;
  }

  container.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Lot Size From</th>
          <th>Lot Size To</th>
          <th>Sample Size</th>
          <th style="width: 120px">Actions</th>
        </tr>
      </thead>
      <tbody>
        ${lotBrackets
          .map(
            (bracket) => `
              <tr>
                <td>${escapeHtml(bracket.LOT_SIZE_FROM)}</td>
                <td>${escapeHtml(bracket.LOT_SIZE_TO)}</td>
                <td>${escapeHtml(bracket.SAMPLE_SIZE)}</td>
                <td>
                  <div class="table-actions">
                    <button type="button" class="btn-sm btn-sm-edit lot-edit" data-id="${escapeHtml(bracket.SAMP_SZ_LOT_SYSID)}">Edit</button>
                    <button type="button" class="btn-sm btn-sm-delete lot-delete" data-id="${escapeHtml(bracket.SAMP_SZ_LOT_SYSID)}">Delete</button>
                  </div>
                </td>
              </tr>`,
          )
          .join("")}
      </tbody>
    </table>`;

  container.querySelectorAll(".lot-edit").forEach((button) => {
    button.addEventListener("click", () => {
      const bracket = lotBrackets.find(
        (item) => item.SAMP_SZ_LOT_SYSID === button.dataset.id,
      );
      if (!bracket) return;
      editingLotId = bracket.SAMP_SZ_LOT_SYSID;
      byId("LOT_SIZE_FROM").value = bracket.LOT_SIZE_FROM;
      byId("LOT_SIZE_TO").value = bracket.LOT_SIZE_TO;
      byId("BRACKET_SAMPLE_SIZE").value = bracket.SAMPLE_SIZE;
      byId("saveLotBracket").textContent = "Update Bracket";
      byId("cancelLotBracket").style.display = "inline-block";
      byId("LOT_SIZE_FROM").focus();
    });
  });
  container.querySelectorAll(".lot-delete").forEach((button) => {
    button.addEventListener("click", () => deleteLotBracket(button.dataset.id));
  });
}

async function loadLotBrackets(planId) {
  const response = await fetch(
    `${url}/${encodeURIComponent(planId)}/lots`,
    { credentials: "include" },
  );
  if (!response.ok) {
    throw new Error(
      await readError(response, "Failed to load lot-size brackets"),
    );
  }
  lotBrackets = await response.json();
  renderLotBrackets();
}

async function saveLotBracket() {
  if (!editingId) {
    showMessage("error", "Save the sampling plan before adding brackets.");
    return;
  }
  const payload = {
    LOT_SIZE_FROM: byId("LOT_SIZE_FROM").value,
    LOT_SIZE_TO: byId("LOT_SIZE_TO").value,
    SAMPLE_SIZE: byId("BRACKET_SAMPLE_SIZE").value,
  };
  if (
    payload.LOT_SIZE_FROM === "" ||
    payload.LOT_SIZE_TO === "" ||
    payload.SAMPLE_SIZE === ""
  ) {
    showMessage("error", "Enter the lot range and sample size.");
    return;
  }
  if (Number(payload.LOT_SIZE_FROM) > Number(payload.LOT_SIZE_TO)) {
    showMessage("error", "Lot Size From cannot exceed Lot Size To.");
    return;
  }

  const endpoint = editingLotId
    ? `${url}/${encodeURIComponent(editingId)}/lots/${encodeURIComponent(editingLotId)}`
    : `${url}/${encodeURIComponent(editingId)}/lots`;
  try {
    const response = await fetch(endpoint, {
      method: editingLotId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error(
        await readError(response, "Failed to save lot-size bracket"),
      );
    }
    resetLotBracketEditor();
    await loadLotBrackets(editingId);
    showMessage("success", "Lot-size bracket saved successfully");
  } catch (error) {
    console.error("Error saving lot-size bracket:", error);
    showMessage("error", error.message);
  }
}

async function deleteLotBracket(lotId) {
  if (!window.confirm("Delete this lot-size bracket?")) return;
  try {
    const response = await fetch(
      `${url}/${encodeURIComponent(editingId)}/lots/${encodeURIComponent(lotId)}`,
      { method: "DELETE", credentials: "include" },
    );
    if (!response.ok) {
      throw new Error(
        await readError(response, "Failed to delete lot-size bracket"),
      );
    }
    if (editingLotId === lotId) resetLotBracketEditor();
    await loadLotBrackets(editingId);
    showMessage("success", "Lot-size bracket deleted successfully");
  } catch (error) {
    console.error("Error deleting lot-size bracket:", error);
    showMessage("error", error.message);
  }
}

function initializePage() {
  byId("btnAdd").addEventListener("click", openModal);
  byId("backdrop").addEventListener("click", closeModal);
  byId("closeModal").addEventListener("click", closeModal);
  byId("cancelButton").addEventListener("click", closeModal);
  byId("deleteButton").addEventListener("click", () => {
    if (editingId) deletePlan(editingId);
  });
  byId("samplingPlanForm").addEventListener("submit", (event) => {
    event.preventDefault();
    savePlan();
  });
  byId("saveLotBracket").addEventListener("click", saveLotBracket);
  byId("cancelLotBracket").addEventListener("click", resetLotBracketEditor);
  byId("SAMP_PLAN_ID").addEventListener("input", (event) => {
    if (!event.target.disabled) {
      event.target.value = event.target.value.toUpperCase();
    }
  });
  loadPlans();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializePage);
} else {
  initializePage();
}
