# Domain Context — CCS Essentials (Overview)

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

CCS Essentials is the domain governing the integration between TM-HUB and the Convergent Charging System (CCS) for the Tesco Mobile Hybrid Essentials product. Essentials is a pre-paid hybrid subscription provisioned exclusively via the online channel using Blank SIM functionality, replacing the prior OCS provisioning path.

The domain establishes how HUB creates, changes, and terminates Essentials subscriptions in CCS via the API Gateway (Billing Partner API), and how the SIM pre-provisioning lifecycle is extended to support CCS as a charging system alongside the existing OCS path.

CCS functionality is activated by a global CCS System Switch. When the switch is LIVE, orders with Provisioning System = CCS are accepted. When OFF, such orders are rejected.

This overview defines shared concepts, identity schemes, Netcracker CCS parameters, and invariants that apply across all Essentials functional areas. Each functional area is detailed in a dedicated file — see [README.md](README.md).

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| OWS | Ordering Web Services — entry point for new Essentials orders from online channel |
| HUBVB | Orchestration engine — manages order and service order lifecycle, sequences CCS and NC operations |
| CCS (Matrixx) | Convergent Charging System — authoritative record of subscription state for Essentials subscriptions |
| OCS (Huawei) | Online Charging System — legacy charging platform; active for OCS subscriptions until decommissioned |
| API Gateway | TM's integration layer mediating calls between HUB and CCS |
| Billing Partner API | The API Gateway API used for CCS operations; includes /accounts, /subscription/number, /subscription/status, /subscribers endpoints |
| Netcracker (NC) | Network management — provisions, modifies, and deletes the network service for all subscriptions regardless of charging system |
| Offer Manager (OM) | Product configuration — manages Hybrid Account sync; called during SIM pre-provisioning and SIM activation |
| CARE / Hub.net | Customer management portal — exposes subscription state, SIM pre-provisioning summary, and service order history |
| Oakwood / Real Digital | SIM distributors — provide SIM batch files for pre-provisioning |

### CCS Entity Identity Scheme

All CCS entity IDs are derived from HUB key values at the time of subscription or pre-provisioning creation and are stored in HUB for subsequent operations.

| Entity | CCS ID Format | Source |
|--------|--------------|--------|
| Account Holder | `TMAH<RootBUID>` | RootBUID from HUB |
| Account | `TMAC<HMbrID>` | Hierarchy Member ID from HUB |
| Subscription | `TMSN<OriginalDiscountGroupCode>` | OriginalDGC (Inventory ID) from HUB |
| Subscriber (User) | `TMSR<OriginalDiscountGroupCode>` | OriginalDGC from HUB |
| Device | `TMDV<OriginalDiscountGroupCode>` | OriginalDGC from HUB |

> **OCS Subscriber Key** (`TMPAYM<OriginalDGC>S`) is retained in HUB for all CCS subscriptions until OCS is decommissioned. It is never used in CCS API calls.

> **Netcracker relatedParty ID**: always uses the OCS Customer Key format `TMPAYM<RootBUID>C` for all subscriptions — including CCS Essentials. The earlier change to send `TMAH<RootBUID>` was reverted across all NC flows (new subscription, MPN change, Port In, deactivation, barring).

### CCS System Switch

| Switch State | Behavior |
|-------------|---------|
| LIVE | CCS orders (provisioningSystem = CCS) are accepted and processed |
| OFF | CCS orders are rejected at order entry with an error response |

The switch is a temporary control mechanism. When set for a specific environment (e.g., UAT2), it allows CCS end-to-end testing without affecting production.

### Entity States Reference Data

The Entity States Reference Table defines the state identifiers used in CCS API requests. State IDs are strings confirmed by TM.

| Entity Type | Entity State | Entity State ID |
|-------------|-------------|-----------------|
| Subscription | Pre-Active | `PreActive` |
| Subscription | Active | `Active` |
| Subscription | Cancelled | `Cancelled` |
| Offer | Pre-Active | `PreActive` |
| Offer | Active | `Active` |
| Offer | Cancelled | `Cancelled` |

- `subscriptionState` in POST /accounts is populated from this table by matching Entity Type = **Subscription** and the required state name.
- `catalogueItemState` in POST /accounts is populated by matching Entity Type = **Offer**.

### PSC Reference Data (Essentials)

The Product Segment Catalogue (PSC) reference table maps Product Segment and CI Description to Catalogue Item IDs and Types. For Essentials subscriptions, two CatalogueItems are always included in POST /accounts.

> **HUBVB table name:** The reference table is visible in HUBVB under the name **"CCS Product Segment Properties"** (analogous to the OCS "Magento Bundle and Allowance Mapping Property Set"). The same table also contains PayMonthly rows; only the Essentials rows are relevant to this domain.

The full column structure of the table is:

| Product Segment | Discount Method Type | Catalog Item Description | Include Allowance Data Type | Offer Type | Catalogue Item ID | Catalogue Item Type |
|----------------|---------------------|--------------------------|----------------------------|------------|-------------------|---------------------|
| Essentials | _(empty)_ | Subscription Setup | _(empty)_ | Subscription | `payg_essentials_subscriptionSetup` | `payg_essentials_subscriptionSetup` |
| Essentials | _(empty)_ | Rate Plan | _(empty)_ | Offer | `payg_essentials_ratePlan` | `payg_essentials_ratePlan` |

HUB looks up rows by **Product Segment = Essentials** and **Catalog Item Description** to obtain the `Catalogue Item ID` and `Catalogue Item Type` values to send in POST /accounts.

> **Account Setup CI** is optional and is NOT sent by HUB for Essentials.

### Netcracker CCS-Specific Parameters

The following parameter changes apply to all Netcracker requests for CCS Essentials subscriptions across createService, modifyService, and deleteService operations. These are shared across all functional areas.

| Change | CCS Value | OCS Value |
|--------|-----------|-----------|
| `pcrfCustom1` | `TM-CCS` | `TESCO` |
| `onlineChargingSystem` | `CCS` | Not present |
| TEF BSS API version | New version (uses `/service-orders/{id}`) | Existing version |
| Synchronous error format | New format (via `faultDetails`) | Existing format |
| `relatedParty ID` | `TMPAYM<RootBUID>C` (OCS format retained) | `TMPAYM<RootBUID>C` |

The `pcrfCustom1` value `TM-CCS` is stored in a dedicated CCS Configuration Property ('pcrfCustom1 for CCS'), making it configurable.

**Fault Details (CR_04):** When Netcracker `/service-orders` returns an error response containing a `faultDetails` element, HUB extracts the `value` parameter from `faultDetails` and displays it in the Service Order Events section. This provides human-readable error codes (e.g., `OMRA-2008`, `code:10-0-100352`) to support error diagnosis.

### getSubscriptionSummary — ChargingSystem Section (WS_01)

All subscriptions (CCS and OCS) include a `chargingSystem` element in the getSubscriptionSummary response.

| Attribute | CCS Subscription | OCS Subscription |
|-----------|-----------------|-----------------|
| `name` | `CCS` | `OCS` |
| `SubscriptionId` | `TMSN<OriginalDGC>` | `TMPAYM<OriginalDGC>S` (OCS Subscriber Key) |
| `ChargingAccountId` | `TMAC<HMbrID>` | Not present |

> The legacy `ocsSubscriberKey` field in getSubscriptionSummary and getAccountSummary continues to return the OCS Subscriber Key for all subscriptions (including CCS) until OCS is decommissioned.

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| OCS Subscriber Key is always populated for CCS subscriptions | Retained on all CCS Essentials subscriptions until OCS decommissioned; not used in CCS API calls |
| Netcracker always receives OCS Customer Key format for relatedParty | `TMPAYM<RootBUID>C` applies to createService, modifyService, deleteService, and barring requests — the TMAH format was reverted per CR_01 |
| CCS functionality activates only when Provisioning System = 'CCS' | All CCS API calls are conditional on the subscription's Provisioning System property being 'CCS'; OCS subscriptions follow legacy processing |
| A CCS Essentials account contains exactly one subscription | CCS account-level delete is always triggered alongside subscription delete during any deletion operation |
| CCS System Switch must be LIVE for CCS orders to be accepted | When OFF, all orders with provisioningSystem = CCS are rejected at entry |
| Entity State IDs are strings, not integers | TM confirmed the Entity State ID values are strings (e.g., 'Active', 'PreActive'); numeric values in early design were replaced |
| pcrfCustom1 = TM-CCS distinguishes CCS from OCS in Netcracker | This value is stored in the 'pcrfCustom1 for CCS' CCS Configuration property and used in all NC requests for CCS subscriptions |
| Account Setup CI is not sent to CCS for Essentials | Optional attribute — removed from POST /accounts for Essentials (CR_02) |
| productType (not productSegment) is the correct attribute name | The attribute name was updated from productSegment to productType per the latest API Gateway YAML (CR_02) |

---

## 4. Domain State Model

### CCS Subscription Lifecycle

| State | Entered When | Description |
|-------|-------------|-------------|
| Pre-Active | POST /accounts with subscriptionState = PreActive (SIM pre-provisioning) | Subscription registered in CCS before SIM activation |
| Active | POST /accounts with subscriptionState = Active (new order) OR PATCH /subscription/status = Active (SIM activation) | Subscription live |
| Cancelled | PATCH /subscription/status = Cancelled (deactivation deregistration or SIM de-provisioning) | Subscription marked for deletion; Offer Manager soft-delete triggered |
| Deleted | DELETE /subscribers + DELETE /accounts | Subscription, subscriber, device, and account removed from CCS |

---

## 5. Domain Interaction Flow (Conceptual)

See individual domain files for detailed flows per functional area. All flows share the following pattern:

```
Order or Service Order received
        |
        v
Is Provisioning System = CCS?
        |
        +-- NO:  Legacy OCS / NC-only flow
        |
        +-- YES: CCS API Gateway (Billing Partner API) call
                  |
                  v
                 Success: SO / order progresses to next step
                 Failure: SO / order transitions to error state → CCSRETRYLIM retries
```

---

## 6. Domain Decision Rules

### CCS vs OCS Routing

- WHEN a new Essentials order has provisioningSystem = CCS AND CCS System Switch = LIVE → CCS POST /accounts is called; OCS createSubscriber is not called.
- WHEN a new Essentials order has provisioningSystem = CCS AND CCS System Switch = OFF → order is rejected.
- WHEN a service order is processed AND subscription Provisioning System = CCS → CCS-specific service is called instead of the OCS equivalent.

### Netcracker pcrfCustom1 and onlineChargingSystem

- WHEN any NC request (createService, modifyService, deleteService, barring) is made for a CCS subscription → pcrfCustom1 = TM-CCS and onlineChargingSystem = CCS are included.
- WHEN the same NC flows run for OCS subscriptions → pcrfCustom1 = TESCO and onlineChargingSystem is absent.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| CCS API call fails (any flow) | Operation does not progress; retry governed by CCSRETRYLIM |
| CCS System Switch = OFF when CCS order received | Order rejected at entry |
| Netcracker `/service-orders` returns error with faultDetails | Error code-value from faultDetails displayed in Service Order Events for diagnostics |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| CCS | Convergent Charging System — TM's billing platform replacing OCS for Essentials |
| OCS | Online Charging System — legacy billing platform; retained until decommissioned |
| API Gateway | TM's integration layer mediating calls between HUB and CCS |
| Billing Partner API | The CCS-facing API exposing /accounts, /subscription/number, /subscription/status, /subscribers |
| Provisioning System | Subscription-level property: 'CCS' or 'OCS' — determines which charging system receives service calls |
| CCS System Switch | Global property: LIVE (CCS orders accepted) or OFF (rejected) |
| TMSN | CCS Subscription ID prefix: TMSN\<OriginalDGC\> |
| TMSR | CCS Subscriber ID prefix: TMSR\<OriginalDGC\> |
| TMDV | CCS Device ID prefix: TMDV\<OriginalDGC\> |
| TMAC | CCS Account ID prefix: TMAC\<HMbrID\> |
| TMAH | CCS Account Holder ID prefix: TMAH\<RootBUID\> |
| OriginalDGC | Original Discount Group Code — HUB inventory identifier used for CCS entity IDs |
| HMbrID | Hierarchy Member ID — used to derive TMAC |
| RootBUID | Root Business Unit ID — used to derive TMAH |
| OCS Subscriber Key | TMPAYM\<OriginalDGC\>S — legacy OCS identifier; retained on CCS subscriptions but not used in CCS calls |
| PSC | Product Segment Catalogue — reference table mapping Product Segment + CI Description to CCS Catalogue Item IDs |
| Entity States Table | Reference data table (OF_01) mapping entity type + state name to Entity State ID strings sent in CCS requests |
| TEF BSS API | TM API Gateway service spec for Netcracker /serviceOrder calls; CCS subscriptions use a new version |
| faultDetails | Structured error detail in Netcracker /service-orders response for CCS subscriptions; provides error code and value |
| pcrfCustom1 | Netcracker characteristic identifying charging system: TM-CCS for CCS, TESCO for OCS |
| onlineChargingSystem | Netcracker request parameter set to 'CCS' for CCS subscriptions; absent for OCS |
| CCSRETRYLIM | System property defining maximum CCS API call retry attempts (equivalent to OCSRETRYLIM for OCS) |
| Essentials | The Tesco Mobile Hybrid Essentials product — pre-paid hybrid subscription on CCS |
| Blank SIM | A SIM pre-provisioned before assignment to a customer; activated via /sim/activate |
