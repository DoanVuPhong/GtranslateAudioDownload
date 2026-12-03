# Domain Context — CCS PAYM (BAU Operations)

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

CCS PAYM is the domain governing the provisioning, lifecycle management, and charging operations for Pay Monthly (PAYM) subscriptions within the Convergent Charging System (CCS).

Tesco Mobile is replacing the Online Charging System (OCS) with CCS as the authoritative charging platform for all PAYM subscriptions. During the transition, a co-existence period exists where subscriptions may be provisioned on either OCS or CCS. After full migration, all PAYM operations flow exclusively through CCS.

The domain covers:
- Subscription activation and account creation on CCS
- Provisioning system determination during co-existence
- Service order processing for subscription changes (tariff, bundle, barring, billing cycle, deactivation, SIM swap)
- Self-care web service integration for customer-facing operations
- Usage and balance enquiries against CCS
- Error handling and retry logic for CCS API interactions

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| CCS (Matrixx) | Convergent Charging System — authoritative record of subscription state, allowances, and balance for migrated PAYM subscriptions |
| OCS (Huawei) | Online Charging System — legacy charging platform being replaced by CCS |
| HUBVB | Orchestration engine — manages order processing, service order lifecycle, and integration with external systems |
| Netcracker (NC) | Network management — handles service activation, deactivation, provisioning system updates on network elements |
| Offer Manager (OM) | Manages product offerings, allowance definitions, and bundle configurations |
| Billing-Partner API | API Gateway interface between HUBVB and CCS — used for account creation, subscription management, balance queries |
| SCWS | Self Care Web Services — external API serving customer-facing portals and self-service channels |
| OWS | Ordering Web Services — API entry point for new orders and upgrades from sales channels |
| CARE | Customer management portal — exposes subscription, service order, and account state |
| Magento | E-commerce platform — product catalogue load and management |

### Subscription Types

| Type | Code | Description |
|------|------|-------------|
| Pay Monthly | PAYM | Monthly billing cycle, tariff-based subscription with data/voice/SMS allowances |
| Fusion Essentials | PAYG | Pay-as-you-go — managed separately via Offer Manager |
| Pre-Provisioned | PP | SIM registered on charging system but not yet activated by customer |

### Provisioning System Property Values

| Value | Meaning |
|-------|---------|
| OCS | Subscription provisioned and charged on the Online Charging System |
| CCS | Subscription provisioned and charged on the Convergent Charging System |
| BOTH/MIG | Co-existence — subscriptions may be provisioned on either OCS or CCS based on determination logic |

### CCS Product Segment Catalogue

Source: CCS Product Segment Properties (Reference Data)

**PayMonthly (PAYM)**

| Discount Method Type | Catalogue Item Description | Catalogue Item ID | Catalogue Item Type |
|---|---|---|---|
| — | Subscription Setup | `paym_subscriptionSetup` | Subscription |
| — | Rate Plan | `paym_ratePlan` | Offer |
| Packaged Bundle | Allowances (MIN/UNIT) | `paym_allowances` | `paym_allowances` |
| Permitted Bundle | Allowances (MB) | `paym_allowances` | `paym_allowances` |
| One-off Bundle | One-Off Voice (MIN) | `paym_oneOff_voice` | `paym_oneOff_voice` |
| One-off Bundle | One-Off Data (MB) | `paym_oneOff_data` | `paym_oneOff_data` |
| Family Perk | Promotion FP Voice (MIN) | `paym_promotion_voice` | `paym_familyPerk_voice` |
| Family Perk | Promotion FP Data (MB) | `paym_promotion_data` | `paym_familyPerk_data` |
| Sweetener | Promotion Sweetener Voice (MIN) | `paym_promotion_voice` | `paym_sweetener_voice` |
| Sweetener | Promotion Sweetener Data (MB) | `paym_promotion_data` | `paym_sweetener_data` |
| Bonus Bundle | Promotion Bonus Data (MB) | `paym_promotion_data` | `paym_doubleData` |
| TopUp | TopUp (Currency) | `paym_topUp` | `paym_topUp` |

**Essentials (PAYG)**

| Catalogue Item Description | Catalogue Item ID | Catalogue Item Type |
|---|---|---|
| Subscription Setup | `payg_essentials_subscriptionSetup` | Subscription |
| Rate Plan | `payg_essentials_ratePlan` | Offer |

> **Catalogue Item ID vs Catalogue Item Type:**
> Family Perk and Sweetener both use `paym_promotion_voice` / `paym_promotion_data` as their Catalogue Item ID, but resolve to distinct Catalogue Item Types (`paym_familyPerk_*`, `paym_sweetener_*`). Similarly, Bonus Bundle uses `paym_promotion_data` as ID but resolves to `paym_doubleData` as Type. The `catalogueItemType` is the discriminating field — not the Catalogue Item ID.

> **Packaged Bundle and Permitted Bundle** share the same Catalogue Item Type (`paym_allowances`). They are differentiated by Discount Method Type at provisioning, but appear identically in CCS.

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| A subscription belongs to exactly one provisioning system at any time | A subscription is either on OCS or CCS — never both simultaneously for charging purposes |
| All subscriptions under the same customer must be on the same provisioning system | Co-existence rules ensure new subscriptions follow the customer's current system assignment |
| The HUB Provisioning System property governs all provisioning system determination | No other mechanism overrides this system-level switch |
| CCS account creation must precede subscription creation | An account must exist in CCS before any subscription is registered under it |
| A CCS subscription requires a valid MPN in international format (prefix 44) | The Mobile Phone Number is sent with prefix 44 (not 0) to CCS |
| Tariff change, upgrade, and cancel-upgrade share the Change Tariff SO lifecycle | These are variants of the same domain flow with differing trigger conditions |
| Safety Buffer is provisioned independently of standard bundle changes | Separate system flow governs Safety Buffer lifecycle |
| Monetary and Clubcard Points Family Perks have no CCS representation | Only Usage-type Family Perks (voice/data) are tracked in CCS |
| A service order that encounters a CCS provisioning failure transitions to a terminal error state | No partial provisioning — the domain requires complete success or terminal failure |
| Catalogue Item Type is the discriminating field for bundle identification — not Catalogue Item ID | Shared Catalogue Item IDs (e.g., `paym_promotion_voice`) are disambiguated by Type |
| All data values exchanged with CCS are in kilobytes (KB) | HUB stores data in megabytes (MB). Outbound to CCS: multiply by 1024. Inbound from CCS: divide by 1024. Affects all data-related domains (bundles, usage summary, balance adjustment, top-up) |
| Payment Deferral and Replacement SO require no CCS interaction | These are test-only concerns — the service orders do not trigger CCS provisioning calls |
| NC service retrieval uses the service-orders endpoint | The deprecated per-service endpoint is replaced by the service-orders endpoint for Netcracker service data retrieval |
| Netcracker always receives the OCS Customer Key format for customer identity | The CCS Account Holder ID (TMAH format) is not propagated to NC — this applies across all NC-integrated operations (activation, Change MPN, Port In) |

---

## 4. Domain State Model

### 4.1 Subscription Lifecycle

| State | Description |
|-------|-------------|
| Pre-Provisioned | SIM registered in CCS, not yet activated by customer |
| Active | Subscription active on CCS — all services available |
| Barred | One or more service restrictions applied (treatment bar) |
| Deactivated | Subscription terminated on CCS — no services available |

**Transitions:**
- Pre-Provisioned → Active: customer activates SIM (Blank SIM flow or order activation)
- Active → Barred: treatment bar applied (debt, policy violation)
- Barred → Active: treatment bar removed (debt paid, bar lifted)
- Active → Deactivated: deactivation service order completes on CCS
- Barred → Deactivated: deactivation proceeds even with active bars

### 4.2 Service Order Lifecycle (Generic)

| State | Description |
|-------|-------------|
| Created | Service order exists, processing not started |
| In Progress | CCS provisioning underway |
| Completed | All CCS operations successful |
| Provision Rejected | CCS operation failed — terminal state |

### 4.3 Provisioning System Transition

```
OCS (Pre Co-existence)
    ↓
BOTH/MIG (Co-existence)
    ↓
CCS (Post Migration)
```

Each subscription individually transitions from OCS to CCS during migration. The system-level switch tracks the overall programme phase.

---

## 5. Domain Interaction Flow (Conceptual)

### 5.1 New Subscription Activation

```
Order request received (OWS)
        |
        v
Provisioning system determination
        |
        +-- [HUB Prov Sys = OCS] → Provision on OCS
        |
        +-- [HUB Prov Sys = BOTH/MIG]
        |        |
        |        +-- [Existing customer] → Query Customer Prov Sys
        |        |        OCS → Provision on OCS
        |        |        CCS → Provision on CCS
        |        |
        |        +-- [New customer] → Evaluate Tariff Prov Sys
        |                 OCS → Provision on OCS
        |                 CCS → Provision on CCS
        |
        +-- [HUB Prov Sys = CCS] → Provision on CCS
                 |
                 v
        CCS account created (if new customer)
                 |
                 v
        CCS subscription created
                 |
                 v
        Network notified (Netcracker)
                 |
                 v
        Subscription Active
```

### 5.2 Service Order Processing (Generic Pattern)

```
Service change request received
        |
        v
Service order created in HUBVB
        |
        v
Domain evaluates current subscription state in CCS
        |
        +-- [State valid for change] → Apply domain change to CCS
        |        |
        |        +-- [CCS operation successful] → SO → Completed
        |        |
        |        +-- [CCS operation failed] → SO → Provision Rejected
        |
        +-- [State invalid] → SO → Provision Rejected
```

---

## 6. Domain Decision Rules

### Provisioning System Determination (Co-existence)

WHEN the HUB Provisioning System is BOTH/MIG:
- IF the order is for an existing customer, the Customer Provisioning System determines the target
- IF the order is for a new customer, the Tariff Provisioning System determines the target
- IF an explicit OWS Create Order Provisioning System value is provided, it overrides the Tariff Provisioning System

| OWS Create Order Prov Sys | Tariff Prov Sys | Provision On |
|--------------------------|----------------|--------------|
| NULL | OCS | OCS |
| NULL | CCS | CCS |
| OCS | OCS | OCS |
| OCS | CCS | OCS |
| CCS | OCS | CCS |
| CCS | CCS | CCS |

### CCS Error Report

A periodic report captures all service orders that reached a terminal error state (Provision Rejected / Rejected) due to CCS provisioning failures. This report supports operational monitoring across all CCS PAYM domain areas.

---

## 7. Error Conditions (Domain-Level)

The following cross-cutting error patterns apply across all CCS PAYM domain areas:

| Condition | Business Outcome |
|-----------|-----------------|
| Any CCS provisioning operation fails | The affected service order transitions to its terminal error state — no partial provisioning is permitted |
| Netcracker operation fails after CCS provisioning succeeds | The service order transitions to error state — CCS state may already be updated, requiring manual reconciliation |

For domain-specific error conditions, see the respective area context file (e.g., [ccs-paym-subscription-activation.md](ccs-paym-subscription-activation.md), [ccs-paym-tariff-change.md](ccs-paym-tariff-change.md), [ccs-paym-change-bundle.md](ccs-paym-change-bundle.md), [ccs-paym-barring.md](ccs-paym-barring.md), [ccs-paym-deactivation.md](ccs-paym-deactivation.md)).

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| PAYM | Pay Monthly — subscription type with monthly billing cycle |
| PAYG | Pay As You Go (Fusion Essentials) — prepaid-style subscription |
| CCS | Convergent Charging System (Matrixx) — the new charging platform |
| OCS | Online Charging System (Huawei) — the legacy charging platform |
| Billing-Partner API | API Gateway interface between HUBVB and CCS |
| MPN | Mobile Phone Number — the subscriber's phone number |
| Port In | Process of transferring a phone number from another operator to Tesco Mobile |
| Tariff | The subscription's pricing plan defining included services and charges |
| Bundle | A grouped set of allowances (data, voice, SMS) included in or added to a subscription |
| Permitted Bundle | Core monthly data bundle included in the tariff |
| Sweetener | Monthly bonus bundle — voice or data variant |
| Family Perk | Promotional bundle — usage (voice/data), monetary, or Clubcard Points variant |
| Bonus Data Bundle | Additional data add-on bundle |
| One-off Bundle | Temporary bundle with fixed duration |
| Safety Buffer | Consumption limit protecting against excessive monthly spend |
| Treatment Bar | Service restriction applied due to debt or policy violation |
| Bill Cycle | The recurring monthly billing period for a PAYM subscription |
| Rollover | Unused balance carried forward to the next billing period |
| Product Segment | Classification of product type in the Product Segment Configuration table |
| Entity State Configuration | Table defining valid state transitions for domain entities |
| Catalogue Item Type | The discriminating field identifying bundle type in CCS |
| Catalogue Item ID | CCS identifier for the catalogue resource — not unique across bundle types |
| Co-existence | Period when both OCS and CCS are operational for different subsets of subscriptions |
| Customer Provisioning System | Per-customer property recording which charging system manages their subscriptions |
| Tariff Provisioning System | Per-tariff property defining which charging system the tariff is deployable on |
| HUB Provisioning System | System-level switch: OCS / BOTH-MIG / CCS |
| Blank SIM | Pre-provisioned SIM awaiting customer activation |
| Service Order (SO) | A unit of work tracking a domain change through its lifecycle |
| SubDomain | CCS subdomain assignment — determined by customer number parity |

---

## Explicitly Out of Scope for This Document

| Prohibited Content | Belongs In |
|--------------------|------------|
| Test steps or test actions | Test Case / Test Step Library |
| Acceptance Criteria references | Requirement Analysis |
| Jira IDs, story identifiers, work stream numbers | Requirement Analysis |
| Regression history or bug IDs | Test Step Library (Bug Regression section) |
| Execution guidance or verification instructions | Test Case / Test Step Library |
| Payload schemas or field-level rules | Technical Artifacts |
| Migration batch processing details (IP_01, PL_01, MG_01, etc.) | Domain Context — PAYM CCS Migration |
| References to how domain rules are verified | Test Case / Test Step Library |
| Cross-references to other QA artefacts | Not allowed in Domain Context |
