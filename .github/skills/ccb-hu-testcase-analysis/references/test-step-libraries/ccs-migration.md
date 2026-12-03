# Test Step Library — CCS Migration Domain

Reusable preconditions, test steps, and SQL queries for CCS Migration test cases.

> Test Step Libraries describe how the system behaves and is operated.
> They do not define pass or fail results.
> Test Cases select relevant steps and define pass/fail results independently.

> **Style Rules:** Follow the [Step Library Authoring Rules](../guides/testcase-writing.md#step-library-authoring-rules) when adding or editing steps.

> **File Format Reference**: See [ccs-migration-input-file-schema.md](../technical-artifacts/files/ccs-migration/ccs-migration-input-file-schema.md) for PSV field rules, validation behavior, and sample files.

## Public Usage

This document describes workflow and execution steps that illustrate how the system behaves and is operated.

It is intended as a **reference**, not a step-by-step checklist.

- Steps in this document **do not decide whether a test passes or fails**.
- Steps are **not meant to be copied verbatim into Test Cases**.
- Test Cases select only the steps relevant to their test objective and define validation and pass/fail outcomes independently.

Use this library to understand execution flows, identify interaction surfaces (UI, APIs, jobs), and support investigation or troubleshooting.

Use Test Cases to express test intent, decide which outcomes are mandatory, and determine pass or fail results.

## Preconditions

### Migration Batch Setup

- **MB-PRE-01**: Batch exists for target date — `CCSMigrationBatch` record with the same `MGDate`, `CohortType='PAYM'`
- **MB-PRE-02**: No existing batch — no record for same date/cohort combination
- **MB-PRE-03**: Batch fully configured — valid Interface ID, Date, and Sequence number
- **MB-PRE-04**: Migration enabled — Stop Migration IP and PL = 'N' (via Migration Configuration Property Set)
- **MB-PRE-05**: Migration blocked — Stop Migration IP and PL = 'Y' (via Migration Configuration Property Set, for negative tests)

### Subscription Eligibility

- **SE-PRE-01**: Eligible customer — active OCS subscription(s) in migration cohort with `RollBack <> 'Y'`
- **SE-PRE-02**: Ready for preload — Migration Stage: IP_01 – Completed, PL_01 – Not initiated
- **SE-PRE-03**: Preload completed — Migration Stage: IP_01 – Completed, PL_01 – Completed, PL_04 – Not initiated
- **SE-PRE-04**: Ready for migration — Migration Stage: IP_01 – Completed, PL_01 – Completed, PL_04 – Completed, MG_01 – Not initiated
- **SE-PRE-05**: Awaiting CCS response — Migration Stage: IP_01 – Completed, PL_01 – Completed, PL_04 – Completed, MG_01 – Batch File sent, no response received
- **SE-PRE-06**: Excluded customer — `RollBack = 'Y'`
- **SE-PRE-07**: Mixed cohort — some subs eligible, some excluded (Error/RollBack)

### System Configuration

- **SC-PRE-01**: Billing validation on — CCS Migration Validate Billing Group = 'Yes' (via Migration Configuration Property Set)
- **SC-PRE-02**: Billing validation off — CCS Migration Validate Billing Group = 'No' (via Migration Configuration Property Set)
- **SC-PRE-04**: Calendar aligned — billing calendar configured with migration date matching billing group
- **SC-PRE-06**: Provisioning mode set — HUB Provisioning System property = "OCS" / "CCS" / "BOTH" / "MIG" (via System Properties)
- **SC-PRE-08**: All migration properties configured — batch size, validate billing group, run times, failure ratio (via Migration Configuration Property Set)

### File Setup

- **FS-PRE-01**: Valid PSV file — `TM_HUB_CCSMIGEXT_YYYYMMDDHHMMSS_NNNN.psv` with correct header + records
- **FS-PRE-02**: Invalid PSV file — mismatched record count (header vs actual)
- **FS-PRE-03**: Invalid PSV file — past migration date
- **FS-PRE-04**: Invalid PSV file — billing group mismatch
- **FS-PRE-05**: Response package ready — CCS Response files (5-file package) placed in MFT directory

### Job Dependencies

- **JD-PRE-01**: PL_01 job completed (Hansen → CCS files generated)
- **JD-PRE-02**: PL_02 job completed (CCS response files processed)
- **JD-PRE-03**: PL_03 job completed (queued changes applied)
- **JD-PRE-04**: PL_04 job completed (OCS migration flag updated)

---

## Test Steps

### Database Verification Steps

**DB-STEP-01: Check customer migration state**
```
Query CCSMigrationStatus for the customer.

Observed state:
- Migration stage, rollback flag, and preload timestamps match the expected state for the current migration phase
```
🔗 SQL Template: *Full subscription state check*

**DB-STEP-02: Check new subscription added to migration cohort**
```
Query CCSMigrationStatus for the new subscription after order completion.

Observed state:
- New record created with same MGBatchId as existing subscriptions
- RollBack = 'N'
- Preload fields match expected migration stage
```

**DB-STEP-03: Check existing subscriptions not affected**
```
Query CCSMigrationStatus for existing subscriptions (excluding new MPN).

Observed state:
- RollBack unchanged
- UpdateTimestamp not modified
```

**DB-STEP-04: Check rollback applied to all customer subscriptions**
```
Query CCSMigrationStatus for all subscriptions under test customer.

Observed state:
- All subscriptions: RollBack = 'Y'
- RollbackReason populated
```

**DB-STEP-05: Check migration batch record status**
```
Query CCSMigrationBatch for the current migration run.

Observed state:
- Batch record exists with migration date, subscription count, and processing stage
```
🔗 SQL Template: *Batch lookup*

**DB-STEP-06: Check no batch or migration records created (rejection)**
```
Query CCSMigrationBatch and CCSMigrationStatus after file rejection.

Observed state:
- No new batch created
- No new migration status records created
```

**DB-STEP-07: Check batch SubCount updated after add-to-cohort**
```
Query CCSMigrationBatch SubCount for the test batch.

Observed state:
- SubCount increased from <old_count> to <new_count>
```

**DB-STEP-08: Check eligible subscription count for next job**
```
Query the number of eligible subscriptions for the next migration phase.

Observed state:
- Eligible subscription count = <expected_count>
```
🔗 SQL Template: *Eligible subscriptions for PL_04*

### File Operation Steps

**FO-STEP-01: Create and place PSV file**
```
Create PSV file with naming convention TM_HUB_CCSMIGEXT_YYYYMMDDHHMMSS_NNNN.psv:
- Header record with record count = <N>
- <N> customer records with valid migration data
- Migration date = <future_date> (must match migration calendar)
Place file in $HUB_FEED/a2aInterface/fileinbox directory.

Observed activity:
- File picked up by job
- IP_01 triggered; job detail visible
```

**FO-STEP-02: Check CCS Response file package (5 files)**
```
Monitor MFT directory for CCS Response files after batch processing.

Observed state:
- 5 files received: encrypted worklist, worklist signature, control file, encrypted error zip, error zip signature
- All filenames follow YYYYMMDD_TMPAYM_<Batch>_LOAD_*_SEQ<N> convention
```

**FO-STEP-03: Check Hansen → CCS migration files generated**
```
Check migration files in MFT location after PL_01 completion.

Observed state:
- Files for all 6 entity types (USER, SUBSCRIBER, DEVICE, GROUP, GROUPMEMBER, OFFER) are present
- Each entity has worklist, signature, and control file (18 files total)
```

**FO-STEP-04: Check control file integrity**
```
Open control file and check header fields.

Observed state:
- Worklist filename matches actual file
- MD5 checksum present
```

**FO-STEP-05: Check batch file content (subscription inclusion/exclusion)**
```
Check batch file in configured MFT location.

Observed state:
- Eligible MSISDNs are included
- Excluded MSISDNs are not present
```

### Execution Steps

**EX-STEP-01: Execute IP_01 file processing**
```
Execute the IP_01 file processing procedure.

Observed activity:
- File validation completes (pass or fail based on scenario)
```

**EX-STEP-02: Trigger PL_01 process**
```
Set system date to <TriggerDate>, Stop Migration property = 'N',
then trigger PL_01 process.

Observed activity:
- Process executes
- Batch selected
- Subscriptions identified
```

**EX-STEP-03: Execute shell script with parameters**
```
Execute shell script:
  <SCRIPT_NAME>.sh <param1> <param2>

Observed activity:
- Script completes or returns expected error based on scenario
```

**EX-STEP-04: Wait for job auto-trigger and completion**
```
Wait for <JOB_NAME> job to auto-trigger and complete (after <DEPENDENCY> completion).

Observed activity:
- Job completes
```

### OWS API Steps

> **Cross-reference**: Full OWS ordering steps are in [ows-ordering.md](ows-ordering.md).
> Use OWS-STEP-01~09 for detailed order submission and provisioning verification.
> The steps below are CCS-migration-specific shorthands.

**API-STEP-01: Submit OWS createOrder for migration customer** *(see: OWS-STEP-01)*
```
Submit OWS createOrder for migrating customer:
- Customer in migration cohort, Tariff Prov Sys = <OCS/CCS/BOTH>

Observed state:
- Response code 200
- Order record created

Observed activity:
- OM_02 Add-to-Cohort logic triggered
```

**API-STEP-02: Check Subscription Provisioning System** *(see: OWS-STEP-04)*
```
Query Subscription Provisioning System in database.

Observed state:
- Provisioning System matches co-existence priority rules
```

**API-STEP-03: Check provisioning calls** *(see: OWS-STEP-06, OWS-STEP-07)*
```
Check Activate Subscription Task SO events.

Observed activity:
- OCS and/or CCS events completed per migration stage
```

### Email Verification Steps

**EM-STEP-01: Check rejection email sent**
```
Check email inbox (HSNEMAIL property).

Observed activity:
- Email received with:
  - Subject: "CCS Migration – <PROCESS_NAME>"
  - Body: rejection reason - "<reason>"
```

**EM-STEP-02: Check no rejection email**
```
Check email inbox.

Observed state:
- No rejection email received
```

### Configuration Steps

**CF-STEP-01: Check Migration Configuration Property Set**
```
Navigate to HUB VB → Rebiller Maintenance → Migration Configuration Property Set.

Observed state:
- Properties visible with values, data types, and required flags
```

**CF-STEP-02: Update and save property values**
```
Update property values and click "Save".

Observed state:
- Updated values present after page refresh
```

**CF-STEP-03: Check required property enforcement**
```
Clear required property (ReqdFlg = Y) and attempt to save.

Observed state:
- Save prevented
- Validation error displayed
```

---

## SQL Templates

### CCSMigrationStatus Queries

```sql
-- Full subscription state check
SELECT MGSTATUSID, MGBATCHID, ROOTBUID, MPN, BILLINGGROUPID,
       MGSTAGE,
       CCSPRELOAD, CCSPRELOADSENTDATE, CCSPRELOADRECVDATE,
       OCSPRELOAD, OCSPRELOADSENTDATE, OCSPRELOADRECVDATE,
       QUEUEDCHGAPPLIED, QUEUEDCHGAPPLIEDDATE,
       UPDNC, UPDNCSENTDATE, UPDNCRECVDATE,
       ROLLBACK, ROLLBACKREASON, UPDATETIMESTAMP
FROM CCSMigrationStatus
WHERE Rootbuid = <customer_id>;

-- Eligible subscriptions for PL_04
SELECT COUNT(*) AS EligibleCount
FROM CCSMigrationStatus
WHERE QUEUEDCHGAPPLIED = 'Complete'
  AND OCSPRELOAD IS NULL AND ROLLBACK = 'N';

-- Verify rollback
SELECT MPN, ROLLBACK, ROLLBACKREASON
FROM CCSMigrationStatus
WHERE ROOTBUID = <customer_id> AND ROLLBACK = 'Y';
```

### CCSMigrationBatch Queries

```sql
-- Batch lookup
SELECT MGBATCHID, MGDATE, SUBCOUNT, STAGE, COHORTTYPE
FROM CCSMigrationBatch WHERE MGBATCHID = '<batch_id>';

-- Find batch by date
SELECT MGBATCHID, MGDATE, SUBCOUNT
FROM CCSMigrationBatch
WHERE MGDATE = TO_DATE('<date>', 'DD-Mon-YYYY') AND COHORTTYPE = 'PAYM';
```
