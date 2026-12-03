# Domain Context — CCS Essentials Barring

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

CCS Essentials Barring is the domain responsible for applying and removing network-level bars on Essentials subscriptions managed on CCS.

For CCS Essentials, only Network Bars (applied via Netcracker) are applicable. Four OCS-only bar types are disabled for CCS subscriptions — their 'Update via Care' and 'Update via API' configuration flags are set to 'No'. The /Barring REST API is updated to accept both CCS and OCS subscriptions (was previously restricted to OCS only).

Treatment Bar (class9Barring) is not applicable to Essentials; it is deferred to the Pay Monthly IA.

For shared concepts (Netcracker CCS parameters), see [ccs-essentials-overview.md](ccs-essentials-overview.md).

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| CARE / Hub.net | Configure Bar/Roaming SO wizard — agent-initiated barring |
| /Barring REST API | REST API for programmatic barring requests — updated to accept CCS subscriptions |
| HUBVB | Orchestrates Barring SO lifecycle; sends NC barring request |
| Netcracker (NC) | Applies or removes network bars via barring_immediate_order service |
| CCS (Matrixx) | Not directly involved in Network Barring. Treatment Bar would call CCS — but Treatment Bar is out of scope for Essentials |

### Bar Type Classification

| Bar Name | Bar Type | CCS Essentials | Notes |
|----------|----------|----------------|-------|
| All Data | Network Bar | Supported | Sent to NC via barring_immediate_order |
| All Calls / No International | Network Bar | Supported | Sent to NC |
| Incoming Calls | Network Bar | Supported | Sent to NC |
| Outgoing SMS | Network Bar | Supported | Sent to NC |
| EU Data Bar | OCS Bar | **Disabled for CCS** | 'Update via Care' = No, 'Update via API' = No |
| ROW Data Bar | OCS Bar | **Disabled for CCS** | 'Update via Care' = No, 'Update via API' = No |
| ROW Voice Bar | OCS Bar | **Disabled for CCS** | 'Update via Care' = No, 'Update via API' = No |
| EU MO Voice Bar | OCS Bar | **Disabled for CCS** | 'Update via Care' = No, 'Update via API' = No |
| Treatment Bar (class9Barring) | CCS Treatment Bar | **Out of scope** | Deferred to Pay Monthly IA; not applicable to Essentials |

> **Configuration change:** The 4 OCS bars (EU Data Bar, ROW Data Bar, ROW Voice Bar, EU MO Voice Bar) have both their 'Update via Care' flag and 'Update via API' flag set to 'No' for CCS subscriptions. This means agents using Hub.net and callers of the /Barring API will receive an appropriate response when attempting to apply these bars on a CCS subscription.

### /Barring API Validation Update

The existing /Barring REST service previously returned an error when called for a non-OCS subscription. This validation is updated so that the /Barring API accepts requests for subscriptions with Provisioning System = CCS or OCS.

### NC Barring Request Identity

As per the general CCS Netcracker rule, the barring request to NC uses:
- `relatedParty ID` = `TMPAYM<RootBUID>C` (OCS Customer Key format — retained)
- `pcrfCustom1` = `TM-CCS` (where applicable)
- `onlineChargingSystem` = `CCS`

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| CCS Essentials supports only Network Bars via Netcracker | No OCS bar types are applicable; no CCS treatment bar calls for Essentials |
| The 4 disabled OCS bars do not trigger any system calls for CCS subscriptions | Their configuration flags prevent them from being applied via Care or API |
| Treatment Bar is not applicable to Essentials | Deferred to CCS PAYM IA — out of current scope |
| NC relatedParty retains OCS Customer Key format for barring requests | TMPAYM\<RootBUID\>C — same revert as all other NC flows |
| /Barring API must accept CCS subscriptions | Validation updated from OCS-only to CCS+OCS |

---

## 4. Domain State Model

### Barring SO Lifecycle

| State | Description |
|-------|-------------|
| Created | SO raised; NC request not yet sent |
| In Progress | NC barring_immediate_order request sent |
| Completed | NC confirms bar applied or removed |
| Failed | NC barring request failed |

### Bar State on Subscription

| Bar State | Description |
|-----------|-------------|
| Not applied | Bar is not active on the subscription |
| Applied | Bar is active — relevant network restriction in effect |

---

## 5. Domain Interaction Flow (Conceptual)

```
Barring request received
  - Source: Configure Bar/Roaming SO via Hub.net (Care), or /Barring REST API
        |
        v
Is bar type one of the 4 disabled OCS bars?
        |
        +-- YES: Request blocked — not available for CCS subscriptions
        |         ('Update via Care' = No, 'Update via API' = No flags applied)
        |
        +-- NO: Proceed with Network Bar
                  |
                  v
        Is Provisioning System = CCS or OCS?
          [/Barring API: accepts both CCS and OCS — validation updated]
                  |
                  v
        NC barring_immediate_order request
          - relatedParty: TMPAYM<RootBUID>C (OCS format)
          - pcrfCustom1: TM-CCS (for CCS subscriptions)
          - onlineChargingSystem: CCS (for CCS subscriptions)
          - Bar-specific characteristics: dataBarring, incomingCallsBarring, etc.
                  |
                  v
        Barring SO: Completed (or Failed)
```

---

## 6. Domain Decision Rules

### Bar Type Eligibility

- WHEN a barring request is received for a CCS subscription AND the bar type is one of {EU Data Bar, ROW Data Bar, ROW Voice Bar, EU MO Voice Bar} → the bar is not available; the request is blocked.
- WHEN a barring request is received for a CCS subscription AND the bar type is a Network Bar → the request proceeds via NC barring_immediate_order.

### Treatment Bar

- WHEN a barring request for Treatment Bar (class9Barring) is received for a CCS Essentials subscription → this scenario is out of scope; Treatment Bar is deferred to CCS Pay Monthly IA.

### /Barring API Subscription Type Validation

- WHEN /Barring API receives a request → subscriptions with Provisioning System = CCS are accepted (no longer rejected as non-OCS).

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| NC barring_immediate_order fails | Barring SO transitions to Failed — bar not applied or removed |
| Barring requested for a disabled OCS bar type on CCS subscription | Request blocked at entry — bar type not available for CCS; no NC call made |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Network Bar | A barring restriction applied via Netcracker to the network element; applicable to CCS Essentials subscriptions |
| OCS Bar | A barring restriction formerly applied via OCS; not applicable to CCS subscriptions; 4 specific types disabled |
| Treatment Bar | A CCS-specific bar type (class9Barring) applied via Netcracker NC; not applicable to CCS Essentials — deferred to Pay Monthly IA |
| barring_immediate_order | Netcracker service specification used for applying and removing network bars |
| EU Data Bar | OCS bar type — disabled for CCS subscriptions |
| ROW Data Bar | OCS bar type — disabled for CCS subscriptions |
| ROW Voice Bar | OCS bar type — disabled for CCS subscriptions |
| EU MO Voice Bar | OCS bar type — disabled for CCS subscriptions |
| /Barring API | REST API for programmatic barring requests — updated to accept CCS subscriptions in addition to OCS |
| Update via Care | Bar configuration flag controlling whether agents can apply the bar via Hub.net |
| Update via API | Bar configuration flag controlling whether the /Barring REST API can apply the bar |
