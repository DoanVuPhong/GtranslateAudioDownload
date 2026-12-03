# Domain Context — Hybrid: Billing, Rating & Collections

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [hybrid-overview.md](hybrid-overview.md) for shared concepts, invariants, and the full Hybrid state model before reading this file.

---

## 1. Domain Overview

The Hybrid billing model is designed for a product that has no expected charges. Hybrid accounts are placed in a dedicated Hybrid Billing Group with auto-confirm enabled. The monthly bill run produces invoices for Hybrid accounts, but invoice notifications are suppressed and bills are auto-confirmed without manual intervention.

All usage charges for Hybrid subscriptions are rated to zero in HUB, regardless of the cost value on the OCS CDR. This is controlled by the subscription's Product Subclass (Hybrid Products), which bypasses the standard cost-to-charge assignment step in the rating process.

Payment processing and treatment (collections) apply to Hybrid accounts using the standard PAYM processes, but in practice no charges are expected, so no payment collection or treatment progression is anticipated. A dedicated Hybrid Treatment Plan is configured to minimise treatment activity.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| Hybrid Billing Group | Dedicated billing group for all Hybrid accounts; private access; auto-confirm enabled; OCS Billing Cycle Type set per the Hybrid group configuration |
| Auto-Confirm | A Hybrid Billing Group configuration: after the draft bill run completes, a Bill Run Confirmation job is automatically scheduled at the Auto Confirm Execution Time; no manual confirmation is required |
| Auto Confirm Execution Time | A mandatory attribute on the Hybrid Billing Group; specifies the time (HHMI24 format) at which the auto-confirm job starts; initially set to 1700 |
| Invoice Notification Suppression | For accounts with Customer Type = Hybrid, no SMS or email invoice notifications are dispatched after bill confirmation, regardless of bill amount |
| Zero-Charge Rating | HUB rating rule: for Hybrid subscriptions (Product Subclass = Hybrid Products), all usage charges are set to zero; the cost-to-charge step is bypassed |
| OCS CDR Processing | OCS CDRs are received and processed for Hybrid subscriptions as standard; CDRs are rated (to zero), associated with invoices, and marked as billed; they become eligible for archival |
| Hybrid Treatment Plan | A Hybrid-specific treatment plan with minimal stages (Due Date stage only); assigned to Hybrid subscriptions to prevent unnecessary treatment progression |
| Payment Processing | Hybrid accounts are included in the standard payment processing workflow; in the expected case, no charges arise and no payment is collected; if charges do arise, the standard payment (Direct Debit / Direct Credit) process runs if a payment method is stored |
| Bill Run auto-confirm prerequisites | Before the Confirm Bill Run job starts, it checks that the "Process Marketing Messages" and "Load Invoice CDR" jobs are complete; if either is incomplete, the Confirm Bill Run aborts |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| All Hybrid usage charges are zero in HUB | Zero-charge rating is applied unconditionally for Product Subclass = Hybrid Products; this cannot be overridden by tariff configuration |
| Invoice notifications are suppressed for all Hybrid accounts | No SMS or email notifications are dispatched after bill confirmation for Customer Type = Hybrid; this applies regardless of bill amount |
| Hybrid bills are auto-confirmed; manual confirmation is not used | The Hybrid Billing Group auto-confirm setting ensures Bill Run Confirmation is always triggered automatically |
| The Auto Confirm attribute is read-only on all Billing Groups | The Auto Confirm attribute is not editable from HUB VB by operators; only the Hybrid Billing Group has it set to "Yes" |
| OCS CDRs for Hybrid subscriptions are processed as standard | CDR receipt, processing, archival, and marking as billed apply to Hybrid CDRs the same as to PAYM CDRs; the only difference is the zero-charge rating outcome |
| Hybrid accounts are subject to treatment processing | Hybrid accounts participate in treatment processing as standard; the dedicated Hybrid Treatment Plan limits treatment to the Due Date stage |

---

## 4. Domain State Model

### Bill Run Lifecycle — Hybrid Billing Group

| Phase | What Happens |
|-------|-------------|
| Draft Bill Run (scheduled) | Hybrid Billing Group bill run executes; invoices produced; usage charges = zero |
| Draft Complete | Auto-confirm checks performed: "Process Marketing Messages" and "Load Invoice CDR" both complete? |
| Confirm Bill Run Scheduled | Confirm Bill Run job created immediately; scheduled to start at Auto Confirm Execution Time |
| Bill Confirmed | Invoices confirmed; no invoice notifications sent (Customer Type = Hybrid); CDRs marked as billed |

### Auto-Confirm Abort Conditions

| Condition at Confirm Bill Run start | Outcome |
|-------------------------------------|---------|
| "Process Marketing Messages" complete AND "Load Invoice CDR" complete | Confirm Bill Run proceeds |
| Either prerequisite job is not yet complete | Confirm Bill Run aborts; Hansen support notified; manual resubmission required |

### Rating — Usage Charge Determination

| Product Subclass | CDR Cost | Charge to Customer |
|-----------------|----------|--------------------|
| Hybrid Products | Any value (zero or non-zero) | Zero |
| Any other subclass | Any value | Standard cost-to-charge assignment applies |

---

## 5. Domain Interaction Flow (Conceptual)

### Monthly Bill Run — Hybrid

```
Bill Run scheduled for Hybrid Billing Group
        │
        ▼
[Draft Bill Run]
  OCS CDRs processed: all charges set to zero (Product Subclass = Hybrid Products)
  Invoices produced per account (typically zero-value invoices)
  Draft bill run completes
        │
        ▼
[Auto-Confirm Scheduling]
  System checks two prerequisite jobs:
    - Process Marketing Messages: complete?
    - Load Invoice CDR: complete?
  Both complete → Confirm Bill Run job scheduled for Auto Confirm Execution Time
  Either incomplete → Confirm Bill Run aborts; manual resubmission required
        │
        ▼
[Confirm Bill Run (at Auto Confirm Execution Time)]
  Bills confirmed
  Invoice notifications: suppressed (Customer Type = Hybrid)
  CDRs marked as billed; eligible for archival
```

### Zero-Charge Rating

```
OCS CDR received for Hybrid subscription
        │
        ▼
[Rating Process]
  Standard rating: cost calculated
        │
        ▼
[Product Subclass Check]
  Product Subclass = Hybrid Products?
    YES → Charge set to zero (cost-to-charge step bypassed)
    NO  → Charge set equal to cost (standard path)
        │
        ▼
Usage charged at zero to Hybrid customer
```

---

## 6. Domain Decision Rules

### Zero-Charge Rating Rule

- WHEN a usage CDR for a subscription has Product Subclass = Hybrid Products → the charge on that CDR is set to zero; the cost value on the CDR is ignored.
- WHEN a usage CDR for a subscription has any other Product Subclass → standard rating applies; charge = cost.

### Invoice Notification Suppression Rule

- WHEN a bill is confirmed for an account AND Customer Type = Hybrid → no SMS or email invoice notification is dispatched.
- WHEN Customer Type ≠ Hybrid → standard invoice notification behaviour applies (per the Bill Notification attribute).

### Auto-Confirm Prerequisites

- WHEN Draft Bill Run for Hybrid Billing Group completes → Confirm Bill Run job is scheduled to execute at the Auto Confirm Execution Time.
- WHEN Confirm Bill Run starts AND "Process Marketing Messages" or "Load Invoice CDR" is not yet complete → Confirm Bill Run aborts; manual resubmission is required.

### Payment Collection

- WHEN a Hybrid account has no charges on its invoice → no payment is collected; no payment request is submitted.
- WHEN a Hybrid account incurs charges AND a valid ongoing payment method is stored → a payment request (Direct Debit or Direct Credit) is attempted as standard.

### Treatment Assignment

- WHEN a subscription changes to a Hybrid tariff (PAYM → Hybrid change) → the Treatment Plan may change per the Treatment Plan Config table; the Hybrid Treatment Plan limits treatment to the Due Date stage.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| Confirm Bill Run prerequisite jobs not complete at execution time | Confirm Bill Run aborts; Hansen support notified; manual resubmission of Confirm Bill Run required |
| OCS CDR received for Hybrid subscription with non-zero cost | CDR processed; charge set to zero regardless; invoice reflects zero charge |
| Hybrid account incurs unexpected charges | Bill produced with non-zero value; no notification sent; payment attempt made if payment method exists; treatment may initiate per Hybrid Treatment Plan (Due Date stage only) |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Hybrid Billing Group | Dedicated billing group for all Hybrid accounts; private access; auto-confirm enabled |
| Auto-Confirm | Configuration that causes Bill Run Confirmation to be automatically scheduled after draft completion |
| Auto Confirm Execution Time | Time (HHMI24 format) at which the Confirm Bill Run job starts; initially set to 1700 |
| Invoice Notification Suppression | HUB rule: no SMS or email notifications sent for confirmed bills when Customer Type = Hybrid |
| Zero-Charge Rating | Rating outcome for Hybrid usage CDRs; all charges set to zero regardless of CDR cost |
| Product Subclass = Hybrid Products | Tariff classification that triggers zero-charge rating in HUB |
| OCS CDR | Usage detail record received from OCS; processed, rated, and archived for Hybrid subscriptions |
| Confirm Bill Run | Bill run confirmation step; auto-triggered for Hybrid; marks invoices as confirmed |
| Process Marketing Messages | Prerequisite job that must complete before Confirm Bill Run starts |
| Load Invoice CDR | Prerequisite job that must complete before Confirm Bill Run starts |
| Hybrid Treatment Plan | Dedicated treatment plan for Hybrid accounts; contains only the Due Date stage to minimise treatment activity |
| Payment Processing | Standard payment workflow; applies to Hybrid accounts but typically results in no collection (no charges expected) |
| Direct Debit / Direct Credit | Payment methods; used if a Hybrid account unexpectedly incurs charges and has a stored payment method |
| Private Access Billing Group | Billing group not returned in OWS Get Bill Group queries; used to hide the Hybrid group from external consumers |
