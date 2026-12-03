---
name: ccb-hu-uat-estimation
description: Use when estimating UAT effort for Jira tickets, SOW documents, or feature descriptions. Produces reliable, traceable UAT estimates (man-days or t-shirt) grounded in Nova RAG codebase evidence, historical Jira data, and ReadyAPI test coverage.
argument-hint: "<CHSOW-TICKET-ID|doc-path> <t-shirt|man-days>"
---

# UAT Estimation Skill

I produce defensible UAT effort estimates grounded in codebase evidence, historical UAT data, and existing ReadyAPI test coverage.

## When to Use

- User asks for UAT effort estimate on a Jira ticket, epic, or batch of tickets
- User provides a SOW / impact assessment and needs UAT phase sizing
- User asks "how much UAT effort" or "estimate UAT for this feature"
- User requests t-shirt or man-day breakdown for UAT Planning / Execution / Environment / Coordination / Integration

## Input Parameters

- **Source** (required): Jira ticket ID (e.g. `HTM-33124`) OR path to `.docx`/`.pdf` document. Multiple ticket IDs may be provided for batch estimation.
- **Estimate type** (required): `t-shirt` (XS–XXL) or `man-days` (Low/Likely/High range)

If either is missing, ask before proceeding.

## Process

### Pre-Check: Reuse Existing UAT Estimate

Run the Pre-Check defined in `references/process.md` §Pre-Check. It determines whether a recent existing estimate can serve as the requirements baseline.

### Phase 1: Research & Evidence Gathering
Load: `references/process.md` (which loads `references/evidence-gathering.md` at individual steps)

Covers: UAT folder search → source analysis (single ticket or batch/epic) → requirements extraction (with early-exit if empty) → scenario complexity mapping → UAT historical analog search → ReadyAPI coverage analysis → integration point analysis → environment/data assessment → stakeholder analysis → defect density prediction

### Research Stopping Criteria
Bounded limits on research steps (see `references/process.md` §Research Stopping Criteria).

### Phase 1→2 Gate
Verify minimum viable evidence before proceeding (see `references/process.md` §Phase 1→2 Gate). Requires **Source requirements (mandatory, non-substitutable)** plus ≥1 of the other 3 evidence categories. If the source document/ticket text could not be read, STOP and ask the user — never size from a filename or title.

### Phase 2: Sizing
Load: `references/sizing-philosophy.md` AND `references/output-format.md` (step 2d references §Effort vs Elapsed-Time Disambiguation)

Phase 2 work steps 2a–2e are in `references/process.md` §Phase 2, which should already be loaded from Phase 1.

Covers: per-workstream sizing (Planning / Execution / Environment / Coordination / Integration), historical calibration, confidence scoring, elapsed-time derivation, unbounded-check

### Phase 3: Write UAT Estimation Spec
`references/output-format.md` should already be loaded from Phase 2.

Write to: `ccb-hu-tm-uat-specs/estimates/<JIRA-TICKET-ID>-uat-estimate.md`

Report completion to user with file path, overall estimate, confidence, and top risk.

## Supporting References

| Reference | When to Load |
|---|---|
| `references/process.md` | Always - canonical step-by-step process with gates and stopping criteria |
| `references/evidence-gathering.md` | Phase 1 - Nova RAG search patterns, DB verification, local filesystem checks |
| `references/sizing-philosophy.md` | Phase 2 - sizing scales, overhead budgets, confidence formula, heuristics |
| `references/output-format.md` | Phase 2 & 3 - required output sections, markdown quality rules, effort/elapsed-time disambiguation |

## Target Repositories (Priority)

Defined in `ccb-hu-uat-estimation.agent.md` §SCOPE PRIORITY. Verify indexed repos via `discover_index` before searching.

<required>
On activation I will:
1. Read `references/process.md` and follow its phased routing.
2. Verify both parameters (source + estimate type) are provided before proceeding.
3. Output to `ccb-hu-tm-uat-specs/estimates/`.
4. Use the manage_todo_list tool to track multi-step progress when the task involves multiple phases.
</required>
