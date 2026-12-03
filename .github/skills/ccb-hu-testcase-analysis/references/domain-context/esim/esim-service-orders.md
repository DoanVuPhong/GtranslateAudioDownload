# Domain Context — eSIM Discovery Services: Service Orders & Lifecycle Management

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [esim-overview.md](esim-overview.md) for shared concepts, invariants, and the full eSIM lifecycle before reading this file.

---

## 1. Domain Overview

This area covers the service order and lifecycle management aspects of the eSIM Discovery Services domain:

- **Dispatch eSIM service order wizard** — a HUB.net (CARE) service order that allows Care agents to re-dispatch an eSIM ad hoc when a customer did not receive or lost their original eSIM.
- **Cancel eSIM API** — an API hosted by Discovery Services that Hansen calls to cancel an eSIM at DS. Used in three scenarios: deactivation, replacement orders, and manual cancellation of the Await Install Event Task.
- **Deactivation integration** — when a subscription is deactivated, Hansen cancels any Pending Await Install Event Task and, if the subscription's SIM Type is in the "Cancel eSIM SIM Types" list, calls the Cancel eSIM API.
- **Manual task cancellation** — an operator can manually cancel a Pending Await Install Event Task via the HUB.net Actions menu, which also triggers the Cancel eSIM API call.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| Dispatch eSIM Service Order | A HUB.net service order wizard enabling Care agents to request re-dispatch of an eSIM for an existing subscription. Calls the device-details API and dispatch-esim API in sequence. |
| Dispatch eSIM Wizard — Page 1 | The agent selects a Subscription from the account's Active Subscriptions. HUB checks for a Pending Await Install Event Task; if one exists, the service order cannot proceed. |
| Dispatch eSIM Wizard — Page 2 | The agent reviews or edits the IMEI (pre-populated from the most recent Device inventory on the Subscription if available). After confirmation, device-details and dispatch-esim APIs are called. |
| Cancel eSIM API | An API hosted by Discovery Services, accessed via the TM API Gateway. Hansen calls it with the ICCID to instruct DS to cancel the eSIM. |
| Cancel eSIM SIM Types | A HUB system property (string list) of SIM Type values for which the Cancel eSIM API is applicable. When null, the Cancel eSIM API is not called in any context. |
| ICCID Source for Cancel eSIM | When a Pending Await Install Event Task exists for the Subscription, its stored ICCID is used. Otherwise the Subscription's current ICCID is used. |
| Deactivation — Cancel Await Install Event Step | During Deactivation (Account or Subscription service order), if a Pending Await Install Event Task exists, it is cancelled first (before the Cancel eSIM call). A task event is added: "Task cancelled due to subscription being deactivated." |
| Deactivation — Cancel eSIM Step | After all other deactivation steps complete, if the Subscription's SIM Type is in the "Cancel eSIM SIM Types" list, the Cancel eSIM API is called. Failure does not fail the deactivation SO. |
| Manual Task Cancellation via HUB.net | A Pending Await Install Event Task may be cancelled by an operator via the Actions menu in HUB.net. A notes field must be populated. If "Cancel eSIM SIM Types" is not null, the Cancel eSIM API is called; if the call fails, the task remains in Pending status and the cancel may be retried. |
| Service Order Contention | The Dispatch eSIM service order wizard checks only for a Pending Await Install Event Task; no other service order contention applies. |
| Provision Rejected Status | If either the device-details or dispatch-esim API call fails during the Dispatch eSIM SO wizard, the service order is placed in Provision Rejected status. The agent can retry or delete the service order. The service order can also be resumed from the Service Orders or Tasks screen. |
| Most Recent Device Inventory | The pre-population logic for the IMEI field on Wizard Page 2 uses the most recent Device inventory on the Subscription, determined by the inventory Start Date. |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| A Dispatch eSIM service order cannot start if a Pending Await Install Event Task exists | The wizard blocks at Page 1 if a pending task is found; an error is displayed |
| The Deactivation service order always completes regardless of Cancel eSIM outcome | Cancel eSIM failure is recorded as an event but does not prevent deactivation from completing |
| Cancel Await Install Event Task precedes Cancel eSIM during deactivation | The task is cancelled first because it is less likely to fail; eSIM cancellation follows |
| Manual task cancellation only succeeds if Cancel eSIM API succeeds (when applicable) | If "Cancel eSIM SIM Types" is not null and the Cancel eSIM call fails, the task remains Pending; the agent must retry |
| The IMEI field on the Dispatch eSIM wizard is always editable by the agent | Regardless of whether the IMEI was pre-populated from inventory, the agent may change the value |
| Cancel eSIM is only called via deactivation, replacement order, or manual task cancellation | The Cancel eSIM API is not called from any other source |
| An Account that is not Active cannot have a Dispatch eSIM service order created | The wizard returns an error if the Account is not Active at Page 1 |
| An Account with no Active Subscriptions cannot have a Dispatch eSIM service order created | The wizard returns an error if no Active Subscriptions exist at Page 1 |

---

## 4. Domain State Model

### Dispatch eSIM Service Order States

| State | Reached When |
|-------|-------------|
| In progress (Wizard Active) | Agent is stepping through the wizard |
| Provision Rejected | device-details or dispatch-esim API call fails during wizard processing |
| Complete | Both API calls succeed; ICCID stored; Await Install Event Task created (if flag = Yes) |

### Dispatch eSIM Wizard Progression

| Step | Condition | Outcome |
|------|-----------|---------|
| Page 1 — Account not Active | — | Error: "This Account is not Active. No further action can be taken." |
| Page 1 — No Active Subscriptions | — | Error: "There were No Active Subscriptions Found for this Account." |
| Page 1 — Pending Await Install Event Task exists | — | Error: "Cannot request Dispatch eSIM while there is an Await Install Event Task pending." |
| Page 1 — No blocking condition | Agent selects Subscription | Proceeds to Page 2 |
| Page 2 — IMEI field | IMEI found on most recent Device inventory | Field pre-populated with found IMEI |
| Page 2 — IMEI field | No Device or no IMEI on Device inventory | Field empty; agent must enter IMEI |
| Page 2 — Agent confirms | device-details and dispatch-esim calls succeed | ICCID + EID stored; Await Install Event Task created if flag = Yes; SO Complete |
| Page 2 — Agent confirms | Either API call fails | SO placed in Provision Rejected; error displayed; agent can retry or delete |

### Deactivation Lifecycle — eSIM Steps

| Step | Condition | Outcome |
|------|-----------|---------|
| Standard deactivation steps | All channels (HUB.net, REST API, Treatment) | OCS Deregistration, NC Delete, etc. execute as standard |
| Cancel Await Install Event Task | Pending Await Install Event Task exists | Task cancelled; event added: "Task cancelled due to subscription being deactivated" |
| Cancel eSIM API call | SIM Type in "Cancel eSIM SIM Types" property | Cancel eSIM API called; success or failure event added to deactivation SO; SO completes regardless |

### Manual Await Install Event Task Cancellation

| Condition | Outcome |
|-----------|---------|
| "Cancel eSIM SIM Types" is null | Cancel eSIM API not called; task set to Cancelled |
| "Cancel eSIM SIM Types" not null, Cancel eSIM call succeeds | Event added to task; task set to Cancelled |
| "Cancel eSIM SIM Types" not null, Cancel eSIM call fails | Event added to task; task remains Pending; cancel action may be retried |

---

## 5. Domain Interaction Flow (Conceptual)

### Dispatch eSIM Service Order Wizard

```
Agent opens Dispatch eSIM service order for an Account
       │
       ├── Page 1 checks:
       │       ├── Account not Active → error; stop
       │       ├── No Active Subscriptions → error; stop
       │       ├── Pending Await Install Event Task → error; stop
       │       └── Agent selects Subscription → Page 2
       │
       └── Page 2:
               ├── IMEI pre-populated from most recent Device inventory (editable by agent)
               ├── Agent clicks Next
               │
               ├── device-details API (IMEI → EID)
               │       └── Failure → SO placed in Provision Rejected; error displayed
               │
               ├── dispatch-esim API (EID → ICCID)
               │       └── Failure → SO placed in Provision Rejected; error displayed
               │
               ├── EID + ICCID stored on service order
               ├── [Await Install Event flag = Yes?]
               │       ├── Yes → Await Install Event Task created (stores EID, ICCID, context)
               │       └── No  → No task
               └── SO set to Complete
```

### Deactivation — eSIM-Specific Steps

```
Deactivation SO (all types and channels)
       │
       ├── Standard deactivation steps (OCS, NC, etc.)
       │
       ├── [Pending Await Install Event Task exists?]
       │       └── Yes → Cancel task; add task event
       │
       └── [SIM Type in "Cancel eSIM SIM Types"?]
               ├── Yes → Cancel eSIM API called (ICCID from task if pending, else from Subscription)
               │       ├── Success → add success event to deactivation SO
               │       └── Failure → add failure event to deactivation SO (SO still completes)
               └── No / null property → Cancel eSIM not called; deactivation completes
```

### Manual Task Cancellation

```
Operator cancels Pending Await Install Event Task (Actions menu; notes mandatory)
       │
       └── [Cancel eSIM SIM Types property not null?]
               ├── No (null) → Task set to Cancelled immediately
               └── Yes → Cancel eSIM API called (ICCID from Await Install Event Task)
                       ├── Success → Event added; task set to Cancelled
                       └── Failure → Event added; task remains Pending; cancel may be retried
```

---

## 6. Domain Decision Rules

| Condition | Rule |
|-----------|------|
| Dispatch eSIM SO started, Account not Active | Error displayed at Page 1; SO cannot proceed |
| Dispatch eSIM SO started, no Active Subscriptions | Error displayed at Page 1; SO cannot proceed |
| Dispatch eSIM SO started, Pending Await Install Event Task exists | Error displayed at Page 1; SO cannot proceed |
| Dispatch eSIM wizard API calls succeed | ICCID + EID stored; task created if Await Install Event flag = Yes |
| Dispatch eSIM wizard API calls fail | SO placed in Provision Rejected; agent can retry or delete |
| Deactivation, Pending Await Install Event Task exists | Task cancelled first, then Cancel eSIM evaluated |
| Deactivation, SIM Type in "Cancel eSIM SIM Types" | Cancel eSIM API called; failure does not block deactivation completion |
| Cancel eSIM SIM Types = null | Cancel eSIM API not called from any flow |
| Manual task cancel, Cancel eSIM fails | Task remains Pending; cancel action is retryable |

---

## 7. Error Conditions

| Error | Context | Outcome |
|-------|---------|---------|
| Account not Active | Dispatch eSIM wizard, Page 1 | Error displayed; SO cannot proceed |
| No Active Subscriptions | Dispatch eSIM wizard, Page 1 | Error displayed; SO cannot proceed |
| Pending Await Install Event Task exists | Dispatch eSIM wizard, Page 1 | Error displayed; SO cannot proceed |
| device-details API failure | Dispatch eSIM wizard, Page 2 | SO placed in Provision Rejected; error presented to agent |
| dispatch-esim API failure | Dispatch eSIM wizard, Page 2 | SO placed in Provision Rejected; error presented to agent |
| Cancel eSIM API failure during deactivation | Deactivation SO final step | Failure event added to deactivation SO; deactivation still completes |
| Cancel eSIM API failure during manual task cancellation | Manual cancel via HUB.net Actions | Failure event added to task; task remains Pending; cancel may be retried |

---

## 8. Glossary

| Term | Meaning |
|------|---------|
| Dispatch eSIM Service Order | A HUB.net wizard for Care agents to re-dispatch an eSIM for a Subscription |
| Cancel eSIM API | DS-hosted API that cancels an eSIM at Discovery Services; input: ICCID; routed via TM API Gateway |
| Cancel eSIM SIM Types | HUB system property: list of SIM Types for which Cancel eSIM is applicable; null = disabled |
| Provision Rejected | Service order status reached when an API call fails during wizard processing; agent can retry or delete |
| Most Recent Device Inventory | The Device inventory entry with the latest Start Date on the Subscription; source of IMEI pre-population in wizard |
| Deactivate Account SO | Service order that deactivates an entire account via any channel; includes eSIM cancellation steps |
| Deactivate Subscription SO | Service order that deactivates a single subscription via any channel; includes eSIM cancellation steps |
| Manual Cancellation (task) | Operator-initiated cancellation of a Pending Await Install Event Task via HUB.net Actions menu |
| ICCID Source (Cancel eSIM) | Priority: ICCID from Pending Await Install Event Task → fallback: ICCID from Subscription inventory |
| Await Install Event Task | See [esim-notifications.md](esim-notifications.md) for full task lifecycle and structure |
