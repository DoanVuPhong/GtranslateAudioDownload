# Test Step Library — Common Steps

Reusable test steps and preconditions applicable across multiple domains.

> Test Step Libraries describe how the system behaves and is operated.
> They do not define pass or fail results.
> Test Cases select relevant steps and define pass/fail results independently.

## Public Usage

This document describes workflow and execution steps that illustrate how the system behaves and is operated.

It is intended as a **reference**, not a step-by-step checklist.

- Steps in this document **do not decide whether a test passes or fails**.
- Steps are **not meant to be copied verbatim into Test Cases**.
- Test Cases select only the steps relevant to their test objective and define validation and pass/fail outcomes independently.

Use this library to understand execution flows, identify interaction surfaces (UI, APIs, jobs), and support investigation or troubleshooting.

Use Test Cases to express test intent, decide which outcomes are mandatory, and determine pass or fail results.

## Common Preconditions

### Email

**COM-PRE-04: Configure support email address**
```
HUB VB > Rebiller Maintenance > Migration Configuration Property Set
- Hansen support email address = test_email@example.com
```

---

## Common Test Steps

### HUB VB Navigation

**COM-STEP-01: Customer search**
```
Navigate to HUB VB > Customer > Customer Find and search for the customer using <customer_id>.

Observed state: Customer record is displayed.
```

**COM-STEP-02: Navigate to subscription**
```
Navigate to the customer's subscription to view subscription details.

Observed state: Subscription is displayed with the current tariff and status.
```

**COM-STEP-03: Navigate to Property Set**
```
Navigate to HUB VB > Rebiller Maintenance > <Property Set Name>.

Observed state: Property Set page loads with the configured properties.
```

### Email Verification

**COM-STEP-04: Check email notification received**
```
Check the configured email inbox for the expected notification.

Observed activity: Email received with:
- Subject: "<expected subject>"
- Body contains: "<expected content>"
```

**COM-STEP-05: Check no email sent**
```
Check the configured email inbox.

Observed state: No email received for this scenario.
```

### Job Execution

**COM-STEP-06: Submit batch job**
```
Submit the batch job <job_name>.

Observed activity: Job is submitted.
```

**COM-STEP-07: Verify batch job details on HUBVB**
```
Navigate to:
HUBVB > <Batch Job Section> > <job_name> > Job Details

Verify the job execution details relevant to the test scenario.

Observed state: Job details are displayed.
```

**COM-STEP-08: Wait for scheduled job**
```
Wait for the <job_name> scheduled job to trigger automatically and complete.

Observed activity: Job completes.
```

**COM-STEP-09: Monitor job logs**
```
Check system or batch job logs for the execution of <job_name>.

Observed state: Logs contain entries for <job_name> execution.
```

### Database Verification

**COM-STEP-10: Check no records affected**
```
Query the <table_name> table using the relevant test data identifiers.

Observed state: No new records created. Existing records unchanged.
```

**COM-STEP-11: Check record count change**
```
Query the <table_name> table to capture record count before and after execution.

Observed state: Record count changes from <before> to <after>.
```

### File Operations

**COM-STEP-12: Place file in directory**
```
Place the required file into <directory_path>.

Observed state: File is present at <directory_path>.
```

**COM-STEP-13: Check file in MFT location**
```
Check the MFT directory for the expected file(s).

Observed state: File(s) are present in the MFT directory.
```

### Security & Permission Testing

**COM-STEP-14: Check access based on permission level**
```
Navigate to <URL> using a user account with <PERMISSION> = None / ReadOnly / ReadWrite.

Observed state:
- Access is denied for None and ReadOnly permissions.
- Access is granted for ReadWrite permission.
```

**COM-STEP-15: Check URL manipulation is blocked**
```
Attempt to access the URL directly by manipulating the browser address:
<URL>

Observed state: Server-side permission checks block access. Access Denied page is displayed.
```

### CARE Verification

**COM-STEP-18: Navigate to CARE**
```
Navigate to the CARE portal and search for the customer using <customer_id>.

Observed state: Customer record is displayed in CARE.
```

**COM-STEP-16: Check subscription and order state on CARE**
```
Navigate to the CARE portal and search for the customer or order.
Check the following:
- Subscription Status = <expected>
- Service Orders = <expected SOs and statuses>
- Key fields (MPN, SSN, SIM Type, Tariff) match expected values

Observed state: Subscription status, service orders, and key fields displayed.
```

### Dynatrace Verification

**COM-STEP-17: Check API request and response on Dynatrace**
```
Open Dynatrace and search for the request using the correlation ID or MPN.

Observed activity: Request is logged with endpoint, parameters, and response code.
```
