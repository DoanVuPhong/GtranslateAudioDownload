# Artefact Taxonomy — v1.0

> **Status: FROZEN — Reference Standard**
> Last frozen: 2026-04-11
> This file is the constitutional authority for all QA artefact classification.
> Changes require explicit justification and version bump.

> **Authority level: Constitutional.**
> This document sits above all guides. When a guide and this taxonomy conflict, this taxonomy wins.
> Classification is based on **content behavior**, not file name or author intent.

---

## Purpose

Defines identity, boundaries, and classification for every QA artefact type. The agent uses this to classify files, decide content placement, reject misplaced content, and resolve ambiguity without asking the user.

---

## Documentation Hierarchy

To avoid role confusion and documentation drift, this repository follows a strict hierarchy:

1. **Authority documents (canonical)** define truth and ownership boundaries.
2. **Guides (instructional)** explain how to apply those rules.
3. **References / entry points (navigation)** summarize and point readers to the authority.

**Authority documents in this skill:**
- `artefact-taxonomy.md` — artefact identity, boundaries, and ownership
- `../SKILL.md` — workflow control, checkpoint behavior, and execution order

**Rule:** If a guide or reference conflicts with an authority document, the authority document wins.

---

## Artefact Types at a Glance

| Artefact | Answers | Layer |
|---|---|---|
| Domain Context | Why does the system behave this way? | Business |
| Requirement Analysis | What needs to be tested? | Planning |
| Scenario Matrix | Which scenarios will QA execute (WHAT + HOW-lite)? | Planning |
| Test Case Skeleton | Do we have test coverage for this? | Planning |
| Test Case | How exactly is this test executed? | Execution |
| Test Step Library | How do multiple TCs perform similar actions? | Execution (reusable) |
| Technical Artifact | What does the payload/schema look like? | Technical |

---

## Agent Decision Tree

```
Does the file explain WHY the system behaves this way?
  → yes → Domain Context

Does the file define WHAT needs to be tested, with AC and scope?
  → yes → Requirement Analysis

Does the file list scenarios with conditions/variations (HOW-lite), trigger, and expected outcome (no steps)?
  → yes → Scenario Matrix

Does the file list test cases as a coverage contract (one row per TC)?
  → yes → Test Case Skeleton

Does the file contain step-by-step execution with tool names and verify steps?
  → yes, and steps are story-bound → Test Case
  → yes, and steps are reusable with IDs → Test Step Library

Does the file contain raw payload, XML, JSON, or schema with no test logic?
  → yes → Technical Artifact
```

---

## 1. Domain Context

**Identity:**  Business behavior and system rules for a domain area.

### Must Contain
- Business flows and state transitions
- Business terminology and definitions
- Rules governing valid/invalid states

### Must NOT Contain
- API endpoints or payloads
- Step-by-step test instructions
- Verification logic ("verify in CARE", "check in Dynatrace")
- Bug IDs or regression references
- Tool or environment names

### Classification Signals
- Language is business-oriented, not execution-oriented
- No numbered steps
- Describes system behavior, not QA behavior
- Could be read by a BA without confusion

### Canonical One-Liner
> Domain Context explains **WHY** — it does not tell anyone what to do.

---

## 2. Requirement Analysis (RA)

**Identity:**  Bridge between a Jira story and test intent. Defines scope and risk.

**Coverage ownership note:** RA may reference or mirror coverage for readability, but it does **not** own or finalize the coverage contract.

### Must Contain
- Current Problem and Solution
- Key Test Focus
- In Scope / Out of Scope
- Acceptance Criteria (CORE / VARIATION)

### Must NOT Contain
- Test steps
- API payload details
- Tool-specific instructions
- Step-level verification
- Execution decisions

### Classification Signals
- AC table present
- Talks about test intent, not test execution
- No numbered steps
- No tool names

### Canonical One-Liner
> RA defines **WHAT** needs to be tested and why it matters.

---

## 3. Scenario Matrix

**Identity:**  Scenario-level execution intent and variations (WHAT + HOW-lite). Bridge between Requirement Analysis and runnable test cases.

### Must Contain
- Scenario list
- Conditions / variations (HOW-lite)
- Trigger (one line per scenario)
- Expected outcome at business/system level

### Must NOT Contain
- Step-by-step instructions
- API payload or field-level verification
- Tool mechanics (Dynatrace log paths, CARE navigation)
- Reusable step references

### Classification Signals
- Scenario-based structure
- One trigger → one outcome
- No step numbering
- Short — one or two lines per scenario

### Canonical One-Liner
> Scenario Matrix declares **what will be executed** and **under what conditions** — not step-by-step how.

---

## 4. Test Case Skeleton

**Identity:**  Coverage contract for BA/PM review. Proves completeness of test scope.

### Must Contain
- TC ID
- Scenario name
- Preconditions (business state only — see Preconditions rule below)
- Trigger (one line)
- Expected Outcome (business-observable)

### Must NOT Contain
- Step-level execution
- API fields or payloads
- Tool verification detail
- Environment setup instructions

### Classification Signals
- Table format, one row per test case
- Designed for fast BA/PM readability
- No depth — breadth only

### Canonical One-Liner
> Test Case Skeleton answers **DO WE COVER THIS?** — not how we test it.

---

## 5. Test Case

**Identity:**  Complete instruction set for test execution. The tester follows this verbatim.

### Must Contain
- Preconditions (business/data state only)
- Test data tables (TD-xx format)
- Step-by-step actions with inline parameter tables
- Verification steps with named tools and expected field values

### Must NOT Contain
- Business reasoning (already in RA)
- Coverage explanations (already in Skeleton)
- Inline payloads (must reference Technical Artifacts)
- Reusable step definitions (must reference Test Step Library)
- Environment prerequisites (these are execution prerequisites, not preconditions)

### Classification Signals
- Step numbering
- "Submit / Verify / Observe" language
- Tool names: CARE, Dynatrace, SIT, UAT
- Test data tables with TD-xx IDs

### Canonical One-Liner
> Test Case tells QA **EXACTLY WHAT TO DO** and **HOW TO VERIFY**.

---

## 6. Test Step Library

**Identity:**  Pool of reusable execution steps shared across test cases. Steps exist independent of any story.

### Must Contain
- Named reusable steps with IDs (e.g. `CB-STEP-01`)
- Precondition identifiers (e.g. `CB-PRE-01`)
- Verification patterns (which field, which tool, which value format)
- Regression hooks when applicable

### Must NOT Contain
- Inline payloads (must reference Technical Artifacts)
- Business reasoning
- Story-specific logic
- Steps that exist for only one test case

### Classification Signals
- Step IDs present
- Reuse-oriented language ("Used by TC-WS10-001, TC-WS10-005")
- Multiple test cases share the same step
- Steps are execution-complete but data-agnostic

### Canonical One-Liner
> Test Step Library contains **REUSABLE HOW-TO steps** — not bound to any single story.

---

## 7. Technical Artifact

**Identity:**  Stores the exact technical structure of a request, response, or file format.

### Must Contain
- Raw XML / JSON payloads
- Schemas (XSD / JSON schema)
- Placeholders in `{curly}` format
- Variant table linking payload files to scenario types

### Must NOT Contain
- Test steps or verification logic
- Business language or reasoning
- Execution semantics ("when to use this")

### Classification Signals
- Primary content is raw structured data (XML, JSON, XSD)
- No prose explanation beyond field-level annotation
- No test logic
- Named by API operation, not by story (e.g. `scws-maintainbundle-request-skeleton-add-nbd.xml`)

### Canonical One-Liner
> Technical Artifact defines **WHAT TO SEND** — the exact payload shape.

---

## Hard Rules (Non-Negotiable)

These rules are locked. No guide may override them.

### Rule T-01: No Inline Payloads in Test Docs
Payloads must live in `technical-artifacts/`. Test cases and step libraries may only reference them.

> **Rationale:** Payloads change independently of test logic. Embedding them creates dual-maintenance debt and makes diffs unreadable.

### Rule T-02: Preconditions = Business/Data State Only
Preconditions describe the **starting state of the data**, not the environment.

Environment-level prerequisites (system deployed, API accessible) are **Execution Prerequisites**, not Preconditions. Do not record them in test artefacts.

> **Rationale:** Preconditions that the tester cannot control are noise. They imply setup steps that belong in CI/CD, not in test design.

### Rule T-03: Metadata Hierarchy
- `Story:` and `Fix Version:` belong in the **file-level header only**
- TC-level metadata: `AC`, `Priority`, `Type`, `Labels` only
- Never repeat Story or Fix Version inside individual TC blocks

> **Rationale:** One source of truth. Repeated metadata diverges over time.

### Rule T-04: No Execution Semantics in Domain Context
If a file contains "verify in CARE", "submit to SIT", or any instruction directed at a tester — it is not Domain Context.

> **Rationale:** Domain Context must remain environment-agnostic and readable by BAs who do not run tests.

### Rule T-05: Coverage Sign-off Uses Skeleton
The Test Case Skeleton is the **single canonical owner** of the coverage contract.

Coverage contract means:
- which execution paths / logic branches are covered
- whether coverage is complete

BA/PM use the Test Case Skeleton as the coverage contract (coverage sign-off).

Role of other artefacts:
- Requirement Analysis may reference or mirror coverage for readability, but it does **not** own or finalize the coverage contract
- Scenario Matrix is a behavior review artefact and has **no** coverage ownership responsibility
- Scenario Matrix must **not** be used for coverage sign-off

**Conflict rule:** If coverage information differs across artefacts, the Test Case Skeleton wins.

### Rule T-06: Audit Uses Taxonomy First, Then the Writing Guide
Auditing an artefact is a two-step process — not one:

1. **Taxonomy** → Confirm the file is classified correctly (identity check)
2. **Writing guide for that artefact type** → Validate format, structure, and boundary violations (format check)

Taxonomy alone is insufficient for a complete audit. After confirming what a file is, the corresponding writing guide **must** be loaded and applied.

| Artefact Type | Writing Guide to Load |
|---|---|
| Domain Context | `guides/domain-context-writing.md` |
| Requirement Analysis | `guides/requirement-analysis-guide.md` |
| Scenario Matrix | `guides/scenario-matrix-format-writing.md` |
| Test Case | `guides/testcase-writing.md` |
| Test Step Library | `guides/test-step-library-writing.md` |
| Technical Artifact | `guides/technical-artifacts-writing.md` |
| Test Evidence | `guides/test-evidence-writing.md` |

> **Rationale:** Taxonomy identifies what a file should be. The writing guide defines what "correct" looks like for that type. Without the guide, an audit can only find classification errors — not format or boundary violations.

---

## Relationship Map

```
Jira Story
    │
    ▼
Requirement Analysis  ←─ uses ─── Domain Context
    │
    ▼
Test Case Skeleton  (coverage contract)
  │
  ▼
Scenario Matrix
    │
    ▼
Test Case  ←─── references ───  Test Step Library
    │                                    │
    └─────────── references ──── Technical Artifacts
```

---

## Naming Semantics: Skeleton vs Sample

These two terms appear in file names across the framework. They are **not interchangeable**.

| Term | Answers | Nature | Typical Users |
|---|---|---|---|
| **Skeleton** | What exists / what is the structure? | Contract, structural definition | BA, QA Lead, Agent |
| **Sample** | What do I send / run / parse? | Concrete executable instance | QA Engineer, Developer |

### When to Use Each

| Use Case | Skeleton | Sample |
|---|---|---|
| Test coverage contract | ✅ | ❌ |
| File format / column order | ✅ | ❌ |
| Field definitions / schema | ✅ | ❌ |
| XML / JSON payload | ❌ | ✅ |
| Batch file with real rows | ❌ | ✅ |
| Complex file format needing both structure definition AND runnable example | ✅ | ✅ |

### Rule T-07: Do Not Create Skeleton and Sample Symmetrically

Do **NOT** create both by default. Create each only when it answers a distinct question:

- Create a **Skeleton** only when structure or coverage must be defined as an independent contract.
- Create a **Sample** only when a concrete, executable instance is needed for test execution.
- Create **both** only when structure and execution example must be managed independently (e.g. complex batch file formats).

> **Rationale:** Symmetric creation causes drift — reviewers cannot determine which file is canonical, and agents cannot determine which to reference.

### Rule T-08: Domain Invariants Must Not Be Repeated

Global domain constraints (out-of-scope bundle types, cross-WS ownership, canonical test variants, fixed system boundaries) must be defined **once** in a dedicated `Domain Invariants` section of the relevant Domain Context file.

They **must not** be repeated in:
- flow diagrams or architecture diagrams
- routing rule tables
- scenario descriptions
- other artefact types (RA, Scenario Matrix, Test Cases)

Subsequent documents must **reference** the invariant, not restate it.

> **Rationale:** Repeated invariants create noise, drift, and false dependency on the authored document. If a constraint never changes per scenario, it does not belong inside a scenario.

### Rule T-09: Domain Context Must Not Know That QA Exists

A Domain Context must be **cognitively independent** of QA artefacts, test tooling, and verification workflows.

It MUST NOT:
- Reference test artefacts (Test Step Library, Scenario Matrix, Test Case, Test Skeleton)
- Reference Acceptance Criteria identifiers (`AC_xx`)
- Reference story or work stream identifiers (`HTM-xxxxx`, `WS_n`)
- Contain execution cross-references (`See Test Step Library`, `Execution detail`, `See CB-STEP-xx`)
- Contain regression, bug ID, or defect-tracking references

**Litmus test:** A Domain Context passes this rule if it remains fully coherent when read by a backend engineer or BA who has never seen a Jira story and does not know that a test suite exists.

> **Rationale:** Domain Context describes system truth — not QA intent. Once it references test artefacts, it can no longer be read, updated, or versioned independently of the test suite. QA must adapt to the domain; the domain must not adapt to QA.

### Rule T-10: Domain Context Must Be Generated from the Template

All Domain Context documents MUST be structured according to `references/templates/domain-context-template.md`.

Free-form Domain Context documents — documents that add sections not in the template, or omit required sections — are not allowed.

The template is a **mechanical guardrail**, not a writing suggestion. Sections outside the template signal that content has been misclassified and belongs in another artefact.

Permitted variations per template section:
- Sections may be omitted **only when the domain genuinely has nothing to say** (e.g. a domain with no error conditions)
- Additional subsections within a template section are allowed
- Additional section-level headings are **not** allowed

> **Rationale:** A writing guide tells an agent how to think. A template prevents an agent from thinking too much. The template makes "does this belong in Domain Context?" a structural question, not a judgment call.

### Rule T-11: Expectation Language Boundary

Test Step Libraries MUST NOT contain expectation or verdict language.

Expectation, pass/fail judgement, and confirmation phrases — including `As expected`, `expected behavior`, `this is correct`, and `successfully` (used as a verdict) — belong exclusively in Test Cases.

Test Step Libraries are limited to:
- execution description
- observation
- verification mechanics

> **Rationale:** Mixing expectation language into Test Step Libraries collapses the boundary between execution and test judgement. Steps that declare success are non-reusable — they embed a scenario-specific verdict into a library that is supposed to be data-agnostic and composable across many test cases.

### Rule TS-NAM-02: Story Identifier Usage in Test Step Library Titles

Test Step Libraries MUST be named after the execution domain or capability they belong to, not the Jira Story or Work Stream that originally introduced them.

**Preferred format:** `Test Step Library — <Domain or Capability Name>`

**Examples:**
- `Test Step Library — CCS PAYM Change Bundle`
- `Test Step Library — Blank SIM & eSIM Ordering`

Story or Work Stream identifiers (e.g. `WS_10`, `HTM-12345`) MUST NOT be permanently embedded in Test Step Library titles.

A Story identifier may be used **temporarily** during initial creation. Once the library is reused or extended by any subsequent story, the identifier MUST be removed and the library renamed to a domain-scoped title.

Story provenance must be recorded in the document header, not in the file title.

> **Rationale:** A library named after a story implies ownership by that story. This prevents reuse and creates false coupling between a reusable execution artefact and a single delivery increment.

---

### Canonical One-Liners
> Skeleton answers **"what exists"**.  
> Sample answers **"what to send"**.

---

## Test Case Rules

These rules apply specifically to Test Case artefacts. They complement the Hard Rules above.

### Rule TC-VAL-04: Test Data Cleanup Is Not Validation

Test Data Cleanup MUST NOT be treated as part of test validation.

Cleanup activities (e.g. reverting test data, removing files, resetting configuration) are considered operational hygiene and have no impact on test pass or fail outcomes.

A test case is considered valid when:
- the defined test objective is validated, and
- the required functional or business checkpoints are satisfied.

Test Cases MAY omit cleanup steps entirely without violating test completeness, provided that validation objectives have been met.

> **Rationale:** Cleanup does not verify system behavior. Conflating cleanup with validation increases test effort, obscures test intent, and leads to unnecessary execution overhead.

> **Canonical statement:** Cleanup keeps environments clean. It does not prove systems correct.

---

## Domain Context Rules

These rules apply specifically to Domain Context artefacts. They complement the Hard Rules above.

### Rule DC-05: Domain Context Template Enforcement

All Domain Context documents MUST be created using the official Domain Context Template:

```
references/templates/domain-context-template.md
```

Free-form Domain Context documents are **not permitted**.

A document claiming to be Domain Context is **INVALID** if it:
- Introduces sections not present in the template
- Embeds execution, test, or verification content in any section
- References QA artefacts, Acceptance Criteria, or Jira identifiers
- Uses execution language directed at a tester

When an invalid Domain Context is found, it must be **rejected or refactored** — not updated in place.

> **Rationale:**
> Writing guides define principles. Templates enforce behavior.
> Domain Context purity cannot rely on interpretation or stylistic discipline.
> It must be structurally enforced.
>
> The triangle:
> - Taxonomy (DC-05) → mandates the template
> - Template → enforces the structure
> - Writing guide → explains the reasoning
>
> All three are required. None can substitute for another.

---

## What the Agent Must Do When Classifying

1. **Read content, not the file name** — file names are hints, not evidence
2. **Apply the Decision Tree above** — one check at a time, top to bottom
3. **If content spans two types** — it must be split. A file cannot be both RA and Domain Context.
4. **If in doubt, ask: does this contain execution semantics?** — if yes, it is execution layer (Test Case or Test Step Library), never Domain Context or RA
5. **Never upgrade an artefact** — if content is Test Case Skeleton quality, do not promote it to a full Test Case without explicit user instruction

---

*See individual writing guides in `guides/` for format rules and templates for each artefact type.*

---

## Appendix A — Domain Context Vocabulary Control

> **Status: Normative**
> This appendix defines allowed and disallowed vocabulary for Domain Context artefacts.
> Any Domain Context violating this appendix is non-compliant, even if structurally correct per the template.

---

### A.1 Canonical Rule

Domain Context describes **what is true** in the domain — not what is executed.

If a verb or phrase implies execution, procedural steps, testing or verification, or tooling / API interaction — it **MUST NOT** appear in Domain Context.

---

### A.2 Allowed Vocabulary (Domain-Safe)

#### A.2.1 State & Existence
*Use to describe what exists or what state applies in the domain.*

| Verb / Phrase | Example |
|---|---|
| exists / does not exist | A Monetary Family Perk does not exist as a CCS-tracked resource |
| is present / is absent | No prior bundle state is present |
| represents / identifies / corresponds to | `catalogueItemType` identifies the bundle category |
| is tracked by / is associated with | Usage FP is tracked by CCS |

#### A.2.2 Domain Rules & Constraints
*Use to describe governing logic, not runtime behavior.*

| Verb / Phrase | Example |
|---|---|
| governs / determines | Effective date determines when a bundle state transition becomes active |
| constrains / restricts / requires | TEMPORARY effective date requires no prior bundle state |
| allows / prevents / implies | A Provision Wait state implies a PreActive bundle exists in CCS |

#### A.2.3 Conceptual State Transitions
*Use for state machines and outcomes — not procedural flows.*

| Verb / Phrase | Example |
|---|---|
| transitions to | An invalid domain state results in a Provision Rejected outcome |
| results in / leads to / resolves into | An invalid state results in Provision Rejected |
| terminates in | The change terminates in a Provision Rejected state |

#### A.2.4 Logical Ordering (Conceptual Only)
*Allowed only at the logical level — NOT for payload or execution order.*

| Verb / Phrase | Example |
|---|---|
| logically precedes | Cancellation logically precedes addition within a single domain change |
| must occur before (conceptually) | The pending state must be resolved before any new change is applied |
| is resolved prior to | The existing pending state is resolved prior to the new change |

#### A.2.5 Applicability Language
*Use instead of execution verbs such as* performed *or* skipped.

| Verb / Phrase | Example |
|---|---|
| applicable / not applicable | State evaluation is not applicable for Monetary/Clubcard FP types |
| applies only if / relevant when | This rule applies only if an existing bundle state is present |

---

### A.3 Disallowed Vocabulary (Execution / Test Leakage)

The following MUST NOT appear in Domain Context artefacts. Any occurrence violates Rule T-09 and DC-05.

#### A.3.1 Step-Oriented Language ❌

| Disallowed | Replace with |
|---|---|
| step 1 / step 2 | Domain state transition description |
| first / next / then (procedural) | Logical ordering — "logically precedes" |
| at this step / before proceeding | Domain state prerequisite language |
| The SO stops at Step 1 | The domain transition terminates due to an invalid state |

#### A.3.2 Execution Verbs ❌

| Disallowed | Replace with |
|---|---|
| execute / perform / attempt | applicable / results in |
| skip | does not exist / not applicable |
| trigger / invoke / submit / call | interacts with / governs |
| process | transitions |
| query (technical sense) | evaluate / resolve |

#### A.3.3 Verification / Testing Verbs ❌

| Disallowed | Notes |
|---|---|
| verify / check / assert / confirm / inspect | All imply tester action — not domain truth |
| validate (test sense) | `validate` is only permitted when describing a domain constraint, not test verification |

#### A.3.4 Tool / API / Payload Language ❌

| Disallowed | Replace with |
|---|---|
| GET / POST | domain capability name |
| API / endpoint / payload | domain interaction |
| field / parameter / request / response | domain concept or property |
| query (HTTP / technical sense) | evaluate / resolve |

#### A.3.5 Test & Delivery Awareness ❌

| Disallowed |
|---|
| test / test case / test step / coverage |
| AC / acceptance criteria |
| WS number / sprint |
| bug / regression |

#### A.3.6 Negative Execution Language ❌

| Disallowed | Replace with |
|---|---|
| not attempted | the domain operation cannot complete |
| not performed | not applicable within the domain |
| not executed | no domain state change occurs |

---

### A.4 Quick Replacement Cheat Sheet

| Disallowed | Use instead |
|---|---|
| performed | applicable |
| not performed | not applicable |
| skipped | does not exist |
| attempted | evaluated |
| step | state / transition |
| stops at step | transitions to |
| query | evaluate / resolve |
| call API | interact with domain state |
| validate (test sense) | must satisfy (domain constraint) |
| not attempted | the domain operation cannot complete |

---

### A.5 Enforcement Statement

Any Domain Context artefact containing disallowed vocabulary defined in this appendix:
- violates Rule DC-05
- is no longer classified as Domain Context
- must be rejected or refactored before use

---

### A.6 Final Canonical Reminder

> Domain Context never describes how things are done.
> It only describes what is true.

| Verb / Phrase | Example |
|---|---|
| exists / does not exist | A Monetary FP does not exist as a CCS-tracked resource |
| is present / is absent | No prior bundle state is present |
| represents / identifies | `catalogueItemType` identifies the bundle category |
| corresponds to | Existing bundle must correspond to the requested change |
| is tracked by / is associated with | Usage FP is tracked by CCS |

**Domain Rule & Logic**
> Describe invariants, constraints, and governing rules.

| Verb / Phrase | Example |
|---|---|
| determines | Effective date determines when a bundle state transition becomes active |
| governs / constrains / restricts | The domain governs which bundle types are CCS-tracked |
| requires / allows / prevents | TEMPORARY effective date requires no prior bundle state |
| implies | A Provision Wait state implies a PreActive bundle exists in CCS |

**Conceptual Transitions**
> Describe state model outcomes — not execution steps.

| Verb / Phrase | Example |
|---|---|
| transitions to | A failed domain evaluation transitions the SO to Provision Rejected state |
| results in / leads to | An invalid state results in Provision Rejected |
| resolves into / terminates in | The pendingchange resolves into a completed state |

**Applicability**
> Replace "performed / not performed / required" with applicability language.

| Verb / Phrase | Example |
|---|---|
| applicable | A CCS state evaluation is applicable only when a prior bundle exists |
| not applicable | State evaluation is not applicable for Monetary/Clubcard FP types |
| applies only if / relevant when | This rule applies only if an existing bundle state is present |

**Logical Ordering (Conceptual)**
> Use only for domain semantics — NOT for payload ordering.

| Verb / Phrase | Example |
|---|---|
| logically precedes | Cancellation logically precedes addition within a single domain change |
| must occur before (conceptually) | The pending state must be resolved before any new change is applied |
| is resolved prior to | The existing pending state is resolved prior to the new change |

---

### Disallowed — Execution / Test-Leaking Verbs & Phrases

Any of the following appearing in a Domain Context file constitutes a violation of Rule T-09 and DC-05.

**Step-Oriented Language**

| Disallowed | Replace with |
|---|---|
| Step 1 / Step 2 | Domain state transition description |
| first / next / then (procedural) | Logical ordering via "logically precedes" |
| at this step / before proceeding | Domain state prerequisite language |
| The SO stops at Step 1 | The domain change terminates due to an invalid state |

**Execution Verbs**

| Disallowed | Replace with |
|---|---|
| execute / perform / attempt | applicable / results in |
| skip | does not exist / not applicable |
| trigger / invoke / submit / call | interacts with / governs |
| process | transitions |
| query (technical sense) | evaluate / resolve |

**Verification / Testing Verbs**

| Disallowed | Notes |
|---|---|
| verify / validate (test sense) | validate is only permitted when expressing a domain constraint |
| check / assert / confirm / inspect | All imply tester action — not domain truth |

**Tool / API / Payload Language**

| Disallowed | Replace with |
|---|---|
| GET / POST | domain capability name |
| API / endpoint / payload | domain interaction |
| field / parameter / request / response | domain concept or property |

**Test & Delivery Awareness**

| Disallowed |
|---|
| test / test case / test step / coverage |
| AC / acceptance criteria |
| WS number / sprint |
| bug / regression |

**Negative Execution Language**

| Disallowed | Replace with |
|---|---|
| not attempted | the domain operation cannot complete |
| not performed | not applicable within the domain |
| not executed | no domain state change occurs |

---

### Quick Replacement Cheat Sheet

| Disallowed | Use instead |
|---|---|
| performed | applicable |
| not performed | not applicable |
| skipped | does not exist |
| attempted | evaluated |
| stops at step | transitions to |
| query | evaluate / resolve |
| call API | interact with domain state |
| validate (test sense) | must satisfy (domain constraint) |
| not attempted | the domain operation cannot complete |
