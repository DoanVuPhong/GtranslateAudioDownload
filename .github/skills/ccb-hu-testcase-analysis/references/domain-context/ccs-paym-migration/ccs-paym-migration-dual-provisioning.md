# Domain Context — PAYM CCS Migration: Dual Provisioning (PL_03/PR_01 + PL_04)

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [ccs-paym-migration-overview.md](ccs-paym-migration-overview.md) for shared concepts, invariants, and the full migration state model before reading this file.

---

## 1. Domain Overview

The Dual Provisioning phase bridges the gap between CCS preload completion and the NC migration date. It ensures that service orders raised after preload are reflected on CCS, and that in-flight orders during the migration window are applied to both OCS and CCS.

This phase comprises two related jobs:

**PL_03 / PR_01 — Queued Change Replay and Dual Provisioning (combined job):**
PL_03 is the initial run triggered by PL_02 completion. It replays all service orders raised since the Queue From HITransactionID watermark, applying them to CCS in order. This is a one-time catch-up to bring CCS in line with OCS.

PR_01 continues running periodically from PL_03 initial completion until MG_01 response is processed. It intercepts in-flight service orders and provisions them on both OCS and CCS simultaneously (dual provisioning), based on the subscription's provisioning timestamps.

**PL_04 — OCS Routing Activation:**
After PL_03 initial run completes, PL_04 signals OCS to activate migration routing for the affected subscriptions, effective from midnight on Migration Date. This instruction means that from MGDate, OCS will redirect all charging activity for these subscriptions to CCS.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| Queue From HITransactionID | The service order ID watermark set by PL_01; PL_03 starts replaying from the SO immediately after this ID |
| HUBBOTHDate | Timestamp set on the MS record when PL_03 initial run completes; records when dual provisioning began for the subscription. Does NOT mean the subscription's provisioning system property has been changed |
| Dual Provisioning | The period from PL_03 initial completion until MG_01 response is processed, during which in-flight service orders are applied to both OCS and CCS |
| Initial Run (PL_03) | The first execution of the combined job, triggered by PL_02 completion; replays all SOs since the Queue From HITransactionID watermark |
| Ongoing Periodic Runs (PR_01) | The recurring executions of the combined job after PL_03 completion; intercepts and dual-provisions new in-flight SOs |
| Queued Change | A service order raised between PL_01 file generation and PL_02 completion that has been provisioned on OCS but not yet applied to CCS |
| In-Flight Service Order | A service order in a pending or completed state during the dual provisioning period that needs to be provisioned on CCS as well as OCS |
| Failure Ratio | A configured threshold; when the PR_01 error rate exceeds this value, an alert notification is issued but processing continues |
| OCSPreload Status | Status field on CCSMigrationStatus; transitions NULL → Sent (PL_04) → Complete / Error (PL_04 response) |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| HUBBOTHDate does not indicate a provisioning system change | HUBBOTHDate records when queued changes were replayed; the subscription's provisioning system property remains OCS until HUBCCSDate is set by MG_01 |
| PL_04 effective date is always midnight on MGDate | OCS routing activation is always set to take effect at midnight on the scheduled Migration Date; this cannot differ per subscription |
| PL_03 initial run must complete before PL_04 is triggered | PL_04 is triggered only after all queued changes have been successfully applied to CCS |
| PR_01 failures trigger immediate OCS rollback | When a dual-provisioning failure occurs during PR_01, OCS rollback (RB_02a) is triggered without delay for all subscriptions of the affected customer |

---

## 4. Domain State Model

### Subscription State After PL_03 Initial Run

| MS Field | On Success | On Failure |
|---|---|---|
| QueuedChangesApplied | Complete | Error |
| HUBBOTHDate | Set (timestamp) | Not set |
| MGStage | → QueuedChanges | Unchanged |
| RollBack | Unchanged | → Y; RollbackReason = 'Queue order failed' |

### Subscription State During PR_01 (Ongoing Runs)

Provisioning routing is determined by the presence or absence of HUBBOTHDate and HUBCCSDate:

| HUBBOTHDate | HUBCCSDate | Provisioning Target |
|---|---|---|
| NULL | NULL | OCS only — subscription not yet in dual provisioning |
| Populated | NULL | OCS and CCS — dual provisioning active |
| Populated | Populated | CCS only — migration complete |

### Subscription State After PL_04

| PL_04 Response | OCSPreload | MGStage | Other |
|---|---|---|---|
| Success | → Complete | → OCSPreLoad | OCSPreloadSentDate + OCSPreloadRecvDate set |
| Failure | → Error | Unchanged | Customer: RollBack = Y; OCS rollback (RB_02a) triggered immediately |

---

## 5. Domain Interaction Flow (Conceptual)

### PL_03 — Initial Queued Change Replay

```
Triggered by: PL_02 completion
Pre-condition: CCSPreload = Complete; QueuedChangesApplied = NULL

For each subscription with CCSPreload = Complete:
        │
        ▼
[Identify Queued Changes]
  SOs raised since Queue From HITransactionID watermark:
  - Completed change SOs
  - Pending change SOs
  - Pending SOs cancelled since the watermark
        │
        ▼
[Replay on CCS — in chronological order]
  Each queued change is applied to CCS using the same provisioning rules as for a live order

  All CCS calls succeed for customer:
    → QueuedChangesApplied = Complete
    → HUBBOTHDate = set
    → MGStage → QueuedChanges
    → Queue From HITransactionID updated to latest processed SO

  Any CCS call fails for customer:
    → QueuedChangesApplied = Error
    → Customer: RollBack = Y, RollbackReason = 'Queue order failed'
    → Exception record created; RB_02a triggered immediately
        │
        ▼
PL_04 triggered (for subscriptions where QueuedChangesApplied = Complete)
```

### PR_01 — Ongoing Dual Provisioning (Periodic)

```
Runs periodically from PL_03 completion until MG_01 response

For each in-flight SO raised since Queue From HITransactionID:
        │
        ▼
[Determine Provisioning Target]
  HUBBOTHDate = NULL → OCS only (not in dual provisioning yet)
  HUBBOTHDate set, HUBCCSDate = NULL → OCS AND CCS
  HUBCCSDate set → CCS only
        │
        ▼
[Provision on Target System(s)]
  Supported SO types:
    Change Permitted Bundle, Add/Remove Sweetener, Add/Change Family Perk,
    Change Safety Buffer, Add Bonus, Add One Off,
    Change Tariff, Upgrade Tariff, Cancel Upgrade,
    Change Subscription Number, Port In,
    Deactivate Subscription, Deactivate Account,
    Add Treatment Bar, Remove Treatment Bar, Change Bill Cycle

  Success: Queue From HITransactionID updated for the subscription

  Failure → Customer: RollBack = Y, RollbackReason = 'BAU order failed'
          → RB_02a triggered immediately
          → Exception record created

Special cases:
  Deactivation before initial PL_03 run:
    → Subscription marked RollBack = Y, RollbackReason = 'Deactivation'
    → Handled by PR_02 instead

  Cancellations during dual provisioning window:
    → Provisioned on CCS regardless of when the original SO was raised

  Error rate exceeds Failure Ratio threshold:
    → Alert notification issued; processing continues for remaining subscriptions
```

### PL_04 — OCS Routing Activation

```
Triggered by: PL_03 initial run completion
Pre-condition: QueuedChangesApplied = Complete; OCSPreload = NULL

Hansen instructs OCS to activate migration routing:
  Effective date: midnight on MGDate
  Scope: all subscriptions in the batch with QueuedChangesApplied = Complete

OCSPreload = Sent; OCSPreloadSentDate set

OCS Response:
  Success → OCSPreload = Complete; OCSPreloadRecvDate set; MGStage → OCSPreLoad
  Failure → OCSPreload = Error; Customer: RollBack = Y, RollbackReason = 'OCS redirect failed'
          → RB_02a triggered immediately for all affected customers

Reporting (RP_01, RP_02) triggered after PL_04 response
Processing summary notification issued
```

---

## 6. Domain Decision Rules

### PL_03 — Change Replay Order

- WHEN replaying queued changes → SOs are applied in chronological order (by SO creation date)
- WHEN a cancelled SO was pending at the time of PL_01 → the cancellation is also replayed

### PR_01 — Provisioning Routing Rules

- WHEN HUBBOTHDate = NULL on a subscription → that subscription is not in dual provisioning; its SOs are provisioned on OCS only
- WHEN HUBBOTHDate is set AND HUBCCSDate = NULL → dual provisioning active; SOs provisioned on both OCS and CCS
- WHEN HUBCCSDate is set → migration complete; SOs provisioned on CCS only

### PR_01 — Failure Handling

- WHEN a CCS provisioning call fails for any subscription of a customer during dual provisioning → all subscriptions for that customer are marked for rollback; OCS rollback (RB_02a) triggered immediately; no further dual-provisioning attempts for that customer
- WHEN a subscription is deactivated before the initial PL_03 run → it is excluded from PL_03 replay; handled by PR_02 (deactivation using the CCS-designated NC endpoint)

### PR_01 — Failure Ratio Alert

- WHEN the proportion of PR_01 errors in a run exceeds the configured Failure Ratio threshold → an alert notification is issued; processing continues for the remaining subscriptions in that run

### PL_04 — Effective Date Rule

- OCS routing activation is always effective from midnight on MGDate — this is determined by the batch's Migration Date and is not configurable per subscription

---

## 7. Error Conditions (Domain-Level)

### PL_03 — Queued Change Replay Failure

| Condition | Business Outcome |
|-----------|-----------------|
| A queued change cannot be applied to CCS during initial replay | All subscriptions for that customer marked for rollback; OCS rollback (RB_02a) triggered immediately; exception record created |
| Subscription deactivated before initial PL_03 run | Subscription marked for rollback (RollbackReason = 'Deactivation'); deactivation handled by PR_02 |

### PR_01 — Dual Provisioning Failure

| Condition | Business Outcome |
|-----------|-----------------|
| A BAU service order fails CCS provisioning during dual-provisioning period | All subscriptions for that customer marked for rollback; OCS rollback (RB_02a) triggered immediately; exception record created |
| Error rate exceeds Failure Ratio threshold | Alert notification issued; processing continues for remaining subscriptions in the run |

### PL_04 — OCS Routing Activation Failure

| Condition | Business Outcome |
|-----------|-----------------|
| OCS does not confirm migration routing activation | OCSPreload = Error; all subscriptions for that customer marked for rollback; OCS rollback (RB_02a) triggered immediately; exception record created |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| PL_03 (PR_01) | Combined queued change replay + dual provisioning job — PL_03 is the initial run, PR_01 is the recurring run |
| PL_04 | OCS Routing Activation — signals OCS to redirect charging to CCS from midnight on MGDate |
| Queue From HITransactionID | Last SO ID at PL_01 time — marks the starting point for PL_03 change replay |
| HUBBOTHDate | Timestamp set when PL_03 initial run completes — records start of dual provisioning; does NOT change provisioning system property |
| HUBCCSDate | Timestamp set by MG_01 — records when subscription provisioning system property changed to CCS |
| Dual Provisioning | Period between PL_03 initial completion and MG_01 response where in-flight SOs go to both OCS and CCS |
| QueuedChangesApplied | MS field: NULL → Complete / Error after PL_03 initial run |
| OCSPreload | Status field on MS for PL_04: NULL → Sent → Complete / Error |
| OCSPreloadSentDate | Timestamp set when PL_04 delivers OCS routing instruction |
| OCSPreloadRecvDate | Timestamp set when OCS confirms routing activation |
| Failure Ratio | Configured threshold — when PR_01 error rate exceeds this value, an alert notification is issued |
| Initial Run | The first execution of PL_03/PR_01 — replays queued changes |
| Ongoing Periodic Run | Subsequent executions of PR_01 — applies dual provisioning for in-flight SOs |
| Queued Change | SO raised after PL_01 file generation; captured by Queue From HITransactionID; replayed by PL_03 on CCS |
| RB_02a | OCS routing reset triggered automatically on PL_04 or PR_01 failure |
