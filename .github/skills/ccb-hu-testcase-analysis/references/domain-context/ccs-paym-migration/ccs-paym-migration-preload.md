# Domain Context — PAYM CCS Migration: CCS Preload (PL_01 + PL_02)

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [ccs-paym-migration-overview.md](ccs-paym-migration-overview.md) for shared concepts, invariants, and the full migration state model before reading this file.

---

## 1. Domain Overview

The CCS Preload phase consists of two jobs: PL_01 generates and delivers the preload data files to CCS, and PL_02 processes the response. Together they establish the subscription's starting state within CCS before Migration Date.

**PL_01 — Hansen → CCS File Generation:**
For every eligible subscription in the batch, Hansen constructs a complete snapshot of the subscription's current state — including tariff, permitted bundles, safety buffer / HUL values, one-off allowances, family perks, and sweeteners — and packages it into batch files delivered to CCS. The snapshot captures state at the moment PL_01 runs; any pending service orders at that moment are also included with appropriate effective dates. A watermark (Queue From HITransactionID) is set to capture the last processed service order, enabling PL_03 (PR_01) to replay any changes made after the preload.

**PL_02 — CCS Response Processing:**
CCS processes the preload files and returns a per-subscription response. PL_02 reads the response, updates the migration status records, logs errors to CCSMigrationException, and triggers PL_03 (PR_01) for subscriptions that successfully preloaded.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| Queue From HITransactionID | A watermark recorded at PL_01 file generation time — the ID of the last service order processed for the subscription at that moment. PL_03 (PR_01) uses this to identify and replay all subsequent changes on CCS |
| Six Entity Types | The six categories of subscription data included in the CCS preload: User, Subscriber, Device, Group, GroupMember, Offer |
| CCSPreload Status | Status field on CCSMigrationStatus; transitions NULL → Sent (PL_01) → Complete / Error (PL_02) |
| SubDomain | CCS subdomain assignment (SD11 or SD12) derived from the customer number: SD11 if the second-to-last digit of the customer number is even; SD12 if odd. All subscriptions for the same customer use the same SubDomain |
| Rollover Data Balance | For subscriptions in their first billing period, the remaining rollover data balance is retrieved from OCS at PL_01 time and included as a one-off allowance in the preload |
| Pending Service Order at Preload | A service order that is in a pending (scheduled but not yet effective) state at the time PL_01 generates files; its handling depends on the SO type |
| Post-PL_01 Change Queue | Service orders raised after PL_01 file generation but before PL_02 completion are provisioned on OCS as normal; they are captured via Queue From HITransactionID and replayed on CCS by PL_03 (PR_01) |
| SB (Safety Buffer) | Consumption limit type — caps monthly spend; must be mapped to CCS preload as both permanent and temporary values |
| HUL (High Usage Limit) | Consumption limit type — caps monthly spend; must be mapped to CCS preload as both permanent and temporary values |
| CCSMigrationException (ME) | Per-subscription error record created by PL_02 when a CCS preload failure is returned |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Preload file generation captures subscription state at point-in-time | PL_01 generates files based on subscription state at the moment it runs; changes after that point are not included in the preload |
| All subscriptions for a customer use the same SubDomain | SubDomain is derived from the customer number and must be consistent across all six entity types for that customer |
| Rollover data balance retrieval failure causes customer rollback | If the OCS query for rollover data balance fails for any subscription of a customer, all subscriptions for that customer are marked for rollback at PL_01 time |
| CCSPreload failure causes per-customer rollback | If CCS returns a failure for any subscription, all subscriptions for that customer are marked for rollback |
| Missing subscription in CCS response is treated as failure | If a subscription was included in the preload request but is absent from the CCS response, all subscriptions for that customer are marked for rollback |

---

## 4. Domain State Model

### PL_01 — Subscription State Transitions

| Condition | CCSPreload | UpdatedOnMS |
|-----------|-----------|-------------|
| Subscription eligible (RollBack ≠ Y, CCSPreload = NULL) | → Sent | CCSPreLoadSentDate set |
| Rollover data balance query fails | → RollBack = Y | Customer marked for rollback before file generation |

### PL_02 — Subscription State Transitions

| CCS Response | CCSPreload | MGStage | Other |
|---|---|---|---|
| Success | → Complete | → CCSPreLoad | CCSPreLoadRecvDate set |
| Failure | Customer: RollBack = Y, RollbackReason = 'CCS preload failed' | Unchanged | Exception record created in ME |
| MSISDN absent from response | Customer: RollBack = Y, RollbackReason = 'CCS preload failed' | Unchanged | Exception record created in ME |

---

## 5. Domain Interaction Flow (Conceptual)

### PL_01 — File Generation Flow

```
Eligible subscriptions (RollBack ≠ Y, CCSPreload = NULL, same MGDate batch)
        │
        ▼
[SubDomain Assignment]
  2nd-to-last digit of customer number: even → SD11, odd → SD12
  All subscriptions for same customer → same SubDomain
        │
        ▼
[Rollover Data Balance Check — first billing period only]
  Query OCS for remaining rollover data balance
  Success → balance recorded in MS, included as one-off allowance in Offer entity
  Failure → all subscriptions for customer marked RollBack = Y (customer skipped)
        │
        ▼
[State Snapshot — per subscription]
  Current tariff, permitted bundles, safety buffer / HUL values,
  one-off allowances, sweeteners, family perks
  + pending SO handling (see §6)
        │
        ▼
[Queue Watermark Set]
  Queue From HITransactionID = last SO ID for subscription at file generation time
        │
        ▼
[Batch Files Generated — 6 entity types per subscription]
  User, Subscriber, Device, Group, GroupMember, Offer
  Delivered to CCS via MFT
        │
        ▼
CCSPreload = Sent; CCSPreLoadSentDate set
```

### PL_02 — Response Processing Flow

```
CCS returns per-subscription response
        │
        ▼
[Per Subscription Response Evaluation]
  Success → CCSPreload = Complete; CCSPreLoadRecvDate set; MGStage → CCSPreLoad
  Failure → all subs for customer: RollBack = Y, exception record in ME
  Absent from response → all subs for customer: RollBack = Y, exception record in ME
        │
        ▼
PL_03 (PR_01) triggered for all subscriptions with CCSPreload = Complete
Reporting (RP_01, RP_02) triggered
Processing summary notification issued
```

---

## 6. Domain Decision Rules

### Pending Service Order Handling at PL_01 File Generation

| Pending SO Type | Behavior in Preload Data |
|----------------|--------------------------|
| Change Permitted Bundle | Both existing (current bill cycle) and new (next bill cycle) permitted bundle data included |
| Change Bundle — Add One Off | Not included — one-off expires at end of current bill cycle before migration completes |
| Change Bundle — Add/Remove Sweetener | Both existing and new sweetener data included |
| Change Bundle — Add/Change Family Perk | Both existing and new family perk data included |
| Change Bundle — Change Safety Buffer (NBC) | Both existing and new Safety Buffer values included |
| Change Bundle — Add Bonus | New bonus included with start date at next bill cycle |
| Change Bundle — Remove Bonus | Existing bonus included with end date at next bill cycle |
| Change Tariff | Both existing and new tariff bundles and Safety Buffer included |
| Upgrade Tariff | Both existing and new tariff bundles and Safety Buffer included |
| Change Subscription Number | MPN that will be active on next bill date is included |
| Change Bill Cycle | New bill cycle included in Subscriber and Group entity data |

### Safety Buffer / HUL Mapping — Four Value Fields

Each subscription has four consumption limit value fields in the CCS preload. The mapping depends on whether SB or HUL is active and whether a future change is pending:

| Scenario | Permanent HUL | Permanent SB | Temporary HUL | Temporary SB |
|----------|--------------|-------------|---------------|-------------|
| SB active, no pending change | Unlimited | Current SB value | Unlimited | Unlimited |
| HUL active, no pending change | Current HUL value | Unlimited | Unlimited | Unlimited |
| SB active, pending change to SB | Unlimited | New (future) SB value | Unlimited | Current SB value |
| SB active, pending change to HUL | New (future) HUL value | Unlimited | Unlimited | Current SB value |
| HUL active, pending change to HUL | New (future) HUL value | Unlimited | Current HUL value | Unlimited |
| HUL active, pending change to SB | Unlimited | New (future) SB value | Current HUL value | Unlimited |

> "Unlimited" means no cap — the field is set to the maximum unlimited value in CCS.

### Post-PL_01 Change Handling

- WHEN a service order is raised after PL_01 file generation AND before PL_02 completion → provisioned on OCS as normal (BAU)
- WHEN PL_03 (PR_01) runs → these changes are replayed on CCS using the Queue From HITransactionID watermark

### PL_01 Stop Migration Rule

- WHEN Stop Migration is active → PL_01 does not execute

---

## 7. Error Conditions (Domain-Level)

### PL_01 Rollback at File Generation

| Condition | Business Outcome |
|-----------|-----------------|
| OCS rollover data balance query fails for a first-billing-period subscription | All subscriptions for that customer marked RollBack = Y before file generation; customer excluded from preload |

### PL_02 Response Failures

| Condition | Business Outcome |
|-----------|-----------------|
| CCS returns a failure response for a subscription in the preload | All subscriptions for that customer marked RollBack = Y, RollbackReason = 'CCS preload failed'; exception record created in ME |
| Subscription sent in preload but absent from CCS response | All subscriptions for that customer marked RollBack = Y, RollbackReason = 'CCS preload failed'; exception record created |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| PL_01 | Preload Job 1 — generates and delivers Hansen → CCS preload batch files for all eligible subscriptions |
| PL_02 | Preload Job 2 — processes the CCS preload response and updates migration status records |
| Queue From HITransactionID | Watermark set at PL_01 time — last SO ID processed; used by PL_03 (PR_01) to replay post-preload changes on CCS |
| CCSPreload | Status field on CCSMigrationStatus: NULL → Sent (PL_01) → Complete / Error (PL_02) |
| CCSPreLoadSentDate | Timestamp set when PL_01 delivers the preload files |
| CCSPreLoadRecvDate | Timestamp set when PL_02 processes the CCS response |
| SubDomain | SD11 or SD12 — CCS subdomain assigned by customer number; consistent for all entity types of the same customer |
| Six Entity Types | User, Subscriber, Device, Group, GroupMember, Offer — the six categories of data in the CCS preload |
| Rollover Data Balance | Remaining rollover data from OCS at PL_01 time — included as a one-off allowance in the Offer entity for first-billing-period subscriptions |
| CCSMigrationException (ME) | Per-subscription error record capturing CCS failure details from PL_02 |
| Permanent HUL | CCS preload field — the permanent high usage limit value (or Unlimited) |
| Permanent SB | CCS preload field — the permanent safety buffer value (or Unlimited) |
| Temporary HUL | CCS preload field — the temporary (current period) HUL value when a future HUL change is pending |
| Temporary SB | CCS preload field — the temporary (current period) SB value when a future SB change is pending |
| MFT | Managed File Transfer — mechanism for exchanging batch files between Hansen and CCS |
