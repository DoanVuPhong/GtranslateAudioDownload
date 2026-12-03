# Domain Context — Hybrid: Tariff Change (PAYM → Hybrid)

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [hybrid-overview.md](hybrid-overview.md) for shared concepts, invariants, and the full Hybrid state model before reading this file.

---

## 1. Domain Overview

An existing PAYM subscription can be converted to a Hybrid subscription by changing its tariff from a standard PAYM tariff to a Hybrid tariff via the Maintain Tariff REST API. This is the second creation path for Hybrid subscriptions — alongside a new OWS Create Order.

The conversion follows a deferred execution model: a Change Tariff service order is created immediately, but the Customer Type change (from Residential/Consumer or Business to Hybrid) does not take effect until the next bill date. Until that bill date, the subscription continues to operate as a PAYM subscription.

This transition is one-way. Once a subscription is on a Hybrid tariff, the system blocks any attempt to change back to a non-Hybrid tariff. A Hybrid → Hybrid tariff change (changing between two Hybrid tariffs) is permitted and follows the standard Change Tariff flow without triggering a Customer Type change.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| Maintain Tariff REST API | The API that processes tariff change requests; enhanced to handle the PAYM → Hybrid conversion path |
| PAYM → Hybrid Change | A tariff change where the current tariff has Product Subclass ≠ Hybrid Products and the requested tariff has Product Subclass = Hybrid Products; triggers Customer Type change deferred to bill date |
| Hybrid → Hybrid Change | A tariff change where both current and requested tariff have Product Subclass = Hybrid Products; follows standard Change Tariff flow; does not trigger a Customer Type change |
| Hybrid → non-Hybrid Change | A tariff change where the current tariff has Product Subclass = Hybrid Products and the requested tariff does not; blocked by the system |
| Change Tariff Service Order | The service order created by WS_04 to record the tariff change request; provisioned at the next bill date |
| Bill-Date Deferral | The Customer Type change from Residential/Business → Hybrid is not immediate; it is applied when the Change Tariff service order is provisioned on the next bill date |
| Multi-Subscription Validation | Before a PAYM → Hybrid change is accepted, the system confirms the account has only one active subscription (and no pending subscriptions); multi-subscription accounts are rejected |
| Treatment Plan Change | The PAYM → Hybrid tariff change may also trigger a change of Treatment Plan, per the Treatment Plan configuration table |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| PAYM → Hybrid change requires a single-subscription account | Multi-subscription accounts cannot have one subscription changed to Hybrid; the account structure required by Hybrid (single-subscription only) cannot be safely achieved by partial conversion |
| Customer Type change is deferred to bill date | The Change Tariff SO is created immediately; the Customer Type change from Residential/Business to Hybrid applies when the SO is provisioned on the next bill date — not at request submission |
| Hybrid → non-Hybrid change is permanently blocked | Once a subscription is on a Hybrid tariff, no tariff change to a non-Hybrid tariff is accepted; this constraint has no exceptions |
| Hybrid → Hybrid changes are standard | Changing from one Hybrid tariff to another Hybrid tariff follows the standard Change Tariff path; no Customer Type change occurs |
| No partial conversion on multi-subscription accounts | Changing one subscription on a multi-subscription account to Hybrid while leaving others on non-Hybrid is not supported; the multi-subscription validation prevents this scenario from arising |

---

## 4. Domain State Model

### Account State During PAYM → Hybrid Transition

| Phase | Customer Type | Tariff | Subscription Status |
|-------|--------------|--------|---------------------|
| Before request | Residential/Consumer or Business | PAYM tariff (non-Hybrid subclass) | Active |
| After SO created, before bill date | Residential/Consumer or Business (unchanged) | Change Tariff SO pending | Active; PAYM rules apply |
| On bill date (SO provisioned) | Hybrid | Hybrid tariff | Active; Hybrid rules apply |

### Tariff Change Type Determination

| Current Tariff Subclass | Requested Tariff Subclass | Change Type | Customer Type Change? |
|------------------------|--------------------------|-------------|----------------------|
| Non-Hybrid | Hybrid Products | PAYM → Hybrid | Yes — deferred to bill date |
| Hybrid Products | Hybrid Products | Hybrid → Hybrid | No |
| Hybrid Products | Non-Hybrid | Hybrid → non-Hybrid | Blocked |

---

## 5. Domain Interaction Flow (Conceptual)

### Maintain Tariff REST API — PAYM → Hybrid Tariff Change

```
Maintain Tariff REST API request received
Current tariff: Product Subclass ≠ Hybrid Products
Requested tariff: Product Subclass = Hybrid Products
        │
        ▼
[Multi-Subscription Validation]
  Account has more than one active subscription or any pending subscription?
    YES → Rejected (multi-subscription accounts cannot change to Hybrid)
    NO → Continue
        │
        ▼
[Change Tariff SO Created]
  Standard Change Tariff service order created
  SO target tariff: Hybrid tariff
  Pending — will be provisioned on next bill date
        │
        ▼
[Treatment Plan Change (if applicable)]
  Treatment Plan may change per Treatment Plan Config table
        │
        ▼
[On Bill Date — SO Provisioned]
  Subscription tariff changed to Hybrid tariff
  Customer Type changed from Residential/Business → Hybrid
  Hybrid Billing Group may be assigned if not already set
  Hybrid-specific rules now apply (zero charges, invoice suppression, etc.)
```

### Maintain Tariff REST API — Hybrid → Hybrid Tariff Change

```
Maintain Tariff REST API request received
Current tariff: Product Subclass = Hybrid Products
Requested tariff: Product Subclass = Hybrid Products
        │
Standard Change Tariff flow applies
No Customer Type change
Customer Type remains Hybrid throughout
```

---

## 6. Domain Decision Rules

### Change Type Routing

- WHEN current tariff Product Subclass ≠ Hybrid Products AND requested tariff Product Subclass = Hybrid Products → PAYM → Hybrid conversion path; multi-subscription validation applied; Customer Type change deferred to bill date.
- WHEN current tariff Product Subclass = Hybrid Products AND requested tariff Product Subclass = Hybrid Products → standard Change Tariff; no Customer Type change.
- WHEN current tariff Product Subclass = Hybrid Products AND requested tariff Product Subclass ≠ Hybrid Products → request rejected.

### Multi-Subscription Validation (PAYM → Hybrid path only)

- WHEN the account has more than one active subscription → rejected with error: "Multi-Subscription Account cannot have a Subscription changed to Hybrid."
- WHEN the account has pending subscriptions (not yet active) → rejected with the same error.
- WHEN the account has exactly one active subscription and no pending subscriptions → validation passes; Change Tariff SO is created.

### Treatment Plan

- WHEN a PAYM → Hybrid tariff change takes effect on bill date → the Treatment Plan assigned to the subscription is evaluated against the Treatment Plan Config table; it may change as a result of the tariff change.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| PAYM → Hybrid change requested on a multi-subscription account | Rejected: "Multi-Subscription Account cannot have a Subscription changed to Hybrid." |
| Hybrid → non-Hybrid tariff change requested | Rejected: "Change from Hybrid Tariff to non-Hybrid Tariff is not allowed." |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Maintain Tariff REST API | HUB REST API for processing tariff change requests; enhanced for PAYM → Hybrid conversion |
| PAYM → Hybrid Change | Tariff change from non-Hybrid to Hybrid; triggers deferred Customer Type change |
| Hybrid → Hybrid Change | Tariff change between two Hybrid tariffs; standard flow; no Customer Type change |
| Hybrid → non-Hybrid Change | Blocked; a subscription on a Hybrid tariff cannot revert to a non-Hybrid tariff |
| Change Tariff Service Order | SO created by WS_04 to record and execute a tariff change; provisioned on the next bill date |
| Bill-Date Deferral | Customer Type change to Hybrid takes effect on the next bill date, not at request time |
| Multi-Subscription Validation | Validation rule applied on the PAYM → Hybrid path: rejects requests on accounts with more than one active or pending subscription |
| Treatment Plan Change | Side effect of the tariff change; Treatment Plan re-evaluated per the Treatment Plan Config table |
| Product Subclass | Tariff classification attribute; "Hybrid Products" identifies all Hybrid tariffs |
