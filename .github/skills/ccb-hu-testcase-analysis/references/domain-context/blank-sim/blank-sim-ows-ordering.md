# Domain Context — Blank SIM Order Changes: OWS Ordering

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [blank-sim-overview.md](blank-sim-overview.md) for shared concepts, invariants, and scope boundaries before reading this file.

---

## 1. Domain Overview

OWS Create Order processing is modified to support the new Blank SIM process across all relevant order scenarios. Eight order scenarios are defined based on Order Type, Sales Channel, and MPN availability. UPGRADE scenarios require no changes; only NEW order scenarios are affected.

The three changed areas are:

1. **Online / Telesales / Care (CSA) NEW orders** — Activation SO creation is deferred, giving Hansen time to receive the SSN from Oakwood. The MPN is taken from the order request or obtained via NC Soft Reserve and is included in the Oakwood Confirm request.
2. **Instore NEW orders** — The NC Soft Reserve call is removed. The MPN from the Create Order request is used directly. A new `NONE` SIM Distributor value is used to prevent the field from defaulting to OAKWOOD and causing an unintended Oakwood Confirm request.
3. **Pre/Back-Order NEW (no MPN)** — NC Soft Reserve is moved from initial order creation to order resume (after stock becomes available). This prevents the reserved MPN from expiring during the waiting period.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| NONE Distributor | A new OWS XSD enumeration for SIM.Distributor. Used for instore BLANK SIM orders to explicitly signal no distributor involvement. Without this value, setting SIM.Type or SIM.SSN causes the field to default to OAKWOOD, which would incorrectly trigger an Oakwood Confirm request for instore orders. |
| Oakwood Confirm MPN Inclusion | For BLANK SIM orders with Distributor = OAKWOOD and an available MPN (from order or NC Soft Reserve), the MPN is included in the Oakwood Confirm request. Previously, Oakwood printed the MPN on pre-provisioned SIM pack labels; blank SIM packs carry no MPN, so Hansen must supply it in the Confirm request. |
| MPN from Order Request | When the MPN is present in the Create Order request, it is used directly for provisioning. For online orders, this MPN is also sent in the Oakwood Confirm request. |
| NC Soft Reserve (Online) | For online NEW BLANK SIM orders where the MPN is not in the Create Order request, NC Soft Reserve is performed during OWS synchronous processing to obtain an MPN. The reserved MPN is included in the Oakwood Confirm request. |
| NC Soft Reserve (Pre/Back-Order, deferred) | For Pre/Back-Order NEW BLANK SIM orders without MPN, NC Soft Reserve is deferred to order resume — after stock becomes available. This prevents MPN expiry during the potentially lengthy waiting period. |
| Activation SO Deferral (Online NEW) | For online BLANK SIM NEW orders, the Activate Subscription Service Order is not created during OWS processing. Its creation is deferred until the Oakwood Order Update file is received with the SSN. See [blank-sim-oakwood-file.md](blank-sim-oakwood-file.md). |
| XSD NONE Enum | The OWS XSD is updated to add NONE as a valid SIM.Distributor enumeration value. This prevents instore BLANK SIM orders from incorrectly defaulting to OAKWOOD. |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Instore BLANK SIM orders must use Distributor = NONE | If NONE is not set, SIM.Type or SIM.SSN being populated causes the field to default to OAKWOOD, submitting an incorrect Confirm request to Oakwood |
| Instore BLANK SIM orders do not perform NC Soft Reserve | The MPN must be present in the Create Order request; no reserve call is made; the order is rejected if MPN is absent |
| The MPN must be available before Oakwood Confirm is submitted | For online orders: this means the MPN must be in the order request, or NC Soft Reserve must complete, before the Confirm is sent; for Pre/Back-Order this condition is satisfied at order resume |
| The Oakwood Confirm MPN inclusion applies only to Distributor = OAKWOOD orders | For Distributor = NONE (instore orders), no Oakwood Confirm is submitted at all; MPN inclusion does not apply |
| UPGRADE order scenarios require no processing changes | All UPGRADE scenarios — online, instore, SIM requested, or no SIM — continue with existing processing |
| Pre/Back-Order UPGRADE with no SIM requires no changes | SIM element is absent; no distributor, NC Soft Reserve, or SIM Type configuration applies |
| Care (CSA) channel follows the same online NEW rules | Despite being a legacy channel, it must support BLANK SIM online NEW order processing identically to online and telesales channels |

---

## 4. Domain State Model

### NEW Order Scenarios — Full Matrix

| Scenario | Channel | MPN in Order | SIM Type | SSN in Order | Distributor | NC Soft Reserve | Oakwood Confirm | Activation Trigger |
|----------|---------|-------------|----------|-------------|------------|----------------|----------------|--------------------|
| NEW Online (MPN provided) | Online / Telesales / CSA | Provided | BLANK | Not Provided | OAKWOOD | No | Yes; includes MPN | Oakwood Order Update file |
| NEW Online (MPN not provided) | Online / Telesales / CSA | Not Provided | BLANK | Not Provided | OAKWOOD | Yes — OWS sync | Yes; includes reserved MPN | Oakwood Order Update file |
| NEW Instore (MPN provided) | Instore | Provided | BLANK | Provided | NONE | No | No (NONE distributor) | Immediate — all data present in order |
| NEW Instore (MPN not provided) | Instore | Not Provided | BLANK | Provided | NONE | N/A — order rejected | N/A | Rejected |
| Pre/Back-Order NEW (MPN provided) | Online / Telesales / CSA | Provided | BLANK | Not Provided | OAKWOOD | No | Yes; includes MPN (at order resume) | Oakwood Order Update file |
| Pre/Back-Order NEW (MPN not provided) | Online / Telesales / CSA | Not Provided | BLANK | Not Provided | OAKWOOD | Yes — at order resume | Yes; includes reserved MPN (at order resume) | Oakwood Order Update file |

### UPGRADE Order Scenarios — No Changes Required

| Scenario | Channel | MPN in Order | SIM Type | SSN in Order | Distributor | Changes Required |
|----------|---------|-------------|----------|-------------|------------|-----------------|
| UPGRADE Online (SIM Requested) | Online / Telesales / CSA | Provided | BLANK | Not Provided | OAKWOOD | None |
| UPGRADE Online (No SIM Requested) | Online / Telesales / CSA | Provided | Element absent | Element absent | Element absent | None |
| UPGRADE Instore (SIM Requested) | Instore | Provided | BLANK | Provided | NONE | None |
| UPGRADE Instore (No SIM Requested) | Instore | Provided | Element absent | Element absent | Element absent | None |

---

## 5. Domain Interaction Flow (Conceptual)

### Order Processing Conditions — Per Channel and MPN Availability

| Order Type | Channel | MPN Condition | Oakwood Confirm Condition | Activation Condition |
|-----------|---------|--------------|--------------------------|---------------------|
| NEW | Online / Telesales / CSA | MPN present in order | MPN known → Confirm includes MPN | SSN received from Oakwood Order Update file |
| NEW | Online / Telesales / CSA | MPN absent from order | MPN assignment condition applies (NC Soft Reserve during OWS sync) → Confirm includes assigned MPN | SSN received from Oakwood Order Update file |
| NEW | Instore | MPN present in order | No Oakwood interaction (Distributor = NONE) | MPN and SSN both present in order — immediate |
| NEW | Instore | MPN absent from order | Not applicable — order rejected | Rejected |
| Pre/Back-Order NEW | Online / Telesales / CSA | MPN present in order | MPN known at order resume → Confirm includes MPN | SSN received from Oakwood Order Update file |
| Pre/Back-Order NEW | Online / Telesales / CSA | MPN absent; stock not yet available | MPN assignment condition deferred to order resume | SSN received from Oakwood Order Update file (after order resume) |
| UPGRADE | Any | Any | Existing behavior applies | Existing behavior applies |

---

## 6. Domain Decision Rules

| Condition | Rule |
|-----------|------|
| NEW online BLANK, MPN provided in order | No NC Soft Reserve; MPN from order included in Oakwood Confirm; Activation SO deferred until Oakwood file |
| NEW online BLANK, MPN absent from order | NC Soft Reserve during OWS synchronous steps; reserved MPN included in Oakwood Confirm; Activation SO deferred |
| NEW instore BLANK, MPN provided | No NC Soft Reserve; no Oakwood interaction; order MPN + order SSN used; Activation SO created immediately |
| NEW instore BLANK, MPN absent | Order rejected |
| Pre/Back-Order NEW BLANK, MPN absent | NC Soft Reserve deferred to order resume; Oakwood Confirm submitted at resume includes reserved MPN; Activation SO deferred to Oakwood file |
| Pre/Back-Order NEW BLANK, MPN provided | No NC Soft Reserve; Oakwood Confirm at resume includes order MPN; Activation SO deferred to Oakwood file |
| SIM.Distributor not explicitly set to NONE for instore BLANK | Field defaults to OAKWOOD if SIM.Type or SIM.SSN is present; Oakwood Confirm incorrectly submitted |
| UPGRADE, any channel, any SIM configuration | No changes; existing UPGRADE processing applies |
| SIM Distributor = REAL_DIGITAL or DS | Existing distributor path applies; BLANK SIM domain rules do not govern |

---

## 7. Error Conditions

| Condition | Outcome |
|-----------|---------|
| NEW instore BLANK SIM, MPN not provided | Order rejected: MPN must not be blank if the delivery method of device/simonly is INHAND |
| NC Soft Reserve fails (online NEW, MPN absent) | MPN assignment condition is not satisfied; Oakwood Confirm is not submitted; Activation SO is not created |
| Oakwood Confirm fails (after MPN available) | Order processing cannot continue; subscription remains in awaiting state |
| SIM.Distributor incorrectly defaults to OAKWOOD for instore order | Oakwood Confirm submitted in error; Oakwood may attempt to process a SIM-only component that does not apply |

---

## 8. Glossary

| Term | Meaning |
|------|---------|
| NONE Distributor | OWS SIM.Distributor enumeration added by this domain; used for instore BLANK SIM orders to prevent defaulting to OAKWOOD |
| XSD NONE Enum | The new enumeration value added to the OWS XSD to allow Distributor = NONE in the Create Order request |
| Oakwood Confirm MPN Inclusion | The new requirement that the MPN be included in the Oakwood Confirm request for BLANK SIM OAKWOOD orders |
| NC Soft Reserve | Netcracker call to reserve an MPN; see blank-sim-overview.md for when this applies |
| Activation SO Deferral | The state in which the Activate Subscription SO is not yet created for an online BLANK SIM NEW order; see [blank-sim-oakwood-file.md](blank-sim-oakwood-file.md) |
| OWS Synchronous Steps | The processing steps that execute in the synchronous OWS Create Order response path |
| Order Resume | The point at which a Pre/Back-Order restarts processing after stock becomes available |
| Care (CSA) Channel | A legacy channel (Customer Service Agent) that follows the same BLANK SIM rules as online and telesales channels |
