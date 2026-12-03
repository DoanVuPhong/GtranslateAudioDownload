# Review Cycle

Mode-aware review handling for fixes.

## Review Inputs (gather before finalize)

Before finalize, commit, ship, push, PR, or deploy, make sure you have:

- **Context summary**: root cause, repro, blast radius, contracts touched
- **Risk classification**: is this high-risk (security, data loss, public contract, large diff, ship-like)?
- **Verification evidence**: exact repro rerun output, tests run, side-effect sweep result
- **Review decision**: outcome from the `ccb-hu-code-reviewer` subagent (or `ccb-hu-code-review` skill)

These can be tracked inline in your summary / `manage_todo_list` — there is no separate artifact file
or gate script in this environment.

## Autonomous Mode

```
cycle = 0
LOOP:
  1. Run the ccb-hu-code-reviewer subagent -> review decision
  2. Classify risk (high-risk / large-diff / ship-like?)
  3. Re-verify: rerun exact repro, tests, side-effect sweep

  4. IF high-risk AND not humanApproved:
     -> STOP via vscode_askQuestions before finalize/commit/ship

  5. IF review decision == PASS
     AND verification passes
     AND not high-risk:
     -> Output: "Review PASS - verified - Auto-approved"
     -> PROCEED

  6. ELSE IF blocking issue exists AND cycle < 3:
     -> Output: "Auto-fixing blocking issues (cycle [cycle+1]/3)"
     -> Fix issues
     -> Re-run exact repro, tests, side-effect sweep
     -> cycle++, GOTO LOOP

  7. ELSE:
     -> ESCALATE to user via vscode_askQuestions
```

Any review score is advisory. It never approves by itself — verification must pass too.

## Human-in-the-Loop Mode

```
ALWAYS:
  1. Run the ccb-hu-code-reviewer subagent -> review decision
  2. Re-verify and run side-effect sweep
  3. Display findings:
     - review decision, score, criticals
     - verification status and any blocking reasons
  4. Use vscode_askQuestions:
     IF verification blocks OR critical_count > 0:
       - "Fix blocking issues"
       - "Abort"
     ELSE:
       - "Approve"
       - "Fix warnings/suggestions"
       - "Abort"
  5. Handle response:
     - Fix -> implement, re-test, re-review (max 3 cycles)
     - Approve -> proceed
     - Abort -> stop workflow
```

## Quick Mode Review

Quick mode may skip the deep review only when all are true:

- low risk
- small diff
- no finalize/commit/ship/push/PR/deploy action requested
- exact repro and regression test pass

Otherwise use the autonomous flow above.

## Critical Issues (Always Block)

- Security vulnerabilities (XSS, SQL injection, OWASP)
- Performance bottlenecks (O(n^2) when O(n) possible)
- Architectural violations
- Data loss risks
- Breaking changes without migration
- Missing proof for original symptom or blast-radius side effects
