# Domain Context — Blank SIM Order Changes (Overview)

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> The content in this document MUST remain valid even if:
> - no test cases exist
> - no QA team exists
> - no specific delivery milestone exists
>
> **This is the overview file.** See area context files for detailed rules:
> - [blank-sim-ows-ordering.md](blank-sim-ows-ordering.md) — OWS order processing: 8 scenarios, MPN acquisition, NONE distributor, Oakwood Confirm MPN
> - [blank-sim-oakwood-file.md](blank-sim-oakwood-file.md) — Oakwood Order Update File: SSN delivery, activation trigger, MPN ignore rule

---

## 1. Domain Overview

All PAYM SIMs sold across all channels and in-life must now be blank (warranty) SIMs — supplied with only an SSN and no pre-allocated MPN. The structural change is that SalesHub now obtains the MSISDN/MPN from Netcracker before submitting the Create Order request to Hansen OWS, rather than Hansen obtaining the MPN during order processing.

The previous Blank SIM implementation required Hansen to NC Soft Reserve the MPN during the OWS synchronous order steps. Under the new process:

- **Online NEW orders**: the MPN may be provided in the Create Order request (via SalesHub pre-provisioning). Hansen defers the Activate Subscription Service Order creation until both the MPN and the SSN (from the Oakwood Order Update file) have been received.
- **Instore NEW orders**: the MPN is provided in the Create Order request. Hansen no longer performs NC Soft Reserve for instore. A new `NONE` distributor enumeration is used to prevent Oakwood Confirm from being submitted.
- **Pre/Back-Order NEW (no MPN)**: NC Soft Reserve is moved to order resume (after stock becomes available) to prevent MPN expiry during the waiting period.
- **UPGRADE orders**: no processing changes are required for any UPGRADE scenario.

Orders supplied by Real Digital (SIM Distributor = REAL_DIGITAL) are not affected by this domain. eSIM orders supplied by Discovery Services (SIM Distributor = DS) are not affected. Orders with SIM Type = PRE_PROVISIONED continue to be processed as before in the short term.

**Area context files:**

| Area | Context File |
|------|-------------|
| OWS order processing — 8 scenarios, MPN acquisition, NONE distributor | [blank-sim-ows-ordering.md](blank-sim-ows-ordering.md) |
| Oakwood Order Update File — SSN delivery and activation trigger | [blank-sim-oakwood-file.md](blank-sim-oakwood-file.md) |

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| Blank SIM / Warranty SIM | A SIM supplied with only an SSN and no pre-allocated MPN. The MPN must be independently sourced before the subscription can be provisioned on Netcracker. |
| NONE Distributor | A new OWS XSD enumeration value for the SIM.Distributor field, used for instore BLANK SIM orders. Explicitly signals that no distributor is involved, preventing the field from defaulting to OAKWOOD when SIM.Type or SIM.SSN is populated. |
| SIM Type Configuration Table | A HUB reference data table that maps the combination of (OWS SIM Type, OWS SIM Requested, Distributor) to an Order SIM Type and a Subscription SIM Type. Controls how the internal SIM type is assigned from the incoming order parameters. See §4 for the post-change entries. |
| CO_129 Validation | A validation that rejects orders where SIM Type = BLANK and SSN is not provided. This validation triggers only when all of the following conditions hold: Account Type = HYBRID, Sales Channel = instore, and SIM Distributor ≠ DS. It does not trigger for PAYM online orders or any other combination. |
| MPN Pre-provision (SalesHub) | The process by which SalesHub obtains the MSISDN/MPN from Netcracker before submitting the Create Order request to Hansen OWS. Replaces mid-order NC Soft Reserve for most scenarios. |
| NC Soft Reserve | A Netcracker call to reserve an MSISDN/MPN during order processing. Under the new process, this applies only when the MPN is absent from an online NEW Create Order request, and for Pre/Back-Order NEW orders (at order resume, not at initial creation). No longer performed for instore orders. |
| Activation Deferral | For online BLANK SIM NEW orders, the Activate Subscription Service Order is not created on order receipt. Creation is deferred until both the MPN and the SSN (provided by the Oakwood Order Update file) are available. |
| Oakwood Confirm MPN Inclusion | For BLANK SIM orders supplied by Oakwood where the MPN is available, the MPN is included in the Oakwood Confirm request. This is new behaviour: previously, the MPN was printed on pre-provisioned SIM packs by Oakwood's own systems; blank SIM packs carry no MPN so it must be supplied by Hansen. |
| PRE_PROVISIONED SIM Type | The SIM type used for pre-provisioned SIMs (non-blank). Processing for PRE_PROVISIONED continues unchanged in the short term. Decommissioning (including removal of the XSD enumeration and related configuration rows) is out of scope. |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| REAL_DIGITAL and DS orders are not affected by this domain | Only the OAKWOOD and NONE distributor paths are changed |
| PRE_PROVISIONED SIM Type processing is unchanged | PRE_PROVISIONED orders continue to follow existing logic; decommissioning is out of scope |
| Instore BLANK SIM orders always require MPN to be present in the order | No distributor is involved for instore; NC Soft Reserve is no longer performed; the order is rejected if MPN is absent |
| SSN for online BLANK SIM orders always originates from the Oakwood Order Update file | For online channels, SSN is never provided in the Create Order request; the Oakwood file is the only source |
| The MPN in the Oakwood Order Update file is always ignored for BLANK SIM online orders | Hansen uses the MPN from the order request or from NC Soft Reserve; the file MPN is discarded |
| Activation of online BLANK SIM NEW subscriptions can only proceed after both MPN and SSN are available | The Activate Subscription SO cannot be created until the Oakwood Order Update file provides the SSN |
| NC Soft Reserve for Pre/Back-Order NEW orders (no MPN) must occur at order resume, not at initial creation | Performing soft reserve at initial creation risks the MPN expiring before stock becomes available |
| CO_129 does not apply to PAYM BLANK SIM online orders | CO_129 only triggers for HYBRID + instore + non-DS combinations; it is not triggered for online or for PAYM accounts |
| UPGRADE orders require no SIM-related processing changes | UPGRADE order processing is unchanged across all channels and SIM configurations under this domain |

---

## 4. Domain State Model

### Activation SO Creation Timing — NEW Order Scenarios

| Scenario | Previous Activation Trigger | New Activation Trigger |
|----------|----------------------------|----------------------|
| NEW Online, MPN provided | Immediately after MPN confirmed (SSN received later) | After Oakwood Order Update file received with SSN |
| NEW Online, MPN not provided | Immediately after NC Soft Reserve, SSN deferred | After Oakwood Order Update file received with SSN |
| NEW Instore, MPN provided | After NC Soft Reserve (regardless of order MPN) | Immediately; order MPN used directly; no soft reserve |
| NEW Instore, MPN not provided | Order rejected | Order rejected (unchanged) |
| Pre/Back-Order NEW, MPN not provided | NC Soft Reserve at initial order creation; activation awaits file | NC Soft Reserve at order resume; activation awaits file |
| Pre/Back-Order NEW, MPN provided | No soft reserve; activation awaits file | No soft reserve; activation awaits file (unchanged) |

### SIM Type Configuration Table — Post-Change Entries

| OWS SIM Type | OWS SIM Requested | Distributor | Order SIM Type | Subscription SIM Type | Scenarios |
|-------------|------------------|------------|--------------|----------------------|-----------|
| BLANK | NULL | OAKWOOD | 4G-SIM | 4G-SIM | Online Blank SIM — Device and SIMO |
| BLANK | 4G-SIM | NONE | OMIT | 4G-SIM | Instore Blank SIM with 4G-SIM SIM Requested |
| BLANK | NULL | NONE | OMIT | 4G-SIM | Instore Blank SIMO |

---

## 5. Domain Interaction Flow (Conceptual)

```
Create Order received (SIM Type = BLANK, PAYM)
       │
       ├── [SIM Distributor = OAKWOOD — Online / Telesales / Care (CSA) channel]
       │       ├── [MPN present in order]
       │       │       Oakwood Confirm submitted; MPN included
       │       │       Activation SO creation: DEFERRED
       │       │       Activation condition: Oakwood Order Update file received with SSN
       │       │
       │       ├── [MPN absent from order — MPN assignment condition applies]
       │       │       MPN assigned via NC Soft Reserve (OWS sync, or deferred to order resume for Pre/Back-Order)
       │       │       Oakwood Confirm submitted; assigned MPN included
       │       │       Activation SO creation: DEFERRED
       │       │       Activation condition: Oakwood Order Update file received with SSN
       │       │
       │       └── [Pre/Back-Order NEW, MPN absent]
       │               Order created; MPN assignment condition deferred to order resume
       │               Activation SO creation: DEFERRED until Oakwood file received
       │
       ├── [SIM Distributor = NONE — Instore channel]
       │       ├── [MPN present in order, SSN present in order]
       │       │       No Oakwood interaction; no NC Soft Reserve
       │       │       Activation SO created immediately using order MPN and SSN
       │       │
       │       └── [MPN absent from order]
       │               Order REJECTED
       │
       └── [SIM Distributor = REAL_DIGITAL or DS]
               Existing distributor path applies; this domain does not govern
```

---

## 6. Domain Decision Rules

| Condition | Rule |
|-----------|------|
| SIM Type = BLANK, Distributor = OAKWOOD, MPN provided in order | No NC Soft Reserve; MPN from order included in Oakwood Confirm; Activation SO deferred to Oakwood file |
| SIM Type = BLANK, Distributor = OAKWOOD, MPN absent — NEW Online | NC Soft Reserve during OWS sync; reserved MPN included in Oakwood Confirm; Activation SO deferred |
| SIM Type = BLANK, Distributor = OAKWOOD, MPN absent — Pre/Back-Order NEW | NC Soft Reserve deferred to order resume (not at initial order creation); Oakwood Confirm includes reserved MPN at resume |
| SIM Type = BLANK, Distributor = NONE, MPN provided — Instore | No Oakwood interaction; no NC Soft Reserve; order MPN and order SSN used directly; Activation SO created immediately |
| SIM Type = BLANK, Distributor = NONE, MPN absent — Instore | Order rejected |
| SIM Type = BLANK + SSN absent + Account Type = HYBRID + instore + Distributor ≠ DS | CO_129 triggered; order rejected |
| SIM Type = BLANK + SSN absent + any other combination | CO_129 not triggered; order proceeds |
| UPGRADE order — any channel | No SIM-related changes; existing UPGRADE processing applies |
| SIM Distributor = REAL_DIGITAL or DS | Existing processing path applies; Blank SIM domain rules do not apply |
| SIM Type = PRE_PROVISIONED | Existing processing path applies; PRE_PROVISIONED behaviour is unchanged |

---

## 7. Error Conditions

| Condition | Outcome |
|-----------|---------|
| SIM Type = BLANK, instore channel, MPN not provided | Order rejected: MPN must not be blank if the delivery method of device/simonly is INHAND |
| SIM Type = BLANK, Account Type = HYBRID, instore, Distributor ≠ DS, SSN not provided | CO_129: order rejected |
| Oakwood Order Update file not received | Activate Subscription SO is not created; subscription remains in Activation Awaited state |
| NC Soft Reserve condition applies but Netcracker cannot assign MPN | Activation SO cannot be created; order remains in waiting state |
| SIM.Distributor not set to NONE for instore BLANK SIM (defaults to OAKWOOD) | Oakwood Confirm request incorrectly submitted for an instore order where no Oakwood interaction should occur |

---

## 8. Glossary

| Term | Meaning |
|------|---------|
| Blank SIM | A SIM supplied with only an SSN and no pre-allocated MPN |
| Warranty SIM | Alternative name for Blank SIM; the same SIM type |
| SSN | SIM Serial Number (also referred to as ICCID in other domains); the physical SIM identifier |
| MPN | Mobile Product Number (MSISDN); the phone number assigned to a subscription at provisioning |
| NONE Distributor | OWS XSD enumeration value for instore BLANK SIM orders; explicitly signals no distributor |
| SIM Type Configuration Table | HUB reference data table mapping OWS SIM parameters to Order and Subscription SIM types |
| CO_129 | Validation error: SSN must be provided when SIM Type = BLANK; applies only to HYBRID + instore + non-DS combinations |
| NC Soft Reserve | Netcracker call to reserve an MPN when MPN is not provided in the Create Order request |
| Activation Deferral | The state in which the Activate Subscription SO creation is withheld pending availability of both MPN and SSN |
| Oakwood Confirm Request | Request from Hansen to Oakwood to confirm a SIM order; now includes MPN for BLANK SIM Oakwood orders |
| Oakwood Order Update File | File received from Oakwood containing the SSN for online SIM orders; triggers Activation SO for online BLANK SIM NEW orders |
| SalesHub | TM's storefront system; responsible for obtaining the MPN from Netcracker and providing it to Hansen in the Create Order request |
| Pre/Back-Order | An order placed for out-of-stock products; resumes normal processing when stock becomes available |
| PRE_PROVISIONED | SIM type for pre-provisioned SIMs (non-blank); processing continues unchanged; decommissioning is out of scope |
