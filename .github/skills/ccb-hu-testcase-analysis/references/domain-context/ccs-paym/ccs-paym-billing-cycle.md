# Domain Context — CCS PAYM Billing Cycle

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

CCS PAYM Billing Cycle is the domain responsible for processing billing cycle changes on Pay Monthly subscriptions within the Convergent Charging System (CCS).

A billing cycle change modifies the day of the month on which the subscription's billing cycle resets. The domain manages the CCS account-level billing cycle update, handles cancellation of pending changes, and addresses the interaction between billing cycle changes and new subscription activation on the same account.

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| CARE | Customer management portal — CSR initiates billing cycle change |
| HUBVB | Orchestration engine — manages Bill Cycle SO lifecycle and CCS API interaction |
| CCS (Matrixx) | Convergent Charging System — stores billing cycle configuration at the account level |
| Billing-Partner API | CCS-facing interface — billing-cycle update operation |

### Billing Cycle Configuration

| Attribute | Value / Description |
|-----------|-------------------|
| billingCycleId | 200 (Monthly — the only cycle type for PAYM) |
| billCycleDayOfMonth | The day of the month the billing cycle resets. Valid values: 2, 9, 14, 16, 23 |

The billing cycle is an account-level attribute. All subscriptions under the same CCS account share the same billing cycle configuration.

### Valid Bill Cycle Days

| Day | Description |
|-----|-------------|
| 2 | 2nd of the month |
| 9 | 9th of the month |
| 14 | 14th of the month |
| 16 | 16th of the month |
| 23 | 23rd of the month |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| billingCycleId is always 200 (Monthly) for PAYM subscriptions | No other cycle types exist for Pay Monthly |
| billCycleDayOfMonth must be one of the five valid values (2, 9, 14, 16, 23) | The system rejects any day value outside this set |
| Billing cycle is an account-level attribute | Changing the billing cycle affects all subscriptions under the same CCS account |
| Cancellation of a billing cycle change restores the original bill cycle day | The previous billCycleDayOfMonth is reinstated |

---

## 4. Domain State Model

### Bill Cycle SO Lifecycle

| State | Description |
|-------|-------------|
| Created | SO exists; billing cycle update not started |
| Pending | Billing cycle change request sent to CCS — awaiting next cycle for activation |
| Completed | CCS billing cycle updated successfully |
| Cancelled | Billing cycle change reverted to original — before the new cycle took effect |
| Failed | CCS billing cycle update failed — terminal state |

**State transitions:**
- Created → Pending: billing cycle change request submitted to CCS
- Pending → Completed: new billing cycle takes effect at the next cycle boundary
- Pending → Cancelled: cancellation request reverts to original bill cycle day
- Created → Failed: CCS rejects the billing cycle change

### Account Billing Cycle State

| State | Description |
|-------|-------------|
| Current | Active billing cycle day — determines when the cycle resets |
| Pending Change | New billing cycle day requested — not yet effective |

**Transitions:**
- Current → Pending Change: billing cycle change SO submitted
- Pending Change → Current (new day): cycle boundary reached — new day takes effect
- Pending Change → Current (original day): cancellation restores original

---

## 5. Domain Interaction Flow (Conceptual)

### Billing Cycle Change

```
Billing cycle change request received
        |
        v
Bill Cycle SO created
        |
        v
CCS billing-cycle update: set new billCycleDayOfMonth
  - billingCycleId: 200 (Monthly)
  - New billCycleDayOfMonth from request
  - Applied at the account level
        |
        v
Bill Cycle SO: Pending (awaiting next cycle boundary)
        |
        v
Next billing cycle boundary reached
        |
        v
New billing cycle day takes effect
        |
        v
Bill Cycle SO: Completed
```

### Cancel Billing Cycle Change

```
Cancel billing cycle request received
        |
        v
CCS billing-cycle update: revert to original billCycleDayOfMonth
  - Original day value restored
        |
        v
Bill Cycle SO: Cancelled
Account reverts to previous billing cycle day
```

### New Subscription During Pending Bill Cycle Change

```
New subscription activation on existing account
        |
        +-- [Pending bill cycle change exists on account?]
        |
        |  YES: Additional billing-cycle update required for new subscription
        |       System sends a separate billing-cycle call for the new subscription
        |       This ensures the new subscription aligns with the pending cycle change
        |
        |  NO:  Standard activation — no additional billing-cycle call needed
```

---

## 6. Domain Decision Rules

### Change Rules

- WHEN a billing cycle change is requested, the system sends a billing-cycle update to CCS at the account level.
- WHEN the new billCycleDayOfMonth is submitted, it takes effect at the next billing cycle boundary.
- WHEN the new day is not one of the five valid values (2, 9, 14, 16, 23), the system rejects the request.

### Cancellation Rules

- WHEN a cancellation is requested before the new billing cycle takes effect, the system reverts to the original billCycleDayOfMonth.
- WHEN cancellation is requested after the new cycle has already taken effect, the cancellation cannot reverse the change (it would require a new change request).

### New Subscription Interaction

- WHEN a new subscription is activated on an account that has a pending billing cycle change, the system sends an additional billing-cycle call specifically for the new subscription.
- WHEN a new subscription is activated on an account with no pending billing cycle change, no additional billing-cycle call is needed — the subscription inherits the account's current cycle configuration.
- The additional billing-cycle call for the new subscription only applies to the newly added subscription — existing subscriptions on the account are unaffected.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| CCS rejects the billing-cycle update (invalid day value) | Bill Cycle SO transitions to Failed |
| CCS account does not exist for the given account ID | Bill Cycle SO transitions to Failed |
| Cancel requested after new cycle already took effect | Cancellation not possible — new change request required |
| Additional billing-cycle call for new subscription fails | New subscription activation may complete but billing cycle alignment may be inconsistent |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Bill Cycle SO | Service Order created for a billing cycle change operation |
| billingCycleId | CCS identifier for the billing cycle type — always 200 (Monthly) for PAYM |
| billCycleDayOfMonth | The day of the month the billing cycle resets — valid values: 2, 9, 14, 16, 23 |
| Billing Cycle Boundary | The point in time when one billing cycle ends and the next begins — determined by billCycleDayOfMonth |
| Account-Level Attribute | Billing cycle configuration is shared across all subscriptions under the same CCS account |
| Pending Bill Cycle Change | A billing cycle change has been requested but not yet taken effect at the next boundary |
