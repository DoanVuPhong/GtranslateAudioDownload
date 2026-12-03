# Domain Context -- Ordering

> **Status: ACTIVE**
> Updated to reflect BLANK SIM Order Changes (CHSOW-166). See [blank-sim/](blank-sim/) for full BLANK SIM domain context.
> This file covers the general ordering domain. For BLANK SIM specific processing rules, load the blank-sim domain context files.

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

The Ordering domain governs the lifecycle of subscription orders  NEW activations and UPGRADE changes  across all sales channels. An order is initiated via an external request and results in a subscription reaching its target state: newly active, upgraded, or pending stock availability.

The domain manages SIM allocation, MPN assignment, provisioning system routing (OCS or CCS), and distributor coordination. Sales channel determines which distributors are involved and the origin of SIM and MPN data.

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| OWS | External entry point  the interface through which order requests are submitted |
| HUBVB | Order processing engine — governs service order state transitions and provisioning responsibility |
| CARE | Customer portal  exposes subscription state and service order lifecycle |
| Oakwood | SIM distributor  governs SIM allocation for online, telesales, and CSA orders |
| NC (Netcracker) | Network provisioning controller  governs subscription provisioning state |
| OCS | Online Charging System  provisioning target for legacy subscriptions |
| CCS | Convergent Charging System  provisioning target for PAYM subscriptions |
| Discovery Services | eSIM provisioning capability  governs eSIM allocation and assignment |
| Real Digital | Hybrid/Fusion SIM distributor for PAYG subscriptions |

### Order Types

| Order Type | Description |
|------------|-------------|
| NEW | Creates a new subscription  applicable to new or existing customers |
| UPGRADE | Changes the tariff on an existing subscription |
| Pre-Order | Order placed when a product is not yet in stock |
| Back-Order | Order placed when an in-stock product is temporarily unavailable |

### SIM Distributors

| Distributor | Description |
|-------------|-------------|
| OAKWOOD | Governs SIM allocation for online, telesales, and CSA channels |
| None / NONE | No distributor  SIM and MPN data originate directly from the order request (instore). For BLANK SIM instore orders, `NONE` must be explicitly set as an OWS XSD enumeration to prevent defaulting to OAKWOOD. See [Blank SIM domain](blank-sim/blank-sim-overview.md). |
| DS (Discovery Services) | Governs eSIM allocation across all channels |
| REAL_DIGITAL | Governs Hybrid/Fusion SIM allocation for PAYG subscriptions |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Instore orders do not involve a SIM distributor | MPN and SSN originate directly from the order request |
| Online, telesales, and CSA orders involve Oakwood unless DS or Real Digital is applicable | SIM allocation responsibility is distributor-governed for these channels |
| When MPN is absent from the order request, it is assigned by NC | For online and telesales channels: NC assigns MPN via Soft Reserve when MPN is not in the request. For instore BLANK SIM orders: NC Soft Reserve is no longer performed; MPN must be present in the order. See [Blank SIM domain](blank-sim/blank-sim-overview.md). |
| NC provisioning does not occur during the Upgrade Tariff phase | Provisioning responsibility is deferred until the provision conditions are satisfied |
| PRE_PROVISIONED SIM type requires no NC provisioning | SIMs in this type are pre-activated by the distributor |

---

## 4. Domain State Model

### Subscription States

| State | Description |
|-------|-------------|
| Pending | Order exists; provisioning has not yet completed |
| Active | Subscription is live and fully provisioned |
| Inactive | Subscription is deactivated  applies to the prior subscription after an upgrade |

### Service Order States

| State | Description |
|-------|-------------|
| In Progress | SO exists and provisioning conditions are being evaluated |
| Provision Wait | SO is in a holding state  a prerequisite condition has not yet been satisfied |
| Completed | SO has reached its terminal success state |
| Failed | SO has reached its terminal failure state |

### Order-Level States

| State | Description |
|-------|-------------|
| Order Created | Order exists; downstream state transitions have not yet begun |
| Pre-Order / Back-Order Pending | Order exists; stock availability is not yet satisfied |

---

## 5. Domain Interaction Flow (Conceptual)

An order transitions through states as the domain resolves the conditions necessary for each state to be satisfied.

```
Order Created
  |
  + [Distributor allocation condition -- if applicable]
  + [MPN assignment condition -- if applicable]
  + [SSN availability condition -- if applicable]
  |
  + Activation / Upgrade SOs: In Progress
  |
  + [Provisioning conditions satisfied]
  |
  v
Subscription state target reached (Active / Inactive)
SOs: Completed
```

### Conditions That Must Be Satisfied Per Order Type

| Order Type | Distributor Condition | MPN Condition | SSN Condition | Provisioning Condition |
|---|---|---|---|---|
| NEW -- Online / Telesales / CSA (Oakwood) | SIM resource must become available via Oakwood | MPN must be present or assigned | SSN must become available from distributor | All preceding conditions satisfied |
| NEW -- Instore | Not applicable | MPN must be present in order request | SSN must be present in order request | All preceding conditions satisfied |
| NEW -- eSIM (DS) | eSIM resource must become available via Discovery Services | MPN must be present or assigned | SSN/ICCID must be associated with eSIM resource | All preceding conditions satisfied |
| UPGRADE -- With SIM | SIM resource must become available (online/telesales) | Not applicable | SSN must become available from distributor | All preceding conditions satisfied |
| UPGRADE -- No SIM | Not applicable | Not applicable | Existing SSN retained | All preceding conditions satisfied |
| eSIM UPGRADE -- Install Event | eSIM resource must become available | Not applicable | SSN associated with eSIM resource | Install event condition must be resolved; all preceding conditions satisfied |
| Pre-Order / Back-Order | Not applicable | Not applicable | Not applicable | Stock availability condition must be satisfied before order resumes |

> **Scope boundary:** Step sequences, distributor interactions, and provisioning choreography are execution-level detail and are not described in this document.

---

## 6. Domain Decision Rules

### Sales Channel Routing Rules

| Sales Channel | SIM Distributor | MPN Origin | SSN Origin |
|---|---|---|---|
| Online | Oakwood | NC assigns from distributor response | Becomes available from Oakwood |
| Telesales | Oakwood | NC assigns from distributor response | Becomes available from Oakwood |
| CSA | Oakwood | NC assigns from distributor response | Becomes available from Oakwood |
| Instore | None (no distributor) | Present in order request | Present in order request |
| eSIM (any channel) | Discovery Services | NC assigns or present in request | SSN/ICCID associated with eSIM resource via DS |

### Provisioning System Routing Rules

| Subscription Type | Provisioning Target |
|---|---|
| PAYM | CCS (Convergent Charging System) |
| Legacy / other | OCS (Online Charging System) |

### SIM Type Rules

| SIM Type | NC Provisioning Required | Notes |
|---|---|---|
| HUBVB Managed | Applicable | Provisioning responsibility is assigned to NC |
| PRE_PROVISIONED | Not applicable | SIM is pre-activated by the distributor; NC provisioning responsibility does not apply |

### UPGRADE Routing Rules

| UPGRADE Scenario | Distributor Condition | SSN Handling |
|---|---|---|
| UPGRADE with SIM (online/telesales) | SIM resource must become available via Oakwood | New SSN is issued by distributor |
| UPGRADE without SIM | No distributor condition | Existing SSN is retained |

### Pre-Order / Back-Order Resumption Rule

An order placed as Pre-Order or Back-Order remains in a holding state until the stock availability condition is satisfied. When that condition is satisfied, the order resumes the normal NEW activation flow.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|---|---|
| Distributor allocation condition not satisfied (Oakwood / DS / Real Digital) | SO remains in Provision Wait; subscription does not progress to its target state |
| MPN not present in instore order request | Domain cannot complete the order; order cannot progress past creation |
| SSN not available from distributor | SO remains in Provision Wait; provisioning cannot proceed |
| NC provisioning conditions not satisfied | SO remains in Provision Wait or transitions to Failed state depending on retry behaviour |
| eSIM installation condition remains unresolved | Subscription remains in Pending state; the eSIM UPGRADE Install Event SO does not complete |
| PRE_PROVISIONED SIM type detected but configuration is absent | Provisioning responsibility cannot be resolved; SO cannot complete |
| Stock availability condition not satisfied (Pre-Order / Back-Order) | Order remains in Pre-Order / Back-Order holding state indefinitely |

---

## 8. Domain Glossary

| Term | Meaning |
|---|---|
| OWS | External entry point -- the interface through which order requests are submitted |
| HUBVB | Order processing engine that governs service order state transitions and provisioning responsibility routing |
| CARE | Customer portal that exposes subscription state and service order lifecycle |
| Oakwood | SIM distributor for online, telesales, and CSA channels; governs SIM allocation and SSN availability |
| NC (Netcracker) | Network provisioning controller; governs subscription provisioning state and MPN assignment |
| OCS | Online Charging System -- provisioning target for legacy subscriptions |
| CCS | Convergent Charging System -- provisioning target for PAYM subscriptions |
| DS (Discovery Services) | eSIM provisioning capability; governs eSIM resource allocation and ICCID/SSN assignment |
| Real Digital | Hybrid/Fusion SIM distributor for PAYG subscriptions |
| MPN | Mobile Product Number -- the product identifier assigned to a subscription at provisioning |
| SSN | SIM Serial Number -- the physical SIM identifier; must be available and matched to a subscription before provisioning can complete |
| ICCID | Integrated Circuit Card Identifier -- the eSIM equivalent of SSN; used in eSIM orders managed via Discovery Services |
| EID | eUICC Identifier -- the hardware identifier for an eSIM-capable device; required for eSIM order processing via DS |
| NC MPN Assignment | The process by which NC assigns an MPN to a subscription when MPN is absent from the original order request (applicable to online, telesales, and CSA channels) |
| eSIMDigital | The domain service layer responsible for eSIM profile management in conjunction with Discovery Services |
| NEW | Order type that creates a new subscription |
| UPGRADE | Order type that changes the tariff on an existing subscription |
| Pre-Order | Order placed when a target product is not yet in stock; transitions to normal flow when stock condition is satisfied |
| Back-Order | Order placed when an in-stock product is temporarily unavailable |
| SO (Service Order) | The internal domain object that tracks the lifecycle of a single provisioning operation within an order |
| Provision Wait | SO state indicating the SO is waiting for a prerequisite condition (allocation, SSN, provisioning) to be satisfied |
| PRE_PROVISIONED | SIM type indicating the SIM is pre-activated by the distributor; NC provisioning responsibility does not apply for this type |
| HUBVB Managed | SIM type indicating provisioning responsibility is assigned to NC via HUBVB |


