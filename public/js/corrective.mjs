import {
  loadHeaderFooter,
  getSessionUser,
  myport,
  getApiUrl,
} from "./utils.mjs";
import {
  calculateDaysOverdue,
  createEscalationButton,
  createEscalationHistory,
} from "./escalation-utils.mjs";
loadHeaderFooter();
const user = await getSessionUser();
const port = myport();
const apiUrl = await getApiUrl();

// Helper function to send closeout email
async function sendCloseoutEmail(caId, title, assignedTo, closedBy) {
  try {
    const response = await fetch(`${apiUrl}/email-history`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        app_module: "CORRECTIVE",
        app_id: caId,
        recipient_email: assignedTo,
        subject: `Corrective Action Closeout: ${caId} - ${title}`,
        email_body: `Corrective Action Closeout Notice

Corrective Action ID: ${caId}
Title: ${title}
Assigned To: ${assignedTo}
Closed By: ${closedBy}
Closeout Date: ${new Date().toLocaleDateString()}

This corrective action has been closed. Thank you for your attention to this matter.

---
This is an automated notification from the Quality Management System.`,
        sent_by: closedBy,
        email_status: "SENT",
        email_type: "C",
        notes: `Automatic closeout email for CA ${caId}`,
      }),
    });

    if (!response.ok) {
      throw new Error(`Failed to send closeout email: ${response.status}`);
    }

    return response.json();
  } catch (error) {
    console.error("Error sending closeout email:", error);
    throw error;
  }
}

// Get the id from the url
let urlParams = new URLSearchParams(window.location.search);
let caid = urlParams.get("id");
let url = `${apiUrl}/corrective/${caid}`;

const main = document.querySelector("main");
const closebutton = document.getElementById("btnClose");
const editbutton = document.getElementById("editaction");
const button = document.getElementById("detailsearch");

// Delete the child nodes of the main element
while (main.firstChild) {
  main.removeChild(main.firstChild);
}

// Helper function to disable and grey out close button
function disableCloseButton() {
  const closeBtn = document.getElementById("btnCloseCA");
  if (closeBtn) {
    closeBtn.disabled = true;
    closeBtn.style.opacity = "0.5";
    closeBtn.style.cursor = "not-allowed";
    closeBtn.style.backgroundColor = "#e0e0e0";
    closeBtn.title = "This corrective action is already closed";
  }
}

// Helper function to update DOM after AJAX save
async function updateAfterSave() {
  const response = await fetch(url, { method: "GET" });
  const record = await response.json();
  const rec = record[0];

  // Update correction section
  const correctionTextElem = document.querySelector("#correctiontext");
  if (correctionTextElem && rec["CORRECTION_TEXT"]) {
    correctionTextElem.innerHTML = rec["CORRECTION_TEXT"].replace(
      /\n/g,
      "<br>",
    );
  }

  const correctionDateElem = document.querySelector("#correctiondate-display");
  if (correctionDateElem) {
    if (rec["CORRECTION_DATE"]) {
      correctionDateElem.innerHTML =
        "Correction Date:" + " " + rec["CORRECTION_DATE"].substring(0, 10);
    } else {
      correctionDateElem.innerHTML = "Correction Date:" + " " + "";
    }
  }

  const actionerElem = document.querySelector("#actioner");
  if (actionerElem) {
    const actioner = rec["ACTION_BY"] ? rec["ACTION_BY"].toUpperCase() : "";
    actionerElem.textContent = "Action By: " + actioner;
  }

  // Update cause section
  const causeTextElem = document.querySelector("#causetext");
  if (causeTextElem && rec["CAUSE_TEXT"]) {
    causeTextElem.innerHTML = rec["CAUSE_TEXT"].replace(/\n/g, "<br>");
  }

  // Update control/systemic section
  const controlTextElem = document.querySelector("#controltext");
  if (controlTextElem && rec["CONTROL_TEXT"]) {
    controlTextElem.innerHTML = rec["CONTROL_TEXT"].replace(/\n/g, "<br>");
  }
}

// Validation helper for username fields (ending with _BY or _TO)
function validateUsernameField(fieldName, fieldValue) {
  const fieldDisplayName = fieldName.replace(/-/g, " ").toLowerCase();

  // Check for spaces
  if (fieldValue.includes(" ")) {
    return {
      isValid: false,
      message: `❌ "${fieldDisplayName}"\n\nSpaces are not allowed in username fields.\n\nFormat: First initial + Last name\nExample: TKENT (T=first initial, KENT=last name)`,
    };
  }

  // Check if field is empty
  if (!fieldValue.trim()) {
    return {
      isValid: false,
      message: `❌ "${fieldDisplayName}" is required and cannot be empty.`,
    };
  }

  return { isValid: true };
}

// Validation helper for code fields (Subject, Cause, Type, etc.)
function validateCodeField(fieldName, fieldValue) {
  const fieldDisplayName = fieldName.replace(/-/g, " ").toLowerCase();

  // Check for spaces
  if (fieldValue.includes(" ")) {
    return {
      isValid: false,
      message: `❌ "${fieldDisplayName}"\n\nSpaces are not allowed in code fields.\n\nPlease check the help file or ask your manager for valid code values.`,
    };
  }

  return { isValid: true };
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

const SECTION_LABELS = {
  NC_TREND: "NC Trend",
  CORRECTION: "Correction",
  CAUSE: "Cause",
  SYSTEMIC_REMEDY: "Systemic Remedy",
};

const ISSUE_LABELS = {
  missing_evidence: "Missing Evidence",
  not_objective: "Not Objective",
  not_traceable: "Not Traceable",
  not_aligned: "Not Aligned",
  future_tense: "Future Tense",
  vague: "Vague Statement",
  not_a_trend: "Not a Trend",
  not_root_cause: "Not Root Cause",
  symptom_not_cause: "Symptom, Not Cause",
  not_systemic: "Not Systemic",
  all_caps: "All Caps",
};

function getScoreTier(score) {
  if (score >= 81) return { label: "Fully Complete", color: "#1e8e3e" };
  if (score >= 51) return { label: "Mostly Complete", color: "#f9ab00" };
  if (score >= 21) return { label: "Partial Evidence", color: "#e37400" };
  return { label: "No Objective Evidence", color: "#c5221f" };
}

function getAllCapsWarning(text) {
  if (typeof text !== "string") return null;

  const trimmed = text.trim();
  if (!trimmed) return null;

  const lettersOnly = trimmed.replace(/[^A-Za-z]/g, "");
  if (lettersOnly.length < 6) return null;

  const hasLowercase = /[a-z]/.test(trimmed);
  const hasUppercase = /[A-Z]/.test(trimmed);
  const hasMultipleWords = trimmed.split(/\s+/).filter(Boolean).length > 1;

  if (!hasUppercase || hasLowercase || !hasMultipleWords) {
    return null;
  }

  return {
    type: "all_caps",
    detail:
      "This entry is in all caps. Please use sentence case for readability and professionalism.",
  };
}

function enrichValidationWithWarnings(validation, text) {
  if (!validation) return validation;

  const allCapsWarning = getAllCapsWarning(text);
  if (!allCapsWarning) return validation;

  const issues = Array.isArray(validation.issues) ? [...validation.issues] : [];
  const alreadyHasWarning = issues.some((issue) => issue.type === "all_caps");
  if (!alreadyHasWarning) {
    issues.push(allCapsWarning);
  }

  const summaryText = validation.summary
    ? `${validation.summary} Warning: ${allCapsWarning.detail}`
    : allCapsWarning.detail;

  return {
    ...validation,
    issues,
    summary: summaryText,
  };
}

async function validateCorrectiveSection(sectionType, text) {
  if (!text || !text.trim()) return null;

  const response = await fetchJson(`${apiUrl}/corrective/validate-section`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sectionType, text }),
  });

  return enrichValidationWithWarnings(response.validation || null, text);
}

function showValidationReview(sectionType, validation) {
  const dialog = document.getElementById("validationReviewDialog");
  const title = document.getElementById("validationReviewTitle");
  const score = document.getElementById("validationScore");
  const badge = document.getElementById("validationBadge");
  const summary = document.getElementById("validationSummary");
  const issues = document.getElementById("validationIssues");
  const fix = document.getElementById("validationFix");
  const btnRevise = document.getElementById("validationRevise");
  const btnSave = document.getElementById("validationSaveAnyway");

  const tier = getScoreTier(validation.score || 0);
  title.textContent = `${SECTION_LABELS[sectionType]} Quality Review`;
  score.textContent = `${validation.score ?? 0}/100`;
  score.style.color = tier.color;
  badge.textContent = tier.label;
  badge.style.backgroundColor = tier.color;
  badge.style.color = "#fff";
  summary.textContent = validation.summary || "";

  issues.innerHTML = "";
  if (validation.issues && validation.issues.length > 0) {
    validation.issues.forEach((issue) => {
      const li = document.createElement("li");
      const label = ISSUE_LABELS[issue.type] || issue.type;
      li.textContent = `${label}: ${issue.detail}`;
      issues.appendChild(li);
    });
  } else {
    const li = document.createElement("li");
    li.textContent = validation.is_valid
      ? "No issues found."
      : "No issue details were returned.";
    issues.appendChild(li);
  }

  fix.textContent = validation.recommended_fix || "";
  btnSave.textContent = validation.is_valid ? "Save" : "Save Anyway";

  return new Promise((resolve) => {
    btnRevise.onclick = () => {
      dialog.close();
      resolve(false);
    };

    btnSave.onclick = () => {
      dialog.close();
      resolve(true);
    };

    dialog.showModal();
  });
}

async function validateThenConfirm(sectionType, text) {
  try {
    const validation = await validateCorrectiveSection(sectionType, text);
    if (!validation) {
      const allCapsWarning = getAllCapsWarning(text);
      if (!allCapsWarning) {
        return { shouldSave: true, validation: null };
      }

      const allCapsValidation = {
        is_valid: true,
        score: 100,
        issues: [allCapsWarning],
        summary: allCapsWarning.detail,
        recommended_fix: "Use sentence case instead of all caps.",
      };
      const shouldSave = await showValidationReview(
        sectionType,
        allCapsValidation,
      );
      return { shouldSave, validation: allCapsValidation };
    }
    const shouldSave = await showValidationReview(sectionType, validation);
    return { shouldSave, validation };
  } catch (error) {
    console.error(`Validation failed for ${sectionType}:`, error);
    const allCapsWarning = getAllCapsWarning(text);
    if (allCapsWarning) {
      const warningValidation = {
        is_valid: true,
        score: 100,
        issues: [allCapsWarning],
        summary: allCapsWarning.detail,
        recommended_fix: "Use sentence case instead of all caps.",
      };
      const shouldSave = await showValidationReview(
        sectionType,
        warningValidation,
      );
      return { shouldSave, validation: warningValidation };
    }

    const shouldSave = confirm(
      "AI validation is currently unavailable. Save anyway without scoring?",
    );
    return { shouldSave, validation: null };
  }
}

fetch(url, { method: "GET" })
  .then((response) => response.json())
  .then(async (record) => {
    // console.log(record);
    let caid = record[0]["CORRECTIVE_ID"];
    for (const key in record) {
      // Header =======================================
      const mainTitle = document.createElement("h1");
      const divSubTitle = document.createElement("div");
      divSubTitle.setAttribute("class", "subtitlewithbutton");
      const subTitle = document.createElement("h2");
      mainTitle.textContent = "Corrective Action Report";
      mainTitle.setAttribute("class", "header");

      subTitle.textContent =
        "Corrective Id: " +
        record[key]["CORRECTIVE_ID"] +
        " - " +
        record[key]["TITLE"];
      subTitle.setAttribute("class", "header2");

      // Create close button
      const closebutton = document.createElement("button");
      closebutton.setAttribute("class", "closebutton");
      closebutton.setAttribute("id", "btnCloseCA");
      closebutton.textContent = "Close CA";

      // Disable close button if already closed
      if (
        record[key]["CLOSED"] === "Y" ||
        (record[key]["CLOSED_DATE"] &&
          record[key]["CLOSED_DATE"] !== "0000-00-00" &&
          record[key]["CLOSED_DATE"] !== "")
      ) {
        closebutton.disabled = true;
        closebutton.style.opacity = "0.5";
        closebutton.style.cursor = "not-allowed";
        closebutton.style.backgroundColor = "#e0e0e0";
        closebutton.title = "This corrective action is already closed";
      }

      divSubTitle.appendChild(subTitle);

      // Create a buttons container for proper alignment
      const buttonsContainer = document.createElement("div");
      buttonsContainer.style.display = "flex";
      buttonsContainer.style.justifyContent = "flex-end";
      buttonsContainer.style.alignItems = "center";
      buttonsContainer.style.gap = "10px";

      // Add escalation button if overdue
      const daysOverdue = calculateDaysOverdue(record[key]["DUE_DATE"]);
      if (daysOverdue > 0 && record[key]["CLOSED"] !== "Y") {
        const escalationBtn = createEscalationButton(
          "CORRECTIVE",
          record[key]["CORRECTIVE_ID"],
          record[key]["TITLE"],
          record[key]["ASSIGNED_TO"],
          daysOverdue,
          user,
          () => {
            // Refresh page on successful escalation
            location.reload();
          },
        );
        buttonsContainer.appendChild(escalationBtn);
      }

      // Add close button to container
      buttonsContainer.appendChild(closebutton);
      divSubTitle.appendChild(buttonsContainer);

      // Detail section=======================================
      const detailSection = document.createElement("section");
      detailSection.setAttribute("class", "section");
      detailSection.setAttribute("id", "detailSection");
      const detailHeader = document.createElement("h3");
      detailHeader.textContent = "Details";
      const caDate = document.createElement("p");
      caDate.setAttribute("class", "actiondate");
      if (record[key]["CORRECTIVE_DATE"]) {
        caDate.innerHTML =
          "Issue Date:" + " " + record[key]["CORRECTIVE_DATE"].substring(0, 10);
      } else {
        caDate.innerHTML = "Issue Date:" + " " + "";
      }
      caDate.setAttribute("class", "tbl");
      const caAssTo = document.createElement("p");
      caAssTo.textContent = "Assigned To:" + " " + record[key]["ASSIGNED_TO"];
      caAssTo.setAttribute("class", "tbl");
      caAssTo.setAttribute("id", "assignedto");
      const caClosedDate = document.createElement("p");
      if (
        record[key]["CLOSED_DATE"] === null ||
        record[key]["CLOSED_DATE"] === "0000-00-00" ||
        record[key]["CLOSED_DATE"] === "" ||
        record[key]["CLOSED_DATE"].length === 0
      ) {
        caClosedDate.textContent = "Closed Date:" + " " + "";
      } else {
        caClosedDate.textContent =
          "Closed Date:" + " " + record[key]["CLOSED_DATE"].substring(0, 10);
        // closebutton.disabled = true;
      }
      caClosedDate.setAttribute("class", "tbl");
      const caRef = document.createElement("p");
      caRef.textContent = "Reference:" + " " + record[key]["REFERENCE"];
      caRef.setAttribute("class", "tbl");
      caRef.setAttribute("id", "reference");
      const reqBy = document.createElement("p");
      reqBy.textContent = "Request By:" + " " + record[key]["REQUEST_BY"];
      reqBy.setAttribute("class", "tbl");
      reqBy.setAttribute("id", "requestby");
      const project = document.createElement("p");
      if (record[key]["PROJECT_ID"] === null) {
        project.textContent = "Project:" + " " + "(No project)";
      } else {
        project.textContent = "Project:" + " " + record[key]["PROJECT_ID"];
      }
      project.setAttribute("class", "tbl");
      project.setAttribute("id", "project");
      const dueDate = document.createElement("p");
      if (
        record[key]["DUE_DATE"] === null ||
        record[key]["DUE_DATE"] === "0000-00-00" ||
        record[key]["DUE_DATE"] === "" ||
        record[key]["DUE_DATE"].length === 0
      ) {
        dueDate.textContent = "Due Date:" + " " + "";
      } else {
        dueDate.textContent =
          "Due Date:" + " " + record[key]["DUE_DATE"].substring(0, 10);
      }
      dueDate.setAttribute("class", "tbl");
      dueDate.setAttribute("id", "duedate");

      const btnDetails = document.createElement("button");
      btnDetails.setAttribute("id", "btnDetails");
      btnDetails.setAttribute("class", "btnEditNotes");
      btnDetails.textContent = "Edit";
      btnDetails.addEventListener("click", (e) => {
        e.preventDefault();
        // load values to the form
        document.getElementById("assignedto").value =
          record[key]["ASSIGNED_TO"];
        document.getElementById("reference").value = record[key]["REFERENCE"];
        document.getElementById("requestby").value = record[key]["REQUEST_BY"];
        document.getElementById("project").value = record[key]["PROJECT_ID"];
        document.getElementById("duedate").value = record[key]["DUE_DATE"]
          ? record[key]["DUE_DATE"].substring(0, 10)
          : "";
        // pre-populate NCM IDs from already-loaded record data
        document.getElementById("ncmIds").value =
          record[key]["LINKED_NCMS"] || "";
        // show the dialog
        document.getElementById("detailsDialog").showModal();

        // save the changes
        document
          .getElementById("detailSave")
          .addEventListener("click", async (e) => {
            e.preventDefault();
            // get the values from the form
            let assignedto = document
              .getElementById("assignedto")
              .value.toUpperCase();
            let reference = document.getElementById("reference").value;
            let requestby = document
              .getElementById("requestby")
              .value.toUpperCase();
            let project = document.getElementById("project").value;
            let duedate = document.getElementById("duedate").value;
            const ncmIdsRaw = document.getElementById("ncmIds").value || "";
            const ncmIds = ncmIdsRaw
              .split(",")
              .map((s) => s.trim())
              .filter((s) => s.length > 0);

            // Validate username fields
            const assignedtoValidation = validateUsernameField(
              "assigned-to",
              assignedto,
            );
            if (!assignedtoValidation.isValid) {
              alert(assignedtoValidation.message);
              return;
            }

            const requestbyValidation = validateUsernameField(
              "request-by",
              requestby,
            );
            if (!requestbyValidation.isValid) {
              alert(requestbyValidation.message);
              return;
            }

            // update the record
            let url = `${apiUrl}/corrective/${caid}`;
            await fetch(url, {
              method: "PUT",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                ASSIGNED_TO: assignedto,
                REFERENCE: reference,
                REQUEST_BY: requestby,
                PROJECT_ID: project,
                DUE_DATE: duedate,
              }),
            });
            // update NCM links
            await fetch(`${apiUrl}/corrective/${caid}/ncm-links`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ncmIds }),
            });
            // close the dialog
            document.getElementById("detailsDialog").close();
            // reload the page
            location.reload();
          });
      });

      // close button
      // const btnClose = document.createElement('button');
      // btnClose.setAttribute('id', 'btnClose');
      // btnClose.setAttribute('class', 'btnEditNotes');
      // btnClose.textContent = 'Close';

      closebutton.addEventListener("click", async (e) => {
        e.preventDefault();
        // If not TKENT, do not allow to close
        if (user !== "TKENT") {
          alert("Only TKENT can close the CA");
          return;
        }
        const closeUrl = `${apiUrl}/corrective/${caid}/close`;
        await fetch(closeUrl, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            MODIFIED_BY: user,
            CLOSED: "Y",
            CLOSED_DATE: new Date().toISOString(),
          }),
        });

        // Send closeout email
        try {
          await sendCloseoutEmail(
            caid,
            record[key]["TITLE"],
            record[key]["ASSIGNED_TO"],
            user,
          );

          // Log notification in database (now using centralized EMAIL_HISTORY)
          const notifyResponse = await fetch(
            `${apiUrl}/corrective/corrective-notify`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                CORRECTIVE_ID: caid,
                ASSIGNED_TO: record[key]["ASSIGNED_TO"],
                ACTION: "C", // C for closeout
              }),
            },
          );
          console.log(
            "Corrective Action notification recorded in EMAIL_HISTORY for CA",
            caid,
          );
        } catch (error) {
          console.error("Error sending closeout email:", error);
          // Don't fail the close operation if email fails
        }

        // Disable the button and grey it out
        disableCloseButton();
        // Update the DOM with fresh data
        await updateAfterSave();

        // Remind user of file naming conventions
        const today = new Date();
        const yyyy = today.getFullYear();
        const mm = String(today.getMonth() + 1).padStart(2, "0");
        const dd = String(today.getDate()).padStart(2, "0");
        const datePart = `${yyyy}-${mm}${dd}`;
        const reminderDialog = document.getElementById(
          "closeoutReminderDialog",
        );
        document.getElementById("closeoutReminderMsg").textContent =
          `CA ${caid} has been closed.\n\nRemember to save documents with the correct names:\n\n` +
          `Corrective record:\nCorrective - Detail_${datePart}_Closed.pdf\n\n` +
          `Closeout email:\n${datePart}_Closeout.pdf`;
        reminderDialog.showModal();
      });

      const detailButtons = document.createElement("div");
      detailButtons.setAttribute("class", "detailButtons");
      detailButtons.setAttribute("id", "detailButtons");
      // detailButtons.appendChild(btnClose);
      detailButtons.appendChild(btnDetails);

      const empty = document.createElement("p");

      // Append the elements to the detail section
      detailSection.appendChild(detailHeader);
      // detailSection.appendChild(btnClose);
      detailSection.appendChild(detailButtons);
      detailSection.appendChild(empty);
      detailSection.appendChild(caDate);
      detailSection.appendChild(caAssTo);
      detailSection.appendChild(caClosedDate);
      detailSection.appendChild(caRef);
      detailSection.appendChild(reqBy);
      detailSection.appendChild(project);
      detailSection.appendChild(dueDate);

      // Linked NCMs row
      const linkedNcms = document.createElement("p");
      linkedNcms.setAttribute("class", "tbl");
      linkedNcms.setAttribute("id", "linkedNcms");
      const linkedNcmsValue = record[key]["LINKED_NCMS"];
      linkedNcms.textContent = linkedNcmsValue
        ? "Linked NCMs: " + linkedNcmsValue
        : "";
      detailSection.appendChild(linkedNcms);

      // Trend section=======================================
      const trendSection = document.createElement("section");
      trendSection.setAttribute("id", "trendSection");
      trendSection.setAttribute("class", "notes-section");
      const trendHeader = document.createElement("h3");
      trendHeader.textContent = "NC Trend";
      const trendText = document.createElement("p");
      trendText.setAttribute("id", "trendtext");
      trendText.textContent = record[key]["NC_TREND"];
      trendText.innerHTML = trendText.innerHTML.replace(/\n/g, "<br>");
      const btnTrend = document.createElement("button");
      btnTrend.setAttribute("id", "btnTrend");
      btnTrend.setAttribute("class", "btnEditNotes");
      btnTrend.textContent = "Edit";
      btnTrend.addEventListener("click", (e) => {
        e.preventDefault();
        document.getElementById("new-trend-text").value =
          record[key]["NC_TREND"] || "";
        document.getElementById("trendDialog").showModal();

        const trendSaveBtn = document.getElementById("trendSave");
        if (!trendSaveBtn.dataset.listener) {
          trendSaveBtn.addEventListener("click", async (evt) => {
            evt.preventDefault();
            try {
              const trendValue = document
                .getElementById("new-trend-text")
                .value.trim();
              const validationResult = await validateThenConfirm(
                "NC_TREND",
                trendValue,
              );
              if (!validationResult.shouldSave) return;

              const trendUrl = `${apiUrl}/corrective/${caid}`;
              const response = await fetch(trendUrl, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  NC_TREND: trendValue,
                  MODIFIED_BY: user,
                  AI_SECTION_TYPE: "NC_TREND",
                  AI_VALIDATION: validationResult.validation,
                  AI_PROMPT_VERSION: "v1",
                  AI_MODEL_ID: "amazon.nova-pro-v1:0",
                }),
              });
              if (!response.ok) {
                throw new Error(`Failed to save: ${response.statusText}`);
              }
              document.getElementById("trendDialog").close();
              location.reload();
            } catch (error) {
              console.error("Error saving NC Trend:", error);
              alert(`Failed to save NC Trend: ${error.message}`);
            }
          });
          trendSaveBtn.dataset.listener = "true";
        }
      });

      const trendHeaderGrid = document.createElement("div");
      trendHeaderGrid.setAttribute("class", "section-header-grid");
      trendHeaderGrid.appendChild(trendHeader);
      trendHeaderGrid.appendChild(btnTrend);

      const trendContent = document.createElement("div");
      trendContent.setAttribute("class", "section-content");
      trendContent.appendChild(trendText);

      trendSection.appendChild(trendHeaderGrid);
      trendSection.appendChild(trendContent);

      // Correction section=======================================
      const correctionSection = document.createElement("section");
      correctionSection.setAttribute("id", "correctionSection");
      correctionSection.setAttribute("class", "notes-section");
      const correctionHeader = document.createElement("h3");
      correctionHeader.textContent = "Correction";
      const correctionText = document.createElement("p");
      correctionText.setAttribute("id", "correctiontext");
      correctionText.textContent = record[key]["CORRECTION_TEXT"];
      correctionText.innerHTML = correctionText.innerHTML.replace(
        /\n/g,
        "<br>",
      );
      const correctionDate = document.createElement("p");
      correctionDate.setAttribute("id", "correctiondate-display");
      correctionDate.setAttribute("class", "actiondate");
      if (record[key]["CORRECTION_DATE"]) {
        correctionDate.innerHTML =
          "Correction Date:" +
          " " +
          record[key]["CORRECTION_DATE"].substring(0, 10);
      } else {
        correctionDate.innerHTML = "Correction Date:" + " " + "";
      }
      const actionby = document.createElement("p");
      actionby.setAttribute("id", "actioner");
      let dbActioner = record[key]["ACTION_BY"];
      if (dbActioner === null) {
        dbActioner = "";
      } else {
        dbActioner = dbActioner.toUpperCase();
      }
      actionby.textContent = "Action By:" + " " + dbActioner;

      const btnCorrection = document.createElement("button");
      btnCorrection.setAttribute("id", "btnCorrection");
      btnCorrection.setAttribute("class", "btnEditNotes");
      btnCorrection.textContent = "Edit";
      btnCorrection.addEventListener("click", (e) => {
        e.preventDefault();
        // load values to the form
        let actioner = record[key]["ACTION_BY"];
        if (actioner === null) {
          actioner = "";
        } else {
          actioner = actioner.toUpperCase();
        }
        document.getElementById("actionby").value = actioner;
        document.getElementById("correctiontext").value =
          record[key]["CORRECTION_TEXT"];
        document.getElementById("correctiondate").value =
          record[key]["CORRECTION_DATE"];
        // show the dialog
        document.getElementById("correctionDialog").showModal();

        // Attach save handler only once
        const correctionSaveBtn = document.getElementById("correctionSave");
        if (!correctionSaveBtn.dataset.listener) {
          correctionSaveBtn.addEventListener("click", async (e) => {
            e.preventDefault();
            try {
              let newactioner = document.getElementById("actionby").value;
              newactioner = newactioner ? newactioner.toUpperCase() : "";

              // Validate ACTION_BY field
              const actionbyValidation = validateUsernameField(
                "action-by",
                newactioner,
              );
              if (!actionbyValidation.isValid) {
                alert(actionbyValidation.message);
                return;
              }

              let correctiontext = record[key]["CORRECTION_TEXT"] || "";
              let newcorrectiontext = document.getElementById(
                "new-correction-text",
              ).value;
              const validationResult = await validateThenConfirm(
                "CORRECTION",
                newcorrectiontext,
              );
              if (!validationResult.shouldSave) {
                return;
              }
              let formatteddate = new Date()
                .toISOString()
                .replace("T", " ")
                .substring(0, 19);
              newcorrectiontext =
                user + " - " + formatteddate + "\n " + newcorrectiontext + "\n";
              let concatText =
                !correctiontext || correctiontext === ""
                  ? newcorrectiontext
                  : newcorrectiontext + "\n" + correctiontext;
              let correctiondate =
                document.getElementById("correctiondate").value;
              let url = `${apiUrl}/corrective/${caid}`;
              const response = await fetch(url, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  CORRECTION_DATE: correctiondate,
                  CORRECTION_TEXT: concatText,
                  ACTION_BY: newactioner,
                  MODIFIED_BY: user,
                  AI_SECTION_TYPE: "CORRECTION",
                  AI_VALIDATION: validationResult.validation,
                  AI_PROMPT_VERSION: "v1",
                  AI_MODEL_ID: "amazon.nova-pro-v1:0",
                }),
              });
              if (!response.ok) {
                throw new Error(`Failed to save: ${response.statusText}`);
              }
              document.getElementById("correctionDialog").close();
              await updateAfterSave();
            } catch (error) {
              console.error("Error saving Correction:", error);
              alert(`Failed to save Correction: ${error.message}`);
            }
          });
          correctionSaveBtn.dataset.listener = "true";
        }
      });
      // Create a grid container for the correction header and button
      const correctionHeaderGrid = document.createElement("div");
      correctionHeaderGrid.setAttribute("class", "section-header-grid");

      // Add header and button to the grid
      correctionHeaderGrid.appendChild(correctionHeader);
      correctionHeaderGrid.appendChild(btnCorrection);

      // Create container for correction content
      const correctionContent = document.createElement("div");
      correctionContent.setAttribute("class", "section-content");
      correctionContent.appendChild(correctionDate);
      correctionContent.appendChild(actionby);
      correctionContent.appendChild(correctionText);

      // Append to correction section
      correctionSection.appendChild(correctionHeaderGrid);
      correctionSection.appendChild(correctionContent);

      // Cause section=======================================
      const causeSection = document.createElement("section");
      causeSection.setAttribute("id", "causeSection");
      causeSection.setAttribute("class", "notes-section");
      const causeHeader = document.createElement("h3");
      causeHeader.textContent = "Cause";
      const causeText = document.createElement("p");
      causeText.setAttribute("id", "causetext");
      causeText.textContent = record[key]["CAUSE_TEXT"];
      causeText.innerHTML = causeText.innerHTML.replace(/\n/g, "<br>");
      const btnCause = document.createElement("button");
      btnCause.setAttribute("id", "btnCause");
      btnCause.setAttribute("class", "btnEditNotes");
      btnCause.textContent = "Edit";

      btnCause.addEventListener("click", (e) => {
        e.preventDefault();
        // load values to the form
        document.getElementById("causetext").value = record[key]["CAUSE_TEXT"];
        // show the dialog
        document.getElementById("causeDialog").showModal();

        // save the changes
        document
          .getElementById("causeSave")
          .addEventListener("click", async (e) => {
            e.preventDefault();
            try {
              // get the values from the form
              let causetext = record[key]["CAUSE_TEXT"] || "";
              let newcausetext =
                document.getElementById("new-cause-text").value;
              const validationResult = await validateThenConfirm(
                "CAUSE",
                newcausetext,
              );
              if (!validationResult.shouldSave) {
                return;
              }
              let formatteddate = new Date().toISOString();
              formatteddate = formatteddate.replace("T", " ").substring(0, 19);
              newcausetext =
                user + " - " + formatteddate + "\n " + newcausetext + "\n";
              let concatText = "";
              // if causetext is empty, just use the newcausetext
              if (causetext === "" || causetext === null) {
                concatText = newcausetext;
              } else {
                concatText = newcausetext + "\n" + causetext;
              }
              let causeDate = new Date().toISOString().slice(0, 10);
              // update the record
              let url = `${apiUrl}/corrective/${caid}`;
              const response = await fetch(url, {
                method: "PUT",
                headers: {
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  CAUSE_DATE: causeDate,
                  CAUSE_TEXT: concatText,
                  MODIFIED_BY: user,
                  AI_SECTION_TYPE: "CAUSE",
                  AI_VALIDATION: validationResult.validation,
                  AI_PROMPT_VERSION: "v1",
                  AI_MODEL_ID: "amazon.nova-pro-v1:0",
                }),
              });
              if (!response.ok) {
                throw new Error(`Failed to save: ${response.statusText}`);
              }
              // close the dialog
              document.getElementById("causeDialog").close();
              await updateAfterSave();
            } catch (error) {
              console.error("Error saving Cause:", error);
              alert(`Failed to save Cause: ${error.message}`);
            }
          });
      });

      // Create a grid container for the cause header and button
      const causeHeaderGrid = document.createElement("div");
      causeHeaderGrid.setAttribute("class", "section-header-grid");

      // Add header and button to the grid
      causeHeaderGrid.appendChild(causeHeader);
      causeHeaderGrid.appendChild(btnCause);

      // Create container for cause content
      const causeContent = document.createElement("div");
      causeContent.setAttribute("class", "section-content");
      causeContent.appendChild(causeText);

      // Add child elements to the cause section
      causeSection.appendChild(causeHeaderGrid);
      causeSection.appendChild(causeContent);

      // Control section=======================================
      const controlSection = document.createElement("section");
      controlSection.setAttribute("id", "controlSection");
      controlSection.setAttribute("class", "notes-section");
      const controlHeader = document.createElement("h3");
      controlHeader.textContent = "Systemic Remedy";
      const controlText = document.createElement("p");
      controlText.setAttribute("id", "controltext");
      controlText.textContent = record[key]["CONTROL_TEXT"];
      controlText.innerHTML = controlText.innerHTML.replace(/\n/g, "<br>");
      const controlDate = document.createElement("p");
      controlDate.setAttribute("class", "actiondate2");
      if (record[key]["CORR_ACTION_DATE"]) {
        controlDate.innerHTML =
          "Systemic Date:" +
          " " +
          record[key]["CORR_ACTION_DATE"].substring(0, 10);
      } else {
        controlDate.innerHTML = "Systemic Date:" + " " + "";
      }
      const btnControl = document.createElement("button");
      btnControl.setAttribute("id", "btnControl");
      btnControl.setAttribute("class", "btnEditNotes");
      btnControl.textContent = "Edit";

      btnControl.addEventListener("click", (e) => {
        e.preventDefault();
        // load values to the form
        document.getElementById("controltext").value =
          record[key]["CONTROL_TEXT"];
        // show the dialog
        document.getElementById("controlDialog").showModal();

        // save the changes
        document
          .getElementById("controlSave")
          .addEventListener("click", async (e) => {
            e.preventDefault();
            // get the values from the form
            let controltext = record[key]["CONTROL_TEXT"] || "";
            let newcontroltext =
              document.getElementById("new-control-text").value;
            const validationResult = await validateThenConfirm(
              "SYSTEMIC_REMEDY",
              newcontroltext,
            );
            if (!validationResult.shouldSave) {
              return;
            }
            let formatteddate = new Date().toISOString();
            formatteddate = formatteddate.replace("T", " ").substring(0, 19);
            // replace the colon
            // formatteddate = formatteddate.replace(':', '');
            newcontroltext =
              user + " - " + formatteddate + "\n " + newcontroltext + "\n";
            let concatText = "";
            // if controltext is empty, just use the newcontroltext
            if (controltext === "" || controltext === null) {
              concatText = newcontroltext;
            } else {
              concatText = newcontroltext + "\n" + controltext;
              // console.log(concatText);
            }
            // let controltext = document.getElementById('controltext').value;
            // let controlDate = document.getElementById('controldate').value;
            let controlDate = new Date().toISOString().slice(0, 10);
            // update the record
            let url = `${apiUrl}/corrective/${caid}`;
            try {
              const response = await fetch(url, {
                method: "PUT",
                headers: {
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  CORR_ACTION_DATE: controlDate,
                  CONTROL_TEXT: concatText,
                  MODIFIED_BY: user,
                  AI_SECTION_TYPE: "SYSTEMIC_REMEDY",
                  AI_VALIDATION: validationResult.validation,
                  AI_PROMPT_VERSION: "v1",
                  AI_MODEL_ID: "amazon.nova-pro-v1:0",
                }),
              });
              if (!response.ok) {
                throw new Error(`Failed to save: ${response.statusText}`);
              }
              // close the dialog
              document.getElementById("controlDialog").close();
              await updateAfterSave();
            } catch (error) {
              console.error("Error saving Systemic Remedy:", error);
              alert(`Failed to save Systemic Remedy: ${error.message}`);
            }
          });
      });

      // Create a grid container for the control header and button
      const controlHeaderGrid = document.createElement("div");
      controlHeaderGrid.setAttribute("class", "section-header-grid");

      // Add header and button to the grid
      controlHeaderGrid.appendChild(controlHeader);
      controlHeaderGrid.appendChild(btnControl);

      // Create container for control content
      const controlContent = document.createElement("div");
      controlContent.setAttribute("class", "section-content");
      controlContent.appendChild(controlDate);
      controlContent.appendChild(controlText);

      // Add child elements to the control section
      controlSection.appendChild(controlHeaderGrid);
      controlSection.appendChild(controlContent);

      // Append the elements to the main element================
      main.appendChild(mainTitle);
      main.appendChild(divSubTitle);
      main.appendChild(detailSection);
      main.appendChild(trendSection);
      main.appendChild(correctionSection);
      main.appendChild(causeSection);
      main.appendChild(controlSection);

      // Add escalation history
      const escalationHistory = await createEscalationHistory(
        "CORRECTIVE",
        record[key]["CORRECTIVE_ID"],
      );
      main.appendChild(escalationHistory);
    }
  });
