# Domain Context — PAYM CCS Migration: Identify & Prepare (IP_01)

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [ccs-paym-migration-overview.md](ccs-paym-migration-overview.md) for shared concepts, invariants, and the full migration state model before reading this file.

---

## 1. Domain Overview

IP_01 (Identify & Prepare) is the first job in the PAYM CCS Migration lifecycle. It identifies which subscriptions are eligible for migration, validates the cohort, and creates the migration tracking records (CCSMigrationBatch and CCSMigrationStatus) that govern all subsequent jobs.

IP_01 operates in two distinct modes:

- **File-Based:** A cohort file delivered via the A2A interface is parsed and validated. The file defines exactly which customers to migrate and on which date. This mode is operator-initiated.
- **Calendar-Based:** A daily job evaluates billing cycle schedules and automatically identifies eligible customers. No input file is required. This mode is system-initiated based on the PAYMDAYSBEFOREBILLRUN offset from the next bill run event date.

Both modes produce the same output: CCSMigrationBatch and CCSMigrationStatus records, with eligible subscriptions assigned MGStage = Identify&Prepare, ready for PL_01 to proceed.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| Cohort File | A pipe-separated values file delivered via A2A Interface containing a header (cohort type, migration date, record count) and detail records (one customer number per row) |
| File-Based Mode | IP_01 triggered by an operator-delivered cohort file; processes exactly the customers listed in the file |
| Calendar-Based Mode | IP_01 triggered daily by evaluating bill run calendar schedules; automatically selects all eligible OCS customers in qualifying billing groups |
| Billing Group | A grouping of customer accounts that share the same bill run calendar; calendar-based migration processes one billing group at a time |
| Hybrid Billing Group | A billing group with BGTYPE = Hybrid; excluded from calendar-based cohort selection at all times |
| PAYMDAYSBEFOREBILLRUN | Configuration property (negative integer) defining how many days before the bill run event date the calendar-based IP_01 job runs |
| PAYMMIGBATCHSIZE | Configuration property defining the maximum number of PAYM subscriptions per calendar-based batch; when the next customer's subscriptions would exceed this limit, that customer is deferred to a new batch |
| CCSVALBG | Configuration property controlling whether billing group validation is enforced during file-based IP_01 |
| Stop Migration | Configuration property that, when active, prevents IP_01 from accepting new cohorts (and all preload jobs from executing) |
| CCSMigrationBatch (MB) | Batch-level record created or updated by IP_01; tracks migration date, cohort type, and subscription count |
| CCSMigrationStatus (MS) | Per-subscription record created by IP_01; tracks MGStage, preload statuses, rollback flags, and provisioning milestones |
| CCSSUBID | CCS subscription identifier — derived from the subscription key at IP_01 time and stored on the MS record |
| Standalone CCA Subscription | A CCA subscription without an associated PAYM subscription; excluded from migration in both modes |
| Pending Deactivation SO | A pending Deactivate Subscription or Deactivate Account service order; such subscriptions are included in the migration cohort and handled later by PL_03 (PR_01) or PR_02 |
| Error Extract | A file generated at end of file-based IP_01 listing customers excluded due to record validation failures |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Per-customer atomicity during selection | If any subscription of a customer fails selection rules, all subscriptions for that customer are excluded. Other customers in the same cohort continue normally |
| CCSSUBID is set at IP_01 time only | Once set, CCSSUBID does not change through the migration lifecycle |
| File-based mode is exact — calendar-based is computed | File-based IP_01 processes exactly the customers in the file. Calendar-based evaluates all eligible customers at the time the job runs |
| Calendar-based IP_01 never includes hybrid billing groups | Hybrid billing groups are permanently excluded regardless of subscription eligibility |
| Calendar-based batch respects customer boundaries | A customer's subscriptions are never split across batches; if adding the next customer would exceed PAYMMIGBATCHSIZE, the entire customer is deferred to a new batch |
| Existing batch check applies to both modes | If a batch already exists for the same MGDate and cohort type (file-based) or billing cycle (calendar-based), the behavior depends on whether PL_01 has already started |

---

## 4. Domain State Model

### Subscription State After IP_01

| MS Field | Value Set By IP_01 | Meaning |
|---|---|---|
| MGStage | Identify&Prepare | Subscription loaded, ready for PL_01 |
| CCSSUBID | Set | CCS subscription identifier assigned |
| CCSPreload | NULL | PL_01 not yet started |
| OCSPreload | NULL | PL_04 not yet started |
| UpdateNC | NULL | MG_01 not yet started |
| PreDeregOCS | NULL | PM_01 not yet started |
| RollBack | NULL (or cleared for retry) | Not in rollback state |

### Batch State After IP_01

| MB Field | Value | Meaning |
|---|---|---|
| MGDate | Set from file header or calendar | Migration date for this batch |
| CohortType | PAYM | All file-based cohorts are PAYM |
| SubCount | Count of valid subscriptions loaded | Updated when subscriptions are added |

### Calendar-Based Existing Batch State Transitions

| Scenario | IP_01 Behavior | PL_01 Impact |
|----------|---------------|-------------|
| No batch for this billing cycle | New MB created; MS records created | PL_01 scheduled |
| Batch exists, PL_01 not yet started | MS data reloaded into existing batch; SubCount recalculated | PL_01 paused during reload, then resumed |
| Batch exists, PL_01 already started | IP_01 does not reload | PL_01 continues without interruption |

---

## 5. Domain Interaction Flow (Conceptual)

### File-Based Mode

```
Cohort File delivered via A2A Interface
        │
        ▼
[Structure Validation]
  File prefix, delimiter, header record type/field count,
  detail record type, numeric customer number
        │
  Structure error → File rejected (no notification, no batch)
        │
  Structure valid
        ▼
[Business Rule Validation]
  Migration date format, date is future, record count match,
  header present, no empty customer number,
  billing group (when CCSVALBG active)
        │
  Business rule fail → Entire file rejected + rejection notification sent
        │
  Business rules pass
        ▼
[Existing Batch Check]
  Batch for same MGDate + CohortType exists? → Add subscriptions, update SubCount
  No batch? → Create new CCSMigrationBatch
        │
        ▼
[Subscription Selection — per customer]
  For each customer:
    Include: active OCS subs + rollback-retry subs + pending-deactivation subs
    Exclude: non-OCS, already-in-migration (not rollback), standalone CCA
    Atomic: any exclusion → all subs for that customer excluded → written to error extract
        │
        ▼
[MS Record Creation]
  CCSSUBID assigned; MGStage = Identify&Prepare; all status fields = NULL
        │
        ▼
[Load Result Notification Sent]
PL_01 Scheduled
```

### Calendar-Based Mode

```
Daily job evaluates:
  BillRunCalendar EventDate + PAYMDAYSBEFOREBILLRUN = today?
        │
  No match → job completes, no batch created
        │
  Match found (one or more billing groups)
        ▼
[Per Billing Group]
  Is this a hybrid group? → Skip
        │
  Is there an existing batch for this billing cycle?
    - PL_01 started → Skip (migration in progress)
    - PL_01 not started → Reload subscription data (pause/resume PL_01)
    - No batch → Create new CCSMigrationBatch; schedule PL_01
        │
        ▼
[Subscription Selection]
  Include: active OCS subs, not in MS (or RollBack = Y)
  Exclude: active CCS subs on account (entire customer skipped)
           subs in MS with RollBack ≠ Y (entire customer skipped)
           not-yet-activated subs
           standalone CCA subs
           hybrid billing group customers
  Atomic: any exclusion → all subs for that customer excluded
        │
        ▼
[Batch Size Enforcement]
  WHEN adding next customer would exceed PAYMMIGBATCHSIZE
  → Customer deferred to a new batch (never split mid-customer)
        │
        ▼
[MS Record Creation]
  CCSSUBID assigned (if not already set); MGStage = Identify&Prepare
PL_01 Scheduled per CCSMigrationRunbook
```

---

## 6. Domain Decision Rules

### File Validation — Structure Errors (No Notification Sent)

| Condition | Outcome |
|-----------|---------|
| File does not start with the expected cohort file naming prefix | File rejected; no batch created |
| File does not use pipe `\|` as delimiter | File rejected; no batch created |
| Header record does not start with the expected record type OR has wrong field count | File rejected; no batch created |
| Detail record does not start with the expected record type OR customer number is non-numeric | File rejected; no batch created |

### File Validation — Business Rule Rejections (Rejection Notification Sent)

| Condition | Outcome |
|-----------|---------|
| Migration date in header is not a valid date format | Entire file rejected; rejection notification sent |
| Migration date is today or in the past | Entire file rejected; rejection notification sent |
| Header record count does not match actual count of detail records | Entire file rejected; rejection notification sent |
| File has no header record | Entire file rejected; rejection notification sent |
| Detail record has empty customer number | Entire file rejected; rejection notification sent |
| CCSVALBG active AND customers belong to different billing groups | Entire file rejected; rejection notification sent |
| CCSVALBG active AND migration date does not match a future calendar event date for the billing group | Entire file rejected; rejection notification sent |

> **Existing batch is not a rejection:** When a batch already exists for the same MGDate and CohortType, new subscriptions are added and SubCount is updated. The batch date is not changed.

> **CCSVALBG inactive:** Billing group validation is skipped. A file containing customers from mixed billing groups is accepted.

### Subscription Selection Rules (Both Modes)

| Rule | Eligible | Excluded |
|------|----------|---------|
| Provisioning system | Active OCS provisioning | Non-OCS provisioning — entire customer excluded |
| Existing migration record | Not in MS, OR in MS with RollBack active | In MS with RollBack not active — entire customer skipped |
| Subscription type | Standard MPN subscription | Standalone CCA — excluded |
| Activation status (calendar-based) | Active subscription | Not-yet-activated (completeflg = N) — excluded |
| Billing group type (calendar-based) | Non-hybrid billing group | Hybrid group customer — entire customer excluded |
| Account CCS subscriptions (calendar-based) | No active CCS subs on account | Account has at least one active CCS sub — entire customer excluded |
| Pending Deactivate Subscription/Account SO | Included — handled later by PL_03 (PR_01) or PR_02 | — |

### Calendar-Based Batch Size

- WHEN loading subscriptions into a batch AND the next customer's subscriptions would push the total over PAYMMIGBATCHSIZE → that customer is deferred to a new batch
- Customers are never partially loaded — all subscriptions of a customer are always in the same batch

### Stop Migration

- WHEN Stop Migration is active → IP_01 does not process new cohorts; PL_01 through PL_04 do not execute

---

## 7. Error Conditions (Domain-Level)

### File Rejection — Structure Errors

| Condition | Business Outcome |
|-----------|-----------------|
| File prefix invalid | File rejected; job records parsing error; no batch created; no notification |
| Wrong delimiter | File rejected; no batch created; no notification |
| Invalid header record type or field count | File rejected; no batch created; no notification |
| Invalid detail record type or non-numeric customer number | File rejected; no batch created; no notification |

### File Rejection — Business Rule Violations

| Condition | Business Outcome |
|-----------|-----------------|
| Migration date is not a valid future date | Entire file rejected; rejection notification sent with reason |
| Record count mismatch | Entire file rejected; rejection notification sent |
| No header record | Entire file rejected; rejection notification sent |
| Empty customer number | Entire file rejected; rejection notification sent |
| Mixed billing groups, CCSVALBG active | Entire file rejected; rejection notification sent |
| No matching future calendar event, CCSVALBG active | Entire file rejected; rejection notification sent |

### Subscription Exclusion

| Condition | Business Outcome |
|-----------|-----------------|
| Customer has a subscription on a non-OCS provisioning system | All subscriptions for that customer excluded; customer written to error extract; other customers continue |
| Subscription already has an active migration record (RollBack not active) | All subscriptions for that customer excluded |
| Standalone CCA subscription | Subscription excluded |
| Not-yet-activated subscription (calendar-based) | Subscription excluded; if all subs for customer excluded, customer is not loaded |
| Account has an active CCS subscription (calendar-based) | Entire customer excluded |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| IP_01 | Identify & Prepare — the first migration job; validates the cohort and creates migration tracking records |
| File-Based Mode | IP_01 mode where cohort is defined by an operator-delivered pipe-separated file |
| Calendar-Based Mode | IP_01 mode where system automatically identifies eligible customers based on bill run calendar offset |
| Cohort File | Pipe-separated values input file: header row (cohort type, migration date, record count) + detail rows (customer numbers) |
| A2A Interface | File ingestion component; picks up cohort files matching the expected naming pattern |
| CCSMigrationBatch (MB) | Batch-level migration record: tracks migration date, cohort type, subscription count |
| CCSMigrationStatus (MS) | Per-subscription migration tracking record |
| CCSSUBID | CCS subscription identifier — derived from subscription key at IP_01 time |
| MGStage | Migration stage field on MS — set to Identify&Prepare after IP_01 |
| Billing Group | Group of accounts sharing the same bill run calendar |
| Hybrid Billing Group | Billing group excluded from calendar-based migration |
| PAYMMIGBATCHSIZE | Max PAYM subscriptions per calendar-based batch — exceeded customers deferred to new batch |
| PAYMDAYSBEFOREBILLRUN | Negative integer offset — determines when calendar-based IP_01 runs relative to bill run event date |
| CCSVALBG | Property controlling whether billing group validation is enforced in file-based mode |
| Stop Migration | Property that blocks IP_01 and all preload jobs when active |
| Pending Deactivation SO | A pending Deactivate Subscription or Account SO — included in cohort, handled later |
| Standalone CCA Subscription | CCA subscription without an associated PAYM subscription — always excluded |
| Error Extract | File generated at end of file-based IP_01 listing excluded customers and their reasons |
| RollBack | Flag on MS indicating the subscription is excluded from migration due to a prior failure |
| SubCount | Count of subscriptions in a batch on the MB record — updated each time subscriptions are loaded or added |
