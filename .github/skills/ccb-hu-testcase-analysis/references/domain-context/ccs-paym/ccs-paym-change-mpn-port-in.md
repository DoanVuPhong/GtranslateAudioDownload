# Domain Context — CCS PAYM Change MPN and Port In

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

CCS PAYM Change MPN and Port In is the domain responsible for processing mobile phone number changes and number portability (port-in) operations on Pay Monthly subscriptions within the Convergent Charging System (CCS).

Both operations update the subscription's mobile phone number — Change MPN assigns a new Tesco Mobile number, while Port In transfers an external number to the subscription. The domain coordinates updates across CCS and Netcracker, with a critical ordering difference: Change MPN updates CCS before NC, while Port In updates NC before CCS (reverse order).

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| CARE | Customer management portal — agent initiates Change MPN or Port In |
| HUBVB | Orchestration engine — manages the SO lifecycle and coordinates CCS and NC operations |
| CCS (Matrixx) | Convergent Charging System — receives the new subscription number |
| Netcracker (NC) | Network management — receives the Modify Service request with the new number |
| Billing-Partner API | CCS-facing interface — subscription number update operation |
| Offer Manager (OM) | Account Partner operation — called for Essentials subscriptions only (not PAYM) |

### Operation Types

| Operation | Description | System Order |
|-----------|-------------|-------------|
| Change MPN | Assigns a new Tesco Mobile number | CCS first, then NC |
| Port In | Transfers an external number to the subscription | NC first, then CCS |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Change MPN updates CCS before NC | CCS subscription number update precedes NC Modify Service |
| Port In updates NC before CCS | NC Modify Service precedes CCS subscription number update — reverse order |
| OM Account Partner is called for Essentials only | PAYM subscriptions do not invoke the OM Account Partner operation |
| NC uses the OCS Customer Key format | The CCS Account Holder ID (TMAH format) is never sent to NC for these operations |
| The CCS number update replaces the legacy OCS mechanism | CCS subscriptions use the subscription number service instead of the legacy identity change service |

---

## 4. Domain State Model

### Change Subscription / Port In SO Lifecycle

| State | Description |
|-------|-------------|
| Created | SO exists; number change processing not started |
| In Progress | CCS and/or NC operations underway |
| Completed | Both CCS and NC operations successful — number updated |
| Provision Rejected | CCS or NC operation failed — terminal state |

**State transitions:**
- Created → In Progress: processing begins
- In Progress → Completed: both CCS and NC operations succeed
- In Progress → Provision Rejected: CCS or NC operation fails

---

## 5. Domain Interaction Flow (Conceptual)

### Change MPN

```
Change MPN request received
        |
        v
Change Subscription SO created
        |
        v
CCS subscription number update: assign new MPN
  - MPN sent in international format (prefix 44)
        |
        v
NC Modify Service: update network with new MPN
  - Customer identity: OCS Customer Key format
        |
        v
Change Subscription SO: Completed
```

### Port In

```
Port In request received
        |
        v
Port In SO created
        |
        v
NC Modify Service: update network with ported number
  - Customer identity: OCS Customer Key format
  - [NC is updated BEFORE CCS for Port In]
        |
        v
CCS subscription number update: assign ported number
  - MPN sent in international format (prefix 44)
        |
        v
Port In SO: Completed
```

---

## 6. Domain Decision Rules

### System Ordering

- WHEN a Change MPN is requested, the system updates CCS first, then NC.
- WHEN a Port In is requested, the system updates NC first, then CCS (reverse order).

### OM Account Partner

- WHEN the subscription is CCS PAYM, the OM Account Partner operation is not called.
- WHEN the subscription is CCS Essentials, the OM Account Partner operation is called (using the subscription ID).

### Error Handling

- WHEN the CCS subscription number update fails, the SO transitions to Provision Rejected. No automatic retry is attempted.
- WHEN the NC Modify Service fails, the system retries up to the configured retry limit. If all retries fail, the SO transitions to Provision Rejected.
- WHEN the NC asynchronous notification is not received within the timeout period or indicates failure, the SO transitions to Provision Rejected.
- An agent can manually retry the SO from its last failed step.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| CCS subscription number update fails | SO transitions to Provision Rejected — no automatic retry |
| NC Modify Service sync request fails | System retries up to configured limit; if all fail, SO transitions to Provision Rejected |
| NC asynchronous notification timeout or failure | SO transitions to Provision Rejected |
| OM Account Partner fails (Essentials only) | SO transitions to Provision Rejected — no automatic retry |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Change MPN | Operation to assign a new Tesco Mobile number to a subscription |
| Port In | Operation to transfer an external mobile number to a Tesco Mobile subscription |
| Change Subscription SO | Service Order created for a Change MPN operation |
| Port In SO | Service Order created for a Port In operation |
| Subscription Number Update | CCS operation to change the mobile number associated with a subscription |
| Modify Service | Netcracker operation to update the subscription's number at the network level |
| OM Account Partner | Offer Manager operation for CCS Essentials subscriptions — not applicable to PAYM |
| International Format | MPN sent with prefix 44 (not 0) to CCS |
| OCS Customer Key | Legacy customer identifier format used in NC requests — CCS Account Holder ID not propagated |
