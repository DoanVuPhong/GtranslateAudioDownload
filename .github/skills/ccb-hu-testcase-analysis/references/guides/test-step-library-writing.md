# Test Step Library Writing Guide

Self-contained library of reusable test steps, preconditions, and SQL queries curated from past test cases. Organized by domain so steps can be referenced when writing new test cases.

> **Core Principles:**
> - Steps describe **how the system behaves or is operated** — not what the tester does internally
> - Steps do **not decide pass or fail** — that responsibility belongs to Test Cases
> - Steps are **not copied verbatim into Test Cases** — Test Cases select and adapt
>
> For review and audit use: [test-step-library-review-checklist.md](test-step-library-review-checklist.md)

## Library Location

```
.github/skills/testcase-analysis/references/test-step-libraries/
├── common.md               # Cross-domain: navigation, email, jobs, DB, files, security
├── ccs-migration.md        # CCS Migration (CHSOW-140): batch, subscription, files, IP/PL process
├── ccs-change-bundle.md    # CCS PAYM Change Bundle: bundle provisioning, FP types, SCWS steps
├── price-rise.md           # Price Rise (CHSOW-117): CPI, inventory overrides, DRL payment plans
├── ows-ordering.md         # OWS Ordering: createOrder API, provisioning system rules
└── blank-sim.md            # Blank SIM & eSIM (CHSOW-166): SIM config, Oakwood, activation flows
```

## Naming & Ownership of Test Step Libraries

Test Step Libraries must be named according to the execution domain or capability they belong to, not the Jira Story or Work Stream that originally introduced them.

**Preferred naming format:** `Test Step Library — <Domain or Capability Name>`

Examples:
- `Test Step Library — CCS PAYM Change Bundle`
- `Test Step Library — Blank SIM & eSIM Ordering`

Story or Work Stream identifiers (e.g. `WS_10`, `WS_11`) MUST NOT be permanently embedded in Test Step Library titles.

If a Step Library is initially created for a single story, a Story identifier may be used temporarily. Once the Step Library is reused or extended by any subsequent story, the Story identifier must be removed and the library renamed to a domain-scoped title.

Story provenance and evolution must be recorded in the document header, not in the file title.

> This rule is enforced by Artefact Taxonomy Rule **TS-NAM-02**
> (Story Identifier Usage in Test Step Library Titles).

## How to Use

### When Writing New Test Cases (Step 5b)

1. Identify the domain(s) of the story being tested
2. Read the matching library file(s) from `references/test-step-libraries/`
3. Also read `common.md` — it has steps reusable across all domains
4. Reference matching preconditions and steps by ID in the new test case

### Referencing Steps in Test Cases

Use the step ID from the library with slight adaptation for the specific scenario:

```markdown
### Preconditions
- Eligible customer — active OCS subscription(s) in migration cohort *(lib: SE-PRE-01)*
- Preload completed — Migration Stage: IP_01 Completed, PL_01 Completed *(lib: SE-PRE-03)*
- Billing validation on — CCS Migration Validate Billing Group = 'Yes' *(lib: SC-PRE-01)*

### Test Steps
**Step 1.** Verify customer migration state in CCSMigrationStatus. *(lib: DB-STEP-01)*
...
**Step 2.** Submit OWS createOrder SOAP request for NEW order. *(lib: API-STEP-01)*
...
```

### Growing the Library

When new test cases introduce reusable patterns NOT already in the library:
1. Identify the domain (existing file or new domain file needed)
2. Add new entries with sequential IDs (e.g., next `DB-STEP-XX`, next `PR-PRE-XX`)
3. Keep entries concise — action + observable outcome. Place full SQL in the `## SQL Templates` section and reference from steps.

### ID Convention

| Prefix | Domain | Example |
|--------|--------|---------|
| `COM-` | Common (cross-domain) | COM-STEP-01, COM-PRE-01 |
| `MB-` | Migration Batch | MB-PRE-01 |
| `SE-` | Subscription Eligibility | SE-PRE-03 |
| `SC-` | System Configuration | SC-PRE-01 |
| `FS-` | File Setup | FS-PRE-01 |
| `JD-` | Job Dependencies | JD-PRE-02 |
| `DB-` | Database Query Steps | DB-STEP-01 |
| `FO-` | File Operation Steps | FO-STEP-01 |
| `EX-` | Execution Steps | EX-STEP-01 |
| `API-` | API Steps | API-STEP-01 |
| `EM-` | Email Steps | EM-STEP-01 |
| `CF-` | Configuration Steps | CF-STEP-01 |
| `PR-` | Price Rise | PR-STEP-01, PR-PRE-01 |
| `OWS-` | OWS Ordering | OWS-STEP-01, OWS-PRE-01 |
| `SIM-` | Blank SIM & eSIM | SIM-STEP-01, SIM-PRE-01 |

## Domain Selection Guide

| Story involves... | Library file(s) to load |
|-------------------|------------------------|
| CCS Migration batches, PL/MG/PM jobs | `ccs-migration.md` + `common.md` |
| CCS PAYM Change Bundle, SCWS MaintainBundle | `ccs-change-bundle.md` + `common.md` |
| Price Rise, CPI, inventory overrides | `price-rise.md` + `common.md` |
| OWS createOrder, provisioning system | `ows-ordering.md` + `common.md` |
| Blank SIM, eSIM, Oakwood, SIM config | `blank-sim.md` + `common.md` |
| HUB.net permissions, security | `common.md` |
| New domain (not listed) | `common.md` only, then create new domain file after writing test cases |

---

## Execution Patterning

Execution patterns must be **reusable** and **scenario-neutral**.

Write patterns at the level of what the system does — not what the tester does step by step.

### Pattern Identity

A pattern describes:
- what action is executed
- what can be observed
- where the system changes state

A pattern does NOT:
- describe tester hand-work (Prepare, Fill in, Set up manually)
- restate domain rules or business rationale
- decide pass or fail

### Preconditions

Include a precondition only if it **changes system behavior**, **creates a workflow branch**, or **represents an edge or negative case**.

Remove it if it restates what the action already implies.

> Example: "Fresh customer — no existing subscriptions" for a NEW order is tautological — remove it.

### Steps

One step per **system state change** — not one step per tester action.

Collapse "Prepare request → Submit request" into a single "Submit request with `<config>`" step.

### Observations

Use two structural markers only:

| Marker | Use when |
|--------|---------|
| `Observed state:` | State / status / record — what IS |
| `Observed activity:` | Request / event / call — what HAPPENED |

When a step produces both, list under separate markers in the same step.

> **One-liner:** State = what is. Activity = what happened.

### Naming

Pattern IDs describe what is executed — NOT a story, cohort, or test case name.

✅ `BSIM-PAT-SUBMIT-NEW`, `ORD-PAT-PROV-SELECT`  
❌ `OWS-STEP-NEW-3-FAILED`, `UPGRADE-WITH-OAKWOOD-WHEN-MPN-MISSING`

### Handling Complex Flows

Break complex flows (migration, eSIM, rollback) into multiple independent patterns:

```
ORD-PAT-MIG-PRELOAD  /  ORD-PAT-MIG-REDIRECT  /  ORD-PAT-MIG-ROLLBACK
SIM-PAT-ESIM-DISPATCH  /  SIM-PAT-ESIM-INSTALL
```

One monolithic pattern covering an entire journey is execution design documentation — not step library content.

### Boundaries

| Content belongs in | Artefact |
|---|---|
| Why the system behaves this way | Domain Context |
| Reusable execution patterns | Test Step Library |
| Specific data + pass/fail verdict | Test Case |

- ❌ Never embed concrete test data in a step
- ✅ Use `<parameter>` placeholders

---

## Language Rules

Test Step Libraries MUST NOT use expectation or verdict language.

**Disallowed:** `As expected`, `Expected behavior`, `successfully` (as verdict), `This is correct`

**Use instead:** `Observed state:` and `Observed activity:` as structural delimiters. They mean "this is what was seen" — not "this is correct". Correctness is declared only in Test Cases.

### Observation Marker Selection

| Marker | Use when... | Signal words |
|--------|-------------|-------------|
| `Observed state:` | Describing what IS — state, field, record, status | `status`, `record`, `present`, `= <value>` |
| `Observed activity:` | Describing what HAPPENED — request sent, event fired | `request`, `call`, `sent`, `issued`, `executed` |

### Step Title Verbs

Use `Check` in step titles. Do not use `Verify` as a title verb except in UI navigation steps (see COM-STEP-07 pattern).

---

> **Step Libraries observe. Test Cases judge.**

> For agent communication tone and response depth, see [`guides/agent-response-modes.md`](agent-response-modes.md).
