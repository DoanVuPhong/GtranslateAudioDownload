---
name: code-fix
description: "Use when fixing bugs, errors, test failures, or CI/CD issues. Triggered for type errors, lint issues, log errors, UI bugs, or code problems with intelligent routing."
argument-hint: "[issue] [--auto|--review|--quick|--parallel]"
---

## When to Use

- When fixing bugs, errors, test failures, or CI/CD issues
- When encountering type errors, lint issues, or log errors
- When debugging UI bugs or code problems requiring intelligent routing


# Code Fix - Smart Issue Resolution

Unified skill for fixing issues of any complexity with intelligent routing.

**Principles:** YAGNI, KISS, DRY | Token efficiency | Concise reports

## Arguments

- `--auto` - Autonomous mode (**default**); high-risk fixes stop for human approval before finalize/commit/ship
- `--review` - Human-in-the-loop review mode
- `--quick` - Quick mode for trivial issues
- `--parallel` - Parallel mode: route to parallel `ccb-hu-developer` subagents per issue

<HARD-GATE>
Do NOT propose or implement fixes before completing Steps 1-2 (Seek + Diagnose).
Symptom fixes are failure. Find the cause first through structured analysis, NEVER guessing.
If 3+ fix attempts fail, STOP and question the architecture — discuss with user before attempting more.
User override: `--quick` mode allows fast seek→diagnose→fix cycle for trivial issues (lint, type errors).
</HARD-GATE>

<HARD-GATE-SEEK-FIRST>
Always seek the codebase BEFORE asking clarifying questions or forming hypotheses. Mandatory seek outputs (collect before Step 2):
1. Project type, language(s), framework(s) — from package.json/pyproject.toml/go.mod/etc.
2. The exact file(s) where the symptom surfaces + their direct callers/dependents
3. Related tests covering the affected area
4. Recent commits (`git log --oneline -20`) touching scouted files — possible introducer
5. Existing patterns/conventions for this kind of code (so the fix matches them)

State a 3-6 bullet codebase-context summary to the user before asking questions.
</HARD-GATE-SEEK-FIRST>

<HARD-GATE-EXACT-ROOT-CAUSE>
Do NOT propose a fix until you can answer ALL of these in one concrete sentence each:

1. **Exact symptom**: precise error message / failing assertion / observed behavior (copy verbatim, not paraphrased).
2. **Reproduction steps**: minimal sequence that triggers it (commands, inputs, environment).
3. **Expected vs actual**: what SHOULD happen vs what DOES happen.
4. **Root cause** (not symptom): the underlying defect — a specific line, missing check, race condition, contract violation, or design flaw. Cite file:line evidence.
5. **Why now**: what change/condition exposed it (recent commit, data shape, env, dep upgrade).
6. **Blast radius**: every code path that depends on the broken behavior or shares the same root cause.

If ANY item is vague ("probably", "I think", "something with…"), use `vscode_askQuestions` to gather missing facts (logs, repro, env) OR run more seek/debug — never guess.

Ground every `vscode_askQuestions` option in seek findings (specific files, specific commits, specific functions) — never abstract.
</HARD-GATE-EXACT-ROOT-CAUSE>

<HARD-GATE-NO-SIDE-EFFECTS>
The fix is NOT done until verified to be side-effect-free. Step 5 MUST prove:

1. Original symptom no longer reproduces (re-run exact pre-fix repro from Step 2).
2. All tests in modified files + transitively-affected modules pass.
3. No business logic / workflow regression in the **blast radius** identified above (run those tests too, or manually walk the affected flows).
4. No new lint/type/build errors introduced anywhere.
5. Public API contracts (function signatures, exported types, response shapes, DB schemas, env vars) unchanged — OR change is intentional and called out.

If verification reveals a side effect, regression, or broken workflow, STOP. Do NOT silently patch around it. Use `vscode_askQuestions` to present:
- What broke (file, test, workflow)
- Why the fix caused it (1-line cause)
- 2-4 concrete options to choose from, e.g.:
  - "Revert the fix and try a different root-cause angle"
  - "Keep the fix and update the dependent code at <files> to match the new contract"
  - "Narrow the fix scope to <subset> so the regression goes away"
  - "Accept the regression — it was buggy behavior the test was locking in"

Let the user decide. Do not assume.
</HARD-GATE-NO-SIDE-EFFECTS>

## Anti-Rationalization

| Thought | Reality |
|---------|---------|
| "I can see the problem, let me fix it" | Seeing symptoms ≠ understanding root cause. Seek first. |
| "Quick fix for now, investigate later" | "Later" never comes. Fix properly now. |
| "Just try changing X" | Random fixes waste time and create new bugs. Diagnose first. |
| "It's probably X" | "Probably" = guessing. Use structured diagnosis. Verify first. |
| "One more fix attempt" (after 2+) | 3+ failures = wrong approach. Question architecture. |
| "Emergency, no time for process" | Systematic diagnosis is FASTER than guess-and-check. |
| "I already know the codebase" | Knowledge decays. Seek to verify assumptions before acting. |
| "The fix is done, tests pass" | Without prevention, same bug class will recur. Add guards. |

## Process Flow (Authoritative)

```mermaid
flowchart TD
    A[Issue Input] --> B[Step 0: Mode Selection]
    B --> C[Step 1: Seek - Understand Context]
    C --> D[Step 2: Diagnose - Structured Root Cause Analysis]
    D --> E[Step 3: Complexity Assessment + Task Orchestration]
    E -->|Simple| F[Quick Workflow]
    E -->|Moderate| G[Standard Workflow]
    E -->|Complex| H[Deep Workflow]
    E -->|Parallel| I[Multi-Agent Fix]
    F --> J[Step 4: Fix Implementation]
    G --> J
    H --> J
    I --> J
    J --> K[Step 5: Verify + Prevent]
    K -->|Pass + Prevention in place| L[Step 6: Finalize]
    K -->|Fail, <3 attempts| D
    K -->|Fail, 3+ attempts| M[Question Architecture]
    M --> N[Discuss with User]
    L --> O[Report + Docs + Commit]
```

**This diagram is the authoritative workflow.** If prose conflicts with this flow, follow the diagram.

## Workflow

### Step 0: Mode Selection

**First action:** If no mode flag is in the request, use `vscode_askQuestions` to determine workflow mode:

| Option | Recommend When | Behavior |
|--------|----------------|----------|
| **Autonomous** (default) | Simple/moderate issues | Auto-approve when artifacts pass |
| **Human-in-the-loop Review** | Critical/production code | Pause for approval at each step |
| **Quick** | Type errors, lint, trivial bugs | Fast seek → diagnose → fix → review cycle |

See `references/mode-selection.md` for format.

### Step 1: Seek (MANDATORY — never skip)

**Purpose:** Understand the affected codebase BEFORE forming any hypotheses.

**Actions:**
1. Activate `ccb-hu-seek` skill to discover affected files, dependencies, related tests, recent changes (`git log`)
2. Read `./docs` for project context if unfamiliar

**Quick mode:** Minimal seek — locate affected file(s) and their direct dependencies only.
**Standard/Deep mode:** Full seek — map module boundaries, test coverage, call chains.

**Output:** `✓ Step 1: Sought - [N] files mapped, [M] dependencies, [K] tests found`

### Step 2: Diagnose (MANDATORY — never skip)

**Purpose:** Structured root cause analysis. NO guessing. Evidence-based only.

**Actions:**
1. **Capture pre-fix state:** Record exact error messages, failing test output, stack traces, log snippets. This becomes the baseline for Step 5 verification.
2. Form hypotheses through structured reasoning, NOT guessing.
3. Test each hypothesis against codebase evidence.
4. If 2+ hypotheses fail → step back and consider alternative architectural approaches.
5. Create diagnosis report: confirmed root cause, evidence chain, affected scope.

See `references/diagnosis-protocol.md` for full methodology.

**Output:** `✓ Step 2: Diagnosed - Root cause: [summary], Evidence: [brief], Scope: [N files]`

### Step 3: Complexity Assessment & Task Orchestration

Classify before routing. See `references/complexity-assessment.md`.

| Level | Indicators | Workflow |
|-------|------------|----------|
| **Simple** | Single file, clear error, type/lint | `references/workflow-quick.md` |
| **Moderate** | Multi-file, root cause unclear | `references/workflow-standard.md` |
| **Complex** | System-wide, architecture impact | `references/workflow-deep.md` |
| **Parallel** | 2+ independent issues OR `--parallel` flag | Parallel `ccb-hu-developer` subagents |

**Task Orchestration (Moderate+ only):** After classifying, use `todo` tool to track all phases upfront with dependencies.
- Skip for Quick workflow (< 3 steps, overhead exceeds benefit)

### Step 4: Fix Implementation

- Implement fix per selected workflow, updating `todo` items as phases complete.
- Follow diagnosis findings — fix the ROOT CAUSE, not symptoms.
- Minimal changes only. Follow existing patterns.
- Delegate implementation to `ccb-hu-developer` subagent for Moderate/Complex/Parallel workflows.

### Step 5: Verify + Prevent (MANDATORY — never skip)

**Purpose:** Prove the fix works, has NO side effects, and prevents the same bug class from recurring. See HARD-GATE-NO-SIDE-EFFECTS.

**Actions:**
1. **Verify (iron-law):** Run the EXACT commands from pre-fix state capture. Compare output. NO claims without fresh evidence.
2. **Regression test:** Add or update test(s) that specifically cover the fixed issue. The test MUST fail without the fix and pass with it.
3. **Side-effect sweep:** Run tests across the full **blast radius** identified in Step 2 (not just the modified file). Walk each dependent code path. Confirm public contracts unchanged.
4. **Code review (delegate):** Spawn `ccb-hu-code-reviewer` subagent with explicit instructions to check:
   (a) root cause actually addressed (not symptom-patched),
   (b) no broken business logic in blast radius,
   (c) no new failure modes,
   (d) follows existing patterns from seek.
   Pass seek summary + diagnosis report as context.
5. **Prevention:** Apply defense-in-depth validation where applicable. See `references/prevention-gate.md`.

**If verification fails OR a side effect is detected:** Use `vscode_askQuestions` per HARD-GATE-NO-SIDE-EFFECTS — show what broke, why, and 2-4 concrete options. Never silently patch.

**If verification fails:** Loop back to Step 2 (re-diagnose). After 3 failures → question architecture, discuss with user.

**Output:** `✓ Step 5: Verified + Prevented - [before/after comparison], [N] tests added, [M] guards added`

### Step 6: Finalize (MANDATORY — never skip)

1. Report summary: root cause, changes, files, prevention measures, side-effect sweep results
2. `ccb-hu-technical-doc` subagent → update `./docs` if changes warrant
3. Task update → check and mark all items complete in `todo` tool and tasks.md or plan files
4. Use `vscode_askQuestions` to confirm with user if they want to commit via `ccb-hu-gitmanager` subagent

## Required Subagents (MANDATORY)

| Phase | Subagent | Requirement |
|-------|----------|-------------|
| Seek | `ccb-hu-seek` skill | **MUST** activate |
| Diagnose | (inline analysis) | **MUST** complete before fix |
| Implement (Moderate+) | `ccb-hu-developer` | Delegate for multi-file fixes |
| Unit Testing | `ccb-hu-developer` | **MUST** spawn |
| Review | `ccb-hu-code-reviewer` | **MUST** spawn |
| Finalize | `ccb-hu-technical-doc`, `ccb-hu-gitmanager` | **MUST** spawn all 2 |

**CRITICAL ENFORCEMENT:**
- **MUST** use `runSubagent` tool to spawn subagents
- DO NOT implement testing, review, or finalization yourself - DELEGATE
- If workflow ends with 0 `runSubagent` calls, it is INCOMPLETE
- Pattern: `runSubagent(agentName="[type]", prompt="[task]", description="[brief]")`

## Step Output Format

```
✓ Step 0: [Mode] selected
✓ Step 1: Sought - [N] files, [M] deps
✓ Step 2: Diagnosed - Root cause: [summary]
✓ Step 3: [Complexity] detected - [workflow] selected
✓ Step 4: Fixed - [N] files changed
✓ Step 5: Verified + Prevented - [tests added], [guards added]
✓ Step 6: Complete - [action taken]
```

## References

Load as needed:
- `references/mode-selection.md` - Mode selection format
- `references/diagnosis-protocol.md` - Structured diagnosis methodology
- `references/prevention-gate.md` - Prevention requirements after fix
- `references/complexity-assessment.md` - Classification criteria
- `references/workflow-quick.md` - Quick: seek → diagnose → fix → verify+prevent → review
- `references/workflow-standard.md` - Standard: full pipeline with todos
- `references/workflow-deep.md` - Deep: research + plan with todos
- `references/review-cycle.md` - Review logic (autonomous vs HITL)

**Specialized Workflows:**
- `references/workflow-ci.md` - GitHub Actions/CI failures
- `references/workflow-logs.md` - Application log analysis
- `references/workflow-test.md` - Test suite failures
- `references/workflow-types.md` - TypeScript/Java type errors
- `references/workflow-ui.md` - Visual/UI issues

<required>
**On activation:**
1. Use `manage_todo_list` to plan fix steps — mark in-progress before starting, completed immediately after finishing.
2. Diagnose the root cause using error messages, logs, or test output.
3. Apply targeted fixes and verify the issue is resolved.
4. Confirm no regressions were introduced by the fix.
</required>
