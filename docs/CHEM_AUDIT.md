# Chem Audit

## Purpose

The Chem Audit compares configured chem-film and passivation operations from the
ERP with saved special-process records. It identifies whether each operation has
an exact matching process record, a legacy record, a wrong form, or no record.

## Access

- Page: `/chem-audit.html`
- API: `GET /chem-audit?month=YYYY-MM`
- Navigation: Special Process Records -> Chem Audit

## Report Scope

The report audits completed ERP operations in the selected calendar month using
`DATE_COMPLETED` from `JOB_OPERATIONS` and `JOB_HIST_OPS`.

| ERP operation | Specification                 | Required form |
| ------------- | ----------------------------- | ------------ |
| `PASSM2`      | AMS 2700 Method 2 Citric Acid Passivation | `9440-01` |
| `FT1C1A`      | MIL-DTL-5541 Type I Class 1A | `9450-11` |
| `FT1C3`       | MIL-DTL-5541 Type I Class 3 | `9450-13c` |
| `FT1C3A`      | MIL-DTL-5541 Type I Class 3A / Gold | `9450-17` |
| `FT2C1A`      | MIL-DTL-5541 Type II Class 1A | `9450-21`    |
| `FT2C3`       | MIL-DTL-5541 Type II Class 3   | `9450-23`    |

The earlier “Xhwm Fila Type II” wording was a typo and refers to these FT
operation codes.

## Audit Results

- **Matched**: A saved record matches the operation code, sequence, and
  required form definition.
- **Legacy work-order**: A correct-form record exists for the work order but
  was saved before ERP operation linkage was added.
- **Wrong Form**: Records exist for the exact operation, but none uses the
  required form.
- **Missing**: No applicable saved special-process record exists.

New records use the exact key:

```text
work order job + suffix + ERP operation code + ERP operation sequence
```

This permits multiple Type II operations on the same work order without one
record replacing another.

## Operator Workflow

1. Select year and month.
2. Run the audit.
3. Filter to exceptions when reviewing gaps.
4. Use the linked record ID to inspect a matching record.
5. Export the current filtered rows as CSV when a file copy is needed.

The page allows the latest 12 months, including the current month. It does not contact the
ERP report endpoint automatically; data loading begins only after **Run Audit**
is selected.

When entering a Type II special-process form:

1. Enter the work order.
2. Click Search.
3. Select the applicable ERP operation and sequence.
4. Complete and save the process form.

When multiple matching operations exist, the sequence must be selected manually.
When only one matching operation exists, it is selected automatically.

## Legacy Records

Records created before operation linkage have null
`ERP_OPERATION_CODE` and `ERP_OPERATION_SEQ` values. They remain visible as
legacy work-order matches so existing history is not incorrectly reported as
missing.

To convert a legacy record to an exact match, reopen it from Special Process
Records, select the ERP operation, and save it again.

## Database Changes

The Chem Audit uses two nullable columns on `SPECIAL_PROCESS_FORM`:

- `ERP_OPERATION_CODE`
- `ERP_OPERATION_SEQ`

It also uses the unique index `UQ_SPECIAL_PROCESS_OPERATION` on:

- `WORK_ORDER_JOB`
- `WORK_ORDER_SUFFIX`
- `ERP_OPERATION_CODE`
- `ERP_OPERATION_SEQ`

Deployment migration:

```text
sql/migrate_special_process_add_erp_operation.sql
```

The migration was applied to the configured `quality` database on December 15,
2026.

## Technical Files

- `public/chem-audit.html`
- `public/js/chem-audit.mjs`
- `public/css/chem-audit.css`
- `routes/chem-audit.js`
- `routes/operation-jobs-report.vbs`
- `routes/special-process-data.js`
- `public/special-process-form.html`
- `public/js/special-process-form.mjs`
- `sql/migrate_special_process_add_erp_operation.sql`
- `tests/chem-audit.test.cjs`

## Known Limitation

Legacy records are matched at work-order and form-class level because they do
not contain an ERP operation sequence. New records provide the one-record-per-
operation assurance intended for the audit.
