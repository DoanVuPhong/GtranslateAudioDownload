# Domain Context — PAYM CCS Migration: Co-Existence (OM_01 + OM_02 + PR_02)

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [ccs-paym-migration-overview.md](ccs-paym-migration-overview.md) for shared concepts, invariants, and the full migration state model before reading this file.

---

## 1. Domain Overview

During the PAYM CCS Migration, a co-existence period exists where some customers are already migrated to CCS while others remain on OCS. Three domain behaviors govern how the system handles ordering and service changes during this period:

**OM_01 — Co-Existence Provisioning Determination:**
When a new or upgrade order is placed, the system must decide whether to provision the subscription on OCS or CCS. This determination is controlled by a hierarchy of three properties: the system-level HUB Provisioning System property, the per-customer Customer Provisioning System property, and the per-tariff Tariff Provisioning System property.

**OM_02 — Add to Cohort:**
When a new subscription is created for a customer who already has subscriptions in a migration cohort, the new subscription must be incorporated into the migration at the same stage as the existing subscriptions. The depth of CCS/OCS integration depends on how far the customer has progressed through the migration lifecycle.

**PR_02 — Deactivation During Co-Existence:**
When a subscription with CCS provisioning is deactivated during the co-existence period, the NC service order for the deactivation must use the CCS-designated endpoint to ensure the network routing reflects the correct charging system.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| HUB Provisioning System | System-level property controlling which charging system receives provisioning for ALL new orders. Three states: OCS (pre-migration), BOTH/MIG (co-existence), CCS (post-migration) |
| Customer Provisioning System | Per-customer property — queried when HUB Provisioning System is BOTH or MIG. Reflects whether this customer's subscriptions are on OCS or CCS |
| Tariff Provisioning System | Per-tariff property — queried for NEW customers only when HUB Provisioning System is BOTH or MIG. Determines which system a brand-new customer is provisioned on |
| OWS Create Order Prov Sys | An override property that can explicitly force provisioning to OCS or CCS for a specific new order. NULL in normal flow; used for manual UAT or friendly-customer provisioning |
| Co-Existence Period | The period when HUB Provisioning System = BOTH or MIG; some customers are on OCS, some on CCS |
| OM_01 | Ordering Web Services provisioning determination — resolves which system a new or upgrade order provisions on |
| OM_02 | Add to Cohort — incorporates a new subscription into an existing migration cohort at the customer's current migration stage |
| PR_02 | Deactivation during co-existence — uses the CCS-designated NC endpoint for deactivating subscriptions already on CCS |
| CCS-Designated NC Endpoint | The NC service order endpoint that identifies CCS as the active charging system — used for deactivations when the subscription is on CCS |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| HUB Provisioning System takes absolute precedence | When HUB Provisioning System = OCS, all orders provision on OCS — Customer and Tariff Provisioning System properties are not evaluated. When HUB Provisioning System = CCS, all orders provision on CCS — other properties are not evaluated |
| OWS Create Order Prov Sys overrides Tariff Provisioning System for new customers | For new customers, OWS Create Order Prov Sys is evaluated before Tariff Provisioning System. When both are OCS or both are CCS, they agree. When they conflict, OWS Create Order Prov Sys wins |
| OM_02 failure rolls back all existing subscriptions for the customer | If OM_02 fails at any stage (CCS account creation, OCS routing, or NC update), the new subscription addition is reversed AND all existing subscriptions for that customer are marked for rollback |
| New subscription in OM_02 joins the same Migration Batch | The new subscription is assigned to the same CCSMigrationBatch as the customer's existing subscriptions |
| PR_02 is only triggered when the subscription is on CCS | PR_02 applies only to subscriptions where the provisioning system is already CCS; OCS subscriptions follow the standard deactivation path |

---

## 4. Domain State Model

### OM_01 — Provisioning System Determination (Co-Existence Period)

| HUB Provisioning System | Evaluation Applied | Result |
|---|---|---|
| OCS | None | All orders → OCS |
| CCS | None | All orders → CCS |
| BOTH or MIG — existing customer | Customer Provisioning System | OCS or CCS per customer property |
| BOTH or MIG — new customer | OWS Create Order Prov Sys (if not NULL) then Tariff Provisioning System | Decision matrix (see §6) |

### OM_02 — New Subscription MS State After Add-to-Cohort

| Customer's Migration Stage at OM_02 Time | New Sub MS State |
|------------------------------------------|-----------------|
| IP_01 complete, PL_01 not started | MGStage = Identify&Prepare; all preload fields NULL |
| PL_01 complete, PL_04 not started | MGStage = CCSPreLoad; CCSPreload = Complete |
| PL_04 complete, MG_01 not started | MGStage = OCSPreLoad; CCSPreload = Complete; OCSPreload = Complete |
| MG_01 batch sent, response not received | MGStage = Migration; UpdateNC = Complete; HUBCCSDate set; Provisioning System = CCS |

---

## 5. Domain Interaction Flow (Conceptual)

### OM_01 — Provisioning Determination Flow

```
New or Upgrade Order Received
        │
        ▼
HUB Provisioning System = OCS? → Provision on OCS
HUB Provisioning System = CCS? → Provision on CCS
HUB Provisioning System = BOTH or MIG?
        │
        ▼
Is this an existing customer?
  YES → Read Customer Provisioning System
    = OCS → Provision on OCS
    = CCS → Provision on CCS

  NO (new customer) → Read OWS Create Order Prov Sys
    Not NULL → use OWS Create Order Prov Sys value
    NULL → Read Tariff Provisioning System
      = OCS → Provision on OCS
      = CCS → Provision on CCS
```

### OM_02 — Add to Cohort Flow

```
New subscription created for a customer already in a migration cohort
        │
        ▼
Determine customer's current migration stage from existing MS records
        │
        ▼
Stage: IP_01 complete, PL_01 not started
  → Provision on OCS only
  → Create new MS entry (all preload fields NULL, same batch)

Stage: PL_01 complete, PL_04 not started
  → Provision on OCS
  → Create CCS account (CCSPreload = Complete)
  → Create new MS entry with CCSPreload = Complete
  → Failure: CCS account creation fails
    → No MS entry created; ALL existing subs for customer: RollBack = Y

Stage: PL_04 complete, MG_01 not started
  → Provision on OCS
  → Create CCS account
  → Activate OCS migration routing for new subscription
  → Create new MS entry: CCSPreload = Complete, OCSPreload = Complete
  → Failure: OCS routing activation fails
    → ALL subs (new + existing) for customer: RollBack = Y; RB_02a triggered

Stage: MG_01 batch sent, response not yet received
  → Provision on OCS
  → Create CCS account
  → Update NC routing to CCS for new subscription
  → New sub: Prov Sys = CCS; HUBCCSDate set
  → Create new MS entry: UpdateNC = Complete
  → Failure: NC routing update fails
    → New sub UpdateNC = Error; ALL subs for customer: RollBack = Y
```

### PR_02 — Deactivation During Co-Existence

```
Subscription with CCS provisioning system receives a deactivation SO
        │
        ▼
Deactivation SO proceeds normally through Hansen BAU flow
        │
For the NC service order generated during deactivation:
  → CCS-designated NC endpoint is used (identifies CCS as the active charging system)
  → Standard NC endpoint is NOT used (which defaults to OCS)
```

---

## 6. Domain Decision Rules

### OM_01 — New Customer Provisioning Matrix

> Applies WHEN HUB Provisioning System = BOTH or MIG AND the customer is new (not existing).

| OWS Create Order Prov Sys | Tariff Provisioning System | Provision On |
|--------------------------|---------------------------|-------------|
| NULL | OCS | OCS |
| NULL | CCS | CCS |
| OCS | OCS | OCS |
| OCS | CCS | OCS (OWS overrides Tariff) |
| CCS | OCS | CCS (OWS overrides Tariff) |
| CCS | CCS | CCS |

> OWS Create Order Prov Sys is NULL in the standard ordering flow. It is used only to manually force a specific provisioning system (e.g., UAT, friendly customers).

### OM_02 — Per-Stage Integration Rules

| Stage | OCS Provisioning | CCS Account Created | OCS Routing Activated | NC Routing Updated |
|-------|-----------------|--------------------|-----------------------|-------------------|
| IP_01 complete | Yes | No | No | No |
| PL_01 complete | Yes | Yes | No | No |
| PL_04 complete | Yes | Yes | Yes | No |
| MG_01 sent | Yes | Yes | Yes | Yes |

### PR_02 — Deactivation Routing Rule

- WHEN a subscription's provisioning system is CCS at the time of deactivation → the NC service request uses the CCS-designated endpoint
- WHEN a subscription's provisioning system is OCS → the standard NC endpoint is used (default behavior)

---

## 7. Error Conditions (Domain-Level)

### OM_02 — Add-to-Cohort Failures

| Stage | Failure Condition | Business Outcome |
|-------|-----------------|-----------------|
| PL_01 complete stage | CCS account creation fails for the new subscription | No MS entry for new sub; ALL existing subs for customer: RollBack = Y, RollbackReason = 'CCS preload failed' |
| PL_04 complete stage | OCS routing activation fails for the new subscription | ALL subs (new + existing) for customer: RollBack = Y, RollbackReason = 'OCS redirect failed'; RB_02a for new sub triggered immediately |
| MG_01 sent stage | NC routing update fails for the new subscription | New sub UpdateNC = Error; ALL subs for customer: RollBack = Y, RollbackReason = 'Network update failed' |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| OM_01 | Co-Existence Provisioning Determination — resolves which system (OCS or CCS) a new or upgrade order provisions on |
| OM_02 | Add to Cohort — incorporates a new subscription into an existing customer's migration cohort |
| PR_02 | Deactivation during co-existence — uses CCS-designated NC endpoint for CCS-provisioned subscriptions |
| HUB Provisioning System | System-level property — absolute authority over provisioning target; OCS / BOTH / MIG / CCS |
| Customer Provisioning System | Per-customer property — queried when HUB Prov Sys = BOTH or MIG, for existing customers |
| Tariff Provisioning System | Per-tariff property — queried when HUB Prov Sys = BOTH or MIG, for new customers |
| OWS Create Order Prov Sys | Override property — forces provisioning to OCS or CCS; NULL in standard flow |
| Co-Existence Period | When HUB Provisioning System = BOTH or MIG; a mix of OCS and CCS customers exist |
| CCS-Designated NC Endpoint | NC service order endpoint that identifies CCS as the active charging system |
| RB_02a | OCS rollback triggered automatically when OM_02 fails at OCS routing activation stage |
