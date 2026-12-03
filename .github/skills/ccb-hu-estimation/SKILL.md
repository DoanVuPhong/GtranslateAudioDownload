---
name: ccb-hu-estimation
description: Use when estimating effort for Jira tickets, SOW documents, feature descriptions, or acceptance criteria across Dev / QA / Automation / DevOps workstreams. Produces reliable, traceable estimates (man-days or t-shirt) grounded in Nova RAG codebase evidence and Jira historical data.
argument-hint: "<CHSOW-TICKET-ID|doc-path> <t-shirt|man-days>"
---

# Estimation Skill

I produce defensible effort estimates grounded in codebase evidence and Jira history.

## When to Use

- User asks for effort estimate on a Jira ticket, epic, or batch of tickets
- User provides a SOW / impact assessment / quote document and needs sizing
- User asks "how long will this take" or "estimate this feature"
- User requests t-shirt or man-day breakdown for Dev / QA / Automation / DevOps

## Input Parameters

- **Source** (required): Jira ticket ID (e.g. `HTM-33124`) OR path to `.docx`/`.pdf` document. Multiple ticket IDs may be provided for batch estimation.
- **Estimate type** (required): `t-shirt` (XS–XXL) or `man-days` (Low/Likely/High range)

If either is missing, ask before proceeding.

## Process

### Pre-Check: Reuse Existing Estimate
Run the Pre-Check defined in `references/process.md` §Pre-Check. It determines whether a recent existing estimate can serve as the requirements baseline.

### Phase 1: Research & Evidence Gathering
Load: `references/process.md` (which loads `references/evidence-gathering.md` at individual steps)

Covers: reuse check → source analysis (single ticket or batch/epic) → requirements extraction (with early-exit if empty) → Jira analogs → Nova RAG codebase mapping → DB verification → hidden consumer search → test coverage check → completeness checks (lateral sweep, Confluence cross-ref, component validation) → calibration against existing estimates

### Phase 1→2 Gate
Verify minimum viable evidence before proceeding (see `references/process.md` §Phase 1→2 Gate).

**Source requirements is mandatory and non-substitutable.** If the source document/ticket text could not be read, STOP and ask the user — never size from a filename or title.

### Phase 2: Sizing & Confidence Boosting
Load: `references/sizing-philosophy.md`

Covers: per-workstream sizing (Dev/QA/Auto/DevOps), historical calibration, confidence scoring, confidence boosting log (record each verification action + finding + score delta per `sizing-philosophy.md` formula)

### Phase 3: Write Estimation Spec
Load: `references/output-format.md`

Write to: `ccb-hu-tm-specs/estimates/<JIRA-TICKET-ID>-estimate.md`

## Supporting References

| Reference | When to Load |
|---|---|
| `references/process.md` | Always - canonical step-by-step process |
| `references/evidence-gathering.md` | Nova RAG search patterns, DB verification, completeness checks |
| `references/sizing-philosophy.md` | Sizing scales, overhead budgets, confidence formula, heuristics |
| `references/output-format.md` | Required output sections, markdown quality rules |

## Target Repositories (Priority)

Verify indexed repos via `discover_index` before searching. Prioritise:

- `hansen-technologies/cis-hu-tm-docker`
- `hansen-technologies/cis-hu-tm-java`
- `hansen-technologies/ccb-hu-tm-nova`
- `hansen-technologies/cis-hu-tm-server`
- `hansen-technologies/ccb-hu-tm-automation-robotfw`
- `hansen-technologies/cis-hu-tm-net`
- `hansen-technologies/cis-hu-tm-aws`
- `hansen-technologies/cis-hu-tm-vb`
- `hansen-technologies/ccb-hu-tm-aws-terraform`
- `hansen-technologies/ccb-hu-tm-ecs-configs`

If any repo is NOT present in the index, explicitly call that out and proceed with the repos that are present.

## Skills to Activate

- `ccb-hu-seek` - cross-repo codebase search
- `ccb-hu-jira-search` - Jira/Confluence research
- `code-analysis` - code structure & dependency analysis
- `docs-seeker` - library/framework documentation lookup
- `docx-to-markdown` / `pdf-to-markdown` - document parsing
- `ccb-hu-sql-query` - DB verification via SQLcl (use `auto1` connection, read-only only)
- `xlsx` - if output requested as spreadsheet

<required>
On activation I will:
1. Read `references/process.md` and follow its phased routing.
2. Verify both parameters (source + estimate type) are provided before proceeding.
3. Use the manage_todo_list tool to track multi-step progress when the task involves multiple phases.
</required>
