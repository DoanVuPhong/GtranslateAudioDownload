# Test Step Library — CCS PAYM Change Bundle

Reusable preconditions, test steps, and API payloads for CCS PAYM Change Bundle test cases.

> Test Step Libraries describe how the system behaves and is operated.
> They do not define pass or fail results.
> Test Cases select relevant steps and define pass/fail results independently.
> 
> **Domain Context:** See [ccs-paym-change-bundle.md](../domain-context/ccs-paym/ccs-paym-change-bundle.md) for routing rules, FP type logic, error handling rules, and glossary.
>
> **API Payloads & Endpoints:** See [scws-maintainbundle-request-schema.md](../technical-artifacts/api/scws/scws-maintainbundle-request-schema.md) for SOAP payload samples and SCWS endpoint URLs.

---

## Public Usage

This document describes workflow and execution steps that illustrate how the system behaves and is operated.

It is intended as a **reference**, not a step-by-step checklist.

- Steps in this document **do not decide whether a test passes or fails**.
- Steps are **not meant to be copied verbatim into Test Cases**.
- Test Cases select only the steps relevant to their test objective and define validation and pass/fail outcomes independently.

Use this library to understand execution flows, identify interaction surfaces (UI, APIs, jobs), and support investigation or troubleshooting.

Use Test Cases to express test intent, decide which outcomes are mandatory, and determine pass or fail results.

## Preconditions

### Subscription State

- **CB-PRE-01**: CCS PAYM subscription exists with an **Active Permitted Bundle** (`paym_allowances`)
- **CB-PRE-02**: CCS PAYM subscription exists with an **Active Sweetener bundle** (`paym_sweetener_voice` or `paym_sweetener_data`)
- **CB-PRE-03**: CCS PAYM subscription exists with an **Active Bonus Data bundle** (`paym_doubleData`)
- **CB-PRE-04**: CCS PAYM subscription exists with an **Active Usage Family Perk**
- **CB-PRE-05**: CCS PAYM subscription exists with an **Active Monetary or Clubcard Family Perk** (no CCS resourceId)
- **CB-PRE-06**: CCS PAYM subscription exists with **both Active Permitted Bundle and Active Bonus Data** bundle
- **CB-PRE-07**: CCS PAYM subscription exists with an existing **Change Bundle SO in Provision Wait** state and a PreActive bundle in CCS
- **CB-PRE-08**: CCS PAYM subscription exists with **no current Family Perk bundle**

### Error Setup

- **CB-PRE-E01**: GET Offer configured to return **no resourceId** for the expected `catalogueItemType` (or resourceId in wrong state)
- **CB-PRE-E02**: GET Offer configured to return resourceId with **mismatched `CommercialCatalogueProductCode`**
- **CB-PRE-E03**: POST Offer configured to **return a CCS error response** on submission

---

## Test Steps

### Submitting MaintainBundle via SCWS

**CB-STEP-01: Submit MaintainBundle request**
```
POST to SCWS endpoint using the appropriate payload skeleton:
  - ADD only (NBD):        technical-artifacts/api/scws/scws-maintainbundle-request-skeleton-add-nbd.xml
  - REMOVE + ADD (NBD):    technical-artifacts/api/scws/scws-maintainbundle-request-skeleton-remove-add-nbd.xml
  - REMOVE + ADD (IMMED):  technical-artifacts/api/scws/scws-maintainbundle-request-skeleton-remove-add-immediate.xml
  - ADD only (TEMPORARY):  technical-artifacts/api/scws/scws-maintainbundle-request-skeleton-add-temporary.xml

Replace {accountNumber}, {subscriptionNumber}, {bundleCode}, {groupCode} with test data values.
See endpoint URLs: technical-artifacts/api/scws/scws-maintainbundle-request-schema.md

Observed state:
- SCWS response returned (HTTP 200, no fault in SOAP body)
- Change Bundle Service Order created in HUB
```

---

### Verifying Change Bundle SO in CARE

**CB-STEP-02: Check Change Bundle SO created**
```
Navigate to CARE > Customer > Subscription > Service Orders.
Locate the Change Bundle SO created for this MaintainBundle request.

Observed state:
- Change Bundle SO present with status In Progress or Provision Wait
- SO linked to the test subscription
```

**CB-STEP-03: Check Change Bundle SO completed**
```
Navigate to CARE > Subscription > Service Orders > Change Bundle SO.

Observed state:
- Change Bundle SO status = Completed Task
- No error events in SO Events
```

**CB-STEP-04: Check Change Bundle SO rejected**
```
Navigate to CARE > Subscription > Service Orders > Change Bundle SO > SO Events.

Observed state:
- Change Bundle SO status = Provision Rejected
- SO Events contain an error entry describing the failure cause
```

**CB-STEP-05: Check error detail in SO Events**
```
Navigate to CARE > Subscription > Service Orders > Change Bundle SO > SO Events.
Locate the error event entry.

Observed state:
- Error event present with failure description
  (resourceId absent, product code mismatch, or POST Offer error)
- catalogueItemType and CCS response visible in the event detail
```

---

### Verifying CCS API Calls on Dynatrace

**CB-STEP-06: Check GET Offer call made** *(check: Dynatrace)*
```
Search for CCS API calls under the Change Bundle SO correlation ID or subscriptionId.
Locate the GET /billing-partner/Get Offer request.

Observed activity:
- GET Offer request present for catalogueItemType = <catalogueItemType>
- Response includes Active resourceId
- CommercialCatalogueProductCode in response = <bundle_code_being_removed>
```

**CB-STEP-07: Check GET Offer NOT called** *(check: Dynatrace)*
```
Search for CCS API calls under the Change Bundle SO.

Observed activity:
- No GET /billing-partner/Get Offer call present under this SO
```

**CB-STEP-08: Check POST Offer call — NEXTBILLDATE** *(check: Dynatrace)*
```
Locate the POST /billing-partner/subscriptions/offers request.

Observed activity:
- POST Offer request sent
- Request body structure: see 🔗 Technical Artifact: scws-maintainbundle-request-schema.md §NEXTBILLDATE
- cancel_catalogue_item entry present before add_catalogue_item entry in the request body
```

**CB-STEP-09: Check POST Offer call — IMMEDIATE** *(check: Dynatrace)*
```
Locate the POST /billing-partner/subscriptions/offers request.

Observed activity:
- POST Offer request sent
- Request body structure: see 🔗 Technical Artifact: scws-maintainbundle-request-schema.md §IMMEDIATE
```

**CB-STEP-10: Check POST Offer call — TEMPORARY** *(check: Dynatrace)*
```
Locate the POST /billing-partner/subscriptions/offers request.

Observed activity:
- POST Offer request sent
- Request body structure: see 🔗 Technical Artifact: scws-maintainbundle-request-schema.md §TEMPORARY
- No cancel_catalogue_item entry present
```

**CB-STEP-11: Check POST Offer NOT called** *(check: Dynatrace)*
```
Search for POST /billing-partner/subscriptions/offers under this Change Bundle SO.

Observed activity:
- No POST Offer call present (provisioning stopped at GET Offer validation)
```

**CB-STEP-12: Check combined POST Offer — Permitted Bundle + Bonus Data** *(check: Dynatrace)*
```
Locate the POST /billing-partner/subscriptions/offers request.

Observed activity:
- Single POST Offer call present covering both paym_allowances and paym_doubleData
- Request body structure: see 🔗 Technical Artifact: scws-maintainbundle-request-schema.md §COMBINED
```

**CB-STEP-13: Check Pending SO cancellation POST Offer** *(check: Dynatrace)*
```
Locate the cancellation POST Offer call preceding new SO provisioning.

Observed activity:
- POST Offer for cancellation present
- Request body structure: see 🔗 Technical Artifact: scws-maintainbundle-request-schema.md §PENDING-CANCEL
```

---

### Regression Verification Steps

> Step IDs in this section are scenario-neutral execution steps. The defect context that motivated their inclusion is recorded in the [Regression Reference](#regression-reference) appendix.

**CB-STEP-REG-01: Check Bonus Data grant details populated** *(check: Dynatrace)*
```
In the POST Offer request, inspect the add_catalogue_item entry for paym_doubleData.

Observed activity:
- grantDetails field present and not null
```

**CB-STEP-REG-02: Check cancellation endTime datetime format** *(check: Dynatrace)*
```
In the POST Offer request, inspect the endTime field value in cancel_catalogue_item.

Observed activity:
- endTime value present as a valid ISO 8601 datetime string
- Not a date-only string; not null
```

**CB-STEP-REG-03: Check cancel entry precedes add entry in POST Offer** *(check: Dynatrace)*
```
In the POST Offer request body, observe the entry ordering.

Observed activity:
- cancel_catalogue_item entry appears before add_catalogue_item entry in the request body
```

---

## Regression Reference

The following resolved defects resulted in domain behavior changes. These steps (`CB-STEP-REG-*`) provide regression coverage for each.

| Defect | Behavior Change | Step |
|---|---|---|
| TMOBS-4724 | Bonus Data bundle ADD entries must include populated grant details | CB-STEP-REG-01 |
| TMOBS-4739 | Bundle cancellation datetime must conform to ISO 8601 format | CB-STEP-REG-02 |
| TMOBS-4740 | Auto-activation timing must be correct for Monetary/Clubcard → Usage transitions | (covered by CB-STEP-08) |
| TMOBS-4752 | Bundle cancellation entry must precede bundle addition entry in the same request | CB-STEP-REG-03 |
| TMOBS-4755 | Permitted Bundle change via SCWS must not cause a PL/SQL error | (covered by CB-STEP-03) |
| TMOBS-4758 | Auto-activation timing must be correct on Permitted Bundle NBD changes | (covered by CB-STEP-08) |
| TMOBS-4759 | Pending SO cancellation must handle FP type-crossing correctly | (covered by CB-STEP-13) |
