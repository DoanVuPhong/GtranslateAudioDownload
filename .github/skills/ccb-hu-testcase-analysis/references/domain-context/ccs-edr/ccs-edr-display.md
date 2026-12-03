# Domain Context — CCS EDR Customer-Facing Display

> **Intent:**
> This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> Stories covered: BL_05, CA_01, SC_01, WS_01

---

## 1. Domain Overview

The Customer-Facing Display domain covers all downstream surfaces that consume rated CCS EDR data to present usage information to customers and agents. Because CCS EDRs are loaded into the same `bfi_rm1_load` structure as OCS CDRs, the display logic for CCS EDRs mirrors the existing OCS CDR display — minimal changes are required to extend each surface to cover CCS EDRs.

The four display areas covered:

| Area | Story | Description |
|------|-------|-------------|
| Hybrid Invoice (BL_05) | BL_05 | Zero-charge invoice line items for CCS Essentials subscriptions |
| HUB.net / CARE (CA_01) | CA_01 | Unbilled Call Details page, Live Bill Estimates page, Invoices page |
| Self Care online portal (SC_01) | SC_01 | Usage details since last bill, My Bills downloadable call data |
| Web Service APIs (WS_01) | WS_01 | getBillEstimate, Mobile App Rest Service, Usage Daily Summary |

---

## 2. Hybrid Invoice (BL_05)

OCS CDR information is used to generate a **zero-charge invoice** for Hybrid subscriptions. In the same way, CCS EDR information is used to generate the zero-charge invoice for **CCS Essentials subscriptions**.

- The invoice format and content are the same as for OCS Hybrid subscriptions
- CCS EDR data and OCS CDR data both contribute to invoice line items; the invoice aggregates usage without distinguishing the source system
- No change to invoice template or generation logic is required beyond extending the data source to include CCS EDRs

---

## 3. HUB.net / CARE — Unbilled Call Details (CA_01)

### Unbilled Call Details Page

A downloadable Excel file is available on the Unbilled Call Details page in HUB.net after providing a date range. This file contains per-event call detail records.

- CCS EDR information is displayed in the same format as OCS CDR information for Fusion Essentials subscriptions
- The same data columns are shown; no new columns are added

An on-screen call details view is also available within HUB.net. This screen displays CCS EDR records alongside OCS CDR records without distinguishing the source.

### Get Live Bill Estimates Page

The Live Bill Estimates page in HUB.net uses OCS CDR data for Essentials subscriptions. It now also reads CCS EDR data in the same way, populating the "Usage Charges" section of the estimate with EDR records.

### Invoices Page

From the Invoices page in HUB.net, it is possible to download CCS EDR call detail information using the "View Call Details" link, in a format similar to the Unbilled Call Details Excel export.

---

## 4. Self Care — Customer-Facing Portal (SC_01)

### Usage Details Since My Last Bill

The Self Care online portal displays a future bill estimate and call details since the last bill based on the usage data received. CCS EDR records are shown in the same way as OCS CDR records, without distinction to the customer.

### My Bills and Payment — Download Call Data

Customers can download a spreadsheet containing their call details from the "My Bills and Payment" page by clicking "Download call data". This spreadsheet includes CCS EDR records together with any OCS CDR records, in a consistent format.

---

## 5. Web Services (WS_01)

### Affected Web Service Endpoints

| Web Service | Endpoint / Operation | Change |
|-------------|---------------------|--------|
| SCWS (Self Care Web Services) | `getBillEstimate` / `getSubscriptionSummary` | Extended to include CCS EDR data |
| Mobile App Rest Service | Unbilled Call Details | Extended to include CCS EDR data |
| Mobile App Rest Service | Billed Call Details | Extended to include CCS EDR data |
| Subscription Management Rest Service | Usage Daily Summary | Extended to include CCS EDR data |

### Nature of Changes

- These web services previously validated that the subscription is an OCS subscription. That validation is updated to accept **either OCS or CCS subscriptions**.
- If the `In Call Type` column is checked, it reads from the `In Call Type` field (not `Bill Feed Type`) for CCS EDR records, consistent with changes across other areas.
- The input and output parameters of these services are unchanged. Responses are returned in the same format as for OCS subscriptions — CCS EDR data is transparent to consumers of the API.

### Known Behavior — Usage Daily Summary

The Subscription Management Rest Service — Usage Daily Summary API previously returned `amount = 0`, `cost = 0`, and `charge = 0` for CCS EDR records because the API did not initially support CCS subscriptions. The corrected behavior returns non-zero values for CCS EDR records with actual usage and charges.

---

## 6. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| CCS EDR data appears in the same UI context as OCS CDR data | No separate CCS tab or section; the data is integrated transparently |
| Input/output contracts of web services are unchanged | CCS EDR records are returned in the existing response format; no new API versioning is required |
| Web services validate subscription as OCS-or-CCS, not OCS-only | Any validation that checks `Bill Feed Type` for OCS values must be extended to accept `CCSE` |
| Invoice generation for CCS Essentials uses the same zero-charge invoice format as OCS Hybrid | No new invoice template for CCS |
| Call details are downloadable from both HUB.net and Self Care for CCS EDRs | The download mechanism is the same; the data source is extended to include CCS records |
