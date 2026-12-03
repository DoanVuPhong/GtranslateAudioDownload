# Log Analysis Fix Workflow

For fixing issues from application logs. Uses the `manage_todo_list` tool for phase tracking.

## Prerequisites
- Log file at `./logs.txt` or similar

## Setup (if logs missing)

Add permanent log piping to project config:
- **Bash/Unix**: `command 2>&1 | tee logs.txt`
- **PowerShell**: `command *>&1 | Tee-Object logs.txt`

## Todo Setup (Before Starting)

```
manage_todo_list(todoList=[
  { id: 1, title: "Read & analyze logs", status: "not-started" },
  { id: 2, title: "Scout codebase",       status: "not-started" },
  { id: 3, title: "Plan fix",             status: "not-started" },
  { id: 4, title: "Implement fix",        status: "not-started" },
  { id: 5, title: "Test fix",             status: "not-started" },
  { id: 6, title: "Code review",          status: "not-started" },
])
```

## Workflow

### Step 1: Read & Analyze Logs
Mark todo 1 `in-progress`.

- Read logs with the `grep_search` tool (search for error/exception patterns; widen the search if needed)
- Spawn an `Explore` subagent via `runSubagent` for root cause analysis if the trace is large
- Focus on last N lines first (most recent errors)
- Look for stack traces, error codes, timestamps, repeated patterns

Mark todo 1 `completed`.

### Step 2: Scout Codebase
Mark todo 2 `in-progress`.
Activate the `ccb-hu-seek` skill or launch parallel `Explore` subagents to find issue locations.

See `references/parallel-exploration.md` for patterns.

Mark todo 2 `completed`.

### Step 3: Plan Fix
Mark todo 3 `in-progress` (after steps 1 + 2 complete).
Spawn a `ccb-hu-planner` subagent via `runSubagent` (or activate the `ccb-hu-planning` skill).

Mark todo 3 `completed`.

### Step 4: Implement
Mark todo 4 `in-progress`.
Implement the fix (delegate to `ccb-hu-developer` for multi-file work).

Mark todo 4 `completed`.

### Step 5: Test
Mark todo 5 `in-progress`.
Spawn a `ccb-hu-tester` subagent via `runSubagent`. If issues remain → keep todo 5 `in-progress`, loop back to Step 2.

Mark todo 5 `completed`.

### Step 6: Review
Mark todo 6 `in-progress`.
Spawn a `ccb-hu-code-reviewer` subagent via `runSubagent` (or activate the `ccb-hu-code-review` skill).

Mark todo 6 `completed`.

## Tips
- Focus on last N lines first (most recent errors)
- Look for stack traces, error codes, timestamps
- Check for patterns/repeated errors
