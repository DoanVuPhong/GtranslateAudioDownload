# Test Case Writing Guide — v1.0

Format rules, golden examples, and anti-patterns for writing test cases. Agent MUST read this before writing any test cases (Step 3b + Step 6).

## Quick Start — 5 Principles to Keep Test Cases Clear and Reviewable

These principles define the **expected quality bar** for test cases in this project.
They help ensure test cases are easy to review, execute, and maintain over time.

1. **Start with Scope**
   Clearly state what logic is under test and which dimensions are simple variations.

2. **Each Scenario Has One Objective**
   Every scenario should validate a single, specific piece of business logic.

3. **Use a Test Data Table (TD-xx)**
   Declare all variations explicitly. Avoid relying on inline-only data.

4. **Show Parameters on Every Submit Step**
   Inline parameter tables make it clear exactly what is being sent and tested.

5. **Be Specific About Expected Results**
   Name concrete service orders, field values, and statuses. Avoid generic outcomes.

> Following these principles makes test cases easier to review
> and reduces back-and-forth during execution and regression testing.

---

# Part 1: Golden Examples

Three complete test cases demonstrating the quality standard. Study these, then see the [quality summary](#what-makes-these-examples-good) after the examples.

> These examples illustrate the quality standard, not a required length or complexity. A well-scoped 2-step negative scenario is just as valid as a 7-step end-to-end flow.

## Example 1: Data-Driven API + Activation Flow (Positive)

> **Note:** This example demonstrates a complex end-to-end flow. Not all test cases require this many steps. Always align steps to Scope and Scenario Objective. Length does not equal quality — match step count to the scenario objective.

> **Key qualities:** Data-driven with 3 TD variations, inline parameter tables per Submit step, full SO lifecycle traced, scenario-specific logic (NC Soft Reserve only when MPN not provided).

### TC-OR_01-001: NEW Online Order - MPN Processing Variations

**Story:** HTM-34762 OR_01, HTM-34763 OR_02  
**AC:** AC_01, AC_02, AC_07, AC_08  
**Priority:** High  
**Type:** Functional - Positive  
**Labels:** SystemTest  
**Fix Version:** Release 26.2

#### Purpose & Scope

##### Purpose
To validate the processing of NEW orders through OWS, Oakwood, and downstream activation flows.

##### Scope
This test case validates **MPN handling logic** for NEW orders across Oakwood channels. Channel (online/telesales/CSA), customer type (new/existing), and product (SIMO/DEVICE) are test data variations — not separate logic paths. The core logic under test is: MPN provided → direct use vs MPN not provided → NC Soft Reserve.

##### Test Data

| Test ID | Order Type | Channel | MPN Provided | Product | NC Soft Reserve | MPN Source | Confirm Request MPN |
|---------|------------|---------|--------------|---------|-----------------|------------|---------------------|
| TD-01 | NEW - New customer | online | Yes | SIMO | No | Order MPN | Order MPN |
| TD-02 | NEW - Existing customer | telesales | Yes | DEVICE | No | Order MPN | Order MPN |
| TD-03 | NEW - New customer | Care (CSA) | No | DEVICE | Yes | Reserved MPN | Reserved MPN |

#### Test Steps & Expected Results

##### <span style="color:blue">Scenario 1: NEW Online - New Customer - SIMO - MPN Provided (TD-01)</span>

**Objective:** Verify that when MPN is provided for a NEW SIMO order, Oakwood Confirm uses the Order MPN and activation completes with Order MPN — no NC Soft Reserve triggered.

**Step 1.** Submit OWS Create NEW order using test data.

**TD-01:**
| Order Type | Channel | Product | MPN | SIM Type | SSN | SIM Distributor | SIM Requested |
|------------|---------|---------|-----|----------|-----|-----------------|---------------|
| NEW - New customer | online | SIMO | Provided | BLANK | Not provided | OAKWOOD | NULL |

==> As expected, order created successfully.

**Step 2.** Verify Oakwood Reserve Request and Oakwood Confirm Request on Dynatrace.  
==> As expected,
- Oakwood Reserve Request exists
- Oakwood Confirm Request exists with mobilePhoneNumber = Order MPN

**Step 3.** Verify subscription and service orders on CARE.  
==> As expected, Subscription with status Pending includes: MPN = Order MPN, SSN = NULL, SIM Type = NULL (SIMO — no SIM Requested)

Service Orders are created:
- Sales Order - Completed Task
- Send DDI to BACS - In Progress

No Activation SO created yet. No NC Soft Reserve Call made in Sales Order.

**Step 4.** Upload Oakwood Order Update file with SSN (MPN is optional) to the fileinbox folder.  
==> As expected, file processed successfully.

**Step 5.** Verify Activation Service Orders created and NC Create Service called.  
==> As expected, Service Orders are created:
- Activate Subscription - In Progress
- Activate Subscription Task - In Progress

NC CreateService request sent with: MPN = Order MPN, SSN = Oakwood SSN and logged in Activate Subscription Task

**Step 6.** Verify subscription on CARE.  
==> As expected, Subscription with status Active includes: MPN = Order MPN, SSN = Oakwood SSN

**Step 7.** Send Sync CreateService to complete the Activation SOs.  
==> As expected, Activate Subscription and Activate Subscription Task SOs are updated to Completed Task.

---

##### <span style="color:blue">Scenario 2: NEW Telesales - Existing Customer - DEVICE - MPN Provided (TD-02)</span>

**Objective:** Verify that MPN-provided logic works consistently for an existing customer with DEVICE product on telesales channel — SIM Type = 4G-SIM is correctly assigned.

**Step 1.** Submit OWS Create NEW order using test data.

**TD-02:**
| Order Type | Channel | Product | MPN | SIM Type | SSN | SIM Distributor | SIM Requested |
|------------|---------|---------|-----|----------|-----|-----------------|---------------|
| NEW - Existing customer | telesales | DEVICE | Provided | BLANK | Not provided | OAKWOOD | 4G-SIM |

==> As expected, order created successfully.

**Step 2.** Verify Oakwood Reserve Request and Oakwood Confirm Request on Dynatrace.  
==> As expected,
- Oakwood Reserve Request exists
- Oakwood Confirm Request exists with mobilePhoneNumber = Order MPN

**Step 3.** Verify subscription and service orders on CARE.  
==> As expected, Subscription with status Pending includes: MPN = Order MPN, SSN = NULL, SIM Type = 4G-SIM

Service Orders are created:
- Sales Order - Completed Task
- Send DDI to BACS - In Progress

No Activation SO created yet. No NC Soft Reserve Call made in Sales Order.

**Step 4.** Upload Oakwood Order Update file with SSN (MPN is optional) to the fileinbox folder.  
==> As expected, file processed successfully.

**Step 5.** Verify Activation Service Orders created and NC Create Service called.  
==> As expected, Service Orders are created:
- Activate Subscription - In Progress
- Activate Subscription Task - In Progress

NC CreateService request sent with: MPN = Order MPN, SSN = Oakwood SSN and logged in Activate Subscription Task

**Step 6.** Verify subscription on CARE.  
==> As expected, Subscription with status Active includes: MPN = Order MPN, SSN = Oakwood SSN, SIM Type = 4G-SIM

**Step 7.** Send Sync CreateService to complete the Activation SOs.  
==> As expected, Activate Subscription and Activate Subscription Task SOs are updated to Completed Task.

---

##### <span style="color:blue">Scenario 3: NEW Care (CSA) - New Customer - MPN Not Provided, NC Soft Reserve (TD-03)</span>

**Objective:** Verify that when MPN is NOT provided, NC Soft Reserve is triggered, and the Soft Reserved MPN is used consistently across Oakwood Confirm, NC CreateService, and final subscription.

**Step 1.** Submit OWS Create NEW order using test data.

**TD-03:**
| Order Type | Channel | Product | MPN | SIM Type | SSN | SIM Distributor | SIM Requested |
|------------|---------|---------|-----|----------|-----|-----------------|---------------|
| NEW - New customer | Care (CSA) | DEVICE | Not provided | BLANK | Not provided | OAKWOOD | 4G-SIM |

==> As expected, order created successfully.

**Step 2.** Verify Oakwood Reserve Request and Oakwood Confirm Request on Dynatrace.  
==> As expected,
- Oakwood Reserve Request exists
- Oakwood Confirm Request exists with mobilePhoneNumber = Soft Reserved MPN

**Step 3.** Verify subscription and service orders on CARE.  
==> As expected, Subscription with status Pending includes: MPN = TBC, SSN = NULL, SIM Type = 4G-SIM

Service Orders are created:
- Sales Order - Completed Task
- Send DDI to BACS - In Progress

No Activation SO created yet
NC Soft Reserve Call made successfully and logged in Sales Order

**Step 4.** Upload Oakwood Order Update file with SSN (MPN is optional) to the fileinbox folder.  
==> As expected, file processed successfully.

**Step 5.** Verify Activation Service Orders created and NC Create Service called.  
==> As expected, Service Orders are created:
- Activate Subscription - In Progress
- Activate Subscription Task - In Progress

NC CreateService request sent with: MPN = Soft Reserved MPN, SSN = Oakwood SSN and logged in Activate Subscription Task

**Step 6.** Verify subscription on CARE.  
==> As expected, Subscription with status Active includes: MPN = Soft Reserved MPN, SSN = Oakwood SSN, SIM Type = 4G-SIM

**Step 7.** Send Sync CreateService to complete the Activation SOs.  
==> As expected, Activate Subscription and Activate Subscription Task SOs are updated to Completed Task.

---

## Example 2: Negative Scenario — Validation Error

> **Key qualities:** Single-step negative test with exact error code (CO_129). Practical note listing distributor variations to also test.

### TC-OR_04_07-024: HYBRID/Fusion — CO_129 Validation

**Story:** HTM-34823 OR_04, HTM-34762 OR_01  
**AC:** AC_02, AC_09  
**Priority:** High  
**Type:** Regression - Validation  
**Labels:** SystemTest  
**Fix Version:** Release 26.2

#### Purpose & Scope

##### Purpose
To verify that the system correctly rejects invalid requests according to defined validation rules.

##### Scope
This test case validates **CO_129 validation rule**: SSN is mandatory for BLANK SIM Type on instore channel. SIM Distributor values are variations of the same validation — all must trigger the same error.

##### Test Data

| Test ID | Order Type | Channel | Product | MPN | SIM Type | SSN | SIM Distributor | Expected Result |
|---------|------------|---------|---------|-----|----------|-----|-----------------|------------------|
| TD-01 | NEW | instore | SIMO | Provided | BLANK | Not provided | NONE/OAKWOOD/REAL_DIGITAL/OMIT | Validation Error (CO_129) |

#### Test Steps & Expected Results

**Step 1.** Attempt to submit a NEW instore SIMO order via OWS without SSN.

**TD-01:**
| Order Type | Channel | Product | MPN | SIM Type | SSN | SIM Distributor | SIM Requested |
|------------|---------|---------|-----|----------|-----|-----------------|---------------|
| NEW | instore | SIMO | Provided | BLANK | Not provided | NONE | NULL |

==> As expected, OWS returns validation error CO_129: "SSN must be provided when SIM Type = BLANK."

**Note:** Test with different SIM Distributor values:
- SIM Distributor = NONE → CO_129 validation error
- SIM Distributor = OAKWOOD → CO_129 validation error
- SIM Distributor = REAL_DIGITAL → CO_129 validation error
- SIM Distributor omitted from request → CO_129 validation error

All scenarios should trigger the same validation error when SSN is not provided for BLANK SIM Type on instore channel.

---

## Example 3: eSIM UPGRADE — Multi-Config with Reference Data Setup

> **Key qualities:** Reference Data config as a test step (not precondition). SO chain differs by NC Update config (Immediate vs Install Event). Absence explicitly verified ("No Await Install Event Task"). Channel-specific IMEI source called out.

### TC-OR_04_12-029: UPGRADE eSIM — Instore (Immediate) + Telesales (Install Event)

**Story:** HTM-34823 OR_04  
**AC:** AC_03  
**Priority:** High  
**Type:** Regression - eSIM  
**Labels:** SystemTest  
**Fix Version:** Release 26.2

#### Purpose & Scope

##### Purpose
To validate order behavior under different system configuration scenarios.

##### Scope
This test case validates **eSIM Netcracker Update configuration** impact on SO chain for UPGRADE orders. The core logic: Immediate → NC call after DispatchESIM vs Install Event → NC call after esim-notifications callback. Channel (instore/telesales) affects IMEI source and Oakwood interaction.

##### Test Data

| Test ID | Channel | MPN | IMEI | SIM Distributor | Netcracker Update |
|---------|---------|-----|------|-----------------|-------------------|
| TD-01 | instore | Provided | Populated | DS | Immediate |
| TD-02 | telesales | Provided | NULL | DS | Install Event |

#### Preconditions
- Reference Data Configuration: HUBVB > Reference > Dispatch eSIM Options configured
- Existing customer with active subscription for upgrade

#### Test Steps & Expected Results

##### <span style="color:blue">Scenario 1: UPGRADE eSIM - Instore - Netcracker Update (Immediate) - TD-01</span>

**Objective:** Verify that with NC Update = Immediate, NC CreateService fires immediately after DispatchESIM. No Await Install Event SO created. IMEI sourced from OWS payload (instore).

**Step 1.** Configure Reference Data: HUBVB > Reference > Dispatch eSIM Options
- Order Type = Upgrade Order
- Netcracker Update = **Immediate**

**Step 2.** Submit OWS Create UPGRADE eSIM instore order with IMEI.

| Order Type | Channel | Product | MPN | SIM Type | SSN | SIM Distributor | SIM Requested | Netcracker Update |
|------------|---------|---------|-----|----------|-----|-----------------|---------------|-------------------|
| UPGRADE | instore | DEVICE (IMEI populated) | Provided | BLANK | Not provided | DS | eSIM | Immediate |

==> As expected, order created successfully.

**Step 3.** Verify Oakwood Reserve Request and Oakwood Confirm Request on Dynatrace.  
==> As expected, Oakwood Reserve Request and Oakwood Confirm Request are not found (instore orders don't send requests to Oakwood).

**Step 4.** Verify Service Orders raised on CARE.  
==> As expected, Service Orders created:
- SIM Swap/Replacement - In Progress. Includes events:
  - NC CreateService request sent immediately with: MPN = Existing MPN, ICCID = SSN (from dispatch-esim API response)
- Dispatch eSIM - Completed Task. IMEI is retrieved from OWS payload. Includes events:
  - Stock Partner - Device Details request logged (contains eid information)
  - Discovery Services - DispatchESIM request logged (provides SSN/ICCID)
- Upgrade Tariff - Provision Wait
- Upgrade Order - Completed Task
- Order Task - Completed Task

**Step 5.** Send Async modifyService to complete the SIM Swap/Replacement SO.  
==> As expected, SIM Swap/Replacement - Updated to Completed Task

**Step 6.** Submit provision job to complete Upgrade Tariff SO.  
==> As expected,
- New upgrade subscription is created with status Active, old subscription is Inactive
- Subscription details: MPN = Existing MPN, SSN = DS ICCID, SIM Type = eSIMDigital

---

##### <span style="color:blue">Scenario 2: UPGRADE eSIM - Telesales - Netcracker Update (Install Event) - TD-02</span>

**Objective:** Verify that with NC Update = Install Event, Await Install Event SO is created (Pending), and NC ModifyService only fires after esim-notifications callback. IMEI sourced from Order Update file (telesales).

**Step 1.** Configure Reference Data: HUBVB > Reference > Dispatch eSIM Options
- Order Type = Upgrade Order
- Netcracker Update = **Install Event**

**Step 2.** Submit OWS Create UPGRADE eSIM order via telesales.

| Order Type | Channel | Product | MPN | SIM Type | SSN | SIM Distributor | SIM Requested | Netcracker Update |
|------------|---------|---------|-----|----------|-----|-----------------|---------------|-------------------|
| UPGRADE | telesales | DEVICE (IMEI: NULL) | Provided | BLANK | Not provided | DS | eSIM | Install Event |

==> As expected, order created successfully.

**Step 3.** Verify Oakwood Reserve Request and Oakwood Confirm Request on Dynatrace.  
==> As expected,
- Oakwood Reserve Request exists
- Oakwood Confirm Request exists with mobilePhoneNumber = Order MPN and no simRequested

**Step 4.** Verify Service Orders raised on CARE.  
==> As expected,
- Upgrade Tariff - Provision Wait
- Upgrade Order - Completed Task
- Order Task - Completed Task

**Step 5.** Upload Oakwood Order Update file (MPN, SIM Type, and SSN/ICCID fields will be null, IMEI = populated) to the fileinbox folder.  
==> As expected, file processed successfully and Service Orders created:
- Await Install Event - Pending
- Dispatch eSIM - Completed Task. IMEI is retrieved from Order Update file. Includes events:
  - Stock Partner - Device Details request logged (contains eid information)
  - Discovery Services - DispatcheSIM request logged (provides SSN/ICCID)

**Step 6.** Using /hub/stock-partner/v1/sim-orders-callback/esim-notifications REST API with ICCID as input, eventType = INSTALLED.  
==> As expected, Successful response returned
**Service Orders Created/ Updated:**
- Await Install Event - Updated to Completed Task
- SIM Swap/Replacement SO raised - Completed Task. Includes events:
  - NC ModifyService request sent immediately with: MPN = Order MPN, SSN retrieved from esim-notifications API

**Step 7.** Submit provision job to complete Upgrade Tariff SO.  
==> As expected,
- New upgrade subscription is created with status Active, old subscription is Inactive
- Subscription details: MPN = Existing MPN, SSN retrieved from esim-notifications API, SIM Type = eSIMDigital
- Upgrade Tariff SO - Updated to Completed Task

---

## What Makes These Examples Good

| Quality | How |
|---------|-----|
| **Scope clearly defined** | TC states what logic is under test and what dimensions are just variations |
| **Scenario = Sub-test case** | Each scenario has an Objective stating its specific business focus |
| **Data-Driven** | Test Data table with TD-xx IDs; steps reference specific TDs |
| **Business-Only Preconditions** | No "DB accessible" or "API available" — only data/state conditions |
| **Observable Outcomes** | Verify via API responses, CARE UI, Dynatrace, DB queries — never internal code |
| **Inline Parameter Tables** | Every Submit step shows exact payload values in a table |
| **Complete SO Chain** | Full Service Order lifecycle traced to completion. **Note:** Required only when the logic under test spans multiple lifecycle states. Do NOT extend scenarios to completion "just because." |
| **Specific Expected Results** | Exact SOs, field values (MPN, SSN, SIM Type), and statuses. All expected results must be verifiable by the tester (API response, UI view, logs, DB query) — not assumed behavior. |

---

# Part 2: Format Rules

## Test Case Structure Convention

In this project:
- One Jira test case contains **multiple scenarios** (sub-test cases) to avoid Jira overload.
- Each story typically has **1–6 test cases**, each covering a test focus area.
- Each scenario is a **self-contained sub-test case** with a single business focus.
- Test data variations must not introduce new logic unless explicitly stated.

### TC-Level Elements

Each test case includes these sections, in order:

| Element | Description |
|---------|-------------|
| **Title** | Clear name reflecting the test focus area |
| **Metadata** | AC, Priority, Type, Labels (**do NOT repeat Story or Fix Version** — those live in the file-level header only) |
| **Purpose & Scope** | Groups the three elements that define test intent and boundaries (see note below) |
| → **Purpose** | Business context — why this test exists |
| → **Scope** | 2–3 sentences: what logic is under test, what dimensions are variations (not separate logic). **Within the test case, this is the primary statement of test intent — do not add separate "why" sections that duplicate it.** |
| → **Test Data** | TD-xx table with all scenario variations |
| **Preconditions** | Business/data conditions (if any) |
| **Scenarios** | Each scenario = sub-test case (see below) |

> **Purpose & Scope** together define the intent and boundaries of the test case.
> - **Purpose** provides business context — why this test exists.
> - **Scope** defines the logic under test and what is treated as variation.
> - **Test Data** lists the declared input variations covered by the scope.
>
> Grouping these elements helps reviewers understand test intent before reading execution steps.

### Scenario-Level Elements

Each scenario MUST include:

| Element | Purpose |
|---------|---------|
| **Title** | `<span style="color:blue">Scenario X: descriptive title (TD-xx)</span>` |
| **Objective** | 1–2 sentences: what SPECIFIC logic this scenario validates |
| **Steps + Expected Results** | Only steps relevant to the objective |

> **Scope vs Objective — boundary rule:**
> - **Scope** (TC level): declares WHAT logic paths exist across ALL scenarios and what are just data variations. Written once per TC.
> - **Objective** (Scenario level): pins this SPECIFIC scenario to ONE variation of that logic. Must not restate Scope.
> - If the Objective reads like a shorter version of Scope, it likely needs narrowing — focus it on the specific signal or outcome this scenario uniquely validates.
> - Example — Scope: "validates effective-date routing: NEXTBILLDATE / IMMEDIATE / TEMPORARY each produce different API call patterns". Objective: "Verify NEXTBILLDATE triggers endTime + PreActive state in POST Offer" — NOT "Verify NEXTBILLDATE provisioning flow triggers GET Offer and POST Offer."

### Scenario Rules (Constraints)

- Do NOT add steps beyond what the objective requires.
- Do NOT introduce additional channels, products, or customer types unless specified in Test Data.
- Do NOT validate UI behavior unless the scope is UI-specific.
- Each scenario tests ONE business variation — not the entire flow "just because."
- **When to stop:** Stop once the scenario objective is fully validated. Do not assert downstream behavior already covered by other test cases unless it directly depends on the logic under test.
- If two TDs have identical steps and expected results → group them in one scenario.
- If ANY step or expected result differs → separate scenarios.

## Test Case Structure

Each test case includes these sections, in order:

1. **Title** – Clear, descriptive name reflecting test focus area
2. **Metadata** – AC, Priority, Type, Labels
3. **Purpose & Scope** – Groups Purpose, Scope, and Test Data
4. **Preconditions** – Business/data state conditions (if any)
5. **Test Steps & Expected Results** – Scenarios with Objectives and inline step-expectation pairs

## Title Guidelines

**Good:** "Verify API response for promotion type 'existing price rise'" / "Validate login with expired session token"
**Avoid:** "Test 1", "API Test", "Login test"

## Metadata Rules

- Metadata is used to auto-populate Jira fields and MUST follow the defined format.
- Metadata is machine-readable input, not free-text documentation.
- Do NOT change metadata keys or values arbitrarily.
- Metadata block must appear at the top of the test case, immediately after the title.
- **Metadata hierarchy rule:** `Story` and `Fix Version` belong in the **file-level header only** (the blockquote at the top of the file). Do NOT repeat them in TC-level metadata. TC-level metadata must only contain fields that can vary between TCs: `AC`, `Priority`, `Type`, `Labels`.
- If a field is identical across all TCs in the file → it belongs at file level, not TC level.

## Purpose Guidelines

Purpose provides **high-level business context only**. It must NOT describe test logic, variations, or rules under test. All test intent and logic boundaries belong in Scope.

> Purpose provides context. Scope defines the boundaries.

**Good patterns:**
- `"To validate the end-to-end processing of NEW orders through OWS, Oakwood, and downstream activation flows."`
- `"To verify that the system correctly rejects invalid requests according to defined validation rules."`
- `"To validate order behavior under different system configuration scenarios."`

**Bad (overlaps with Scope):**
- `"To validate MPN handling when MPN is provided or not provided."` → This is logic, belongs in Scope.
- `"To ensure correct behavior across different channels and products."` → Channels/products are variations, belongs in Scope.

## Preconditions Guidelines

**Focus on business conditions**, NOT infrastructure/technical availability checks.

> **Preconditions hierarchy rule:** If a condition applies to ALL test cases in the file (e.g., code deployed, API live), it is an execution prerequisite — NOT a precondition. Do not record it anywhere in the test artefact. Preconditions must only describe **business/data state** that is specific to the TC and determines whether the test logic is meaningful.

### What to Include
Business/data conditions:
- Customer state (e.g., customer exists with active subscription in migration)
- Data state (e.g., Migration Stage: New 2 with CCSPreLoadSentDate <> NULL)
- Feature flags (e.g., OM_02 feature enabled on HUBVB)
- API permissions (e.g., Read/Write access for specific API)
- Test scenario setup (e.g., for failure scenarios: CCS system configured to simulate failure)

Email configuration (ONLY when test verifies email reports):
- Hansen support email address configured in property set
- **Rule:** Include email precondition ONLY if test case has steps that verify email reports/notifications

### What to Exclude

> These items are excluded to keep test cases focused on business logic and to avoid restating environment assumptions that always hold in test environments.

Infrastructure, deployment, and schema checks: "Database accessible", "API endpoint available", "Shell script deployed", "Table exists in database"

**Rule:** All configs, jobs, and scripts are already deployed. Preconditions describe **test data conditions** only.

## Test Steps Guidelines

**Focus on observable outcomes and data verification**, NOT internal implementation details.

### What to Include
Submit requests to APIs/endpoints
Verify API responses (status codes, response data)
Query database tables to verify data changes
Monitor external API calls and their responses
Verify data states (created, updated, unchanged)
Check order/workflow completion status

### What to Exclude
Package/procedure logic verification
Internal procedure execution flow
Business rule engine internal checks
Internal function calls or method invocations

**Why?** QA system tests focus on **black-box testing** — verify inputs and outputs, not internal code paths.

## Formatting Rules

### Step Label
Each step starts with bold `**Step X.**` followed by action.

### Expectation Line
Next line ALWAYS begins with `==> As expected,`.

> Note: This `==> As expected,` format applies to **Test Cases only**. Test Step Libraries use neutral observation language (`Observed state:` / `Observed activity:`) instead — do not carry this style across into step library authoring.

### Single vs Multi-line

**Single:** `==> As expected, response code is 200.`

**Multi-line:**
```
==> As expected,
- Response includes correct promotion type.
- Price rise matches configured value.
```

### Hierarchical Structure for Grouped Expectations

Use when describing objects with properties or multiple groups:

**CORRECT (inline parent + nested children):**
```markdown
==> As expected, New entry created with:
- MGStatusid populated (unique sequence)
- MGBATCHID = SAME as existing customer subscriptions
- RollBack = 'N'
```

**CORRECT (parent bullet + nested children):**
```markdown
==> As expected (DD-03-03 only):
- New subscription marked for rollback:
  - RollBack = 'Y'
  - RollbackReason = 'OCS redirect failed'
- Existing subscriptions marked for rollback:
  - RollBack = 'Y'
  - RollbackReason = 'OCS redirect failed'
```

**WRONG (flat peer bullets — loses grouping):**
```markdown
==> As expected,
- New entry created
- MGStatusid populated
- MGBATCHID = SAME
```

### Trailing Spaces
Add **2 trailing spaces** at end of Step action line for proper line break in Markdown.

## Style Rules

### 1. Test Data Table
- Always include a Test Data table with TD-xx IDs
- TD numbering resets in each test case — always start from TD-01
- Columns: Test ID, Order Type, Channel, Product, MPN, SIM Type, SSN, SIM Distributor, SIM Requested
- Add scenario-specific columns as needed (Netcracker Update, Expected Result, NC Soft Reserve)

### 2. Step Parameter Tables
- Every "Submit OWS" step MUST include an inline parameter table showing exact values
- Table goes AFTER the step description, BEFORE the `==>` line
- Use "Provided", "Not provided", "Element not included", "NULL" — not Yes/No
- **Distinguish clearly:** "Not provided" = element omitted from request. "NULL" = element present but value is null. These have different API semantics.

### 3. Expected Results Style
- Single-line: `==> As expected, order created successfully.`
- Multi-line: `==> As expected,` then bullet list
- Subscription details: `Subscription with status <Status> includes: MPN = <value>, SSN = <value>, SIM Type = <value>`
- Service Orders: list each SO by name and status (Completed Task, In Progress, Provision Wait)

### 4. Scenario Coloring
- Use `<span style="color:blue">Scenario X: Title - TD-xx</span>` for scenario headers.

### 5. Library References
- When a step or precondition originates from a test step library, annotate it with `*(lib: ID)*` at the end of the line.
- This is for traceability — reviewers can verify the step matches the library definition.
- Examples:
  - `**Step 2.** Submit OWS Create NEW order using test data. *(lib: SIM-STEP-01)*`
  - Precondition: `SIM Type = BLANK, SIM Distributor = OAKWOOD *(lib: SIM-PRE-03)*`
- Do NOT force a library reference if no matching library step exists — write the step directly.

### 6. Scope & Test Data Presentation

The goal of Scope and Test Data sections is fast understanding, not narration.

**Scope formatting:**
- Use short paragraphs or bullet points — not a single dense block of prose.
- Clearly separate: (1) core logic under test, (2) data variations across TDs.
- Do not include ticket references or traceability links in Scope. Scope is for logic boundaries only — references belong in Test Data.

**Test Data consolidation:**
- All context related to a TD — reason, special behavior, coverage rationale — should live in one place.
- Do not split Test Data into a main table and a separate "TD notes" section. If a TD needs explanation, include it as a **Notes** column in the Test Data table.

> If reviewers need to jump between sections to understand one TD, the test is structurally too fragmented.

---

# Part 3: Anti-Patterns

Common mistakes to avoid when writing test cases.

## Bad Preconditions

| Don't Write | → Why |
|----------------|--------|
| "Database accessible" / "API accessible" / "System accessible" | Infrastructure is always available in test env. |
| "Shell script deployed" / "Job configured" / "Package deployed" | All deployments are already in place. |
| "Table exists in database" | Schema is always there. Describe DATA state instead. |
| "Test data available" | Too vague. Specify WHAT data. |

## Bad Test Steps

| Don't Write | → Why |
|----------------|--------|
| "Verify Pkg_so_provision detects New 2 stage" | Internal code logic. QA = black-box testing. |
| "Verify system processes the order correctly" / "Check that everything is as expected" | Too vague. Name exact SOs, fields, statuses. |
| "Submit order" (no parameter table) | Missing context. Always include inline parameter table. |
| "Verify the database is updated correctly" / "Confirm provisioning system works" | Name WHICH table/SO, WHICH columns/events, WHAT values. |

## Bad Expected Results

| Don't Write | → Write This Instead |
|----------------|---------------------|
| "Order processes successfully" | "Subscription with status Active includes: MPN = Order MPN, SSN = Oakwood SSN, SIM Type = 4G-SIM" |
| "No errors" / "Service orders created as expected" | List EACH SO by name and exact status |
| "Data is correct in database" | "RollBack = 'N', CCSPreload = 'Complete', MGBATCHID = same as existing" |

## Structural Anti-Patterns

| Don't Do | → Do This Instead |
|-------------|-------------------|
| Skip Test Data table | Always use data-driven format with TD-xx IDs. |
| One step doing too many things | Split: subscription state, SO verification, NC calls. |
| Mix positive + negative without separation | Use `<span style="color:blue">Scenario X</span>` headers. |
| Generic preconditions on every test | Only include scenario-SPECIFIC preconditions. |
| Treat cleanup as a required validation step | Cleanup is optional hygiene. A TC is valid once its objective is met. See taxonomy **Rule TC-VAL-04**. |

## If Unsure

When unsure whether to add a step or scenario:
- Ask: **Does this step validate the scenario objective?** If NO → do not add it.
- Ask: **Is this variation already covered by another scenario/TC?** If YES → do not duplicate.
- If still unsure → ask the reviewer before adding.
- If a scenario already exists in another TC and tests the same logic, reference it instead of duplicating unless story scope requires it.

## Scenario Anti-Patterns

| Don't Do | → Do This Instead |
|-------------|-------------------|
| Scenario without Objective | Every scenario should state what specific logic it validates. |
| TC without Scope | Every TC should declare what logic is under test vs what is just variation. |
| Add steps beyond what the objective requires | Scope steps to the objective. Don't add "extra verification" for completeness. |
| Introduce new channels/products/customer types not in Test Data | Only test what's declared in the Test Data table. |
| Assume every scenario must be full end-to-end | A negative scenario can be 1 step. A config scenario can be 2 steps. Match the objective. |

## Step Library Authoring Rules

> This section is a reference for test case authors who need to add or adjust steps in a step library. It is not part of the core test case writing rules above.

> These rules apply when **adding or editing steps in any test step library file** (`test-step-libraries/*.md`). They do not apply to test case writing.

> Test step libraries define **HOW to execute and verify**, not WHAT to test or WHY it matters.

1. **Imperative & action-oriented language** — Every step starts with a clear action verb (Navigate, Submit, Execute, Verify, Check). Write instructions, not notes or summaries.
2. **One action, one verification intent** — Each step performs one primary action and verifies one primary outcome. Do not bundle multiple unrelated actions into a single step.
3. **Mandatory "As expected" result pattern** — Every step includes `==> As expected,` followed by observable outcomes (UI state, API response, log entry, database state). Do not describe internal implementation logic.
4. **No scenario logic or decision making** — Steps define execution patterns only. Do not encode business rules, branching logic, or scenario intent. Those belong in Requirement Analysis, Scenario Matrix, and Test Cases.
5. **Generic, parameterized, and reusable** — Use `<parameter>` placeholders instead of hard-coded values. Add a step only if it is reusable across multiple stories and represents stable system behavior.
6. **No embedded payload data** — Payload content (XML/JSON) must NOT be embedded in step libraries. Steps may describe required payload shapes or reference separate payload template files. Concrete payload values belong in test cases or test data tables.
7. **No embedded technical reference** — Full SQL queries, file format specifications, and schema details must NOT appear inside step definitions. Place them in a dedicated `## SQL Templates` or `## Technical Reference` section and reference from steps using `🔗 SQL Template: *<name>*`. Steps describe **what is verified and what outcome is expected**, not how the verification is technically implemented.
8. **Preconditions define state, not steps** — A precondition declares a required system state before test execution. It must state what state is needed and which key flags or values define it. When the configuration location is not obvious from context, include a brief reference to where it is set (UI page, property set, or system area) — but do not include step-by-step instructions.
9. **Patterns, not stories** — A step library describes execution *patterns*: given a condition, perform an action, verify an outcome. It does NOT narrate end-to-end flows or describe what happens across the full lifecycle of a scenario. If a block of steps reads like a walkthrough of one specific business journey, it is an execution design doc — not a step library entry. Decompose it into discrete, independently reusable steps.
10. **Step identity must be scenario-neutral** — Step IDs and titles must not embed business scenario names, customer cohort names, or story references (e.g., `Verify New 3 — OCS redirect`, `STEP-14: New 3 rollback`). The step ID identifies a reusable execution pattern; the test case applies it to a scenario. If a step only makes sense for one scenario, it is a test case step — not a library step.
11. **Tool references are implementation notes, not verification logic** — When a verification depends on a specific tool (Dynatrace, CARE, query console), name the observable outcome first, then note the tool as a lookup mechanism. Do not make the tool the subject of the step. `Verify Oakwood Reserve request exists. *(check: Dynatrace)*` `Verify Oakwood Reserve + Confirm requests on Dynatrace`.
