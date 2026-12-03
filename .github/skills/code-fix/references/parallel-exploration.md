# Parallel Exploration

Patterns for launching multiple subagents in parallel to scout codebase, verify implementation, and coordinate via the todo list.

## Parallel Exploration (Scouting)

Launch multiple `Explore` subagents simultaneously (via the `runSubagent` tool) when needing to find:
- Related files across different areas
- Similar implementations/patterns
- Dependencies and usage

**Pattern (issue independent `runSubagent` calls in the same turn):**
```
runSubagent(agentName="Explore", prompt="Find [X] in [area1]", description="Scout area1")
runSubagent(agentName="Explore", prompt="Find [Y] in [area2]", description="Scout area2")
runSubagent(agentName="Explore", prompt="Find [Z] in [area3]", description="Scout area3")
```

**Example - Multi-area scouting:**
```
// Issue all calls in the SAME turn so they run in parallel:
runSubagent(agentName="Explore", prompt="Find auth-related files in src/", description="Scout auth")
runSubagent(agentName="Explore", prompt="Find API routes handling users", description="Scout API")
runSubagent(agentName="Explore", prompt="Find test files for auth module", description="Scout tests")
```

## Verification (Terminal)

Run verification commands directly with the `run_in_terminal` tool. Copilot runs terminal
commands one at a time — run them sequentially and wait for each to finish before the next.

**Pattern:**
```
run_in_terminal(command="<command1>", explanation="Verify X")
// wait for output, then:
run_in_terminal(command="<command2>", explanation="Verify Y")
```

**Example - verification sweep (Java/Maven project):**
```
run_in_terminal(command="mvn -q compile", explanation="Verify compile")
run_in_terminal(command="mvn -q checkstyle:check", explanation="Verify lint/style")
run_in_terminal(command="mvn -q test", explanation="Verify tests")
```

> For multi-module builds use the `maven-build` skill conventions. For JS/TS projects substitute
> the equivalent `npm`/`bun` scripts (e.g. `npm run typecheck`, `npm run lint`, `npm run build`).

## Todo-Coordinated Parallel (Moderate+)

For multi-phase fixes, use the `manage_todo_list` tool to track all phases.
See `references/task-orchestration.md` for full patterns.

**Pattern - independent issues tracked as todos:**
```
// Track each independent issue's phases as todo items, e.g.:
//   1. [Issue A] Diagnose
//   2. [Issue A] Fix
//   3. [Issue B] Diagnose
//   4. [Issue B] Fix
//   5. Integration verify
manage_todo_list(todoList=[ ...all items above... ])

// Spawn one developer subagent per independent issue
runSubagent(agentName="ccb-hu-developer", prompt="Fix Issue A. ...", description="Fix A")
runSubagent(agentName="ccb-hu-developer", prompt="Fix Issue B. ...", description="Fix B")
```

Mark each todo `in-progress` before starting it and `completed` immediately after finishing.
Only one todo should be `in-progress` at a time per agent.

## When to Use Parallel

| Scenario | Parallel Strategy |
|----------|-------------------|
| Root cause unclear, multiple suspects | 2-3 `Explore` subagents on different areas |
| Multi-module fix | `Explore` each module in parallel |
| After implementation | Sequential `run_in_terminal` for compile + lint + build |
| Before commit | Sequential `run_in_terminal` for test + build + lint |
| 2+ independent issues | Todo items per issue + `ccb-hu-developer` subagents |

## Combining Explore + Todos + Terminal

**Step 1:** Parallel `Explore` subagents to scout
**Step 2:** Sequential implementation (update todos as phases complete)
**Step 3:** Sequential `run_in_terminal` to verify

```
// Scout phase - parallel (same turn)
runSubagent(agentName="Explore", prompt="Find payment handlers", description="Scout payments")
runSubagent(agentName="Explore", prompt="Find order processors", description="Scout orders")

// Implement fix, update todos as each phase completes

// Verify phase - sequential terminal runs
run_in_terminal(command="mvn -q test", explanation="Run tests")
run_in_terminal(command="mvn -q compile", explanation="Check compile")
```

## Resource Limits

- Max 3 parallel `Explore` subagents recommended
- Keep subagent prompts concise to avoid context bloat
- Use the `manage_todo_list` tool to check for remaining unblocked work
