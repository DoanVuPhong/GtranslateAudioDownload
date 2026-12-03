# Task Orchestration

Use the `manage_todo_list` tool to track and coordinate fix workflows in GitHub Copilot.

**Tooling:** `manage_todo_list` is the single tool for planning and progress tracking. It accepts the
full list of todo items each call; update the whole list to change any item's status. There is no
separate create/get/list call — you always pass the complete `todoList`.

## When to Use Todos

| Complexity | Use Todos? | Reason |
|-----------|-----------|--------|
| Simple/Quick | No | < 3 steps, overhead exceeds benefit |
| Moderate (Standard) | Yes | 6 steps, multi-subagent coordination |
| Complex (Deep) | Yes | 9 steps, dependency chains, parallel agents |
| Parallel | Yes | Multiple independent issues |

## Todo Item Shape

Each item passed to `manage_todo_list` has:
- `id` - sequential number starting at 1
- `title` - concise action-oriented label (3-7 words)
- `status` - one of `not-started`, `in-progress`, `completed`

**Lifecycle:** `not-started` → `in-progress` → `completed` (only ONE `in-progress` at a time)

## Standard Workflow Todos (6 phases)

Create all items upfront, then work through them in order:

```
manage_todo_list(todoList=[
  { id: 1, title: "Scout codebase",      status: "not-started" },
  { id: 2, title: "Diagnose root cause",  status: "not-started" },
  { id: 3, title: "Implement fix",        status: "not-started" },
  { id: 4, title: "Verify + prevent",     status: "not-started" },
  { id: 5, title: "Code review",          status: "not-started" },
  { id: 6, title: "Finalize",             status: "not-started" },
])
```

Update by re-sending the whole list with changed statuses:
```
// Mark step 1 in-progress, then completed when done
manage_todo_list(todoList=[ { id: 1, ..., status: "in-progress" }, ... ])
manage_todo_list(todoList=[ { id: 1, ..., status: "completed" }, { id: 2, ..., status: "in-progress" }, ... ])
```

## Deep Workflow Todos (9 phases)

Steps 1+2+3 are investigated together (scout + diagnose + research) before design begins.

```
manage_todo_list(todoList=[
  { id: 1, title: "Scout codebase",            status: "not-started" },
  { id: 2, title: "Diagnose root cause",        status: "not-started" },
  { id: 3, title: "Research solutions",         status: "not-started" },
  { id: 4, title: "Brainstorm approaches",      status: "not-started" },
  { id: 5, title: "Create implementation plan", status: "not-started" },
  { id: 6, title: "Implement fix",              status: "not-started" },
  { id: 7, title: "Verify + prevent",           status: "not-started" },
  { id: 8, title: "Code review",                status: "not-started" },
  { id: 9, title: "Finalize & docs",            status: "not-started" },
])
```

**Note:** Steps 1, 2, and 3 can be investigated in parallel via `Explore` subagents before
moving to design (step 4).

## Parallel Issue Coordination

For 2+ independent issues, track each issue's phases as todo items, then assign a developer subagent
per issue:

```
manage_todo_list(todoList=[
  { id: 1, title: "[Issue A] Diagnose",   status: "not-started" },
  { id: 2, title: "[Issue A] Fix",        status: "not-started" },
  { id: 3, title: "[Issue A] Verify",     status: "not-started" },
  { id: 4, title: "[Issue B] Diagnose",   status: "not-started" },
  { id: 5, title: "[Issue B] Fix",        status: "not-started" },
  { id: 6, title: "[Issue B] Verify",     status: "not-started" },
  { id: 7, title: "Integration verify",   status: "not-started" },
])
```

Spawn one `ccb-hu-developer` subagent per issue via `runSubagent`. Each subagent fixes its issue; the
orchestrating agent updates the shared todo list as work completes.

## Rules

- Create todos BEFORE starting work (upfront planning)
- Only 1 todo `in-progress` at a time
- Mark `completed` IMMEDIATELY after finishing (don't batch)
- Skip todos entirely for Quick workflow (< 3 steps)
- If a step is blocked, keep it `in-progress` and add a new todo for the blocker
