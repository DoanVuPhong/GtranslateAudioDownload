# Test Planning Guide

Scenario extraction patterns, consolidation rules, and coverage verification. Agent MUST read this during Step 3b and Step 5.

**Output:** Scenario Matrix saved as `{Jira-ID}-scenario-matrix.json`. For artefact identity and ownership boundaries, see `artefact-taxonomy.md`.

---

# Part 1: Domain Context

Determine the story's domain(s) and load the corresponding domain context file(s) before extracting scenarios.

**Domain identification sources (in priority order):**
1. Story summary / description / Acceptance Criteria keywords (primary requirement signal)
2. Jira comments, linked bugs, and observations (OBS/incidents) that explicitly clarify scope, domain, affected systems, or execution context (reality/impact signal)
3. Jira Labels / Components (classification hints; can be outdated or generic)
4. Epic domain (broad context)

When sources conflict, trust story intent and **explicit** clarifying comments / linked bug- or incident-scoped notes over labels/components or epic context.

| Domain | File |
|--------|------|
| Ordering / OWS / eSIM | [ordering.md](../domain-context/ordering.md) |
| Blank SIM Order Changes (Overview — new process, SIM Type Config, CO_129, scope) | [blank-sim-overview.md](../domain-context/blank-sim/blank-sim-overview.md) |
| Blank SIM — OWS Ordering (8 scenarios, MPN acquisition, NONE distributor, Oakwood Confirm MPN) | [blank-sim-ows-ordering.md](../domain-context/blank-sim/blank-sim-ows-ordering.md) |
| Blank SIM — Oakwood Order Update File (SSN delivery, activation trigger, MPN ignore rule) | [blank-sim-oakwood-file.md](../domain-context/blank-sim/blank-sim-oakwood-file.md) |
| Hybrid (Overview) | [hybrid-overview.md](../domain-context/hybrid/hybrid-overview.md) |
| Hybrid — Subscription & Account Model | [hybrid-subscription.md](../domain-context/hybrid/hybrid-subscription.md) |
| Hybrid — Tariff Change (PAYM → Hybrid) | [hybrid-tariff-change.md](../domain-context/hybrid/hybrid-tariff-change.md) |
| Hybrid — Service Orders & Topup | [hybrid-service-orders.md](../domain-context/hybrid/hybrid-service-orders.md) |
| Hybrid — Billing, Rating & Collections | [hybrid-billing.md](../domain-context/hybrid/hybrid-billing.md) |
| PAYM CCS Migration (Overview) | [ccs-paym-migration-overview.md](../domain-context/ccs-paym-migration/ccs-paym-migration-overview.md) |
| PAYM CCS Migration — Identify & Prepare (IP_01) | [ccs-paym-migration-identify-and-prepare.md](../domain-context/ccs-paym-migration/ccs-paym-migration-identify-and-prepare.md) |
| PAYM CCS Migration — CCS Preload (PL_01 + PL_02) | [ccs-paym-migration-preload.md](../domain-context/ccs-paym-migration/ccs-paym-migration-preload.md) |
| PAYM CCS Migration — Dual Provisioning (PL_03/PR_01 + PL_04) | [ccs-paym-migration-dual-provisioning.md](../domain-context/ccs-paym-migration/ccs-paym-migration-dual-provisioning.md) |
| PAYM CCS Migration — Cutover (MG_01) | [ccs-paym-migration-cutover.md](../domain-context/ccs-paym-migration/ccs-paym-migration-cutover.md) |
| PAYM CCS Migration — Post-Cutover (PM_01 + Reporting + MO_07) | [ccs-paym-migration-post-cutover.md](../domain-context/ccs-paym-migration/ccs-paym-migration-post-cutover.md) |
| PAYM CCS Migration — Rollback (RB_01 ~ RB_03) | [ccs-paym-migration-rollback.md](../domain-context/ccs-paym-migration/ccs-paym-migration-rollback.md) |
| PAYM CCS Migration — Co-Existence (OM_01 + OM_02 + PR_02) | [ccs-paym-migration-coexistence.md](../domain-context/ccs-paym-migration/ccs-paym-migration-coexistence.md) |
| PAYM CCS Change Bundle | [ccs-paym-change-bundle.md](../domain-context/ccs-paym/ccs-paym-change-bundle.md) |
| PAYM CCS Tariff Change / Upgrade | [ccs-paym-tariff-change.md](../domain-context/ccs-paym/ccs-paym-tariff-change.md) |
| PAYM CCS Barring | [ccs-paym-barring.md](../domain-context/ccs-paym/ccs-paym-barring.md) |
| PAYM CCS Deactivation | [ccs-paym-deactivation.md](../domain-context/ccs-paym/ccs-paym-deactivation.md) |
| PAYM CCS SIM Swap | [ccs-paym-sim-swap.md](../domain-context/ccs-paym/ccs-paym-sim-swap.md) |
| PAYM CCS Billing Cycle | [ccs-paym-billing-cycle.md](../domain-context/ccs-paym/ccs-paym-billing-cycle.md) |
| PAYM CCS Usage Summary | [ccs-paym-usage-summary.md](../domain-context/ccs-paym/ccs-paym-usage-summary.md) |
| PAYM CCS Subscription Activation | [ccs-paym-subscription-activation.md](../domain-context/ccs-paym/ccs-paym-subscription-activation.md) |
| PAYM CCS Safety Buffer | [ccs-paym-safety-buffer.md](../domain-context/ccs-paym/ccs-paym-safety-buffer.md) |
| PAYM CCS Payment Plan | [ccs-paym-payment-plan.md](../domain-context/ccs-paym/ccs-paym-payment-plan.md) |
| PAYM CCS Change MPN / Port In | [ccs-paym-change-mpn-port-in.md](../domain-context/ccs-paym/ccs-paym-change-mpn-port-in.md) |
| PAYM CCS Port Out / PAC Code (PAC issuance, port scheduling, deactivation on port date, cancellation) | [ccs-paym-port-out.md](../domain-context/ccs-paym/ccs-paym-port-out.md) |
| PAYM CCS Top Up | [ccs-paym-top-up.md](../domain-context/ccs-paym/ccs-paym-top-up.md) |
| PAYM CCS Balance Adjustment | [ccs-paym-balance-adjustment.md](../domain-context/ccs-paym/ccs-paym-balance-adjustment.md) |
| PAYM CCS Overview | [ccs-paym-overview.md](../domain-context/ccs-paym/ccs-paym-overview.md) |
| Credit Check / TransUnion (CHSOW-129) | [credit-check-transunion.md](../domain-context/credit-check-transunion.md) |
| Real Digital SIM Distribution (Overview) | [real-digital-overview.md](../domain-context/real-digital/real-digital-overview.md) |
| Real Digital — OWS Ordering (SIM Distributor, bypass, validations) | [real-digital-ows-ordering.md](../domain-context/real-digital/real-digital-ows-ordering.md) |
| Real Digital — sim-orders-callback API (ICCID delivery, activation, CR_17) | [real-digital-sim-order-callback.md](../domain-context/real-digital/real-digital-sim-order-callback.md) |
| Real Digital — SIM Pre-Provisioning (batch file, NC job, HUB screen) | [real-digital-pre-provisioning.md](../domain-context/real-digital/real-digital-pre-provisioning.md) |
| eSIM Discovery Services (Overview, DS distributor, Await Install Event lifecycle) | [esim-overview.md](../domain-context/esim/esim-overview.md) |
| eSIM — OWS Ordering (5 scenarios, CO_512–CO_515, IMEI acquisition, SIM type) | [esim-ordering.md](../domain-context/esim/esim-ordering.md) |
| eSIM — Dispatch APIs (device-details, dispatch-esim, EID/ICCID storage) | [esim-dispatch-apis.md](../domain-context/esim/esim-dispatch-apis.md) |
| eSIM — Notifications API & Await Install Event Task (INSTALLED, CONFIRM_FAIL) | [esim-notifications.md](../domain-context/esim/esim-notifications.md) |
| eSIM — Service Orders (Dispatch eSIM SO wizard, Cancel eSIM API, Deactivation, manual task cancel) | [esim-service-orders.md](../domain-context/esim/esim-service-orders.md) |

**Multi-domain stories:** If a story spans multiple domains, load ALL relevant domain context files before extracting scenarios.

> **When adding a new domain:** Create `domain-context/<domain>.md` following the same structure (system architecture, glossary, processing flows, channel/behavior matrices, domain-specific extraction patterns, coverage dimensions). Scope rule: domain context describes behavior only — execution steps belong in the [Test Step Library](../test-step-libraries/). Agent MUST read [Domain Context Writing Guide](domain-context-writing.md) before creating or modifying any domain context file.

---

# Part 2: Scenario Extraction Patterns

> **Note:** The matrices in domain context files define coverage dimensions — NOT one-to-one Scenario Matrix entries.
> Scenario count is determined only after applying Scenario Consolidation Rules (Part 3).

## Generic Patterns (Supplement)

> These patterns are a **thinking aid**, not a checklist of scenarios to create. Apply them only when relevant to the story and domain behavior.

### Positive (Happy Path)
- Request is accepted successfully by the system
- End-to-end workflow completes as expected
- State transitions follow the intended business lifecycle
- Response supports the next processing stage

### Negative (Error Handling)

> Do NOT assume all negative patterns apply to every story. Include only those introduced, affected, or risked by the change.

- Validation errors (missing required fields, invalid values)
- State violations (action on wrong state)
- Duplicate/conflict (existing unique field)
- Permission denied (unauthorized role)
- External dependency failure (timeout, 5xx, unavailable downstream system)
- Incomplete or inconsistent data returned by downstream systems

### Scenario Extraction Checklist

| Aspect | Positive | Negative |
|--------|----------|----------|
| Input | Valid input | Invalid / empty / boundary |
| Permission | Authorized role | Unauthorized role |
| State | Valid lifecycle state | Invalid state |
| Flow | End-to-end path | Interrupted / cancelled |
| Domain Data | Exists / consistent | Not found / deleted / inconsistent |

> **Important:** This section is not a scenario checklist. It exists to assist reasoning.
> If a pattern is not impacted by the change, do not create a scenario for it.

---

# Part 3: Scenario Consolidation Rules

**Do NOT create one scenario per AC.** Scenarios represent distinct business behaviors, not AC count. Multiple ACs may consolidate after applying the rules below.

## When to COMBINE

Combine ACs into ONE scenario when:

| Rule | Condition | Example |
|------|-----------|---------|
| Same logic, different data | Same flow + outcomes, only input values differ | AC_01 (online SIMO) + AC_02 (telesales DEVICE) → one "NEW Order — MPN Provided" scenario |
| Variation only in channel/product/customer type | Logic is identical across dimensions | online + telesales + CSA all follow Oakwood flow → one scenario, data in matrix |
| Variation only in reference data | Flow doesn't change based on config value | SIM Type Config entries with same behavior → one scenario |
| Negative scenarios using same error rule | Same validation path, different trigger data | Missing SSN + invalid SSN + distributor mismatch all trigger CO_129 → one scenario |

**Important:** Only combine when the observable system outcome is the same. If outcomes differ (state, side effects, downstream actions), split into separate scenarios.

## When to SPLIT

Split into separate scenarios when:

| Rule | Condition | Example |
|------|-----------|---------|
| Different outcome or final state | Flow branches lead to different results | Activation vs No Activation, Active vs Error |
| Distinct business rules | Each rule has its own logic | CO_129 validation vs NC Soft Reserve vs SSN retention |
| Different system interactions | One path involves a system the other doesn't | Oakwood flow vs no-Oakwood (instore), DispatchESIM vs no DispatchESIM |

**Split decision priority (highest first):**
1. Different final outcome or system state
2. Different business rules
3. Different system interactions

## Consolidation Priority

1. **Group by core logic** — what business rule is being tested
2. **Separate by system behavior** — different system interactions = different scenarios
3. **Represent data variation in matrix columns** — not in additional scenarios

## Example (ordering story with MPN + SSN logic changes)

**Bad (1 AC = 1 scenario):**
```
Scenario 1: AC_01 – Online SIMO NEW
Scenario 2: AC_02 – Telesales DEVICE NEW
Scenario 3: AC_07 – Online SIMO NEW with SSN missing
Scenario 4: AC_08 – Telesales DEVICE NEW with error
```

**Good (consolidated by logic):**
```
Scenario 1: NEW Order – MPN Provided (Online, Telesales, CSA)   // CORE happy path
Scenario 2: NEW Order – MPN Not Provided (NC Soft Reserve)      // CORE branching logic
Scenario 3: NEW Order – Instore (MPN + SSN Required)            // CORE channel rule
Scenario 4: Validation Rules – Missing/Invalid SSN (CO_129)     // CORE validation
```

**Explanation:** Channels and order types are treated as data variations (matrix columns), not distinct scenarios, because the core system behavior is unchanged.

## Scenario Count Expectation

For a typical domain-scoped story:
- Simple logic change: **2–4** scenarios
- Medium complexity (channel + MPN/SIM variation): **4–6** scenarios
- High complexity (eSIM, Install Event, Migration): **6–8** scenarios

If scenarios exceed this range, re-check consolidation rules before proceeding.

## Scenario Naming Rule

Prefer names that describe: `<Order Type / Flow> – <Core Logic>`

Represent channel/product details in matrix columns, not in the scenario name.

- **Good:** `NEW Order – MPN Provided`, `Validation Rules – CO_129`
- **Bad:** `NEW Online SIMO – MPN Provided`, `AC_01 – Telesales DEVICE NEW`

## Consolidation Sanity Check

Before finalizing scenarios, verify:
- Each scenario maps to at least one distinct business rule
- No scenario exists solely to mirror an individual AC
- Removing any single scenario would reduce meaningful coverage

---

# Part 4: Coverage Verification

**Purpose:** Verify that all relevant coverage dimensions are represented by at least one Scenario Matrix entry and at least one test case.
This section is for **verification and visibility** — it must **not** be used to design new scenarios.

## Domain-Specific Coverage Dimensions

Refer to the loaded domain context file for domain-specific coverage checklists (e.g., [ordering.md](../domain-context/ordering.md) has Order Type, Channel, SIM Config, MPN, Stock, eSIM dimensions).

## Generic Coverage Dimensions

- [ ] **Happy Path** — main success scenario
- [ ] **Negative Path** — error/blocked scenarios
- [ ] **Edge Cases** — boundary conditions
- [ ] **Regression** — existing functionality still works (re-validated via existing scenarios)

## How to Use

### Step 1: Identify applicable dimensions from requirement
Not all dimensions apply to every story. Select relevant ones.

### Step 2: Create coverage matrix

> Multiple coverage rows may map to the same scenario or test case.

> **Note:** This table is for coverage visibility only. Multiple rows mapping to the same scenario or test case are expected.

```markdown
| Dimension | Value | Scenario | Test Case |
|-----------|-------|----------|-----------|
| Order Type | NEW - New | Online SIMO | TC-01 |
| Order Type | NEW - Existing | Telesales DEVICE | TC-01 |
| Channel | instore | MPN + SSN required | TC-02 |
| SIM Config | No SIM element | UPGRADE, SSN retained | TC-03 |
| Negative | Missing MPN (instore) | Validation error | TC-02 |
```

### Step 3: Verify no gaps
- Every row should map to a test case
- If a dimension value has no test case → missing coverage

Optional sanity check (reverse direction):
- If a test case cannot be mapped to any meaningful coverage dimension, question its necessity.

## Quick Checklist

Before writing test cases, confirm:

- [ ] Domain-specific coverage dimensions have been reviewed (from the loaded domain context file)
- [ ] At least one happy-path scenario exists
- [ ] Relevant negative/error paths are represented (where applicable)
- [ ] Key edge cases have been considered (included or explicitly excluded)
- [ ] Regression impact has been assessed using existing scenarios
