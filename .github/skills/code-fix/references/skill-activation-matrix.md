# Skill Activation Matrix

When to activate each skill, subagent, and tool during fixing workflows. All names below exist in
`.github/skills/` (skills) or are available `ccb-hu-*` / `Explore` subagents and Copilot tools.

## Always Activate (ALL Workflows)

| Skill/Tool | Step | Reason |
|------------|------|--------|
| `ccb-hu-seek` skill OR parallel `Explore` | Step 1 | Understand codebase context before diagnosing |
| inline structured diagnosis | Step 2 | Systematic, evidence-based root cause investigation (see `references/diagnosis-protocol.md`) |
| `manage_todo_list` tool | Step 6 | Track and sync progress on every fix |

## Todo Orchestration (Moderate+ Only)

| Tool | Activate When |
|------|---------------|
| `manage_todo_list` | After complexity assessment — create all phase todos upfront; update statuses as phases start/complete |

Skip todos for Quick workflow (< 3 steps). See `references/task-orchestration.md`.

## Conditional Activation

| Skill | Activate When |
|-------|---------------|
| `brainstorming` | 2+ hypotheses REFUTED in diagnosis, OR multiple valid fix approaches / architecture decision (Deep) |
| `ui-ux-pro-max` / `frontend-design` | UI issues, visual bugs (see `references/workflow-ui.md`) |
| `web-testing` / browser tools | UI verification, screenshots, DevTools-style inspection |

## Subagent Usage (via `runSubagent`)

| Subagent | Activate When |
|----------|---------------|
| `Explore` (parallel) | Scout multiple areas (Step 1), test hypotheses / deep investigation (Step 2) |
| `ccb-hu-researcher` | External docs needed, latest best practices (Deep only) |
| `ccb-hu-planner` | Complex fix needs breakdown, multiple phases (Deep only) |
| `ccb-hu-developer` | Multi-file implementation; one per issue for parallel independent issues |
| `ccb-hu-tester` | After implementation, verify fix works (Step 5) |
| `ccb-hu-code-reviewer` | After fix, verify quality and security (Step 5) — or the `ccb-hu-code-review` skill |
| `ccb-hu-git-manager` | After approval, commit changes (Step 6) — or the `ccb-hu-git-manager` skill |
| `ccb-hu-technical-doc` | API/behavior changes need doc updates (Step 6) |
| `ccb-hu-ui-ux` | Implement UI/visual fixes (see `references/workflow-ui.md`) |

## Verification Tool

| Tool | Use For |
|------|---------|
| `run_in_terminal` | Run compile / lint / build / test commands sequentially (Copilot runs one at a time) |

## Parallel Patterns

See `references/parallel-exploration.md` for detailed patterns.

| When | Parallel Strategy |
|------|-------------------|
| Scouting (Step 1) | 2-3 `Explore` subagents on different areas |
| Testing hypotheses (Step 2) | 2-3 `Explore` subagents per hypothesis |
| Multi-module fix | `Explore` each module in parallel |
| After implementation (Step 5) | Sequential `run_in_terminal`: compile + lint + build + test |
| 2+ independent issues | Per-issue todos + `ccb-hu-developer` subagents per issue |

## Workflow → Skills Map

| Workflow | Skills/Subagents Activated |
|----------|------------------|
| Quick | `ccb-hu-seek` (minimal), inline diagnosis, `ccb-hu-code-reviewer` / `ccb-hu-code-review`, `manage_todo_list`, `run_in_terminal` verification |
| Standard | Above + todos, `brainstorming` (if stuck), `ccb-hu-tester`, parallel `Explore` |
| Deep | All above + `brainstorming`, `ccb-hu-researcher`, `ccb-hu-planner` |
| Parallel | Per-issue todos + `manage_todo_list` + `ccb-hu-developer` subagents per issue |

## Step → Chain (Mandatory Order)

| Step | Mandatory Chain |
|------|----------------|
| Step 0: Mode | `vscode_askQuestions` (unless auto/quick detected) |
| Step 1: Scout | `ccb-hu-seek` OR 2-3 parallel `Explore` → map files, deps, tests |
| Step 2: Diagnose | Capture pre-fix state → inline structured diagnosis → parallel `Explore` hypotheses → (`brainstorming` if 2+ fail) |
| Step 3: Assess | Classify complexity → create todos (moderate+) |
| Step 4: Fix | Implement per workflow → follow root cause |
| Step 5: Verify+Prevent | Iron-law verify → regression test → defense-in-depth → `run_in_terminal` verify |
| Step 6: Finalize | Report → `manage_todo_list` → `ccb-hu-technical-doc` → `ccb-hu-git-manager` / `ccb-hu-git-manager` |

## Detection Triggers

| Keyword/Pattern | Skill/Subagent to Consider |
|-----------------|-------------------|
| "stuck", "tried everything" | `brainstorming` skill |
| "complex", "multi-step" | structured reasoning + todos |
| "which approach", "options" | `brainstorming` skill |
| "latest docs", "best practice" | `ccb-hu-researcher` subagent |
| Screenshot attached / UI bug | `ui-ux-pro-max` / `frontend-design` skills + browser tools |
