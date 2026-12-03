# Test Step Library — OWS & Ordering Domain

Reusable preconditions, test steps for OWS (Ordering Web Services) and order provisioning test cases.

> Test Step Libraries describe how the system behaves and is operated.
> They do not define pass or fail results.
> Test Cases select relevant steps and define pass/fail results independently.

> **Style Rules:** Follow the [Step Library Authoring Rules](../guides/testcase-writing.md#step-library-authoring-rules) when adding or editing steps.

## Public Usage

This document describes workflow and execution steps that illustrate how the system behaves and is operated.

It is intended as a **reference**, not a step-by-step checklist.

- Steps in this document **do not decide whether a test passes or fails**.
- Steps are **not meant to be copied verbatim into Test Cases**.
- Test Cases select only the steps relevant to their test objective and define validation and pass/fail outcomes independently.

Use this library to understand execution flows, identify interaction surfaces (UI, APIs, jobs), and support investigation or troubleshooting.

Use Test Cases to express test intent, decide which outcomes are mandatory, and determine pass or fail results.

## Preconditions

### Provisioning System Setup *(migration period only — not applicable post-migration)*

- **OWS-PRE-01**: OCS-only mode — HUB Provisioning System property = "OCS"
- **OWS-PRE-02**: CCS-only mode — HUB Provisioning System property = "CCS"
- **OWS-PRE-03**: Tariff routes to OCS — Test tariff with Tariff Provisioning System = "OCS"
- **OWS-PRE-04**: Tariff routes to CCS — Test tariff with Tariff Provisioning System = "CCS"
- **OWS-PRE-05**: Tariff routes to both — Test tariff with Tariff Provisioning System = "BOTH"
- **OWS-PRE-06**: Tariff not configured — Test tariff with Tariff Provisioning System = NULL
- **OWS-PRE-07**: Invalid tariff config — Test tariff with Tariff Provisioning System = "INVALID" (negative test)

### Customer Setup

- **OWS-PRE-09**: Existing OCS customer — Customer Provisioning System = "OCS"
- **OWS-PRE-10**: Existing CCS customer — Customer Provisioning System = "CCS"
- **OWS-PRE-11**: Migrating customer — in migration cohort (CCSMigrationStatus exists, RollBack <> 'Y')
- **OWS-PRE-12**: Unconfigured customer — Customer Provisioning System = NULL (negative test)
- **OWS-PRE-13**: Invalid customer config — Customer Provisioning System = "INVALID" (negative test)
- **OWS-PRE-14**: Non-migrating customer — no CCSMigrationStatus entries (BAU processing)

### Migration Stage Setup *(for Add-to-Cohort / OM_02 tests)*

> **Cross-reference**: These stages mirror SE-PRE-02~05 in [ccs-migration.md](ccs-migration.md).

- **OWS-PRE-15**: Ready for preload — IP_01 Completed, PL_01 Not initiated
- **OWS-PRE-16**: Preload sent — IP_01 Completed, PL_01 Completed, PL_04 Not initiated
- **OWS-PRE-17**: OCS redirect pending — IP_01 Completed, PL_01 Completed, PL_04 Completed, MG_01 Not initiated
- **OWS-PRE-18**: NC update pending — IP_01 Completed, PL_01 Completed, PL_04 Completed, MG_01 Batch File sent, no response received

### Mock/Failure Triggers

- **OWS-PRE-19**: CCS failure trigger — MPN ending with "500" triggers CCS BillingPartner.createAccount mock failure
- **OWS-PRE-20**: OCS failure trigger — MPN containing "501" in 3 digits before last 2 triggers OCS.changeSubInfoRequest mock failure

---

## Test Steps

### OWS API Steps

**OWS-STEP-01: Submit createOrder SOAP request (provisioning system validation)**
```
Submit OWS createOrder SOAP request:
- Order Type: NEW / UPGRADE
- Customer: new / existing
- HUB Prov Sys = <OCS/BOTH/MIG/CCS>
- Tariff Prov Sys = <OCS/CCS/BOTH/NULL>
- OWS Prov Sys override = <NULL/OCS/CCS> (optional, for Friendly testing)

Observed state:
- Response code 200
- Order record created
```

**OWS-STEP-02: Submit createOrder with OWS Prov Sys override (Friendly testing)**
```
Submit OWS createOrder SOAP request with manual override:
- OWS Prov Sys = "<OCS/CCS>" (override, conflicts with Tariff Prov Sys)

Observed state:
- Response code 200
- Subscription Provisioning System = <OWS_override_value> (not Tariff Prov Sys value)
```

**OWS-STEP-03: Submit createOrder — expect validation error**
```
Submit OWS createOrder SOAP request:
- Provisioning config: invalid (e.g. Tariff Prov Sys = NULL or "INVALID")

Observed state:
- Error code: "CO_126"
- Error message: "Provisioning System Validation Error"
- No order record created
```

### Provisioning Verification

**OWS-STEP-04: Check Subscription Provisioning System**
```
Query database for new subscription's Provisioning System.

Observed state:
- Subscription Provisioning System = "<expected>" based on priority rules:
    1. HUB = "OCS" → always OCS (ignores tariff & OWS override)
    2. HUB = "CCS" → always CCS (ignores tariff & OWS override)
    3. HUB = "BOTH/MIG" + existing customer → matches Customer Prov Sys
    4. HUB = "BOTH/MIG" + new customer → uses Tariff Prov Sys (or OWS override if set)
```

**OWS-STEP-05: Check Customer Provisioning System set for new customer**
```
Query Customer Provisioning System in database.

Observed state:
- Customer Provisioning System = "<OCS/CCS>" (set based on first order)
```

**OWS-STEP-06: Check provisioning calls executed (OCS)**
```
Check Activate Subscription Task SO:
- OCS: createSubscribe + changePayRelation events
- Event Status = Completed Task

Observed activity:
- Provisioning request sent to OCS
```

**OWS-STEP-07: Check provisioning calls executed (CCS)**
```
Check Activate Subscription Task SO:
- CCS: BillingPartner.createAccount event
  + accountId = Customer HMAC (e.g., TMAC12345)
  + accountHolderId = Customer HMBR (e.g., TMAH789012)
  + subscriptionId = MPN
  + Event Status = Completed Task

Observed activity:
- Provisioning request sent to CCS
```

**OWS-STEP-08: Check provisioning NOT sent to wrong system**
```
Check order provisioned to <expected_system> only.

Observed state:
- No provisioning request sent to <other_system>
```

**OWS-STEP-09: Check no subscription created (rejection)**
```
Query database for subscription.

Observed state:
- No subscription record created
- Order rejected
```

### Migration Cohort Steps (OM_02 — Add to Cohort)

**OWS-STEP-10: Check NEW order cohort entry — OCS BAU, no additional API calls**
```
Check after NEW order for cohort entry customer (OCS BAU flow). *(check: CARE, DB)*

Observed state:
- New CCSMigrationStatus entry: all preload fields NULL, MGBATCHID = same as existing

Observed activity:
- BAU OCS provisioning only: createSubscribe + changePayRelation
- No CCS or OCS migration API calls
```

**OWS-STEP-11: Check NEW order cohort entry — OCS + CCS preload**
```
Check after NEW order for cohort entry customer (OCS + CCS preload flow). *(check: CARE, DB)*

Observed state:
- New CCSMigrationStatus entry: CCSPreload = 'Complete', CCSPreLoadSentDate/RecvDate populated
- Existing subscriptions unchanged

Observed activity:
- OCS provisioning: createSubscribe + changePayRelation
- CCS: BillingPartner.createAccount
```

**OWS-STEP-12: Check CCS preload failure — cohort rollback triggered**
```
Check after NEW order where CCS BillingPartner.createAccount fails. *(check: CARE, DB)*

Observed state:
- No new CCSMigrationStatus entry created
- Existing subscriptions: RollBack = 'Y', RollbackReason = 'CCS preload failed'

Observed activity:
- CCS BillingPartner.createAccount: Event Status = Rejected
- Error: "Mock APIGW: Internal Server Error"
```

**OWS-STEP-13: Check NEW order cohort entry — OCS + CCS + OCS redirect**
```
Check after NEW order for cohort entry customer (OCS + CCS + OCS redirect flow). *(check: CARE, DB)*

Observed state:
- New CCSMigrationStatus entry: CCSPreload & OCSPreload = 'Complete' with dates

Observed activity:
- OCS provisioning: createSubscribe + changePayRelation
- CCS: BillingPartner.createAccount
- OCS.changeSubInfoRequest:
  + SubAccessCode.SubscriberKey = <SUBKEY>S (format: TMPAYM123456S)
  + SubProperty: C_MIGRATION = "0", C_MIGRATION_EFFECTIVEDATE = Midnight on MGDate
  + Event Status = Completed Task
```

**OWS-STEP-14: Check OCS redirect failure — cohort rollback triggered**
```
Check after NEW order where OCS.changeSubInfoRequest fails. *(check: CARE, DB)*

Observed state:
- All subscriptions (new + existing): RollBack = 'Y', RollbackReason = 'OCS redirect failed'
- RB_02a triggered

Observed activity:
- OCS.changeSubInfoRequest: Event Status = Rejected
- Error: Mapped Code 501, ResultCode 20000001
```

**OWS-STEP-15: Check NEW order cohort entry — OCS + CCS + NC CreateService**
```
Check after NEW order for cohort entry customer (OCS + CCS + NC update flow). *(check: CARE, DB)*

Observed state:
- New CCSMigrationStatus entry: UpdNC = 'Complete', UpdNCSentDate/RecvDate populated
- Subscription on CARE: Provisioning System = CCS

Observed activity:
- OCS provisioning: createSubscribe + changePayRelation
- CCS: BillingPartner.createAccount
- NC.CreateService v2.0:
  + gtNetcracker.subProvSys = 'C'
  + onlineChargingSystem = 'CCS'
  + Event Status = Completed Task
🔗 Technical Artifact: NC.CreateService v2.0 — endpoint `orderManagement/2.0/service-orders`
```

**OWS-STEP-16: Check NC CreateService failure — cohort rollback triggered**
```
Check after NEW order where NC.CreateService returns failure. *(check: CARE, DB)*

Observed state:
- New subscription: UpdNC = 'Error'
- All subscriptions: RollBack = 'Y', RollbackReason = 'Network update failed'
- RB_02a triggered

Observed activity:
- NC.CreateService: error response received
```

**OWS-STEP-17: Check UPGRADE order — PR_01 workflow, no cohort addition**
```
Check after UPGRADE order for migrating customer. *(check: CARE, DB)*

Observed state:
- Service Order Type = 'Change Tariff' (PR_01 workflow)
- No 'Activate Subscription Task' SO created
- Existing CCSMigrationStatus entry unchanged

Observed activity:
- No OM_02 cohort addition logic invoked
```

**OWS-STEP-18: Check BAU order — standard OM_01, no migration logic**
```
Check after order for non-migrating customer. *(check: CARE, DB)*

Observed state:
- No new CCSMigrationStatus entry created

Observed activity:
- Standard BAU processing via OM_01
- No CCSMigrationStatus query in logs
- Provisioning determined by OM_01 co-existence rules only
```

### Database Verification

**OWS-STEP-19: Check migration status for customer subscriptions**
```
Query CCSMigrationStatus records joined with batch data for the test customer.

Observed state:
- Migration batch ID, preload dates, and rollback flags match the expected state for the current migration phase
```
🔗 SQL Template: *CCSMigrationStatus with batch join*

**OWS-STEP-20: Check service order workflow type**
```
Query service orders and events created for the subscription.

Observed state:
- Correct task type, status, and event names match the expected provisioning workflow
```
🔗 SQL Template: *Service Orders for workflow type*

---

## SQL Templates

```sql
-- CCSMigrationStatus with batch join
SELECT MS.MGStatusid, MS.MGBATCHID, MS.MPN,
       MS.MGStage, MS.RollBack, MS.RollbackReason,
       MS.CCSPreLoadSentDate, MS.OCSPreloadSentDate, MS.UpdNCSentDate,
       MB.MGDate
FROM CCSMigrationStatus MS
JOIN CCSMigrationBatch MB ON MS.MGBATCHID = MB.MGBATCHID
WHERE MS.Rootbuid = <customer_id> AND MS.RollBack <> 'Y';

-- Service Orders for workflow type
SELECT SO.TaskType, SO.Status, SOE.EventName
FROM ServiceOrders SO
LEFT JOIN ServiceOrderEvents SOE ON SO.ServiceOrderId = SOE.ServiceOrderId
WHERE SO.SubscriptionId = <subscription_id>
ORDER BY SO.CreatedDate DESC;
```
