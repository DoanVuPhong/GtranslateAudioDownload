# Domain Context — PAYM CCS Migration (Overview)

> **Intent:**
> This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> The content in this document MUST remain valid even if:
> - no test cases exist
> - no QA team exists
> - no specific delivery milestone exists
>
> **This is the overview file.** See area context files for detailed decision rules per job:
> - [ccs-paym-migration-identify-and-prepare.md](ccs-paym-migration-identify-and-prepare.md) — IP_01 Identify & Prepare
> - [ccs-paym-migration-preload.md](ccs-paym-migration-preload.md) — PL_01 + PL_02 CCS Preload
> - [ccs-paym-migration-dual-provisioning.md](ccs-paym-migration-dual-provisioning.md) — PL_03/PR_01 + PL_04
> - [ccs-paym-migration-cutover.md](ccs-paym-migration-cutover.md) — MG_01 Cutover
> - [ccs-paym-migration-post-cutover.md](ccs-paym-migration-post-cutover.md) — PM_01 + Reporting + MO_07
> - [ccs-paym-migration-rollback.md](ccs-paym-migration-rollback.md) — RB_01 ~ RB_03 Rollback
> - [ccs-paym-migration-coexistence.md](ccs-paym-migration-coexistence.md) — OM_01 + OM_02 + PR_02

---

## 1. Domain Overview

The PAYM CCS Migration domain describes the structured, multi-phase process by which PAYM subscribers are moved from the Online Charging System (OCS) to the Convergent Charging System (CCS). This is a one-time batch operation orchestrated by Hansen TM-HUB, involving file exchanges with CCS and Netcracker, and coordinated updates to OCS routing.

Migration proceeds through a defined sequence of jobs — each advancing the subscription's migration stage from initial identification and preparation through preloading on CCS, activating OCS routing, switching network routing, and finally deregistering from OCS.

Two cohort loading modes exist: **file-based** (a cohort file is delivered for processing) and **calendar-based** (the system automatically identifies eligible customers based on billing cycle schedules). A co-existence period applies during which new orders may be provisioned on either OCS or CCS depending on the customer's migration progress.

**Job catalog:**

| Job | Name | Area Context |
|-----|------|-------------|
| IP_01 | Identify & Prepare | [ccs-paym-migration-identify-and-prepare.md](ccs-paym-migration-identify-and-prepare.md) |
| PL_01, PL_02 | CCS Preload (Generate + Process Response) | [ccs-paym-migration-preload.md](ccs-paym-migration-preload.md) |
| PL_03 / PR_01 | Queued Change Replay + Dual Provisioning | [ccs-paym-migration-dual-provisioning.md](ccs-paym-migration-dual-provisioning.md) |
| PL_04 | OCS Routing Activation | [ccs-paym-migration-dual-provisioning.md](ccs-paym-migration-dual-provisioning.md) |
| MG_01 | Cutover (Fix-Forward) | [ccs-paym-migration-cutover.md](ccs-paym-migration-cutover.md) |
| PM_01 | Post-Cutover OCS Deregistration | [ccs-paym-migration-post-cutover.md](ccs-paym-migration-post-cutover.md) |
| RB_01, RB_02a, RB_02b, RB_03 | Rollback | [ccs-paym-migration-rollback.md](ccs-paym-migration-rollback.md) |
| OM_01 | Co-Existence Provisioning | [ccs-paym-migration-coexistence.md](ccs-paym-migration-coexistence.md) |
| OM_02 | Add to Cohort | [ccs-paym-migration-coexistence.md](ccs-paym-migration-coexistence.md) |
| PR_02 | Deactivation During Co-Existence | [ccs-paym-migration-coexistence.md](ccs-paym-migration-coexistence.md) |
| MO_07 | Migration Delay | [ccs-paym-migration-post-cutover.md](ccs-paym-migration-post-cutover.md) |
| RP_01, RP_02 | Reporting | [ccs-paym-migration-post-cutover.md](ccs-paym-migration-post-cutover.md) |

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| CCSMigrationBatch (MB) | Batch-level record tracking the migration date, cohort type, subscription count, and billing group for a group of customers migrating together |
| CCSMigrationStatus (MS) | Per-subscription record tracking migration stage, preload statuses, rollback flags, and provisioning system milestones throughout the migration lifecycle |
| CCSMigrationException (ME) | Per-subscription error record capturing failure details at each migration stage where an error occurs |
| Cohort | A group of customers scheduled for migration on the same Migration Date |
| MGDate | The scheduled migration date for a batch — the date when NC routing is switched from OCS to CCS |
| MGStage | The current migration stage of a subscription, progressing from Identify&Prepare through to OCSDereg or Rollback |
| CCSSUBID | The CCS-assigned subscription identifier, derived at IP_01 time from the subscription key and stored on the MS record |
| SubDomain | The CCS subdomain (SD11 or SD12) assigned to a subscription based on the customer number; all subscriptions under the same customer use the same subdomain |
| Queue From HITransactionID | A watermark set during PL_01 capturing the last Service Order ID at preload file generation time; used by PL_03 (PR_01) to identify changes raised after preload that need to be replayed on CCS |
| HUBBOTHDate | Timestamp set on the MS record when PL_03 (PR_01) completes its initial queued-change replay. Records when dual provisioning began — does NOT indicate the subscription's provisioning system property has been changed |
| HUBCCSDate | Timestamp set on the MS record when MG_01 processes the NC response, indicating the subscription's provisioning system has been changed to CCS |
| Fix-Forward | MG_01 operating mode: once NC migration is initiated, all subscriptions advance to CCS provisioning regardless of individual NC response status. Failures are resolved by the NC team without reversing the migration |
| Dual Provisioning | The period between PL_03 (PR_01) initial completion and MG_01 response, during which in-flight service orders are applied to both OCS and CCS |
| HUB Provisioning System | A system-level property controlling which charging system receives provisioning for all new orders (OCS / BOTH / MIG / CCS); this property changes as migration progresses |
| Customer Provisioning System | A per-customer property queried when HUB Provisioning System is BOTH or MIG, to determine whether an existing customer's new orders go to OCS or CCS |
| Tariff Provisioning System | A per-tariff property queried when HUB Provisioning System is BOTH or MIG, to determine which system a brand-new customer is provisioned on |
| Preload Reconciliation | A TM-driven process that validates CCS preload data against DataMart and OCS data before Migration Date, with the option to manually roll back nominated subscriptions |
| PAYMMIGBATCHSIZE | Configuration property defining the maximum number of PAYM subscriptions per calendar-based migration batch; when adding the next customer's subscriptions would cause this limit to be exceeded, that customer is deferred to a new batch — no partial customer loading |
| PAYMDAYSBEFOREBILLRUN | Configuration property (negative integer) defining how many days before the bill run event date the calendar-based IP_01 job runs |
| Stop Migration | A configuration property that, when active, prevents IP_01 and all preload jobs (PL_01 through PL_04) from executing |
| CCSVALBG | Configuration property controlling whether billing group validation is applied during IP_01 file-based loading |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Migration granularity is per customer, not per subscription | If any subscription belonging to a customer fails validation or a migration step, all subscriptions for that customer are treated as a unit — either all proceed or all are excluded or rolled back |
| MG_01 operates in fix-forward mode | Once NC migration is initiated, all subscriptions advance to CCS provisioning regardless of NC response status per subscription. There is no automated rollback after MG_01 |
| HUBBOTHDate does not indicate a provisioning system change | HUBBOTHDate records when queued changes were replayed on CCS; the subscription's provisioning system property is not changed until HUBCCSDate is set by MG_01 |
| Rollback scope is within a Migration Batch | Rollback steps never cross batch boundaries — subscriptions from different batches are rolled back independently |
| Calendar-based batches never include hybrid billing groups | Hybrid billing groups are excluded from calendar-based cohort selection at all times |
| Preload file generation captures subscription state at point-in-time | PL_01 generates files based on subscription state at the moment of file generation; changes after that point are queued for replay by PL_03 (PR_01) and are not included in the original preload |
| All subscriptions for a customer use the same SubDomain assignment | SubDomain is derived from the customer number and must be consistent across all entity types generated for that customer in the preload |
| OCS pre-deregistration (PM_01) includes subscriptions with NC update errors | In fix-forward mode, subscriptions with NC update errors are assumed to be resolved by the NC team and are included in OCS pre-deregistration |

---

## 4. Domain State Model

### Per-Subscription Migration Stage (MGStage)

| Stage | Entered When | Exits To |
|-------|-------------|----------|
| Identify&Prepare | IP_01 loads subscription into MS | CCSPreLoad (after PL_01 generates files) |
| CCSPreLoad | PL_02 confirms CCS preload success | QueuedChanges (after PL_03 (PR_01) initial run) |
| QueuedChanges | PL_03 (PR_01) initial run completes successfully | OCSPreLoad (after PL_04 confirms success) |
| OCSPreLoad | PL_04 OCS routing activation confirmed | Migration (after MG_01 processes NC response) |
| Migration | MG_01 processes NC response — success or fix-forward | OCSDereg (after PM_01 completes) |
| OCSDereg | PM_01 completes successfully | Terminal state |
| Rollback | RB_03 reverses CCS preload for a rollback-flagged subscription | Terminal state |

### Per-Step Status Fields (on CCSMigrationStatus)

Each step has its own status field that transitions through: NULL → Sent → Complete / Error

| Field | Set to Sent By | Set to Complete / Error By |
|-------|---------------|---------------------------|
| CCSPreload | PL_01 | PL_02 response |
| OCSPreload | PL_04 | PL_04 response |
| UpdateNC | MG_01 | MG_01 response |
| PreDeregOCS | PM_01 | PM_01 response |

### Rollback Flag

The RollBack flag on the MS record is set when a migration step fails for a customer's subscription. The flag remains active unless IP_01 reloads the subscription for a retry (file-based: explicit re-inclusion; calendar-based: re-evaluation on next run). While RollBack is active, the subscription is excluded from further migration job processing.

---

## 5. Domain Interaction Flow (Conceptual)

### System Landscape

```
Cohort File ──→ A2A Interface ──┐
(File-Based)                    ├──→ IP_01 (Identify & Prepare)
Calendar-Based Schedule ────────┘
                                    │
                            CCSMigrationBatch (MB)
                            CCSMigrationStatus (MS)
                                    │
               ┌────────────────────┼──────────────────┐
               ▼                    ▼                  ▼
          PL_01 ~ PL_04       MG_01 (NC Migration)  PM_01 (OCS Pre-Deregistration)
          (Preload Jobs)       (Fix-Forward)         (Post-Migration)
               │                    │
          Hansen → CCS         CCS → Hansen          Rollback: RB_01 ~ RB_03
          (Batch Files)        (Response Files)      Reporting: RP_01, RP_02
```

### Migration Phase Summary

| Phase | Jobs | Key System Interaction |
|-------|------|-----------------------|
| Preparation | IP_01 | Hansen TM-HUB identifies and loads eligible subscriptions into migration records |
| CCS Preload | PL_01, PL_02 | Hansen generates batch files → CCS processes → Hansen records response |
| Queued Changes & OCS Routing | PL_03/PR_01, PL_04 | Hansen replays post-preload service orders on CCS; OCS routing flag activated |
| NC Migration | MG_01 | Hansen delivers migration batch to Netcracker; network routing switches OCS → CCS (fix-forward) |
| Post-Migration | PM_01 | Hansen initiates OCS pre-deregistration |
| Rollback (when needed) | RB_01~RB_03 | Preload steps reversed in reverse order within the batch |
| Co-Existence | OM_01, OM_02, PR_02 | New orders routed to correct system; new subscriptions added to cohort |

For detailed decision rules, interaction flows, and error conditions per job, see the area context files listed in §1.

---

## 6. Domain Decision Rules

> This section covers **cross-cutting rules only** — rules that apply across all migration jobs.
> Per-job decision rules are in the respective area context files.

### Per-Customer Atomicity

WHEN any subscription belonging to a customer fails validation or a migration step → all subscriptions for that customer are subject to the same outcome (exclusion or rollback). No partial customer migration is permitted.

### Rollback Scope

Rollback steps apply only within the scope of a single Migration Batch. Subscriptions from different batches are rolled back independently.

### Stop Migration

WHEN the Stop Migration property is active → IP_01 does not accept new cohorts and all preload jobs (PL_01 through PL_04) do not execute. MG_01 and PM_01 are not blocked by this property.

### Fix-Forward Post-MG_01

Once MG_01 delivers the NC migration batch, there is no automated rollback of the network routing change. All subscriptions advance to CCS provisioning regardless of individual NC response status.

---

## 7. Error Conditions (Domain-Level)

> This section covers **cross-cutting error patterns only**.
> Per-job error conditions are in the respective area context files.

| Condition | Business Outcome |
|-----------|-----------------|
| A migration step fails for any subscription of a customer | All subscriptions for that customer are marked for rollback; migration does not proceed for that customer |
| Rollback mechanism itself fails (RB_02a, RB_03) | Exception record created; rollback status set to Error; migration team investigates |
| MG_01 NC response contains failures (fix-forward) | Subscription advances to CCS provisioning regardless; NC team resolves failures manually |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| PAYM | Pay Monthly — the customer segment being migrated from OCS to CCS |
| CCS | Convergent Charging System (Matrixx) — the migration target system |
| OCS | Online Charging System — the source system from which PAYM customers are migrated |
| NC | Netcracker — the network management system; subscription routing is switched from OCS to CCS as part of MG_01 |
| Nokia UDB | Nokia network database updated as part of NC migration (MG_01) |
| SMSCM | SMS Centre Manager updated as part of NC migration (MG_01) |
| PCRF | Policy and Charging Rules Function updated as part of NC migration (MG_01) |
| MFT | Managed File Transfer — the mechanism for exchanging batch files between Hansen and CCS |
| A2A Interface | File ingestion component that picks up cohort files for processing |
| CCSMigrationBatch (MB) | Batch-level migration record tracking migration date, cohort type, and subscription count |
| CCSMigrationStatus (MS) | Per-subscription migration state record |
| CCSMigrationException (ME) | Per-subscription error detail record |
| Cohort | A group of customers migrating together on the same Migration Date |
| MGDate | The scheduled migration date for a batch |
| MGStage | Migration stage value on the MS record — tracks progression through the lifecycle |
| RollBack | Flag on the MS record indicating a subscription has been excluded from migration due to a failure |
| RollbackReason | Text on the MS record describing why rollback was applied |
| CCSPreLoad | CCS preload status field on the MS record (NULL → Sent → Complete / Error) |
| OCSPreload | OCS routing activation status field on the MS record |
| UpdateNC | NC routing update status field on the MS record |
| PreDeregOCS | OCS pre-deregistration status field on the MS record |
| CCSSUBID | CCS subscription identifier — derived from the subscription key and set during IP_01 |
| PAYMMIGBATCHSIZE | Maximum number of PAYM subscriptions per calendar-based migration batch |
| PAYMDAYSBEFOREBILLRUN | Negative integer — number of days before the bill run event date when calendar-based IP_01 runs |
| IP_01 | Identify & Prepare — the first migration job; validates and loads subscriptions into migration records |
| PL_01 | Preload Job 1 — generates Hansen → CCS preload batch files |
| PL_02 | Preload Job 2 — processes CCS preload response |
| PL_03 (PR_01) | Combined preload / dual-provisioning job — replays queued changes on CCS and maintains dual provisioning until MG_01 |
| PL_04 | Preload Job 4 — activates OCS migration routing effective from Migration Date |
| MG_01 | Migration Job — delivers NC migration batch, switching routing from OCS to CCS (fix-forward) |
| PM_01 | Post-Migration Job — initiates OCS pre-deregistration |
| RB_01 | Rollback — NC Migration routing reversal |
| RB_02a | Rollback — OCS routing reset, applied inline per customer (triggered automatically on failure) |
| RB_02b | Rollback — OCS routing reset, applied via batch (triggered manually by migration team) |
| RB_03 | Rollback — CCS preload reversal, applied via batch file (triggered automatically after MG_01) |
| RP_01 | Report — delta extract of change service orders from the current billing period |
| RP_02 | Report — delta extract of migration status table changes since the last extract |
| MO_07 | Migration Delay — reschedules a batch to a later migration date |
| PR_02 | Service Order Changes — deactivation during co-existence using the CCS-designated NC endpoint |
| OM_01 | Co-Existence Provisioning — determines provisioning system for new and upgrade orders during migration |
| OM_02 | Add to Cohort — incorporates a new subscription into the migration for a customer already in a migration cohort |
| HUB Provisioning System | System-level property controlling provisioning target for all new orders (OCS / BOTH / MIG / CCS) |
| Customer Provisioning System | Per-customer property queried when HUB Provisioning System is BOTH or MIG |
| Tariff Provisioning System | Per-tariff property queried for new customers when HUB Provisioning System is BOTH or MIG |
| SubDomain | CCS subdomain assignment (SD11 or SD12) derived from the customer number |
| HUBBOTHDate | Timestamp set by PL_03 (PR_01) — records when queued changes were applied to CCS; does not indicate provisioning system change |
| HUBCCSDate | Timestamp set by MG_01 — records when the subscription provisioning system was changed to CCS |
| Queue From HITransactionID | Last Service Order ID captured during PL_01; used by PL_03 (PR_01) to identify and replay subsequent changes on CCS |
| Fix-Forward | MG_01 operating mode — migration advances for all subscriptions regardless of NC response status |
| Dual Provisioning | Period between PL_03 (PR_01) initial completion and MG_01 response where in-flight orders are provisioned on both OCS and CCS |
| Preload Reconciliation | TM-driven validation of CCS preload data before Migration Date, with option to manually roll back nominated subscriptions |
| Stop Migration | Configuration property that prevents IP_01 and all preload jobs from executing when active |
| CCSVALBG | Configuration property controlling whether billing group validation applies during IP_01 file-based loading |
| Failure Ratio | Configured threshold — when the PR_01 error rate exceeds this value, an alert notification is issued |
| PSV | Pipe-Separated Values — the format used for cohort input files |
| Safety Buffer (SB) | Consumption limit type — caps monthly spend; mapped to CCS as part of PL_01 preload |
| High Usage Limit (HUL) | Consumption limit type — caps monthly spend; mapped to CCS as part of PL_01 preload |
