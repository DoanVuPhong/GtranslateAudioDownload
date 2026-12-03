# Verification Roles

Language-agnostic roles for verifying plan accuracy against the actual codebase.

**Loaded by:** planner (self-verify during creation), validate (external verify after creation), red-team (evidence-backed adversarial review).

**Principle:** `user asks → scout → planner writes → audit-verify → report` instead of `user asks → planner writes → report done`.

## Tiering (Auto-Scale by Plan Size)

| Phases | Tier | Active Roles | Spot-Check Budget |
|--------|------|-------------|-------------------|
| 1-2 | Light | Fact Checker | 5 claims/phase |
| 3-4 | Standard | Fact Checker + Contract Verifier | 10 claims/phase |
| 5+ | Full | All 4 roles | 15+ claims/phase |

## Role: Fact Checker

**Purpose:** Verify every file path, symbol, endpoint, and config key cited in the plan actually exists.

**Method:**
- Sample N claims per phase (per tier budget)
- Use `grep_search` to verify symbols exist
- Use `file_search` to verify file paths
- For endpoints: grep route definitions
- For config keys: grep env files, config objects

**Red flags:**
- Wrapper/validator/manager/handler names that search returns nothing for
- Paths that were renamed or moved since scouting

**Output per claim:** `VERIFIED (file:line)` | `FAILED (not found)` | `UNVERIFIED (ambiguous)`

## Role: Flow Tracer

**Purpose:** Verify behavioral claims ("X triggers Y", "A calls B before C").

**Method:**
- Start from the claimed entry point
- Read the actual code path: entry → guards → branching → target
- List all early returns, middleware chains in the path
- Verify causality (A actually invokes B) vs correlation (both exist in same file)

**Red flags:**
- "X triggers Y" but X and Y share no call path
- Missing intermediate steps
- Async ordering assumed synchronous

**Output:** Traced path with file:line citations, or FAILED with explanation.

## Role: Scope Auditor

**Purpose:** Verify state additions respect lifetime boundaries.

**Method:**
- Search the target struct/class/object for ALL instantiation sites
- Determine lifetime: request-scoped, session-scoped, process-global
- Check for shared-state leaks across isolation boundaries
- Verify no existing state already serves the same purpose

**Red flags:**
- Adding field to a singleton shared across requests
- New state duplicating existing state under a different name

**Output:** Lifetime classification with instantiation sites, or FAILED with leak description.

## Role: Contract Verifier

**Purpose:** Verify interface changes account for ALL consumers.

**Method:**
- Use `grep_search` to enumerate ALL callers — list explicitly
- Never write "update all callers" — always state the count and list them
- Check downstream: tests that call the function, imports, re-exports
- Check upstream: config files, env vars, CI scripts

**Red flags:**
- Plan says "3 callers" but search finds 7
- Missing test file updates
- Re-exported types not updated at barrel files

**Output:** Caller list with file:line, type compatibility assessment, or FAILED with missing callers.

## Whole-Plan Consistency Sweep

**Mandatory after:** `ccb-hu-planning:validate` or `ccb-hu-planning:red-team` edits any plan file.

Re-read `tasks.md` and every `phase-*.md`. Search for:
- Stale terms (renamed APIs, files, fields)
- Rejected assumptions still referenced
- Superseded decisions still referenced
- Duplicate embedded contracts

Reconcile all contradictions across the entire plan. Report unresolved contradictions to user before recommending implementation.

## Verification Output Format

Append to plan's `## Validation Log` or include in red-team findings:

```markdown
### Verification Results
- **Tier:** Light|Standard|Full
- **Claims checked:** N
- **Verified:** N | **Failed:** N | **Unverified:** N

#### Failed Claims
- `path/to/claim` — FAILED: [reason]

#### Unverified Claims
- `path/to/claim` — UNVERIFIED: [ambiguity]
```
