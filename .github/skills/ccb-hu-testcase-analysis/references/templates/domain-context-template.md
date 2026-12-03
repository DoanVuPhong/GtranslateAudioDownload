# Domain Context — {{DOMAIN_NAME}}

> **Intent:**
> This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> The content in this document MUST remain valid even if:
> - no test cases exist
> - no QA team exists
> - no specific delivery milestone exists

---

## 1. Domain Overview

*Describe the domain in business/system terms.*

*Answer:*
- *What domain capability exists?*
- *What problem space does it serve?*
- *What system behavior is being modelled?*

**DO:**
- Use domain language and system concepts
- Be readable by a BA or backend engineer unfamiliar with this test suite

**DO NOT:**
- Mention tests, scenarios, or verification
- Mention work stream numbers, Acceptance Criteria, or Jira IDs

---

## 2. Core Domain Concepts

*Define the key concepts used throughout this domain.*

| Concept | Description |
|---------|-------------|
| {{Concept 1}} | {{Meaning in the domain}} |
| {{Concept 2}} | {{Meaning in the domain}} |

**Rules:**
- Concepts must be meaningful to the system, not to testing
- Avoid tool names, environment names, or monitoring references

---

## 3. Domain Invariants

*List **inviolable rules** of the domain — rules that are always true regardless of scenario, timing, or delivery phase.*

| Invariant | Explanation |
|-----------|-------------|
| {{Invariant 1}} | {{Why this must always be true}} |
| {{Invariant 2}} | {{Why this must always be true}} |

**Rules:**
- Invariants must not reference tests, work streams, or QA decisions
- Invariants must never be repeated in flow diagrams or scenario descriptions
- Out-of-scope concepts belong here only if they are permanent domain boundaries (not project decisions)

---

## 4. Domain State Model

*Describe the valid states and how the domain transitions between them.*

*Use state-based descriptions, not execution steps.*

Structure:
- Initial state
- Intermediate state(s)
- Terminal state(s)
- Transition conditions

**Avoid:**
- Step numbers
- Caller instructions
- Tool interactions

---

## 5. Domain Interaction Flow (Conceptual)

> This section describes state transitions and conditions only.
> Execution sequencing, choreography, and operational steps are explicitly out of scope.

*Describe how domain components interact at a conceptual level.*

**Allowed:**
- High-level flow description (text or diagram)
- Business decision points
- Logical ordering of system actions

**Not allowed:**
- API paths or payload field names
- References to testing or monitoring tools
- Step numbers or numbered instructions

*Example structure:*
```
Domain Event →
System evaluates current state →
Business rule applied →
Domain state updated
```

---

## 6. Domain Decision Rules

*Describe conditional business logic that influences behavior.*

Use business language — IF / WHEN / THEN. Avoid technical field names.

*Example:*
- WHEN a change is requested while a prior change is pending, the pending change must be resolved before the new change is applied.

---

## 7. Error Conditions (Domain-Level)

*Describe business error outcomes — not how errors are detected or logged.*

| Condition | Business Outcome |
|-----------|-----------------|
| {{Invalid domain state}} | {{What the system does}} |
| {{Rejected business operation}} | {{What the system does}} |

**Allowed:**
- Invalid domain state
- Rejected business operation
- Terminal failure conditions

**Not allowed:**
- Error codes or HTTP status codes
- Logging locations
- Verification statements

---

## 8. Domain Glossary

*Define all domain terms used in this document.*

| Term | Meaning |
|------|---------|
| {{Term 1}} | {{Definition — domain-level, not test-level}} |
| {{Term 2}} | {{Definition — domain-level, not test-level}} |

**Rules:**
- Must be test-agnostic
- Must not mention tools, execution behavior, or verification

---

## Explicitly Out of Scope for This Document

This document MUST NOT contain:

| Prohibited Content | Belongs In |
|--------------------|------------|
| Test steps or test actions | Test Case / Test Step Library |
| Acceptance Criteria references (`AC_xx`) | Requirement Analysis |
| Jira IDs, story identifiers, work stream numbers | Not in references folder |
| Regression history or bug IDs | Test Step Library (Bug Regression section) |
| Execution guidance or verification instructions | Test Case / Test Step Library |
| Payload schemas or field-level rules | Technical Artifacts |
| References to how testers verify behavior | Test Case / Test Step Library |
| Cross-references to other QA artefacts | Not allowed in Domain Context |
