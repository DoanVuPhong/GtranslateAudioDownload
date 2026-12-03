# Domain Context — CCS PAYM Migration

> **Namespace:** `domain-context/ccs-paym-migration/`
> 
> **Scope:** CCS PAYM migration (one-time batch operation to move PAYM subscribers onto Convergent Charging System).
> 
> **BAU domain:** See [`domain-context/ccs-paym/`](../ccs-paym/) for ongoing post-migration operations.

---

## Structure

| File | Domain | Covers |
|------|--------|--------|
| [ccs-paym-migration-overview.md](ccs-paym-migration-overview.md) | Migration Overview | Architecture, shared concepts, invariants, state model, phase summary, cross-cutting rules, full glossary |
| [ccs-paym-migration-identify-and-prepare.md](ccs-paym-migration-identify-and-prepare.md) | IP_01 — Identify & Prepare | File-based mode, calendar-based mode, file validation rules, subscription selection, batch size, existing batch handling |
| [ccs-paym-migration-preload.md](ccs-paym-migration-preload.md) | PL_01 + PL_02 — CCS Preload | Preload file generation, SubDomain, rollover data balance, pending SO handling, SB/HUL mapping, CCS response processing |
| [ccs-paym-migration-dual-provisioning.md](ccs-paym-migration-dual-provisioning.md) | PL_03/PR_01 + PL_04 — Dual Provisioning | Queued change replay, dual provisioning routing, failure handling, failure ratio, OCS routing activation |
| [ccs-paym-migration-cutover.md](ccs-paym-migration-cutover.md) | MG_01 — Cutover | Fix-forward mode, NC batch, five response statuses, provisioning system change, HUBCCSDate, RB_03 trigger |
| [ccs-paym-migration-post-cutover.md](ccs-paym-migration-post-cutover.md) | PM_01 + Reporting + MO_07 — Post-Cutover | OCS pre-deregistration, RP_01/RP_02 delta reports, preload reconciliation, migration delay rescheduling |
| [ccs-paym-migration-rollback.md](ccs-paym-migration-rollback.md) | RB_01 ~ RB_03 — Rollback | Rollback flag lifecycle, RB_02a (inline/automatic), RB_02b (batch/manual), RB_03 (CCS preload reversal), rollback reasons |
| [ccs-paym-migration-coexistence.md](ccs-paym-migration-coexistence.md) | OM_01 + OM_02 + PR_02 — Co-Existence | Provisioning determination matrix, add-to-cohort per migration stage, deactivation during co-existence |

---

## Rules

1. **ccs-paym-migration-overview.md** is wide and shallow — shared concepts, invariants, state model, job catalog, cross-cutting rules, glossary.
2. **Each area file** is narrow and deep — one job or related job group, full decision rules, state model, error conditions.
3. **File naming:** all files use the `ccs-paym-migration-` prefix to distinguish from future `ccs-payg-migration-` files.
4. **No overlap** — shared concepts live in overview; area files reference overview for cross-cutting rules.
5. **All files follow** the mandatory template: `references/templates/domain-context-template.md`
6. **Test-agnostic** — no Jira IDs, AC references, test steps, or verification actions.

---

## Naming Convention

Migration domains are kept in separate folders from their BAU counterparts because:
- Migration is a one-time operation, not recurring behavior
- Future: `ccs-payg-migration/` will follow the same pattern alongside `ccs-payg/`
