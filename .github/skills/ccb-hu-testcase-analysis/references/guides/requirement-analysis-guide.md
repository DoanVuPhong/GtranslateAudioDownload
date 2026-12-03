# Requirement Analysis Planning Guide

> This guide defines the structure and authoring rules for `{Jira-ID}-requirement-analysis.md`.
> The Requirement Analysis is the **single source of truth for test intent and execution-path design**.
> It may mirror coverage mapping for readability after the Skeleton is created; the Test Case Skeleton remains the canonical coverage sign-off artefact.
> It replaces the need for any separate planning summary file.

---

## Output File

**Path:** `ccb-hu-tm-automation-robotfw/test-specs/{Jira-ID}/{Jira-ID}-requirement-analysis.md`

---

## Artefact Role

| Artefact | Role |
|----------|------|
| **Requirement Analysis** (this file) | Defines WHAT must be tested and WHICH execution paths must be covered |
| **Test Case Skeleton** | Canonical coverage contract — each TC row maps to a path |
| **Scenario Matrix** | Defines scenarios (WHAT + HOW-lite); source for Excel export |
| **Test Cases** | Step-level verification detail |

> There is no separate planning summary file. Execution path logic lives here.
> If an artefact does not answer a new question, it should not exist.

---

## Test Case Skeleton — Writing Rules (BA/PM-Readable)

**Note:** The Test Case Skeleton is authored after the Requirement Analysis, but its writing rules are documented here to keep the test-design backbone (WHAT + Paths + Coverage) in one place.

The Skeleton is a **coverage contract**. It should be readable by BA/PM and remain stable even if implementation details change.

### Write (Do)
- Focus on **observable system behavior** (trigger → outcome), not implementation detail.
- Keep Expected Outcome **intent-level** (e.g., “HTTP 200 returned”, “Application ID extracted and stored”, “Order Status History event recorded”).
- If mapping validation is required, include a single line like: “Request/response conforms to the mapping specification”, and put field-level checks in detailed test cases.

### Avoid
- Transport/protocol/config checks in Expected Outcome (TLS version, exact headers, query params).
- Internal module/story references (e.g., “passed to OR_02”) unless BA/PM explicitly uses those terms.
- Log-detail checklists in Skeleton (HTTP body/request dump requirements belong in detailed tests).
- Redundant bullets (e.g., “request sent” + “HTTP 200 received” — prefer the outcome that matters).

### Error-case Skeleton Pattern
- HTTP 4xx/5xx received
- Error detected/recorded
- System remains stable (no crash / no unhandled exception)
- For post-terminal hooks (e.g., Reprocess): Terminal order state remains unchanged

---

## Pre-Analysis Checklist

Before creating the requirement analysis document, verify these elements:

### 1. Understand the Problem & Solution

| Element | Questions to Ask |
|---------|------------------|
| Current Problem | What is the system doing today? What's broken or missing? |
| Issue Impact | Who is affected? What's the business/user impact? |
| Proposed Solution | What changes are we making? How does it solve the problem? |
| Dependencies | What other stories must be deployed first? |

### 2. Identify Test Prerequisites

| Element | Questions to Ask |
|---------|------------------|
| Story Dependencies | Which stories must be deployed before testing? |
| Test Data | What specific data setups are needed for each scenario? |
| Test Environment | What environment configurations are required? |
| External Systems | Do we need mocks/stubs for external APIs? |

> **Scope:** Capture only factors that directly affect testability. Detailed environment setup and tooling belong in Test Planning, not in Requirement Analysis.

### 3. Analyze Acceptance Criteria

| Element | Check |
|---------|-------|
| Clear Conditions | Each AC has specific WHEN conditions |
| Measurable Outcomes | Each AC has verifiable THEN outcomes |
| Testability | Can we write concrete test cases for each AC? |
| Coverage | Do ACs cover positive, negative, and edge cases? |
| Priority | Which ACs are critical vs nice-to-have? |

### 4. Identify Ambiguous Requirements

| Ambiguous Language | Better Alternative |
|-------------------|-------------------|
| "should", "may" | "must", "will" |
| "appropriate", "reasonable" | Specify exact criteria |
| "fast", "quick", "slow" | Specify timing (e.g., "< 3 seconds") |
| "handle gracefully" | Define exact error response/behavior |
| "user-friendly" | Define specific UX requirements |

### 5. Extract Test Focus Areas

| Element | Questions to Ask |
|---------|------------------|
| Critical Paths | What are the main user flows to test? |
| Risk Areas | What could break? What's the blast radius? |
| Integration Points | What external systems/APIs are involved? |
| Data Validation | What database/state changes need verification? |
| Out of Scope | What should testers NOT test in this story? |

### 6. Identify Execution Paths

Execution paths are **distinct logic responsibilities** that the system follows.
Each path must be independently testable — removing it would leave a code branch untested.

| Question | How to identify |
|----------|----------------|
| Does the system take a different code route? | Yes → separate execution path |
| Is it only a data variation of an existing path? | Yes → VARIATION (not a new path) |
| Does cancellation / error handling have its own logic? | Yes → separate execution path |

**Format:** Table with Path ID (P1, P2…), Trigger/Condition, High-Level Behavior.

---

## Document Structure

The Requirement Analysis document must contain these sections in order:

| Section | Purpose | Required |
|---------|---------|----------|
| **Metadata** | Jira ID, Title, Epic, Account, Fix Version, Tester | Always |
| **Story Overview** | Current Problem → The Solution (with decision flow if complex) | Always |
| **System Logic Overview** | Decision rules, state transitions, API behavior by scenario | When non-trivial |
| **Key Test Focus** | 3–5 bullet points: what QA must verify | Always |
| **Test Scope** | In Scope / Out of Scope boundaries | Always |
| **Execution Paths** | Table: Path ID \| Trigger/Condition \| High-Level Behavior | Always |
| **Acceptance Criteria** | 7-column table (AC \| Description \| Test Condition \| Expected Outcome \| AC Type \| Priority) | Always |
| **Coverage Contract** | Table mapping each Execution Path → TC IDs (filled after skeleton is done) | Always |
| **Assumptions & Constraints** | Test data, deployment dependencies, environment | When applicable |

---

### Execution Paths — Authoring Rules

- Each path gets a short ID: `P1`, `P2`, `P3`…
- Write from the **system's perspective** (what the system does), not the tester's perspective
- CORE ACs map 1-to-1 with execution paths — if they don't match, revise one or the other
- VARIATION ACs are NOT separate execution paths — they are data rows within an existing path

**Template:**
```markdown
## Execution Paths

| Path ID | Trigger / Condition | High-Level Behavior |
|---------|--------------------|-----------------------|
| P1 | {condition} | {what the system does} |
| P2 | {condition} | {what the system does} |
```

---

### Coverage Contract — Authoring Rules

- This table mirrors the confirmed Skeleton for traceability inside the RA; the Skeleton remains the canonical coverage sign-off artefact
- Leave TC IDs blank when first writing the RA — fill after skeleton is created
- One path must be covered by at least one TC
- A TC can cover multiple paths only if they share the same setup and trigger

**Template:**
```markdown
## Coverage Contract

| Execution Path | Covered By |
|---------------|------------|
| P1 | TC_XX–TC_XX |
| P2 | TC_XX |
```

---

## Placeholder & Confirmation Rules

Requirement Analysis documents must not contain unresolved placeholders in finalized output.

---

### Agent Infers Directly (no confirmation needed)

| Field | Source |
|-------|--------|
| Jira ID, Epic, Account | Taken verbatim from Jira |
| Fix Version | Taken from Jira `fixVersions` — notify user, do not ask |
| AC text | Copied verbatim from Jira, not paraphrased |
| Sprint | Informational only, not included in RA output |
| Tester name | Default to `Tester to be assigned` — ask only if explicitly required |

---

### Requirement Analysis Confirmation (Single Alignment Block)

Before generating the final document, send **one alignment block** in the format below. Default is **accept** — user only responds when something is wrong.

The Requirement Analysis file must not be treated as finalized before this confirmation step completes.

**CRITICAL FORMAT RULE:** Always use EXACTLY the template below — including section order, "How to reply" block, Sources reviewed structure with Known limitations, numbered Key Test Focus, bullet-point Test Scope, and bullet-point Test Assumptions with italic closing sentence. Do NOT deviate.

```
### ⏸️ Requirement Check – Quick Confirmation
{Jira-ID}

I've analyzed the story and drafted the Requirement Analysis. Before I finalize, I need you to confirm the test intent and scope.

#### 👉 How to reply (super quick):
- `OK` → all good
- Or just write what to change (e.g. “remove #5”, “add case X”)

---

#### ⚠️ Sources reviewed
> *What I looked at:*
> - Jira story description ({Jira-ID})
> - Domain context: {domain-context-filename}.md (loaded)
> - {Any Jira comments referencing mocks, URLs, scope notes — one line each}
> - {Related stories read — one line each}

> *Gaps / unclear points:*
> - {Any linked document not accessible — one line per item}
> - {Any behavior not fully defined in available materials}
> - Any external schema/spec not read in detail}

👉 Anything not listed above = currently treated as out of scope

---

#### 1️⃣ Key Test Focus
> 1. {Focus 1: short label}: {what we're verifying — one sentence}
> 2. {Focus 2: short label}: {what we're verifying — one sentence}
> 3. {Focus 3: short label}: {what we're verifying — one sentence}
> 4. {Focus 4: short label}: {what we're verifying — one sentence}
> 5. {Focus 5: short label}: {what we're verifying — one sentence}

👉 Reply: `OK` / or tweak (e.g. “merge #2 & #3”, “add validation X”)

---

#### 2️⃣Execution Paths
>- P1: {condition} → {what system does} → {observable outcome}
>- P2: {condition} → {what system does} → {observable outcome}
>- P3: {condition} → {what system does} → {observable outcome}
>- P4: {condition} → {what system does} → {observable outcome}

👉 Reply: `OK` / or tweak (e.g. “missing error case”, “P3 not needed”)

---

#### 3️⃣ Scope
> *In Scope:*
>- {Item 1}
>- {Item 2}

>*Out of Scope:*
>- {Item X} — covered in {story/reason}
>- {Item Y} — covered in {story/reason}

👉 Reply: `OK` / or: "Move X to In Scope"

---

#### 4️⃣ Assumptions
>- {Assumption 1}
>- {Assumption 2}

👉 These are based on current info — will adjust if you confirm otherwise

---

Optional: Tester name: ___________
```

---

### Agent Rules (internal — not shown to user)

**MUST ASK** — cannot be inferred, directly affects test intent:

| Category | Field |
|----------|-------|
| Test Intent | Key Test Focus |
| Test Scope | In Scope / Out of Scope |
| Coverage Strategy | CORE vs VARIATION classification |
| Execution Assumptions | API mocked vs real, deployment readiness |

**SUGGEST ONLY** — propose and allow user to override, do not block on confirmation:

| Field | Correct behavior |
|-------|------------------|
| Fix Version | Take from Jira `fixVersions` — show value, say "tell me if incorrect" |
| Priority | Propose based on analysis, allow adjustment |
| Diagram inclusion | Include only when flow is complex — no need to ask |

**NEVER ASK** — auto-extracted or deferred:

| Field | Reason |
|-------|--------|
| Jira ID, Epic, Account | Auto from Jira |
| Sprint | Informational only, not in RA output |
| Tester name | Optional — default to `Tester to be assigned`, ask only if explicitly needed |

**Rules:**
- Use technical placeholders (`{{FIELD_NAME}}`) in templates, not visual warnings (`TBD`, red text)
- If information is genuinely unavailable, write an explicit statement (e.g., `Tester to be assigned by QA Lead`) — never leave a placeholder in the final file
- Present the **Requirement Analysis Confirmation** above as the single confirmation round — one round only
- **Requirement Analysis is authored and owned by QA. There is only ONE confirmation block. PM/BA do not change the structure — only confirm or adjust content.**
- **If all questions are answered with "ok", proceed immediately to final document generation** — do not ask follow-up questions
- Do not ask metadata questions before test intent is confirmed
- An agent should not feel like an auditor — it should feel like a senior QA asking for alignment
- **If a question does not change test intent or scope, do not ask it.**
- **If confirmation is received, do not revisit or reopen Requirement Analysis.**

---

## Document Structure & Purpose

**Target Audience:** QA Testers  
**Purpose:** Lightweight document to understand: **Current behavior → New behavior → What to test**

**Key Principle:** Keep it simple - Focus on **Problem → Solution → Test Focus**

---

## Output Template

```markdown
# {Jira-ID} - Requirement Analysis

> **Document Purpose**: This document is designed for **TESTERS** to understand WHAT to test.

## Metadata

| Field | Value |
|-------|-------|
| Jira ID | [{Jira-ID}](https://hansentechnologies.atlassian.net/browse/{Jira-ID}) |
| Title | {Title} |
| Account | {Account Name} |
| Epic | {Epic Jira ID} - {Epic Title} |
| Fix Version | {Fix Version} |
| Tester | {{TESTER_NAME}} |

---

## Story Overview

### Current Problem

{Explain the current system behavior and what problem it causes}

**Business Context:**  
{Brief explanation of why this matters - 1-2 sentences}

**Problem & Impact:**
- ❌ {Current Issue 1}
- ❌ {Current Issue 2}
- ❌ {Impact on users/business}

**{System/Process} Diagram:** (if needed)

> **Rule:** Diagrams illustrate test-relevant state transitions or decision points only. Do not replicate full system processing flows — those belong in Domain Context.
```
{ASCII diagram showing test-relevant state transitions or decision points}
```

### The Solution

{Describe what this story introduces to fix the problem}

Example:
- ✅ New behavior 1
- ✅ New behavior 2
- ✅ How it solves the problem

**Test Flow:** (if complex - show high-level decision tree)
```
{ASCII diagram showing test flow or decision logic}
```

---

## Key Test Focus

{What testers should focus on - 3-5 main areas}

- ✅ **{Focus area 1}**: {Brief explanation}
- ✅ **{Focus area 2}**: {Brief explanation}
- ✅ **{Focus area 3}**: {Brief explanation}

**Rule:** Each Key Test Focus must map to at least one Scenario Matrix entry (with one or more variations as applicable). Use Key Test Focus as the primary grouping dimension when creating the Scenario Matrix.

---

## Test Scope

### In Scope

{What THIS story will test}

- ✅ {In scope item 1}
- ✅ {In scope item 2}
- ✅ {In scope item 3}

### Out of Scope

{What will NOT be tested in this story - delegated to other stories or future work}

- ❌ {Out of scope item 1} - {Reason: handled by HTM-XXXXX}
- ❌ {Out of scope item 2} - {Reason: existing functionality}
- ❌ {Out of scope item 3} - {Reason: future enhancement}

---

## Test Assumptions & Constraints

{Explicit assumptions confirmed during analysis, e.g. dependencies deployed, API availability, test data state}

- {Assumption 1}
- {Assumption 2}

---

## Acceptance Criteria (Test-Focused)

ACs are written for testability, not for direct one-to-one mapping to Scenario Matrix entries. Some ACs define core business logic, others describe variations of the same logic.

| AC | Description | Test Condition | Expected Outcome | AC Type | Priority |
|:--:|-------------|----------------|------------------|:-------:|:--------:|
| **AC_01** | **{AC Title}**<br><br>{Optional: Stage identifier or key info} | • {Condition 1}<br>• {Condition 2}<br>• {Condition 3 or negative condition} | • {Expected result 1}<br>• {Expected result 2}<br><br>**For multiple paths:**<br>**SUCCESS:** {Success path}<br><br>**FAILURE:** {Failure path} | **CORE** | **{PRIORITY}** |
| **AC_02** | **{AC Title}** | • {Conditions...} | • {Outcomes...} | **VARIATION** | **{PRIORITY}** |

**AC Type Values:**
- **CORE** — defines a distinct business rule (maps to its own Scenario Matrix entry)
- **VARIATION** — data/channel/config variation of an existing core rule (consolidate into the core Scenario Matrix entry)

**Priority Values** (test criticality, not Jira ticket priority):
- **HIGH** — must pass before sign-off
- **MEDIUM** — important but does not block
- **LOW** — nice-to-have / edge case

Avoid splitting a single business rule into multiple CORE ACs unless they lead to different system flows or outcomes.

A rule is DISTINCT if removing it would leave a business behavior untested, or it results in a different system flow or outcome.

**Rule:** Scenario Matrix entries must be derived from CORE ACs. VARIATION ACs must NOT create standalone Scenario Matrix entries.

> **Reviewer tip:** Focus first on **AC Type** (CORE vs VARIATION). Review Conditions and Expected Outcomes in detail only for CORE ACs. VARIATION ACs are reviewed for completeness, not for scenario derivation.

> **Note:** Detailed step-level verification belongs in the Scenario Matrix and Test Cases, not in this table.

**Table Guidelines:**
- Use `<br>` for line breaks within cells
- Bold AC numbers and titles for emphasis
- Include stage identifiers for complex scenarios (e.g., migration stages, order types)
- For multiple outcome paths (success/failure), use bold headers: **SUCCESS:**, **FAILURE:**
- **Bullet rule for table cells (prevents noisy formatting):**
	- If a cell has **1 item only** (e.g., one Test Condition or one Expected Outcome), **do not** prefix it with `•`.
	- If a cell has **2+ items**, format as bullets and ensure **every line** starts with `•` and lines are separated with `<br>`.
- Keep conditions and outcomes concise and readable (WHAT + testable condition/outcome only)
