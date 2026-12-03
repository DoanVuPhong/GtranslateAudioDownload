# Domain Context — Hybrid: Service Orders

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [hybrid-overview.md](hybrid-overview.md) for shared concepts, invariants, and the full Hybrid state model before reading this file.

---

## 1. Domain Overview

When the customer account has Customer Type = Hybrid, HUB enforces a specific set of service order rules. Some service orders are enabled and operate as standard; others are disabled (blocked with an explicit error message); others are unsupported because the underlying product structure (Magento-mastered tariff) prevents them.

The most significant Hybrid-specific service order is the **topup**: balance is added to the subscription by submitting an Apply Financial Transaction (FTW) service order in HUB, which triggers an OCS Recharge Request to credit the customer's OCS balance. The funds may come from a payment, a credit, or pre-existing funds on the account.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| Topup | A balance-replenishment operation for Hybrid subscriptions; initiated in HUB via Apply Financial Transaction; results in an OCS Recharge Request sent to OCS |
| Apply Financial Transaction (FTW) | The service order type used to apply a topup to a Hybrid subscription; the topup amount is applied to OCS via Recharge Request |
| OCS Recharge Request | The OCS API call that credits a Hybrid customer's balance; triggered by the FTW service order |
| Disabled Service Order | A service order type that is explicitly blocked for Hybrid accounts; the system rejects the request and returns an error message |
| Unsupported Service Order | A service order type that cannot be applied to Hybrid subscriptions due to the product structure (Magento-mastered tariff or single-subscription constraint), not a deliberate block |
| Deactivate Account | The only deactivation service order applicable to Hybrid accounts; Deactivate Subscription is not permitted because Hybrid accounts are single-subscription |
| Change Bundle (disabled via Magento) | Bundle changes are not available for Magento-mastered tariffs; this applies to Hybrid tariffs; the restriction is product-structural, not a Hybrid-specific policy block |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| A Hybrid topup is always applied via OCS Recharge Request | There is no in-HUB balance credit for Hybrid; the balance is always on OCS; HUB's role is to trigger the Recharge Request |
| Deactivate Subscription is permanently blocked for Hybrid accounts | Hybrid accounts are single-subscription; the only deactivation path is Deactivate Account |
| Bundle changes cannot be made in HUB for Hybrid subscriptions | Magento-mastered tariffs prohibit bundle modifications in HUB; this applies to permitted bundles, safety buffers, sweeteners, family perks, and one-off bundles |
| The disabled service order error message format is fixed | The message returned for all disabled SOs follows the pattern: "{Service Order Type} is not enabled for Hybrid customers." |

---

## 4. Domain State Model

### Service Order Classification for Hybrid Accounts

**Enabled — Operate as Standard:**

| Service Order | Notes |
|--------------|-------|
| Apply Charges / Clubcard Points | Standard |
| Apply Financial Transaction (FTW) | Topup path — triggers OCS Recharge Request for Hybrid |
| Apply Voucher | Standard |
| Balance Adjustment | Standard |
| Change Payment Details | Standard |
| Change Subscription Number | Standard |
| Configure Bar / Roaming | Standard |
| Deactivate Account | Hybrid's only deactivation path (Deactivate Subscription blocked) |
| Get IMSI and PUK | Standard |
| Port In | Standard |
| Request PAC / STAC | Standard |
| SIM Swap / Replacement | Standard |

**Disabled — Explicitly Blocked (error message returned):**

| Service Order | Error Returned |
|--------------|---------------|
| Cancel Upgrade | "Cancel Upgrade is not enabled for Hybrid customers." |
| Change Bill Cycle | "Change Bill Cycle is not enabled for Hybrid customers." |
| Change Customer Type | "Change Customer Type is not enabled for Hybrid customers." |
| Force IMS Migration | "Force IMS Migration is not enabled for Hybrid customers." |
| Payment Deferral | "Payment Deferral is not enabled for Hybrid customers." |
| Payment Plan | "Payment Plan is not enabled for Hybrid customers." |

**Unsupported — Not Available Due to Product / Account Structure:**

| Service Order | Reason |
|--------------|--------|
| Change Bundle (all variants: permitted bundle, one-off, family perk, safety buffer, sweetener) | Change Bundle is disabled for Magento-mastered tariffs; Hybrid tariffs are Magento-mastered |
| Change Tariff (HUB tariff → Hybrid Magento tariff) | Change Tariff to Magento-mastered tariffs is not supported from HUB |
| Deactivate Subscription | Hybrid accounts are single-subscription only; Deactivate Account must be used instead |
| Replacement Order | Hybrid subscriptions are SIM-only; Replacement Orders are not applicable |

---

## 5. Domain Interaction Flow (Conceptual)

### Topup — Apply Financial Transaction → OCS Recharge Request

```
Topup initiated for Hybrid subscription
Funds source: payment, credit, or existing account funds
        │
        ▼
Apply Financial Transaction (FTW) service order created in HUB
Topup amount specified
        │
        ▼
[OCS Recharge Request]
  HUB sends OCS Recharge Request to OCS
  OCS credits the customer's balance by the topup amount
        │
        ▼
Credit available on OCS for Hybrid subscription consumption
```

### Disabled Service Order — Request Flow

```
Service order request submitted for Hybrid account (Customer Type = Hybrid)
SO type is in the disabled list
        │
        ▼
[Customer Type = Hybrid Validation]
  Disabled SO type detected for Hybrid account
  Request rejected immediately
  Error returned: "{Service Order Type} is not enabled for Hybrid customers."
```

---

## 6. Domain Decision Rules

### Service Order Eligibility

- WHEN Customer Type = Hybrid AND service order type is in the disabled list → request rejected; error message returned.
- WHEN Customer Type = Hybrid AND service order type is enabled → request processed using standard PAYM logic; no additional Hybrid-specific steps unless stated.
- WHEN Customer Type = Hybrid AND service order type is unsupported → request is not available to the operator or customer; the product/account structure prevents access to that service order.

### Topup Routing

- WHEN an Apply Financial Transaction SO is submitted for a Hybrid subscription AND the funds are designated as a topup → HUB sends an OCS Recharge Request to OCS with the topup amount.
- WHEN an Apply Financial Transaction SO is submitted for a PAYM (non-Hybrid) subscription → standard FTW processing applies; no OCS Recharge Request.

### Deactivation Path

- WHEN a deactivation is required for a Hybrid account → Deactivate Account SO is used.
- WHEN Deactivate Subscription is attempted on a Hybrid account → blocked (Hybrid accounts are single-subscription; Deactivate Subscription does not apply).

### Bundle Change Restriction

- WHEN any bundle-related Change Bundle SO is attempted on a subscription with a Magento-mastered tariff (including Hybrid tariffs) → the SO is unavailable; this is a product structure restriction, not a policy block message.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| Disabled SO type submitted for Hybrid account | Rejected: "{Service Order Type} is not enabled for Hybrid customers." |
| Deactivate Subscription attempted on Hybrid account | Not available; Deactivate Account is the correct path |
| Change Bundle attempted on Hybrid subscription | Not available; bundle management is outside HUB for Magento-mastered tariffs |
| OCS Recharge Request fails for a topup | OCS recharge not applied; topup FTW SO records the failure; HUB does not retry automatically |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Topup | Balance replenishment for a Hybrid subscription; applied to OCS via Recharge Request |
| Apply Financial Transaction (FTW) | HUB service order type; topup path for Hybrid subscriptions triggers OCS Recharge Request |
| OCS Recharge Request | OCS API call to credit a customer's OCS balance; triggered by a Hybrid topup FTW |
| Disabled Service Order | Service order types explicitly blocked for Hybrid accounts; rejected with standard error message |
| Unsupported Service Order | Service order types not structurally available for Hybrid (due to Magento-mastered tariff or single-sub constraint) |
| Deactivate Account | Only deactivation path for Hybrid; terminates the account and its single subscription |
| Deactivate Subscription | Blocked for Hybrid accounts; not applicable due to single-subscription constraint |
| Change Bundle | Blocked for Magento-mastered tariffs including Hybrid; covers permitted bundles, one-off, safety buffer, family perks, sweeteners |
| Magento-mastered Tariff | Tariff type whose bundle/product configuration is controlled by Magento; HUB cannot modify bundles |
