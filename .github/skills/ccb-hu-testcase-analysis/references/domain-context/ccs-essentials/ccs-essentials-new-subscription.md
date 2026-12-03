# Domain Context — CCS Essentials New Subscription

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

CCS Essentials New Subscription is the domain responsible for creating a new Hybrid Essentials subscription on the Convergent Charging System (CCS) when an order is received via OWS with Provisioning System = CCS.

The domain replaces the legacy OCS createSubscriber call with a CCS POST /accounts call via the Billing Partner API. The subscription is created immediately with an Active state. Netcracker receives a createService request with CCS-specific attributes. No Offer Manager call is made at new subscription activation — this is outside the scope of new order activation for Essentials.

For shared concepts (entity identity, Netcracker CCS parameters, CCS System Switch), see [ccs-essentials-overview.md](ccs-essentials-overview.md).

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| OWS | Entry point — receives createOrder request from online channel with provisioningSystem = CCS |
| HUBVB | Orchestrates subscription creation: CCS POST /accounts, NC createService; stores Subscription ID |
| CCS (Matrixx) | Creates account and subscription; returns success or error |
| Billing Partner API | CCS-facing interface used for POST /accounts |
| Netcracker (NC) | Provisions the network service for the new subscription |

### POST /accounts Request Composition

The POST /accounts request is composed using data from the order and reference data tables.

**Identity Fields**

| Field | Value | Source |
|-------|-------|--------|
| `AccountHolderID` | `TMAH<RootBUID>` | HUB — RootBUID |
| `AccountID` | `TMAC<HMbrID>` | HUB — Hierarchy Member ID |
| `createAccount` | `true` | Fixed value (always create account for Essentials for now) |
| `SubscriptionID` | `TMSN<OriginalDGC>` | HUB — OriginalDiscountGroupCode |
| `SubscriberID` | `TMSR<OriginalDGC>` | HUB — OriginalDiscountGroupCode |
| `DeviceID` | `TMDV<OriginalDGC>` | HUB — OriginalDiscountGroupCode |
| `MPN` | Blank SIM MPN | Received from Netcracker Soft Reserve MSISDN call (HUBSOW-630) |

**State Fields**

| Field | Value | Lookup |
|-------|-------|--------|
| `subscriptionState` | Entity State ID for Entity Type = 'Subscription', State = 'Active' | Entity States Reference Table |
| `catalogueItemState` (applies to both Rate Plan CI and Subscription Setup CI) | Entity State ID for Entity Type = 'Offer', State = 'Active' | Entity States Reference Table |

**Catalogue Items — Essentials**

Two Catalogue Item entries are always included in POST /accounts for Essentials:

| CI Description | Catalogue Item ID | Catalogue Item Type | Commercial Product Code | Product Type |
|----------------|------------------|---------------------|------------------------|-------------|
| Rate Plan | `payg_essentials_ratePlan` (from PSC table, Product Segment = Essentials) | `payg_essentials_ratePlan` | Product Segment of Tariff from order | Product Segment of Tariff from order |
| Subscription Setup | `payg_essentials_subscriptionSetup` (from PSC table, Product Segment = Essentials) | `payg_essentials_subscriptionSetup` | Product Segment of Tariff from order | Product Segment of Tariff from order |

> **Account Setup CI** is an optional field and is NOT included in POST /accounts for Essentials.

> **Field name:** `productType` — the attribute was previously called `productSegment`; the correct name per the latest API Gateway YAML is `productType`.

### Subscription ID Storage in HUB

After successful POST /accounts:
- The Subscription ID (`TMSN<OriginalDGC>`) is stored as a new property on the HUB subscription at the same level as the OCS Subscriber Key.
- The OCS Subscriber Key (`TMPAYM<OriginalDGC>S`) continues to be stored alongside the Subscription ID until OCS decommissioning.

### NC createService CCS Attributes

For the full set of Netcracker CCS-specific parameters, see [ccs-essentials-overview.md §2](ccs-essentials-overview.md).

For new subscription createService specifically:
- `pcrfCustom1` = `TM-CCS`
- `onlineChargingSystem` = `CCS`
- OCS createCustomer call: **not made** for CCS subscriptions

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| No OCS createSubscriber call is made for CCS subscriptions | The OCS path is bypassed entirely — CCS POST /accounts replaces it |
| OCS Subscriber Key is still stored for CCS subscriptions | Retained alongside Subscription ID; not used for CCS calls |
| createAccount = true for all Essentials activations (current) | Always create account for Essentials; future requirements may revisit this |
| Account Setup CI is not sent | Optional attribute — excluded for all Essentials POST /accounts calls |
| productType is the correct field name (not productSegment) | Updated per latest API Gateway YAML |
| No Offer Manager call is made at new subscription activation | OM interaction is outside the scope of new order activation for Essentials |

---

## 4. Domain State Model

### Activate Subscription Task — CCS Path

| Step | System Called | Outcome on Failure |
|------|-------------|-------------------|
| CCS POST /accounts | CCS via Billing Partner API | Subscription not created; retry via CCSRETRYLIM |
| NC createService (async) | Netcracker (new TEF BSS API) | Network not provisioned; async error handling |

### Subscription State

| State | Description |
|-------|-------------|
| Pending | Order received; CCS POST /accounts not yet called |
| Completed | POST /accounts succeeded; NC createService sent |
| Activation Failed | CCS POST /accounts failed; retry in progress or limit reached |

---

## 5. Domain Interaction Flow (Conceptual)

```
OWS createOrder received
  - provisioningSystem = CCS
  - CCS System Switch = LIVE
        |
        v
Order accepted; customer and subscription created in HUB
  - Subscription ID (TMSN) stored in HUB
  - OCS Subscriber Key also stored (retained, not used for CCS)
  - Subscription Provisioning System set to 'CCS'
  [No OCS createCustomer call]
        |
        v
CCS POST /accounts (via Billing Partner API)
  - AccountHolderID: TMAH<RootBUID>
  - AccountID: TMAC<HMbrID>
  - SubscriptionID: TMSN<OriginalDGC>
  - SubscriberID: TMSR<OriginalDGC>
  - DeviceID: TMDV<OriginalDGC>
  - subscriptionState: Active (from Entity States table)
  - catalogueItems: Rate Plan CI + Subscription Setup CI (from PSC table)
  [Account Setup CI not sent]
        |
        +-- [CCS response: error?]
        |     YES: Order does not progress → retry via CCSRETRYLIM
        |
        v
NC createService (via new TEF BSS API)
  - pcrfCustom1 = TM-CCS
  - onlineChargingSystem = CCS
  - relatedParty ID = TMPAYM<RootBUID>C (OCS format)
        |
        v
Subscription Active in HUB and CCS
```

---

## 6. Domain Decision Rules

### CCS Routing for New Subscription

- WHEN createOrder is received with provisioningSystem = CCS AND CCS System Switch = LIVE → Post /accounts is called; OCS createSubscriber is not called.
- WHEN createOrder is received with provisioningSystem = OCS → Legacy OCS path applies; CCS is not called.

### POST /accounts Composition

- WHEN Product Segment of Tariff = Essentials → Rate Plan CI and Subscription Setup CI are included; Account Setup CI is not included.
- WHEN `subscriptionState` is needed → read Entity States Reference Table for Entity Type = 'Subscription' and State = 'Active'.
- WHEN `catalogueItemState` is needed → read Entity States Reference Table for Entity Type = 'Offer' and State = 'Active'.
- WHEN `catalogueItemId` or `catalogueItemType` is needed → read PSC Reference Data table by Product Segment and CI Description.

### Error Handling

- WHEN POST /accounts fails → Activate Subscription Task does not progress; CCSRETRYLIM retries apply.
- WHEN NC createService fails → NC retry mechanism applies (separate from CCS retry).

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| CCS POST /accounts fails | Subscription activation does not complete; retry governed by CCSRETRYLIM |
| CCS System Switch = OFF when CCS order received | Order rejected at ordering stage |
| NC createService synchronous error | Error detail from faultDetails displayed in Service Order Events |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| POST /accounts | Billing Partner API operation creating CCS account holder, account, and subscription in a single request |
| createAccount | Boolean in POST /accounts request; set to true for Essentials |
| Subscription ID | TMSN\<OriginalDGC\> — CCS identifier for the subscription; stored in HUB after successful POST /accounts |
| OCS Subscriber Key | TMPAYM\<OriginalDGC\>S — legacy OCS identifier; retained on CCS subscriptions but not used in CCS calls |
| Entity States Reference Table | Reference data table (OF_01) mapping entity type + state name to Entity State ID strings used in CCS requests |
| PSC Reference Data | Product Segment Catalogue table mapping Product Segment + CI Description to Catalogue Item IDs and Types |
| Rate Plan CI | Catalogue Item representing the rate plan; included in POST /accounts for all Essentials subscriptions |
| Subscription Setup CI | Catalogue Item representing subscription setup; included in POST /accounts for all Essentials subscriptions |
| Account Setup CI | Optional Catalogue Item for account setup; NOT sent for Essentials |
| productType | Attribute name for product segment in CCS requests (updated from productSegment per API Gateway YAML) |
