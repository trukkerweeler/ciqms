import { getApiUrl, loadHeaderFooter } from "./utils.mjs";

/* global Chart */

loadHeaderFooter();

window.addEventListener("DOMContentLoaded", async () => {
  const tableBody = document.getElementById("calibrationReportBody");
  const errorElement = document.getElementById("reportError");

  try {
    const apiUrl = await getApiUrl();
    const response = await fetch(`${apiUrl}/calibrate/report-12months`);

    if (!response.ok) {
      throw new Error(
        `The calibration report request failed (${response.status}).`,
      );
    }

    const data = await response.json();
    validateReportData(data);
    renderSummary(data);
    renderTable(data, tableBody);
    renderChart(data);
  } catch (error) {
    console.error("Error loading calibration report:", error);
    tableBody.innerHTML =
      '<tr><td colspan="3">Unable to load calibration data.</td></tr>';
    errorElement.textContent = error.message;
    errorElement.hidden = false;
  }
});

function validateReportData(data) {
  const fields = ["labels", "months", "completed", "overdue"];
  const valid =
    fields.every((field) => Array.isArray(data[field])) &&
    data.labels.length === 12 &&
    data.labels.length === data.months.length &&
    data.labels.length === data.completed.length &&
    data.labels.length === data.overdue.length;

  if (!valid) {
    throw new Error("The calibration report returned invalid data.");
  }
}

function renderSummary(data) {
  const completedTotal = data.completed.reduce(
    (total, count) => total + Number(count),
    0,
  );
  const latestIndex = data.overdue.length - 1;
  const overdueTotal = Number(data.overdue[latestIndex]);

  document.getElementById("completedTotal").textContent =
    completedTotal.toLocaleString();
  document.getElementById("overdueSummaryLabel").textContent =
    `Overdue on ${data.months[latestIndex]}-01`;
  document.getElementById("overdueTotal").textContent =
    overdueTotal.toLocaleString();
}

function renderTable(data, tableBody) {
  tableBody.replaceChildren(
    ...data.labels.map((label, index) => {
      const row = document.createElement("tr");
      const monthCell = document.createElement("th");
      const completedCell = document.createElement("td");
      const overdueCell = document.createElement("td");
      const completedLink = document.createElement("a");
      const overdueLink = document.createElement("a");

      monthCell.scope = "row";
      monthCell.textContent = label;
      completedLink.textContent = Number(
        data.completed[index],
      ).toLocaleString();
      completedLink.href =
        `/calibration-completed-report.html?month=${data.months[index]}`;
      overdueLink.textContent = Number(data.overdue[index]).toLocaleString();
      overdueLink.href =
        `/calibration-overdue-report.html?month=${data.months[index]}`;
      completedCell.appendChild(completedLink);
      overdueCell.appendChild(overdueLink);
      row.append(monthCell, completedCell, overdueCell);
      return row;
    }),
  );
}

function renderChart(data) {
  const canvas = document.getElementById("calibrationChart");

  new Chart(canvas, {
    type: "line",
    data: {
      labels: data.labels,
      datasets: [
        {
          label: "Calibrations completed",
          data: data.completed,
          borderColor: "#1976d2",
          backgroundColor: "rgba(25, 118, 210, 0.12)",
          borderWidth: 3,
          pointRadius: 4,
          pointHoverRadius: 6,
          fill: false,
          tension: 0.25,
        },
        {
          label: "Overdue calibrations",
          data: data.overdue,
          borderColor: "#c62828",
          backgroundColor: "rgba(198, 40, 40, 0.12)",
          borderWidth: 3,
          pointRadius: 4,
          pointHoverRadius: 6,
          fill: false,
          tension: 0.25,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: "index",
        intersect: false,
      },
      plugins: {
        legend: {
          position: "top",
        },
        title: {
          display: true,
          text: "Active Device Calibrations - Last 12 Months",
        },
        tooltip: {
          callbacks: {
            label(context) {
              return `${context.dataset.label}: ${context.parsed.y}`;
            },
          },
        },
      },
      onClick(_event, elements) {
        if (elements.length === 0) return;

        const element = elements[0];
        const month = data.months[element.index];
        const report =
          element.datasetIndex === 0
            ? "calibration-completed-report.html"
            : "calibration-overdue-report.html";
        window.location.href = `/${report}?month=${month}`;
      },
      scales: {
        x: {
          title: {
            display: true,
            text: "Month",
          },
        },
        y: {
          beginAtZero: true,
          ticks: {
            precision: 0,
          },
          title: {
            display: true,
            text: "Calibration count",
          },
        },
      },
    },
  });
}
