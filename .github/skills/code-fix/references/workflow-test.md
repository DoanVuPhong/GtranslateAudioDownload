# Test Failure Fix Workflow

For fixing failing tests and test suite issues. Uses the `manage_todo_list` tool for phase tracking.

## Todo Setup (Before Starting)

```
manage_todo_list(todoList=[
  { id: 1, title: "Compile & collect failures", status: "not-started" },
  { id: 2, title: "Debug root causes",           status: "not-started" },
  { id: 3, title: "Plan fixes",                  status: "not-started" },
  { id: 4, title: "Implement fixes",             status: "not-started" },
  { id: 5, title: "Re-test",                     status: "not-started" },
  { id: 6, title: "Code review",                 status: "not-started" },
])
```

## Workflow

### Step 1: Compile & Collect Failures
Mark todo 1 `in-progress`.
Spawn a `ccb-hu-tester` subagent via `runSubagent`. Fix all syntax errors before running tests.

- Run full test suite, collect all failures
- Group failures by module/area

Mark todo 1 `completed`.

### Step 2: Debug
Mark todo 2 `in-progress`.
Spawn an `Explore` subagent via `runSubagent` for root cause analysis (or diagnose inline per `references/diagnosis-protocol.md`).

- Analyze each failure group
- Identify shared root causes across failures

Mark todo 2 `completed`.

### Step 3: Plan
Mark todo 3 `in-progress`.
Spawn a `ccb-hu-planner` subagent via `runSubagent` (or activate the `ccb-hu-planning` skill) for fix strategy.

- Prioritize fixes (shared root causes first)
- Identify dependencies between fixes

Mark todo 3 `completed`.

### Step 4: Implement
Mark todo 4 `in-progress`.
Implement fixes step by step per plan.

Mark todo 4 `completed`.

### Step 5: Re-test
Mark todo 5 `in-progress`.
Spawn a `ccb-hu-tester` subagent via `runSubagent`. If tests still fail → keep todo 5 `in-progress`, loop back to Step 2.

Mark todo 5 `completed`.

### Step 6: Review
Mark todo 6 `in-progress`.
Spawn a `ccb-hu-code-reviewer` subagent via `runSubagent` (or activate the `ccb-hu-code-review` skill).

Mark todo 6 `completed`.

## Common Commands
```bash
mvn test           # Java / Maven (see the maven-build skill)
npm test           # JS / TS
pytest             # Python
go test ./...      # Go
```

## Tips
- Run single failing test first for faster iteration
- Check test assertions vs actual behavior
- Verify test fixtures/mocks are correct
- Don't modify tests to pass unless test is wrong
