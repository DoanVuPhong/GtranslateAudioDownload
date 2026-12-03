# Domain Context — CCS Essentials SIM Pre-provisioning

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

CCS Essentials SIM Pre-provisioning extends the existing Blank SIM pre-provisioning pipeline to support CCS as a target provisioning system alongside OCS. A date-effective configuration property controls which charging system new SIMs are provisioned on. SIMs with `PROVSYSTEM = CCS` flow through a new CCS batch process (in addition to the existing NC batch), and are tracked using three new status codes.

Key documents:
- SIM Activation for CCS SIMs: [ccs-essentials-sim-activation.md](ccs-essentials-sim-activation.md)
- SIM De-provision for CCS SIMs: [ccs-essentials-sim-deprovision.md](ccs-essentials-sim-deprovision.md)
- Shared CCS entity IDs and NC parameters: [ccs-essentials-overview.md](ccs-essentials-overview.md)

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| Oakwood / Real Digital (OWS) | Supplies SIM records file; receives SIM Pre-provisioning Status Report (format unchanged) |
| HUBVB | Runs NC batch, CCS pre-provisioning batch, OM batch; maintains SIMPreProvision table |
| SIMPreProvision Table | Internal table tracking SIM pre-provisioning state: PROVSYSTEM, SIMSTATUS, SubscriptionID |
| Netcracker (NC) | Receives pre-provisioning batch file; response drives NC status codes |
| CCS (Matrixx) | Receives POST /accounts for CCS pre-provisioning; returns SubscriptionId |
| Offer Manager (OM) | Receives /hybrid-accounts/bulk request after CCS provisioning |
| Hub.net | Displays CCS pre-provisioning events for CCS SIMs |
| BO (Back Office) | Produces BO_SIMPreProvision extract; now includes Provisioning System column |

### SIM Pre-provisioning Charging System Property

| Property | Type | Location | Description |
|----------|------|----------|-------------|
| SIM PreProvisioning Charging System | Date-effective | CCS Configuration Property Set | Specifies which charging system (OCS or CCS) new SIMs are assigned to, based on a configured date range. Controls the PROVSYSTEM set on each incoming SIM file record. |
| SIM Pre-provisioning – CCS Batch Limit | System Property | HUB | Maximum number of SIM records to include in a single CCS pre-provisioning batch run |
| Send Charging System | Y/N | HUB | Controls whether the `ONLINE_CHARGING_SYSTEM` field is included in the NC batch file header |

### SIM Pre-provisioning Proposition Code Mapping — CCS Row

| Proposition Code | Provisioning System | pcrfCustom1 | pcrfCustom16 | pcrfCustom17 |
|-----------------|---------------------|-------------|--------------|--------------|
| 28999 | CCS | TM-CCS | OCS_No_Throttle | Roaming_No_Throttle |

> This new row is added to the existing Proposition Code Mapping table. It is used for all CCS SIM pre-provisioning NC batch file entries, and for NC modifyService during SIM Activation (see [ccs-essentials-sim-activation.md](ccs-essentials-sim-activation.md)).

### New SIM Status Codes (CF_01)

| Status Code | Meaning |
|-------------|---------|
| CSPP-PEND | CCS pre-provisioning in progress — batch row locked before CCS call |
| CSPP-CSERR | CCS pre-provisioning failed with a CCS error — auto-retried via Provision Rejected SO next batch run |
| CSPP-HUBERR | CCS pre-provisioning failed with a HUB-side error — requires manual investigation and reset to NCPP |
| CSPP | CCS pre-provisioning successful — SubscriptionId stored; awaiting OM batch |

### Full SIMSTATUS Progression for CCS SIM

| Stage | SIMSTATUS | Next Step |
|-------|-----------|-----------|
| File received | Assigned based on date/charging system property | NC batch |
| NC batch sent | NCPP (on NC success) | CCS batch |
| NC batch failed | NCPP-NCERR / NCPP-HUBERR | Fix or retry |
| CCS batch in progress | CSPP-PEND | — |
| CCS batch succeeded | CSPP | OM batch |
| CCS batch failed — CCS error | CSPP-CSERR | Auto-retry next CCS batch run |
| CCS batch failed — HUB error | CSPP-HUBERR | Manual fix → reset to NCPP |
| OM batch succeeded | PREPROV | Activation |
| OM batch failed | OMPP-ERR | Retry |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| PROVSYSTEM is determined at file ingestion time | The SIM PreProvisioning Charging System date-effective property is evaluated against the current UTC time when the SIM file is processed |
| CCS batch processes only PROVSYSTEM = CCS SIMs | PROVSYSTEM = OCS SIMs are not touched by the CCS batch |
| CCS batch candidates must be SIMSTATUS = NCPP or CSPP-CSERR | NCPP = first-time; CSPP-CSERR = retry |
| CSPP-HUBERR requires manual intervention | Cannot be auto-retried; must be manually reset to NCPP |
| NC relatedParty uses OCS Customer Key format for all SIM pre-provisioning | RELATED_PARTY_ID = TMPAYM\<RootBUID\>C (reverted; not TMSN or TMSR) |
| CCS POST /accounts for SIM pre-provisioning uses PreActive + Active state combination | subscriptionState = PreActive; catalogueItemState = Active — differs from new subscription activation |
| DELETE /accounts is not called during SIM pre-provisioning | Only CCS pre-provisioning creates records; no immediate cleanup required |
| CSPP-* SIMs (CSPP-PEND, CSPP-CSERR, CSPP-HUBERR, CSPP) in GET /sim return High Level Status = ERROR (HTTP 404) | All four CCS pre-provisioning states are error states from the /sim API perspective; the SIM is not yet in PREPROV (fully pre-provisioned) |
| Hub.net CCS events shown for CCS SIMs only | Hub.net screen is provisioning-system-aware |
| BO_SIMPreProvision extract includes Provisioning System column | New column reflecting PROVSYSTEM per SIM row |
| SIM Status Report to Oakwood/Real Digital format is unchanged | CCS SIMs are included in the report; format not altered |

---

## 4. Domain State Model

### CCS SIM Pre-provisioning State Machine

```
[File Ingestion]
  Evaluate SIM PreProvisioning Charging System property (date-effective)
   at current UTC time
        |
        +-- Result = CCS → PROVSYSTEM = CCS
        +-- Result = OCS → PROVSYSTEM = OCS (existing flow)

[PROVSYSTEM = CCS path]
        |
        v
[ NC Batch ]
  ONLINE_CHARGING_SYSTEM = CCS in file header (if Send Charging System = Y)
  RELATED_PARTY_ID = TMPAYM<RootBUID>C
  PCRF_CUSTOM1 = TM-CCS (from Proposition Code Mapping, row: Proposition Code = 28999, Provisioning System = CCS)
  PCRF_CUSTOM16 = OCS_No_Throttle
  PCRF_CUSTOM17 = Roaming_No_Throttle
        |
        +-- NC Success → SIMSTATUS = NCPP
        +-- NC Fail    → SIMSTATUS = NCPP-NCERR / NCPP-HUBERR

[ CCS Pre-provisioning Batch ]  (Candidates: SIMSTATUS = NCPP or CSPP-CSERR, PROVSYSTEM = CCS)
  Batch limit: CCS Batch Limit system property
  SIMSTATUS → CSPP-PEND (before calling CCS)
        |
        v
  CCS POST /accounts
    - subscriptionState = PreActive
    - catalogueItemState = Active
    - Same entity IDs as new subscription (TMAH, TMAC, TMSN, TMSR, TMDV)
    - Same PSC Catalogue Items (Rate Plan CI + Subscription Setup CI)
        |
        +-- CCS Success → SIMSTATUS = CSPP; SubscriptionId stored
        +-- CCS Error   → SIMSTATUS = CSPP-CSERR; Provision Rejected SO raised → auto-retried next batch
        +-- HUB Error   → SIMSTATUS = CSPP-HUBERR; manual fix required → reset to NCPP

[ OM Batch ]  (Candidates: SIMSTATUS = CSPP)
  CCS POST /hybrid-accounts/bulk
    - charging_system = CCS
    - cs_subscriber_id = TMSN<OriginalDGC>
    - cs_account_id = TMAC<HMbrID>
    - ocs_id: OMITTED (not sent for CCS SIMs)
        |
        +-- OM Success → SIMSTATUS = PREPROV
        +-- OM Error   → SIMSTATUS = OMPP-ERR
```

---

## 5. Domain Interaction Flow (Conceptual)

### NC Batch File — CCS Changes

```
SIM Pre-provisioning file from Oakwood/RD
        |
        v
File header:
  ONLINE_CHARGING_SYSTEM = [OCS|CCS]  (present only if Send Charging System = Y)

Detail records (when PROVSYSTEM = CCS):
  RELATED_PARTY_ID = TMPAYM<RootBUID>C
  PCRF_CUSTOM1 = TM-CCS
  PCRF_CUSTOM16 = OCS_No_Throttle
  PCRF_CUSTOM17 = Roaming_No_Throttle
  (PCRF values sourced from Proposition Code Mapping table by Proposition Code + CCS)
        |
        v
NC processes file → respond per SIM
SIMSTATUS set: NCPP (success) / NCPP-NCERR / NCPP-HUBERR (failure)
```

### CCS Pre-provisioning Batch

```
CCS batch triggered:
  Candidates: PROVSYSTEM = CCS, SIMSTATUS = NCPP or CSPP-CSERR
  Apply batch limit (CCS Batch Limit property)
        |
  For each candidate:
    SIMSTATUS → CSPP-PEND
        |
        v
    CCS POST /accounts
      createAccount: true
      accountId: TMAC<HMbrID>
      accountHolderId: TMAH<RootBUID>
      subscriptionId: TMSN<OriginalDGC>
      subscriberId: TMSR<OriginalDGC>
      deviceId: TMDV<OriginalDGC>
      **subscriptionState: PreActive**     ← differs from activation (Active)
      catalogueItemState: Active
      catalogueItems: Rate Plan CI + Subscription Setup CI (from PSC table)
        |
        +-- CCS 2xx response:
        |     SIMSTATUS → CSPP
        |     SubscriptionId stored in SIMPreProvision table
        |
        +-- CCS error response:
        |     SIMSTATUS → CSPP-CSERR
        |     Provision Rejected SO raised (auto-retried next batch run)
        |
        +-- HUB processing error:
              SIMSTATUS → CSPP-HUBERR
              Manual fix required; IT/support resets to NCPP to allow retry
```

### OM Batch — CCS SIMs

```
OM batch triggered:
  Candidates: SIMSTATUS = CSPP (includes both OCS and CCS SIMs in same batch)
        |
  For each CCS SIM candidate:
    CCS POST /hybrid-accounts/bulk
      charging_system: CCS
      cs_subscriber_id: TMSN<OriginalDGC>
      cs_account_id: TMAC<HMbrID>
      (ocs_id: not included for CCS SIMs)
        |
        v
    SIMSTATUS → PREPROV (on success)
    SIMSTATUS → OMPP-ERR (on failure)
```

---

## 6. Domain Decision Rules

### Determining PROVSYSTEM at File Ingestion

- WHEN the SIM file is ingested AND the current UTC time falls within a configured CCS date range in the SIM PreProvisioning Charging System property → all SIM records in that file have PROVSYSTEM = CCS.
- WHEN the current UTC time falls in an OCS range → PROVSYSTEM = OCS (existing behavior).

### NC Batch PCRF Values

- WHEN PROVSYSTEM = CCS → NC batch detail record uses PCRF values from the CCS row of the Proposition Code Mapping table (Proposition Code = 28999, Provisioning System = CCS): `pcrfCustom1 = TM-CCS`, `pcrfCustom16 = OCS_No_Throttle`, `pcrfCustom17 = Roaming_No_Throttle`.
- The `RELATED_PARTY_ID` is always `TMPAYM<RootBUID>C` (OCS format) regardless of PROVSYSTEM — reverted per CR_01.

### CCS Batch Retry Logic

- WHEN SIMSTATUS = CSPP-CSERR → SIM is eligible for inclusion in the next CCS batch run (auto-retry via Provision Rejected SO mechanism).
- WHEN SIMSTATUS = CSPP-HUBERR → SIM requires manual investigation; IT/support must reset status to NCPP before the SIM can be retried in the CCS batch.

### CCS POST /accounts State Values (Pre-provisioning vs Activation)

| Context | subscriptionState | catalogueItemState |
|---------|------------------|------------------|
| Pre-provisioning batch | PreActive | Active |
| New subscription activation (OR_01) | Active | Active |

> **Key distinction:** For SIM pre-provisioning, the subscription is created in CCS with `subscriptionState = PreActive`. This differs from a direct new subscription activation where `subscriptionState = Active` is set immediately.

### /sim API Response for CSPP-* Statuses

- WHEN GET /sim is called for a SIM with SIMSTATUS ∈ {CSPP-PEND, CSPP-CSERR, CSPP-HUBERR, CSPP} → API returns High Level SIM Status = ERROR and HTTP 404.

### OM Batch for CCS SIMs

- WHEN SIMSTATUS = CSPP (CCS SIM) → OM bulk call uses `charging_system = CCS`, `cs_subscriber_id = TMSN`, `cs_account_id = TMAC`. The `ocs_id` is omitted for CCS SIMs.

---

## 7. Error Conditions (Domain-Level)

| Condition | SIMSTATUS After | Recovery |
|-----------|----------------|----------|
| NC batch fails (NC error) | NCPP-NCERR | Retry via NC batch; no CCS call was made |
| NC batch fails (HUB error) | NCPP-HUBERR | Manual fix; reset to previous status to allow NC retry |
| CCS batch fails with CCS error | CSPP-CSERR | Auto-retried by Provision Rejected SO in next batch |
| CCS batch fails with HUB internal error | CSPP-HUBERR | Manual investigation required; reset SIMSTATUS to NCPP |
| OM batch fails | OMPP-ERR | OM batch retry |
| PROVSYSTEM incorrectly set to OCS for a CCS SIM (defect scenario) | — | PROVSYSTEM must be CCS for SIMs in the CCS pre-provisioning flow; audit file processing must preserve PROVSYSTEM = CCS |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| SIM PreProvisioning Charging System | Date-effective property controlling which charging system new SIMs are assigned to |
| PROVSYSTEM | Provisioning system column in SIMPreProvision table (CCS or OCS) |
| SIMSTATUS | Current pre-provisioning status of a SIM record |
| CSPP-PEND | CCS pre-provisioning in progress — row locked before CCS call |
| CSPP-CSERR | CCS returned an error during pre-provisioning — auto-retryable |
| CSPP-HUBERR | HUB internal error during CCS pre-provisioning — requires manual reset to NCPP |
| CSPP | CCS pre-provisioning successful; SubscriptionId stored |
| NCPP | NC pre-provisioning successful; awaiting CCS batch |
| PREPROV | Fully pre-provisioned across NC + CCS + OM; ready for activation |
| OMPP-ERR | Offer Manager batch error |
| CCS Batch Limit | System property setting maximum SIM count per CCS pre-provisioning batch run |
| Send Charging System | Y/N system property controlling ONLINE_CHARGING_SYSTEM field in NC batch file header |
| ONLINE_CHARGING_SYSTEM | NC batch file header field — OCS or CCS |
| RELATED_PARTY_ID | NC batch file detail field — always TMPAYM\<RootBUID\>C |
| Proposition Code Mapping | Table mapping Proposition Code + Provisioning System to PCRF attribute values (pcrfCustom1, pcrfCustom16, pcrfCustom17) |
| Provision Rejected SO | HUB Service Order raised for CSPP-CSERR SIMs to trigger auto-retry in next CCS batch run |
| BO_SIMPreProvision | Back Office extract of SIM pre-provisioning data; now includes Provisioning System column |
| /hybrid-accounts/bulk | OM REST API for bulk account updates — used in OM batch step for both OCS and CCS SIMs |
| cs_subscriber_id | OM /hybrid-accounts/bulk field for CCS SIM — TMSN\<OriginalDGC\> |
| cs_account_id | OM /hybrid-accounts/bulk field for CCS SIM — TMAC\<HMbrID\> |
| ocs_id | OM /hybrid-accounts/bulk field for OCS SIMs — OMITTED for CCS SIMs |
| Hub.net CCS events | Hub.net screen view showing CCS-specific pre-provisioning events for CCS SIMs |
