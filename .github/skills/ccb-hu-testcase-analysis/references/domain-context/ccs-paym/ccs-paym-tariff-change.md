# Domain Context — CCS PAYM Tariff Change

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

CCS PAYM Tariff Change is the domain responsible for processing tariff modifications — changes, upgrades, and cancellation of upgrades — on Pay Monthly subscriptions within the Convergent Charging System (CCS).

A tariff change replaces the subscription's current rate plan and associated allowances with a new tariff configuration. The domain governs the full lifecycle: retrieving current CCS state, applying the new tariff, adjusting credit limits, and handling pending state resolution. Three operations share the same Change Tariff Service Order lifecycle: standard tariff change, upgrade tariff, and cancel upgrade.

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| SCWS | Entry point — receives tariff change requests from CSR and self-service channels |
| HUBVB | Orchestration engine — manages Change Tariff SO lifecycle and sequences CCS operations |
| CCS (Matrixx) | Convergent Charging System — authoritative record of tariff state, offers, and allowances |
| Billing-Partner API | CCS-facing interface — Get Offer, Post Offer, and Credit Limits operations |
| Netcracker (NC) | Network management — receives updated provisioning system attributes |
| CARE | Customer management portal — exposes subscription and service order state |

### Tariff Change Variants

| Variant | Description |
|---------|-------------|
| Change Tariff | Replaces the current tariff with a different tariff at the next bill date |
| Upgrade Tariff | Replaces the current tariff with a higher-tier tariff, may include immediate one-off bundles |
| Cancel Upgrade | Reverts a pending or completed upgrade, restoring the previous tariff |

### CCS Offer Resources

| Resource | Catalogue Item Type | Role |
|----------|-------------------|------|
| Rate Plan | `paym_ratePlan` | Represents the tariff offer in CCS |
| Packaged Bundle (Voice) | `paym_allowances` | Voice minutes allowance (MIN) |
| Packaged Bundle (Text) | `paym_allowances` | Text message allowance (UNIT) |
| Packaged Bundle (Data) | `paym_allowances` | Data allowance (MB) — also used by Permitted Bundle |
| Safety Buffer | `paym_safetyBuffer` | Standalone — provisioned via separate Credit Limits operation |
| High Usage Limit | `paym_highUsageLimit` | Standalone — provisioned via separate Credit Limits operation |
| One-off Data Bundle | `paym_oneOff_data` | Added with IMMEDIATE effective date during upgrades (if applicable) |

### CCS Resource States

| State | Description |
|-------|-------------|
| Active | Currently in effect — providing allowances or enforcing limits |
| PreActive | Registered in CCS, pending activation at the next bill cycle boundary |
| Expired | Previous state — no longer active after replacement or cancellation |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Tariff change, upgrade, and cancel-upgrade all produce a Change Tariff SO | These are variants of the same domain lifecycle |
| Get Offer must precede Post Offer | The current CCS state must be retrieved before any modification is applied |
| Credit Limits update always follows Post Offer | Safety Buffer and High Usage Limit are set independently after tariff provisioning |
| endTime of new resources is extended to the CCS maximum end time | CCS uses a far-future end time to represent indefinite validity — HUBVB sets this explicitly |
| Loyalty monetary bundles are not sent to CCS | Only usage-type bundles (voice, data) are provisioned in CCS |
| A tariff change failure transitions the SO to Cancelled state — not Provision Rejected | Tariff change error handling uses Cancelled, distinct from Change Bundle which uses Provision Rejected |
| autoActivationCycleResourceId links PreActive resources to the current Active cycle | At the next bill cycle boundary, the linked Active resource expires and the PreActive resource becomes Active |
| One-off data bundles within an upgrade are added with IMMEDIATE effective date and Active state | These are not deferred to the next bill cycle |

---

## 4. Domain State Model

### Change Tariff SO Lifecycle

| State | Description |
|-------|-------------|
| Created | SO exists; CCS tariff provisioning not started |
| In Progress | Get Offer or Post Offer operation underway |
| Provision Wait | New tariff registered in CCS as PreActive — awaiting next bill cycle for activation |
| Completed | All CCS operations successful — tariff change fully provisioned |
| Cancelled | CCS provisioning failed — terminal state |

**State transitions:**
- Created → In Progress: processing begins with Get Offer
- In Progress → Provision Wait: Post Offer succeeds with NEXTBILLDATE effective date
- In Progress → Completed: Post Offer and Credit Limits succeed with IMMEDIATE effective date
- Provision Wait → Completed: next bill cycle activates the PreActive resources
- In Progress → Cancelled: Get Offer or Post Offer fails

### CCS Offer State Transitions (Change Tariff)

```
[Current Tariff — Active]
        |
        v
Get Offer retrieves all Active and PreActive resources
        |
        v
Post Offer applies changes:
  - Active Rate Plan: endTime extended to CCS max end time (if not being replaced)
  - Active Allowances: ends at scheduled boundary
  - New Rate Plan: created as PreActive (NEXTBILLDATE) or Active (IMMEDIATE)
  - New Allowances: created as PreActive or Active matching the rate plan
        |
        v
Credit Limits updated (SB + HUL)
        |
        v
[New Tariff — Active or PreActive]
```

### CCS Offer State Transitions (Cancel Tariff)

```
[Pending Tariff Change — PreActive resources exist]
        |
        v
Get Offer retrieves Active and PreActive resources
        |
        v
Post Offer applies cancellation:
  - Active resources: un-cancelled (endTime restored to CCS max end time)
  - PreActive resources: cancelled (state → Expired)
        |
        v
Credit Limits restored to original tariff values
        |
        v
[Original Tariff — Active restored]
```

---

## 5. Domain Interaction Flow (Conceptual)

### Standard Tariff Change / Upgrade

```
Tariff change request received
        |
        v
Change Tariff SO created
        |
        v
Get Offer: retrieve current CCS state for the subscription
  - All Active resources identified (Rate Plan, Allowances, Bundles)
  - Any PreActive resources identified (pending changes)
        |
        +-- [PreActive resources exist?]
        |     YES: Pending state must be resolved first
        |           Active resources: un-cancel (restore endTime)
        |           PreActive resources: cancel immediately
        |     NO:  Proceed directly
        |
        v
Post Offer: apply new tariff configuration
  - New Rate Plan created
  - New Packaged Bundles created (Voice, Text, Data)
  - Effective date determines Active vs PreActive state
  - [Upgrade with one-off data?]: one-off bundle added as Active (IMMEDIATE)
        |
        v
Credit Limits: update Safety Buffer and High Usage Limit
  - SB and HUL values derived from the new tariff configuration
        |
        v
Change Tariff SO: Completed (or Provision Wait if NEXTBILLDATE)
```

### Cancel Upgrade

```
Cancel Upgrade request received
        |
        +-- [Before Next Bill Date — PreActive state exists?]
        |     YES: Cancel the pending upgrade
        |           Get Offer → Post Offer (un-cancel Active, cancel PreActive)
        |           Credit Limits restored to original tariff values
        |           Change Tariff SO: Completed
        |
        +-- [After Next Bill Date — upgrade already activated?]
              YES: System auto-raises a new Change Tariff SO to revert
                   New Change Tariff restores the original tariff
                   This revert Change Tariff SO cannot itself be cancelled
```

---

## 6. Domain Decision Rules

### Effective Date Determination

| Operation | Effective Date | CCS Behavior |
|-----------|---------------|--------------|
| Standard Tariff Change | NEXTBILLDATE | New resources created as PreActive; Active resources scheduled to end at bill cycle boundary |
| Upgrade Tariff (tariff resources) | NEXTBILLDATE | Same as standard change |
| Upgrade Tariff (one-off data bundle) | IMMEDIATE | One-off bundle created as Active immediately |
| Cancel Upgrade (before NBD) | IMMEDIATE | PreActive resources cancelled; Active resources restored |
| Cancel Upgrade (after NBD, auto-revert) | NEXTBILLDATE | New revert change deferred to next cycle |

### Resource Handling Rules

- WHEN a tariff change includes both cancellation and addition, cancellation logically precedes addition within the same Post Offer operation.
- WHEN the subscription has a Loyalty Bundle of monetary type, this bundle is not included in the CCS Post Offer — only usage-type bundles are provisioned.
- WHEN the subscription has an existing one-off data bundle (Active state), the upgrade tariff adds a new one-off data bundle independently — it does not cancel the existing one.
- WHEN PreActive resources exist from a previous change, the domain first resolves the pending state (un-cancel Active, cancel PreActive) before applying the new change.

### Cancel Upgrade Restrictions

- WHEN a Cancel Upgrade occurs before the next bill date, the system cancels the pending upgrade SO and restores original tariff state.
- WHEN a Cancel Upgrade occurs after the next bill date (upgrade already activated), the system auto-raises a new Change Tariff SO to revert to the original tariff.
- The auto-raised revert Change Tariff SO is flagged as non-cancellable — it cannot be cancelled by a subsequent Cancel Upgrade request.

### Safety Buffer and High Usage Limit

- WHEN the new tariff has a Safety Buffer defined, the Credit Limits operation sets the SB value from the tariff configuration.
- WHEN the new tariff does not include SB or HUL, the system uses the Consumption Limit Ceiling as the default value.
- Credit Limits are always updated after Post Offer completes — regardless of whether the tariff change succeeds with IMMEDIATE or NEXTBILLDATE timing.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| Get Offer returns no valid Active resources for the subscription | Change Tariff SO transitions to Cancelled |
| Post Offer fails to apply the new tariff configuration | Change Tariff SO transitions to Cancelled |
| Credit Limits update fails after successful Post Offer | Change Tariff SO transitions to Cancelled |
| Pending state resolution fails (cannot un-cancel Active or cancel PreActive) | Change Tariff SO transitions to Cancelled |
| Cancel Upgrade requested but no pending upgrade exists | Operation rejected — no SO created |
| CCS returns an unexpected resource state during Get Offer | Change Tariff SO transitions to Cancelled |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Change Tariff SO | Service Order created for any tariff modification — standard change, upgrade, or cancel upgrade |
| Get Offer | CCS operation that retrieves the current offer state (all Active and PreActive resources) for a subscription |
| Post Offer | CCS operation that applies the new tariff configuration — adds, cancels, and modifies resources |
| Credit Limits | CCS operation that sets Safety Buffer (SB) and High Usage Limit (HUL) values for the subscription |
| Rate Plan | CCS offer representing the tariff — Catalogue Item Type: `paym_ratePlan` |
| Packaged Bundle | Allowance resource (voice, text, data) attached to a tariff — Catalogue Item Type: `paym_allowances` |
| One-off Data Bundle | Non-recurring data addition — Catalogue Item Type: `paym_oneOff_data`; added with IMMEDIATE timing |
| Loyalty Bundle | Monthly bonus bundle — monetary type is not provisioned to CCS; only usage-type variants are CCS-tracked |
| autoActivationCycleResourceId | CCS identifier that links a PreActive resource to the current Active cycle for coordinated activation at the next bill cycle boundary |
| endTime | Scheduled end time for a CCS resource — absence or far-future value indicates indefinite validity |
| CCS Max End Time | Far-future timestamp used by CCS to indicate indefinite validity for resources |
| Provision Wait | SO state indicating tariff resources are registered as PreActive, awaiting next bill cycle |
| Cancelled | Terminal SO state for tariff change failure — distinct from Provision Rejected used by Change Bundle |
| NEXTBILLDATE | Effective date type: tariff change takes effect at the start of the next billing cycle |
| IMMEDIATE | Effective date type: tariff change takes effect immediately |
| Consumption Limit Ceiling | Default value used for SB and HUL when the tariff does not specify them explicitly |
