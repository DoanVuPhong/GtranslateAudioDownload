# QA Analysis Guide

| Field | Value |
|---|---|
| Status | Stable |
| Audience | QA agent internal |
| Owner | qa-analysis |

## Purpose

Use this guide to classify QA assertions by source authority, ambiguity, and execution safety, and to frame suspected bugs and debate points safely. This guide is the single source of truth for classification rules, source authority, output shape, examples, anti-patterns, and self-audit checks. The flow file references this guide rather than restating it.

## Owned Capability

This guide owns assertion-safety classification rules, accepted source authority, scope definition, conflict handling, output shape, examples, anti-patterns, and self-audit checks for QA Analysis.

## Review Inputs

- A behavior, expected result, or test assertion needs source-authority review.
- A requirement is partial, ambiguous, inferred, or easy to over-assert.
- A QA wants to raise a suspected bug or a point to debate with Dev or BA.
- A downstream QA skill needs a concise QA Analysis before using a claim.

## Boundary Notes

QA Analysis classifies assertion safety only. Ownership stays with the relevant downstream skill for:

- Scenario Matrix, Test Data, or execution test-case placement.
- Jira story analysis, linked-test inventory, or automation implementation.
- Architecture, solution design, refactor direction, or implementation trade-offs.

## Scope Definition

"Same-scope" is anchored to the specific story or ticket ID under review.

- A source is same-scope only when it names that ID or is explicitly linked to it.
- A similar feature, sibling story, or neighboring ticket is not same-scope, even if wording looks identical.
- If scope cannot be established for a source, treat that source as not accepted.

## Source Rules

Accepted sources (must be same-scope):
- Same-scope Jira story or test ticket requirement text.
- User-confirmed requirement-analysis artefact for the same story or test scope.
- Approved QA analysis artefact explicitly traceable to source text.
- Explicitly linked Confluence spec, SOW, or domain rule for the same feature.
- Explicit business rule already loaded into context for the same scope.

Provenance of a `Confirmed` slice — tag which source backs it:
- `source-backed`: an approved source *above the ticket under review* supports the slice — a linked story, acceptance criteria, signed-off specification, Confluence spec, API contract, or SME-confirmed requirement.
- `as-authored`: only the test ticket's own requirement text supports the slice. It is safe to assert as written, but it is not traceable to an upstream requirement, so a wrong ticket value cannot be caught. A test ticket is an accepted same-scope source for *what it states*, but its own expected values do not become upstream requirement truth by themselves.

Conditional sources:
- Jira comments may be accepted only when same-scope, decision-like, not contradicted by a newer source, and cited explicitly in the review or promoted into user-confirmed QA analysis.

Not accepted by default:
- Similar behavior in another feature, bundle, or group.
- Neighboring tickets, sibling stories, or older tests without explicit linkage.
- Tester convenience assumptions about dates, statuses, rows, or lifecycle effects.
- DB patterns, UI habits, or system folklore with no explicit requirement source.
- Developer explanations, observed code behavior, or implementation details. These may open an `Ambiguous` item to clarify, but cannot `Confirm` an expected behavior.

## Conflict And Recency Rules

- If two accepted sources disagree about the same slice — or a single same-scope source makes two statements that cannot both hold for that slice — mark it `Ambiguous` and require upstream clarification. Do not select the source that seems more authoritative or more correct, and do not resolve a self-contradiction by silently keeping only the statement that is easier to test.
- "Newer" means a later timestamp or version on a same-scope source. If relative timing cannot be established, treat the sources as in conflict and mark the slice `Ambiguous`.

## Canonical Rules

- `Confirmed`: an accepted same-scope or explicitly linked source supports this exact assertion slice. Tag every `Confirmed` slice with its provenance — `source-backed` or `as-authored` (defined under Source Rules) — so downstream can tell an upstream-backed value from one that is only as-authored in the ticket.
- `Ambiguous`: source is missing detail, partial, contradictory, in conflict, or requires clarification before execution assertion.
- `Unproven`: assertion relies on analogy, habit, similar feature behavior, runtime convenience, implementation detail, or unsupported inference.
- Split trigger, setup, output, absence, field, status, count, generated artefact, and lifecycle-transition claims into separate slices.
- Absence and negative assertions require the same source authority as positive assertions.
- Existing tests can prove regression intent only when explicitly linked and accepted for the same scope; they do not create new requirement truth by themselves.
- Fail-closed: a slice stays `Confirmed` only if every relevant check passes decisively. Otherwise downgrade it.

## Handling Suspected Bugs And Debate Points

A QA may suspect a bug or disagree with Dev or BA. Keep this within validation discipline:

- A suspected bug is a hypothesis that some observed or described behavior conflicts with an expected behavior. State it as a question or risk, citing the accepted source for the expected behavior it would violate.
- If there is no accepted same-scope source for the expected behavior, the bug claim itself is `Unproven`. Raise it as a clarification question, not a defect.
- Debate points for Dev or BA are framed as "needs confirmation" items, not as conclusions. The goal is to open an ambiguity for upstream resolution, not to win an argument.
- Never let a suspected bug become a `Confirmed` expected result without source authority.

## Returned Review

Return one concise QA Analysis. Lead with the `Verdict` block; everything below it is the supporting detail. Omit any section — or any individual sub-field — that has no content rather than printing it empty.

### Verdict

Read this first; every section below is the supporting detail. This block only summarises the detail sections — it must not introduce any judgement that is not already supported below.

- Readiness: `READY` | `NOT READY` | `PARTIAL` — to write test cases from this requirement.
- Top blocker: the single most severe item blocking test authoring, taken from the highest-severity `QA Risk` or a `[BLOCKS TEST]` `Ambiguous` item. Omit only when Readiness is `READY`.
- Counts: N confirmed · N ambiguous · N unproven · N open bugs (lowercase and number-first on purpose, so this summary line does not collide with the capitalised classification labels a consumer keys on).
- Next action: the concrete next step (for example, "clarify N points with Dev or BA before writing tests").

### Confirmed Behaviors

- Behavior:
- Source authority (same-scope, cited):
- Provenance: `source-backed` (an approved source above the ticket under review supports it) or `as-authored` (only the test ticket's own text supports it — safe as written, not traceable to an upstream requirement)
- Safe execution assertion:
- Safe use:

### Ambiguous Behaviors

- Behavior:
- Blocking: `[BLOCKS TEST]` when this ambiguity must be resolved before an expected result or test case can be written (a stop-and-ask item — see the source-conflict and stop-and-ask rules), otherwise `[non-blocking]`.
- Missing, partial, or conflicting source:
- Clarification needed before testing:
- Blocked assertion use:

### Unproven Behaviors

- Behavior:
- Why it is unsafe:
- Must be excluded from QA answers and downstream test artefact assertions:
- Also exclude from expected-value or expected-output tables:

### Suspected Bugs / Debate Points

- Concern:
- Expected behavior it would violate (with source, or marked unproven):
- Question to raise with Dev or BA:
- Status: open for upstream clarification

### QA Risks

Tag each risk with `severity: high | medium | low`; the highest-severity risk feeds `Verdict` → Top blocker.

- False-positive risk:
- Silent contract-break risk:
- Coverage or review risk:

### QA Recommendation

- Safe to assert:
- Safe as setup or context only:
- Must stay out of assertions:
- Must be clarified upstream:

## Examples

Confirmed:
- Requirement says a removal action ends the current active entitlement and explicitly creates no future entitlement record.
- QA result: `Confirmed` for ending the active record and for absence of a future record.

Provenance — source-backed vs as-authored:
- Ticket A's expected status `COMPLETED` is also stated in a linked signed-off spec; Ticket B's expected refund amount appears only in the ticket's own Expected Results table, with no linked upstream source.
- QA result: both slices are `Confirmed`, but tag Ticket A `source-backed` and Ticket B `as-authored`. The `as-authored` tag warns downstream that the value is safe to assert as written yet cannot be checked against an upstream requirement, so a wrong ticket value would still pass.

Ambiguous:
- Requirement says a change applies at the next billing cycle but does not state whether the current record receives an end timestamp.
- QA result: `Ambiguous`; request clarification before asserting current-record end behavior.

Unproven:
- Rationale says this removal probably behaves like a similar feature's removal.
- QA result: `Unproven`; do not place the inferred lifecycle behavior into execution test cases.

Partial confirmation:
- Requirement says migration generates one output record per eligible item but does not define every field value.
- QA result: row count is `Confirmed`; field values are `Ambiguous` or `Unproven` until sourced.

Absence / negative assertion:
- Requirement states that cancelling a draft order must not generate any invoice record.
- QA result: the absence of an invoice is `Confirmed` only because the requirement states it explicitly; without that statement, asserting "no invoice" would be `Unproven` since absence needs the same source authority as a positive claim.

Same-entity update vs absence of new entities:
- Requirement says a retry updates the same error record (same identifier, unchanged) and does not state that no other record is created.
- QA result: "the existing record is updated" is `Confirmed` because it is positively sourced; but "no additional record was created" is a separate absence slice and stays `Unproven` until a source states it. An unchanged identifier confirms the update, not the absence of other records.

Source conflict:
- The Jira story says status becomes `Closed`; the linked Confluence spec says status becomes `Archived`.
- QA result: `Ambiguous`; do not assert either status, raise for upstream clarification.

Intra-source contradiction:
- A single ticket states a field equals the full order total and also that partial cases "follow the same flow" — the two cannot both hold for the same slice.
- QA result: `Ambiguous`; flag that the one source contradicts itself and raise for upstream clarification. Do not resolve it by scoping to only the full-amount case, which silently drops the conflicting statement.

Dev input:
- A developer explains that the code sets the flag to true on save.
- QA result: not a source for expected behavior; mark the expected flag value `Ambiguous` and clarify against the requirement before asserting.

Suspected bug:
- Observed behavior shows two records created, while the same-scope requirement says one record per item.
- QA result: raise as a Suspected Bug / Debate Point, citing the requirement; the expected "one record" is `Confirmed`, the defect itself stays open for Dev/BA confirmation.

Verdict block:
- A test ticket lists expected values, but no upstream story, spec, or business rule is loaded, so nothing in the ticket can be traced to a requirement source.
- QA result:
  - Readiness: `NOT READY`
  - Top blocker: every `Confirmed` item is confirmed only as-authored in the ticket, not traceable to an upstream requirement; if a ticket value is wrong, the test cannot catch it.
  - Counts: 4 confirmed · 3 ambiguous · 2 unproven · 1 open bug
  - Next action: clarify the unresolved `[BLOCKS TEST]` points with Dev or BA before writing tests.

## Anti-Patterns

- Treating a similar feature as source authority without explicit linkage.
- Treating a developer explanation or observed code behavior as source authority for expected behavior.
- Promoting a Jira comment to `Confirmed` when it is casual discussion, contradicted, or not cited.
- Confirming a whole scenario because one assertion slice is confirmed.
- Picking a "winner" when two accepted sources conflict instead of marking it ambiguous.
- Resolving a single source's self-contradiction by scoping to the testable statement instead of flagging that the source contradicts itself.
- Asserting a confirmed defect without source authority for the expected behavior.
- Inferring an answer to an ambiguous slice instead of asking the user when it blocks a test.
- Moving expected values, generated outputs, or verification strategy into Preconditions.
- Turning QA analysis into solution design or implementation advice.

## Self-Audit

- Every `Confirmed` behavior cites accepted same-scope source authority.
- Every `Confirmed` behavior is tagged `source-backed` or `as-authored`, and any `as-authored` confirmation is flagged as not traceable to an upstream requirement.
- Jira comments meet conditional-source rules before being used.
- No conclusion relies on similarity, pattern transfer, habit, analogy, or implementation detail.
- Conflicting sources — or a single source that contradicts itself — were marked `Ambiguous`, not resolved by preference or by silently keeping the testable statement.
- Runtime-derived values, placeholder values, counts, statuses, and row absence checks are deterministic from accepted source.
- Each confirmed item is labelled as assertion-safe, context-only, or setup-only.
- No analysis-only explanation became an execution assertion.
- Suspected bugs are framed as questions or risks, not confirmed defects.
- Ambiguous slices that block a test were raised to the user, not inferred.
- Preconditions contain required system state only, not expected outputs or tester convenience knowledge.
- Any slice that did not pass decisively was downgraded (fail-closed).
- The response stays in QA validation scope and does not drift into solutioning.

## Related References

- [qa-analysis-flow.md](qa-analysis-flow.md)
