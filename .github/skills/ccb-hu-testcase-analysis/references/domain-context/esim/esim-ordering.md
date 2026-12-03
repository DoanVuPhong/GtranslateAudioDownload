# Domain Context — eSIM Discovery Services: OWS Ordering

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [esim-overview.md](esim-overview.md) for shared concepts, invariants, and the full eSIM lifecycle before reading this file.

---

## 1. Domain Overview

OWS Create Order is extended to support the Discovery Services distributor path. When a New or Upgrade order includes a Device and specifies SIM Distributor = DS, the order processing follows a modified path: Oakwood still reserves and confirms the Device, but the SIM reservation is omitted from the Oakwood request, and two new API calls are made at activation time to dispatch the eSIM directly to the customer's device.

Five distinct order scenarios are defined based on Order Type, Sales Channel, and whether the order is a Pre-Order or Back-Order. The timing of IMEI availability and the activation trigger differs across scenarios, but the essential dispatch sequence (device-details API → dispatch-esim API) is the same in all cases.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| SIM Distributor = DS | The distributor value that activates the eSIM Discovery Services order path. One of three distributor values alongside OAKWOOD and REAL_DIGITAL. |
| SIM Type = BLANK | The mandatory SIM type for DS eSIM orders. The OWS Create Order request must specify SIM Type = BLANK when SIM Distributor = DS. |
| SIM Requested = eSIM | The mandatory SIM Requested value for DS eSIM orders; paired with SIM Type = BLANK. |
| Oakwood SIM Omission | For DS eSIM orders, the `simRequested` element is omitted from the Oakwood Product Reserve/Confirm request. This is configured via the SIM Type Configuration Table (Order SIM Type = OMIT for the applicable row). |
| IMEI Acquisition | The point in the process where Hansen obtains the device IMEI. Instore orders: IMEI is in the OWS request. Online/Telesales orders: IMEI arrives in the Oakwood Order Update file at activation time. |
| Activation Trigger | The event that starts the device-details/dispatch-esim sequence. For online orders: Oakwood Order Update file receipt. For instore orders: OWS Async processing (New) or Upgrade Order processing final steps (Upgrade). |
| Await Install Event Flag | A flag in the Dispatch eSIM Options reference data table. When Yes, an Await Install Event Task is created after dispatch. For New Orders, this is assumed to be No. For Upgrade Orders, this flag controls whether the task is created. |
| NC Soft Reserve | A Netcracker call to reserve an MPN. Required only in scenario 5 (Pre/Back-Order NEW), where no MPN was present in the original order. Not needed for other scenarios. |
| SIM Type Configuration Table | A HUB configuration table. For DS eSIM rows, the "Order SIM Type" column is set to OMIT (suppresses simRequested in Oakwood request) and the "Subscription SIM Type" column is set to eSIMDigital (value stored on the Subscription). |
| eSIMDigital SIM Type | The SIM Type value written to the Subscription in HUB after DS eSIM activation. For New Orders: set during activation. For Upgrade Orders: set when the Upgrade Tariff service order completes at the next bill date. |
| CO_512 | Validation error: SIM Type ≠ BLANK or SIM Requested ≠ eSIM when SIM Distributor = DS. |
| CO_513 | Validation error: SIM Distributor = DS but the order contains no Device. |
| CO_514 | Validation error: SIM Distributor = DS, New non-Pre/Back-Order, and no MPN provided. |
| CO_515 | Validation error: SIM Distributor = DS, instore order, and no IMEI provided. |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| DS eSIM orders always include a Device | The DS distributor path requires a Device in the order; SIM-only orders with SIM Distributor = DS are rejected (CO_513) |
| The `simRequested` element is omitted from Oakwood Reserve/Confirm for DS orders | The Oakwood request covers the Device only; the SIM reservation with Oakwood does not apply |
| IMEI must be present before the device-details API can be called | If the IMEI is unavailable (e.g. Online channel, not yet in Oakwood Order Update file), dispatch cannot proceed at order create time |
| For New Orders, the Await Install Event flag is assumed No | No Await Install Event Task is created during New Order processing |
| For Pre/Back-Order NEW orders, NC Soft Reserve is called before dispatch APIs | The MPN is not provided at order time for Pre/Back-Orders; it is obtained from Netcracker when the Oakwood Order Update file is later received |
| Upgrade Tariff SO completion drives the eSIMDigital SIM Type update for Upgrade Orders | The Subscription SIM Type changes to eSIMDigital only when the Upgrade Tariff service order completes (next bill date), not at order create time |
| Hansen does not validate eSIM compatibility of the Device | No check is performed by Hansen to confirm the device supports eSIM |

---

## 4. Domain State Model

### Five eSIM Order Scenarios — Summary

| Scenario | Order Type | Channel | IMEI in Order | Activation Trigger | Await Install Event |
|----------|-----------|---------|--------------|-------------------|---------------------|
| #1 New — Online/Telesales | NEW | Online / Telesales | No (null) | Oakwood Order Update file | No (flag = No) |
| #2 New — Instore | NEW | Instore | Yes | OWS Async processing | No (flag = No) |
| #3 Upgrade — Online/Telesales | UPGRADE | Online / Telesales | No (null) | Oakwood Order Update file | Configurable (flag) |
| #4 Upgrade — Instore | UPGRADE | Instore | Yes | Upgrade Order processing (final steps) | Configurable (flag) |
| #5 Pre/Back-Order — Any channel | NEW or UPGRADE | Any | No (null) | Oakwood Order Update file | NEW: No; UPGRADE: Configurable |

### Order Validation Rules — DS eSIM Specific

| Check | Failure Code | Description |
|-------|-------------|-------------|
| SIM Type ≠ BLANK or SIM Requested ≠ eSIM when SIM Distributor = DS | CO_512 | SIM Type must be BLANK and SIM Requested must be eSIM when SIM Distributor is DS |
| No Device in order when SIM Distributor = DS | CO_513 | Order must include a Device when SIM Distributor is DS |
| No MPN for NEW non-Pre/Back-Order when SIM Distributor = DS | CO_514 | MPN must be provided for NEW non-Pre/Back-Order when SIM Distributor is DS |
| No IMEI for instore order when SIM Distributor = DS | CO_515 | IMEI must be provided for instore orders when SIM Distributor is DS |

### Activation Sequence Steps — Per Scenario

| Step | #1 NEW Online | #2 NEW Instore | #3 UPGRADE Online | #4 UPGRADE Instore | #5 Pre/Back-Order |
|------|-------------|--------------|-----------------|------------------|------------------|
| IMEI source | Oakwood Order Update file | OWS request | Oakwood Order Update file | OWS request | Oakwood Order Update file |
| NC Soft Reserve | No (MPN in order) | No (MPN in order) | No | No | NEW only (no MPN in order) |
| device-details API | Yes | Yes | Yes | Yes | Yes |
| dispatch-esim API | Yes | Yes | Yes | Yes | Yes |
| Await Install Event Task | No | No | Configurable | Configurable | UPGRADE: configurable |
| Subscription SIM Type set to eSIMDigital | At activation | At activation | At Upgrade tariff SO completion | At Upgrade tariff SO completion | NEW: at activation; UPGRADE: at SO completion |

---

## 5. Domain Interaction Flow (Conceptual)

### Order Processing — DS eSIM Path

```
OWS Create Order (SIM Distributor = DS)
       │
       ├── Validate DS-specific rules (CO_512–CO_515)
       │
       ├── Oakwood Product Reserve/Confirm for Device (simRequested element OMIT)
       │
       ├── Order created; standard processing applies
       │
       [IMEI obtained — instore: from OWS payload; online: from Oakwood Order Update file]
       │
       ├── device-details API called (IMEI → EID)
       │       └── Exception or blank EID → Activation SO errored; requires manual intervention
       │
       ├── dispatch-esim API called (EID + other params → ICCID)
       │       └── Exception → Activation SO errored; requires manual intervention
       │
       ├── [NEW Order]
       │       └── Subscription SIM Type = eSIMDigital; Activation completes
       │
       └── [UPGRADE Order]
               ├── Await Install Event flag = Yes → Await Install Event Task created (Pending)
               ├── Await Install Event flag = No  → No task; manual SIM Swap if needed
               └── Subscription SIM Type = eSIMDigital set at Upgrade Tariff SO completion
```

---

## 6. Domain Decision Rules

| Condition | Rule |
|-----------|------|
| SIM Distributor = DS, SIM Type ≠ BLANK or SIM Requested ≠ eSIM | Reject; CO_512 |
| SIM Distributor = DS, no Device | Reject; CO_513 |
| SIM Distributor = DS, NEW non-Pre/Back-Order, no MPN | Reject; CO_514 |
| SIM Distributor = DS, instore, no IMEI | Reject; CO_515 |
| Online/Telesales NEW or UPGRADE: IMEI arrives in Oakwood Order Update file | device-details and dispatch-esim APIs triggered on file receipt |
| Instore NEW: IMEI in OWS payload | API calls made during OWS Async processing |
| Instore UPGRADE: IMEI in OWS payload | API calls made during final steps of Upgrade Order processing |
| Pre/Back-Order NEW: no MPN at order time | NC Soft Reserve called when Oakwood Order Update file received; then dispatch APIs called |
| NEW Order, any scenario | Await Install Event flag assumed No; no task created |
| UPGRADE Order, Await Install Event flag = Yes | Await Install Event Task created in Pending status |
| UPGRADE Order, Await Install Event flag = No | No task created; Await Install Event will not be received |

---

## 7. Error Conditions

| Error | Code | Outcome |
|-------|------|---------|
| SIM Type ≠ BLANK or SIM Requested ≠ eSIM (Distributor = DS) | CO_512 | Order rejected at OWS validation |
| No Device in DS eSIM order | CO_513 | Order rejected at OWS validation |
| No MPN for NEW non-Pre/Back-Order (Distributor = DS) | CO_514 | Order rejected at OWS validation |
| No IMEI for instore DS eSIM order | CO_515 | Order rejected at OWS validation |
| device-details API fails or returns blank EID | — | Activation SO placed in errored status; manual intervention required |
| dispatch-esim API fails | — | Activation SO placed in errored status; manual intervention required |

---

## 8. Glossary

| Term | Meaning |
|------|---------|
| CO_512 | Validation error: SIM Type / SIM Requested invalid for DS distributor |
| CO_513 | Validation error: no Device in DS eSIM order |
| CO_514 | Validation error: no MPN for NEW non-Pre/Back-Order with DS distributor |
| CO_515 | Validation error: no IMEI for instore DS eSIM order |
| SIM Requested | OWS order field specifying the type of SIM requested; must be `eSIM` for DS orders |
| SIM Distributor | OWS order field identifying the SIM distributor; `DS` activates the eSIM Discovery Services path |
| simRequested | The element in the Oakwood Product Reserve/Confirm request; set to OMIT for DS orders via SIM Type Configuration Table |
| Order SIM Type = OMIT | A SIM Type Configuration Table setting that causes the simRequested element to be excluded from the Oakwood request |
| Subscription SIM Type | The SIM Type stored on the Subscription inventory in HUB after activation; `eSIMDigital` for DS eSIM orders |
| Oakwood Order Update file | The file Oakwood sends to Hansen once a Device is shipped; contains the IMEI; triggers activation for online DS eSIM orders |
| NC Soft Reserve | A Netcracker call to reserve a new MPN; required only for Pre/Back-Order NEW DS eSIM orders |
| Upgrade Tariff SO | The service order that executes at the next bill date to apply the upgrade tariff; final SIM Type update for Upgrade orders occurs at this point |
