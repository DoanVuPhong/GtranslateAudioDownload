# Domain Context — Real Digital: OWS Ordering

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [real-digital-overview.md](real-digital-overview.md) for shared concepts, invariants, and the SIM distribution dual-path model before reading this file.

---

## 1. Domain Overview

OWS Create Order supports an optional `distributor` attribute within the `sim` element of the XSD. This attribute identifies the party that will physically distribute the SIM to the customer. When the distributor is `REAL_DIGITAL`, OWS follows a modified order processing path that omits the Oakwood-specific reservation and confirmation steps.

The modification is designed to be backward-compatible: omitting the `distributor` attribute, or supplying `OAKWOOD`, produces exactly the same processing as before this capability was introduced.

New and Upgrade orders are both supported on the Real Digital distribution path.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| `distributor` Attribute | An optional, enumerated attribute within the `sim` XSD element. Valid values: `OAKWOOD`, `REAL_DIGITAL`. When absent, Oakwood path applies. |
| Oakwood Path (default) | Standard order processing: Supplier Maintenance stock lookup, Product Reservation with Oakwood, Product Confirmation with Oakwood. Active when `distributor` is absent or `OAKWOOD`. |
| Real Digital Path | Modified order processing: no stock lookup, no Product Reservation, no Product Confirmation. Active when `distributor = REAL_DIGITAL` and `deliveryMethod = DELIVER`. |
| Supplier Maintenance / Stock Data | Tables tracking SIM stock levels per supplier. Looked up and updated in the Oakwood path. Not accessed in the Real Digital path (SIMs assumed always in stock). |
| Product Reservation | An Oakwood-specific step where OWS sends a Reserve Request to Oakwood. Bypassed for Real Digital. |
| Reserve Request Event | An Order event recorded in HUB regardless of distributor. For Real Digital orders, the event notes Supplier = REAL_DIGITAL and carries no associated Reserve Response event. |
| Product Confirmation | An Oakwood-specific step where OWS confirms the reserved product with Oakwood. Bypassed for Real Digital. |
| SIM Type Configuration Table | A HUB configuration table containing, among other columns, a Distributor column added for this domain. The SIM Type value stored on the Subscription is obtained from the "Subscription SIM Type" column in this table. |
| CO_509 | Error code returned when a Real Digital order contains more than one order item. |
| CO_510 | Error code returned when a Real Digital order is missing the MPN (serviceRef). |
| OCS Subscriber Creation at Order Time | When the OWS Create Order request includes an MPN, the OCS Subscriber is created during order processing, not deferred until Real Digital's callback. This applies equally to Real Digital orders. |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| `distributor = REAL_DIGITAL` is effective only when `deliveryMethod = DELIVER` | For any other delivery method, the distributor attribute is silently ignored and standard processing applies |
| `distributor` on a device order item is always ignored | Real Digital distribution applies to SIMs only; the attribute has no effect on device items |
| A Real Digital order must have exactly one order item | More than one order item in a Real Digital order is a hard error (CO_509); this is a Tesco Mobile requirement |
| MPN must be in the OWS Create Order request for Real Digital orders | The sim-orders-callback API does not supply the MPN; HUB requires it at order time to create the OCS Subscriber and to validate the callback |
| No stock lookup or update is performed on the Real Digital path | Real Digital SIMs are always assumed in stock; Supplier Maintenance tables are not consulted |
| The Reserve Request event is always created, even on the Real Digital path | The event records the distributor as REAL_DIGITAL; no Reserve Response event follows |
| SIM Type value on the Subscription is sourced from the SIM Type Configuration Table | The "Subscription SIM Type" column in the SIM Type Configuration Table is the source of the SIM Type value stored on the Subscription; this lookup is applied when the SIM type length exceeds six characters |

---

## 4. Domain State Model

### Order Processing Path — Real Digital

| Stage | Oakwood Path | Real Digital Path |
|-------|-------------|-------------------|
| Supplier stock lookup | Performed | Skipped |
| Product Reservation (Reserve Request to Oakwood) | Performed | Skipped (Reserve Request event still recorded, Supplier = REAL_DIGITAL) |
| Reserve Response event | Exists | Does not exist |
| Product Confirmation | Performed | Skipped |
| Order created | Yes | Yes |
| OCS Subscriber creation (if MPN provided) | At order create time | At order create time (same) |
| Activation trigger | Oakwood Order Update file | sim-orders-callback API |

### Order Validation — Real Digital Specific

| Check | Failure Code | Failure Description |
|-------|-------------|---------------------|
| More than one order item when `distributor = REAL_DIGITAL` (and `deliveryMethod = DELIVER`) | CO_509 | Orders with an item to be distributed by REAL_DIGITAL must have only one order item |
| MPN (serviceRef) absent when `distributor = REAL_DIGITAL` (and `deliveryMethod = DELIVER`) | CO_510 | MPN not provided for Real Digital order |

### Backward-Compatibility Rules

| `distributor` value in request | Effective behaviour |
|-------------------------------|---------------------|
| Absent (not present in request) | Identical to existing (Oakwood path) |
| `OAKWOOD` | Identical to existing (Oakwood path) |
| `REAL_DIGITAL` and `deliveryMethod = DELIVER` | Real Digital path |
| `REAL_DIGITAL` and `deliveryMethod ≠ DELIVER` | Attribute ignored; standard processing applies |
| `REAL_DIGITAL` on a device item | Attribute ignored; standard processing applies |

---

## 5. Domain Interaction Flow (Conceptual)

### OWS Create Order — Real Digital Path

```
OWS Create Order received
       │
       ├── Validate request (standard + new Real Digital validations)
       │       ├── distributor = REAL_DIGITAL and >1 order item → CO_509
       │       └── distributor = REAL_DIGITAL and no MPN → CO_510
       │
       ├── Supplier stock lookup → SKIPPED
       ├── Record Reserve Request event (Supplier = REAL_DIGITAL)
       ├── Product Reservation → SKIPPED
       ├── Product Confirmation → SKIPPED
       ├── Create Order in HUB
       └── Create OCS Subscriber (MPN is known at create time)
```

---

## 6. Domain Decision Rules

| Condition | Rule |
|-----------|------|
| `distributor` absent | Oakwood path; no change to existing behaviour |
| `distributor = OAKWOOD` | Oakwood path; no change to existing behaviour |
| `distributor = REAL_DIGITAL`, `deliveryMethod = DELIVER`, exactly one item, MPN provided | Real Digital path; skip stock lookup, reservation, confirmation |
| `distributor = REAL_DIGITAL`, `deliveryMethod = DELIVER`, more than one item | Reject; CO_509 |
| `distributor = REAL_DIGITAL`, `deliveryMethod = DELIVER`, no MPN | Reject; CO_510 |
| `distributor = REAL_DIGITAL`, `deliveryMethod ≠ DELIVER` | Attribute ignored; standard Oakwood path |
| `distributor = REAL_DIGITAL`, order item is a device | Attribute ignored for that item; standard Oakwood path |

---

## 7. Error Conditions

| Error | Code | Description |
|-------|------|-------------|
| Real Digital order has more than one order item | CO_509 | Orders with an item to be distributed by REAL_DIGITAL must have only one order item |
| Real Digital order is missing MPN (serviceRef) | CO_510 | MPN not provided for a Real Digital distributed order |

---

## 8. Glossary

| Term | Meaning |
|------|---------|
| `distributor` | Optional enumerated attribute in the OWS Create Order XSD `sim` element; values: `OAKWOOD`, `REAL_DIGITAL` |
| CO_509 | Validation error code for multi-item Real Digital orders |
| CO_510 | Validation error code for Real Digital orders missing the MPN |
| serviceRef | OWS field name for the MPN in the Create Order request |
| deliveryMethod | OWS field indicating how the SIM is to be delivered; `DELIVER` = physical delivery |
| Product Reservation | Oakwood-specific reserve step; not performed for Real Digital |
| Product Confirmation | Oakwood-specific confirmation step; not performed for Real Digital |
| Reserve Request Event | HUB Order event recording that a reserve step was reached; always created; notes Supplier = REAL_DIGITAL on the Real Digital path |
| Supplier Maintenance | HUB tables for managing SIM stock levels per supplier; not used on the Real Digital path |
| SIM Type Configuration Table | Config table with a Distributor column; "Subscription SIM Type" column drives the SIM Type value stored on the Subscription |
