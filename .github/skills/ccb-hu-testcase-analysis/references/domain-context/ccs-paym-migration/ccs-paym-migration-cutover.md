# Domain Context — PAYM CCS Migration: Cutover (MG_01)

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [ccs-paym-migration-overview.md](ccs-paym-migration-overview.md) for shared concepts, invariants, and the full migration state model before reading this file.

---

## 1. Domain Overview

MG_01 (the Migration Job) is the pivotal step in the migration lifecycle. It delivers a batch migration instruction to Netcracker (NC) on the scheduled Migration Date, instructing the network to switch each subscription's routing from OCS to CCS. MG_01 operates in fix-forward mode: once the batch is delivered, all subscriptions advance to CCS provisioning regardless of the individual NC response status.

MG_01 produces two key outcomes:
1. **Network routing updated:** NC and its downstream systems (Nokia UDB, SMSCM, PCRF) route the subscription's traffic via CCS.
2. **Provisioning system updated:** The subscription's provisioning system property in Hansen is changed to CCS (HUBCCSDate set). When all active subscriptions for a customer are on CCS, the customer-level provisioning system is also updated.

After MG_01 response processing, RB_03 is automatically triggered for any subscriptions in the batch that are marked for rollback.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| Fix-Forward | MG_01 operating mode — once the NC migration batch is delivered, all subscriptions advance to CCS provisioning regardless of individual NC response status |
| NC Migration Batch | The file delivered to Netcracker by MG_01, containing one migration record per MSISDN (mobile phone number) |
| Five NC Response Statuses | Per-subscription response covering five components: Validation (NC), Netcracker, Nokia UDB, SMSCM, and PCRF |
| Validation Status | NC's own validation of the MSISDN record in the migration batch — a Validation failure is the only NC outcome that prevents the subscription from advancing |
| HUBCCSDate | Timestamp set on the MS record when MG_01 processes the NC response, indicating the subscription's provisioning system has been changed to CCS |
| UpdateNC Status | Status field on CCSMigrationStatus: NULL → Sent (MG_01) → Complete / Error (MG_01 response) |
| Provisioning System (Customer Level) | When all active subscriptions for a customer are provisioned on CCS, the customer-level provisioning system property is updated to CCS |
| Manual Fix-Forward Resolution | When NC validation passes but other NC components fail: NC team resolves the failed components manually; migration team manually updates the MS and triggers RP_02 |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| MG_01 operates in fix-forward mode | Once delivered, there is no automated rollback of network routing. All subscriptions advance to CCS provisioning regardless of NC response status |
| Validation failure is the only NC outcome that pauses migration | When Validation fails, the subscription is investigated and MG_01 is manually re-triggered for those subscriptions only. All other failure types are treated as fix-forward |
| HUBCCSDate is set for both success and fix-forward failures | Whether the NC response is fully successful or partially failed (fix-forward), HUBCCSDate is set and the subscription's provisioning system is changed to CCS |
| RB_03 is automatically triggered after MG_01 | After MG_01 response processing, RB_03 runs automatically for all rollback-flagged subscriptions in the batch |
| Customer provisioning system change is all-or-nothing | The customer-level provisioning system is updated to CCS only when ALL active subscriptions for that customer have HUBCCSDate set |

---

## 4. Domain State Model

### Per-Subscription State Transitions After MG_01

| NC Response | UpdateNC | HUBCCSDate | MGStage | Provisioning System |
|---|---|---|---|---|
| All 5 statuses = Success | → Complete | Set | → Migration | OCS end-dated; CCS start-dated |
| Validation = Success, ≥1 other = Failure (fix-forward) | → Error | Set | → Migration | OCS end-dated; CCS start-dated |
| Validation = Failure | → reset to NULL | Not set | Unchanged | Unchanged — MG_01 re-triggered manually |

### Per-Subscription OCS/CCS Provisioning Dates

| Event | OCS Provisioning System | CCS Provisioning System |
|-------|------------------------|------------------------|
| Before MG_01 | Active (start-dated earlier) | Not yet active |
| After MG_01 success or fix-forward | End-dated: 23:59:59 previous day | Start-dated: 00:00:00 migration date |

### Customer-Level Provisioning System

| Condition | Customer Provisioning System |
|-----------|------------------------------|
| Some active subscriptions still on OCS | Unchanged (mixed state) |
| ALL active subscriptions now on CCS | Updated to CCS |

---

## 5. Domain Interaction Flow (Conceptual)

### MG_01 — NC Migration Flow

```
Triggered on Migration Date (MGDate), at the time defined in NC Migration Run Times

Pre-conditions: OCSPreload = Complete for eligible subscriptions

[NC Migration Batch Generation]
  One record per MSISDN (447* format) for each eligible subscription
  Delivered to Netcracker via MFT
  UpdateNC = Sent; UpdateNCSentDate set
        │
        ▼
[NC Processes Batch]
  NC updates: Netcracker routing, Nokia UDB, SMSCM, PCRF
  Returns per-subscription response with 5 status fields
        │
        ▼
[Response Processing — per subscription]

  Validation = Failure:
    → UpdateNC reset to NULL
    → Investigated by migration team
    → MG_01 manually re-triggered (for failed subs only)
    → NC returns new response file for those subscriptions

  Validation = Success, all other = Success:
    → UpdateNC = Complete
    → UpdateNCRecvDate set
    → OCS provisioning end-dated (23:59:59 previous day)
    → CCS provisioning start-dated (00:00:00 migration date)
    → HUBCCSDate set
    → IF all active subs for customer now CCS → Customer Prov Sys = CCS

  Validation = Success, ≥1 other = Failure (FIX-FORWARD):
    → UpdateNC = Error
    → UpdateNCRecvDate set
    → OCS provisioning end-dated; CCS provisioning start-dated
    → HUBCCSDate set (same as success)
    → IF all active subs for customer now CCS → Customer Prov Sys = CCS
    → NC team resolves failed components manually
    → Migration team manually updates MS and triggers RP_02 when resolved
        │
        ▼
RB_03 automatically triggered for all rollback-flagged subscriptions in the batch
Reporting (RP_01, RP_02) triggered
Processing summary notification issued
```

---

## 6. Domain Decision Rules

### Fix-Forward Rules

- WHEN all five NC response statuses are successful → subscription UpdateNC = Complete; HUBCCSDate set; provisioning system changed to CCS
- WHEN NC Validation passes AND one or more other NC component statuses are failure → fix-forward applies; subscription treated as complete; HUBCCSDate set; provisioning system changed to CCS; NC team resolves components manually
- WHEN NC Validation fails → subscription is not treated as complete; UpdateNC reset to NULL; migration team investigates; MG_01 manually re-triggered for those subscriptions only; NC returns a new response file

### Manual Fix-Forward Resolution

- WHEN NC team manually resolves fix-forward failures → migration team manually updates MS UpdateNC to Complete and triggers RP_02 to reflect the updated status

### Post-MG_01 Automatic RB_03

- WHEN MG_01 finishes processing all NC responses → RB_03 is automatically triggered for all subscriptions in the batch where RollBack = Y

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| NC Validation fails for a subscription | UpdateNC reset to NULL; migration team investigates; MG_01 manually re-triggered for that subscription; no provisioning system change |
| One or more NC components (not Validation) fail (fix-forward) | Subscription advances to CCS provisioning; HUBCCSDate set; NC team resolves components manually |
| Customer has some subscriptions on OCS and some now on CCS after MG_01 | Customer provisioning system remains unchanged; updated to CCS only when ALL active subscriptions have HUBCCSDate set |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| MG_01 | Migration Job — delivers NC migration batch, switching routing from OCS to CCS (fix-forward) |
| Fix-Forward | MG_01 operating mode — all subscriptions advance to CCS provisioning regardless of NC response outcome |
| NC Migration Batch | Batch file containing one migration record per MSISDN, delivered to Netcracker |
| Netcracker (NC) | Network management system — processes the migration batch and routes subscriptions to CCS |
| Nokia UDB | Nokia network database updated as part of MG_01 NC processing |
| SMSCM | SMS Centre Manager updated as part of MG_01 NC processing |
| PCRF | Policy and Charging Rules Function updated as part of MG_01 NC processing |
| Validation Status | NC's first-pass validation of the MSISDN record — the only failure type that halts the fix-forward |
| UpdateNC | Status field on CCSMigrationStatus: NULL → Sent → Complete / Error |
| UpdateNCSentDate | Timestamp set when MG_01 delivers the NC migration batch |
| UpdateNCRecvDate | Timestamp set when MG_01 processes the NC response |
| HUBCCSDate | Timestamp set on MS when MG_01 confirms the subscription is provisioned on CCS |
| RB_03 | CCS preload rollback — automatically triggered after MG_01 for rollback-flagged subscriptions |
| MFT | Managed File Transfer — mechanism for exchanging batch files between Hansen and Netcracker |
