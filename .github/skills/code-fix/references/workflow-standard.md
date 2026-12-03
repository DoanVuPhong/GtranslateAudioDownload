# Standard Workflow

Full pipeline for moderate complexity issues. Uses the `manage_todo_list` tool for phase tracking.

## Todo Setup (Before Starting)

Create all phase todos upfront. See `references/task-orchestration.md`.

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

## Steps

### Step 1: Scout Codebase
Mark todo 1 `in-progress`.

**Mandatory:**
1. Activate the `ccb-hu-seek` skill OR launch 2-3 parallel `Explore` subagents via `runSubagent`.
2. Map: affected files, module boundaries, dependencies, related tests, recent git changes.

**Pattern (issue all calls in the SAME turn so they run in parallel):**
```
runSubagent(agentName="Explore", prompt="Find [area1] files related to issue", description="Scout area1")
runSubagent(agentName="Explore", prompt="Find [area2] patterns/usage", description="Scout area2")
runSubagent(agentName="Explore", prompt="Find [area3] tests/dependencies", description="Scout area3")
```

See `references/parallel-exploration.md` for patterns.

Mark todo 1 `completed`.
**Output:** `✓ Step 1: Scouted [N] areas - [M] files, [K] tests found`

### Step 2: Diagnose Root Cause
Mark todo 2 `in-progress`.

**Mandatory:**
1. **Capture pre-fix state:** Record exact error messages, failing test output, stack traces.
2. Investigate systematically (see `references/diagnosis-protocol.md`). Spawn an `Explore` subagent for deep investigation if the root cause is unclear.
3. Form hypotheses through structured, evidence-based reasoning — NOT guessing.
4. Spawn parallel `Explore` subagents (via `runSubagent`) to test hypotheses against codebase evidence.
5. If 2+ hypotheses fail → activate the `brainstorming` skill to explore alternative angles.
6. Trace backward to root cause (not just symptom location).

See `references/diagnosis-protocol.md` for full methodology.

Mark todo 2 `completed`.
**Output:** `✓ Step 2: Diagnosed - Root cause: [summary], Evidence: [brief], Scope: [N files]`

### Step 3: Implement Fix
Mark todo 3 `in-progress` (after steps 1 + 2 complete).

Fix the ROOT CAUSE per diagnosis findings. Not symptoms.

- Activate the `brainstorming` skill if stuck on approach.
- Reason through complex logic step by step before editing.
- Minimal changes. Follow existing patterns.
- For multi-file fixes, delegate to a `ccb-hu-developer` subagent via `runSubagent`.

Mark todo 3 `completed`.
**Output:** `✓ Step 3: Implemented - [N] files changed`

### Step 4: Verify + Prevent
Mark todo 4 `in-progress`.

**Mandatory:**
1. **Iron-law verify:** Re-run the EXACT commands from pre-fix state capture (via `run_in_terminal`). Compare before/after.
2. **Regression test:** Add/update test(s) covering the fixed issue. Test MUST fail without fix, pass with fix.
3. **Side-effect sweep (HARD-GATE-NO-SIDE-EFFECTS):** Walk each dependent caller of changed functions from Step 1 blast-radius. Run tests in modules that share files/contracts. Confirm public contracts (signatures, schemas, APIs, env vars) unchanged. See SKILL.md HARD-GATE-NO-SIDE-EFFECTS.
4. **Defense-in-depth:** Apply prevention layers where applicable (see `references/prevention-gate.md`).
5. **Verification sweep:** Run checks sequentially with `run_in_terminal` (Copilot runs one command at a time):
```
run_in_terminal(command="mvn -q compile", explanation="Verify compile")
run_in_terminal(command="mvn -q checkstyle:check", explanation="Verify lint/style")
run_in_terminal(command="mvn -q test", explanation="Verify tests")
```
> Use the `maven-build` skill for module/profile conventions. For JS/TS substitute `npm`/`bun` scripts.

**On regression / side effect:** Use `vscode_askQuestions` with 2-4 concrete options (revert / narrow scope / update dependents / accept). Never silently patch.

**If verification fails:** Loop back to Step 2 (re-diagnose). Max 3 attempts.

Mark todo 4 `completed`.
**Output:** `✓ Step 4: Verified + Prevented - [before/after], [N] tests added, [M] guards`

### Step 5: Code Review
Mark todo 5 `in-progress`.
Spawn a `ccb-hu-code-reviewer` subagent via `runSubagent` (or activate the `ccb-hu-code-review` skill for an inline review).

See `references/review-cycle.md` for mode-specific handling.

Mark todo 5 `completed`.
**Output:** `✓ Step 5: Review [score]/10 - [status]`

### Step 6: Finalize
Mark todo 6 `in-progress`.
- Report summary: root cause, changes, prevention measures, confidence score
- Update plan/task status via `manage_todo_list`
- Update docs if needed via a `ccb-hu-technical-doc` subagent
- Ask to commit via a `ccb-hu-git-manager` subagent (or the `ccb-hu-git-manager` skill)

Mark todo 6 `completed`.
**Output:** `✓ Step 6: Complete - [action]`

## Skills/Subagents Activated

| Step | Skills/Subagents |
|------|------------------|
| 1 | `ccb-hu-seek` skill OR parallel `Explore` subagents |
| 2 | inline structured diagnosis, `Explore` subagent (deep investigation), parallel `Explore` (hypotheses), `brainstorming` skill (if 2+ fail) |
| 3 | `brainstorming` skill (if stuck), `ccb-hu-developer` subagent (multi-file) |
| 4 | `ccb-hu-tester` subagent, `run_in_terminal` verification |
| 5 | `ccb-hu-code-reviewer` subagent / `ccb-hu-code-review` skill |
| 6 | `manage_todo_list`, `ccb-hu-git-manager`, `ccb-hu-technical-doc` subagents |

**Rules:** Don't skip steps. Validate before proceeding. One phase at a time.
**Frontend:** Use the `web-testing` skill or the browser tools (`open_browser_page`, `read_page`, `screenshot_page`) to verify UI.
**Visual Assets:** Use `screenshot_page` / `read_page` browser tools to capture and analyze visual state.
