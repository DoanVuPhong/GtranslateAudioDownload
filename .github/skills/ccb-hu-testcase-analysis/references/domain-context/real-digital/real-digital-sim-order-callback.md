# Domain Context — Real Digital: sim-orders-callback API

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [real-digital-overview.md](real-digital-overview.md) for shared concepts, invariants, and the SIM distribution dual-path model before reading this file.

---

## 1. Domain Overview

The sim-orders-callback API is a REST API hosted by Hansen within the Hansen AWS infrastructure. Real Digital calls this API to inform Hansen that one or more SIMs have been distributed to customers. Each valid order record in the API call supplies the Order ID and ICCID; Hansen uses this information to complete the order and trigger subscription activation.

The API supports batch input: a single call may contain distribution details for multiple orders. Each order record is processed independently; an error on one record does not prevent other records in the same call from being processed.

Hansen re-sequences the API processing so that Real Digital receives a response as soon as request validation is complete. The subsequent activation work (HUB data updates and Netcracker provisioning) is processed asynchronously after the response is sent. This design prevents Real Digital's calls from timing out while activation is in progress.

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| sim-orders-callback | The Hansen-hosted REST API that Real Digital calls to report distributed SIMs. Also referred to as the SIM Order Callback API. |
| Order ID (`hub_order_number`) | The Hansen order identifier; must be present in each order record submitted by Real Digital. |
| ICCID (`sim_serial_number`) | The SIM serial number provided by Real Digital; the only SIM detail that Hansen requires from Real Digital for order completion. |
| MPN (`customer_mpn`) | The mobile phone number; must already exist in HUB against the order at the time of the callback (provided in the original OWS Create Order request). The API validates that the MPN in the callback matches the order. |
| API Security | Access is controlled by IP whitelisting, a Bearer JWT token (Authorization header), and a Consumer header linked to a registered HUB User. |
| Order Completion | Once a valid sim-orders-callback record is processed, the associated order is completed and the subscription activation process is triggered. |
| Netcracker Create Service | The activation call sent to Netcracker, supplying MPN and ICCID. Called during the asynchronous activation step. |
| Order Activation Event | A HUB event recorded on the order after a sim-orders-callback record is processed. The event records the Transaction ID and ICCID received, or the error description if activation failed asynchronously. |
| Network Tariff Validation Bypass | During activation triggered by sim-orders-callback, the check that validates the network tariff value (6B, 7C, 7E, 7H, 7L, 9E) is bypassed — matching the processing applied for blank SIM orders in the Oakwood Order Update file. |
| 6E Tariff Change Bypass | During activation triggered by sim-orders-callback, the step that changes the network tariff to 6E (Flexible Cap) is bypassed — matching the processing applied for blank SIM orders in the Oakwood Order Update file. |
| Synchronous Processing | The portion of sim-orders-callback processing that completes before Hansen responds to Real Digital: request validation and queuing of activation work. |
| Asynchronous Processing | The portion of sim-orders-callback processing that occurs after Hansen responds to Real Digital: HUB data updates, subscription activation, and Netcracker Create Service call. |
| Order Dispatch Email Suppression | Hansen does not send Order Dispatch emails for Real Digital orders. This is handled outside Hansen's scope by Tesco Mobile. |
| NC Soft Reserve MSISDN | A Netcracker service call to reserve an MSISDN, used in the Oakwood path when the MPN is not known at order time. Not called for Real Digital orders because the MPN is always provided at OWS Create Order time. |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| The MPN is known at order create time for all Real Digital orders | sim-orders-callback does not supply the MPN; it is assumed to have been provided in the original OWS Create Order request; the API validates this |
| Hansen does not send Order Dispatch emails for Real Digital orders | Order dispatch communication is handled outside Hansen for Real Digital; emails are not triggered by the sim-orders-callback API |
| NC Soft Reserve MSISDN is not called for Real Digital sim-orders-callback | The MPN is already held against the order; no MSISDN reservation is required |
| Network tariff validation and the 6E tariff change are both bypassed for sim-orders-callback activation | Mirrors the blank SIM activation behaviour in the Oakwood Order Update file process |
| An error on one order record in a sim-orders-callback call does not stop other records from processing | Per-order errors are reported in the response; the remaining orders in the same call are processed as normal |
| After responding to Real Digital, asynchronous activation completes independently | Activation happens after the response is sent; Real Digital is not informed of activation success or failure |
| If asynchronous activation fails, the activation service order is placed in rejected status | Netcracker failures from asynchronous activation are included in the Netcracker Error Report |

---

## 4. Domain State Model

### sim-orders-callback Processing Phases

**Synchronous phase** — completed before Hansen responds to Real Digital:

| Phase | Description |
|-------|-------------|
| Request received | API-level validation applied (authentication, headers, access rights) |
| Request validated | Per-order validation applied for each SIM record in the call |
| Activation queued | Validated order records queued for asynchronous processing |
| Response returned | Hansen responds to Real Digital (200 or 207) |

**Asynchronous phase** — occurs after Hansen responds to Real Digital:

| Phase | Description |
|-------|-------------|
| Inventory updated | HUB Order and Subscription inventory data updated |
| Activation in progress | Subscription activation triggered; Netcracker Create Service request issued with MPN and ICCID |
| Activation outcome | On success: Order Activation Event recorded. On error: activation service order placed in rejected status; Netcracker failures recorded in the Netcracker Error Report |

### Request Validation — API-Level (All Orders Affected)

| Validation | Failure Outcome |
|-----------|----------------|
| Unsupported HTTP method | Entire call rejected |
| Missing required HTTP header | Entire call rejected |
| Invalid required HTTP header | Entire call rejected |
| Insufficient access rights | Entire call rejected |

### Request Validation — Per-Order Record

| Validation | Failure Outcome |
|-----------|----------------|
| `hub_order_number` not provided | Per-order error; other records in the call proceed |
| `hub_order_number` not found in HUB | Per-order error; other records in the call proceed |
| `customer_mpn` not found for the `hub_order_number` | Per-order error; other records in the call proceed |
| ICCID already received for this order | Per-order error; other records in the call proceed |

### Response Codes

| Code | Condition |
|------|-----------|
| 200 | No errors detected |
| 207 | Some per-order errors detected; error records included in response |
| 400 | Required field missing or in wrong format |
| 401 | Token is invalid |

### Order Event — sim-orders-callback

| Outcome | Event Description |
|---------|------------------|
| Successful | "SIM distributed by Real Digital. Transaction ID [API Transaction ID]. ICCID [ICCID received]" |
| Error | "Error processing sim-orders-callback from Real Digital: [error_description] [error]" |

---

## 5. Domain Interaction Flow (Conceptual)

### sim-orders-callback Processing Phases (detailed)

```
Real Digital → sim-orders-callback API (Order ID + ICCID per SIM)
       │
       ├── API-level validation (auth, headers, access rights)
       │       └── Failure → 400 / 401; entire call rejected
       │
       ├── Per-order validation (hub_order_number, customer_mpn, ICCID not duplicate)
       │       └── Failure → per-order error; 207 returned; other records continue
       │
       ├── Queue validated records for asynchronous processing
       │
       └── Respond to Real Digital (200 / 207)
               │
               [Asynchronous — after response sent]
               │
               ├── Update HUB Order and Subscription inventory
               ├── Trigger activation
               │       ├── No NC Soft Reserve MSISDN call
               │       ├── No Order Dispatch email
               │       ├── Bypass network tariff validation
               │       ├── Bypass 6E tariff change
               │       └── Netcracker Create Service (MPN + ICCID)
               └── Record Order Activation Event (success or error)
```

---

## 6. Domain Decision Rules

| Condition | Rule |
|-----------|------|
| API-level validation fails (auth, headers, access) | Entire call rejected; appropriate HTTP error code returned |
| Per-order `hub_order_number` not provided or not found | That order record fails; error included in response; other records continue |
| Per-order `customer_mpn` not found for the order | That order record fails; error included in response; other records continue |
| ICCID already received for the order | That order record fails; error included in response; other records continue |
| Valid order record received | Queued for asynchronous activation; 200 or 207 returned to Real Digital |
| Asynchronous activation Netcracker call fails | Activation SO placed in rejected status; error included in Netcracker Error Report |
| Network tariff validation check runs during activation | Check is bypassed; value not required to match the permitted set |
| 6E tariff change step runs during activation | Step is bypassed; tariff is not changed to 6E |

---

## 7. Error Conditions

| Error | Code | Outcome |
|-------|------|---------|
| Unsupported HTTP method | 400 | Entire call rejected |
| Missing or invalid required header | 400 | Entire call rejected |
| Invalid JWT token | 401 | Entire call rejected |
| Insufficient access rights | Varies | Entire call rejected |
| `hub_order_number` not provided | Per-order error, 207 | Order record fails; others proceed |
| `hub_order_number` not found | Per-order error, 207 | Order record fails; others proceed |
| `customer_mpn` not found for order | Per-order error, 207 | Order record fails; others proceed |
| ICCID already received for order | Per-order error, 207 | Order record fails; others proceed |
| Async activation Netcracker failure | No API response impact | Activation SO rejected; NC Error Report updated |

---

## 8. Glossary

| Term | Meaning |
|------|---------|
| sim-orders-callback | The Hansen-hosted REST API; Real Digital calls it to supply distributed SIM ICCIDs |
| `hub_order_number` | The Hansen Order ID; a required field in each per-order record in the API call |
| `customer_mpn` | The MPN (mobile phone number) in the API request; validated against the order record in HUB |
| `sim_serial_number` | The ICCID field in the API request |
| JWT | JSON Web Token; the bearer token used for API authentication |
| Consumer header | An HTTP header identifying the HUB User making the API call; the User must be registered in HUB |
| Synchronous steps | API validation and queuing; completed before Hansen responds to Real Digital |
| Asynchronous steps | HUB data updates, activation, Netcracker Create Service; completed after Hansen responds to Real Digital |
| NC Soft Reserve MSISDN | Netcracker service for MSISDN reservation; not called for Real Digital activation (MPN already known) |
| Netcracker Create Service | Netcracker provisioning call supplied with MPN and ICCID; executed during asynchronous activation |
| Network Tariff Validation | A check during activation that the network tariff is one of a permitted set (6B, 7C, 7E, 7H, 7L, 9E); bypassed for Real Digital activation |
| 6E Tariff Change | An activation step that changes the network tariff to 6E (Flexible Cap); bypassed for Real Digital activation |
| Order Dispatch Email | An outbound notification to the customer; suppressed for Real Digital orders |
| Netcracker Error Report | A report that accumulates Netcracker provisioning failures; includes async activation failures for Real Digital |
