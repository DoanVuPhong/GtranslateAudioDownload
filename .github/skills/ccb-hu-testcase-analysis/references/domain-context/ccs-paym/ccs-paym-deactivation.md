# Domain Context — CCS PAYM Deactivation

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

CCS PAYM Deactivation is the domain responsible for terminating Pay Monthly subscriptions on the Convergent Charging System (CCS). Deactivation removes the subscription from CCS, settles outstanding usage charges, and deprovisions the service on Netcracker.

The domain handles four deactivation reasons, each with distinct timing and processing rules. A critical ordering constraint governs the sequence: CCS subscription deletion must complete before Netcracker service deletion. The domain also calculates final usage charges from CCS balance data to determine any outstanding amounts.

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| CARE | Customer management portal — CSR initiates deactivation |
| HUBVB | Orchestration engine — manages Deactivation SO lifecycle and sequences CCS and NC operations |
| CCS (Matrixx) | Convergent Charging System — holds subscription, allowance, and balance state; must be deleted first |
| Netcracker (NC) | Network management — deprovisions the service; deleted after CCS |
| Billing-Partner API | CCS-facing interface — subscription deletion and balance queries |
| Offer Manager (OM) | Manages product offerings — SoftDeleteSubscriber is NOT called for CCS PAYM subscriptions |

### Deactivation Reasons

| Reason | Timing | Gap Period |
|--------|--------|------------|
| Regular Deactivation | Deferred by Y days from request | Y days gap applies |
| Immediate Deactivation (Fraud) | Immediate upon request | No gap period |
| Immediate Deactivation (Debt) | Immediate upon request | No gap period |
| Port-Out Deactivation | Immediate upon request | No gap period |

The Y-day gap period is a configurable business parameter that allows for customer retention attempts before the deactivation is finalised. Only Regular Deactivation uses this gap.

### Usage Charge Calculation

When deactivation occurs, the system retrieves the subscription's current balance from CCS to determine outstanding usage amounts. The balance response expresses remaining allowance as a negative value; the amount consumed is derived as the difference between total allowance and remaining allowance. If the balance query fails, deactivation still proceeds and usage charge calculation is best-effort. For the full balance calculation model, see [ccs-paym-usage-summary.md](ccs-paym-usage-summary.md).

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| CCS subscription deletion must complete before NC service deletion | Ordering constraint — CCS is deleted first, then NC |
| OM SoftDeleteSubscriber is NOT called for CCS PAYM subscriptions | This OM operation only applies to Hybrid and Essentials subscriptions — CCS PAYM bypasses it |
| Only Regular Deactivation has a Y-day gap period | Fraud, Debt, and Port-Out deactivations are always immediate |
| Usage charges are calculated from CCS balance data, not OCS queryFreeUnit | For CCS PAYM subscriptions, the balance query replaces the legacy OCS mechanism |
| Deactivation proceeds regardless of active treatment bars | A barred subscription can still be deactivated |
| All four deactivation reasons produce a Deactivation SO | The same SO lifecycle applies — only timing differs |

---

## 4. Domain State Model

### Deactivation SO Lifecycle

| State | Description |
|-------|-------------|
| Created | SO exists; deactivation processing not started |
| Pending (Regular only) | Y-day gap period active — deactivation deferred |
| In Progress | CCS and NC deletion operations underway |
| Completed | CCS and NC deletion successful — subscription terminated |
| Cancelled | Deactivation cancelled during pending period (Regular only) |
| Failed | CCS or NC deletion failed — terminal state |

**State transitions:**
- Created → Pending: Regular Deactivation — gap period begins
- Created → In Progress: Immediate deactivation (Fraud/Debt/Port-Out)
- Pending → In Progress: Gap period expires — deactivation proceeds
- Pending → Cancelled: Deactivation cancelled during gap period
- In Progress → Completed: CCS deletion and NC deletion both succeed
- In Progress → Failed: CCS or NC deletion fails

### Subscription State

| State | Description |
|-------|-------------|
| Active | Subscription operational on CCS |
| Deactivation Pending | Regular Deactivation requested — in Y-day gap period |
| Deactivated | Subscription terminated — removed from CCS and NC |

**Transitions:**
- Active → Deactivation Pending: Regular Deactivation requested
- Active → Deactivated: Immediate deactivation completes
- Deactivation Pending → Active: Deactivation cancelled during gap period
- Deactivation Pending → Deactivated: Gap period expires and deactivation completes

---

## 5. Domain Interaction Flow (Conceptual)

### Deactivation Processing

```
Deactivation request received
        |
        v
Deactivation SO created
        |
        +-- [Deactivation reason?]
        |
        |  REGULAR:
        |    Subscription enters Deactivation Pending state
        |    Y-day gap period begins
        |    [Customer retention window]
        |        |
        |        +-- [Cancelled during gap?]
        |        |     YES: SO → Cancelled, subscription returns to Active
        |        |     NO:  Gap expires, proceed to deactivation
        |
        |  FRAUD / DEBT / PORT-OUT:
        |    Proceed immediately
        |
        v
Balance query: retrieve current CCS balance for usage charge calculation
  - Selected-balances service returns remaining allowance for each balance type
  - Consumed amount derived from total allowance minus remaining allowance
        |
        v
CCS subscription deletion
  - Subscription and all associated resources removed from CCS
        |
        v
NC service deletion
  - Service deprovisioned from Netcracker
  - [OM SoftDeleteSubscriber is NOT called for CCS PAYM]
        |
        v
Deactivation SO: Completed
Subscription state: Deactivated
```

---

## 6. Domain Decision Rules

### Timing Rules

- WHEN the deactivation reason is Regular Deactivation, the system applies a Y-day gap period before processing begins.
- WHEN the deactivation reason is Fraud, Debt, or Port-Out, the deactivation begins immediately — no gap period.
- WHEN a Regular Deactivation is cancelled during the Y-day gap period, the subscription returns to Active state and the SO is cancelled.
- WHEN the Y-day gap period expires without cancellation, the system proceeds with the deactivation.

### System Deletion Order

- WHEN deactivation processing begins, the CCS subscription is deleted first.
- WHEN CCS deletion completes successfully, the NC service deletion follows.
- WHEN CCS deletion fails, NC deletion does not proceed — the SO transitions to Failed.

### OM SoftDeleteSubscriber Exclusion

- WHEN the subscription is CCS PAYM, the OM SoftDeleteSubscriber operation is skipped entirely.
- WHEN the subscription is Hybrid or Essentials, the OM SoftDeleteSubscriber operation is included in the deactivation flow (outside this domain).

### Usage Charge Calculation

- WHEN deactivation begins, the system queries CCS for the subscription's current balance using the selected-balances service.
- WHEN balance data is retrieved, consumed usage is calculated as total allowance minus remaining allowance (see [ccs-paym-usage-summary.md](ccs-paym-usage-summary.md) for the balance model).
- WHEN the balance query fails, the deactivation still proceeds — usage charge calculation is best-effort.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| CCS subscription deletion fails | Deactivation SO transitions to Failed — NC deletion does not proceed |
| NC service deletion fails after CCS deletion succeeds | Deactivation SO transitions to Failed — CCS subscription already removed |
| Balance query fails during usage charge calculation | Deactivation proceeds — usage charges may not be calculated |
| Cancel Deactivation requested for non-Regular reason | Operation rejected — only Regular Deactivation supports cancellation |
| Cancel Deactivation requested after gap period expired | Operation rejected — deactivation already in progress |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Deactivation SO | Service Order created for subscription termination — covers all four deactivation reasons |
| Regular Deactivation | Standard deactivation with a Y-day gap period for customer retention |
| Immediate Deactivation | Deactivation without gap period — triggered by Fraud or Debt |
| Port-Out Deactivation | Deactivation triggered when the customer ports their number to another provider |
| Y-day Gap Period | Configurable delay between deactivation request and processing — applies only to Regular Deactivation |
| Selected-Balances | CCS balance query service — returns current allowance usage for each balance template |
| SoftDeleteSubscriber | Offer Manager operation for subscription removal — NOT used for CCS PAYM subscriptions |
| CCS Delete | CCS subscription deletion operation — terminates the subscription and all associated resources |
| NC Delete | Netcracker service deletion — deprovisions the service from the network |
