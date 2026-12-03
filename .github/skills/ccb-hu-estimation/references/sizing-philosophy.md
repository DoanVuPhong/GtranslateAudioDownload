# Sizing Philosophy

## Core Principles

- **Prefer ranges over single numbers** (man-days mode)
- **Target the most likely outcome** — base central estimate on evidence; do not systematically bias up or down. The range communicates risk; do not inflate the midpoint to compensate
- **Every component must be traceable** to: codebase evidence, Jira analog, DB verification, or explicit assumption. Assumption-backed is acceptable; unjustified is not
- **Symmetric range for unknowns** — Low = clean-run best case, Likely = evidence midpoint, High = realistic worst case (discovered complexity, rework loop, integration surprise)
- **Avoid both under- and over-estimation** — under-estimates cause deadline pressure and quality shortcuts; over-estimates erode trust. A calibrated estimate, not a padded one, is the goal
- **Named buffers only** — add buffer for specific identified risks (e.g. "+0.5 PD — no test coverage for this module"). Document every buffer with its reason. No blanket % uplift

## T-Shirt Scale

| Size | Range | Description |
|------|-------|-------------|
| XS | < 10 PD | Trivial, isolated impact |
| S | 10–20 PD | Small feature, targeted fix across a few components |
| M | 21–50 PD | Medium feature, multiple components or integrations |
| L | 51–100 PD | Large feature, significant cross-team/cross-repo scope |
| XL | 101–200 PD | Very large, major architectural or cross-system change |
| XXL | 201–500 PD | Programme-scale, multiple large features or new subsystem |
| U | 500+ PD | Unbounded — decomposition required |

## Human Engineering Overhead

All estimates assume **human engineers** (not AI-assisted). Factor in:

| Overhead | Budget |
|---|---|
| Context switching / ramp-up | +0.5–1 PD per major component touched first time |
| Code review cycles | 15–20% of dev effort |
| Meetings & coordination | 10–15% on multi-day tasks |
| Environment & tooling friction | 10% on tasks involving deployment |
| Manual regression testing | Scales with change surface area |
| Documentation & handoff | READMEs, Confluence, runbooks, release notes |
| Rework allowance | ≥1 round per major deliverable |

### Parallelization Note

Estimates are in **person-days** (PD), not elapsed/calendar days. Multiple workstreams (Dev, QA, Auto, DevOps) can execute in parallel where dependencies allow. When producing the estimate:
- Do NOT reduce PD totals because workstreams overlap.
- Elapsed time is NOT derived from PD (see §Elapsed-Time below if requested).
- If user asks for a timeline/schedule, state: "PD estimates are effort-based. Elapsed time depends on team size and parallelization. A typical parallelization factor for CCB-HU is 0.6–0.8x of the longest-path workstream for overall elapsed duration."

## Workstreams

| Workstream | Covers |
|---|---|
| **Dev** | Implementation, code review, rework |
| **QA** | Manual testing, regression, UAT support |
| **Auto** | Robot Framework test authoring/updating |
| **DevOps** | CI/CD, Docker, Terraform, ECS config changes |

### Dev Sizing Heuristics
- 1 PD per Minor code change (< 50 LOC, single file, well-tested area)
- 2–3 PD per Moderate change (multi-file, cross-package, existing patterns)
- 5–8 PD per Major change (new service/module, integration work, schema changes)
- Add 15–20% for code review cycles (1–2 rounds typical)
- Add 0.5–1 PD ramp-up per unfamiliar component touched for the first time

### QA Sizing Heuristics
- Count test scenarios from acceptance criteria (typically 3–8 scenarios per requirement)
- 0.5 PD per simple test scenario (happy path, single validation)
- 1 PD per complex test scenario (multi-step, data setup, cross-system validation)
- Add 1–2 PD per environment for environment-specific regression
- Add 1 PD for test data preparation if no existing fixtures available
- UAT support: 0.5–1 PD per UAT cycle (typically 1–2 cycles)
- Regression scope: 0.25 PD per affected area for regression validation

### Auto Sizing Heuristics
- 1 PD per simple Robot Framework test case (existing keywords, single API call)
- 2–3 PD per complex test case (new keywords required, multi-step flow, async polling)
- 0.5 PD per new reusable keyword (atomic, well-scoped)
- 1–2 PD per new request template (XML/JSON template creation + validation)
- Add 1 PD for data seeding/fixture creation if test data doesn't exist
- Maintenance: 0.5 PD per existing test suite impacted by the change
- If no existing test coverage (greenfield): multiply by 1.5x for framework setup overhead

### DevOps Sizing Heuristics
- 0.5 PD per Terraform variable/config change (existing module, no structural change)
- 1–2 PD per new Terraform resource or module modification
- 1 PD per Docker image change (Dockerfile update, build pipeline adjustment)
- 2–3 PD per new ECS service or significant task definition change
- 1 PD per environment for propagation (typically: dev → auto → ready → test → UAT → prod)
- 0.5 PD for CI/CD pipeline updates (Jenkins job config, Allure integration)
- Add 1–2 PD for secrets management or networking changes

### Removal / Decommission Sizing Heuristics

All heuristics above assume **additive** work. Removal, decommission and simplification have a different
effort shape and must never be sized by reusing the additive numbers.

**First, classify every requirement by change direction: Add / Modify / Remove / Decommission.** Record the
direction per requirement in the spec. If the direction is not stated in the source, it is an assumption —
apply the fidelity cap in §Confidence Baseline Formula.

| Change type | Dev | Notes |
|---|---|---|
| Delete a validation/condition from an existing check | 0.25–0.5 PD each | Locate, remove, amend unit tests |
| Narrow an existing error/response code (code retained, semantics reduced) | 0.5 PD each | No contract change when the code itself is kept |
| Remove a method/procedure and update its callers | 1–2 PD | Scales with caller count from the hidden-consumer search (1h) |
| Decommission a system property / config key | 0.5–1 PD | Plus 0.25 PD per environment to remove and verify |
| Remove a service, module or endpoint | 3–5 PD | Includes deprecation notice and consumer migration |
| Data cleanup / backfill for a removed feature | 1–3 PD | Only when historical rows must be reconciled |

**Rules for removal work:**

- **Dev drops; QA does not.** Dev effort is typically well below the additive equivalent, but QA is at or
  above it — the risk lies in what must *still* work, not in what was deleted. Expect QA ≥ Dev on pure
  removals and size regression accordingly.
- **Cost is driven by consumers, not by lines deleted.** Run the hidden-consumer search (1h) *before* sizing.
- **Contract impact must be evidenced, not assumed.** If the source states there are no schema/XSD/API/
  interface changes, record that verbatim and size accordingly. Do not add speculative contract, migration
  or versioning work.
- **No phantom line items.** If the estimate contains work that is not traceable to a requirement in the
  source, delete it (see `process.md` §Phase 1→2 Gate). "They'll probably also need to…" is not a requirement.
- **Auto**: removal usually means *deleting or amending* existing suites — 0.25–0.5 PD per suite touched —
  not authoring new cases. Do not apply the 1.5x greenfield multiplier to removal work.
- **DevOps**: decommission changes still propagate per environment. Do not zero out DevOps.
- **Supporting requirements** (regression support, witness testing, integration test support, production
  rollout support, security review) are frequently the *largest* share of a decommission SOW. Size them as
  first-class line items against their own requirement IDs — never fold them into Dev.
- **Sanity check**: if a removal-only scope sizes larger than the equivalent additive scope, the estimate is
  wrong. Re-derive it from the requirements before reporting.

## Confidence Scale

| Level | Score | Criteria |
|---|---|---|
| High | 80–100% | Full codebase evidence + Jira analogs + DB verified |
| Med | 50–79% | Partial evidence, some assumptions |
| Low | < 50% | Significant unknowns, no analogs, missing design |

Provide a confidence % for **each workstream** AND the overall estimate with justification.

### Confidence Baseline Formula

Start at **40%** (minimum — requirements extracted but no verification).

Apply increments from Phase 1 evidence steps:

| Evidence step | Increment | Cap |
|---|---|---|
| 1d: Jira analog found with actuals | +10% | — |
| 1e: Nova RAG code mapping (per requirement matched) | +3% each | +15% total |
| 1g: DB verification confirms data path | +5% per query | +10% total |
| 1h: Hidden consumer search (no surprise consumers found) | +5% | — |
| 1i: Automated test coverage found | +5% | — |
| 1j: Existing estimate validated | +3% | — |
| 1k: Historical analog breakdown available | +5% | — |
| 1l: Lateral sweep — no new components found | +3% | — |
| 1m: Confluence cross-ref confirms scope | +3% | — |
| 1n: Newly discovered components validated | +2% each | +6% total |

**Maximum theoretical confidence: 95%** — never claim 100% on a pre-implementation estimate.

**Deductions:**
- Nova RAG unavailable (used local search only): −10%
- No Jira analogs found: −5%
- Ambiguous requirements flagged but unresolved: −5% per ambiguous item, cap −15%
- Stopping criteria hit (any step): −2% per limit reached

### Requirement-Fidelity Cap (overrides all increments)

The increments above measure the **quantity** of evidence gathered. They say nothing about whether the
requirements themselves are correct. Volume of research around a misread requirement produces a confident
wrong answer. Before reporting any figure, apply these caps:

| Condition | Cap |
|---|---|
| Requirements were not extracted from a source document/ticket at all (inferred from filename, title or summary line) | **Not permitted** — hard stop, see `process.md` §Phase 1→2 Gate |
| Change direction (Add / Modify / Remove / Decommission) inferred rather than stated in the source | 50% |
| Any in-scope requirement is assumption-derived rather than quoted from the source | 55% |
| Source read only in part (e.g. requirements table extracted, detailed sections not read) | 70% |
| All analogs cited are "referenced, not verified" (snippet-only, see `evidence-gathering.md` §Analog Evidence Depth) | 65% |

Caps are not additive — apply the **lowest** applicable cap. A large increment total cannot lift confidence
above it. State which cap was applied and why in §17 Calibration Notes.

## Estimation Heuristics

Use these evidence-based signals when sizing. Do not overfit to any single signal.

| Signal | What it means |
|---|---|
| **Change direction** | Add / Modify / Remove / Decommission / Support. Removal and decommission scopes size lower on Dev and higher on QA — see §Removal / Decommission Sizing Heuristics |
| **Change surface area** | Number of components/services/repos touched (from code touch map) |
| **Integration complexity** | External systems, data migration, backward compatibility |
| **Test complexity** | Availability of test harnesses, RobotFW coverage, data seeding needs |
| **Deployment complexity** | Terraform/ECS configs, secrets, networking, blue/green, rollbacks |
| **Legacy tax** | VB/.NET interop, tight coupling, lack of modularity, manual regression burden |
| **Cross-team dependency** | Coordination with other teams (DBA, DevOps, Tesco) adds lead time |
| **Historical overrun factor** | If Jira analogs show actuals > estimates, apply the observed ratio |

## Batch / Multi-Ticket Deduction Formula

When estimating multiple tickets that share code areas:

```
Deduction = Σ(overlap_area_effort × overlap_factor)

Where:
- overlap_area_effort = effort for the shared component in ticket N (N > 1)
- overlap_factor:
  - Same file / same procedure: 0.50 (50% deduction — context already loaded)
  - Same module / same package: 0.30 (30% deduction — patterns understood)
  - Same repo / different module: 0.15 (15% deduction — repo familiarity only)
  - Different repo: 0.00 (no deduction)
```

Apply deductions to the 2nd+ ticket touching the same area. Document each deduction in §15 (Multi-Ticket Aggregation).

**Example**: Ticket A and Ticket B both modify `cis-hu-tm-server/billing/InvoicePackage.java`.
- Ticket A (first): 3 PD (full effort).
- Ticket B (second, same file): 3 PD × (1 − 0.50) = 1.5 PD.
- Combined: 4.5 PD (not 6 PD).

## Rework Prediction Factor

Apply a rework multiplier based on historical patterns and current signals:

| Signal | Rework factor | When to apply |
|--------|--------------|---------------|
| Ticket has prior rejected PRs (from changelog) | ×1.15 | Always |
| Requirements flagged as Ambiguous | ×1.10 per ambiguous req (cap ×1.30) | When ≥2 ambiguous reqs remain |
| No automated test coverage (greenfield) | ×1.10 | Dev workstream only |
| Cross-team dependency (DBA, Tesco, external) | ×1.10 | Coordination rework |
| First-time contributor on this component | ×1.10 | When team composition is known |

**How to apply**: Multiply the base Likely estimate by the applicable rework factors. The High estimate should already account for these; adjust if it doesn't.

**Cap**: Total rework multiplier never exceeds ×1.50. If it would, the estimate is flagged as "high-uncertainty — decomposition recommended."
