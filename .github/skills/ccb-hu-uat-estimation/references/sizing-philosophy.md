# UAT Sizing Philosophy

## Core Principles

- **Prefer ranges over single numbers** (man-days mode)
- **Target the most likely outcome** — base the central estimate on evidence gathered in Phase 1; do not systematically bias up or down
- **Every estimate component must be traceable** to: codebase/integration evidence, Jira UAT analog, DB verification, or an explicitly stated assumption. Assumption-backed is acceptable; unjustified is not
- **Symmetric range for unknowns** — Low = clean-run best case, Likely = evidence midpoint, High = realistic worst case (scope creep, additional retest cycles, stakeholder delays)
- **Avoid both under- and over-estimation** — under-estimates create deadline pressure and cut corners on validation; over-estimates erode trust. A calibrated estimate is the goal
- **Named buffers only** — add buffer for specific identified risks (e.g. "+2 PD — no historical UAT data for this integration path"). Document every buffer with its reason. No blanket % uplift

## T-Shirt Scale (UAT-Specific)

| Size | Range | Description |
|------|-------|-------------|
| XS | < 5 PD | Trivial UAT — single feature, isolated, no integrations |
| S | 5–15 PD | Small UAT — few scenarios, limited integration, straightforward sign-off |
| M | 16–40 PD | Medium UAT — multiple business flows, some integrations, multi-stakeholder |
| L | 41–80 PD | Large UAT — complex business processes, multiple integrations, extensive data validation |
| XL | 81–150 PD | Very large UAT — cross-system, multiple environments, phased sign-off |
| XXL | 151–300 PD | Programme-scale UAT — multiple feature streams, enterprise-wide validation |
| U | 300+ PD | Unbounded — scope too large or unclear; decomposition required |

## UAT-Specific Estimation Factors

Unlike development estimation, UAT estimation must account for:

1. **Business user availability** — UAT testers are typically business stakeholders with day jobs. Assume 50–70% availability unless confirmed otherwise.
2. **Defect discovery & retest cycles** — budget for at least 1.5–2 rounds of testing (initial + retest after fixes). Historical defect density from analogs calibrates this.
3. **Sign-off governance** — formal UAT sign-off often requires multiple approvers and can take 2–5 business days of elapsed time beyond test execution.
4. **Environment contention** — shared UAT environments may have booking conflicts, data collisions, or scheduled maintenance windows.
5. **Test data complexity** — realistic test data may require coordination with DBAs, data masking, or production-like data refreshes.
6. **Integration partner readiness** — third-party systems (e.g., Tesco, payment providers, external APIs) may not be available on demand for end-to-end testing.
7. **Regression scope** — changes to shared components expand the regression surface beyond the immediate feature.

## UAT Overhead Factors

All estimates assume UAT performed by **business testers** with engineering support. Factor in:

| Overhead | Budget |
|---|---|
| UAT planning & scenario design | 15–20% of total UAT effort |
| Environment setup & data preparation | 10–20% depending on integration complexity |
| Defect logging & triage meetings | 10–15% for defect management overhead |
| Retest cycles | 30–50% of initial execution effort (based on historical defect density) |
| Coordination & reporting | 10–15% for status reporting, stakeholder alignment, go/no-go meetings |
| Sign-off elapsed time | 2–5 business days (calendar time, not effort) |

## Confidence Baseline

**Starting confidence: 35%** — a UAT estimate based solely on the ticket description with no additional evidence.

Apply increments as Phase 1 evidence is gathered:

| Evidence Step | Increment | Max from step |
|---|---|---|
| 1a: UAT historical documents found in Nova RAG | +10% | — |
| 1c: Requirements extracted with clear integration scope | +5% | — |
| 1d: Scenario complexity mapped (per requirement) | +2% each | +10% total |
| 1e: UAT historical analog found with duration data | +8% per analog | +16% total |
| 1f: ReadyAPI coverage confirmed (offsets manual effort) | +5% | — |
| 1g: Integration paths verified in codebase | +3% each | +9% total |
| 1h: Environment/data confirmed via DB verification | +5% | — |
| 1i: Stakeholder chain identified | +3% | — |
| 1j: Defect density calibrated from analogs | +5% | — |

**Maximum theoretical confidence: 95%** — never claim 100% on a pre-execution UAT estimate.

**T-shirt mode confidence:** When producing t-shirt estimates, report confidence as a band rather than an exact percentage:
- **Low** (≤ 50%) — minimal evidence, significant assumptions (includes sub-35% gate-failure scenarios)
- **Medium** (51–70%) — partial evidence with some gaps
- **High** (71–95%) — strong evidence across multiple categories

**Deductions:**
- Nova RAG unavailable (used local search only): −10%
- No UAT historical documents in Nova RAG: −5%
- No Jira UAT analogs found: −5%
- Ambiguous requirements flagged but unresolved: −5% per item, cap −15%
- Research stopping criteria hit (any step): −2% per limit reached
- No development estimate available for context: −3%
- Attachment/document parsing failure: −3%
- No ReadyAPI automation coverage verified (repos not indexed or no matching projects found): −5%
- SQLcl/DB verification unavailable: −5%

## UAT Estimation Heuristics

Use these UAT-specific signals when sizing. Do not overfit to any single signal.

| Signal | What it means |
|---|---|
| **Scenario count** | Number of distinct test scenarios (happy + alternate + negative paths) |
| **Integration breadth** | Number of external systems touched end-to-end |
| **Business process depth** | Number of steps in the longest end-to-end flow |
| **Stakeholder count** | Number of distinct approvers/testers required |
| **Data complexity** | Volume and variety of test data needed |
| **Automation offset** | Percentage of scenarios covered by existing ReadyAPI tests (reduces manual UAT). Robot Framework tests do NOT count |
| **Historical defect density** | Expected defects per scenario from analogs (drives retest effort) |
| **Environment readiness** | Time to provision and configure UAT environment |
| **Regulatory overhead** | Compliance documentation, audit trail, formal evidence requirements |
| **Cross-team dependency** | If UAT requires coordination with external teams/partners |

## UAT Workstream Sizing Heuristics

### Planning & Preparation
- 0.5 PD per simple scenario to design (happy path, single validation)
- 1 PD per complex scenario to design (multi-step, cross-system, data-heavy)
- 2–3 PD for UAT strategy document (scope, approach, entry/exit criteria)
- 1–2 PD for test data requirements specification

### Test Execution
- 0.5 PD per simple scenario to execute (straightforward validation)
- 1–2 PD per complex scenario to execute (multi-system, data setup, multiple roles)
- Retest factor: multiply execution effort by 1.3–1.5 for expected retest cycles
- Exploratory testing: add 10–15% of total execution effort

### Environment & Data
- 2–5 PD for environment provisioning (shared environment: 2 PD, dedicated: 5 PD)
- 1–3 PD for test data creation/refresh per data domain
- 1 PD per third-party integration requiring coordination for test environment

### Coordination & Governance
- 1 PD per stakeholder for briefing and knowledge transfer
- 0.5 PD per day of active UAT execution for daily stand-ups and triage
- 2–3 PD for formal sign-off cycle (documentation, review, approval)

### Integration Testing
- 1–2 PD per integration path for end-to-end verification
- 2–3 PD for cross-system data validation (multiple checkpoints)
- Add 1 PD per external partner requiring coordination
