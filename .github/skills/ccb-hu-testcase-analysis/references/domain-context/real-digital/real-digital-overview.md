# Domain Context — Real Digital SIM Distribution (Overview)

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
> - [real-digital-ows-ordering.md](real-digital-ows-ordering.md) — OWS Create Order: SIM Distributor attribute, bypass logic, order-time validations
> - [real-digital-sim-order-callback.md](real-digital-sim-order-callback.md) — sim-orders-callback API: ICCID delivery, activation, sync/async processing
> - [real-digital-pre-provisioning.md](real-digital-pre-provisioning.md) — SIM Pre-Provisioning: batch file interface, NC provisioning batch job, HUB screen

---

## 1. Domain Overview

Tesco Mobile does not use Oakwood for the distribution of Hybrid/Fusion SIMs. Real Digital is an alternate SIM distributor used for those orders. Both Oakwood and Real Digital can distribute SIMs; the distributor is specified at the time the order is placed through OWS (Ordering Web Services).

Two SIM distribution paths exist within HUB:

- **Oakwood path** — the existing path, used when the distributor is Oakwood or when no distributor is specified. OWS performs a Product Reservation with Oakwood and a subsequent Product Confirmation. Oakwood notifies Hansen of the distributed SIM via the Oakwood Order Update file.
- **Real Digital path** — the new path, active when the OWS Create Order request specifies `distributor = REAL_DIGITAL`. OWS bypasses the Product Reservation and Product Confirmation steps entirely. Real Digital notifies Hansen of the distributed SIM through a new REST API hosted by Hansen (sim-orders-callback). Hansen then completes the order and activates the subscription.

In addition to order-time distribution, Real Digital (and Oakwood) can request Hansen to pre-provision batches of SIMs before any customer order is placed. Pre-provisioned SIMs are provisioned onto Netcracker and OCS in advance, making activation faster when the customer order eventually arrives.

HUB maintains a dedicated set of records, screens, and status values to track the lifecycle of pre-provisioned SIMs.

**Area context files:**

| Area | Context File |
|------|-------------|
| OWS ordering with SIM Distributor | [real-digital-ows-ordering.md](real-digital-ows-ordering.md) |
| sim-orders-callback API and activation | [real-digital-sim-order-callback.md](real-digital-sim-order-callback.md) |
| SIM Pre-Provisioning batch interface and HUB screen | [real-digital-pre-provisioning.md](real-digital-pre-provisioning.md) |

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| SIM Distributor | An attribute on the OWS Create Order request that identifies who will physically distribute the SIM to the customer. Valid values: `OAKWOOD`, `REAL_DIGITAL`. Optional; omitting it defaults to the Oakwood path. |
| Oakwood Path | The existing SIM distribution flow. OWS reserves and confirms the SIM product with Oakwood. Oakwood sends an Order Update file to Hansen once the SIM is shipped, triggering subscription activation. |
| Real Digital Path | The new SIM distribution flow. OWS bypasses Product Reservation and Product Confirmation. Real Digital calls the Hansen-hosted sim-orders-callback API to provide the ICCID once the SIM is distributed, triggering activation. |
| sim-orders-callback | A REST API hosted by Hansen. Real Digital calls this API to supply the Order ID and ICCID for one or more distributed SIMs. Each valid call triggers order completion and subscription activation in HUB. |
| SIM Pre-Provisioning | A batch process by which Oakwood or Real Digital request Hansen to pre-provision SIMs onto Netcracker and OCS before any customer order is placed. SIM details (MPN, ICCID, Proposition Code) are submitted in GPG-encrypted CSV files. |
| SIMPreProvision Table | A HUB database table that records the status and lifecycle of every pre-provisioned SIM. Each row represents one SIM submitted for pre-provisioning. |
| SIMPreProvisionEvent Table | A HUB database table that records each status-change event for a pre-provisioned SIM. Events are in chronological order per SIM. |
| SIM Pre-Provision Status | A code on the SIMPreProvision table that indicates the current stage of pre-provisioning. See the Status Lifecycle below. |
| Reserve Request Event | An Order event recorded in HUB when an order is placed via the Real Digital path. The event notes that the Supplier is REAL_DIGITAL. No Reserve Response event follows (Oakwood is not contacted). |
| Proposition Code | A code submitted in the SIM pre-provisioning request file that maps to the PCRF custom values sent to Netcracker. It applies to all records in a given batch file. |
| Requester Code | Identifies the file sender: `OW` for Oakwood, `RD` for Real Digital. Included in the batch request filename. |
| Batch ID | A unique identifier generated by the sender (Oakwood or Real Digital) for each batch file. Hansen also generates a separate NC Batch ID when submitting records to Netcracker. |
| SIM Deprovision | A service order available in HUB to remove a pre-provisioned SIM from NC and OCS when it will not be used. |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Hansen does not inform Real Digital when an order is cancelled | There is no mechanism for Hansen to notify Real Digital of order cancellations; cancellation handling is outside Hansen's scope for Real Digital orders |
| Real Digital distribution is only applicable to SIMs with deliveryMethod = DELIVER | Distribution via Real Digital is ignored for device order items and for order items where the delivery method is not DELIVER |
| A Real Digital order may contain only one order item | Per Tesco Mobile requirements, an OWS Create Order request with distributor = REAL_DIGITAL must have exactly one order item; multi-item Real Digital orders are rejected |
| MPN must be provided in the OWS request for Real Digital orders | Real Digital orders require the MPN (serviceRef) to be present at order creation time; the sim-orders-callback API does not supply the MPN |
| Real Digital SIMs are assumed always in stock | Supplier Maintenance and stock-level data are not relevant for Real Digital; no stock lookup or update is performed |
| Real Digital distribution is not limited to Hybrid orders | Any order type may use the Real Digital distribution path; the restriction is delivery method and item count, not account type |
| The Oakwood Order Update file process is unchanged | Changes to the Real Digital path do not affect the existing Oakwood Order Update file processing; it continues to be driven by file data, not by pending order status |
| The Oakwood NOMPN Extract does not exclude orders distributed by Real Digital | The distributor attribute on an order has no effect on Oakwood NOMPN Extract processing; the extract is unaffected by which distributor was used |

---

## 4. Domain State Model

### SIM Pre-Provision Status Lifecycle

| Status | Meaning |
|--------|---------|
| `PPREQ` | Pre-Provision Request received and loaded successfully from the batch file. Awaiting NC pre-provisioning. |
| `NCPP-PEND` | NC pre-provisioning request is in progress (request file sent to Netcracker). |
| `NCPP-NCERR` | NC pre-provisioning failed with a Netcracker error. SIM Status can be manually reset to `PPREQ` for retry. |
| `NCPP-HUBERR` | NC pre-provisioning failed with a HUB processing error. |
| `NCPP` | NC pre-provisioning completed successfully. NC Service ID has been populated. Awaiting OCS pre-provisioning. |
| `OCSPP-PEND` | OCS pre-provisioning request is in progress. |
| `OCSPP-OCSERR` | OCS pre-provisioning failed with an OCS error. |
| `OCSPP-HUBERR` | OCS pre-provisioning failed with a HUB processing error. |
| `PREPROV` | Both NC and OCS pre-provisioning completed successfully. SIM is ready to be activated when a customer order is placed. |
| `ACTIVE` | SIM has been activated against a customer order and subscription. |
| `DEPROV` | SIM Deprovision has been initiated (pre-provisioned SIM will not be used). |
| `PRE-DEREG` | SIM is in pre-deregistration state. |
| `DEREG` | SIM has been deregistered. |
| `INACTIVE` | SIM is inactive. |

### Order-Activated SIM (Real Digital distribution path)

| Stage | Description |
|-------|-------------|
| OWS Create Order received (distributor = REAL_DIGITAL) | OWS validates the request; bypasses Supplier stock lookup, Product Reservation, and Product Confirmation; records a Reserve Request event noting Supplier = REAL_DIGITAL |
| Order created with MPN | OCS Subscriber created during order processing (because MPN is provided at create time) |
| sim-orders-callback received | Real Digital supplies the Order ID and ICCID via the Hansen-hosted API; Hansen validates the request and queues it for asynchronous processing; responds to Real Digital immediately |
| Asynchronous activation | HUB updates Order and Subscription inventory; triggers Netcracker Create Service with MPN and ICCID; subscription becomes active |

---

## 5. Domain Interaction Flow (Conceptual)

### Dual-Path — Order Flow

```
OWS Create Order
       │
       ├── distributor = OAKWOOD (or omitted)
       │       │
       │       ├── Supplier stock lookup
       │       ├── Product Reservation → Oakwood
       │       ├── Product Confirmation → Oakwood
       │       └── Oakwood Order Update file → activation
       │
       └── distributor = REAL_DIGITAL (deliveryMethod = DELIVER)
               │
               ├── No stock lookup
               ├── No Product Reservation (Reserve Request event recorded)
               ├── No Product Confirmation
               └── sim-orders-callback API (Real Digital → Hansen) → activation
```

### Pre-Provisioning — Overview

```
Oakwood or Real Digital
       │
       └── GPG-encrypted CSV batch file (Hansen AWS SFTP)
               │
               ├── File validation (Batch ID, Proposition Code, record count)
               ├── Record validation (MPN, ICCID, format)
               ├── Loaded into SIMPreProvision table (status: PPREQ)
               │
               ├── NC Pre-provisioning batch job → Netcracker (status: NCPP-PEND → NCPP)
               └── OCS Pre-provisioning batch job → OCS (status: OCSPP-PEND → PREPROV)
```

---

## 6. Domain Decision Rules

| Condition | Outcome |
|-----------|---------|
| `distributor` attribute absent from OWS request | Oakwood distribution path applies |
| `distributor = OAKWOOD` in OWS request | Oakwood distribution path applies |
| `distributor = REAL_DIGITAL` and `deliveryMethod = DELIVER` | Real Digital distribution path applies; Product Reservation and Confirmation bypassed |
| `distributor = REAL_DIGITAL` and `deliveryMethod ≠ DELIVER` | Real Digital distributor attribute is ignored; no change to standard processing |
| `distributor = REAL_DIGITAL` and more than one order item | Order rejected; error CO_509 |
| `distributor = REAL_DIGITAL` and MPN (serviceRef) not provided | Order rejected; error CO_510 |
| Pre-provisioning batch file contains a Batch ID already received for that supplier | Entire file rejected |
| Pre-provisioning batch file contains an unknown Proposition Code | Entire file rejected |
| Pre-provisioning batch file record count in Trailer does not match actual count | Entire file rejected |
| Pre-provisioning record MPN or ICCID is missing | Entire file rejected |
| Pre-provisioning record MPN does not begin with 07 or is not 11 digits | Entire file rejected |
| Pre-provisioning record MPN exists on an active Subscription in HUB | Entire file rejected |

---

## 7. Error Conditions

| Condition | Error Code / Outcome |
|-----------|---------------------|
| Real Digital order has more than one order item | CO_509: "Orders with an item to be distributed by REAL_DIGITAL must have only one order item." |
| Real Digital order has no MPN (serviceRef) | CO_510: MPN not provided error |
| sim-orders-callback: `hub_order_number` not provided | Request-level validation failure; entire call rejected |
| sim-orders-callback: `hub_order_number` not found | Per-order error reported; other orders in the same call proceed |
| sim-orders-callback: `customer_mpn` not found for the `hub_order_number` | Per-order error reported; other orders in the same call proceed |
| sim-orders-callback: ICCID already received for this Order | Per-order error reported; other orders in the same call proceed |
| sim-orders-callback: asynchronous activation failure | Activation service order placed in rejected status; if Netcracker call fails, full error included in Netcracker Error Report |
| Pre-provisioning file-level validation fails | Entire file rejected; no records loaded; ACK file reports failure |
| Pre-provisioning record-level validation fails | Entire file rejected; no records loaded; ACK file reports failures |

---

## 8. Glossary

| Term | Meaning |
|------|---------|
| REAL_DIGITAL | The enumeration value used in OWS and HUB to identify Real Digital as the SIM distributor |
| OAKWOOD | The enumeration value used in OWS and HUB to identify Oakwood as the SIM distributor |
| MPN | Mobile Phone Number; the customer-facing telephone number; also used as the subscription identifier in OWS; must be 11 digits beginning with 07 |
| ICCID | Integrated Circuit Card Identifier; the unique SIM serial number; provided by Real Digital via sim-orders-callback |
| MSISDN | Mobile Station International Subscriber Directory Number; equivalent to MPN in network provisioning contexts |
| sim-orders-callback | The REST API hosted by Hansen that Real Digital calls to report distributed SIMs |
| OWS | Ordering Web Services; the Hansen API used by Sales HUB to create and manage customer orders |
| NC | Netcracker; the network provisioning system |
| OCS | Online Charging System; the charging/balance platform used for Hybrid subscriptions |
| GPG | GNU Privacy Guard; the encryption format used for SIM pre-provisioning batch files |
| ACK | Acknowledgement; the response file Hansen generates immediately after processing a pre-provisioning batch file |
| RESULT | The second response file Hansen generates after NC and OCS pre-provisioning completes |
| SFTP | Secure File Transfer Protocol; the delivery channel used for pre-provisioning batch files |
| Product Reservation | An OWS step in the Oakwood path where Hansen reserves a SIM product with Oakwood; bypassed for Real Digital |
| Product Confirmation | An OWS step in the Oakwood path where Hansen confirms a SIM product with Oakwood; bypassed for Real Digital |
| deliveryMethod = DELIVER | The order line attribute indicating the SIM is to be physically delivered; required for Real Digital distribution to be in scope |
| Proposition Code | A code in the pre-provisioning batch file that maps to PCRF custom values sent to Netcracker; applies to all records in the batch |
| NC Batch ID | A unique identifier generated by Hansen for each Netcracker pre-provisioning submission; distinct from the Oakwood/Real Digital Batch ID |
| SIM Deprovision | A HUB service order that removes a pre-provisioned SIM from NC and OCS |
