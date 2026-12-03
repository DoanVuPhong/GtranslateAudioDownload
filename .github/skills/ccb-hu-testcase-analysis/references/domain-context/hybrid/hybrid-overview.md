# Domain Context — Hybrid (Overview)

> **Intent:**
> This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> The content in this document MUST remain valid even if:
> - no test cases exist
> - no QA team exists
> - no specific delivery milestone exists
>
> **This is the overview file.** See area context files for detailed decision rules:
> - [hybrid-subscription.md](hybrid-subscription.md) — Account model, OWS ordering, product subclass
> - [hybrid-tariff-change.md](hybrid-tariff-change.md) — PAYM → Hybrid tariff change
> - [hybrid-service-orders.md](hybrid-service-orders.md) — Enabled, disabled, and unsupported service orders; topup
> - [hybrid-billing.md](hybrid-billing.md) — Billing group, auto-confirm, zero charges, treatment, payment

---

## 1. Domain Overview

Hybrid is a Tesco Mobile subscription type based on a zero-cost PAYM tariff. A Hybrid subscription is provisioned exclusively on OCS; allowances and balances are managed outside of HUB (by Magento and OCS). Customers top up their balance via a payment mechanism that triggers an OCS Recharge Request.

Hybrid subscriptions are identified by the **Customer Type = Hybrid** on the account. This distinguishes them from Residential/Consumer and Business accounts.

A Hybrid account and subscription can be created:
- As a new order submitted through OWS (Ordering Web Services), or
- By changing an existing PAYM subscription's tariff to a Hybrid tariff (effective on the next bill date).

Once a subscription is on a Hybrid tariff, it cannot be changed to a non-Hybrid tariff. The Hybrid product is single-subscription only: a Hybrid account never holds more than one active subscription.

**Area context files:**

| Area | Context File |
|------|-------------|
| Account model, ordering, product subclass | [hybrid-subscription.md](hybrid-subscription.md) |
| PAYM → Hybrid tariff change | [hybrid-tariff-change.md](hybrid-tariff-change.md) |
| Enabled/disabled/unsupported SOs, topup | [hybrid-service-orders.md](hybrid-service-orders.md) |
| Billing group, auto-confirm, zero charges, treatment, payment | [hybrid-billing.md](hybrid-billing.md) |

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| Customer Type = Hybrid | A new customer classification in HUB. Hybrid accounts share the same attribute set as Residential/Consumer accounts but carry distinct business rules and a distinct visual identity in CARE (orange colour scheme). |
| Hybrid Tariff | A Magento-mastered tariff with Product Subclass = Hybrid Products. Has no associated Permitted Bundle Group. Bundle and allowance management is performed outside HUB. |
| Product Subclass | A product classification attribute. "Hybrid Products" is the subclass value assigned to all Hybrid tariffs; it shares its attribute set with the Flexible Cap Product subclass. |
| Single-Subscription Constraint | A Hybrid account always has exactly one active subscription. Creating a second subscription on a Hybrid account is not permitted. |
| OCS Recharge Request | The mechanism by which a Hybrid topup is applied to OCS. When a topup is initiated via Apply Financial Transaction in HUB, HUB sends an OCS Recharge Request to credit the customer's OCS balance. |
| Hybrid Billing Group | A dedicated, private-access billing group for all Hybrid accounts. The billing group has auto-confirm enabled, preventing manual confirmation workflows. |
| Auto-Confirm | A billing configuration on the Hybrid Billing Group. After the draft bill run completes, a Bill Run Confirmation job is automatically scheduled to run at the configured Auto Confirm Execution Time. Bills are confirmed without manual intervention. |
| Zero-Charge Usage | For Hybrid subscriptions, HUB sets all usage charges to zero regardless of the cost value on the OCS CDR. This is triggered by the Product Subclass being "Hybrid Products". |
| Invoice Notification Suppression | Invoice notifications (SMS and email) are suppressed for accounts with Customer Type = Hybrid. Invoices are still created, but notifications are not sent. |
| Magento-mastered Tariff | A tariff type whose product and bundle configuration is mastered in Magento, not HUB. Changes to bundles or safety buffers are not permitted in HUB for Magento-mastered tariffs. |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Hybrid accounts have exactly one active subscription at all times | The single-subscription constraint is permanent. No service order or system action can add a second subscription to a Hybrid account. |
| Hybrid subscriptions are provisioned on OCS only | No HPIN (HPCS) provisioning occurs for Hybrid. All network-level provisioning goes to OCS and Netcracker. |
| Bundle management is entirely outside HUB | HUB cannot add, remove, or change bundles, permitted bundle groups, safety buffers, sweeteners, or family perks for Hybrid subscriptions. These are managed by Magento and OCS. |
| All usage charges for Hybrid subscriptions are zero in HUB | Zero-charge rating applies to every usage CDR for Hybrid, regardless of the cost on the CDR. This is a permanent product rule, not a configuration toggle. |
| Invoice notifications are never sent to Hybrid customers | Invoices are produced by the bill run but notification dispatch (SMS/email) is suppressed unconditionally for Customer Type = Hybrid. |
| A subscription on a Hybrid tariff cannot change to a non-Hybrid tariff | Once a subscription is on a Hybrid tariff, the tariff change to any non-Hybrid tariff is rejected. |
| The PAYM → Hybrid tariff change takes effect on the next bill date | The Customer Type change from Residential/Business to Hybrid is deferred to the bill date; it is not immediate. |

---

## 4. Domain State Model

### Customer Type Transitions

| From | To | When | Notes |
|------|----|------|-------|
| Residential / Consumer or Business | Hybrid | On next bill date after successful PAYM → Hybrid tariff change | One-way; no reverse transition |
| Hybrid | Non-Hybrid | N/A | Blocked — cannot change back to a non-Hybrid tariff |
| (New order) | Hybrid | At account/subscription creation via OWS | Customer Type = Hybrid set during order creation |

### Subscription Lifecycle (Hybrid)

Hybrid subscriptions follow the standard PAYM subscription lifecycle phases. The Hybrid-specific rules apply as constraints on top of the standard model:

| Phase | Standard Applies | Hybrid-Specific Constraint |
|-------|------------------|---------------------------|
| Creation | Via OWS or PAYM → Hybrid change | Single-subscription; OCS-only provisioning |
| Active | Standard | Bundle management outside HUB; topup via FT |
| Tariff Change | Hybrid → Hybrid only | Hybrid → non-Hybrid blocked |
| Deactivation | Deactivate Account only | Deactivate Subscription blocked (single-sub) |

---

## 5. Domain Interaction Flow (Conceptual)

### Hybrid Subscription Lifecycle

```
Hybrid Account Created
(via OWS new order OR PAYM→Hybrid tariff change on bill date)
        │
        ▼
[Active Hybrid Subscription]
  OCS-provisioned; Magento-mastered tariff; no bundles in HUB
        │
  Topup → Apply FT in HUB → OCS Recharge Request
  SO changes → standard PAYM SOs (where enabled)
  Tariff change → Hybrid→Hybrid only
        │
        ▼
[Monthly Bill Run]
  Draft bill produced for Hybrid Billing Group
  Usage charges: all set to zero (Product Subclass = Hybrid Products)
  Invoice notifications: suppressed
  Auto-confirm: Bill Run Confirmation submitted automatically at configured time
        │
        ▼
[Deactivation]
  Deactivate Account SO only (Deactivate Subscription not permitted)
```

### System Interaction Summary

| System Interaction | Applies to Hybrid |
|--------------------|------------------|
| OWS order intake | Yes — creates Hybrid account and subscription |
| OCS provisioning (create/change/deactivate) | Yes — all provisioning via OCS |
| HPIN (HPCS) provisioning | No — never provisioned on HPIN |
| OCS CDR receipt and rating | Yes — CDRs received; charges set to zero in HUB |
| OCS Recharge Request (topup) | Yes — triggered by Apply FT service order |
| Netcracker (NC) | Yes — network provisioning via NC as per standard PAYM |
| Bundle management / Magento | Outside HUB — HUB has no participation |

---

## 6. Domain Decision Rules

### Identifying a Hybrid Account

- A customer account is a Hybrid account WHEN Customer Type = Hybrid.
- Customer Type = Hybrid applies to all subscriptions on the account.

### Routing to Zero-Charge Rating

- WHEN a usage CDR is received for a subscription AND the subscription's tariff has Product Subclass = Hybrid Products → all usage charges are set to zero regardless of CDR cost.
- WHEN Product Subclass is any other value → standard rating and cost→charge assignment applies.

### Invoice Notification Suppression

- WHEN a bill is produced for an account AND Customer Type = Hybrid → invoice notifications (SMS and email) are not dispatched, regardless of bill content.

### Auto-Confirm Eligibility

- WHEN a draft bill run completes for the Hybrid Billing Group → Bill Run Confirmation is scheduled to execute at the configured Auto Confirm Execution Time.
- WHEN the Confirm Bill Run job starts → it checks that both the "Process Marketing Messages" and "Load Invoice CDR" jobs are complete; if either is not complete, the Confirm Bill Run job aborts and must be resubmitted manually.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| Attempt to add a second subscription to a Hybrid account | Rejected; Hybrid accounts are single-subscription only |
| Attempt to change a Hybrid tariff to a non-Hybrid tariff | Rejected; Hybrid → non-Hybrid change is blocked |
| A disabled service order type is requested for a Hybrid account (e.g., Cancel Upgrade, Change Bill Cycle) | Rejected with message: "{Service Order Type} is not enabled for Hybrid customers" |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Hybrid | Tesco Mobile subscription type based on a zero-cost PAYM tariff; OCS-only provisioning; topup-driven |
| Customer Type | Account-level classification in HUB: Residential/Consumer, Business, or Hybrid |
| Hybrid Tariff | A Magento-mastered tariff with Product Subclass = Hybrid Products; no Permitted Bundle Group |
| Product Subclass | Product classification attribute; "Hybrid Products" identifies all Hybrid tariffs |
| Magento-mastered Tariff | Tariff whose configuration is mastered in Magento; bundle changes cannot be made in HUB |
| Permitted Bundle Group | Bundle grouping associated with a tariff; Hybrid tariffs do not require one |
| Single-Subscription Constraint | Invariant: a Hybrid account holds exactly one active subscription at all times |
| OCS | Online Charging System — the only charging system for Hybrid subscriptions |
| HPIN (HPCS) | Hansen Provisioning Integration Network — NOT used for Hybrid |
| OCS Recharge Request | OCS API call to credit a customer's balance from a topup payment |
| Hybrid Billing Group | Dedicated billing group for Hybrid accounts; private access; auto-confirm enabled |
| Auto-Confirm | Billing group configuration causing the Bill Run Confirmation to be submitted automatically after draft completion |
| Auto Confirm Execution Time | Configured time (HHMI24 format) at which the Bill Run Confirmation starts |
| Zero-Charge Usage | HUB rating rule: all usage charges for Hybrid subscriptions are set to zero |
| Invoice Notification Suppression | HUB rule: no SMS or email invoice notifications are sent for Hybrid accounts |
| Treatment Plan | Collection treatment configuration for overdue invoices; Hybrid uses a dedicated plan with minimal stages |
| Apply Financial Transaction (FT / FTW) | Service order type used to apply a topup to a Hybrid subscription; triggers OCS Recharge Request |
| OWS | Ordering Web Services — external API entry point for creating new Hybrid orders |
| CARE / Hub.net | Customer management portal; Hybrid accounts displayed with orange colour scheme |
| Self Care | Hansen Self Care website; available to Hybrid customers; bundle changes link to Magento My Account |
