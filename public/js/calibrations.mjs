import { loadHeaderFooter, getApiUrl, getSessionUser } from "./utils.mjs";

loadHeaderFooter();

let calibrationUrl = "";
let idsUrl = "";
let deviceUrl = "";
let suppliersUrl = "";

async function loadActivePeopleOptions() {
  const employeeSelect = document.getElementById("employee-id");
  if (!employeeSelect) return;

  try {
    const response = await fetch(`${apiUrl}/person-jobs/people/active`);
    if (!response.ok) {
      throw new Error(`Failed to load active people: ${response.status}`);
    }

    const people = await response.json();
    const placeholder = employeeSelect.querySelector('option[value=""]');
    employeeSelect.innerHTML = "";

    if (placeholder) {
      employeeSelect.appendChild(placeholder);
    } else {
      const defaultOption = document.createElement("option");
      defaultOption.value = "";
      defaultOption.textContent = "-- Select Employee --";
      employeeSelect.appendChild(defaultOption);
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
      employeeSelect.appendChild(option);
    });
  } catch (error) {
    console.error("Error loading active people for calibration employee select:", error);
  }
}

// Wait for DOM and fetch API URL before anything else
document.addEventListener("DOMContentLoaded", async () => {
  const apiUrl = await getApiUrl();
  calibrationUrl = `${apiUrl}/calibrate`;
  idsUrl = `${apiUrl}/ids`;
  deviceUrl = `${apiUrl}/device/nextdue`;
  suppliersUrl = `${apiUrl}/suppliers`;

  // Populate supplier dropdown
  fetch(suppliersUrl)
    .then((res) => res.json())
    .then((suppliers) => {
      const select = document.getElementById("supplier-id");
      suppliers.forEach((s) => {
        const opt = document.createElement("option");
        opt.value = s.SUPPLIER_ID;
        opt.textContent = `${s.SUPPLIER_ID} - ${s.NAME}`;
        select.appendChild(opt);
      });
    })
    .catch((err) => console.error("Error loading suppliers:", err));

  const user = await getSessionUser();
  await loadActivePeopleOptions();
  const mainElement = document.getElementById("main");

  // read the id from the URL
  const urlParams = new URLSearchParams(window.location.search);
  const id = urlParams.get("id");

  const createCalHeader = document.querySelector("#create-cal-header");
  if (createCalHeader) {
    if (id) {
      createCalHeader.innerHTML = "Create Calibration for Device: " + id;
    } else {
      createCalHeader.innerHTML = "Create Calibration";
    }
  } else {
    console.error("Header element with id 'create-cal-header' not found.");
  }

  const pageTitle = document.getElementById("calibrationPageTitle");
  if (pageTitle) {
    pageTitle.textContent = id
      ? `Calibrations List: ${id}`
      : "All Calibrations";
  }

  const addCalBtn = document.getElementById("btnAddCal");
  if (addCalBtn) {
    addCalBtn.addEventListener("click", (e) => {
      e.preventDefault();
      const createCalibrationDialog = document.querySelector(
        "[create-calibration-dialog]",
      );
      const deviceIdField = document.getElementById("device-id");

      if (id && deviceIdField) {
        deviceIdField.value = id;
      }

      if (createCalibrationDialog) {
        createCalibrationDialog.showModal();
      } else {
        console.error(
          "Dialog element with id 'create-calibration-dialog' not found.",
        );
      }
    });
  }

  function getRecords() {
    const existingTableContainer =
      mainElement.querySelector(".table-container");
    if (existingTableContainer) {
      existingTableContainer.remove();
    }

    // Determine the URL to fetch from based on whether we have a device ID
    const fetchUrl = id ? `${calibrationUrl}/${id}` : calibrationUrl;

    fetch(fetchUrl, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
    })
      .then((response) => response.json())
      .then((data) => {
        // If we have an id parameter, the backend route /:id already filters
        // If no id parameter, we get all records from the base route
        const displayData = data;

        let myFields = [
          "CALIBRATION_ID",
          "DEVICE_ID",
          "CALIBRATED_BY",
          "SUPPLIER_ID",
          "CALIBRATE_DATE",
          "RESULT",
          "EMPLOYEE_ID",
        ];
        // Create a scrollable container for the table
        let tableContainer = document.createElement("div");
        tableContainer.className = "table-container";
        tableContainer.style.marginTop = "6px";

        let table = document.createElement("table");
        table.className = "data-table";
        table.style.marginBottom = "0"; // Remove default table margin

        // Create table header
        let thead = document.createElement("thead");
        thead.style.position = "sticky";
        thead.style.top = "0";
        thead.style.zIndex = "10";

        let headerRow = document.createElement("tr");
        myFields.forEach((field, index) => {
          let th = document.createElement("th");
          const span = document.createElement("span");
          span.style.display = "block";
          if (field === "CALIBRATE_DATE") {
            span.textContent = "NEXT DUE";
          } else if (field === "CALIBRATION_ID") {
            span.textContent = "CAL_ID";
          } else {
            span.textContent = field.replace(/_/g, " ");
          }
          th.appendChild(span);

          // Add resize handle
          const resizeHandle = document.createElement("div");
          resizeHandle.style.position = "absolute";
          resizeHandle.style.right = "0";
          resizeHandle.style.top = "0";
          resizeHandle.style.width = "4px";
          resizeHandle.style.height = "100%";
          resizeHandle.style.backgroundColor = "#ccc";
          resizeHandle.style.cursor = "col-resize";
          resizeHandle.style.userSelect = "none";
          resizeHandle.addEventListener("mouseenter", () => {
            resizeHandle.style.backgroundColor = "#0066cc";
          });
          resizeHandle.addEventListener("mouseleave", () => {
            resizeHandle.style.backgroundColor = "#ccc";
          });
          th.style.position = "relative";
          th.appendChild(resizeHandle);

          headerRow.appendChild(th);
        });
        thead.appendChild(headerRow);
        table.appendChild(thead);

        // Add colgroup for column width management
        const colgroup = document.createElement("colgroup");
        const columnWidths = getCalibrationColumnWidths(myFields.length);
        columnWidths.forEach((width) => {
          const col = document.createElement("col");
          col.style.width = width;
          colgroup.appendChild(col);
        });
        table.insertBefore(colgroup, thead);

        // Initialize column resizing
        initializeCalibrationColumnResizing(table, myFields.length);

        // Create table body
        let tbody = document.createElement("tbody");
        if (displayData.length === 0) {
          let row = document.createElement("tr");
          let td = document.createElement("td");
          td.colSpan = myFields.length;
          td.textContent = "No records found";
          td.style.textAlign = "center";
          row.appendChild(td);
          tbody.appendChild(row);
        }
        displayData.forEach((record) => {
          let row = document.createElement("tr");
          myFields.forEach((field) => {
            let td = document.createElement("td");
            if (record[field] === "I") {
              td.textContent = "Internal";
            } else if (record[field] === "P") {
              td.textContent = "Passed";
            } else if (field.toLowerCase().endsWith("date") && record[field]) {
              const date = new Date(record[field]);
              td.textContent = `${
                date.getMonth() + 1
              }/${date.getDate()}/${date.getFullYear()}`;
            } else {
              td.textContent = record[field] || "";
            }
            row.appendChild(td);
          });
          tbody.appendChild(row);
        });
        table.appendChild(tbody);

        // Append the table to the container, then container to the main element
        tableContainer.appendChild(table);
        mainElement.appendChild(tableContainer);

        // Add filter functionality
        const filterInput = document.getElementById("calibrationSearch");
        const tableBody = table.querySelector("tbody");

        filterInput.addEventListener("input", () => {
          const filterValue = filterInput.value.toLowerCase();
          const filteredData = displayData.filter((record) =>
            myFields.some((field) =>
              (record[field] ?? "")
                .toString()
                .toLowerCase()
                .includes(filterValue),
            ),
          );

          // Clear and rebuild tbody
          tableBody.innerHTML = "";
          if (filteredData.length === 0) {
            let row = document.createElement("tr");
            let td = document.createElement("td");
            td.colSpan = myFields.length;
            td.textContent = "No records found";
            td.style.textAlign = "center";
            row.appendChild(td);
            tableBody.appendChild(row);
          } else {
            filteredData.forEach((record) => {
              let row = document.createElement("tr");
              myFields.forEach((field) => {
                let td = document.createElement("td");
                if (record[field] === "I") {
                  td.textContent = "Internal";
                } else if (record[field] === "P") {
                  td.textContent = "Passed";
                } else if (
                  field.toLowerCase().endsWith("date") &&
                  record[field]
                ) {
                  const date = new Date(record[field]);
                  td.textContent = `${
                    date.getMonth() + 1
                  }/${date.getDate()}/${date.getFullYear()}`;
                } else {
                  td.textContent = record[field] || "";
                }
                row.appendChild(td);
              });
              tableBody.appendChild(row);
            });
          }
        });
      })
      .catch((error) => {
        console.error("Error fetching records:", error);
      });
  }

  getRecords();

  // Listen for the cancel-add-calibration event
  const cancelAddCal = document.getElementById("cancel-add-calibration");
  cancelAddCal.addEventListener("click", (e) => {
    e.preventDefault();
    const createCalibrationDialog = document.querySelector(
      "[create-calibration-dialog]",
    );
    if (createCalibrationDialog) {
      createCalibrationDialog.close();
    } else {
      console.error(
        "Dialog element with id 'create-calibration-dialog' not found.",
      );
    }
  });

  let nextId;
  const submitFormAddCal = document.querySelector("#buttonAddCalibration");
  submitFormAddCal.addEventListener("click", async (e) => {
    e.preventDefault();

    const myForm = document.querySelector("#create-calibration-form");
    if (!myForm) {
      console.error("Form with id 'create-calibration-form' not found.");
      return;
    }
    const formData = new FormData(myForm);
    const data = Object.fromEntries(formData.entries());
    const deviceId = data["DEVICE_ID"].toUpperCase();

    // Check if device has an image
    try {
      const imageResponse = await fetch(`${apiUrl}/image/filename/${deviceId}`);
      const imageData = await imageResponse.json();
      const filenames = imageData.filenames || [];

      if (filenames.length === 0) {
        const shouldContinue = confirm(
          `No image found for device ${deviceId}.\n\nPlease add an image for this device.\n\nDo you want to continue without adding an image?`,
        );
        if (!shouldContinue) {
          return;
        }
      }
    } catch (error) {
      console.error("Error checking for device image:", error);
    }

    try {
      nextId = await fetch(idsUrl, { method: "GET" })
        .then((res) => res.json())
        .then((data) => {
          // console.log("Next ID fetched:", JSON.stringify(data));
          return data;
        });
    } catch (error) {
      console.error("Error fetching next ID:", error);
    }

    data["CALIBRATION_ID"] = nextId;
    data["DEVICE_ID"] = deviceId;
    data["CREATE_BY"] = user;
    const now = new Date();
    const mysqlDate = now.toISOString().slice(0, 19).replace("T", " ");
    data["CREATE_DATE"] = mysqlDate;
    if (data["EMPLOYEE_ID"]) {
      data["EMPLOYEE_ID"] = data["EMPLOYEE_ID"].toUpperCase();
    }
    if (data["SUPPLIER_ID"]) {
      data["SUPPLIER_ID"] = data["SUPPLIER_ID"].toUpperCase();
    }
    // console.log(data);

    // Send the data to the server
    fetch(calibrationUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    })
      .then((response) => {
        if (response.ok) {
          // console.log("Calibration created successfully");
          const createCalibrationDialog = document.querySelector(
            "[create-calibration-dialog]",
          );
          if (createCalibrationDialog) {
            createCalibrationDialog.close();
          } else {
            console.error(
              "Dialog element with id 'create-calibration-dialog' not found.",
            );
          }

          // Clear the form for next entry
          myForm.reset();

          getRecords();
          // nextId = parseInt(nextId) + 1; //This is incremented in the router
          fetch(idsUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ nextId: nextId }),
          }).then((response) => {
            if (response.ok) {
              // console.log("Next ID updated successfully");
            } else {
              console.error("Error updating next ID:", response.statusText);
            }
          });
        } else {
          console.error("Error creating calibration:", response.statusText);
        }
        // call the deviceUrl and pass in the device ID and the next calibration date
        fetch(deviceUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            DEVICE_ID: data["DEVICE_ID"],
            NEXT_DATE: data["CALIBRATE_DATE"],
          }),
        }).then((response) => {
          if (response.ok) {
            // console.log("Device next date updated successfully");
          } else {
            console.error(
              "Error updating device next date:",
              response.statusText,
            );
          }
        });
      })
      .catch((error) => {
        console.error("Error creating calibration:", error);
      });
  });
});

// Column width management functions
function getCalibrationColumnWidths(columnCount) {
  const saved = localStorage.getItem("calibration_column_widths");
  if (saved) {
    try {
      return JSON.parse(saved);
    } catch (e) {
      console.error("Error parsing saved column widths:", e);
      return Array(columnCount).fill("auto");
    }
  }
  return Array(columnCount).fill("auto");
}

function saveCalibrationColumnWidths(widths) {
  localStorage.setItem("calibration_column_widths", JSON.stringify(widths));
}

function initializeCalibrationColumnResizing(table, columnCount) {
  const cols = table.querySelectorAll("col");
  const resizeHandles = table.querySelectorAll("th > div[style*='col-resize']");

  let isResizing = false;
  let startX = 0;
  let startWidth = 0;
  let currentColIndex = 0;

  resizeHandles.forEach((handle, index) => {
    handle.addEventListener("mousedown", (e) => {
      isResizing = true;
      startX = e.clientX;
      currentColIndex = index;
      startWidth = cols[currentColIndex].offsetWidth;
    });
  });

  document.addEventListener("mousemove", (e) => {
    if (!isResizing) return;
    const deltaX = e.clientX - startX;
    const newWidth = Math.max(50, startWidth + deltaX);
    if (cols[currentColIndex]) {
      cols[currentColIndex].style.width = newWidth + "px";
    }
  });

  document.addEventListener("mouseup", () => {
    if (isResizing) {
      isResizing = false;
      const widths = Array.from(cols).map((col) => col.style.width || "auto");
      saveCalibrationColumnWidths(widths);
    }
  });
}
