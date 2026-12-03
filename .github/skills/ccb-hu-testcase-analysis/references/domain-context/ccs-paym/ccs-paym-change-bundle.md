# Domain Context — CCS PAYM Change Bundle

---

## 1. Domain Overview

CCS PAYM Change Bundle is the domain responsible for provisioning bundle changes, additions, removals, and replacements on Pay Monthly (PAYM) subscriptions within the Convergent Charging System (CCS).

A bundle change is initiated by an external request and results in CCS bundle state being updated: new bundles registered, existing bundles cancelled, or pending bundle states resolved. The domain governs which bundle types are CCS-tracked, how effective date determines change timing, and how concurrent pending states are handled.

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| SCWS | Entry point — receives bundle change requests from CSR and self-service channels |
| HUBVB | Orchestrates bundle change processing and manages the Change Bundle SO lifecycle |
| CARE | Customer portal — exposes subscription and service order state to downstream consumers |
| CCS (Matrixx) | Convergent Charging System — the authoritative record of active bundle state for PAYM subscriptions |
| Billing-Partner API | CCS-facing interface used by HUBVB to query and update bundle state |

### Bundle Types

| Bundle Type | catalogueItemType | CCS-Tracked | Notes |
|-------------|------------------|-------------|-------|
| Permitted Bundle | `paym_allowances` | Yes | Core monthly data bundle |
| Sweetener | `paym_sweetener_voice` / `paym_sweetener_data` | Yes | Monthly bonus bundle  voice or data variant |
| Bonus Data Bundle | `paym_doubleData` | Yes | Additional data addon |
| One-off Data Bundle | `paym_oneOff_data` | Yes | TEMPORARY only |
| One-off Voice Bundle | `paym_oneOff_voice` | Yes | TEMPORARY only |
| Family Perk  Usage | `paym_familyPerk_voice` / `paym_familyPerk_data` | Yes | Tracked in CCS |
| Family Perk  Monetary | Not represented in CCS PAYM catalogue | No | No CCS representation |
| Family Perk  Clubcard Points | Not represented in CCS PAYM catalogue | No | No CCS representation |
| TopUp | `paym_topUp` (Currency) | Out of scope | Currency bundle type  outside PAYM Change Bundle provisioning scope |

### CCS Product Segment Catalogue

For the full CCS Product Segment Catalogue (PAYM and Essentials) and Catalogue Item disambiguation rules, see [ccs-paym-overview.md](ccs-paym-overview.md) §2.

---

## 3. Domain Invariants

The following constraints are absolute within this domain.

| Invariant | Explanation |
|-----------|-------------|
| Safety Buffer bundle is not part of PAYM Change Bundle processing | Provisioned by a separate system flow |
| TopUp (`paym_topUp`) is not processed by PAYM Change Bundle | Currency bundle type  outside this domain provisioning scope |
| Packaged Bundle (MIN, UNIT) shares `paym_allowances` Catalogue Item Type with Permitted Bundle (MB) | Differentiated by Discount Method Type at provisioning |

---

## 4. Domain State Model

The Change Bundle SO follows this lifecycle:

| State | Description |
|-------|-------------|
| Created | SO exists; CCS bundle provisioning not yet started |
| Provision Wait | A new bundle has been registered in CCS as PreActive  awaiting the next bill cycle for activation. The prior Active bundle remains until the cycle boundary |
| Completed | CCS bundle state successfully updated |
| Provision Rejected | CCS provisioning failed  terminal state; no further transitions |

**State transitions:**
- Created to Completed: immediate or one-off effective date, no failure
- Created to Provision Wait: next-bill-cycle effective date, no failure
- Provision Wait to Completed: subsequent cycle activates the PreActive bundle
- Created to Provision Rejected: CCS state query or bundle change fails
- Provision Wait to Provision Rejected: cascade failure when pending state cancellation fails

---

## 5. Domain Interaction Flow (Conceptual)

```
MaintainBundle request received
        |
        v
Change Bundle SO created
        |
        +-- [Bundle removal included in the change?]
        |
        |  YES: Domain evaluates existing bundle state for the subscription
        |        Existing bundle state must be Active or PreActive for modification
        |        Existing bundle must correspond to the requested bundle change
        |        [If FP type is Monetary or Clubcard: no domain-tracked bundle state exists]
        |
        +-- Bundle state change applied to CCS
                   New bundle state created (if addition)
                   Existing bundle state ended (if removal)
                   Timing determined by effective date type
                              |
                              v
                      CCS bundle state updated
                              |
                              v
                      Change Bundle SO: Completed
```

---

## 6. Domain Decision Rules

### Effective Date Rules

| Effective Date | CCS State Query | Bundle Change Timing |
|---|---|---|
| NEXTBILLDATE | Applicable — prior bundle state must exist and be resolved | Existing bundle ends at start of next bill cycle; new bundle enters pending (PreActive) state |
| IMMEDIATE | Applicable — prior bundle state must exist and be resolved | Existing bundle ends immediately; new bundle becomes active immediately |
| TEMPORARY | Not applicable — no prior bundle state involved | New bundle enters active state immediately for a fixed duration determined by CCS catalogue; no prior bundle affected |

> **Action ordering rule:** When a bundle cancellation and a bundle addition are part of the same change, the cancellation logically precedes the addition within the same domain change.

### Family Perk Type Rules

| FP Transition | CCS State Query | CCS Bundle Change |
|-----------|-----------------|-------------------|
| Monetary/Clubcard to Monetary/Clubcard | Not applicable — no CCS bundle state exists for this FP type | Not applicable — no CCS bundle state exists for this FP type |
| Usage to Usage | Applicable — prior Usage FP state exists | Prior Usage FP state ends; new Usage FP state created |
| Monetary/Clubcard to Usage | Applicable — no prior CCS bundle state exists | New Usage FP state created only |
| Usage to Monetary/Clubcard | Applicable — prior Usage FP state exists | Prior Usage FP state ends; no new CCS state created (new FP type has no CCS representation) |
| No FP to Usage (first-time ADD) | Not applicable — no prior FP state exists | New Usage FP state created only |

### Combined Bundle Rule

When a subscription has both an Active Permitted Bundle and an Active Bonus Data Bundle, a single bundle change request affecting the Permitted Bundle triggers:

- A single CCS state evaluation — returns current bundle states for both `paym_allowances` and `paym_doubleData`
- A single CCS bundle state change covering both bundle types in one domain transaction

The Bonus Data bundle is automatically re-registered alongside the Permitted Bundle change, even if the request only specified the Permitted Bundle.

### Pending SO Rule

When a new bundle change request arrives while a previous Change Bundle SO is in Provision Wait:

```
Existing SO: Provision Wait
New request arrives
        |
        v
Domain evaluates all current bundle states for the subscription
  Active bundle state identified
  Pending (PreActive) bundle state identified
Domain change applied to CCS:
  Active bundle: scheduled end boundary restored (remains active)
  Pending bundle: state ended immediately
        |
        +-- Resolution SUCCESS: new bundle change proceeds
        +-- Resolution FAILS:  new SO transitions to Provision Rejected
```

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| No valid bundle state exists for the expected type | Change Bundle SO transitions to Provision Rejected state |
| Bundle state exists but is not in a modifiable state | Change Bundle SO transitions to Provision Rejected state |
| Bundle state exists but does not correspond to the requested bundle change | Change Bundle SO transitions to Provision Rejected state |
| CCS does not accept the bundle state change | Change Bundle SO transitions to Provision Rejected state |

In all failure conditions: when the domain cannot resolve a valid current bundle state, the change operation cannot complete. The Change Bundle SO transitions directly to Provision Rejected.

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| MaintainBundle | External request to add, remove, or replace a subscription bundle |
| Change Bundle SO | Service Order created when a MaintainBundle request is processed |
| Provision Wait | SO state indicating a PreActive bundle is registered in CCS, awaiting activation at the next bill cycle |
| Provision Rejected | Terminal SO failure state |
| resourceId | CCS identifier for an active bundle instance on a subscription |
| catalogueItemType | CCS field identifying the bundle category (e.g., `paym_allowances`, `paym_familyPerk_voice`). The discriminating field used by HUBVB to match bundle resources  not the Catalogue Item ID |
| catalogueItemState | CCS lifecycle state of a bundle resource: Active, PreActive, Expired |
| CommercialCatalogueProductCode | Product code associated with a CCS bundle resource  used to confirm the correct bundle is being changed |
| NEXTBILLDATE | Effective date type: change takes effect at the start of the next billing cycle |
| IMMEDIATE | Effective date type: change takes effect immediately |
| TEMPORARY | Effective date type: one-off addition for a fixed duration determined by CCS catalogue |
| autoActivationCycleResourceId | CCS domain concept (NEXTBILLDATE): a new bundle in PreActive state is associated with the currently active bundle so that they transition together at the next bill cycle boundary |
| endTime | CCS domain concept: the point in time at which a bundle state is scheduled to end. Absence of this value indicates the bundle is either immediately effective or has no scheduled end |
| Permitted Bundle | Core monthly recurring data bundle. Catalogue Item Type: `paym_allowances` |
| Sweetener | Monthly bonus bundle. Voice variant: `paym_sweetener_voice`; data variant: `paym_sweetener_data` |
| Bonus Data Bundle | Additional data addon. Catalogue Item Type: `paym_doubleData`; Catalogue Item ID: `paym_promotion_data` |
| One-off Bundle | Non-recurring bundle addition with a fixed duration. Voice variant: `paym_oneOff_voice`; data variant: `paym_oneOff_data`. Always uses TEMPORARY effective date |
| Family Perk (FP) | Shared bundle for a family group. CCS-tracked variants: `paym_familyPerk_voice`, `paym_familyPerk_data`. Monetary and Clubcard FP types have no CCS representation |
| Catalogue Item ID | CCS product segment identifier used at provisioning. For FP, Sweetener, and Bonus bundle types, this differs from Catalogue Item Type |
| CCS | Convergent Charging System (Matrixx)  the billing system for PAYM subscriptions |
| SCWS | Self-Care Web Service  the external interface through which bundle change requests are submitted |
