# Test Step Library — Price Rise Domain

Reusable preconditions, test steps, and SQL queries for Price Rise test cases.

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

### System Properties

- **PR-PRE-01**: Effective date set — CPI Effective Date = `<date>` (e.g., 01/04/2026)
- **PR-PRE-02**: Eligibility cutoff — In Contract CPI Eligibility Date = `<date>` (e.g., 27/03/2023)
- **PR-PRE-03**: Processing deadline — CPI Cut Off Date = `<date>` (e.g., 31/01/2026)
- **PR-PRE-04**: Standard rate — Default Price Rise Percentage = `<pct>%` (e.g., 4.8%)
- **PR-PRE-05**: In-contract rate — In Contract Price Rise Percentage (T&C 2023) = `<pct>%` (e.g., 5.4%)
- **PR-PRE-06**: File configured — CPI File Name = `CPI_<year>`
- **PR-PRE-07**: Access granted — Get Existing Price Rise Details = Read/Write

### Subscription Setup

- **PR-PRE-08**: Eligible subscription — Price Rise Eligible = Yes, Active DRL Payment Plan
- **PR-PRE-09**: Override exists — Current Inventory Override with future end date
- **PR-PRE-10**: Case 2 timing — PP End Date < Next Bill Run As At Date < CPI Effective Date
- **PR-PRE-11**: Original pricing — tariff with inventory-level price £X
- **PR-PRE-12**: Future pricing — tariff has future price £Y effective from `<date>`
- **PR-PRE-13**: Trial period — upgraded to new tariff, still in trial period (not committed)

### Job Dependencies

- **PR-PRE-14**: Batch complete — IF_03 batch job has completed prior to testing

---

## Test Steps

### Care Navigation

**PR-STEP-01: Navigate to customer and locate payment plan**
```
Navigate to HUB VB > Customer > Customer Find > Search for customer,
navigate to Payment Plans tab and locate active DRL payment plan.

Observed state:
- Customer record displayed
- DRL payment plan status = Active
- Note: Price Rise Effective Date and Price Rise Include Reason
```

**PR-STEP-02: Navigate to subscription details**
```
Navigate to Subscription Details.

Observed state:
- Price Rise Effective Date = <date>
```

**PR-STEP-03: Initiate Cancel Upgrade wizard**
```
Click on "Cancel Upgrade" option to initiate Cancel Upgrade wizard.
Proceed to "Cancel Upgrade - Confirm Change Bundle" screen.

Observed state:
- Confirmation screen displays with tariff and pricing details
```

### Payment Plan Actions

**PR-STEP-04: End DRL Payment Plan**
```
Click "End Payment Plan" button, confirm PP end date = today, Save.

Observed state:
- Payment plan status = Completed
- Actual End Date = today
```

**PR-STEP-05: Cancel DRL Payment Plan**
```
Click "Cancel Payment Plan" button, enter cancellation reason,
confirm PP cancellation date = today, Save.

Observed state:
- Payment plan status = Cancelled
- Cancellation Date = today
```

### Database Verification

**PR-STEP-06: Check inventory override records**
```
Query inventory override records for the subscription after price rise processing.

Observed state:
- Original override: closed with End Date = NextBillRunAsAt, Price = £<orig>
- Interim override: active from NextBillRunAsAt + 1 to CPI Date - 1, Price = £<tariff>
- Post-CPI override: active from CPI Date onwards, Price = £<post_cpi>
```
🔗 SQL Template: *Inventory override check*

**PR-STEP-07: Check no subscription tariff record created**
```
Query subscription tariff records for the interim period.

Observed state:
- Existing records unchanged
- No new record for interim period
```
🔗 SQL Template: *Subscription tariff check*

### API Verification

**PR-STEP-08: Call REST API getExistingPriceRiseDetails**
```
POST /api/pricerise/getExistingPriceRiseDetails
Body: {"subscriptionId": "<sub_id>"}

Observed state:
- HTTP 200
- Response includes: currentInventoryOverridePrice, Start Date, End Date, Price
- CPI percentage = <expected_rate>
```

### Pricing Verification

**PR-STEP-09: Check no pricing gaps (date continuity)**
```
Check date continuity from PP end to CPI date:
- Original override covers up to NextBillRunAsAt
- Interim override covers NextBillRunAsAt+1 to CPI_Date-1
- Post-CPI covers from CPI_Date onwards with CPI rate applied

Observed state:
- No pricing gaps exist
```

**PR-STEP-10: Check Cancel Upgrade wizard pricing**
```
In Cancel Upgrade wizard, check:
- New Tariff section: shows inventory-level price £X (not future price £Y)
- Charge Difference: uses £X in calculation
- New Total Amount: consistent with £X

Observed state:
- Pricing values displayed using inventory-level price
```

### Batch Job

**PR-STEP-11: Wait for IF_03 batch job**
```
Wait for IF_03 batch job to run (or trigger manually).

Observed activity:
- IF_03 completes
```

---

## SQL Templates

```sql
-- Inventory override check
SELECT InventoryOverrideId, SubscriptionId, StartDate, EndDate, Price, Status
FROM InventoryOverride
WHERE SubscriptionId = <sub_id> ORDER BY StartDate;

-- Subscription tariff check
SELECT * FROM updSubscriptionTariff WHERE MPN = '<mpn>';
```
