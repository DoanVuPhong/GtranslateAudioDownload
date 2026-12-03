# Domain Context — CCS PAYM SIM Swap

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

CCS PAYM SIM Swap is the domain responsible for processing SIM replacement operations on Pay Monthly subscriptions within the Convergent Charging System (CCS).

For CCS PAYM subscriptions, SIM Swap requires no CCS-specific development changes. The existing Modify Service flow to Netcracker continues as-is. CCS is transparent to the SIM Swap operation — the charging system is unaffected by SIM replacement because CCS subscription identity is based on the subscription account, not the physical SIM.

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| CARE | Customer management portal — CSR initiates SIM Swap |
| HUBVB | Orchestration engine — manages SIM Swap SO lifecycle |
| Netcracker (NC) | Network management — processes the Modify Service request to associate the new SIM with the subscription |
| CCS (Matrixx) | Convergent Charging System — not directly involved in SIM Swap processing |

### SIM Swap Characteristics

| Aspect | Behavior |
|--------|----------|
| CCS Impact | None — no CCS API calls required |
| NC Impact | Modify Service request sent to NC with new SIM details |
| Subscription Identity | CCS subscription identity is based on account/subscription ID, not physical SIM |
| ICCID Change | Updated in NC and HUB — CCS does not store or reference ICCID |
| MSISDN | Remains unchanged during SIM Swap |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| SIM Swap does not modify CCS subscription state | CCS is not involved in SIM replacement — no API calls to CCS |
| The existing Modify Service flow to NC is unchanged for CCS PAYM | Same NC request/response processing as OCS subscriptions |
| MSISDN is preserved during SIM Swap | Only the physical SIM (ICCID) changes — the mobile number remains the same |
| CCS subscription identity is account-based, not SIM-based | SIM replacement does not affect charging system identity |

---

## 4. Domain State Model

### SIM Swap SO Lifecycle

| State | Description |
|-------|-------------|
| Created | SO exists; SIM Swap processing not started |
| In Progress | Modify Service request sent to NC |
| Completed | NC confirms new SIM association — SIM Swap complete |
| Failed | NC Modify Service failed — terminal state |

**State transitions:**
- Created → In Progress: Modify Service request initiated
- In Progress → Completed: NC confirms successful SIM update
- In Progress → Failed: NC reports failure

### Subscription SIM State

| State | Description |
|-------|-------------|
| Original SIM | Subscription associated with the original physical SIM |
| New SIM | Subscription associated with the replacement SIM after Modify Service completes |

---

## 5. Domain Interaction Flow (Conceptual)

```
SIM Swap request received
        |
        v
SIM Swap SO created
        |
        v
Modify Service request sent to Netcracker
  - New SIM (ICCID) details provided
  - MSISDN unchanged
  - [No CCS interaction required]
        |
        v
Netcracker processes SIM association update
        |
        v
SIM Swap SO: Completed
```

---

## 6. Domain Decision Rules

### CCS Exclusion

- WHEN a SIM Swap is requested for a CCS PAYM subscription, no CCS API calls are made.
- WHEN the SIM Swap processing completes, CCS subscription state remains unchanged.

### NC Processing

- WHEN a SIM Swap is requested, the system sends a Modify Service request to NC with the new SIM ICCID.
- WHEN NC confirms the SIM update, the SIM Swap SO transitions to Completed.
- The Modify Service request and response handling is identical for CCS PAYM and OCS PAYM subscriptions.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| NC Modify Service fails to update the SIM association | SIM Swap SO transitions to Failed |
| New SIM ICCID is invalid or already in use | NC rejects the Modify Service — SIM Swap SO transitions to Failed |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| SIM Swap | Replacement of the physical SIM card while preserving the subscription and mobile number |
| SIM Swap SO | Service Order created for a SIM replacement operation |
| Modify Service | Netcracker operation to update the SIM association for a subscription |
| ICCID | Integrated Circuit Card Identifier — unique identifier of the physical SIM card |
| MSISDN | Mobile Subscriber ISDN Number — the customer's mobile phone number, preserved during SIM Swap |
