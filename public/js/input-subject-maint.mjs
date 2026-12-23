import { getApiUrl, loadHeaderFooter } from "./utils.mjs";

loadHeaderFooter();

const apiUrl = await getApiUrl();
const url = `${apiUrl}/input-subject`;

let isEditMode = false;
let originalSubject = null;
let allSubjects = [];

function showError(message) {
  const errorDiv = document.getElementById("errorMessage");
  errorDiv.textContent = message;
  errorDiv.classList.add("show");
  document.getElementById("successMessage").classList.remove("show");
}

function hideMessages() {
  document.getElementById("errorMessage").classList.remove("show");
  document.getElementById("successMessage").classList.remove("show");
}

window.openModal = function () {
  isEditMode = false;
  originalSubject = null;
  document.getElementById("inputSubjectForm").reset();
  hideMessages();
  document.getElementById("formTitle").textContent = "Add New Input Subject";
  document.getElementById("subject").disabled = false;
  document.getElementById("deleteButton").style.display = "none";
  document.getElementById("saveButton").textContent = "Save";
  document.getElementById("backdrop").classList.add("open");
  document.getElementById("modal").classList.add("open");
  document.getElementById("subject").focus();
};

window.closeModal = function () {
  document.getElementById("backdrop").classList.remove("open");
  document.getElementById("modal").classList.remove("open");
  document.getElementById("inputSubjectForm").reset();
  hideMessages();
  isEditMode = false;
  originalSubject = null;
};

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

async function loadAllSubjects() {
  const container = document.getElementById("tableContainer");

  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error("Failed to load input subjects");
    }
    allSubjects = await response.json();
    renderTable();
  } catch (error) {
    console.error("Error loading input subjects:", error);
    container.innerHTML =
      '<div class="empty-message">Failed to load input subjects.</div>';
  }
}

function renderTable() {
  const container = document.getElementById("tableContainer");

  if (allSubjects.length === 0) {
    container.innerHTML =
      '<div class="empty-message">No input subjects found. Create one to get started.</div>';
    return;
  }

  container.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Input Subject</th>
          <th>Description</th>
          <th style="width: 120px">Actions</th>
        </tr>
      </thead>
      <tbody>
        ${allSubjects
          .map(
            (subject) => `
          <tr>
            <td>${escapeHtml(subject.SUBJECT)}</td>
            <td>${escapeHtml(subject.DESCRIPTION || "")}</td>
            <td>
              <div class="table-actions">
                <button class="btn-sm btn-sm-edit" data-subject="${escapeHtml(subject.SUBJECT)}">Edit</button>
                <button class="btn-sm btn-sm-delete" data-subject="${escapeHtml(subject.SUBJECT)}">Delete</button>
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
      openEditModal(button.dataset.subject);
    });
  });

  container.querySelectorAll(".btn-sm-delete").forEach((button) => {
    button.addEventListener("click", () => {
      deleteSubjectHandler(button.dataset.subject);
    });
  });
}

window.openEditModal = async function (subject) {
  try {
    const response = await fetch(`${url}/${encodeURIComponent(subject)}`);
    if (!response.ok) {
      throw new Error("Input subject not found");
    }

    const data = await response.json();
    isEditMode = true;
    originalSubject = data.SUBJECT;

    document.getElementById("inputSubjectForm").reset();
    hideMessages();
    document.getElementById("formTitle").textContent =
      `Edit Input Subject: ${data.SUBJECT}`;
    document.getElementById("subject").value = data.SUBJECT;
    document.getElementById("description").value = data.DESCRIPTION || "";
    document.getElementById("subject").disabled = true;
    document.getElementById("deleteButton").style.display = "inline-block";
    document.getElementById("saveButton").textContent = "Update";
    document.getElementById("backdrop").classList.add("open");
    document.getElementById("modal").classList.add("open");
    document.getElementById("description").focus();
  } catch (error) {
    console.error("Error loading input subject:", error);
    alert("Failed to load input subject");
  }
};

async function saveInputSubject() {
  const subject = document.getElementById("subject").value.trim().toUpperCase();
  const description = document.getElementById("description").value.trim();
  const wasEditMode = isEditMode;

  if (!subject) {
    showError("Input Subject is required");
    return;
  }

  if (subject.length > 16) {
    showError("Input Subject cannot exceed 16 characters");
    return;
  }

  try {
    const response = await fetch(
      isEditMode ? `${url}/${encodeURIComponent(originalSubject)}` : url,
      {
        method: isEditMode ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, description }),
      },
    );

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "Failed to save");
    }

    closeModal();
    await loadAllSubjects();
    alert(
      wasEditMode
        ? "Input Subject updated successfully"
        : "Input Subject created successfully",
    );
  } catch (error) {
    console.error("Error saving input subject:", error);
    showError(error.message);
  }
}

window.deleteSubjectHandler = async function (subject) {
  if (!confirm(`Are you sure you want to delete Input Subject "${subject}"?`)) {
    return;
  }

  try {
    const response = await fetch(`${url}/${encodeURIComponent(subject)}`, {
      method: "DELETE",
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "Failed to delete");
    }

    if (isEditMode) {
      closeModal();
    }
    await loadAllSubjects();
    alert("Input Subject deleted successfully");
  } catch (error) {
    console.error("Error deleting input subject:", error);
    if (isEditMode) {
      showError(error.message);
    } else {
      alert(error.message);
    }
  }
};

window.deleteInputSubject = async function () {
  if (!isEditMode || !originalSubject) {
    showError("No Input Subject selected for deletion");
    return;
  }

  await deleteSubjectHandler(originalSubject);
};

function initializePage() {
  document.getElementById("btnAdd").addEventListener("click", openModal);
  document.getElementById("inputSubjectForm").addEventListener("submit", (e) => {
    e.preventDefault();
    saveInputSubject();
  });
  document
    .getElementById("deleteButton")
    .addEventListener("click", deleteInputSubject);
  document.getElementById("subject").addEventListener("input", (e) => {
    if (!e.target.disabled) {
      e.target.value = e.target.value.toUpperCase();
    }
  });

  loadAllSubjects();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializePage);
} else {
  initializePage();
}
