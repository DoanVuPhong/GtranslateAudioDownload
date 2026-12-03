# Domain Context — CCS Essentials Deactivation

> **Intent:**
> This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> The content in this document MUST remain valid even if:
> - no test cases exist
> - no QA team exists
> - no specific delivery milestone exists

---

## 1. Domain Overview

CCS Essentials Deactivation is the domain responsible for terminating Essentials subscriptions managed on CCS. The domain covers four deactivation reasons, each with distinct timing for when the Deregistration, CCS Delete, and Netcracker Delete operations occur.

For CCS subscriptions, OCS calls (subDeactivation, QueryFreeUnit) are not made. Instead, CCS receives a subscription cancellation at Deregistration, followed later by complete CCS entity deletion (subscription, subscriber, device, and account). Netcracker Delete follows CCS Delete after a configurable delay.

For shared concepts (entity identity, Netcracker CCS parameters), see [ccs-essentials-overview.md](ccs-essentials-overview.md).

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| CARE / CareHub REST API | Agent or automated Deactivation SO entry point |
| HUBVB | Orchestrates the Deactivation SO lifecycle; sequences CCS Cancel, CCS Delete, NC Delete operations |
| CCS (Matrixx) | Receives subscription cancellation and entity deletion requests |
| Billing Partner API | CCS-facing interface — /subscription/status (cancel) and /subscribers + /accounts (delete) |
| Netcracker (NC) | Receives deleteService request after CCS Delete completes |
| Offer Manager (OM) | Receives Soft Delete Subscriber at deregistration |

### Deactivation Reasons and Timing

| Deactivation Reason | Deregistration | CCS Delete | NC Delete |
|--------------------|---------------|-----------|-----------|
| Regular Deactivation (not Port Out, not Migrate to PAYG, not Network) | On Deactivation Date | X days after Deactivation Date | Y days after CCS Delete |
| Port Out | On Port Out Date | On Port Out Date | Y days after CCS Delete |
| Migrate to TM PAYG / Failure to Pay | On Deactivation Date | On Deactivation Date | Y days after CCS Delete |
| Network Deactivation | On Deactivation Date | On Deactivation Date | Y days after CCS Delete |

> **X** = system property 'Days between Pre-deregistration and Deregistration' (existing HUB property).  
> **Y** = system property 'Days between Deregistration and Netcracker Delete' (existing HUB property).

### Deregistration Step

At the Deregistration step, for CCS subscriptions, two operations occur:
1. **CCS cancellation** — PATCH /subscription/status with state = Cancelled (replaces OCS subDeactivation)
2. **Offer Manager Soft Delete** — called after CCS cancellation is successful (same as current Hybrid Essentials flow)

> OCS subDeactivation is **not** called for CCS subscriptions.  
> OCS QueryFreeUnit is **not** called for CCS subscriptions (balance query for top-up refund calculation is a future requirement).

The subscription state in HUB becomes **Dereg** at this step, as per current behaviour.

### CCS Delete

CCS Delete is a two-step operation:
1. **DELETE /subscribers** — removes the Subscription, Subscriber (User), and Device objects from CCS
2. **DELETE /accounts** — removes the Account object from CCS

> For Essentials, there is always exactly one subscription per account. Therefore, **DELETE /accounts is always triggered** as part of CCS Delete for Essentials deactivations.

The subscription state in HUB remains **Dereg** during and after CCS Delete steps.

### Netcracker Delete

NC deleteService is called Y days after CCS Delete completes. The subscription state transitions to **Inactive** in HUB after NC Delete, as per current behaviour.

### CCSRETRYLIM

Failed CCS API calls (cancellation or delete) are retried up to the limit defined by the `CCSRETRYLIM` system property (equivalent to OCSRETRYLIM for OCS). Failed NC requests follow the existing automated NC retry process.

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| CCS Delete must precede NC Delete | CCS entities are deleted first; NC deleteService is only triggered after CCS Delete completes |
| DELETE /accounts is always called for Essentials deactivation | Essentials has one subscription per account; account delete always follows subscription delete |
| OCS subDeactivation is not called for CCS subscriptions | Replaced by CCS PATCH /subscription/status = Cancelled |
| OCS QueryFreeUnit is not called for CCS subscriptions | Balance query for top-up refund calculation is a future requirement, not in current scope |
| Offer Manager Soft Delete is called at deregistration | This call remains; it follows the CCS cancellation step |
| Subscription state is Dereg after deregistration through to NC Delete | HUB subscription state transitions follow the same pattern as OCS deactivation |
| Pre-deregistration OCS step does not apply | No pre-deregistration CCS or OCS action for any Essentials deactivation reason |

---

## 4. Domain State Model

### Deactivation SO Lifecycle

| State | Description |
|-------|-------------|
| Created | SO raised; no CCS actions yet |
| Pending (Regular only) | Gap period active — waiting for Deactivation Date |
| Deregistration In Progress | CCS cancellation and OM Soft Delete in progress |
| Deregistered | Cancellation complete; HUB subscription = Dereg; waiting for CCS Delete date |
| CCS Delete In Progress | DELETE /subscribers and DELETE /accounts in progress |
| CCS Delete Complete | CCS entities removed; waiting for NC Delete date |
| NC Delete In Progress | NC deleteService in progress |
| Completed | NC Delete complete — subscription = Inactive |
| Failed | A CCS or NC operation failed — CCSRETRYLIM or NC retry applies |

### Subscription State Progression

| HUB Subscription State | Reached When |
|------------------------|-------------|
| Active | Normal active subscription |
| Dereg | CCS cancellation + OM Soft Delete complete at Deregistration |
| Inactive | NC Delete complete |

---

## 5. Domain Interaction Flow (Conceptual)

```
Deactivation SO raised
  - Reason: Regular / Port Out / Migrate to PAYG / Network Deactivation
        |
        +-- [Regular Deactivation?]
        |     YES: Wait until Deactivation Date
        |     NO:  Proceed on Port Out Date or immediately
        |
        v
── DEREGISTRATION STEP ──
CCS PATCH /subscription/status = Cancelled
  [OCS subDeactivation: NOT called]
  [OCS QueryFreeUnit: NOT called]
        |
        +-- [CCS cancellation fails?]
        |     YES: CCSRETRYLIM retry applies
        |
        v
OM Soft Delete Subscriber (called after CCS cancel succeeds)
  |
  v
Subscription state → Dereg
  |
  v
─────────────────────────────────

── CCS DELETE STEP ──
(On Deactivation Date for Port Out / Migrate to PAYG / Network Deactivation)
(X days after Deactivation Date for Regular Deactivation)

CCS DELETE /subscribers
  - Removes: Subscription, Subscriber (User), Device
        |
        v
CCS DELETE /accounts
  - Removes: Account
  (Always called for Essentials — one subscription per account)
        |
        +-- [CCS Delete fails?]
        |     YES: CCSRETRYLIM retry applies
        |
        v
Subscription state remains Dereg
─────────────────────────────────

── NC DELETE STEP ──
(Y days after CCS Delete)

NC deleteService
  - relatedParty: TMPAYM<RootBUID>C (OCS format)
  - pcrfCustom1: TM-CCS
  - onlineChargingSystem: CCS
        |
        v
Subscription state → Inactive
Deactivation SO: Completed
```

---

## 6. Domain Decision Rules

### Timing Rules by Deactivation Reason

- WHEN Deactivation Reason = Regular Deactivation → CCS Delete occurs X days after Deactivation Date; NC Delete Y days after CCS Delete.
- WHEN Deactivation Reason = Port Out → Deregistration and CCS Delete both on Port Out Date; NC Delete Y days after CCS Delete.
- WHEN Deactivation Reason = Migrate to TM PAYG or Failure to Pay → CCS Delete on Deactivation Date; NC Delete Y days after.
- WHEN Deactivation Reason = Network Deactivation → CCS Delete on Deactivation Date; NC Delete Y days after.

### OCS Exclusion Rules

- WHEN Provisioning System = CCS at Deregistration → CCS PATCH /subscription/status = Cancelled is called; OCS subDeactivation is not called.
- WHEN Provisioning System = CCS → OCS QueryFreeUnit is not called; balance query for refund is deferred to a future requirement.

### CCS Delete Account Rule

- WHEN Provisioning System = CCS AND this is the last subscription on the account → DELETE /accounts is called after DELETE /subscribers. (For Essentials, this is always true.)

### Error Handling

- WHEN CCS PATCH /subscription/status fails → Deregistration does not complete; CCSRETRYLIM retries apply.
- WHEN CCS DELETE fails → CCS Delete does not complete; CCSRETRYLIM retries apply; NC Delete does not proceed until CCS Delete succeeds.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| CCS PATCH /subscription/status = Cancelled fails | Deregistration does not complete; OM Soft Delete is not called; CCSRETRYLIM retries apply |
| CCS DELETE /subscribers fails | CCS Delete does not complete; NC Delete does not proceed |
| CCS DELETE /accounts fails | Account remains in CCS; NC Delete does not proceed |
| NC deleteService fails | Subscription remains in NC; NC retry mechanism applies; HUB subscription remains Dereg |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Deregistration | The first deactivation action — CCS subscription cancellation + OM Soft Delete; sets HUB subscription to Dereg |
| CCS Delete | Two-step deletion: DELETE /subscribers (sub + user + device) then DELETE /accounts |
| NC Delete | NC deleteService request — deprovisions the network service; final deactivation step |
| Regular Deactivation | Standard deactivation; CCS Delete deferred by X days |
| Port Out | Deactivation triggered by number porting; CCS Delete on Port Out Date |
| Migrate to TM PAYG / Failure to Pay | Deactivation reason; CCS Delete on Deactivation Date |
| Network Deactivation | System-triggered deactivation; CCS Delete on Deactivation Date |
| X days | System property 'Days between Pre-deregistration and Deregistration' — controls CCS Delete delay for Regular Deactivation |
| Y days | System property 'Days between Deregistration and Netcracker Delete' — controls NC Delete delay after CCS Delete |
| CCSRETRYLIM | System property: maximum CCS API call retry attempts |
| OM Soft Delete | Offer Manager Soft Delete Subscriber — called at Deregistration for Hybrid/Essentials subscriptions |
| OCS subDeactivation | Legacy OCS call — NOT called for CCS subscriptions |
| OCS QueryFreeUnit | Legacy OCS balance query — NOT called for CCS subscriptions; future requirement scope |
