# Task Management Integration

## Overview

In VS Code Copilot, there are no session-scoped `TaskCreate`/`TaskList` tools. Instead, use the `manage_todo_list` tool for tracking phase progress. Plan files (`tasks.md`, `phase-*.md`) remain the **persistent layer** and source of truth.

## When to Create a Todo List

**Default:** Auto-create after plan files are written.
**Skip with:** `--no-tasks` flag in planning request.
**3-Phase Rule:** <3 phases → skip (overhead exceeds benefit).

| Scenario | Todo List? | Why |
|----------|------------|-----|
| Multi-phase feature (3+ phases) | Yes | Track progress |
| Complex dependencies between phases | Yes | Unblocking visibility |
| Single-phase quick fix | No | Just do it directly |
| Trivial 1-2 step plan | No | Overhead not worth it |

## Todo List Pattern

After plan files are written, use `manage_todo_list` to create one todo entry per phase:

```
manage_todo_list([
  { id: 1, title: "Phase 1: Setup environment and dependencies", status: "not-started" },
  { id: 2, title: "Phase 2: Implement database models", status: "not-started" },
  { id: 3, title: "Phase 3: Implement API endpoints", status: "not-started" },
  { id: 4, title: "Phase 4: Implement UI components", status: "not-started" }
])
```

For high-risk or complex steps within a phase, add them as sub-items in the title:
```
{ id: 5, title: "Phase 3 Step 4: Implement OAuth2 token refresh [HIGH RISK]", status: "not-started" }
```

## Status Updates

When `/ccb-hu-implement` starts executing a phase:
- Mark the phase todo as `in-progress` before execution
- Mark as `completed` when phase is done
- Keep plan file checkboxes in sync: `[ ]` → `[x]`

## Implementation Handoff (`/ccb-hu-implement`)

After plan + todo list are created, hand off to `/ccb-hu-implement` for implementation:

1. Run `/ccb-hu-implement` — it reads `specs/{activeFeature}/tasks.md` and phase files
2. `/ccb-hu-implement` executes phases sequentially (or in parallel where ownership allows)
3. Update todo list status as phases complete → proceed to next phase

## Dependency Pattern

For phases with dependencies, note in todo title:
```
{ id: 3, title: "Phase 3: API endpoints (needs Phase 2 done first)", status: "not-started" }
```

Mark as `in-progress` only after blocking phase is `completed`.
