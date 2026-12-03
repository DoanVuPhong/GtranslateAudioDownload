# QA Analysis

A QA validation-thinking skill for AI agents: validate what can be asserted safely, surface what is
unclear, and keep inference out of test artefacts.

## Description

Convergent QA validation. It splits a behavior, requirement, draft expected result, or suspected
bug into assertion "slices" and labels each:

- **Confirmed** — backed by an accepted, same-scope source (cited).
- **Ambiguous** — source missing, partial, or contradictory; clarify before testing.
- **Unproven** — inference, analogy, or implementation detail; excluded from artefacts.

Output is one QA Analysis led by a `Verdict` block. The skill does not design tests, implement, or
propose solutions, and never confirms behavior from code or a developer's explanation. When an
ambiguity blocks a test, it stops and asks instead of guessing.

## Prerequisites

- An agent that can load this skill (defined by `SKILL.md` and its `references/`).
- Access to the ticket's accepted source authority (requirement, linked sources) so behaviors can
  be cited rather than guessed.

## Configuration

None. Invoke it with the concern to validate:

```
/qa-analysis "<requirement, behavior, assertion, or QA concern>"
```

Output sections (empty ones are omitted):

```
Verdict                      Readiness, top blocker, counts, next action
Confirmed Behaviors          cited safe assertions
Ambiguous Behaviors          clarify before testing; [BLOCKS TEST] or [non-blocking]
Unproven Behaviors           inferred / unsupported, excluded
Suspected Bugs / Debate Pts  questions for Dev/BA, never confirmed defects
QA Risks                     false-positive / contract-break / coverage, with severity
QA Recommendation            what to assert, what to exclude, what to clarify
```

## Examples

**1. Draft expected result not traceable upstream**

```
/qa-analysis "Expected: refund = full order total. Source: only the test ticket's own Expected
Results, no linked requirement."
```

Verdict → `NOT READY`: the value is `Confirmed` only as-authored in the ticket, not traceable
upstream; clarify before writing tests.

**2. Suspected bug, not a confirmed defect**

```
/qa-analysis "The story says status becomes COMPLETED, but the linked design shows PENDING. Bug?"
```

Recorded under **Suspected Bugs / Debate Points** as a question for Dev/BA; the conflicting slice is
marked **Ambiguous** (source conflict), not a confirmed defect.

**3. Test-blocking ambiguity → stop and ask**

```
/qa-analysis "Validate 'a new account row is created'. The ticket only says the account is updated."
```

The deciding slice is **Ambiguous** and blocks the test, so the skill asks for clarification instead
of inferring.
