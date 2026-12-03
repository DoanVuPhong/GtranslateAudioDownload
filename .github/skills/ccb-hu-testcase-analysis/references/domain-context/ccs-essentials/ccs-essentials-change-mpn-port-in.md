# Domain Context — CCS Essentials Change MPN / Port In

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

CCS Essentials Change MPN / Port In is the domain responsible for changing the mobile number (MPN) on an Essentials subscription managed in CCS, covering two distinct service order types: Change Subscription Number and Port In.

For CCS subscriptions, both flows replace the legacy OCS ChangeSubIdentity call with a CCS `/subscription/number` call via the Billing Partner API. Netcracker receives a standard modifyService request (unchanged in content, with OCS Customer Key format retained). Offer Manager receives an UpdateSubscriber call with the Subscription ID instead of the OCS Subscriber Key, and the Action Type distinguishes the two flows.

For shared concepts (entity identity, Netcracker CCS parameters), see [ccs-essentials-overview.md](ccs-essentials-overview.md).

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| CARE / Syniverse | Change Subscription Number SO raised via CARE or Hub.net; Port In triggered by MPN report from Syniverse or via CARE |
| HUBVB | Orchestrates the Service Order: calls CCS /subscription/number, NC modifyService, OM UpdateSubscriber |
| CCS (Matrixx) | Updates the subscription's mobile number via /subscription/number |
| Billing Partner API | CCS-facing interface — /subscription/number endpoint |
| Netcracker (NC) | Receives modifyService to update the MPN on the network element |
| Offer Manager (OM) | Receives UpdateSubscriber to record the new MPN; uses Subscription ID for CCS subscriptions |

### CCS /subscription/number Request

| Field | Value | Source |
|-------|-------|--------|
| `SubscriptionId` | `TMSN<OriginalDGC>` | Stored SubscriptionID on the subscription in HUB |
| `SubscriberId` | `TMSR<OriginalDGC>` | Derived from OriginalDGC |
| `DeviceId` | `TMDV<OriginalDGC>` | Derived from OriginalDGC |
| `oldSubscriptionMsisdn` | Current MPN | Current value on the subscription |
| `newSubscriptionMsisdn` | New MPN | The new required MPN |

> **Note:** Field names updated from earlier design (`oldValue`→`oldSubscriptionMsisdn`, `newValue`→`newSubscriptionMsisdn`; `operation` and `externalAccountId` removed per latest API Gateway YAML).

### Offer Manager UpdateSubscriber — CCS Change

For CCS subscriptions, the Offer Manager UpdateSubscriber call sends the **Subscription ID** instead of the OCS Subscriber Key. The Action Type distinguishes the two flows.

| SO Type | OM Action Type | Identifier Sent |
|---------|---------------|-----------------|
| Change Subscription Number | `Change MPN` | Subscription ID (`TMSN<OriginalDGC>`) |
| Port In | `Port In` | Subscription ID (`TMSN<OriginalDGC>`) |

> For OCS subscriptions, the OCS Subscriber Key is sent to OM instead of the Subscription ID. The Action Type values are the same.

### NC modifyService — Identity

The Netcracker modifyService request for CCS subscriptions uses the OCS Customer Key format in `relatedParty` (per CR_01 revert). No change to the content of the modifyService request compared to OCS subscriptions, except for the CCS-specific parameters defined in [ccs-essentials-overview.md §2](ccs-essentials-overview.md).

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| OCS ChangeSubIdentity is not called for CCS subscriptions | Replaced by CCS /subscription/number in both Change Subscription Number and Port In flows |
| OM receives Subscription ID for CCS subscriptions | OCS Subscriber Key is not sent to OM for CCS subscriptions |
| NC relatedParty retains OCS format | TMPAYM\<RootBUID\>C — OCS Customer Key format is retained for NC modifyService |
| Port In uses the same CCS service call as Change Subscription Number | /subscription/number request parameters are identical; only the OM Action Type differs |

---

## 4. Domain State Model

### Change Subscription Number SO Lifecycle

| State | Description |
|-------|-------------|
| Created | SO raised; CCS call not yet made |
| In Progress | CCS /subscription/number call in progress |
| Completed | CCS, NC, and OM all updated successfully |
| Failed | CCS /subscription/number failed — MPN not changed |

### Port In SO Lifecycle (same structure)

| State | Description |
|-------|-------------|
| Created | Port In SO raised (via Syniverse MPN report or CARE) |
| In Progress | CCS /subscription/number call in progress |
| Completed | CCS, NC, and OM all updated successfully |
| Failed | CCS /subscription/number failed — MPN not changed |

---

## 5. Domain Interaction Flow (Conceptual)

```
Change Subscription Number SO or Port In SO raised
        |
        v
Is Provisioning System = CCS?
        |
        +-- NO:  OCS ChangeSubIdentity (legacy flow)
        |
        +-- YES:
                  |
                  v
        CCS POST /subscription/number
          - SubscriptionId: TMSN<OriginalDGC>
          - SubscriberId: TMSR<OriginalDGC>
          - DeviceId: TMDV<OriginalDGC>
          - oldSubscriptionMsisdn: current MPN
          - newSubscriptionMsisdn: new MPN
                  |
                  +-- [CCS response: error?]
                  |     YES: SO does not progress → MPN not changed
                  |
                  v
        NC modifyService
          - relatedParty: TMPAYM<RootBUID>C (OCS format)
          - pcrfCustom1: TM-CCS
          - onlineChargingSystem: CCS
          - msisdn: new MPN
                  |
                  v
        OM UpdateSubscriber
          - SubscriptionID: TMSN<OriginalDGC> [not OCS Subscriber Key]
          - Action Type: 'Change MPN' (Change Subscription Number SO)
                      or 'Port In' (Port In SO)
          - New MPN
                  |
                  v
        SO: Completed — MPN updated in CCS, NC, and OM
```

---

## 6. Domain Decision Rules

### CCS vs OCS Call Selection

- WHEN Change Subscription Number SO or Port In SO is processed AND Provisioning System = CCS → CCS /subscription/number is called; OCS ChangeSubIdentity is not called.
- WHEN Provisioning System = OCS → OCS ChangeSubIdentity is called; CCS is not called.

### OM Identifier Selection

- WHEN OM UpdateSubscriber is called for a CCS subscription → Subscription ID (TMSN format) is sent.
- WHEN OM UpdateSubscriber is called for an OCS subscription → OCS Subscriber Key is sent.

### Action Type Selection

- WHEN the SO type is Change Subscription Number → OM Action Type = 'Change MPN'.
- WHEN the SO type is Port In → OM Action Type = 'Port In'.

### Error Handling

- WHEN CCS /subscription/number fails → SO does not progress; MPN is not changed.
- WHEN NC modifyService fails → SO does not progress after the NC step.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| CCS /subscription/number call fails | SO transitions to Failed — MPN is not changed in CCS, NC, or OM |
| NC modifyService fails after CCS succeeds | SO transitions to Failed — NC and OM not updated; CCS has the new MPN |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| /subscription/number | Billing Partner API endpoint for changing the MPN on a CCS subscription |
| OCS ChangeSubIdentity | Legacy OCS call for MPN changes; not called for CCS subscriptions |
| Change Subscription Number SO | HUB service order for an agent-initiated or customer-initiated MPN change |
| Port In SO | HUB service order for porting the number from another provider to Tesco Mobile |
| Syniverse | Third-party number portability platform — triggers Port In via MPN report |
| OM UpdateSubscriber | Offer Manager call to record the new MPN; uses Subscription ID for CCS subscriptions |
| oldSubscriptionMsisdn | /subscription/number request field for the current MPN before the change |
| newSubscriptionMsisdn | /subscription/number request field for the new MPN after the change |
