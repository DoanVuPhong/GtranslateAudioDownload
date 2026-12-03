# Domain Context — PAYM CCS Migration: Rollback (RB_01 ~ RB_03)

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [ccs-paym-migration-overview.md](ccs-paym-migration-overview.md) for shared concepts, invariants, and the full migration state model before reading this file.

---

## 1. Domain Overview

Rollback reverses migration preload steps when a subscription fails at any point before MG_01 completes. The rollback mechanism undoes CCS preload and OCS routing changes in reverse order from the point of the last successful step.

There are four rollback operations:

- **RB_01** — NC Migration rollback. Used when MG_01 responses need to be reversed at the network level. This is a manual process performed by the NC team.
- **RB_02a** — OCS Preload Rollback (inline, per customer). Triggered automatically and immediately when PL_04, PR_01, or OM_02 fail. Resets the OCS migration routing flag for the affected customer.
- **RB_02b** — OCS Preload Rollback (batch, manual). Triggered by the migration team during reconciliation or other manual rollback scenarios. Uses the same mechanism as RB_02a but processes a batch of subscriptions.
- **RB_03** — CCS Preload Rollback (batch file). Triggered automatically after MG_01 response processing for all rollback-flagged subscriptions in the batch. Reverses the CCS preload by sending a rollback instruction file to CCS.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| RollBack Flag | Boolean flag on the CCSMigrationStatus record — when active, the subscription is excluded from all subsequent migration job processing |
| RollbackReason | Text field on CCSMigrationStatus recording why rollback was applied |
| RB_01 | NC Migration rollback — reverses network routing changes; manual NC team operation |
| RB_02a | OCS Preload Rollback (inline/per customer) — resets OCS migration routing for one customer; triggered automatically on failure |
| RB_02b | OCS Preload Rollback (batch/manual) — resets OCS migration routing for multiple customers; triggered manually by the migration team |
| RB_03 | CCS Preload Rollback (batch file) — reverses CCS preload for rollback-flagged subscriptions; triggered automatically after MG_01 |
| Rollback Scope | Rollback applies only within a single Migration Batch — subscriptions from different batches are always rolled back independently |
| Reconciliation Rollback | Manual rollback initiated by the migration team after Preload Reconciliation findings |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Rollback applies within a Migration Batch only | Rollback never crosses batch boundaries; subscriptions from different batches are rolled back independently |
| Rollback reverses steps in reverse order | RB_03 (CCS) is only executed for subscriptions that have been successfully preloaded on CCS; OCS routing (RB_02a/b) is only reset for subscriptions with OCS routing already activated |
| No automated rollback after MG_01 | Once MG_01 advances subscriptions to CCS provisioning (fix-forward), there is no automated system rollback. Post-MG_01 corrections are manual |
| RB_02a is immediate and inline | RB_02a fires synchronously at the point of PL_04, PR_01, or OM_02 failure — not deferred to a separate job |
| RB_03 is automatic post-MG_01 | RB_03 always runs after MG_01 response processing, regardless of whether any subscriptions are marked for rollback — it simply processes all RollBack = Y subscriptions in the batch |
| Rollback failure creates an exception record but does not block migration | If RB_02a or RB_03 fails for a subscription, the failure is recorded in CCSMigrationException; the rollback status is set to Error |

---

## 4. Domain State Model

### Rollback Flag Lifecycle

| Event | RollBack | RollbackReason |
|-------|---------|---------------|
| CCS preload failure (PL_02 or OM_02) | → Y | 'CCS preload failed' |
| Rollback retry via IP_01 (re-inclusion) | → cleared | — |
| OCS routing failure (PL_04 or OM_02) | → Y | 'OCS redirect failed' |
| NC update failure (OM_02) | → Y | 'Network update failed' |
| Queued change CCS failure (PL_03 initial run) | → Y | 'Queue order failed' |
| BAU order CCS failure (PR_01 dual provisioning) | → Y | 'BAU order failed' |
| Deactivation during migration (PR_01) | → Y | 'Deactivation' |
| Manual — Reconciliation | → Y | 'Reconciliation' |
| Manual — Post-migration | → Y | 'Post Migration' |

### CCSPreload Status After RB_03

| RB_03 Response | CCSPreload | MGStage |
|---|---|---|
| CCS rollback success | → Rollback | → Rollback (terminal) |
| CCS rollback failure | → Rollback Error | Unchanged |

### OCSPreload Status After RB_02a / RB_02b

| Rollback Result | OCSPreload |
|---|---|
| OCS confirms reset | → Rollback |
| OCS returns failure | → Rollback Error |

---

## 5. Domain Interaction Flow (Conceptual)

### Rollback Trigger Map

```
Migration Stage                Automatic Rollback Trigger
───────────────                ──────────────────────────
PL_02 (CCS response)       →   Mark RollBack = Y (RB_03 handles later)
PL_03 initial run failure  →   RB_02a triggered immediately
PR_01 dual prov. failure   →   RB_02a triggered immediately
PL_04 OCS failure          →   RB_02a triggered immediately
MG_01 response complete    →   RB_03 triggered automatically
                               (for all RollBack = Y in batch)
Manual — Reconciliation    →   Migration team sets RollBack = Y
                               → Included in RB_02b (manual batch)
                               → Included in RB_03
```

### RB_02a — OCS Routing Reset (Inline, Per Customer)

```
Triggered: PL_04 failure, PR_01 failure, or OM_02 failure
Scope: all subscriptions for the affected customer

For each eligible subscription (OCSPreload = Complete, RollBack = Y):
  Hansen signals OCS to deactivate migration routing for the subscription
  (routing reset — effective immediately)
        │
  OCS confirms reset:
    → OCSPreload = Rollback
    → Subscription provisioning system set back to OCS

  OCS returns failure:
    → OCSPreload = Rollback Error
    → Exception record created in ME
```

### RB_02b — OCS Routing Reset (Batch, Manual)

```
Triggered: migration team action (reconciliation or other manual decision)
Scope: all subscriptions where RollBack = Y, OCSPreload = Complete,
       and UpdateNC = NULL or rollback

Same mechanism as RB_02a — Hansen sends a batch OCS reset instruction
Success → OCSPreload = Rollback; provisioning system = OCS
Failure → OCSPreload = Rollback Error; exception record created
```

### RB_03 — CCS Preload Rollback (Batch File)

```
Triggered: automatically after MG_01 response processing
Scope: all subscriptions in the batch where RollBack = Y,
       CCSPreload = Complete, and OCSPreload = NULL or Rollback

Hansen generates a rollback instruction file → delivered to CCS
        │
CCS processes rollback and returns per-subscription response:
  Success:
    → CCSPreload = Rollback
    → MGStage → Rollback (terminal state)

  Failure:
    → CCSPreload = Rollback Error
    → Exception record created in ME

Reporting (RP_01, RP_02) triggered
Processing summary notification issued
```

---

## 6. Domain Decision Rules

### Rollback Eligibility

- WHEN RollBack = Y AND CCSPreload = Complete AND OCSPreload = NULL or Rollback → eligible for RB_03 (CCS rollback)
- WHEN RollBack = Y AND OCSPreload = Complete AND UpdateNC = NULL or Rollback → eligible for RB_02 (OCS routing reset)

### Rollback Reason Assignment

| Trigger | Scope | RollbackReason |
|---------|-------|---------------|
| CCS preload failure (PL_02 or OM_02) | All subs for customer | 'CCS preload failed' |
| OCS routing failure (PL_04 or OM_02) | All subs for customer | 'OCS redirect failed' |
| NC routing update failure (OM_02) | All subs for customer | 'Network update failed' |
| Queued change CCS failure at PL_03 initial run | All subs for customer | 'Queue order failed' |
| BAU order CCS failure during PR_01 | All subs for customer | 'BAU order failed' |
| Subscription deactivated before PL_03 initial run | Deactivated sub only | 'Deactivation' |
| Manual — reconciliation decision | Nominated subs | 'Reconciliation' |
| Manual — post-migration | Nominated subs | 'Post Migration' |

### Post-Rollback Retry

- WHEN a subscription has RollBack = Y AND is reloaded by IP_01 (file-based re-inclusion or calendar-based re-evaluation) → the rollback flag is cleared and new MS records are created for retry; old MS records with RollBack = Y remain for audit

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| RB_02a OCS reset fails for a subscription | OCSPreload = Rollback Error; exception record created; migration team investigates |
| RB_02b OCS batch reset fails for a subscription | OCSPreload = Rollback Error; exception record created |
| RB_03 CCS rollback fails for a subscription | CCSPreload = Rollback Error; exception record created; migration team investigates |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| RollBack | Flag on CCSMigrationStatus — when active, subscription is excluded from all migration jobs |
| RollbackReason | Text on CCSMigrationStatus recording the reason rollback was applied |
| RB_01 | NC Migration rollback — manual NC team process to reverse network routing |
| RB_02a | OCS Preload Rollback (inline) — automatic, per customer, triggered on PL_04/PR_01/OM_02 failure |
| RB_02b | OCS Preload Rollback (batch) — manual migration team trigger for reconciliation or bulk rollback |
| RB_03 | CCS Preload Rollback (batch file) — automatic, triggered after MG_01, for all RollBack = Y in the batch |
| Rollback Scope | Always within a single Migration Batch; never crosses batch boundaries |
| Reconciliation Rollback | Manual rollback applied after Preload Reconciliation findings |
| OCSPreload = Rollback | OCS routing has been successfully reset |
| OCSPreload = Rollback Error | OCS routing reset failed |
| CCSPreload = Rollback | CCS preload has been successfully reversed |
| CCSPreload = Rollback Error | CCS preload reversal failed |
| MGStage = Rollback | Terminal migration stage — subscription has been successfully rolled back |
| CCSMigrationException (ME) | Per-subscription error record created when rollback mechanism fails |
