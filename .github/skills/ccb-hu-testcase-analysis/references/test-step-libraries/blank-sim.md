# Test Step Library — Blank SIM & eSIM Ordering

Reusable preconditions and test steps for Blank SIM & eSIM Ordering test cases.

> Test Step Libraries describe how the system behaves and is operated.
> They do not define pass or fail results.
> Test Cases select relevant steps and define pass/fail results independently.

> **Style Rules:** Follow the [Step Library Authoring Rules](../guides/testcase-writing.md#step-library-authoring-rules) when adding or editing steps.

> **Payload Reference**: See [ows-createorder-request-schema.md](../technical-artifacts/api/ows/ows-createorder-request-schema.md) for field rules, and `ows-createorder-request-sample-*.xml` for concrete examples.

## Public Usage

This document describes workflow and execution steps that illustrate how the system behaves and is operated.

It is intended as a **reference**, not a step-by-step checklist.

- Steps in this document **do not decide whether a test passes or fails**.
- Steps are **not meant to be copied verbatim into Test Cases**.
- Test Cases select only the steps relevant to their test objective and define validation and pass/fail outcomes independently.

Use this library to understand execution flows, identify interaction surfaces (UI, APIs, jobs), and support investigation or troubleshooting.

Use Test Cases to express test intent, decide which outcomes are mandatory, and determine pass or fail results.

## Preconditions

### SIM Configuration

- **SIM-PRE-01**: SIM type mapping configured — HUBVB > Reference > SIM Type Configuration has 4 BLANK SIM entries:
  - BLANK / NULL / OAKWOOD → Order SIM Type = 4G-SIM (online)
  - BLANK / 4G-SIM / NONE → Order SIM Type = OMIT (instore with SIM Requested)
  - BLANK / NULL / NONE → Order SIM Type = OMIT (instore SIMO)
  - NULL / NONE / NULL → Order SIM Type = OMIT (fallback, no SIM element)
- **SIM-PRE-02**: eSIM dispatch configured — HUBVB > Reference > Dispatch eSIM Options:
  - Order Type = New Order / Upgrade Order
  - Netcracker Update = Immediate / Install Event / None

### Order Setup — Online / Telesales / Care (CSA)

- **SIM-PRE-03**: Online SIM order — SIM Type = BLANK, SIM Distributor = OAKWOOD, SSN not provided
- **SIM-PRE-04**: SIM request type — SIM Requested = NULL (SIMO) or 4G-SIM (DEVICE)
- **SIM-PRE-05**: MPN provided — MPN included in OWS request
- **SIM-PRE-06**: MPN not provided — NC Soft Reserve will allocate MPN

### Order Setup — Instore

- **SIM-PRE-07**: Instore SIM order — SIM Type = BLANK, SIM Distributor = NONE, SSN provided in OWS request
- **SIM-PRE-08**: MPN required — MPN provided in OWS request (required for instore)

### Order Setup — eSIM

- **SIM-PRE-09**: eSIM order — SIM Type = BLANK, SIM Distributor = DS, SIM Requested = eSIM
- **SIM-PRE-10**: IMEI available — IMEI populated in OWS payload (instore eSIM)
- **SIM-PRE-11**: IMEI not available — IMEI = NULL (online/telesales — retrieved from Stock Partner)

### Stock Availability

- **SIM-PRE-12**: In stock — product available for immediate processing
- **SIM-PRE-13**: Out of stock — Pre-Order/Back-Order pending, resume after stock available

### Customer Setup

- **SIM-PRE-14**: New customer — no existing subscriptions
- **SIM-PRE-15**: Existing customer — active subscription (for UPGRADE or additional NEW)

### Negative / Error Conditions

- **SIM-PRE-16**: Oakwood failure — Reserve returns failure or timeout
- **SIM-PRE-17**: Invalid Oakwood file — Order Update file contains mismatched MPN or invalid SSN
- **SIM-PRE-18**: eSIM dispatch failure — DispatchESIM API returns failure
- **SIM-PRE-19**: Invalid distributor — OWS request contains invalid SIM Distributor value (e.g., "UNKNOWN")
- **SIM-PRE-20**: Duplicate SSN — SSN already assigned to another subscription

---

## Test Steps

> **Format note:** This library uses two complementary formats. Execution patterns (`BSIM-PAT-*`) define parameterized, reusable interaction patterns — applicable across all scenarios that share the same action type. Discrete steps (`SIM-STEP-*`) cover specific verification and service-level actions. Test cases compose from both.

### OWS Order Submission

| Pattern ID | Description |
|---|---|
| BSIM-PAT-SUBMIT-NEW | Submit NEW Blank SIM order — any channel or SIM variant |
| BSIM-PAT-SUBMIT-UPGRADE | Submit UPGRADE Blank SIM order — any channel or SIM variant |
| BSIM-PAT-SUBMIT-VALIDATION-ERROR | Submit order and expect a validation error |

**BSIM-PAT-SUBMIT-NEW: Submit NEW Blank SIM order**

*Preconditions: SIM-PRE-01; applicable channel setup (SIM-PRE-03..06, SIM-PRE-07..08, or SIM-PRE-09..11); SIM-PRE-12 or SIM-PRE-13.*

```
Submit OWS createOrder request:
- Order Type = NEW
- Channel = <online / telesales / CSA / instore>
- SIM: Type = BLANK, Distributor = <OAKWOOD / NONE / DS>, SSN = <provided / not provided>, SIM Requested = <NULL / 4G-SIM / eSIM>
- MPN = <provided / not provided>
- IMEI = <populated / NULL> (eSIM only)

Observed state:
- Order submission response returned
- Order record present with SIM attributes as submitted
```

**BSIM-PAT-SUBMIT-UPGRADE: Submit UPGRADE Blank SIM order**

*Preconditions: SIM-PRE-01; SIM-PRE-15; applicable channel setup (SIM-PRE-03..04, SIM-PRE-07..08, SIM-PRE-09, or none for no-SIM upgrade); SIM-PRE-02 (eSIM only).*

```
Submit OWS createOrder request:
- Order Type = UPGRADE
- Channel = <online / telesales / CSA / instore>
- SIM: Type = BLANK, Distributor = <OAKWOOD / NONE / DS / omit>, SSN = <provided / not provided / omit>, SIM Requested = <NULL / 4G-SIM / eSIM / NONE>
- MPN = <existing subscription MPN>
- IMEI = <populated / NULL> (eSIM only)
- Netcracker Update = <Immediate / Install Event / None> (eSIM UPGRADE only)

Observed state:
- Order submission response returned
- Existing SSN retained when SIM element is omitted
```

**BSIM-PAT-SUBMIT-VALIDATION-ERROR: Submit order — expect validation error**

*Use when the test case objective is to confirm that an invalid order configuration is rejected at submission.*

```
Submit OWS createOrder request with invalid configuration: <describe invalid attribute>.

Observed state:
- Validation error response returned
- No order record created
```

*Specific error messages are defined in the test case, not the pattern. Example: missing MPN for instore `*(lib: SIM-PRE-08)*`, invalid SIM Distributor `*(lib: SIM-PRE-19)*`.*

### Oakwood Verification (Online/Telesales/CSA only)

**SIM-STEP-09: Check Oakwood Reserve and Confirm requests exist**
```
Check that Oakwood Reserve and Confirm requests were sent for the order. *(check: Dynatrace)*

Observed activity:
- Oakwood Reserve request exists
- Oakwood Confirm request exists with mobilePhoneNumber = <Order MPN or Soft Reserved MPN>
```

**SIM-STEP-10: Check no Oakwood requests sent (instore)**
```
Check that no Oakwood Reserve or Confirm requests were sent. *(check: Dynatrace)*

Observed activity:
- No Oakwood Reserve or Confirm requests present (instore orders do not involve Oakwood)
```

**SIM-STEP-11: Upload Oakwood Order Update file**
```
Upload Oakwood Order Update file with SSN (MPN optional) to fileinbox folder.

Observed state:
- File received and processed
- SSN updated in SelfCareOrder
```

### Service Order Verification — NEW Orders

**SIM-STEP-12: Check subscription pending state (before Oakwood file)**
```
Check on CARE:

Observed state:
- Subscription status = Pending
- MPN = <Order MPN or TBC>
- SSN = NULL (not yet assigned)
- SIM Type = 4G-SIM
```

**SIM-STEP-13: Check Service Orders pending state (before Oakwood file)**
```
Check Service Orders on CARE:

Observed state:
- Sales Order → Completed Task
- Send DDI to BACS → In Progress
- No Activation SO created yet
```

**SIM-STEP-14: Check NC Soft Reserve call (MPN not provided)**
```
Check NC Soft Reserve Call logged in Sales Order events (if MPN not provided in OWS request).

Observed activity:
- NC Soft Reserve executed, MPN allocated
```

**SIM-STEP-15: Check Activation SOs + NC CreateService (after Oakwood file or instore)**
```
Check on CARE:

Observed state:
- Activate Subscription - In Progress
- Activate Subscription Task - In Progress

Observed activity:
- NC CreateService request sent with: MPN = <MPN>, SSN = <Oakwood SSN or OWS SSN>
```

**SIM-STEP-16: Check subscription active**
```
Check subscription on CARE:

Observed state:
- Status = Active
- MPN = <Order MPN or Soft Reserved MPN>
- SSN = <Oakwood SSN or OWS SSN>
- SIM Type = 4G-SIM
```

**SIM-STEP-17: Send Sync CreateService to complete Activation SOs**
```
Send Sync CreateService response.

Observed state:
- Activate Subscription SO = Completed Task
- Activate Subscription Task SO = Completed Task
```

### Service Order Verification — UPGRADE Orders

**SIM-STEP-18: Check UPGRADE SOs raised (Provision Wait)**
```
Check upgrade SOs on CARE:

Observed state:
- Upgrade Tariff - Provision Wait
- Upgrade Order - Completed Task
- Order Task - Completed Task
```

**SIM-STEP-19: Submit provision job to complete Upgrade Tariff SO**
```
Submit provision job.

Observed state:
- New subscription = Active
- Old subscription = Inactive
- MPN = Existing MPN
- SSN = <Oakwood SSN / OWS SSN / Existing SSN> (depends on SIM scenario)
- SIM Type = 4G-SIM (if SIM requested) or Existing SIM Type (if no SIM)

Observed activity:
- No NC requests sent during Upgrade Tariff
```

### Service Order Verification — eSIM Orders

**SIM-STEP-20: Check eSIM NEW order — subscription active with DS-assigned SSN**
```
Check subscription state after eSIM NEW order completes. *(check: CARE)*

Observed state:
- Subscription Status = Active
- SSN = ICCID assigned by Discovery Services
- SIM Type = eSIMDigital

Observed activity:
- Activate Subscription Task includes: Stock Partner Device Details event, DispatchESIM response
```

**SIM-STEP-21: Check NC CreateService sent immediately (Netcracker Update = Immediate)**
```
Check NC CreateService execution for eSIM activation. *(check: CARE Service Order events)*

Observed activity:
- NC CreateService sent with ICCID = DS-assigned SSN
- No Await Install Event Task present
```

**SIM-STEP-22: Check eSIM UPGRADE — SIM Swap SO raised with NC CreateService**
```
Check SIM Swap/Replacement SO and NC interaction for eSIM UPGRADE. *(check: CARE)*

Observed state:
- SIM Swap/Replacement SO = In Progress
- Dispatch eSIM SO = Completed Task
- Upgrade Tariff SO = Provision Wait

Observed activity:
- NC CreateService sent with MPN = <existing MPN>, ICCID = <DS SSN>
- Dispatch eSIM SO events include: Stock Partner Device Details, DispatchESIM response
```

**SIM-STEP-23: Send Async modifyService response and check SIM Swap completion**
```
Send Async modifyService response.

Observed state:
- SIM Swap/Replacement SO = Completed Task
```

**SIM-STEP-24: Check eSIM UPGRADE — NC CreateService deferred until Install Event**
```
Check NC CreateService is not sent until Install Event received (Netcracker Update = Install Event). *(check: CARE)*

Observed state:
- Await Install Event Task SO exists

Observed activity:
- NC CreateService not present before Install Event
```

**SIM-STEP-25: Check eSIM UPGRADE — NC not notified (Netcracker Update = None)**
```
Check NC provisioning responsibility does not apply (Netcracker Update = None). *(check: CARE)*

Observed state:
- No SIM Swap/Replacement SO created

Observed activity:
- No NC CreateService sent
- DispatchESIM request sent — SSN updated on subscription
```

### Pre-Order / Back-Order Steps

**SIM-STEP-26: Submit order — product out of stock**
```
Submit OWS Create order with product out of stock.

Observed state:
- Order status = Pre-Order Pending or Back-Order Pending
```

**SIM-STEP-27: Resume order after stock available**
```
Resume OWS request after stock becomes available, complete CCA/payment.

Observed activity:
- Order processing resumes
- NC Soft Reserve called (if MPN not provided)
```

### Configuration Verification

**SIM-STEP-28: Check SIM Type Configuration reference data**
```
In HUBVB > Reference > SIM Type Configuration:

Observed state:
- Distributor column present
- 4 BLANK SIM entries visible with OWS SIM Type, OWS SIM Requested,
  Distributor, Order SIM Type, Sub SIM Type values
```

### Multiple Items

**SIM-STEP-29: Check order with multiple line items**
```
Submit order with multiple items (e.g., DEVICE + SIMO).

Observed activity:
- Each item processed independently per channel rules
- Separate Oakwood requests per item (online)
- Separate Activation SOs per item
- NC CreateService sent for each item
```

### Negative / Error Scenarios

**SIM-STEP-30: Oakwood Reserve failure — check order handling**
```
Submit online/telesales order where Oakwood Reserve returns failure/timeout. *(lib: SIM-PRE-16)*

Observed state:
- Order remains in pending state

Observed activity:
- No Oakwood Confirm sent
- Error present in Service Order events
- No Activation SO created
```

**SIM-STEP-31: Oakwood file with invalid data**
```
Upload Oakwood Order Update file with mismatched MPN or invalid SSN. *(lib: SIM-PRE-17)*

Observed state:
- SSN not updated in SelfCareOrder

Observed activity:
- File record rejected during processing
- Error logged/reported
```

**SIM-STEP-32: eSIM DispatchESIM API failure**
```
Submit eSIM order where DispatchESIM API returns failure. *(lib: SIM-PRE-18)*

Observed state:
- Subscription not activated (no SSN assigned)

Observed activity:
- Activate Subscription Task event status = Rejected/Error
```

**SIM-STEP-33: Invalid SIM Distributor in OWS request**
```
Submit OWS createOrder with SIM Distributor = "UNKNOWN" (not in SIM Type Configuration). *(lib: SIM-PRE-19)*

Observed state:
- Validation error returned
- No subscription created
```

**SIM-STEP-34: Duplicate SSN — already assigned to another subscription**
```
Submit instore order with SSN already assigned to an active subscription. *(lib: SIM-PRE-20)*

Observed state:
- Validation error returned: SSN already in use
- Order not created (or created with error status)
```

---

## SQL Templates

```sql
-- SelfCareOrder: check SSN, SIM Type, Distributor after Oakwood file
SELECT OrderId, MPN, SSN, SIMType, SIMDistributor, OrderStatus, Channel
FROM SelfCareOrder
WHERE OrderId = <order_id>;

-- Subscription: verify SIM fields on active subscription
SELECT SubscriptionId, MPN, SSN, SIMType, Status, ProvisioningSystem
FROM Subscription
WHERE Rootbuid = <customer_id> AND Status = 'Active';

-- Service Orders: filter Activation / SIM Swap SOs
SELECT SO.ServiceOrderId, SO.TaskType, SO.Status, SO.CreatedDate
FROM ServiceOrders SO
WHERE SO.SubscriptionId = <subscription_id>
  AND SO.TaskType IN ('Activate Subscription', 'Activate Subscription Task',
                       'SIM Swap/Replacement', 'Dispatch eSIM', 'Upgrade Tariff')
ORDER BY SO.CreatedDate;

-- Service Order Events: NC CreateService details
SELECT SOE.EventName, SOE.EventStatus, SOE.EventData
FROM ServiceOrderEvents SOE
JOIN ServiceOrders SO ON SO.ServiceOrderId = SOE.ServiceOrderId
WHERE SO.SubscriptionId = <subscription_id>
  AND SOE.EventName LIKE '%CreateService%';

-- SIM Type Configuration reference data
SELECT OWSSIMType, OWSSIMRequested, Distributor, OrderSIMType, SubSIMType
FROM SIMTypeConfiguration
WHERE OWSSIMType = 'BLANK';
```
