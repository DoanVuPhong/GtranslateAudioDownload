# Domain Context — CCS EDR Control File Reconciliation

> **Intent:**
> This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> Stories covered: BL_12

---

## 1. Domain Overview

The Control File Reconciliation domain governs the process of verifying that CCS EDR files received by Hansen are complete and match the expected record counts supplied by Tesco Mobile/CCS via companion Control files.

For every Usage EDR file and every Object EDR file, a corresponding Control file should also be received. The reconciliation process cross-checks file receipt and record counts, and produces a CSV report summarising any discrepancies.

Control file reconciliation is a monitoring and validation function. It does not block EDR processing — EDR files are processed regardless of whether the matching Control file has been received.

---

## 2. File Pairing — EDR Files and Control Files

| EDR File | Corresponding Control File |
|----------|---------------------------|
| `TM_SD11_Usage_EDR_20260312112658_000001.JSONL` | `CTRL_SD11_Usage_EDR_20260312112658_000001.JSON` |
| `TM_SD11_Object_EDR_20260312112710_000001.JSONL` | `CTRL_SD11_Object_EDR_20260312112710_000001.JSON` |

**Naming convention:**
- Control file prefix: `CTRL_` followed by exactly the same base name as the paired EDR file, with `.JSON` extension instead of `.JSONL`
- Control files are NOT encrypted
- Control files are in standard JSON format (not JSONL)

Any Control files received that do NOT match the expected format/name for either Usage EDRs or Object EDRs are discarded.

---

## 3. Control File Content

Each Control file contains at minimum:

| Field | Description |
|-------|------------|
| `outputDataFileName` | Name of the associated EDR file (e.g. `TM_SD11_Usage_EDR_20260312112658_000001.JSONL`) |
| `outputRecordCount` | Number of records in the associated EDR file |

> The exact structure of the Control file format may change in future. It is assumed that the file will always contain at least `outputDataFileName` and `outputRecordCount`.

When a Control file is received, HUB parses it and stores the `outputDataFileName` and `outputRecordCount` values for later use in the reconciliation process.

---

## 4. Reconciliation Process

### Trigger and Frequency

- A dedicated batch process performs reconciliation
- Expected execution frequency: at least once per day (exact schedule TBC)

### Reconciliation Window

The reconciliation process operates over a rolling window:
- **Includes:** EDR files and Control files received since the previous reconciliation run
- **Excludes:** Files received within the last X minutes (where X = system property `EDR Reconciliation Delay (Minutes)`)

The delay prevents false alarms where, for example, an EDR file and its Control file arrive within seconds of each other but the reconciliation run starts between the two arrivals.

### Reconciliation Checks

For each Control file received in the window:
1. Confirm that the associated EDR file (identified by `outputDataFileName`) has been received by Hansen
2. Confirm that the number of records in the received EDR file matches `outputRecordCount`

For each EDR file received in the window:
3. Confirm that the corresponding Control file has been received

---

## 5. Reconciliation Output — CSV Report

A CSV report file is created at the end of each reconciliation run. It includes a summary and a list of specific problem files.

**Report structure:**

```
Number of Usage EDR files expected = n
Number of Usage EDR files received = n
Number of Usage EDR files with incorrect record count = n
Number of Usage EDR files with missing Control file = n

Number of Object EDR files expected = n
Number of Object EDR files received = n
Number of Object EDR files with incorrect record count = n
Number of Object EDR files with missing Control file = n

Usage EDR files not received:
  <outputDataFileName from Control file>

Usage EDR files with incorrect record count:
  <outputDataFileName from Control file>

Object EDR files not received:
  <outputDataFileName from Control file>

Object EDR files with incorrect record count:
  <outputDataFileName from Control file>

Usage EDR files with missing Control file:
  <Usage EDR filename>

Object EDR files with missing Control file:
  <Object EDR filename>
```

---

## 6. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Control files do NOT block EDR processing | EDR files are processed regardless of whether the Control file arrives |
| Control files are unencrypted | Only the EDR files themselves (JSONL) are GPG-encrypted |
| One Control file per EDR file | The pairing is 1:1 based on filename; no bulk or combined control files |
| `EDR Reconciliation Delay (Minutes)` property prevents false mismatches | Recently received files within the delay window are excluded from reconciliation |
| Unmatched Control files (no corresponding EDR) are reported | They appear in the "EDR files not received" section of the CSV report |
| Unmatched EDR files (no corresponding Control) are reported | They appear in the "missing Control file" section of the CSV report |
