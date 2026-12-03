# Domain Context — CCS PAYM Usage Summary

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

CCS PAYM Usage Summary is the domain responsible for retrieving and calculating real-time usage data for Pay Monthly subscriptions from the Convergent Charging System (CCS).

Usage summary provides the current state of allowance consumption — how much voice, text, data, and monetary balance (Safety Buffer / High Usage Limit) has been used since the last bill. The domain replaces the legacy OCS queryFreeUnit mechanism with a CCS-native balance query. Usage data is retrieved from CCS and transformed into a format consumable by customer-facing channels.

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| SCWS | Self-Care Web Service — receives usage summary requests from customer-facing channels |
| HUBVB | Orchestration engine — retrieves balance data from CCS and calculates usage values |
| CCS (Matrixx) | Convergent Charging System — authoritative source of real-time balance and allowance data |
| Billing-Partner API | CCS-facing interface — selected-balances search operation |

### Balance Query Model

CCS balance data is retrieved via the selected-balances search service. The query distinguishes two categories:

| Balance Category | Description |
|-----------------|-------------|
| Product-specific balance | Tied to a specific product (by CatalogueItemType) — e.g., tariff allowances, one-off bundles |
| Shared balance | Not tied to a specific product — e.g., High Usage Limit |

### CCS Balance Types

| Balance Type | Allowance | Unit |
|-------------|-----------|------|
| Voice Balance | Voice minutes | MIN |
| Text Balance | Text messages | UNIT |
| Data Balance | Data usage | MB |
| Monetary Balance | High Usage Limit / Safety Buffer | Currency (£) |

### Usage Calculation Formulas

For each balance element successfully retrieved from CCS:

| Metric | Formula | Explanation |
|--------|---------|-------------|
| How Much Used | thresholdLimit + Amount | Amount is negative — addition gives a positive "used" count |
| How Much Remaining | CreditLimit − Amount | CreditLimit is zero for PAYM — subtraction of negative gives positive remaining |
| Total Allowance | thresholdLimit | The full allocation for the balance |

> **Critical rule:** Amount is a negative value in CCS. It tracks "how much allowance is left" as a negative number. The absolute value of Amount equals the remaining allowance. thresholdLimit is always greater than or equal to |Amount|.

### Product-to-Balance Mapping (OF_13 Configuration)

The system maintains a configuration table (OF_13) that maps each product's CatalogueItemType and balance category to the appropriate balance types.

| CatalogueItemType | Balance Category | Balance Types Queried |
|-------------------|-----------------|----------------------|
| `paym_allowances` | Product-specific | Voice, Text, Data |
| `paym_oneOff_data` | Product-specific | Data |
| `paym_familyPerk_voice` | Product-specific | Voice |
| `paym_familyPerk_data` | Product-specific | Data |
| `paym_sweetener_voice` | Product-specific | Voice |
| `paym_sweetener_data` | Product-specific | Data |
| `paym_doubleData` | Product-specific | Data |
| High Usage Limit / Safety Buffer | Shared | Monetary |

**Balance query construction rules:**
- WHEN a product has a product-specific balance, both the CatalogueItemType and balance types are included in the query.
- WHEN a balance is shared (not product-specific), only the balance type is included — no CatalogueItemType.
- The Safety Buffer value is derived from the same Monetary Balance as the High Usage Limit.

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Usage summary is only retrieved from CCS for PAYM subscriptions | Hybrid and Essentials subscriptions do not use the CCS balance query |
| Amount is always a negative value in CCS balance responses | Represents remaining allowance as a negative number |
| CreditLimit is zero for all Pay Monthly balance types | SB/HUL credit limits are set separately — balance template CreditLimit is always 0 |
| thresholdLimit represents the total allowance allocation | Always greater than or equal to the absolute value of Amount |
| OF_13 configuration determines which balance types to query for each product | The mapping from CatalogueItemType to balance types is configuration-driven |
| Each balance element in the response is independently calculated | Voice, Text, Data, and SB/HUL are separate calculations from separate response elements |

---

## 4. Domain State Model

Usage summary is a stateless query operation — it does not modify domain state. The relevant states are:

### Balance Response States

| State | Description |
|-------|-------------|
| Success | Balance data retrieved successfully — usage calculation proceeds |
| Error | Balance query failed — error propagated to requesting channel |
| Partial | Some balance elements returned Ok, others missing — usage calculated for available elements only |

### Usage Display State

| State | Description |
|-------|-------------|
| Full Allowance Remaining | Amount equals negative thresholdLimit — nothing used |
| Partial Usage | Amount is between 0 and negative thresholdLimit — some usage consumed |
| Fully Used | Amount is 0 — entire allowance consumed |
| Over-Limit | Amount is positive — usage exceeded allowance (SB/HUL scenario) |

---

## 5. Domain Interaction Flow (Conceptual)

```
Usage summary request received (SCWS)
        |
        v
Subscription provisioning system determined
        |
        +-- [CCS PAYM subscription?]
        |     NO:  Legacy OCS flow (outside this domain)
        |     YES: Proceed with CCS balance query
        |
        v
Active products identified for the subscription
  - Tariff allowances, permitted bundles, one-off bundles,
    family perks, sweeteners, bonus data
        |
        v
OF_13 configuration lookup
  - Each active product mapped to CatalogueItemType + balance category
  - Balance types determined for each product
        |
        v
Balance query constructed
  - Product-specific balances: CatalogueItemType + balance types for each product
  - Shared balances: balance type only (Monetary Balance for HUL)
        |
        v
Selected-balances search sent to CCS
        |
        v
Response processed — for each successfully retrieved balance element:
  - Used = thresholdLimit + Amount
  - Remaining = CreditLimit − Amount
  - Total = thresholdLimit
        |
        v
Usage values aggregated by allowance type:
  - Voice (MIN): sum across all Voice Balance elements
  - Text (UNIT): sum across all Text Balance elements
  - Data (MB): sum across all Data Balance elements
  - SB/HUL (£): from Monetary Balance element
        |
        v
Usage summary returned to requesting channel
```

---

## 6. Domain Decision Rules

### Subscription Routing

- WHEN the subscription is CCS PAYM, the system uses the CCS selected-balances service.
- WHEN the subscription is Hybrid or Essentials, the CCS balance query is not used — legacy mechanisms apply.

### Balance Query Construction

- WHEN a product has a product-specific balance (per OF_13), the system includes both the CatalogueItemType and the balance types in the query.
- WHEN a balance is shared (not product-specific per OF_13), only the balance type is included — no CatalogueItemType.
- WHEN multiple products share the same CatalogueItemType (e.g., multiple `paym_allowances` entries), they are grouped into a single query element with combined balance types.
- WHEN the subscription has a Safety Buffer or High Usage Limit, only the Monetary Balance is queried as a shared balance — the SB value is derived from the same balance.

### Response Processing

- WHEN a balance element is successfully retrieved, usage is calculated using the standard formulas.
- WHEN a balance element fails to be retrieved, that element is excluded from the usage calculation.
- WHEN the Amount value is negative (normal case), the used value is thresholdLimit + Amount (positive result).
- WHEN the Amount value is positive (over-limit), this indicates usage has exceeded the allowance — applicable to SB/HUL scenarios.

### Aggregation Rules

- WHEN multiple balance elements share the same balance type but different CatalogueItemTypes, they are reported separately per CatalogueItemType.
- Each balance element is associated with the specific commercial product code, identifying which product contributed the balance.

### Error Handling

- WHEN the selected-balances service fails entirely, the usage summary request returns an error to the requesting channel.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| Selected-balances service call fails | Usage summary not available — error returned to requesting channel |
| Individual balance retrieval fails | Individual allowance type excluded from usage calculation |
| Subscription is not CCS PAYM | CCS balance query not applicable — request routed to legacy flow |
| No active products found for the subscription | Empty usage summary returned — no balance data to query |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Usage Summary | Real-time display of allowance consumption since the last bill — voice, text, data, and SB/HUL |
| Selected-Balances | CCS balance query service — retrieves current allowance and monetary balance state |
| Voice Balance | CCS balance type for voice minutes (MIN) |
| Text Balance | CCS balance type for text messages (UNIT) |
| Data Balance | CCS balance type for data usage (MB) |
| Monetary Balance | CCS balance type for High Usage Limit / Safety Buffer (Currency £) |
| Product-Specific Balance | Balance tied to a specific product — queried with CatalogueItemType |
| Shared Balance | Balance not tied to a specific product — queried by balance type only |
| Amount | CCS balance value — negative number representing remaining allowance |
| thresholdLimit | CCS balance value — total allowance allocation |
| CreditLimit | CCS balance value — always zero for PAYM balance types |
| OF_13 Configuration | Reference data table mapping CatalogueItemType + balance category to balance types |
| Commercial Product Code | Identifier associating a balance element with the specific product that contributed it |
| Safety Buffer (SB) | Monetary allowance — customer spend limit before service restrictions apply |
| High Usage Limit (HUL) | Monetary threshold — maximum spend before service is restricted |
