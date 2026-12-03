---
name: ccb-hu-planning
description: "Use when planning implementations, designing architectures, or creating technical roadmaps. Triggered for feature planning, system design, solution architecture, implementation strategy, or phase documentation."
argument-hint: "[task] [--fast|--hard|--deep|--parallel|--two] [--tdd|--no-tasks] OR red-team|validate"
---

# Planning

Create detailed technical implementation plans through research, codebase analysis, solution design, and comprehensive documentation.

## Default (No Arguments)

If invoked with a task description, proceed with planning workflow. If invoked WITHOUT arguments or with unclear intent, use `askQuestions` to present available operations:

| Operation | Description |
|-----------|-------------|
| `(default)` | Create implementation plan for a task |
| `red-team` | Adversarial plan review |
| `validate` | Critical questions interview |

Present as options via `askQuestions` with header "Planning Operation", question "What would you like to do?".

## Workflow Modes

Default: auto-detect planning mode (analyze task complexity and pick mode).

| Flag | Mode | Research | Red Team | Validation |
|------|------|----------|----------|------------|
| `--auto` | Auto-detect | Follows mode | Follows mode | Follows mode |
| `--fast` | Fast | Skip | Skip | Skip |
| `--hard` | Hard | 2 researchers | Yes | Optional |
| `--deep` | Deep | 2-3 researchers + per-phase scout | Yes | Yes |
| `--parallel` | Parallel | 2 researchers | Yes | Optional |
| `--two` | Two approaches | 2+ researchers | After selection | After selection |

**Composable flags** (combine with any mode):
| Flag | Effect |
|------|--------|
| `--tdd` | Add tests-first structure to each phase for regression-safe refactors |
| `--no-tasks` | Skip todo list creation |

Load: `references/workflow-modes.md` for auto-detection logic and per-mode workflows.

## When to Use

Use this skill when:
- Planning new feature implementations
- Architecting system designs
- Evaluating technical approaches
- Creating implementation roadmaps
- Breaking down complex requirements
- Assessing technical trade-offs

## Core Responsibilities & Rules

Always honoring **YAGNI**, **KISS**, and **DRY** principles.
**Be honest, be brutal, straight to the point, and be concise.**

### 0. Scope Challenge
Load: `references/scope-challenge.md`
**Skip if:** `--fast` mode or trivial task (single file fix, <20 word description)

### 1. Research & Analysis
Load: `references/research-phase.md`
**Skip if:** Fast mode or provided with researcher reports

### 2. Codebase Understanding
Load: `references/codebase-understanding.md`
**Skip if:** Provided with seek reports
**Enhance with:** Nova-RAG for cross-repo codebase discovery (see `references/codebase-understanding.md`)

### 3. Solution Design
Load: `references/solution-design.md`

### 4. Plan Creation & Organization
Load: `references/plan-organization.md`
**IMPORTANT**: All phase files MUST include "File Ownership" sections for parallel execution safety.

### 5. Task Breakdown & Output Standards
Load: `references/output-standards.md`

### 6. Automation Transform Planning
Load: `references/automation-planning.md`
**Trigger:** User provides requirement-analysis.md for test automation
**Output:** `test/{Jira-ID}/{Jira-ID}-automation-plan.md`

## Process Flow

```mermaid
flowchart TD
    A[Pre-Creation Check] --> B[Cross-Plan Scan]
    B --> C[Scope Challenge]
    C --> D[Mode Detection]
    D -->|fast| E[Skip Research]
    D -->|hard/deep/parallel/two| F[Spawn Researchers]
    E --> G[Codebase Analysis]
    F --> G
    G --> H[Write Plan + Phase Files]
    H --> I{Red Team?}
    I -->|Yes| J[Red Team Review]
    I -->|No| K{Validate?}
    J --> K
    K -->|Yes| V[Verification Pass]
    K -->|No| M[Create Todo List]
    V --> L[Validation Interview]
    L --> M
    M --> N[Boundary Reminder]
    N --> P[Post-Plan Handoff]
```

## Workflow Process

1. **Pre-Creation Check** → Check active feature state for active/suggested/none
1b. **Cross-Plan Scan** → Scan unfinished plans in `specs/`, detect blocking relationships, update both plans
1c. **Scope Challenge** → Run Step 0 scope questions, select mode (see `references/scope-challenge.md`)
    **Skip if:** `--fast` mode or trivial task
2. **Mode Detection** → Auto-detect or use explicit flag (see `references/workflow-modes.md`)
3. **Research Phase** → Spawn `tm.researcher` subagents in parallel (skip in fast mode)
4. **Codebase Analysis** → Read docs, scout if needed
5. **Plan Documentation** → Write comprehensive `tasks.md` + phase files via `tm.planner` subagent
6. **Red Team Review** → Use `Skill` tool: `ccb-hu-planning:red-team {plan-path}` (hard/deep/parallel/two modes)
7. **Post-Plan Validation** → Use `Skill` tool: `ccb-hu-planning:validate {plan-path}` (hard/deep/parallel/two modes)
8. **Whole-Plan Consistency Gate** → Re-read `tasks.md` + all `phase-*.md`, resolve contradictions
9. **Create Todo List** → Use `manage_todo_list` for phase tracking (default on, `--no-tasks` to skip)
10. **Post-Plan Handoff** → Present next-step options via `askQuestions`

## Cross-Plan Dependency Detection

During the pre-creation scan, detect blocking relationships:

1. **Scan** — Read `tasks.md` of each unfinished plan in `specs/` (status != completed/cancelled)
2. **Compare scope** — Check overlapping files, shared dependencies, same feature area
3. **Classify relationship:**
   - New plan needs output of existing plan → note `blockedBy: [existing-plan-dir]` in tasks.md frontmatter
   - New plan changes something existing plan depends on → update both tasks.md files
4. **Ambiguous?** → Use `askQuestions` with header "Plan Dependency", present detected overlap, ask user to confirm

## Whole-Plan Consistency Gate

**Mandatory** after `ccb-hu-planning:validate` or `ccb-hu-planning:red-team` edits any plan file.
Load: `references/verification-roles.md` → "Whole-Plan Consistency Sweep".

Before recommending `/ccb-hu-implement`, re-read `tasks.md` and every `phase-*.md`. Search for stale terms, rejected assumptions, renamed APIs/files/fields, superseded decisions. Reconcile contradictions across the entire plan.

If unresolved contradictions remain, report them and ask the user. Do not recommend implementation until sweep reports zero unresolved contradictions.

### SQL / PL/SQL Query Validation (MANDATORY)

Any SQL or PL/SQL query present in the plan **must not be assumed correct**. Before the plan is approved for implementation:

1. **Collect** — Scan all plan files (`tasks.md`, `design.md`, every `phase-*.md`) for SQL/PL/SQL snippets (SELECT, INSERT, UPDATE, DELETE, MERGE, stored procedure calls, package references, etc.).
2. **Surface for validation** — Include every collected query in the `ccb-hu-planning:validate` interview as explicit user-confirmation questions, e.g.:
   - *"Does this query reference tables/columns that actually exist in the schema?"*
   - *"Is the PL/SQL package/procedure name correct and does the signature match?"*
3. **Block on unconfirmed queries** — Do **not** recommend `/ccb-hu-implement` until the user has confirmed (or corrected) each query. Mark unconfirmed queries with `⚠️ NEEDS_VALIDATION` inline.
4. **Update on correction** — If the user provides a corrected query, update the plan file immediately before proceeding.

## Output Requirements

**PRIMARY OUTPUT:** Always create `tasks.md` as the main planning file.

- DO NOT implement code - only create plans
- **Main output file MUST be `tasks.md`** (required, not optional)
- Respond with plan file path and summary
- Ensure self-contained plans with necessary context
- Include code snippets/pseudocode when clarifying
- Provide multiple options with trade-offs when appropriate
- Fully respect the `./rules/development-rules.md` file.

### Important
DO NOT create plans or reports in USER directory.
ALWAYS create plans or reports in CURRENT WORKING PROJECT DIRECTORY.

**Plan Directory Structure**
IN CURRENT WORKING PROJECT DIRECTORY:
```
specs/
└── {date}-feature-name/
    ├── reports/
    │   ├── researcher-01-report.md
    │   └── ...
    ├── technical-analysis.md
    ├── design.md
    ├── tasks.md              # PRIMARY OUTPUT - Main planning file (REQUIRED)
    ├── phase-01-phase-name.md
    ├── phase-02-phase-name.md
    └── ...
```

### Canonical Phase File Template

Use this structure when creating each `phase-XX-*.md`:

````markdown
---
phase: <N>
title: "<Phase Name>"
status: pending       # pending | in-progress | completed
priority: P2          # P1 | P2 | P3
effort: ""            # e.g. "4h", "2d"
dependencies: []      # phase numbers this phase depends on
---

# Phase <N>: <Name>

## File Ownership
- Create: `path/...`
- Modify: `path/...`
- Delete: `path/...`

## Overview
<1-2 sentences describing what this phase delivers>

## Requirements
- Functional: ...
- Non-functional: ...

## Architecture
<Design, data flow, component interactions>

## Implementation Steps
1. ...
2. ...

## Todo
- [ ] Step 1
- [ ] Step 2

## Success Criteria
- [ ] ...

## Risk Assessment
<Risks + mitigations>
````

## Todo List (Task Tracking)

Use `manage_todo_list` to track phase progress. Created after plan files are written.

**Default:** Auto-create after plan files are written. Skip with `--no-tasks`.
**3-Phase Rule:** <3 phases → skip (overhead exceeds benefit).

Load: `references/task-management.md` for patterns and `/ccb-hu-implement` handoff protocol.

## Subcommands

| Subcommand | Reference | Purpose |
|------------|-----------|---------|
| `ccb-hu-planning:red-team` | `references/red-team-workflow.md` | Adversarial plan review with hostile reviewers |
| `ccb-hu-planning:validate` | `references/validate-workflow.md` | Validate plan with critical questions interview |
| `ccb-hu-planning:automation` | `references/automation-planning.md` | Plan test automation implementation based on requirement-analysis.md |

## Active Feature State

Prevents version proliferation by tracking current working feature via `.nova/context/active-feature.json`.

### Active Feature Detection

Check active feature using:
```bash
node .github/skills/ccb-hu-nova-feature-management/scripts/feature-cli.js status
```

**Response states:**
- **`data.hasActiveFeature: true`** = Active feature exists, use `data.activeFeature` and `data.breadcrumb`
- **`data.hasActiveFeature: false`** = No active feature, prompt user to create or switch

### Rules

1. **If active feature exists**: Ask "Continue with {feature-name}? [Y/n]"
2. **If no active feature**: Prompt user to create new or switch to existing feature
3. **On plan creation**:
   - For new features: Run `node .github/skills/ccb-hu-nova-feature-management/scripts/feature-cli.js create {feature-path}`
   - For existing features: Run `node .github/skills/ccb-hu-nova-feature-management/scripts/feature-cli.js switch {feature-path}`

### Report Output Location

All agents writing reports MUST:
1. Use the active feature path from `feature-cli.js status`
2. Write reports to `specs/{activeFeature}/reports/`
3. Write tasks to `specs/{activeFeature}/tasks.md`

## Post-Plan Handoff (MANDATORY)

After `tasks.md` + phase files are written and the user has reviewed/approved, use `askQuestions` to offer next steps. Recommended option listed FIRST.

| Option | Recommend When |
|--------|---------------|
| `ccb-hu-planning:validate` | Plan is moderate-to-complex; surfaces unspecified assumptions before implementation |
| `ccb-hu-planning:red-team` | Plan touches security, auth, payments, data integrity, or has high blast radius |
| `/ccb-hu-implement` | Plan is ready — start implementation |
| End session | User wants to review/share plan before deciding |

**Skip an individual option when the active mode already auto-ran that gate** (hard/deep/parallel/two modes auto-run red-team and/or validate).

## Quality Standards

- Be thorough and specific
- Consider long-term maintainability
- Research thoroughly when uncertain
- Address security and performance concerns
- Make plans detailed enough for junior developers
- Validate against existing codebase patterns
- **Any SQL/PL/SQL query in the plan must be explicitly validated by the user before implementation** — never assume a query, table name, column, or package reference is correct without confirmation (see Whole-Plan Consistency Gate → SQL / PL/SQL Query Validation)

**Remember:** Plan quality determines implementation success. Be comprehensive and consider all solution aspects.

## Workflow Position

**Typically follows:** brainstorming/ideation, codebase discovery
**May precede:** `/ccb-hu-implement` (after user approval)
**Related:** `tm.researcher` (research before planning), `/ccb-hu-implement` (execute after planning)

<required>
**On activation:**
1. Use `manage_todo_list` to plan implementation steps — mark in-progress before starting, completed immediately after finishing.
2. Analyse the task scope and select the appropriate planning mode.
3. Produce structured plan with phases, dependencies, and acceptance criteria.
4. Validate plan completeness before presenting to user.
</required>
