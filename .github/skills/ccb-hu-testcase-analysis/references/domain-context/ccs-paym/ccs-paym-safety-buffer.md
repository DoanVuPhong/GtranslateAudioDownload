# Domain Context — CCS PAYM Safety Buffer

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

CCS PAYM Safety Buffer is the domain responsible for managing consumption limit changes — Safety Buffer (SB) and High Usage Limit (HUL) — on Pay Monthly subscriptions within the Convergent Charging System (CCS).

Consumption limits govern how much a customer can spend beyond their included allowances before services are restricted. The domain supports five distinct change scenarios based on timing (next bill date, immediate, temporary, freeze), handles transitions between SB and HUL product types, and manages cancellation of pending changes. A freeze operation queries the current balance to lock the consumption limit at the amount already used.

Two entry channels exist: external MaintainBundle requests (self-service) and the Change Bundle Wizard (agent-initiated via CARE).

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| SCWS | Self-Care Web Service — receives MaintainBundle requests for SB/HUL changes |
| CARE | Customer management portal — Change Bundle Wizard for agent-initiated SB/HUL changes |
| HUBVB | Orchestration engine — manages Change Bundle SO lifecycle, applies credit limit updates |
| CCS (Matrixx) | Convergent Charging System — stores SB and HUL values as permanent and temporary amounts |
| Billing-Partner API | CCS-facing interface — credit-limits update and selected-balances query operations |

### Consumption Limit Structure

CCS maintains four consumption limit values for each subscription:

| Value | Scope | Description |
|-------|-------|-------------|
| SB Permanent | Persists across bill cycles | Safety Buffer amount that applies every billing cycle until changed |
| SB Temporary | Current cycle only | Overrides SB Permanent for the current billing cycle; CCS does not carry this forward |
| HUL Permanent | Persists across bill cycles | High Usage Limit amount that applies every billing cycle until changed |
| HUL Temporary | Current cycle only | Overrides HUL Permanent for the current billing cycle; CCS does not carry this forward |

A subscription has either an SB product or an HUL product active — never both simultaneously. The unused limit type is set to the system default value (Consumption Limit Ceiling).

### Effective Date Types

| Effective Date | Meaning |
|----------------|---------|
| NEXTBILLDATE (NBD) | Change takes effect at the start of the next billing cycle |
| IMMEDIATE (IMME) | Change takes effect immediately and persists across cycles |
| TEMPORARY (TEMP) | Change applies to the current billing cycle only |
| FREEZE (FREEZESB) | Lock the consumption limit at the amount already consumed |

### System Default Value

When a consumption limit value is not applicable or should be disabled, it is set to the Consumption Limit Ceiling — a system-level default that effectively means "unlimited" or "not constrained by this limit."

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| A subscription has either an SB product or an HUL product — not both | Changing from SB to HUL (or vice versa) is a legitimate transition, but both cannot be active simultaneously |
| Permanent values take effect immediately in CCS | CCS does not have a concept of "deferred permanent" — NEXTBILLDATE timing is achieved by setting temporary values to maintain current behavior until the next cycle |
| Temporary values are automatically cleared by CCS at the next billing cycle boundary | CCS does not carry temporary values forward — they revert to permanent values |
| The system default value disables a consumption limit | Setting a limit to the Consumption Limit Ceiling means that limit is not active |
| Safety Buffer is provisioned via credit-limits, not via Get Offer/Post Offer | SB/HUL changes use a separate domain flow from bundle changes |
| Freeze operation requires a balance query before credit-limits update | The current consumption must be known before it can be locked |
| MaintainBundle requests must contain an Add/Remove pair for SB changes | A SB change is modelled as removing the old product and adding the new product |
| Both entry channels (SCWS and CARE wizard) produce the same Change Bundle SO | The underlying domain processing is identical regardless of channel |

---

## 4. Domain State Model

### Change Bundle SO Lifecycle (SB/HUL)

| State | Description |
|-------|-------------|
| Created | SO exists; credit-limits update not started |
| Provision Wait | NBD change applied — temporary values maintain current behavior until next cycle |
| Completed | Credit-limits update successful |
| Provision Rejected | Credit-limits update failed — terminal state |
| Cancelled | Pending NBD change reverted — original values restored |

**State transitions:**
- Created → Completed: IMMEDIATE, TEMPORARY, or FREEZE change succeeds
- Created → Provision Wait: NEXTBILLDATE change — temporary values set to maintain current limits
- Provision Wait → Completed: next billing cycle boundary reached — permanent values take effect
- Provision Wait → Cancelled: agent or contention rules cancel the pending SO
- Created → Provision Rejected: credit-limits update fails

### Consumption Limit State

| State | Description |
|-------|-------------|
| Normal (SB active) | Safety Buffer product active; HUL set to system default |
| Normal (HUL active) | High Usage Limit product active; SB set to system default |
| Frozen | Temporary value locked to amount already consumed; permanent value unchanged |
| Pending NBD Change | Permanent value reflects new product; temporary value maintains current behavior until next cycle |

---

## 5. Domain Interaction Flow (Conceptual)

### Standard SB/HUL Change

```
Change request received (SCWS MaintainBundle or CARE Wizard)
        |
        v
Change Bundle SO created
        |
        +-- [Effective date type?]
        |
        |  NEXTBILLDATE:
        |    Permanent values set to new product amounts
        |    Temporary values set to current product amounts
        |      (maintains current behavior until next cycle)
        |    SO enters Provision Wait
        |    [Can be cancelled before next cycle]
        |
        |  IMMEDIATE:
        |    Permanent values set to new product amounts
        |    All other values set to system default
        |      (immediate effect, no temporary override)
        |    SO: Completed
        |
        |  TEMPORARY:
        |    Temporary values set to new product amounts
        |    Permanent values unchanged (not reset)
        |      (reverts automatically at next cycle)
        |    SO: Completed
        |
        |  FREEZE:
        |    Balance query: retrieve current consumption
        |    Temporary SB value set to amount already consumed
        |    Temporary HUL value set to system default
        |    Permanent values unchanged (not reset)
        |    SO: Completed
        |
        v
Credit-limits update sent to CCS
        |
        v
CCS applies consumption limit values
```

### SB ↔ HUL Product Transition

```
SB product being replaced by HUL product (or vice versa)
        |
        v
New product type determines which limit receives the value
Old product type's limit set to system default
        |
        +-- [SB → HUL]: SB values = system default; HUL values = new product amount
        +-- [HUL → SB]: HUL values = system default; SB values = new product amount
```

### Cancellation of Pending NBD Change

```
Cancel request received (SO in Provision Wait)
        |
        v
Permanent values restored to removed product amounts
All temporary values set to system default
  (ensures temporary overrides are cleared)
        |
        v
Credit-limits update sent to CCS
        |
        v
SO: Cancelled
```

### Freeze Operation

```
Freeze request received (actionType = FREEZESB)
        |
        v
Balance query: retrieve current HUL/SB balance from CCS
  - Shared balance type (not product-specific)
  - Returns the amount of consumption limit already used
        |
        v
Amount consumed extracted from balance response
  - If the value is negative, the domain uses the absolute value
        |
        v
Credit-limits update:
  - Temporary SB value = amount consumed (absolute value)
  - Temporary HUL value = system default
  - Permanent values: unchanged
        |
        v
SO: Completed
Subscription state: Frozen
```

---

## 6. Domain Decision Rules

### Scenario 1 — NEXTBILLDATE (No Frozen SB)

- WHEN a NEXTBILLDATE change is requested and the subscription does not have a frozen Safety Buffer:
  - The permanent value for the new product type is set to the new product amount.
  - The permanent value for the other product type is set to the system default.
  - The temporary value for the old product type is set to the current (old) product amount.
  - The temporary value for the other product type is set to the system default.

### Scenario 2 — NEXTBILLDATE (With Frozen SB)

- WHEN a NEXTBILLDATE change is requested and the subscription has a frozen Safety Buffer:
  - Same permanent values as Scenario 1.
  - The temporary values use the frozen current value instead of the original product amount.

### Scenario 3 — IMMEDIATE

- WHEN an IMMEDIATE change is requested:
  - The permanent value for the new product type is set to the new product amount.
  - All other values (other permanent + both temporary) are set to the system default.

### Scenario 4 — TEMPORARY (Current Cycle Only)

- WHEN a TEMPORARY change is requested:
  - The temporary value for the new product type is set to the new product amount.
  - The temporary value for the other product type is set to the system default.
  - Permanent values are not modified — they remain as they are in CCS.

### Scenario 5 — FREEZE

- WHEN a FREEZE request is received:
  - The domain queries CCS to determine the amount of consumption limit already used.
  - The temporary SB value is set to the amount consumed (absolute value if negative).
  - The temporary HUL value is set to the system default.
  - Permanent values are not modified.

### Cancellation Rules

- WHEN a pending NBD change (Scenario 1 or 2) is cancelled:
  - The permanent value is restored to the removed product's original amount.
  - The permanent value for the other product type is set to the system default.
  - Both temporary values are set to the system default (clearing any temporary overrides).
- WHEN the effective date is IMMEDIATE, TEMPORARY, or FREEZE, cancellation is not possible — the change takes effect immediately.

### Error Handling

- WHEN the credit-limits update fails, the SO transitions to Provision Rejected.
- No automatic retry is attempted for credit-limits failures.
- An agent can manually retry the SO from its last failed step.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| Credit-limits update fails | Change Bundle SO transitions to Provision Rejected |
| Balance query fails during freeze operation | Freeze cannot proceed — SO transitions to Provision Rejected |
| Balance response returns non-success status for the monetary balance | Freeze fails — the consumed amount cannot be determined |
| Cancel requested for non-NBD change | Not applicable — IMMEDIATE/TEMP/FREEZE changes cannot be cancelled |
| Cancel requested after NBD cycle boundary passed | Not applicable — change already took effect |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Safety Buffer (SB) | Consumption limit product type — customer spend allowance before service restriction |
| High Usage Limit (HUL) | Consumption limit product type — maximum spend threshold before restriction |
| Consumption Limit Ceiling | System-level default value — setting a limit to this value effectively disables it |
| Permanent Amount | Consumption limit value that persists across billing cycles until explicitly changed |
| Temporary Amount | Consumption limit value that applies only to the current billing cycle — cleared by CCS at cycle boundary |
| Frozen Safety Buffer | State where the temporary SB value is locked to the amount already consumed — prevents further charging |
| NEXTBILLDATE (NBD) | Effective date type: change applies at the start of the next billing cycle; achieved by setting permanent to new value and temporary to current value |
| IMMEDIATE | Effective date type: change takes effect immediately; all other values set to system default |
| TEMPORARY | Effective date type: change applies to the current cycle only via temporary values; permanent unchanged |
| FREEZE (FREEZESB) | Effective date type: locks consumption at the amount already used by setting temporary to consumed amount |
| Credit-Limits | CCS operation that sets SB and HUL permanent/temporary values for a subscription |
| Change Bundle SO | Service Order created for consumption limit changes — same SO type as bundle changes |
| MaintainBundle | External request format for SB/HUL changes via SCWS |
| Change Bundle Wizard | CARE agent interface for SB/HUL changes |
| Service Order Contention | Automatic cancellation mechanism applied when a new SO conflicts with a pending SO |
