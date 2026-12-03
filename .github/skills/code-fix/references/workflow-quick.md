# Quick Workflow

Fast scout-diagnose-fix-verify cycle for simple issues.

## Steps

### Step 1: Scout (Minimal)
Locate affected file(s) and their direct dependencies only.
- Read error message → identify file path
- Check direct imports/dependencies of affected file
- Skip full codebase mapping

**Output:** `✓ Step 1: Scouted - [file], [N] direct deps`

### Step 2: Diagnose (Abbreviated)
Investigate the error directly with structured, evidence-based reasoning (see `references/diagnosis-protocol.md`).

- Read error message/logs
- **Capture pre-fix state:** Record exact error output (this is your verification baseline)
- Identify root cause (usually obvious for simple issues)
- Skip parallel hypothesis testing for trivial cases

**Output:** `✓ Step 2: Diagnosed - Root cause: [brief description]`

### Step 3: Fix & Verify
Implement the fix directly.
- Make minimal changes
- Follow existing patterns

**Verification:**
Run checks sequentially with `run_in_terminal` (Copilot runs one command at a time):
```
run_in_terminal(command="mvn -q compile", explanation="Verify compile")
run_in_terminal(command="mvn -q checkstyle:check", explanation="Verify lint/style")
```
> For JS/TS projects substitute `npm run typecheck` / `npm run lint`.

**Before/After comparison:** Re-run the EXACT command from pre-fix state capture. Compare output.

See `references/parallel-exploration.md` for patterns.

**Output:** `✓ Step 3: Fixed - [N] files, verified (compile/lint passed)`

### Step 4: Review + Prevent
Spawn a `ccb-hu-code-reviewer` subagent via `runSubagent` (or activate the `ccb-hu-code-review` skill) for a quick review with explicit side-effect sweep.

Prompt: "Quick review of fix for [issue]. Check: (a) acceptance criteria met, (b) no regression to business logic in blast-radius from Step 1 scout, (c) no breaking changes to public contracts (signatures, schemas, APIs, env vars), (d) follows existing patterns, (e) no new lint/type/build errors. Score X/10. Explicitly flag any side effects."

See HARD-GATE-NO-SIDE-EFFECTS in SKILL.md — on reviewer-flagged regression → use `vscode_askQuestions` with 2-4 options (revert / narrow / update dependents / accept).

**Prevention (abbreviated for Quick):**
- Type errors/lint: type system IS the test → regression test optional
- Bug fixes: add at least 1 test covering the fixed scenario
- Still require before/after comparison of verification output

**Review handling:** See `references/review-cycle.md`

**Output:** `✓ Step 4: Review [score]/10 - [prevention measures]`

### Step 5: Report
Report summary to user (root cause, files changed, prevention).

**Output:** `✓ Step 5: Reported`

### Step 6: Finalize (MANDATORY — every fix)
1. **Update progress via `manage_todo_list`** → mark any related plan/task items complete.
2. Spawn a `ccb-hu-technical-doc` subagent if API/behavior changed.
3. Confirm all todos are marked `completed`.
4. Spawn a `ccb-hu-git-manager` subagent to commit (or use the `ccb-hu-git-manager` skill).

**Output:** `✓ Step 6: Finalized - progress updated, committed`

## Skills/Subagents Activated

| Step | Skills/Subagents |
|------|------------------|
| 1 | `ccb-hu-seek` skill (minimal) or direct file read |
| 2 | inline structured diagnosis |
| 3 | `run_in_terminal` for verification |
| 4 | `ccb-hu-code-reviewer` subagent / `ccb-hu-code-review` skill |
| 5 | Report |
| 6 | `manage_todo_list`, `ccb-hu-technical-doc`, `ccb-hu-git-manager` / `ccb-hu-git-manager` skill |

## Notes

- Skip if review fails → escalate to Standard workflow
- Total steps: 6
- No planning phase needed
- Pre-fix state capture is STILL mandatory (even for quick fixes)
- Step 6 finalize is MANDATORY for every fix
