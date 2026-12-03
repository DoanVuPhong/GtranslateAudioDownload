# Domain Context — PAYM CCS Port Out (Number Portability)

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

Port Out is the domain governing the process by which a customer retains their existing mobile number when leaving Tesco Mobile for another network operator. The process is governed by regulatory requirements and is mediated through the PAC (Porting Authorisation Code) mechanism.

When a customer initiates a port out, Tesco Mobile issues a PAC that the customer provides to their receiving network. The receiving network submits the PAC to the national porting bureau, which schedules a Port Out Date. On that date, the subscription on CCS must be deactivated and any remaining balance settled in a final bill cycle.

Hansen is responsible for:
- Issuing the PAC and recording its expiry window
- Receiving the confirmed Port Out Date from the porting bureau
- Deactivating the CCS subscription (final bill, allowance release, account closure) on the Port Out Date
- Coordinating service order lifecycle across Netcracker and CCS when a port out completes or is cancelled

The domain intersects CCS subscription lifecycle, billing cycle management, and Netcracker service deactivation.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| PAC (Porting Authorisation Code) | A one-time code issued to an eligible customer that authorises the number to be ported to another network. Valid for a fixed duration from issue. |
| Receiving Network | The destination network operator to which the customer is transferring their number. Responsible for submitting the PAC to the national porting bureau. |
| Port Out Date | The scheduled calendar date on which the number is transferred to the receiving network and the Tesco Mobile subscription ends. |
| PAC Expiry | The period after which an unused PAC becomes invalid. A new PAC must be issued if the customer still wishes to port. |
| Deactivation on Port | The final lifecycle event of a PAYM CCS subscription resulting from a completed port out. Distinct from a voluntary deactivation in that it is triggered by an external coordination signal rather than a customer-initiated service order. |
| Final Bill Cycle | The billing cycle closed on the Port Out Date. Charges are prorated to the Port Out Date; unused allowances are not refunded unless contractual terms specify otherwise. |
| Port Out Cancellation | The reversal of a scheduled port out, initiated before the Port Out Date. Results in the subscription returning to active status with no change to billing cycle or allowances. |
| CCS Account Closure | The CCS-side operation that terminates the customer's CCS account after successful subscription deactivation. Distinct from Netcracker deactivation; both must succeed for the port out to be considered complete. |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| A PAC can only be issued to a subscription in an active state. | Port out initiation is not permitted for suspended, barred, or deactivated subscriptions. |
| A PAC is valid for exactly one use. | Once submitted to the porting bureau, the PAC is consumed regardless of whether the port proceeds to completion. |
| The Port Out Date cannot precede the earliest permissible porting date set by the porting bureau. | Regulatory minimum lead time governs how soon a port can be completed after PAC submission. |
| Subscription deactivation on port is non-reversible after the Port Out Date passes. | Once the Port Out Date is reached and deactivation is processed, the subscription cannot be reinstated on the same CCS account. |
| A Port Out Cancellation is only valid before the Port Out Date. | After the Port Out Date, the subscription is already deactivated; reinstatement requires a new order, not a cancellation. |
| Final billing is always prorated to the Port Out Date. | No full billing cycle is charged after the Port Out Date even if the billing cycle has not naturally ended. |
| CCS account closure must follow subscription deactivation. | CCS deactivation and account closure are ordered operations; account closure cannot be initiated before subscription deactivation completes. |

---

## 4. Domain State Model

### Subscription States During Port Out

| State | Description |
|-------|-------------|
| Active | Normal operating state. Customer is eligible to request a PAC. |
| PAC Issued | A PAC has been issued to the customer. The subscription remains fully active; service is unaffected. |
| Port Out Scheduled | The PAC has been accepted by the receiving network and the Port Out Date has been confirmed. Subscription is still active and billing continues. |
| Deactivating (Port) | The Port Out Date has been reached and the deactivation sequence is in progress. Service is being terminated. |
| Deactivated (Port) | The subscription has been fully deactivated as a result of a completed port out. CCS account is closed. |
| Cancelled (Port Out) | A previously scheduled port out was cancelled before the Port Out Date. Subscription returns to Active. |

### State Transitions

```
Active
  │── (PAC requested, customer eligible) ──▶ PAC Issued
  │
PAC Issued
  │── (PAC expired, unused) ──────────────▶ Active          (PAC lapses; no state change to subscription)
  │── (PAC submitted to porting bureau) ──▶ Port Out Scheduled
  │
Port Out Scheduled
  │── (Cancellation received before port date) ──▶ Cancelled (Port Out) ──▶ Active
  │── (Port Out Date reached) ──────────────────▶ Deactivating (Port)
  │
Deactivating (Port)
  │── (Deactivation and CCS account closure complete) ──▶ Deactivated (Port)
```

---

## 5. Domain Interaction Flow (Conceptual)

> This section describes state transitions and conditions only.
> Execution sequencing, choreography, and operational steps are explicitly out of scope.

```
PAC Request received
  └─▶ Eligibility evaluated (subscription state, outstanding contract obligations)
        ├─▶ Eligible: PAC generated, expiry window set, subscription remains Active
        └─▶ Ineligible: PAC not issued; subscription state unchanged

PAC submitted to receiving network
  └─▶ Port Out Date received from porting bureau
        └─▶ Subscription moves to Port Out Scheduled state
              ├─▶ Cancellation signal received before Port Out Date
              │     └─▶ Subscription returns to Active; port out record closed
              └─▶ Port Out Date reached
                    └─▶ Deactivation sequence initiated
                          ├─▶ Final bill cycle closed (prorated to Port Out Date)
                          ├─▶ CCS subscription deactivated
                          ├─▶ CCS account closed
                          └─▶ Netcracker service deactivated
                                └─▶ Subscription reaches Deactivated (Port) state
```

---

## 6. Domain Decision Rules

- WHEN a PAC is requested for a subscription that is suspended or deactivated, the PAC is not issued and the subscription state does not change.
- WHEN a PAC expires without being submitted, the subscription returns to Active as if no port out was initiated; no billing impact occurs.
- WHEN a Port Out Cancellation is received before the Port Out Date, all port-related records are closed and the subscription resumes normal lifecycle.
- WHEN the Port Out Date is reached, the final bill cycle is prorated regardless of where the natural billing cycle boundary falls.
- WHEN CCS deactivation fails on the Port Out Date, the subscription remains in a Deactivating (Port) state until the failure is resolved; the Netcracker deactivation does not proceed until CCS deactivation succeeds.
- IF a customer has an outstanding balance on the Port Out Date, the balance is settled from the final bill cycle before the CCS account is closed.
- IF the subscription carries an active bundle on the Port Out Date, all remaining allowances are released on deactivation; unused allowances are not credited unless contractual terms specify otherwise.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| PAC requested for an ineligible subscription | PAC is not issued; customer must resolve the eligibility barrier before a new request can proceed. |
| PAC expires before submission | The PAC becomes invalid. A new PAC must be issued if the customer wishes to continue the port. |
| Port Out Date delayed by porting bureau | The subscription remains in Port Out Scheduled state; the new date is applied and deactivation waits. |
| CCS deactivation failure on Port Out Date | The subscription is held in Deactivating (Port) state; the port is not considered complete until deactivation succeeds. |
| Port Out Cancellation received after Port Out Date | The cancellation is rejected; the subscription is already deactivated and the port is considered complete. |
| Duplicate PAC submission | Only the first valid submission is processed; subsequent submissions for the same PAC are rejected. |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| PAC | Porting Authorisation Code — a regulatory mechanism enabling customers to transfer their number to another network |
| Porting Bureau | The neutral, industry-managed entity that coordinates and validates number porting requests between network operators |
| Port Out Date | The date on which number transfer to the receiving network is executed and Tesco Mobile subscription ends |
| Receiving Network | The destination mobile network operator accepting the ported number |
| Prorated Final Bill | A final charges calculation limited to the days of service up to and including the Port Out Date |
| CCS Account Closure | The operation that terminates the CCS account record after all subscriptions on that account are deactivated |

---

## Explicitly Out of Scope for This Document

| Prohibited Content | Belongs In |
|--------------------|------------|
| Test steps or test actions | Test Case / Test Step Library |
| Acceptance Criteria references | Requirement Analysis |
| Jira IDs or work stream identifiers | Not in references folder |
| Regression history or bug IDs | Test Step Library |
| Execution verification instructions | Test Case / Test Step Library |
| Payload schemas or field-level rules | Technical Artifacts |
| API endpoint paths | Technical Artifacts |
