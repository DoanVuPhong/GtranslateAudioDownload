# Domain Context — Hybrid: Subscription & Account Model

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [hybrid-overview.md](hybrid-overview.md) for shared concepts, invariants, and the full Hybrid state model before reading this file.

---

## 1. Domain Overview

A Hybrid subscription and account are created via an OWS Create Order request. The order produces a new HUB account with Customer Type = Hybrid and exactly one active subscription on a Hybrid tariff. The subscription is provisioned on OCS only.

Hybrid tariffs are Magento-mastered products with Product Subclass = Hybrid Products. Unlike standard PAYM tariffs, Hybrid tariffs do not require an associated Permitted Bundle Group; the Magento Product Load process accepts Hybrid tariffs without one.

The default sales channels (Online, Instore, Telesales) all support Hybrid account creation.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| Hybrid Account | A HUB account with Customer Type = Hybrid; single-subscription only; provisioned on OCS |
| Customer Type = Hybrid | Account-level flag set at creation (OWS order) or set on bill date (PAYM → Hybrid tariff change); governs all Hybrid-specific rules across the account |
| Product Subclass = Hybrid Products | The classification value applied to all Hybrid tariffs; used by HUB to identify the subscription's product type for rating, service order control, and billing |
| Hybrid Billing Group | Dedicated billing group assigned to all Hybrid accounts; private-access; auto-confirm enabled |
| Magento Product Load | The process by which Hybrid tariff products are uploaded from Magento to HUB; operates without a Permitted Bundle Group for Hybrid tariff products |
| Permitted Bundle Group | Bundle grouping associated with a tariff; Hybrid tariffs are created and loaded without one; HUB does not require it for Hybrid tariff upload |
| OCS Provisioning | OCS is the only charging system for Hybrid subscriptions; no HPIN provisioning is performed |
| Netcracker (NC) | Network provisioning operates as standard for Hybrid; NC receives provisioning instructions regardless of the charging system |
| CARE (Hub.net) | Customer management portal; Hybrid accounts are displayed with Customer Type = Hybrid in the banner and an orange colour scheme (HEX #FE6100) |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| A Hybrid account always has exactly one active subscription | The system does not permit a second subscription to be added to a Hybrid account at any time |
| Customer Type = Hybrid is set at account level, not subscription level | The Customer Type attribute governs all subscriptions and service order rules for the entire account |
| An OWS Create Order for Hybrid must reference the Hybrid Billing Group | All Hybrid accounts belong to the Hybrid Billing Group; this is expected to be provided in the order request |
| No Permitted Bundle Group is required for a Hybrid tariff | The Magento Product Load for Hybrid tariff products succeeds without an associated Permitted Bundle Group |
| Hybrid transactions are OCS-provisioned only | Regardless of the order channel (Online, Instore, Telesales), Hybrid subscriptions are always created on OCS; no HPIN provisioning applies |

---

## 4. Domain State Model

### Account State After OWS Create Order

| Field | Value Set | Meaning |
|-------|-----------|---------|
| Customer Type | Hybrid | Hybrid classification applied to the account |
| Billing Group | Hybrid Billing Group | Account placed in dedicated Hybrid billing group |
| Subscription Status | Active | Single subscription created and active |
| Provisioning System | OCS | Subscription provisioned on OCS only |

### Subscription Identification in CARE / Hub.net

| Attribute | Hybrid Value |
|-----------|-------------|
| Customer Type banner | Hybrid |
| Colour scheme | Orange (#FE6100) |
| Attribute set | Same as Residential/Consumer |
| Number of active subscriptions | Always 1 |

---

## 5. Domain Interaction Flow (Conceptual)

### OWS Create Order — Hybrid

```
OWS Create Order request received
(from Online, Instore, or Telesales channel)
        │
        ▼
[Account and Subscription Creation]
  New account created: Customer Type = Hybrid
  Hybrid Billing Group assigned
  Single subscription created on Hybrid tariff
  Product Subclass = Hybrid Products confirmed
        │
        ▼
[OCS Provisioning]
  OCS create-customer and create-subscriber requests sent
  OCS Billing Cycle Type sourced from Hybrid Billing Group
        │
        ▼
[Netcracker (NC) Provisioning]
  NC provisioning performed as standard PAYM flow
        │
        ▼
Subscription active; Customer Type = Hybrid confirmed
```

### Magento Product Load — Hybrid Tariff

```
Magento Product Load file received
        │
        ▼
[Product Subclass Detection]
  File includes Hybrid tariff record
  Product Subclass = Hybrid Products detected
        │
        ▼
[Permitted Bundle Group Check]
  Standard tariffs: fail if Permitted Bundle Group is null
  Hybrid tariffs: Permitted Bundle Group allowed to be null — no failure
        │
        ▼
Hybrid tariff loaded into HUB successfully
```

---

## 6. Domain Decision Rules

### OWS Order Acceptance — Hybrid

- WHEN an OWS Create Order is received with a Hybrid tariff (Product Subclass = Hybrid Products) → a new Hybrid account is created; Customer Type = Hybrid; Hybrid Billing Group is assigned.
- WHEN the OWS Order contains a tariff with Product Subclass ≠ Hybrid Products → the order follows the standard PAYM creation flow; Customer Type is not set to Hybrid.

### Single-Subscription Enforcement

- WHEN a Hybrid account already has one active subscription AND a new Add Subscription or Upgrade-type order is attempted → the order is rejected; the Hybrid single-subscription constraint prevents a second active subscription.

### Magento Product Load — Permitted Bundle Group Rule

- WHEN a product in the Magento Product Load file has Product Subclass = Hybrid Products → the process does not require an associated Permitted Bundle Group; the upload proceeds without one.
- WHEN a product has any other Product Subclass AND the Permitted Bundle Group is null → the upload fails with the standard bundle group null error.

### OCS Billing Cycle Type

- WHEN an OCS provisioning request is generated for a Hybrid account → the OCS Billing Cycle Type value is sourced from the Hybrid Billing Group configuration (not from a standard tariff field).

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| Second subscription addition attempted on a Hybrid account | Rejected; Hybrid accounts are single-subscription only |
| Magento Product Load for non-Hybrid tariff with null Permitted Bundle Group | Load fails: "Related bundle group is null" |
| OWS Create Order with Hybrid tariff on an existing multi-subscription account | Rejected (not applicable; Hybrid accounts are created fresh via OWS or via PAYM→Hybrid change on a qualifying single-sub account) |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Hybrid Account | HUB account with Customer Type = Hybrid; created by OWS order or PAYM→Hybrid change; single-subscription |
| Customer Type = Hybrid | Account-level flag identifying the account as a Hybrid account |
| Product Subclass = Hybrid Products | Tariff classification value; identifies all Hybrid tariffs in HUB |
| Hybrid Billing Group | Dedicated OCS billing group for Hybrid accounts; private access; auto-confirm enabled |
| Magento Product Load | Process that uploads Magento-mastered tariff products into HUB |
| Permitted Bundle Group | Bundle grouping on a tariff; not required for Hybrid tariffs |
| OCS Provisioning | Online Charging System provisioning; the only charging system used for Hybrid subscriptions |
| Netcracker (NC) | Network provisioning system; functions as standard for Hybrid |
| CARE / Hub.net | Customer management portal; identifies Hybrid accounts by Customer Type and orange colour scheme |
| OWS | Ordering Web Services; entry point for Hybrid account creation via online, instore, and telesales channels |
