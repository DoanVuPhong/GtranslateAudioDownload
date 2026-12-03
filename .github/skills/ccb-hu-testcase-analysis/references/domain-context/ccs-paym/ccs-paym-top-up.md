# Domain Context — CCS PAYM Top Up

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

CCS PAYM Top Up is the domain responsible for processing monetary top-up additions to Pay Monthly subscriptions within the Convergent Charging System (CCS).

Top ups add a monetary credit to a subscription's balance. The domain replaces the legacy OCS Recharge mechanism with a CCS-native top-up operation. Two entry channels exist: external payment requests (SCWS) and the Financial Transaction Wizard (agent-initiated via CARE).

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| SCWS | Self-Care Web Service — receives maintainPayment requests triggering top-ups |
| CARE | Customer management portal — Financial Transaction Wizard for agent-initiated top-ups |
| HUBVB | Orchestration engine — manages Adhoc Payment SO lifecycle and CCS top-up operation |
| CCS (Matrixx) | Convergent Charging System — receives and applies the top-up credit |
| Billing-Partner API | CCS-facing interface — top-up operation |

### Top-Up Configuration

| Attribute | Source |
|-----------|--------|
| Catalogue Item ID | Product Segment Configuration (OF_10) — PayMonthly, TopUp |
| Catalogue Item Type | Product Segment Configuration (OF_10) — PayMonthly, TopUp |
| Balance Template ID | Balance Configuration (OF_13) |

### Top-Up Attributes

| Attribute | Description |
|-----------|-------------|
| Subscription ID | CCS subscription identifier (TMSN format) |
| Top-Up Amount | Monetary value in Pounds (nn.nn) |
| External Transaction ID | HUB Service Order ID — used for reconciliation |
| Transaction Time | Timestamp of the top-up operation |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| CCS top-up replaces OCS Recharge for CCS PAYM subscriptions | The legacy mechanism is not used for CCS subscriptions |
| Both SCWS and CARE wizard produce the same Adhoc Payment SO | The underlying domain processing is identical regardless of channel |
| Top-up amount is expressed in Pounds | The CCS top-up operation expects a monetary value, not units |
| No automatic retry on failure | Top-up failures are not retried automatically — agent must re-trigger |
| External transaction ID links the top-up to the HUB Service Order | Used for reconciliation between HUB and CCS |

---

## 4. Domain State Model

### Adhoc Payment SO Lifecycle

| State | Description |
|-------|-------------|
| Created | SO exists; top-up not yet sent to CCS |
| Completed | CCS top-up applied successfully |
| Failed | CCS top-up failed — terminal state |

**State transitions:**
- Created → Completed: CCS top-up operation succeeds
- Created → Failed: CCS top-up operation fails

---

## 5. Domain Interaction Flow (Conceptual)

```
Top-up request received (SCWS maintainPayment or CARE wizard)
        |
        v
Adhoc Payment SO created
        |
        v
Provisioning system determination
        |
        +-- [CCS PAYM subscription?]
        |     NO:  Legacy OCS Recharge (outside this domain)
        |     YES: Proceed with CCS top-up
        |
        v
CCS top-up operation:
  - Subscription ID (TMSN format)
  - Catalogue Item ID and Type from OF_10 configuration
  - Balance Template ID from OF_13 configuration
  - Top-up amount in Pounds
  - External Transaction ID = HUB Service Order ID
  - Transaction timestamp
        |
        v
Adhoc Payment SO: Completed
```

---

## 6. Domain Decision Rules

### Routing

- WHEN the subscription is CCS PAYM, the system uses the CCS top-up operation instead of OCS Recharge.
- WHEN the subscription is OCS, the legacy OCS Recharge mechanism applies.

### Configuration Lookup

- WHEN a top-up is initiated, the Catalogue Item ID and Type are read from the Product Segment Configuration (OF_10) for Pay Monthly / TopUp.
- WHEN a top-up is initiated, the Balance Template ID is read from the Balance Configuration (OF_13).

### Error Handling

- WHEN the CCS top-up operation fails, the SO transitions to Failed.
- No automatic retry is attempted.
- The agent can re-trigger the top-up by creating a new Apply Financial Transaction SO.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| CCS top-up operation fails | Adhoc Payment SO transitions to Failed — no automatic retry |
| Subscription is not CCS PAYM | CCS top-up not applicable — routed to legacy flow |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Top Up | Monetary credit addition to a subscription's balance |
| Adhoc Payment SO | Service Order created for a top-up operation |
| OCS Recharge | Legacy top-up mechanism — replaced by CCS top-up for CCS PAYM subscriptions |
| Financial Transaction Wizard | CARE agent interface for initiating top-ups |
| maintainPayment | SCWS request that triggers a top-up |
| Catalogue Item ID / Type | Product configuration identifiers read from OF_10 — identifies the top-up product in CCS |
| Balance Template ID | Balance configuration identifier read from OF_13 — identifies the target balance in CCS |
| External Transaction ID | HUB Service Order ID embedded in the CCS request for reconciliation |
