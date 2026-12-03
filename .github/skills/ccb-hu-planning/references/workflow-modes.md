# Workflow Modes

## Auto-Detection (Default Planning Mode)

When no flag specified, analyze task and pick mode:

| Signal | Mode | Rationale |
|--------|------|-----------|
| Simple task, clear scope, no unknowns | fast | Skip research overhead |
| Complex task, unfamiliar domain, new tech | hard | Research needed |
| Major refactor, 5+ areas, architectural debt | deep | Need per-phase scouting |
| 3+ independent features/layers/modules | parallel | Enable concurrent agents |
| Ambiguous approach, multiple valid paths | two | Compare alternatives |

Use `askQuestions` if detection is uncertain.

## Scope Challenge Integration

Step 0 (Scope Challenge, see `scope-challenge.md`) runs before mode detection and can influence it:
- If user selects **EXPANSION** → auto-suggest `--hard` or `--two`
- If user selects **REDUCTION** → auto-suggest `--fast`
- If user selects **HOLD** → proceed with auto-detected mode

Mode can still be overridden by explicit flags (`--fast`, `--hard`, etc.).
Scope challenge is skipped when `--fast` is explicitly set or task is trivial.

## Fast Mode (`--fast`)

No research. Analyze → Plan → Todo List.

1. Read codebase docs (`codebase-summary.md`, `code-standards.md`, `system-architecture.md`)
2. Use `tm.planner` subagent to create plan
3. Create todo list via `manage_todo_list` (unless `--no-tasks`)
4. **Next step:** Run `/ccb-hu-implement` with the plan path to start implementation

## Hard Mode (`--hard`)

Research → Scout → Plan → Red Team → Validate → Todo List.

1. Spawn max 2 `tm.researcher` subagents in parallel (different aspects)
2. Read codebase docs; if stale/missing: use `seek` skill to search codebase
3. Gather research + scout report filepaths → pass to `tm.planner` subagent
4. Post-plan red team review (`ccb-hu-planning:red-team {plan-path}`)
5. Post-plan validation (`ccb-hu-planning:validate {plan-path}`)
6. Create todo list via `manage_todo_list` (unless `--no-tasks`)

## Deep Mode (`--deep`)

For major refactors touching 5+ areas with meaningful architectural debt.

Research → Per-phase scouting → Plan → Red Team → Validate → Todo List.

1. Spawn 2-3 `tm.researcher` subagents for high-level architecture analysis
2. Read all relevant docs; use `seek` skill across affected areas
3. For EACH planned phase, run focused scout work to:
   - Inventory files to create, modify, or delete
   - Count existing tests and identify missing coverage
   - List functions or interfaces needing test protection
   - Identify duplicated code or risky dependency edges
4. Planner embeds scout data into each phase file
5. Red team review → validation
6. Create todo list (unless `--no-tasks`)

### Deep Phase Requirements

Each phase file in deep mode should include:
- A file inventory table
- A test scenario matrix
- A function or interface checklist
- A dependency map for that phase

## `--tdd` Flag (Composable)

Combine with any mode: `--hard --tdd`, `--deep --tdd`, `--parallel --tdd`.

`--tdd` adds tests-first structure to every implementation phase:

```
Phase N: [Topic]
├── Step A: Write tests for current behavior
├── Step B: Add shared infrastructure or seams
├── Step C: Refactor existing code
└── Step D: Verify compile + tests
```

Each TDD phase should include:
- **Tests Before**: regression coverage written before refactoring
- **Refactor**: code changes those tests protect
- **Tests After**: new tests for new behavior
- **Regression Gate**: compile + test command that must pass after the refactor

## Parallel Mode (`--parallel`)

Research → Scout → Plan with file ownership → Red Team → Validate → Todo List with dependency graph.

1. Same as Hard mode steps 1-3
2. Planner creates phases with:
   - **Exclusive file ownership** per phase (no overlap)
   - **Dependency matrix** (which phases run concurrently vs sequentially)
   - **Conflict prevention** strategy
3. `tasks.md` includes: dependency graph, execution strategy, file ownership matrix
4. Todo list: mark sequential deps, flag parallel groups
5. Post-plan red team review and validation

### Parallel Phase Requirements
- Each phase self-contained, no runtime deps on other phases
- Clear file boundaries — each file modified in ONE phase only
- Group by: architectural layer, feature domain, or technology stack

## Two-Approach Mode (`--two`)

Research → Scout → Plan 2 approaches → Compare → Todo List.

1. Same as Hard mode steps 1-3
2. Planner creates 2 implementation approaches with clear trade-offs and recommended approach
3. User selects approach via `askQuestions`
4. Post-plan red team review on selected approach
5. Post-plan validation
6. Todo list for selected approach (unless `--no-tasks`)

## Post-Plan Red Team Review

Adversarial review to find flaws before validation.

**Available in:** hard, deep, parallel, two modes. **Skipped in:** fast mode.

**Invocation:** Use `Skill` tool: `ccb-hu-planning:red-team {plan-directory-path}`

**Sequence:** Red team runs BEFORE validation because red team may change the plan.
Validating first then red-teaming would invalidate validation answers.

## Post-Plan Validation

**Available in:** hard, deep, parallel, two modes. **Skipped in:** fast mode.

**Invocation:** Use `Skill` tool: `ccb-hu-planning:validate {plan-directory-path}`

## Todo List Per Mode

| Mode | Granularity | Notes |
|------|-------------|-------|
| fast | Phase-level only | Sequential |
| hard | Phase + critical steps | Sequential + step deps |
| deep | Phase + per-phase inventories | Sequential + validation gates |
| parallel | Phase + steps + ownership | Parallel groups + sequential |
| two | After user selects approach | Sequential |

See `task-management.md` for `manage_todo_list` patterns.
