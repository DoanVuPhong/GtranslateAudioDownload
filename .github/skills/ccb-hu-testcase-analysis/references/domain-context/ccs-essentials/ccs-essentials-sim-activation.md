# Domain Context — CCS Essentials SIM Activation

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

CCS Essentials SIM Activation covers the lifecycle step where a pre-provisioned CCS SIM transitions from Pre-Active to Active on CCS, Netcracker, and Offer Manager. The domain changes affect the `/sim/activate` REST service and the SVC-CCS function group.

Key changes from OCS SIM Activation:
- `/sim/activate` accepts either `mpn` or `subscriptionId` (exactly one must be present).
- An optional `subscriptionActivationTimestamp` parameter is stored as the CS Activation Timestamp property on the account.
- A new function group **SVC-CCS** controls whether HUB must explicitly inform CCS of the activation — paralleling the existing SVC-Care IVR bypass.
- Where Provisioning System = CCS, the NC modifyService uses `pcrfCustom1 = TM-CCS` sourced from the Proposition Code Mapping table.

For SIM Pre-provisioning states (PREPROV, CSPP), see [ccs-essentials-sim-preprovisioning.md](ccs-essentials-sim-preprovisioning.md).
For shared CCS entity ID patterns and NC CCS parameters, see [ccs-essentials-overview.md](ccs-essentials-overview.md).

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| OWS (Oakwood / Real Digital) | Submits createOrder for pre-provisioned SIM activation; must include `provisioningSystem = CCS` |
| HUBVB | Orchestrates Activation SO lifecycle; calls CCS (conditionally), NC, OM |
| CCS (Matrixx) | Receives PATCH /subscription/status = Active when caller is not SVC-CCS |
| Netcracker (NC) | Receives modifyService with CCS-specific PCRF attributes |
| Offer Manager (OM) | Receives Accounts Partner notification |

### /sim/activate Parameters

| Parameter | Presence | Description |
|-----------|----------|-------------|
| `mpn` | Optional (previously mandatory) | Mobile Phone Number — used to identify the subscription when provisioningSystem = OCS or when CCS subscriptionId is not provided |
| `subscriptionId` | Optional (new) | CCS Subscription ID (TMSN‹OriginalDGC›) — used to identify the CCS subscription being activated |
| `subscriptionActivationTimestamp` | Optional (new) | Timestamp of activation event, supplied by caller; stored as CS Activation Timestamp property |

> **Constraint:** Exactly one of `mpn` or `subscriptionId` must be present in the request. Both absent or both present are invalid.

### SVC-CCS Function Group

SVC-CCS is a new function group — analogous to SVC-Care IVR — assigned to callers that are CCS itself (i.e. the activation has already been triggered by CCS). When the activation call arrives from an SVC-CCS identity, HUB treats the activation as CCS-initiated and skips sending the CCS status update.

| Caller Identity | SVC-CCS Group Member? | HUB sends CCS status update? |
|---------------|----------------------|------------------------------|
| SVC-CCS (CCS system) | Yes | **No** — CCS already knows; skip CCS call |
| All other callers | No | **Yes** — HUB must inform CCS of activation |

### createOrder Provisioning System Field

When OWS creates an order to activate a pre-provisioned CCS SIM, the `createOrder` request must include `provisioningSystem = CCS`. This ensures that the resulting HUB subscription has its Provisioning System property set to CCS, enabling all downstream CCS-specific processing.

### CS Activation Timestamp Property

The `subscriptionActivationTimestamp` value from `/sim/activate` is stored on the account as **CS Activation Timestamp** property (replaces the OCS Activation Date property naming convention for CCS subscriptions). This property resolves EDR reconciliation issues where EDRs are generated before the activation date is recorded (future use).

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Exactly one of `mpn` or `subscriptionId` must be present in /sim/activate | Both absent or both present are validation errors |
| SVC-CCS bypasses the CCS status update (same logic as SVC-Care IVR bypasses OCS calls) | CCS-initiated activations do not require HUB to call CCS again |
| NC modifyService uses pcrfCustom1 = TM-CCS for CCS SIM activations | Sourced from Proposition Code Mapping table row where Provisioning System = CCS |
| OWS createOrder must include provisioningSystem = CCS for CCS SIM activations | Ensures resulting subscription has Provisioning System = CCS in HUB |
| SIMSTATUS advances from PREPROV to COMPLETE upon successful activation | Standard SIM activation lifecycle |
| NC relatedParty retains OCS Customer Key format (TMPAYM\<RootBUID\>C) | Per CR_01 revert — same as all other NC CCS flows |

---

## 4. Domain State Model

### SIM Activation — CCS Path

```
Subscription state in CCS: Pre-Active (set during SIM Pre-provisioning batch)
SIMSTATUS: PREPROV

        Activation triggered
              |
              v
    ┌─────────────────────────────────────────────────────┐
    │ Caller = SVC-CCS?                                   │
    │                                                     │
    │ YES: CCS already changed state to Active            │
    │   → Skip CCS PATCH /subscription/status = Active     │
    │   → Proceed directly to NC + OM                     │
    │                                                     │
    │ NO: HUB must inform CCS                             │
    │   → CCS PATCH /subscription/status = Active          │
    │   → Then NC + OM                                    │
    └─────────────────────────────────────────────────────┘
              |
  [Both paths converge here]
              v
    NC modifyService
      - pcrfCustom1 = TM-CCS
      - onlineChargingSystem = CCS
      - relatedParty: TMPAYM<RootBUID>C
              |
              v
    OM Accounts Partner notification
      - /hybrid-accounts/{rootBUID} with status = active
              |
              v
    Activation Date set on subscription
    CS Activation Timestamp stored (if subscriptionActivationTimestamp provided)
              |
              v
SIMSTATUS → COMPLETE
CCS Subscription State: Active
```

---

## 5. Domain Interaction Flow (Conceptual)

```
OWS createOrder received
  - Must contain provisioningSystem = CCS
  - SIMSTATUS = PREPROV (SIM fully pre-provisioned)
        |
        v
Activation SO created in HUBVB
        |
        v
/sim/activate called
  - mpn OR subscriptionId (exactly one)
  - subscriptionActivationTimestamp (optional)
        |
        v
Identify subscription:
  - If subscriptionId provided: use TMSN to look up subscription in HUB
  - If mpn provided: use MPN to look up subscription
        |
        v
Is caller in SVC-CCS function group?
  - YES: Skip CCS PATCH /subscription/status → proceed to NC
  - NO: CCS PATCH /subscription/status = Active
        |
        v
NC modifyService
  - pcrfCustom1 = TM-CCS (from Proposition Code Mapping, Provisioning System = CCS row)
  - onlineChargingSystem = CCS
  - relatedParty: TMPAYM<RootBUID>C
        |
        v
OM Accounts Partner notification
        |
        v
Store CS Activation Timestamp (if subscriptionActivationTimestamp provided)
Set Activation Date
        |
        v
Activation SO: Completed
SIMSTATUS → COMPLETE
```

---

## 6. Domain Decision Rules

### Caller Identity and CCS Status Update

- WHEN /sim/activate is called AND caller is in SVC-CCS function group → HUB does NOT call CCS PATCH /subscription/status; CCS state is already Active.
- WHEN /sim/activate is called AND caller is NOT in SVC-CCS function group → HUB calls CCS PATCH /subscription/status = Active before NC.

### Parameter Validation

- WHEN both `mpn` and `subscriptionId` are present → request is invalid.
- WHEN neither `mpn` nor `subscriptionId` is present → request is invalid.
- WHEN `subscriptionActivationTimestamp` is present → stored as CS Activation Timestamp property; used for EDR reconciliation.

### NC pcrfCustom1 for CCS SIM Activation

- WHEN Provisioning System = CCS → NC modifyService includes `pcrfCustom1 = TM-CCS` (sourced from Proposition Code Mapping table, row where Provisioning System = CCS).

### OWS createOrder

- WHEN OWS activates a pre-provisioned SIM AND the SIM was pre-provisioned on CCS (SIMSTATUS = PREPROV, PROVSYSTEM = CCS) → createOrder must include `provisioningSystem = CCS` to ensure HUB resolves the provisioning system correctly.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| CCS PATCH /subscription/status fails | Activation SO does not progress; SIMSTATUS remains PREPROV; retry logic applies |
| NC modifyService fails | Activation SO does not complete; CCS state may be Active but NC and OM not yet updated |
| OM Accounts Partner call fails | Activation SO does not complete; NC updated but OM not notified |
| /sim/activate called with both mpn and subscriptionId | Validation error — request rejected |
| OWS createOrder missing provisioningSystem = CCS | Subscription may be created with wrong provisioning system; CCS-specific processing not triggered |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| /sim/activate | REST service for activating a pre-provisioned SIM; updated to accept mpn or subscriptionId |
| SVC-CCS | Function group assigned to CCS callers; bypasses CCS status update in HUB (analogue of SVC-Care IVR for OCS) |
| SVC-Care IVR | Existing function group for IVR callers; reference model for SVC-CCS bypass logic |
| subscriptionId | CCS Subscription ID (TMSN format) — optional new parameter in /sim/activate |
| subscriptionActivationTimestamp | Optional timestamp of activation supplied by caller; stored as CS Activation Timestamp |
| CS Activation Timestamp | Account property storing the activation timestamp for CCS subscriptions |
| PREPROV | SIM status indicating the SIM is fully pre-provisioned (NC + CCS + OM) and ready for activation |
| COMPLETE | SIM status after successful activation |
| pcrfCustom1 | Netcracker PCRF attribute — set to TM-CCS for CCS subscriptions |
| onlineChargingSystem | Netcracker attribute identifying the charging system — set to CCS |
| provisioningSystem | Field in createOrder identifying the provisioning system (CCS or OCS) |
| Proposition Code Mapping | Reference table mapping Proposition Code + Provisioning System to PCRF attribute values |
| relatedParty | NC entity reference — always uses TMPAYM\<RootBUID\>C (OCS Customer Key format) per CR_01 revert |
