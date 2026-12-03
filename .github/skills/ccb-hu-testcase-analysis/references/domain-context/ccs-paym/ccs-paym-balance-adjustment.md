# Domain Context — CCS PAYM Balance Adjustment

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

CCS PAYM Balance Adjustment is the domain responsible for retrieving and manually adjusting allowance balances on Pay Monthly subscriptions within the Convergent Charging System (CCS).

Balance adjustment is a two-step process: first retrieve the current balances (voice, text, data, and top-up), then apply individual adjustments to each changed allowance. The domain replaces the legacy OCS balance query and update mechanisms with CCS-native operations. Adjustments are agent-initiated through the Balance Adjustment Wizard in CARE.

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| CARE | Customer management portal — Balance Adjustment Wizard for agent-initiated adjustments |
| HUBVB | Orchestration engine — manages Balance Adjustment SO lifecycle, retrieves and updates balances |
| CCS (Matrixx) | Convergent Charging System — authoritative source of balance data; receives adjustment operations |
| Billing-Partner API | CCS-facing interface — balance retrieval and balance update operations |

### Adjustable Balance Types

| Balance Type | Unit | Description |
|-------------|------|-------------|
| Voice | Minutes | Voice allowance — displayed in minutes (not seconds) for CCS |
| Text | Items | Text message allowance |
| Data | KB (CCS) / MB (HUB) | Data allowance — unit conversion applies (see overview.md) |
| Top-Up | Pounds (£) | Monetary top-up balance |

### Adjustment Direction

| Direction | Condition | Description |
|-----------|-----------|-------------|
| Credit | New value > Current value | Increases the allowance |
| Debit | New value < Current value | Decreases the allowance |
| Skip | New value = Current value | No adjustment needed — unchanged allowance is not sent |

### Display Differences for CCS Subscriptions

For CCS subscriptions, the Balance Adjustment display differs from OCS:

| Aspect | CCS Behavior | OCS Behavior |
|--------|-------------|-------------|
| Allowance Identity | CCS Catalogue Item Type with (Voice)/(Text)/(Data) suffix | Offering Name |
| Resource Identifier | CCS Resource ID | Free Unit Instance ID |
| Voice Unit | Minutes | Seconds |
| Offering Name | Not displayed | Displayed |
| Balance Serial Number | Not present | OCS Balance Adjustment Serial |
| Top-Up Instance ID | Not present | Balance Instance ID |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Balance retrieval must precede balance adjustment | Current values must be known before adjustments can be applied |
| Up to 4 adjustment operations per Balance Adjustment SO | One per adjustable balance type (voice, text, data, top-up) |
| Unchanged allowances are not sent to CCS | Only balances where the new value differs from the current value are adjusted |
| Adjustment amount is always a positive (absolute) value | The direction (credit/debit) determines the operation — the amount itself is unsigned |
| Voice values are in minutes for CCS (not seconds) | Different from OCS which uses seconds |
| Data values require unit conversion between HUB (MB) and CCS (KB) | See data unit conversion rules in overview.md |
| Balance retrieval replaces the legacy OCS query mechanism | CCS subscriptions use the selected-balances service instead of OCS QueryFreeUnit/QueryBalance |

---

## 4. Domain State Model

### Balance Adjustment SO Lifecycle

| State | Description |
|-------|-------------|
| Created | SO exists; balance retrieval or adjustment not started |
| Retrieval Complete | Current balances retrieved — agent reviewing and entering new values |
| In Progress | Individual adjustment operations being sent to CCS |
| Completed | All requested adjustments applied successfully |
| Failed | One or more adjustment operations failed — per-allowance status visible |

**State transitions:**
- Created → Retrieval Complete: balance retrieval succeeds
- Created → Failed: balance retrieval fails entirely
- Retrieval Complete → In Progress: agent submits new values
- In Progress → Completed: all adjustments succeed
- In Progress → Failed: one or more adjustments fail

### Balance Retrieval State

For each balance type:

| State | Description |
|-------|-------------|
| Retrieved | Balance data available — eligible for adjustment |
| Unavailable | Balance retrieval failed for this type — excluded from display but other types still shown |

---

## 5. Domain Interaction Flow (Conceptual)

### Step 1 — Balance Retrieval

```
Balance Adjustment Wizard opened for CCS PAYM subscription
        |
        v
Balance retrieval from CCS:
  - Tariff allowances: Voice, Text, Data (product-specific balances)
  - Top-Up balance (shared balance)
        |
        v
For each successfully retrieved balance:
  - Current value displayed to agent
  - CCS Catalogue Item Type with (Voice)/(Text)/(Data) suffix shown
  - CCS Resource ID shown as identifier
        |
        +-- [Any balance retrieval fails?]
        |     YES: Omit that balance type — show remaining types
        |     NO:  All balance types displayed
        |
        v
Agent reviews current values and enters new values
```

### Step 2 — Balance Adjustment

```
Agent submits new values
        |
        v
For each balance type where new value ≠ current value:
        |
        v
Determine adjustment direction:
  - New value > Current → Credit
  - New value < Current → Debit
        |
        v
Calculate adjustment amount:
  - |Current value − New value| (absolute difference)
  - Data: converted to KB for CCS
  - Voice: in minutes
  - Text: in items
  - Top-Up: in Pounds
        |
        v
Send adjustment to CCS (up to 4 separate operations)
        |
        v
Per-allowance status returned
  - Each adjustment may succeed or fail independently
        |
        v
Balance Adjustment SO: Completed (or Failed if any adjustment fails)
```

---

## 6. Domain Decision Rules

### Balance Retrieval

- WHEN a Balance Adjustment is initiated for a CCS PAYM subscription, the system retrieves tariff allowance balances (voice, text, data) as product-specific balances and the top-up balance as a shared balance.
- WHEN a balance type fails to be retrieved, that type is omitted from the display — other successfully retrieved types are still shown.

### Adjustment Calculation

- WHEN the new value is greater than the current value, the adjustment is a Credit operation.
- WHEN the new value is less than the current value, the adjustment is a Debit operation.
- WHEN the new value equals the current value, no adjustment is sent for that balance type.
- The adjustment amount is always the absolute difference between the current and new values.

### Unit Handling

- WHEN adjusting voice balance, the amount is expressed in minutes.
- WHEN adjusting data balance, the amount is converted from MB (HUB) to KB (CCS) before sending.
- WHEN adjusting text balance, the amount is expressed in items.
- WHEN adjusting top-up balance, the amount is expressed in Pounds.

### Error Handling

- WHEN an individual adjustment fails, that allowance type is marked as failed — other adjustments may still succeed.
- No automatic retry is attempted for failed adjustments.
- The confirmation screen shows per-allowance update status.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| Balance retrieval fails entirely | Balance Adjustment cannot proceed — SO transitions to Failed |
| Individual balance type retrieval fails | That type is omitted from display — other types still adjustable |
| Individual adjustment operation fails | That allowance marked as failed — confirmation shows per-type status |
| All adjustment operations fail | Balance Adjustment SO transitions to Failed |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Balance Adjustment | Manual correction of allowance values by an agent — voice, text, data, and top-up |
| Balance Adjustment SO | Service Order created for a balance adjustment operation |
| Balance Adjustment Wizard | CARE agent interface for retrieving and adjusting subscription balances |
| Credit | Adjustment direction: increases the allowance (new value > current) |
| Debit | Adjustment direction: decreases the allowance (new value < current) |
| Resource ID | CCS identifier for a specific balance instance on a subscription — replaces OCS Free Unit Instance ID |
| Catalogue Item Type (with suffix) | Display format for CCS balance identity — e.g., `paym_allowances (Voice)` |
| Product-Specific Balance | Balance tied to a CatalogueItemType — used for tariff allowances |
| Shared Balance | Balance not tied to a specific product — used for top-up |
| Selected-Balances | CCS balance query operation — replaces OCS QueryFreeUnit/QueryBalance for CCS subscriptions |
| Subscription Balances | CCS balance adjustment operation — applies individual credit/debit changes |
