# Domain Context — eSIM Discovery Services: Notifications API & Await Install Event Task

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [esim-overview.md](esim-overview.md) for shared concepts, invariants, and the full eSIM lifecycle before reading this file.

---

## 1. Domain Overview

The POST eSIM Notifications API is a REST API hosted by Hansen in the Hansen AWS infrastructure. Third parties (in practice, Discovery Services or TM systems) call this API to inform Hansen of eSIM install or confirmation events.

The API accepts an ICCID and an Event Type. Two event types are supported:

- **INSTALLED** — indicates the customer's device has successfully downloaded and installed the eSIM. Hansen locates a matching Pending Await Install Event Task by ICCID and creates a SIM Swap service order to update the Subscription's ICCID on Netcracker.
- **CONFIRM_FAIL** — indicates the customer refused the eSIM install or exhausted all confirmation attempts; the SM-DS platform has removed the eSIM download event. Hansen cancels the matching Pending Await Install Event Task and posts a note to CareHub.

The Await Install Event Task is a HUB task type that persists the Order context (Customer Number, MPN, IMEI, EID, ICCID) needed to act on these events. The task is created in Pending status after a successful dispatch-esim API call, when the Await Install Event flag is configured to Yes.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| POST eSIM Notifications API | A Hansen-hosted REST API (in the hub-sim-orders service) that receives eSIM event notifications from third parties. Accepts an ICCID and an Event Type. |
| Event Type = INSTALLED | Indicates a customer has successfully installed the eSIM. Triggers SIM Swap service order creation if a matching Pending Await Install Event Task exists and the Subscription is Active. |
| Event Type = CONFIRM_FAIL | Indicates the customer failed or refused eSIM installation; the SM-DS event has been removed. Triggers cancellation of the matching Pending Await Install Event Task and posting of a CareHub note. |
| Await Install Event Task | A HUB task type. Created in Pending status after dispatch-esim succeeds when the Await Install Event flag = Yes. Stores: Customer Number (Root BUID), Order ID, MPN, IMEI, EID, ICCID. |
| SIM Swap service order (from INSTALLED event) | A service order created automatically when an INSTALLED event is received and a matching Pending task exists. Triggers a Netcracker Modify Service call to update the ICCID on the Subscription. |
| CareHub Note (Await Install Event creation) | A note sent to CareHub via the accounts-partner POST Notes endpoint each time an Await Install Event Task is created. Text includes ICCID, MPN, and the Order ID of the service order awaiting installation. |
| CareHub Note (CONFIRM_FAIL) | A second note sent to CareHub when a CONFIRM_FAIL event is received. Content confirmed by TM; records the eSIM CONFIRM_FAIL event for the ICCID. |
| Service Order Note (CONFIRM_FAIL) | In addition to the CareHub note, a service order note is created on the Await Install Event Task to explain why the task was cancelled. |
| ICCID Lookup | The API uses the ICCID to locate a matching Pending Await Install Event Task. No Account ID or Account Token is passed in the API request. |
| Inactive Subscription Handling | If a matching Pending task is found but the Subscription is not Active, the task is cancelled and no SIM Swap is created. The API responds normally. |
| API Authentication | The API uses IP whitelisting, a Bearer JWT Authorization header, and a Consumer header linked to a registered HUB User. |
| Service-Order-ID in response | For INSTALLED: the ID of the created SIM Swap service order. For CONFIRM_FAIL: null. |
| NC Async handling | After the SIM Swap service order is created, Netcracker Modify Service is called synchronously. The API response to the caller is returned once the synchronous NC response is received (or times out). The system does not wait for the NC Asynchronous Notification. |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| The API does not require an Account ID or Account Token | The API operates on the ICCID alone; standard account-level authentication is not applicable |
| Only ICCID matching a Pending Await Install Event Task results in processing | Requests where no matching Pending task exists are rejected; the majority of eSIM notifications received have no matching task in Hansen |
| A SIM Swap is not created if the Subscription is not Active | An INSTALLED event for an inactive subscription still cancels the task but does not trigger a SIM Swap service order |
| The CONFIRM_FAIL response always returns null for Service-Order-ID | No SIM Swap is created for CONFIRM_FAIL events; the response field is always null |
| All exceptions on the POST eSIM Notifications API are returned to the caller | Unlike some other flows, no exceptions are sent to back-office; all errors are returned in the API response |
| An Await Install Event Task has no service order contention implications | The task does not block an Upgrade Order or Upgrade Tariff service order from completing; the task runs independently |

---

## 4. Domain State Model

### Await Install Event Task Lifecycle

| Status | Meaning | Transition |
|--------|---------|-----------|
| Pending | Task created; awaiting install event from customer's device | Initial state after dispatch-esim succeeds and flag = Yes |
| Complete | INSTALLED event received; Subscription was Active; SIM Swap SO created | Set after SIM Swap SO successfully processed |
| Cancelled | CONFIRM_FAIL received; or Subscription not Active on INSTALLED; or deactivation; or replacement; or manual cancel | See state transitions in overview file |

### INSTALLED Event Processing

| Condition | Outcome |
|-----------|---------|
| Matching Pending task found, Subscription Active | SIM Swap SO created; NC Modify Service called; task set to Complete; API returns 200 with SIM Swap SO ID |
| Matching Pending task found, Subscription not Active | Task cancelled; no SIM Swap SO; API returns 200 |
| No matching Pending task found | Error returned: Await Install Event Task not found |

### CONFIRM_FAIL Event Processing

| Condition | Outcome |
|-----------|---------|
| Matching Pending task found | CareHub note posted; service order note added to task; task set to Cancelled; API returns 200; Service-Order-ID = null |
| No matching Pending task found | Error returned: Await Install Event Task not found |

### API-Level Validation Outcomes

| Validation | Failure Outcome |
|-----------|----------------|
| Unsupported HTTP method | Entire call rejected |
| Missing required HTTP headers (Authorization, Transaction ID, Consumer) | Entire call rejected |
| Invalid required HTTP headers | Entire call rejected |
| Insufficient access rights (per security settings) | Entire call rejected |
| Invalid Event Type value | Entire call rejected; error: Invalid Event Type |

---

## 5. Domain Interaction Flow (Conceptual)

### POST eSIM Notifications — INSTALLED

```
INSTALLED event received (ICCID + Event Type = INSTALLED)
       │
       ├── API-level validation (auth, headers)
       │       └── Failure → call rejected
       │
       ├── Locate Pending Await Install Event Task by ICCID
       │       └── Not found → error: Await Install Event Task not found
       │
       ├── Is Subscription Active?
       │       ├── No → Task cancelled; no SIM Swap; 200 returned
       │       └── Yes → continue
       │
       ├── Create SIM Swap service order (using Customer Number + MPN from task + ICCID)
       ├── NC Modify Service called synchronously (update ICCID on Netcracker)
       ├── API response returned (200; Service-Order-ID populated)
       └── Task set to Complete
```

### POST eSIM Notifications — CONFIRM_FAIL

```
CONFIRM_FAIL event received (ICCID + Event Type = CONFIRM_FAIL)
       │
       ├── API-level validation (auth, headers)
       │       └── Failure → call rejected
       │
       ├── Locate Pending Await Install Event Task by ICCID
       │       └── Not found → error: Await Install Event Task not found
       │
       ├── CareHub note posted
       ├── Add Service Order note to Await Install Event Task (CONFIRM_FAIL reason)
       ├── Set task status to Cancelled
       └── 200 returned; Service-Order-ID = null
```

### Await Install Event Task Creation

```
dispatch-esim API call succeeds (ICCID received)
       │
       └── Await Install Event flag = Yes?
               ├── No  → No task created
               └── Yes → Task created (Pending)
                       └── CareHub note posted
                               Note: eSIM <ICCID> for MPN <MPN> made available for download;
                               SO <order ID> created to await installation
```

---

## 6. Domain Decision Rules

| Condition | Rule |
|-----------|------|
| Event Type = INSTALLED, Pending task found, Subscription Active | SIM Swap SO created; task → Complete |
| Event Type = INSTALLED, Pending task found, Subscription not Active | Task → Cancelled; no SIM Swap |
| Event Type = INSTALLED, no Pending task | Error: Await Install Event Task not found |
| Event Type = CONFIRM_FAIL, Pending task found | CareHub note + SO note posted; task → Cancelled; Service-Order-ID = null |
| Event Type = CONFIRM_FAIL, no Pending task | Error: Await Install Event Task not found |
| Invalid Event Type value | Error: Invalid Event Type; call rejected |
| API-level validation fails (auth, headers, access) | Entire call rejected |

---

## 7. Error Conditions

| Error | Outcome |
|-------|---------|
| Missing or invalid required header | Entire call rejected |
| Invalid JWT token / insufficient access rights | Entire call rejected |
| Invalid Event Type value | Entire call rejected |
| Await Install Event Task not found (any Event Type) | API error response returned; no further processing |
| NC Async Notification not received or indicates failure after API response returned | NC Error Report updated; API response has already been returned to the caller |

---

## 8. Glossary

| Term | Meaning |
|------|---------|
| POST eSIM Notifications API | Hansen-hosted REST API that receives INSTALLED and CONFIRM_FAIL eSIM events; part of hub-sim-orders service |
| INSTALLED | Event Type indicating customer successfully installed the eSIM |
| CONFIRM_FAIL | Event Type indicating customer refused/failed eSIM installation; SM-DS event removed |
| Await Install Event Task | HUB task in Pending status that holds Order context for automatic SIM Swap creation |
| SIM Swap service order | A service order created automatically on receipt of an INSTALLED event; updates the ICCID on Netcracker |
| CareHub Note | A note posted to CareHub via the accounts-partner API on task creation and on CONFIRM_FAIL |
| SM-DS | Subscription Manager – Discovery Server; DS platform that manages the eSIM download event lifecycle |
| Service-Order-ID | Response field containing the created SIM Swap SO ID (INSTALLED) or null (CONFIRM_FAIL) |
| NC Modify Service | The Netcracker call made by the SIM Swap service order to update the ICCID on the subscription |
| Consumer header | HTTP header identifying the registered HUB User making the API call |
| Transaction ID | HTTP header providing a unique correlation identifier for the API call |
| accounts-partner POST Notes | The existing Hansen-consumed API endpoint used to post notes to CareHub |
