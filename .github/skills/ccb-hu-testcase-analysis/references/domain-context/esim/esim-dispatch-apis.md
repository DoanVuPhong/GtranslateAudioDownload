# Domain Context — eSIM Discovery Services: External Dispatch APIs

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [esim-overview.md](esim-overview.md) for shared concepts, invariants, and the full eSIM lifecycle before reading this file.

---

## 1. Domain Overview

Two external API calls form the core of the eSIM dispatch sequence in the Discovery Services path. Both are called by Hansen via the TM API Gateway:

- **device-details API** (hosted by Oakwood): Hansen supplies the device IMEI and receives the EID (the eSIM chip's serial number) in the response.
- **dispatch-esim API** (hosted by Discovery Services): Hansen supplies the EID (and optionally other parameters) and receives the ICCID of the dispatched eSIM in the response.

These two APIs are called in sequence during order activation, the Dispatch eSIM service order, and any scenario where a DS eSIM needs to be dispatched or re-dispatched. The EID from the device-details response is the mandatory input to the dispatch-esim request. All other parameters in each response are ignored by Hansen.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| device-details API | An API hosted by Oakwood, accessed by Hansen via the TM API Gateway. Input: device IMEI. Output: EID. Hansen ignores all other response parameters. |
| dispatch-esim API | An API hosted by Discovery Services, accessed by Hansen via the TM API Gateway. Input: EID (mandatory) plus optional parameters from the Dispatch eSIM Options Table. Output: ICCID. Hansen ignores all other response parameters. |
| EID | The Embedded Identity Document; the eSIM chip's unique serial number within the device. Obtained from the device-details API response. Required input for dispatch-esim. |
| ICCID (from dispatch-esim) | The SIM serial number assigned to the dispatched eSIM. Received from the dispatch-esim API response. Stored on the Order and Subscription in HUB. |
| IMEI | The device identifier passed to the device-details API. Source differs by channel: present in the OWS request for instore orders; present in the Oakwood Order Update file for online orders. |
| stock-partner API | The API that contains the device-details endpoint. The endpoint is enhanced to include the EID in its response; EID was not included prior to this domain. |
| Dispatch eSIM Options Table | A HUB reference data table that controls what parameters are included in the dispatch-esim API request. Configured per scenario (New Order, Upgrade Order, Dispatch eSIM service order). Also contains the Await Install Event flag. |
| Await Install Event Flag | Held in the Dispatch eSIM Options Table. When Yes, an Await Install Event Task is created after the dispatch-esim call returns the ICCID. |
| EID stored on Await Install Event Task | If the Await Install Event flag is Yes, the EID received from device-details is stored on the Await Install Event Task (in addition to the ICCID from dispatch-esim). |
| API authentication | Both APIs require a Bearer JWT Authorization header and a Correlation ID. The device-details API also requires the IMEI number as input. |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| The device-details API must be called before the dispatch-esim API | The EID from device-details is the mandatory input to dispatch-esim; the two calls are always sequential |
| The IMEI must be known before the dispatch sequence can begin | If the IMEI is unavailable at order time (online channels), the dispatch sequence cannot start until the Oakwood Order Update file is received |
| Hansen stores the EID from device-details for use in dispatch-esim and (if applicable) the Await Install Event Task | The EID is an intermediate value used in subsequent steps and persisted on the task when one is created |
| Hansen stores the ICCID from dispatch-esim on the Order and Subscription inventory | The ICCID becomes the Subscription's SIM serial number in HUB per standard activation handling |
| All response parameters other than EID (device-details) and ICCID (dispatch-esim) are ignored | Hansen's integration only reads the specific fields it needs |
| A failed or blank-EID device-details response terminates activation | No dispatch-esim call is made if device-details fails or returns no EID; the activation SO enters errored status |
| A failed dispatch-esim response terminates activation | Activation cannot complete without the ICCID; the activation SO enters errored status |

---

## 4. Domain State Model

### API Call Sequence — During Activation

| Phase | Condition | Outcome |
|-------|-----------|---------|
| device-details API called | IMEI is available | EID returned and stored |
| device-details API called | API exception or EID blank in response | Activation SO placed in errored status; no further dispatch |
| dispatch-esim API called | Valid EID received | ICCID returned; stored on Order and Subscription |
| dispatch-esim API called | API exception | Activation SO placed in errored status |
| Await Install Event Task creation | Await Install Event flag = Yes (UPGRADE/ad hoc SO) | EID + ICCID + Order context stored on task |
| Await Install Event Task creation | Await Install Event flag = No | No task created; activation completes normally |

### EID and ICCID Storage Points

| Value | Stored Where |
|-------|-------------|
| EID | Order details in HUB; Await Install Event Task (if flag = Yes) |
| ICCID | Order details in HUB; Subscription inventory in HUB; Await Install Event Task (if flag = Yes) |

### Dispatch eSIM API — Context by Invocation Source

| Invocation Source | Parameters Available to dispatch-esim |
|------------------|--------------------------------------|
| NEW Order (any channel) | eid, mpn, emailAddress, orderRef, orderItemId, orderId |
| UPGRADE Order (any channel) | eid, mpn, emailAddress, orderRef, orderItemId, orderId |
| Dispatch eSIM service order (ad hoc) | eid, mpn, emailAddress |

---

## 5. Domain Interaction Flow (Conceptual)

### Dispatch Sequence

```
IMEI available (from OWS payload or Oakwood Order Update file)
       │
       ├── device-details API (IMEI → EID)
       │       ├── Success: EID received and stored
       │       └── Failure / No EID: Activation SO errored; sequence stops
       │
       └── dispatch-esim API (EID → ICCID)
               ├── Success: ICCID received; stored on Order + Subscription
               │       └── [Await Install Event flag = Yes?]
               │               ├── Yes → Await Install Event Task created (stores EID + ICCID + context)
               │               └── No  → Activation continues; SIM Type = eSIMDigital
               └── Failure: Activation SO errored
```

---

## 6. Domain Decision Rules

| Condition | Rule |
|-----------|------|
| device-details API returns a valid EID | dispatch-esim API is called with that EID |
| device-details API exception or EID absent/blank | Activation SO placed in errored status; dispatch-esim not called |
| dispatch-esim API returns a valid ICCID | ICCID stored on Order and Subscription; Await Install Event Task created if flag = Yes |
| dispatch-esim API exception | Activation SO placed in errored status |
| Await Install Event flag = Yes in Dispatch eSIM Options Table | EID and ICCID stored on task; task created in Pending status after dispatch-esim succeeds |
| Await Install Event flag = No in Dispatch eSIM Options Table | No task created; activation proceeds to completion |

---

## 7. Error Conditions

| Error | Trigger | Outcome |
|-------|---------|---------|
| device-details API exception | Any | Activation SO placed in errored status; manual intervention required; dispatch sequence halted |
| device-details API returns blank or absent EID | EID not in response | Same as exception; treated as failure |
| dispatch-esim API exception | Any | Activation SO placed in errored status; manual intervention required |

---

## 8. Glossary

| Term | Meaning |
|------|---------|
| device-details API | Oakwood-hosted endpoint (within stock-partner API) that returns EID for a given IMEI |
| dispatch-esim API | DS-hosted endpoint that directs DS to dispatch an eSIM to a device; returns ICCID |
| EID | Embedded Identity Document; the eSIM chip serial number; output of device-details API; input of dispatch-esim API |
| ICCID | SIM serial number for the dispatched eSIM; output of dispatch-esim API; stored on the Subscription in HUB |
| IMEI | Device serial number; input to device-details API; source differs by order channel |
| stock-partner API | The Oakwood API containing the device-details endpoint |
| TM API Gateway | Tesco Mobile's API Gateway; Hansen routes both external API calls through it |
| Dispatch eSIM Options Table | HUB reference data table controlling dispatch-esim request content and Await Install Event flag per scenario |
| Await Install Event Flag | Boolean flag in Dispatch eSIM Options Table; Yes = create Await Install Event Task after dispatch |
| Correlation ID | A unique transaction identifier included in all external API requests; equivalent to Transaction ID in other Hansen APIs |
