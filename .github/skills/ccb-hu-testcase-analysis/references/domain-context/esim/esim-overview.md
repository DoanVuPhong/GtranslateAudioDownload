# Domain Context — eSIM Discovery Services (Overview)

> **Intent:**
> This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> The content in this document MUST remain valid even if:
> - no test cases exist
> - no QA team exists
> - no specific delivery milestone exists
>
> **This is the overview file.** See area context files for detailed decision rules:
> - [esim-ordering.md](esim-ordering.md) — OWS ordering: 5 scenarios, order-time validations, IMEI acquisition, SIM type assignment
> - [esim-dispatch-apis.md](esim-dispatch-apis.md) — device-details API (IMEI → EID) and dispatch-esim API (EID → ICCID)
> - [esim-notifications.md](esim-notifications.md) — POST eSIM Notifications: INSTALLED and CONFIRM_FAIL events; Await Install Event Task lifecycle
> - [esim-service-orders.md](esim-service-orders.md) — Dispatch eSIM service order wizard; Cancel eSIM API; deactivation and replacement integration; manual task cancellation

---

## 1. Domain Overview

Tesco Mobile has introduced a new eSIM delivery model using a Discovery Services (DS) supplier. This model differs from the existing QR Code eSIM Pack solution in several material ways: the new eSIMs are SIM type BLANK rather than PRE_PROVISIONED, they are dispatched to the customer's device in real time, and they can only be downloaded once.

Hansen supports this model through a new `DS` distributor option in OWS. When an order is placed with SIM Distributor = DS, Hansen orchestrates the real-time eSIM dispatch by calling two external APIs in sequence: the device-details API (to obtain the EID of the customer's device's eSIM chip from Oakwood) and the dispatch-esim API (to instruct Discovery Services to dispatch the eSIM and receive the ICCID in return).

For Upgrade orders, a configurable Await Install Event flag determines whether Hansen creates an Await Install Event Task. When this task is created, Hansen waits for a customer's device to notify that the eSIM has been successfully installed (via the POST eSIM Notifications API). On receipt of an `INSTALLED` event, Hansen automatically creates a SIM Swap service order to update the ICCID on Netcracker. On receipt of a `CONFIRM_FAIL` event, the task is cancelled and a note is posted to CareHub.

A Dispatch eSIM service order wizard in CARE (HUB.net) enables Care agents to re-dispatch an eSIM ad hoc when a customer does not receive or has lost their original eSIM. A Cancel eSIM API allows Hansen to notify Discovery Services to cancel an eSIM when the associated subscription is deactivated, when a replacement order occurs, or when the Await Install Event Task is manually cancelled.

**Area context files:**

| Area | Context File |
|------|-------------|
| OWS eSIM ordering (5 scenarios, validations, SIM type) | [esim-ordering.md](esim-ordering.md) |
| External dispatch APIs (device-details, dispatch-esim) | [esim-dispatch-apis.md](esim-dispatch-apis.md) |
| eSIM Notifications API and Await Install Event Task | [esim-notifications.md](esim-notifications.md) |
| Service orders, Cancel eSIM, deactivation, replacement | [esim-service-orders.md](esim-service-orders.md) |

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| Discovery Services (DS) | The new eSIM supplier and distributor. DS receives dispatch requests from Hansen via the TM API Gateway and delivers the eSIM to the customer's device in real time. |
| DS Distributor | The `DS` value for the SIM Distributor attribute in OWS Create Order. Triggers the eSIM Discovery Services processing path. |
| eSIM Discovery Services Path | The order processing path active when SIM Distributor = DS. Hansen calls the device-details API and dispatch-esim API during activation; Oakwood is still responsible for the physical Device. |
| eSIM Type — BLANK | The SIM type used for eSIMs dispatched via Discovery Services. Contrasts with PRE_PROVISIONED, which is used in the existing QR Code eSIM Pack solution. |
| SIM Type = eSIMDigital | The SIM Type value stored on the Subscription in HUB after a DS eSIM is dispatched. This value is sourced from the "Subscription SIM Type" column of the SIM Type Configuration Table. |
| EID | The Embedded Identity Document; the unique serial number of the eSIM chip inside an eSIM-capable device. Obtained by Hansen via the device-details API using the IMEI. Required to call the dispatch-esim API. |
| ICCID | The SIM serial number (SSN). For DS eSIMs, the ICCID is received in the response from the dispatch-esim API and stored on the Subscription in HUB. |
| Await Install Event Flag | A configuration flag in the Dispatch eSIM Options reference data table. When set to Yes, an Await Install Event Task is created after a successful dispatch-esim API call. When set to No, no task is created. |
| Await Install Event Task | A HUB task created in Pending status after a DS eSIM is dispatched for an Upgrade order or ad hoc Dispatch eSIM service order. Stores the Customer Number, Order ID, MPN, IMEI, EID, and ICCID. Triggers automatic SIM Swap creation when an INSTALLED event is received. |
| INSTALLED Event | A notification type received through the POST eSIM Notifications API. Indicates a customer has successfully downloaded and installed the eSIM. Triggers creation of a SIM Swap service order if a matching Await Install Event Task exists. |
| CONFIRM_FAIL Event | A notification type received through the POST eSIM Notifications API. Indicates the customer refused the eSIM install or exhausted all confirmation attempts; the SM-DS event has been removed by DS. Cancels the Await Install Event Task and posts a note to CareHub. |
| Cancel eSIM API | An external API hosted by Discovery Services. Hansen calls this API with an ICCID to instruct DS to cancel the eSIM. Used during deactivation, replacement orders, and manual task cancellation. |
| Cancel eSIM SIM Types | A HUB system property containing the list of SIM Type values for which the Cancel eSIM API should be called. Acts as an on/off switch: when null, the Cancel eSIM API is not called. |
| IMEI Acquisition | The process by which Hansen obtains the device IMEI needed to call the device-details API. For instore orders, the IMEI is present in the OWS request. For online orders, the IMEI is received in the Oakwood Order Update file at activation time. |
| Dispatch eSIM Options Table | A reference data table in HUB. Configures the content of dispatch-esim API requests (EID, MPN, email address, order references) and the Await Install Event flag per scenario. |
| Oakwood SIM Omission | For DS eSIM orders, the `simRequested` element is omitted from the Oakwood Product Reserve/Confirm request for the Device. This is controlled by setting the "Order SIM Type" column in the SIM Type Configuration Table to OMIT for the applicable row. |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| DS eSIMs can only be downloaded once | The Discovery Services eSIM is a single-download resource; re-download is not supported by the DS platform |
| DS distributor is only applicable to SIM items, not device items | The distributor attribute on a device order item is ignored; DS distribution applies exclusively to the SIM component of the order |
| DS distributor requires the order to include a Device | An order with SIM Distributor = DS must contain a Device; SIM-only orders with DS are not in scope |
| DS eSIMs have SIM type BLANK in the order request | The SIM Type value submitted in the OWS Create Order request must be BLANK when the distributor is DS; PRE_PROVISIONED is used only for the out-of-scope QR Code eSIM Pack path |
| The physical Device is still fulfilled by Oakwood on DS eSIM orders | The change to DS only affects the SIM component; Oakwood Product Reserve/Confirm for the Device proceeds normally, with the SIM element omitted |
| The Await Install Event Task is never created manually | Tasks are created only by the Ordering process or the Dispatch eSIM service order; manual creation is not permitted |
| An Await Install Event Task blocks a second Dispatch eSIM service order | A new Dispatch eSIM service order cannot be submitted while a Pending Await Install Event Task exists for the subscription |
| A failed Cancel eSIM call does not fail the parent deactivation service order | Deactivation completes regardless of Cancel eSIM outcome; the failure is recorded as an event on the service order |
| The Cancel eSIM ICCID source is the Await Install Event Task (if Pending), otherwise the Subscription | When a Pending Await Install Event Task exists, its stored ICCID is used for the Cancel eSIM call; the Subscription's ICCID is used only when no pending task exists |
| Hansen does not validate whether the Device in the order is eSIM-capable | No eSIM compatibility check is performed on the Device by Hansen; responsibility for device eligibility lies outside Hansen |

---

## 4. Domain State Model

### Await Install Event Task State Transitions

| Transition | Trigger |
|-----------|---------|
| Created (Pending) | dispatch-esim API call succeeds; Await Install Event flag = Yes |
| Pending → Complete | INSTALLED event received via POST eSIM Notifications API; SIM Swap service order created and processed |
| Pending → Cancelled (CONFIRM_FAIL) | CONFIRM_FAIL event received via POST eSIM Notifications API; CareHub note posted |
| Pending → Cancelled (Deactivation) | Subscription deactivated; Cancel eSIM called if applicable |
| Pending → Cancelled (Manual via HUB.net) | Care agent cancels via Actions menu; Cancel eSIM called if "Cancel eSIM SIM Types" is not null |
| Pending → Cancelled (Replacement Order) | Replacement Order processing triggers Cancel eSIM |
| Pending → Cancelled (Inactive Subscription) | INSTALLED or CONFIRM_FAIL event received but Subscription is not Active; task cancelled; no SIM Swap created |

### eSIM Order Activation State

| Order Channel | IMEI Available At | Activation Trigger | Steps After IMEI |
|--------------|------------------|--------------------|-----------------|
| Online / Telesales (NEW or UPGRADE) | Oakwood Order Update file receipt | Oakwood Order Update file | device-details API call → dispatch-esim API call → activation continues |
| Instore (NEW) | OWS Create Order request (IMEI in payload) | OWS Async processing | Same two API calls |
| Instore (UPGRADE) | OWS Create Order request (IMEI in payload) | OWS Upgrade Order processing (final steps) | Same two API calls |
| Pre-Order / Back-Order (NEW or UPGRADE) | Oakwood Order Update file (after stock available) | Oakwood Order Update file | Same two API calls; NEW also calls NC Soft Reserve |

### Subscription SIM Type Progression

| Phase | SIM Type Value |
|-------|---------------|
| OWS Create Order request | BLANK |
| During activation (stored on Order/Subscription interim) | eSIMDigital (via SIM Type Configuration Table) |
| NEW Order complete | eSIMDigital |
| UPGRADE Order — at order creation | Existing SIM Type unchanged |
| UPGRADE Order — at Upgrade Tariff SO completion (next bill date) | eSIMDigital (updated by standard Upgrade tariff SIM Type assignment) |

---

## 5. Domain Interaction Flow (Conceptual)

### End-to-End eSIM Discovery Services Flow

```
OWS Create Order (SIM Distributor = DS, SIM Type = BLANK, SIM Requested = eSIM)
       │
       ├── Oakwood Product Reserve/Confirm for Device (simRequested OMIT)
       ├── Order created in HUB
       │
       [IMEI available — from order request (instore) or Oakwood Order Update file (online)]
       │
       ├── device-details API call (IMEI → EID)
       │       └── Failure → Activation SO errored; manual intervention required
       │
       ├── dispatch-esim API call (EID → ICCID dispatched to customer device)
       │       └── Failure → Activation SO errored; manual intervention required
       │
       ├── [Await Install Event flag = Yes, Upgrade / ad hoc?]
       │       ├── Yes → Await Install Event Task created (Pending); CareHub note sent
       │       └── No  → Activation proceeds; SIM Type = eSIMDigital stored on Subscription
       │
       └── [Await Install Event Task Pending]
               │
               ├── INSTALLED event received → SIM Swap SO created → Task Complete
               ├── CONFIRM_FAIL event received → Task Cancelled; CareHub note posted
               └── Deactivation / Replacement / Manual → Cancel eSIM API called; Task Cancelled
```

---

## 6. Domain Decision Rules

| Condition | Outcome |
|-----------|---------|
| SIM Distributor = DS, SIM Type ≠ BLANK or SIM Requested ≠ eSIM | Order rejected; CO_512 |
| SIM Distributor = DS, Order has no Device | Order rejected; CO_513 |
| SIM Distributor = DS, NEW order (not Pre/Back-Order), no MPN | Order rejected; CO_514 |
| SIM Distributor = DS, instore order, no IMEI | Order rejected; CO_515 |
| Await Install Event flag = Yes (Upgrade or Dispatch eSIM SO) | Await Install Event Task created after successful dispatch-esim call |
| Await Install Event flag = No | No task created; manual SIM Swap required if needed |
| INSTALLED event received, matching Pending Await Install Event Task found, Subscription Active | SIM Swap service order created; Task set Complete |
| INSTALLED event received, matching Pending task found, Subscription not Active | Task cancelled; no SIM Swap created |
| INSTALLED or CONFIRM_FAIL event received, no matching Pending task found | API error returned: Await Install Event Task not found |
| CONFIRM_FAIL event received | Task cancelled; CareHub note posted; Service Order ID null in response |
| Cancel eSIM API called | Uses ICCID from Pending Await Install Event Task if one exists; otherwise uses Subscription ICCID |
| Cancel eSIM SIM Types system property is null | Cancel eSIM API is not called in any Cancel eSIM-dependent flow |
| Cancel eSIM call fails | Failure recorded as event on parent SO; parent SO not failed (deactivation still completes) |
| device-details API fails or returns blank EID | Activation SO placed in errored status; manual intervention required |
| dispatch-esim API fails | Activation SO placed in errored status; manual intervention required |

---

## 7. Error Conditions

| Error | Code | Outcome |
|-------|------|---------|
| SIM Distributor = DS: SIM Type ≠ BLANK or SIM Requested ≠ eSIM | CO_512 | Order rejected |
| SIM Distributor = DS: no Device in order | CO_513 | Order rejected |
| SIM Distributor = DS: NEW non-Pre/Back-Order, no MPN | CO_514 | Order rejected |
| SIM Distributor = DS: instore order, no IMEI | CO_515 | Order rejected |
| device-details API exception or EID blank in response | n/a | Activation SO errored; manual resolution required |
| dispatch-esim API exception | n/a | Activation SO errored; manual resolution required |
| POST eSIM Notifications: Await Install Event Task not found | Error response | API call rejected |
| POST eSIM Notifications: Pending task found, Subscription not Active | n/a | Task cancelled; no SIM Swap; API responds normally |
| POST eSIM Notifications: invalid Event Type | Error response | API call rejected |
| Cancel eSIM API: unsuccessful | n/a | Event recorded on parent SO; parent SO not failed; task may remain Pending if manual cancel |

---

## 8. Glossary

| Term | Meaning |
|------|---------|
| DS | Discovery Services; the new eSIM distributor introduced with this domain |
| EID | Embedded Identity Document; the eSIM chip serial number inside a device; obtained via device-details API |
| ICCID | Integrated Circuit Card Identifier; the SIM serial number; for DS eSIMs, received from dispatch-esim API |
| IMEI | International Mobile Equipment Identity; the device identifier used to look up the EID |
| eSIMDigital | The SIM Type value stored on a Subscription after a DS eSIM is activated; sourced from the SIM Type Configuration Table |
| BLANK | The SIM Type value required in the OWS Create Order request for DS eSIM orders |
| PRE_PROVISIONED | The SIM Type used in the existing QR Code eSIM Pack solution; not applicable to the DS path |
| Await Install Event Task | A HUB task that tracks an outstanding eSIM install event; stores Order context needed for automatic SIM Swap creation |
| INSTALLED | POST eSIM Notifications event type indicating successful eSIM download and installation by the customer |
| CONFIRM_FAIL | POST eSIM Notifications event type indicating the customer failed or refused the eSIM installation |
| SM-DS | Subscription Manager – Discovery Server; the DS platform that manages the eSIM download event |
| Dispatch eSIM Options Table | HUB reference data table configuring dispatch-esim API request content and the Await Install Event flag per scenario |
| Cancel eSIM SIM Types | HUB system property listing SIM Types for which the Cancel eSIM API is called; null disables Cancel eSIM |
| TM API Gateway | The Tesco Mobile API Gateway through which Hansen routes both the device-details and dispatch-esim API requests |
| CO_512–CO_515 | Order validation error codes specific to DS eSIM orders |
| OWS | Ordering Web Services; the Hansen API used by Sales HUB to place customer orders |
