import {
  loadHeaderFooter,
  getSessionUser,
  getApiUrl,
  getConfig,
} from "./utils.mjs";
import { calculateDaysOverdue, getRowColor } from "./escalation-utils.mjs";
import users from "./users.mjs";

// Initialize header/footer
loadHeaderFooter();

// Configuration - will be set in DOM Loaded
let url = "";
let apiUrl = "";
let sortOrder = "asc";
let user; // Will be set in initialization
let userEmail; // Will be set in initialization
let config; // Will be set in initialization

document.addEventListener("DOMContentLoaded", async function () {
  apiUrl = await getApiUrl();
  url = `${apiUrl}/input`;
  user = await getSessionUser();
  userEmail = users[user];
  config = await getConfig();
  setupEventListeners();
  setupMRFlagVisibility();
  await loadInputTypeOptions();
  await loadInputSubjectOptions();
  await loadPeopleOptions();
  await loadProjectOptions();
  await loadInputData();
});

// Check if current user is authorized to set Management Review flag
function isUserAuthorizedForMR() {
  // Check if user is TKENT or authorized quality manager
  // Currently checking for TKENT; expand when role-based access is available
  return user === "TKENT";
}

// Setup visibility of MR flag based on user authorization
function setupMRFlagVisibility() {
  const mrFlagContainer = document.getElementById("mrFlagContainer");
  if (mrFlagContainer && isUserAuthorizedForMR()) {
    mrFlagContainer.style.display = ""; // Show for authorized users
  }
}

function setupEventListeners() {
  // Add Input button
  const addInputBtn = document.getElementById("addInputBtn");
  if (addInputBtn) {
    addInputBtn.addEventListener("click", openAddInputDialog);
  }

  // Close button for add input dialog
  const closeAddBtn = document.getElementById("closeAddInputBtn");
  if (closeAddBtn) {
    closeAddBtn.addEventListener("click", () => {
      document.getElementById("addInputDialog").close();
    });
  }

  // Save input form
  const saveInputBtn = document.getElementById("saveInputBtn");
  if (saveInputBtn) {
    saveInputBtn.addEventListener("click", saveInput);
  }

  // Close dialog on outside click for add input dialog
  const addInputDialog = document.getElementById("addInputDialog");
  if (addInputDialog) {
    addInputDialog.addEventListener("click", (e) => {
      if (e.target === addInputDialog) {
        addInputDialog.close();
      }
    });
  }

  // Show closed records toggle
  const showClosedToggle = document.getElementById("showClosedToggle");
  if (showClosedToggle) {
    showClosedToggle.addEventListener("change", () => {
      loadInputData();
    });
  }

  // Subject filter functionality
  const subjectFilter = document.querySelector("#subjectFilter input");
  if (subjectFilter) {
    subjectFilter.addEventListener("keyup", function (event) {
      const filter = event.target.value.toLowerCase();
      const rows = document.querySelectorAll("tbody tr");

      rows.forEach((row) => {
        const subjectCell = row.querySelector("td:nth-child(3)"); // Assuming SUBJECT is the third column
        if (subjectCell) {
          const subjectText = subjectCell.textContent.toLowerCase();
          if (subjectText.includes(filter)) {
            row.style.display = "";
          } else {
            row.style.display = "none";
          }
        }
      });
    });
  }

  // Subject field change listener to toggle Part No requirement
  const subjectField = document.getElementById("SUBJECT");
  if (subjectField) {
    subjectField.addEventListener("change", () => {
      const partNoField = document.getElementById("USER_DEFINED_2");
      if (partNoField) {
        if (subjectField.value.toUpperCase() === "PCPS") {
          partNoField.setAttribute("required", "required");
          const label = partNoField
            .closest(".form-group")
            ?.querySelector("label");
          if (label && !label.classList.contains("required")) {
            label.classList.add("required");
          }
        } else {
          partNoField.removeAttribute("required");
          const label = partNoField
            .closest(".form-group")
            ?.querySelector("label");
          if (label) {
            label.classList.remove("required");
          }
        }
      }
    });
  }
}

async function loadInputSubjectOptions() {
  try {
    const subjectSelect = document.getElementById("SUBJECT");
    if (!subjectSelect) return;

    const response = await fetch(`${apiUrl}/input-subject`);
    if (!response.ok) {
      throw new Error(`Failed to load input subjects (${response.status})`);
    }

    const subjects = await response.json();
    const placeholderOption = subjectSelect.querySelector('option[value=""]');
    subjectSelect.innerHTML = "";

    if (placeholderOption) {
      subjectSelect.appendChild(placeholderOption);
    } else {
      const defaultOption = document.createElement("option");
      defaultOption.value = "";
      defaultOption.textContent = "-- Select Subject --";
      subjectSelect.appendChild(defaultOption);
    }

    subjects.forEach((subject) => {
      const option = document.createElement("option");
      option.value = subject.SUBJECT;
      option.textContent = `${subject.SUBJECT}${
        subject.DESCRIPTION ? " - " + subject.DESCRIPTION : ""
      }`;
      subjectSelect.appendChild(option);
    });
  } catch (error) {
    console.error("Error loading input subjects:", error);
  }
}

// Load INPUT_TYPE options from API
async function loadInputTypeOptions() {
  try {
    const inputTypeSelect = document.getElementById("INPUT_TYPE");
    if (!inputTypeSelect) return;

    const response = await fetch(`${apiUrl}/inputtype`);
    if (!response.ok) {
      console.error("Failed to load input types");
      return;
    }

    const inputTypes = await response.json();

    // Keep the first placeholder option
    const placeholderOption = inputTypeSelect.querySelector('option[value=""]');
    inputTypeSelect.innerHTML = "";

    if (placeholderOption) {
      inputTypeSelect.appendChild(placeholderOption);
    } else {
      const defaultOption = document.createElement("option");
      defaultOption.value = "";
      defaultOption.textContent = "-- Select Input Type --";
      inputTypeSelect.appendChild(defaultOption);
    }

    // Add all input type options
    inputTypes.forEach((type) => {
      const option = document.createElement("option");
      option.value = type.INPUT_TYPE;
      option.textContent = `${type.INPUT_TYPE}${
        type.DESCRIPTION ? " - " + type.DESCRIPTION : ""
      }`;
      inputTypeSelect.appendChild(option);
    });
  } catch (error) {
    console.error("Error loading input types:", error);
  }
}

async function loadPeopleOptions() {
  try {
    const assigneeSelect = document.getElementById("ASSIGNED_TO");
    if (!assigneeSelect) return;

    const response = await fetch(`${apiUrl}/person-jobs/people/active`);
    if (!response.ok) {
      console.error("Failed to load people for assignee select");
      return;
    }

    const people = await response.json();
    const placeholderOption = assigneeSelect.querySelector('option[value=""]');
    assigneeSelect.innerHTML = "";

    if (placeholderOption) {
      assigneeSelect.appendChild(placeholderOption);
    } else {
      const defaultOption = document.createElement("option");
      defaultOption.value = "";
      defaultOption.textContent = "-- Select Assignee --";
      assigneeSelect.appendChild(defaultOption);
    }

    people.forEach((person) => {
      const option = document.createElement("option");
      option.value = person.PEOPLE_ID;

      const fullName = [person.FIRST_NAME, person.LAST_NAME]
        .filter(Boolean)
        .join(" ")
        .trim();
      option.textContent = fullName
        ? `${person.PEOPLE_ID} - ${fullName}`
        : person.PEOPLE_ID;

      if (person.PEOPLE_ID === user) {
        option.selected = true;
      }

      assigneeSelect.appendChild(option);
    });

    if (user && assigneeSelect.querySelector(`option[value="${user}"]`)) {
      assigneeSelect.value = user;
    }
  } catch (error) {
    console.error("Error loading people for assignee select:", error);
  }
}

async function loadProjectOptions() {
  try {
    const projectSelect = document.getElementById("PROJECT_ID");
    if (!projectSelect) return;

    const response = await fetch(`${apiUrl}/project`);
    if (!response.ok) {
      console.error("Failed to load projects for project select");
      return;
    }

    const projects = await response.json();
    const placeholderOption = projectSelect.querySelector('option[value=""]');
    projectSelect.innerHTML = "";

    if (placeholderOption) {
      projectSelect.appendChild(placeholderOption);
    } else {
      const defaultOption = document.createElement("option");
      defaultOption.value = "";
      defaultOption.textContent = "-- Select Project --";
      projectSelect.appendChild(defaultOption);
    }

    projects.forEach((project) => {
      const option = document.createElement("option");
      option.value = project.PROJECT_ID;

      const projectName = project.NAME ? ` - ${project.NAME}` : "";
      const closedTag = project.CLOSED === "Y" ? " (Closed)" : "";
      option.textContent = `${project.PROJECT_ID}${projectName}${closedTag}`;

      projectSelect.appendChild(option);
    });
  } catch (error) {
    console.error("Error loading projects for project select:", error);
  }
}

async function openAddInputDialog() {
  const dialog = document.getElementById("addInputDialog");
  if (dialog) {
    // Reset form and set default values
    const form = document.getElementById("addInputForm");
    form.reset();

    // Set today's date as default for INPUT_DATE
    const today = new Date();
    document.getElementById("INPUT_DATE").value = today
      .toISOString()
      .slice(0, 10);

    // Set due date to 14 days from now
    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + 14);
    document.getElementById("DUE_DATE").value = dueDate
      .toISOString()
      .slice(0, 10);

    // Set requestor to current user
    document.getElementById("PEOPLE_ID").value = user || "";

    // Default assignee to current user when available
    const assigneeSelect = document.getElementById("ASSIGNED_TO");
    if (assigneeSelect) {
      assigneeSelect.value = user || "";
    }

    // Reset MR flag checkbox
    const mrCheckbox = document.getElementById("USER_DEFINED_1");
    if (mrCheckbox) {
      mrCheckbox.checked = false;
    }

    dialog.showModal();
  }
}

async function saveInput(event) {
  event.preventDefault();
  const form = document.getElementById("addInputForm");
  const formData = new FormData(form);

  try {
    // Get next ID from server
    const nextIdResponse = await fetch(`${url}/nextId`);
    const nextId = await nextIdResponse.json();

    // Prepare current timestamp
    const myRequestDate = new Date().toISOString().slice(0, 10);

    // Build data object
    const dataJson = {
      INPUT_ID: nextId,
      CREATE_DATE: myRequestDate,
      CREATE_BY: user || "TKENT",
      CLOSED: "N",
    };

    // Add form data with proper case handling
    for (let field of formData.keys()) {
      const value = formData.get(field);

      switch (field) {
        case "PEOPLE_ID":
        case "ASSIGNED_TO":
        case "SUBJECT":
        case "PROJECT_ID":
          dataJson[field] = value ? value.toUpperCase() : value;
          break;
        case "USER_DEFINED_2":
          // Keep USER_DEFINED_2 (Part No) as-is without forcing uppercase
          dataJson[field] = value;
          break;
        default:
          if (field.endsWith("_DATE")) {
            dataJson[field] = value ? value.slice(0, 10) : value;
          } else {
            dataJson[field] = value;
          }
      }
    }

    // Explicitly handle MR checkbox (checked property, not FormData value)
    const mrCheckbox = document.getElementById("USER_DEFINED_1");
    dataJson["USER_DEFINED_1"] = mrCheckbox && mrCheckbox.checked ? "MR" : "";

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(dataJson),
    });

    if (response.ok) {
      // Send email notification only if INPUT_DATE is today or earlier
      const inputDate = new Date(dataJson.INPUT_DATE);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      inputDate.setHours(0, 0, 0, 0);

      if (inputDate <= today) {
        setTimeout(async () => {
          await sendEmailNotification(dataJson, nextId, myRequestDate);
        }, 100);
      }

      document.getElementById("addInputDialog").close();
      await loadInputData(); // Reload the data
    } else {
      const errorText = await response.text();
      alert(`Failed to save input: ${errorText}`);
    }
  } catch (error) {
    console.error("Error saving input:", error);
    alert("Failed to save input. Please try again.");
  }
}

async function sendEmailNotification(dataJson, nextId, myRequestDate) {
  try {
    // Try to send email
    let toEmail = users[dataJson.ASSIGNED_TO];
    if (toEmail === undefined) {
      toEmail = users["DEFAULT"];
    }

    const emailData = {
      INPUT_ID: nextId,
      CREATE_DATE: myRequestDate,
      CREATE_BY: user,
      SUBJECT: dataJson.SUBJECT.toUpperCase(),
      PEOPLE_ID: dataJson.PEOPLE_ID,
      ASSIGNED_TO_EMAIL: toEmail,
      INPUT_TEXT: dataJson.INPUT_TEXT,
      DUE_DATE: dataJson.DUE_DATE,
      ASSIGNED_TO: dataJson.ASSIGNED_TO,
    };

    await fetch(url + "/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(emailData),
    }).then(async (response) => {
      if (response.ok) {
        const notifyResponse = await fetch(url + "/inputs_notify", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ACTION: "I",
            INPUT_ID: dataJson.INPUT_ID,
            NOTIFY_DATE: myRequestDate,
            ASSIGNED_TO: dataJson.ASSIGNED_TO,
          }),
        });

        if (!notifyResponse.ok) {
          const errorText = await notifyResponse.text();
          console.error(
            `inputs_notify failed for INPUT_ID ${dataJson.INPUT_ID}:`,
            errorText,
          );
        } else {
          console.log(
            `inputs_notify recorded for INPUT_ID ${dataJson.INPUT_ID}`,
          );
        }

        return response.text();
      }
      throw new Error("Failed to send email");
    });
  } catch (error) {
    console.error("Email notification failed:", error);
    // Don't show user error for email failures
  }
}

async function loadInputData() {
  try {
    const showClosedToggle = document.getElementById("showClosedToggle");
    const includeClosed = showClosedToggle ? showClosedToggle.checked : false;

    // Choose endpoint based on toggle state
    const endpoint = includeClosed ? `${url}/closed` : url;

    const response = await fetch(endpoint);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    displayInputTable(data, includeClosed);
  } catch (error) {
    console.error("Error loading input data:", error);
    document.getElementById("inputTableContainer").innerHTML =
      '<p class="error">Failed to load input data. Please refresh the page.</p>';
  }
}

function displayInputTable(data, includeClosed = false) {
  const container = document.getElementById("inputTableContainer");
  if (!container) return;

  if (!data || data.length === 0) {
    const message = includeClosed
      ? "No input records found."
      : "No open input records found.";
    container.innerHTML = `<p>${message}</p>`;
    return;
  }

  // Clear container
  container.innerHTML = "";

  // Create scrollable table container
  const tableContainer = document.createElement("div");
  tableContainer.className = "table-container scrollable-table";

  const table = document.createElement("table");
  table.className = "data-table";

  // Create header
  const thead = document.createElement("thead");
  const headerRow = document.createElement("tr");

  // Define preferred column order for inputs
  const preferredOrder = [
    "INPUT_ID",
    "INPUT_DATE",
    "SUBJECT",
    "ASSIGNED_TO",
    "PROJECT_ID",
    "INPUT_TEXT",
    "DUE_DATE",
    "CLOSED",
    "CLOSED_DATE",
  ];

  // Get all available fields, prioritizing preferred order
  const availableFields = Object.keys(data[0]);
  const orderedFields = [];

  // First add fields in preferred order if they exist
  preferredOrder.forEach((field) => {
    if (availableFields.includes(field)) {
      orderedFields.push(field);
    }
  });

  // Then add any remaining fields
  availableFields.forEach((field) => {
    if (!orderedFields.includes(field)) {
      orderedFields.push(field);
    }
  });

  orderedFields.forEach((field, index) => {
    const th = document.createElement("th");

    // Use shortened header names for certain columns
    const headerMap = {
      SUBJECT: "SUBJ",
      ASSIGNED_TO: "ASGN",
      CLOSED: "CLSD",
      CLOSED_DATE: "CLSD_DT",
    };

    th.textContent = headerMap[field] || formatFieldName(field);
    th.style.cursor = "pointer";
    th.addEventListener("click", () => sortTable(index));
    headerRow.appendChild(th);
  });

  thead.appendChild(headerRow);
  table.appendChild(thead);

  // Create body
  const tbody = document.createElement("tbody");
  tbody.id = "inputTableBody";

  data.forEach((item) => {
    const row = document.createElement("tr");

    // Apply escalation color (replaces old logic)
    const daysOverdue = calculateDaysOverdue(item.DUE_DATE);
    getRowColor(item, "INPUT", daysOverdue).then((color) => {
      if (color) {
        row.style.backgroundColor = color;
      }
    });

    orderedFields.forEach((key) => {
      const td = document.createElement("td");
      let cellContent = "";

      if (item[key] !== null && item[key] !== undefined) {
        if (key.endsWith("DATE") && key.length > 4) {
          cellContent = item[key].slice(0, 10);
        } else if (key === "INPUT_ID") {
          cellContent = `<a href="input.html?id=${item[key]}">${item[key]}</a>`;
        } else if (key === "CLOSED") {
          cellContent = item[key] === "Y" ? "Yes" : "No";
        } else {
          cellContent = item[key] || "";
        }
      } else {
        cellContent = "";
      }

      td.innerHTML = cellContent;
      row.appendChild(td);
    });

    tbody.appendChild(row);
  });

  table.appendChild(tbody);
  tableContainer.appendChild(table);
  container.appendChild(tableContainer);
}

function formatFieldName(fieldName) {
  return fieldName.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
}

function sortTable(columnIndex) {
  const tbody = document.getElementById("inputTableBody");
  if (!tbody) return;

  const rows = Array.from(tbody.querySelectorAll("tr"));
  const headerCells = document.querySelectorAll("thead th");

  // Toggle sort order
  sortOrder = sortOrder === "asc" ? "desc" : "asc";

  rows.sort((a, b) => {
    const aVal = a.cells[columnIndex].textContent.trim();
    const bVal = b.cells[columnIndex].textContent.trim();

    // Handle date columns
    if (aVal.match(/^\d{4}-\d{2}-\d{2}/) && bVal.match(/^\d{4}-\d{2}-\d{2}/)) {
      const aDate = new Date(aVal) || new Date(0);
      const bDate = new Date(bVal) || new Date(0);
      return sortOrder === "asc" ? aDate - bDate : bDate - aDate;
    }

    // Handle numeric columns (INPUT_ID)
    if (!isNaN(parseFloat(aVal)) && !isNaN(parseFloat(bVal))) {
      const aNum = parseFloat(aVal) || 0;
      const bNum = parseFloat(bVal) || 0;
      return sortOrder === "asc" ? aNum - bNum : bNum - aNum;
    }

    // Handle text columns
    return sortOrder === "asc"
      ? aVal.localeCompare(bVal)
      : bVal.localeCompare(aVal);
  });

  // Clear tbody and append sorted rows
  tbody.innerHTML = "";
  rows.forEach((row) => tbody.appendChild(row));

  // Update sort indicators
  updateSortIndicators(headerCells, columnIndex);
}

function updateSortIndicators(headerCells, activeColumnIndex) {
  headerCells.forEach((th, index) => {
    // Remove existing sort indicators
    th.textContent = th.textContent.replace(/ [↑↓]$/, "");

    // Add indicator to active column
    if (index === activeColumnIndex) {
      const indicator = sortOrder === "asc" ? " ↑" : " ↓";
      th.textContent += indicator;
    }
  });
}
