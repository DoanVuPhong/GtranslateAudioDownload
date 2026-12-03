# Domain Context — CCS Essentials SIM Deprovision & SIM Swap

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

This document covers two SIM lifecycle operations at the end of the pre-provisioning phase:

1. **De-provision SIM (CA_06)**: Cancels and removes a pre-provisioned CCS SIM record from the provisioning stack when the SIM will not reach activation. Development changes exist for CCS SIMs.

2. **SIM Swap**: Replaces one SIM with another for an existing subscription. No development changes are required for CCS SIMs because CCS subscription identity is not SIM-based.

For SIM Pre-provisioning status codes and PROVSYSTEM values, see [ccs-essentials-sim-preprovisioning.md](ccs-essentials-sim-preprovisioning.md).
For shared CCS entity ID patterns, see [ccs-essentials-overview.md](ccs-essentials-overview.md).

---

## 2. Core Domain Concepts

### Key Systems — De-provision SIM

| System | Role |
|--------|------|
| HUBVB | Orchestrates De-provision SIM SO lifecycle; triggers CCS and NC calls |
| CCS (Matrixx) | Receives Cancel and Delete calls for the pre-provisioned subscription |
| Netcracker (NC) | Receives Delete service call |
| OCS | Not involved — OCS subDeactivation is NOT called for CCS SIMs |

### Key Systems — SIM Swap

| System | Role |
|--------|------|
| HUBVB | Orchestrates SIM Swap SO lifecycle |
| Netcracker (NC) | Receives modifyService with updated ICCID |
| CCS (Matrixx) | Not involved — CCS subscription identity is not SIM-based |

### SIM Statuses Eligible for De-provision

| SIMSTATUS | Eligible for De-provision | Notes |
|-----------|--------------------------|-------|
| NCPP-NCERR | Yes | NC pre-provisioning failed — NC has no record |
| NCPP-HUBERR | Yes | HUB processing error after NC |
| NCPP | Yes | NC pre-provisioned, CCS not yet provisioned |
| OCSPP-* | Yes | OCS pre-provisioned variants |
| CSPP | Yes | CCS provisioned successfully; CCS Cancel+Delete required |
| CSPP-CSERR | Yes | CCS returned error during pre-provisioning — **no CCS record created**; no CCS Cancel/Delete needed |
| CSPP-HUBERR | Yes | HUB error after CCS call — CCS may have a partial record; CCS Cancel+Delete attempted |
| OMPP-ERR | Yes | Offer Manager error; CCS record exists (CSPP was reached); CCS Cancel+Delete required |
| PREPROV | Yes | Fully pre-provisioned (NC + CCS + OM complete); CCS Cancel+Delete required |
| COMPLETE | **No** | SIM already activated — excluded from de-provision |
| DEPROV | **No** | SIM already de-provisioned — excluded |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| De-provision is only valid for pre-provisioned SIMs not yet activated | COMPLETE SIMs are excluded; de-provision targets NCPP, CSPP, PREPROV, and error variants |
| OCS subDeactivation is NOT called for CCS SIM de-provision | CCS SIMs have never had an OCS record provisioned; no OCS call is made |
| CSPP-CSERR SIMs do NOT require CCS Cancel/Delete during de-provision | CCS returned an error during pre-provisioning — no successful CCS record was created; no CCS cancel or delete call is sent |
| For Essentials, DELETE /accounts is always performed during de-provision when a CCS record exists | Essentials allows only one subscription per account; when the subscription is cancelled and deleted, the account is also deleted |
| CCS subscription identity is not SIM-based | SIM Swap does not require CCS calls; ICCID is updated via NC only |
| A DEPROV SIM is eligible for SIM Swap | A de-provisioned CCS SIM can be reassigned via SIM Swap |

---

## 4. Domain State Model

### De-provision SIM — CCS SIM Status Progression

```
NCPP / CSPP / CSPP-CSERR / CSPP-HUBERR / PREPROV / OMPP-ERR
        |
        | De-provision SO initiated
        v
CCS PATCH /subscription/status = Cancelled
  → CCS DELETE /subscribers (subscription + subscriber + device)
  → CCS DELETE /accounts (last subscription on account = always for Essentials)
  → NC deleteService
        |
        v
SIMSTATUS → DEPROV
```

### SIM Swap — No CCS State Change

```
SIM Swap SO initiated (may use a DEPROV CCS SIM as replacement)
        |
        v
NC modifyService with new ICCID
  → CCS: no call made
        |
        v
SIM Swap SO: Completed
```

---

## 5. Domain Interaction Flow (Conceptual)

### De-provision SIM — CCS SIM

```
De-provision SIM SO raised for SIM with PROVSYSTEM = CCS
        |
        v
Is SIMSTATUS in eligible set?
  {NCPP-NCERR, NCPP-HUBERR, NCPP, OCSPP-*, CSPP, CSPP-CSERR, CSPP-HUBERR, OMPP-ERR, PREPROV}
        |
        +-- NO: Excluded (COMPLETE or DEPROV) — SO not raised
        |
        +-- YES: Proceed
                  |
                  v
        CCS: PATCH /subscription/status = Cancelled
          (only if CSPP, CSPP-HUBERR, or PREPROV — SIM was successfully provisioned in CCS)
          (CSPP-CSERR: CCS returned an error during provisioning, so no CCS record exists — skip CCS Cancel/Delete)
                  |
                  v
        CCS: DELETE /subscribers
          - Deletes subscription, subscriber, device records
                  |
                  v
        CCS: DELETE /accounts
          - For Essentials: always performed (one subscription per account)
                  |
                  v
        NC: deleteService
                  |
                  v
        SIMSTATUS → DEPROV
```

> **Note on CCS Delete condition:** CCS Cancel and Delete are only sent if the SIM was successfully provisioned in CCS (i.e. CSPP, CSPP-HUBERR, or PREPROV). CSPP-CSERR is excluded — CCS returned an error during pre-provisioning, meaning no CCS record was created, so no CCS cancel or delete call is sent. For NCPP and NCPP-NCERR/NCPP-HUBERR, the SIM was never sent to CCS, so no CCS cancel/delete is needed.

### SIM Swap

```
SIM Swap SO raised
  - Replacement SIM may be a newly issued SIM or a DEPROV CCS SIM
        |
        v
NC modifyService with new ICCID
  - No CCS API call required
  - CCS subscription is identified by SubscriptionId (not ICCID)
        |
        v
SIM Swap SO: Completed
```

---

## 6. Domain Decision Rules

### De-provision SIM

- WHEN De-provision SIM SO is raised AND PROVSYSTEM = CCS AND SIMSTATUS ∈ {CSPP, CSPP-HUBERR, PREPROV} → CCS Cancel called, then CCS Delete called, then NC Delete called.
- WHEN De-provision SIM SO is raised AND PROVSYSTEM = CCS AND SIMSTATUS = CSPP-CSERR → CCS Cancel/Delete is NOT called (CCS returned an error during pre-provisioning; no successful CCS record was created); NC Delete called where NC record exists.
- WHEN De-provision SIM SO is raised AND PROVSYSTEM = CCS AND SIMSTATUS ∈ {NCPP, NCPP-NCERR, NCPP-HUBERR, OCSPP-*, OMPP-ERR} → CCS Cancel/Delete not called (no CCS record exists); NC Delete called where NC record exists.
- WHEN De-provision SIM SO is raised AND SIMSTATUS = COMPLETE → SO not raised (SIM already activated; use Deactivation flow instead).
- WHEN De-provision SIM SO is raised AND SIMSTATUS = DEPROV → SO not raised (already deprovisioned).
- WHEN CCS DELETE /accounts is reached AND account has only one subscription (always true for Essentials) → account is also deleted.
- OCS subDeactivation is NEVER called for CCS SIM de-provision.

### SIM Swap

- WHEN SIM Swap is performed AND subscription has Provisioning System = CCS → no CCS API call is made; NC modifyService handles ICCID update only.
- WHEN a DEPROV CCS SIM is used as the replacement SIM → the SIM is eligible for the swap; the new subscription will be identifiable by the physical SIM but the CCS record remains identified by SubscriptionId.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| CCS Cancel fails during De-provision | SO does not complete; CCS record remains in active state; retry logic (CCSRETRYLIM) applies |
| CCS Delete fails during De-provision | SO does not complete; subscription/subscriber/device records remain in CCS |
| NC Delete fails during De-provision | SIMSTATUS is not updated to DEPROV until NC Delete succeeds |
| NC modifyService fails during SIM Swap | SIM Swap SO fails; new ICCID not updated in Netcracker |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| De-provision SIM | Process of cancelling and removing a pre-provisioned SIM record that will not be activated |
| SIM Swap | Process of replacing one physical SIM with another for an existing subscription |
| SIMSTATUS | Current provisioning status of a SIM in the SIMPreProvision table |
| PROVSYSTEM | Provisioning system designator on the SIM record (CCS or OCS) |
| DEPROV | SIM status indicating the SIM has been successfully de-provisioned |
| COMPLETE | SIM status indicating the SIM has been activated — not eligible for de-provision |
| PREPROV | SIM status indicating fully pre-provisioned across NC + CCS + OM |
| CSPP | SIM status indicating successful CCS pre-provisioning |
| NCPP | SIM status indicating NC pre-provisioned, awaiting CCS batch |
| ICCID | Integrated Circuit Card Identifier — the physical SIM card identifier |
| NC deleteService | Netcracker service call to remove the pre-provisioned subscriber record from Netcracker |
| OCS subDeactivation | OCS API for deactivating a subscriber — NOT called for CCS SIM de-provision |
