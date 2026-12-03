# Deep Workflow

Full pipeline with research, brainstorming, and planning for complex issues. Uses the `manage_todo_list` tool for phase tracking.

## Todo Setup (Before Starting)

Create all phase todos upfront. Steps 1+2+3 are investigated together (scout + diagnose + research).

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

## Steps

### Step 1: Scout Codebase (investigate with Steps 2+3)
Mark todo 1 `in-progress`.

**Mandatory:** Activate the `ccb-hu-seek` skill or launch 2-3 `Explore` subagents in parallel via `runSubagent`:
```
runSubagent(agentName="Explore", prompt="Find error origin and affected components", description="Trace error")
runSubagent(agentName="Explore", prompt="Find module boundaries and dependencies", description="Map deps")
runSubagent(agentName="Explore", prompt="Find related tests and similar patterns", description="Find patterns")
```

Map: all affected files, module boundaries, call chains, test coverage gaps.

See `references/parallel-exploration.md` for patterns.

Mark todo 1 `completed`.
**Output:** `✓ Step 1: Scouted - [N] files, system impact: [scope]`

### Step 2: Diagnose Root Cause (investigate with Steps 1+3)
Mark todo 2 `in-progress`.

**Mandatory:**
1. **Capture pre-fix state:** Record ALL error messages, failing tests, stack traces, logs.
2. Investigate systematically — root-cause tracing (see `references/diagnosis-protocol.md`).
3. Form hypotheses through structured, evidence-based reasoning.
4. Spawn parallel `Explore` subagents (via `runSubagent`) to test each hypothesis.
5. If 2+ hypotheses fail → activate the `brainstorming` skill to explore alternative angles.
6. Trace backward through call chain to ROOT CAUSE origin.

See `references/diagnosis-protocol.md` for full methodology.

Mark todo 2 `completed`.
**Output:** `✓ Step 2: Diagnosed - Root cause: [summary], Evidence: [chain]`

### Step 3: Research (investigate with Steps 1+2)
Mark todo 3 `in-progress`.
Spawn a `ccb-hu-researcher` subagent via `runSubagent` for external knowledge.

- Search latest docs, best practices
- Find similar issues/solutions
- Gather security advisories if relevant

Mark todo 3 `completed`.
**Output:** `✓ Step 3: Research complete - [key findings]`

### Step 4: Brainstorm
Mark todo 4 `in-progress` (after steps 1 + 2 + 3 complete).
Activate the `brainstorming` skill.

- Evaluate multiple approaches using scout + diagnosis + research findings
- Consider trade-offs
- Get user input on preferred direction

Mark todo 4 `completed`.
**Output:** `✓ Step 4: Approach selected - [chosen approach]`

### Step 5: Plan
Mark todo 5 `in-progress`.
Spawn a `ccb-hu-planner` subagent via `runSubagent` (or activate the `ccb-hu-planning` skill) to create an implementation plan.

- Break down into phases
- Identify dependencies
- Define success criteria
- Include prevention measures in plan

Mark todo 5 `completed`.
**Output:** `✓ Step 5: Plan created - [N] phases`

### Step 6: Implement
Mark todo 6 `in-progress`.
Implement per plan. Delegate to a `ccb-hu-developer` subagent via `runSubagent` for multi-file work.

- Fix ROOT CAUSE per diagnosis — not symptoms
- Follow plan phases
- Minimal changes per phase

Mark todo 6 `completed`.
**Output:** `✓ Step 6: Implemented - [N] files, [M] phases`

### Step 7: Verify + Prevent
Mark todo 7 `in-progress`.

**Mandatory:**
1. **Iron-law verify:** Re-run EXACT commands from pre-fix state via `run_in_terminal`. Compare before/after.
2. **Regression test:** Add comprehensive tests. Tests MUST fail without fix, pass with fix.
3. **Side-effect sweep (HARD-GATE-NO-SIDE-EFFECTS):** Walk each dependent caller of changed functions from Step 1 blast-radius. Run tests in modules that share files/contracts. Confirm public contracts (signatures, schemas, APIs, env vars) unchanged. See SKILL.md HARD-GATE-NO-SIDE-EFFECTS.
4. **Defense-in-depth:** Apply all relevant prevention layers (see `references/prevention-gate.md`).
5. **Verification sweep:** Run checks sequentially with `run_in_terminal`: compile + lint + build + test.
6. **Edge cases:** Test boundary conditions, security implications, performance impact.

**On regression / side effect:** Use `vscode_askQuestions` with 2-4 concrete options (revert / narrow scope / update dependents / accept). Never silently patch.

**If verification fails:** Loop back to Step 2 (re-diagnose). Max 3 attempts → question architecture.

See `references/prevention-gate.md` for prevention requirements.

Mark todo 7 `completed`.
**Output:** `✓ Step 7: Verified + Prevented - [before/after], [N] tests, [M] guards`

### Step 8: Code Review
Mark todo 8 `in-progress`.
Spawn a `ccb-hu-code-reviewer` subagent via `runSubagent` (or activate the `ccb-hu-code-review` skill).

See `references/review-cycle.md` for mode-specific handling.

Mark todo 8 `completed`.
**Output:** `✓ Step 8: Review [score]/10 - [status]`

### Step 9: Finalize
Mark todo 9 `in-progress`.
- Report summary: root cause, evidence chain, changes, prevention measures, confidence score
- Update plan/task status via `manage_todo_list`
- Spawn a `ccb-hu-technical-doc` subagent for documentation
- Spawn a `ccb-hu-git-manager` subagent for commit (or use the `ccb-hu-git-manager` skill)

Mark todo 9 `completed`.
**Output:** `✓ Step 9: Complete - [actions taken]`

## Skills/Subagents Activated

| Step | Skills/Subagents |
|------|------------------|
| 1 | `ccb-hu-seek` skill OR parallel `Explore` subagents |
| 2 | inline structured diagnosis, parallel `Explore`, `brainstorming` skill (if 2+ fail) |
| 3 | `ccb-hu-researcher` (investigated with steps 1+2) |
| 4 | `brainstorming` skill |
| 5 | `ccb-hu-planner` / `ccb-hu-planning` skill |
| 6 | `ccb-hu-developer` subagent |
| 7 | `ccb-hu-tester` subagent, `run_in_terminal` verification |
| 8 | `ccb-hu-code-reviewer` subagent / `ccb-hu-code-review` skill |
| 9 | `manage_todo_list`, `ccb-hu-technical-doc`, `ccb-hu-git-manager` |

**Rules:** Don't skip steps. Validate before proceeding. One phase at a time.
**Frontend:** Use the `web-testing` skill or the browser tools (`open_browser_page`, `read_page`, `screenshot_page`) to verify UI.
**Visual Assets:** Use `screenshot_page` / `read_page` browser tools to capture and analyze visual state.
