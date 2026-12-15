const assert = require("node:assert/strict");
const test = require("node:test");

const {
  getMonthWindow,
  isPreviousTwelveMonthsIncludingCurrent,
  normalizeErpRows,
  createAuditRows,
} = require("../routes/chem-audit.js")._test;

test("chem audit maps a month to the ERP YYMMDD window", () => {
  assert.deepEqual(getMonthWindow("2026-12"), {
    month: "2026-12",
    startDateYY: "261201",
    endDateExclusiveYY: "270101",
  });
});

test("chem audit rejects an invalid month", () => {
  assert.throws(() => getMonthWindow("2026-13"), /YYYY-MM/);
});

test("chem audit limits requests to the latest 12 months", () => {
  const now = new Date(2026, 11, 15);

  assert.equal(isPreviousTwelveMonthsIncludingCurrent("2026-12", now), true);
  assert.equal(isPreviousTwelveMonthsIncludingCurrent("2026-01", now), true);
  assert.equal(isPreviousTwelveMonthsIncludingCurrent("2025-12", now), false);
  assert.equal(isPreviousTwelveMonthsIncludingCurrent("2027-01", now), false);
});

test("chem audit preserves legacy work-order matches", () => {
  const erpRows = normalizeErpRows([
    {
      JOB: "123456",
      SUFFIX: "001",
      SEQ: "1200",
      OPERATION: "FT2C1A",
      DATE_COMPLETED: "261215",
      PART: "ABC",
      UNITS_COMPLETE: "4",
    },
  ]);
  const rows = createAuditRows(erpRows, [
    {
      WORK_ORDER_JOB: "123456",
      WORK_ORDER_SUFFIX: "001",
      FORM_DEFINITION_ID: "9450-21",
      FORM_INSTANCE_ID: "9450-21-1",
      FORM_LABEL: "Chem Film Type II Class 1 Clear",
      UPDATED_AT: "2026-12-15 09:00:00",
    },
  ]);

  assert.equal(rows[0].auditStatus, "MATCHED");
  assert.equal(rows[0].matchType, "LEGACY_WORK_ORDER");
  assert.equal(rows[0].recordId, "9450-21-1");
});

test("chem audit prefers an exact ERP operation and sequence", () => {
  const erpRows = normalizeErpRows([
    {
      JOB: "123456",
      SUFFIX: "001",
      SEQ: "1200",
      OPERATION: "FT2C1A",
      DATE_COMPLETED: "261215",
    },
  ]);
  const rows = createAuditRows(erpRows, [
    {
      WORK_ORDER_JOB: "123456",
      WORK_ORDER_SUFFIX: "001",
      FORM_DEFINITION_ID: "9450-21",
      FORM_INSTANCE_ID: "9450-21-exact",
      ERP_OPERATION_CODE: "FT2C1A",
      ERP_OPERATION_SEQ: "1200",
      UPDATED_AT: "2026-12-15 09:00:00",
    },
    {
      WORK_ORDER_JOB: "123456",
      WORK_ORDER_SUFFIX: "001",
      FORM_DEFINITION_ID: "9450-21",
      FORM_INSTANCE_ID: "9450-21-legacy",
      UPDATED_AT: "2026-12-16 09:00:00",
    },
  ]);

  assert.equal(rows[0].auditStatus, "MATCHED");
  assert.equal(rows[0].matchType, "EXACT_OPERATION");
  assert.equal(rows[0].recordId, "9450-21-exact");
});

test("chem audit maps citric passivation to form 9440-01", () => {
  const erpRows = normalizeErpRows([
    {
      JOB: "122559",
      SUFFIX: "001",
      SEQ: "001200",
      OPERATION: "PASSM2",
      DATE_COMPLETED: "260821",
    },
  ]);
  const rows = createAuditRows(erpRows, [
    {
      WORK_ORDER_JOB: "122559",
      WORK_ORDER_SUFFIX: "001",
      FORM_DEFINITION_ID: "9440-03",
      FORM_INSTANCE_ID: "9440-03-wrong",
      UPDATED_AT: "2026-08-21 09:00:00",
    },
  ]);

  assert.equal(erpRows[0].expectedFormDefinitionId, "9440-01");
  assert.equal(rows[0].auditStatus, "WRONG_FORM");
});

test("chem audit maps Type I operation classes to their forms", () => {
  const erpRows = normalizeErpRows([
    {
      JOB: "100001",
      SUFFIX: "001",
      SEQ: "001000",
      OPERATION: "FT1C1A",
      DATE_COMPLETED: "260821",
    },
    {
      JOB: "100002",
      SUFFIX: "001",
      SEQ: "001000",
      OPERATION: "FT1C3",
      DATE_COMPLETED: "260821",
    },
    {
      JOB: "100003",
      SUFFIX: "001",
      SEQ: "001000",
      OPERATION: "FT1C3A",
      DATE_COMPLETED: "260821",
    },
  ]);

  assert.deepEqual(
    erpRows.map((row) => row.expectedFormDefinitionId),
    ["9450-11", "9450-13c", "9450-17"],
  );
});

test("chem audit distinguishes a wrong form from a missing record", () => {
  const erpRows = normalizeErpRows([
    {
      JOB: "123456",
      SUFFIX: "001",
      SEQ: "1200",
      OPERATION: "FT2C3",
      DATE_COMPLETED: "20261215",
    },
  ]);

  const wrongForm = createAuditRows(erpRows, [
    {
      WORK_ORDER_JOB: "123456",
      WORK_ORDER_SUFFIX: "001",
      FORM_DEFINITION_ID: "9450-21",
      UPDATED_AT: "2026-12-15 09:00:00",
    },
  ]);
  const missing = createAuditRows(erpRows, []);

  assert.equal(wrongForm[0].auditStatus, "WRONG_FORM");
  assert.equal(missing[0].auditStatus, "MISSING");
});
