# Domain Context Writing Guide

> **⚠️ This guide does not define structure.**
> Structure is enforced by the mandatory template:
> **`references/templates/domain-context-template.md`**
>
> This guide explains **why the rules exist** — the template enforces them.
> Read the template first. Read this guide to understand the reasoning.

---

## Authority & Scope

This document defines the principles, boundaries, and anti-patterns for Domain Context content.

Classification authority sits with `references/artefact-taxonomy.md` (Rules T-04, T-09, T-10).  
When this guide and the taxonomy conflict, the taxonomy wins.

---

## Canonical Definition

Domain Context is a **standalone, test-agnostic description** of a domain's concepts, invariants, state transitions, and decision rules.

A Domain Context must remain valid and complete even if:
- no Jira story exists
- no QA process exists
- no test cases are ever written
- no delivery milestone exists

> **Litmus test:** If removing all references to testing makes the document meaningless, it is not Domain Context.

---

## Mandatory Template Usage

All Domain Context documents MUST be generated from:

```
references/templates/domain-context-template.md
```

Free-form Domain Context documents are **not allowed**.

The template is a mechanical guardrail — it makes "does this belong in Domain Context?" a structural question, not a judgment call. If content does not fit a template section, it does not belong in Domain Context.

---

## What Domain Context IS

Domain Context describes **domain truth** — not delivery logic, not verification logic.

### It SHOULD contain
- Core domain concepts and terminology
- Domain invariants (rules that are always true, regardless of scenario or timing)
- Conceptual state machines and state transitions
- Business decision rules (IF/WHEN/THEN language)
- Domain-level error outcomes (what the system does — not how errors are detected)

### It SHOULD be readable by
- Business analysts
- System designers
- Backend engineers
- QA engineers with no testing context

---

## What Domain Context is NOT

Domain Context must be **completely unaware** of testing and execution.

### It MUST NOT contain

| Category | Examples |
|----------|---------|
| References to QA artefacts | Test Cases, Scenario Matrix, Test Step Library, Test Skeleton |
| Acceptance Criteria identifiers | `AC_07`, `AC_08` |
| Story/project/milestone identifiers | Jira IDs, WS numbers, sprint names |
| Regression or defect history | Bug IDs, fix notes |
| Execution verbs directed at a person | verify, assert, check, monitor, submit, run |
| Tool or environment references | Dynatrace, CARE navigation, SQL, API paths |
| Payload or field-level mechanics | field names, request body structure |
| Cross-references to test artefacts | "See Test Step Library — CB-STEP-08" |

> ❗ If a sentence tells someone **how to verify** something, it is not Domain Context.

---

## Language & Perspective

Write from the **system's point of view**, not the tester's.

✅ Preferred (system behavior):
- creates, updates, validates, generates, processes, applies, triggers
- rejects, marks, schedules, assigns, resolves, transitions

❌ Avoid (tester or execution actions):
- verify, check, monitor, execute, run, submit, call

❌ Avoid technical jargon — use business alternatives:

| Avoid | Use Instead |
|-------|-------------|
| atomic | processed as a single unit |
| rollback transaction | rollback / reversed |
| job status = 'W' | has not yet started |
| proceedToNextStep() | is scheduled / proceeds |

---

## Abstraction Level

✅ Allowed:
- Domain artifact names and identifiers (IP_01, PL_01, MG_01)
- Business-visible properties and flags (MGStage, CCSPreload)
- Business decision rules and conditions

❌ Avoid:
- Tool names (SOAP UI, ReadyAPI, Postman)
- Method or function names (proceedToNextStep, pkg_\*)
- Internal status codes (W, Z, R, C, F) without domain-language translation

> **Rule of thumb:** If changing the implementation or tooling would require rewriting this file, the abstraction level is too low.

Do not over-abstract either. Keep domain identifiers that domain users recognise. Vague abstractions lose meaning.

| Too Technical | Over-Abstracted | Correct |
|--------------|----------------|---------|
| `PL_01 status = 'W'` | preload has not begun | PL_01 has not yet started |
| `CCSMGIP01LoadAccounts.sh` | the loading script runs | Runs daily |

---

## Domain Invariants — Correct Usage

Domain Invariants are rules that are **always true within the domain**, regardless of scenario or timing.

✅ Valid invariants (domain truth):
- "A Monetary Family Perk does not exist as a CCS-tracked resource."
- "A pending domain state must be resolved before a new state transition is applied."

❌ Invalid invariants (delivery or test decisions):
- "WS_10 does not handle Safety Buffer." — WS_10 is a project concept, not a domain concept
- "Test cases use Permitted Bundle as the canonical variant." — test design decision

---

## §5 — Domain Interaction Flow

§5 describes **what must be true** for each state to be reached — not how the system achieves it.

The canonical form is a conditions table: one row per order/interaction type, one column per condition class (e.g., distributor condition, MPN condition, provisioning condition). Each cell states whether the condition is applicable and what must hold — never a sequence or a numbered step.

A single generic pattern diagram is permitted to show the abstract state progression. It must use conditional brackets (`[condition — if applicable]`), not named system calls.

**The boundary:**

| Belongs in §5 | Belongs in Test Step Library |
|---|---|
| "SIM resource must become available via Oakwood" | "Submit createOrder SOAP request to OWS" |
| "MPN must be present or assigned" | "Wait for Oakwood callback; extract MPN from response" |
| "Provisioning conditions satisfied" | "Verify SO transitions to Completed in CARE" |

If §5 in a draft contains numbered steps, named API calls, or tool references, move that content to the Test Step Library and replace with the condition it represents.

---

## Decision Rules vs Execution Rules

Domain Context may include **decision rules** (what the system decides), but not **execution rules** (how a payload is constructed).

✅ **Domain Decision Rule** (allowed):
> When a change is requested while a prior change is pending, the pending change must be resolved before the new change is applied.

❌ **Execution Rule** (not allowed):
> The cancellation entry must appear before the addition entry in the POST Offer payload.

Execution rules belong in: Test Step Library / Technical Artifacts.

---

## Cross-Document Isolation

A Domain Context MUST NOT reference other QA artefacts.

Disallowed:
- "See Test Step Library…"
- "Covered in AC…"
- "Regression from bug…"
- "Used by test case TC-WS10-001"

If traceability is required, record it in Requirement Analysis or mapping documents — never inside Domain Context.

---

## Anti-Patterns (Hard Failures)

The following patterns automatically disqualify a document as Domain Context:

- Mentions how testers interact with the system
- Contains links to test artefacts
- Discusses test data, test variants, or "canonical test cases"
- Explains how domain rules are verified
- Contains bug history, defect IDs, or regression notes
- Contains work stream or AC identifiers

If any of these appear, move the content to the correct artefact.

---

## Self-Check

Before finalising a Domain Context, confirm:

1. Answers **"What does the system do and when?"** — not "How does the tester validate it?"
2. No tool, method, script, or scheduler implementation referenced
3. All terms are business-visible or system-visible, not code-visible or test-visible
4. A backend engineer who has never seen a Jira story can read this without asking for clarification
5. Changing tools or frameworks would **not** require rewriting this file

> If unsure, imagine the system is re-implemented tomorrow with no tests. If the document still holds, the abstraction is correct.

---

## References

| Resource | Role |
|----------|------|
| `references/templates/domain-context-template.md` | Mandatory structure — use this to create all Domain Context files |
| `references/artefact-taxonomy.md` | Classification authority — Rules T-04, T-09, T-10 |
