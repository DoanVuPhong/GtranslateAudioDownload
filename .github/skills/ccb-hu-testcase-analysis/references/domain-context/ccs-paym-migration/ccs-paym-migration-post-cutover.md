# Domain Context — PAYM CCS Migration: Post-Cutover (PM_01 + Reporting + MO_07)

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [ccs-paym-migration-overview.md](ccs-paym-migration-overview.md) for shared concepts, invariants, and the full migration state model before reading this file.

---

## 1. Domain Overview

The Post-Migration phase encompasses activities that occur after MG_01 completes the network routing switch. It covers three areas:

**PM_01 — OCS Pre-Deregistration:**
A defined number of days after Migration Date, Hansen initiates pre-deregistration of the migrated subscriptions from OCS. This tells OCS that the subscriptions have been migrated and their charging should no longer be managed by OCS. In fix-forward mode, subscriptions with NC update errors are included — they are assumed to be resolved by the NC team.

**Reporting (RP_01 and RP_02):**
Delta extract reports are generated after each major migration step (PL_02, PL_04, MG_01, RB_03). These provide the migration team and stakeholders with a snapshot of change orders and migration status changes since the last extract.

**MO_07 — Migration Delay:**
Allows the migration team to reschedule a batch to a later date when the planned Migration Date needs to change. If OCS routing has already been activated for the batch, the routing effective date is also updated.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| PreDeregOCS | Status field on CCSMigrationStatus tracking OCS pre-deregistration: NULL → Sent → Complete / Error |
| OCS Pre-Deregistration Offset Days | Configuration property defining how many days after Migration Date PM_01 is triggered |
| RP_01 | Delta extract of change service orders from the current billing period — generated after each major migration step |
| RP_02 | Delta extract of migration status table changes since the last extract — generated after each major migration step |
| Delta Extract | Report containing only records added or changed since the previous extraction run |
| MO_07 Migration Delay | A rescheduling operation that updates the batch's Migration Date to a later date |
| Preload Reconciliation | A TM-driven validation process that occurs between PL_02/PL_04 completion and MG_01, comparing CCS preload data against DataMart and OCS data. May result in manual rollback of nominated subscriptions |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| PM_01 includes subscriptions with NC update errors | In fix-forward mode, subscriptions with UpdateNC = Error are assumed to be resolved by the NC team and are included in OCS pre-deregistration |
| PM_01 failure does not trigger rollback | By the time PM_01 runs, subscriptions are already migrated to CCS. A PM_01 failure creates an exception record but does not reverse migration |
| RP_01 and RP_02 are delta reports | Each report extract only includes records changed or created since the previous extraction — not full table dumps |
| MO_07 can only set a later date | The rescheduled date must be later than the current batch Migration Date |
| MO_07 requires PL_04 re-submission if OCS routing already activated | If OCS routing has been activated before MO_07 runs, a new PL_04 job is automatically submitted to reset the routing effective date |
| Preload Reconciliation result is manual | Reconciliation does not trigger automatic rollback; migration team manually marks subscriptions for rollback based on reconciliation findings |

---

## 4. Domain State Model

### PM_01 — Subscription State After Pre-Deregistration

| PM_01 Response | PreDeregOCS | MGStage |
|---|---|---|
| Success | → Complete | → OCSDereg (terminal state) |
| Failure | → Error | Unchanged |

### MO_07 — Batch State After Delay

| Scenario | MB.MGDate | OCSPreload Handling |
|----------|-----------|---------------------|
| OCS routing NOT yet activated | Updated to new date | No further action needed |
| OCS routing already activated (OCSPreload = Complete) | Updated to new date | PL_04 re-submitted to reset effective date |

### Reporting Trigger Points

| Trigger Event | Reports Generated |
|---------------|------------------|
| PL_02 response processed | RP_01 + RP_02 |
| PL_04 response processed | RP_01 + RP_02 |
| MG_01 response processed | RP_01 + RP_02 |
| RB_03 response processed | RP_01 + RP_02 |

---

## 5. Domain Interaction Flow (Conceptual)

### PM_01 — OCS Pre-Deregistration

```
Triggered: n days after Migration Date (OCS Pre-Deregistration Offset Days)

Eligible subscriptions:
  - UpdateNC = Complete OR Error (fix-forward subscriptions included)
  - PreDeregOCS = NULL

Hansen delivers pre-deregistration batch to OCS
PreDeregOCS = Sent; PreDeregOCSSentDate set
        │
        ▼
OCS Response:
  Success → PreDeregOCS = Complete; MGStage → OCSDereg (terminal)
  Failure → PreDeregOCS = Error; Exception record created in ME (no rollback)
```

### Reporting (RP_01 and RP_02)

```
Triggered after: PL_02, PL_04, MG_01, RB_03

RP_01 — Change Service Orders Delta:
  Includes SOs from current billing period not yet extracted:
    Deactivate Sub/Account, Treatment Bar, Activate, Upgrade,
    Change Bill Cycle, Cancel Upgrade, Change Tariff, Change Bundle,
    Change Sub Number, Port In, Top Up
  Delivered as encrypted delta file via MFT

RP_02 — Migration Status Delta:
  Includes all MS records changed or added since last extract
  Also includes MB Event Date and Migration Date
  Delivered as encrypted delta file via MFT
```

### MO_07 — Migration Delay

```
Input: Migration Batch ID + new delayed date

Validation:
  - Batch exists
  - MG_01 has not yet started for this batch
  - New date must be later than current MB.MGDate

Update:
  MB.MGDate → new delayed date

OCS Routing Re-activation (if OCS routing already activated):
  OCSPreloadSentDate is populated
  → PL_04 job re-submitted with new effective date (midnight on new MGDate)
```

### Preload Reconciliation

```
Occurs between PL_02/PL_04 completion and MG_01 (initiated by TM team)

Data sources compared:
  - CCS preload data (from CCS team)
  - DataMart subscription/allowance data (from Insight team)
  - Change orders extract (RP_01)
  - Migration Status extract (RP_02)

Outcome:
  - Migration team may decide to manually roll back nominated subscriptions
  - Manual rollback: MS RollBack = Y, RollbackReason = 'Reconciliation'
  - These subscriptions are then excluded from MG_01 and processed by RB_02b/RB_03
```

---

## 6. Domain Decision Rules

### PM_01 — Eligibility

- WHEN UpdateNC = Complete → subscription included in PM_01
- WHEN UpdateNC = Error (fix-forward) → subscription included in PM_01 (assumed NC team has resolved)
- WHEN UpdateNC = NULL or Validation failed → subscription not yet migrated; PM_01 does not apply

### PM_01 — No Rollback on Failure

- WHEN PM_01 fails → exception record created; no rollback triggered; the subscription remains on CCS; migration team investigates and retries

### MO_07 — Rescheduling Rules

- WHEN a migration batch is rescheduled → the migration date on the MB record is updated to the new date; the new date must be later than the current migration date
- WHEN OCS routing has already been activated (OCSPreloadSentDate is populated) → PL_04 is re-submitted to reset the OCS routing effective date to midnight on the new migration date
- WHEN MG_01 has already been triggered for the batch → MO_07 is not permitted

### Reporting — Content Scope

- RP_01 includes only SOs from the **current billing period** that have not been included in a previous extract
- RP_02 includes only MS and MB records that have **changed or been created since the last extract**

---

## 7. Error Conditions (Domain-Level)

### PM_01 Failures

| Condition | Business Outcome |
|-----------|-----------------|
| OCS pre-deregistration fails for a subscription | PreDeregOCS = Error; exception record created; no rollback applied (subscription already on CCS) |

### MO_07 Failures

| Condition | Business Outcome |
|-----------|-----------------|
| Rescheduled date is not later than current MGDate | MO_07 rejected |
| MG_01 has already started for the batch | MO_07 not permitted |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| PM_01 | Post-Migration Job — initiates OCS pre-deregistration for migrated subscriptions |
| PreDeregOCS | CCSMigrationStatus field: NULL → Sent → Complete / Error (tracking PM_01 progress) |
| OCS Pre-Deregistration Offset Days | Configuration — number of days after MGDate when PM_01 is triggered |
| OCSDereg | Terminal MGStage value set when PM_01 completes successfully |
| RP_01 | Delta extract of change service orders from the current billing period |
| RP_02 | Delta extract of migration status table records changed since last extract |
| Delta Extract | Report containing only new/changed records since the previous extraction run |
| MO_07 | Migration Delay — reschedules a batch to a later migration date |
| Preload Reconciliation | TM-driven cross-validation between CCS preload data and DataMart/OCS before Migration Date |
| MFT | Managed File Transfer — delivery mechanism for RP_01 and RP_02 report files |
