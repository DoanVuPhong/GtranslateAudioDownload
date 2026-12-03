# Domain Context — CCS EDR Object EDR & Activation Date

> **Intent:**
> This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> Stories covered: RA_01

---

## 1. Domain Overview

The Object EDR domain governs the processing of CCS Object EDR files, which contain subscription lifecycle events from Matrixx CCS. The primary purpose of processing Object EDR files is to capture the **CS Activation Date** — the date and time when a CCS subscription first becomes active — from a `VMO2StatusChangeEvent` record.

This replaces the equivalent OCS process that read activation dates from OCS First Time Activation CDR files (format: `cbs_cdr_first_<YYYYMMDDHHMMSS>_1031_<seq>.mer`).

Key distinctions from Usage EDR processing:
- Object EDR files use JSONL format but contain a mix of event types; only `VMO2StatusChangeEvent` records with specific status values are processed
- The vast majority of records in an Object EDR file are expected to be irrelevant and are skipped
- Object EDR processing is isolated from Usage EDR processing; it does not affect regular CDR/EDR processing pipelines
- CS Activation Date is written to the HUB Subscription record (not to `bfi_rm1_load`)

---

## 2. File Format and Identification

| Attribute | Value |
|-----------|-------|
| Format | JSONL (JSON Lines) — one JSON object per line; no header or trailer |
| Filename pattern | `TM_SD{nn}_Object_EDR_{YYYYMMDDHHmmss}_{nnnnnn}.JSONL` |
| Filename mask (HUB detection) | `TM_SD*Object_EDR*.JSONL` |
| Encryption | GPG-encrypted (same key pair as Usage EDR files) |
| Duplicate filename | Discarded without processing (standard HUB rule) |

Example filenames:
- `TM_SD11_Object_EDR_20260312112710_000001.JSONL`
- `TM_SD12_Object_EDR_20260312112710_000001.JSONL`

---

## 3. Processing Logic

### Record Filtering

Only records meeting all three of the following conditions are processed:

| Condition | Value Compared |
|-----------|---------------|
| `mtx_container_name` | Must equal `"VMO2StatusChangeEvent"` |
| `statusBefore` | Must equal the value in system property `EDR Activation Status Before` (expected: `"1"`) |
| `statusAfter` | Must equal the value in system property `EDR Activation Status After` (expected: `"4"`) |

All other records in the file are silently skipped (ignored counter is incremented). In the sample file provided by TM, only 2 out of 755 records were `VMO2StatusChangeEvent` records; it is assumed that the proportion of actionable records will be no less than 0.1%.

### MSISDN Format Conversion

The `msisdn` (or equivalent subscriber identifier) in the Object EDR record is in `447n` format (E.164 international format without `+`). HUB converts this to `07n` format for comparison against the HUB Subscription's MSISDN.

| Input (from EDR) | Converted (for HUB lookup) |
|-----------------|---------------------------|
| `447712345678` | `07712345678` |

### CS Activation Date Update Rules

If the MSISDN (after conversion to `07n`) matches an active Fusion Subscription in HUB:

1. Check whether the **CS Activation Date** attribute on the top-level Subscription in HUB is already populated
2. If **not populated** → update the CS Activation Date using the `eventTime` element from the Object EDR record
3. If **already populated** → do NOT update; increment the "ignored" counter

> **Note:** While the OCS equivalent process only recorded activation dates for Fusion subscriptions, the Object EDR process records the CS Activation Date for **all subscription types** (not limited to Fusion/Essentials).

> **Uniqueness assumption:** An MSISDN is expected to appear only once as a processable record in any Object EDR file. If a second matching record appears, the CS Activation Date is already set and the second record is ignored.

> HUB does not verify uniqueness of `eventId` values in Object EDR records.

---

## 4. New System Properties

Two new properties are added to the "CCS Configuration Property Set" under page description "EDR Processing":

| Property Name | Type | Mandatory | Updateable | Expected Value | Purpose |
|---------------|------|-----------|------------|---------------|---------|
| `EDR Activation Status Before` | String | Yes | Yes | `"1"` (TBC) | Filters `VMO2StatusChangeEvent` records to only those with this `statusBefore` value |
| `EDR Activation Status After` | String | Yes | Yes | `"4"` (TBC) | Filters `VMO2StatusChangeEvent` records to only those with this `statusAfter` value |

> Values `"1"` and `"4"` are expected but must be confirmed by Tesco Mobile before go-live.

---

## 5. Activation of Pre-Provisioned SIMs

When a `VMO2StatusChangeEvent` record with the correct `statusBefore` / `statusAfter` values is found and the MSISDN matches:
- It indicates the CCS subscription has transitioned from its "before" state (e.g. pre-provisioned/inactive) to its "after" state (e.g. active)
- HUB records this `eventTime` as the CS Activation Date
- This is equivalent to the OCS "First Time Activation" capture, which used a dedicated CDR file type

---

## 6. Object EDR Processing vs Usage EDR Processing

| Dimension | Usage EDR Processing | Object EDR Processing |
|-----------|---------------------|-----------------------|
| Target table | `bfi_rm1_load` | HUB Subscription record (CS Activation Date attribute) |
| Records used | All valid voice/data/text/MMS event records | Only `VMO2StatusChangeEvent` with matching status values |
| Record volume processed | High (most records are relevant) | Very low (< 0.1% of records are relevant) |
| Sub Domain prefix on key | Yes — Record Sequence Number = `{SubDomain}{eventId}` | Not applicable |
| Part of billing pipeline | Yes (Allocate → Rate → Invoice) | No — activation date capture only |
| Isolation from CDR/EDR pipeline | N/A | Deliberately isolated; must not impact CDR/EDR processing |

---

## 7. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Only `VMO2StatusChangeEvent` records with matching status values are processed | All other Object EDR record types are skipped |
| CS Activation Date is only written once per subscription | Subsequent matching records are ignored if CS Activation Date is already set |
| MSISDN in Object EDR is in E.164 format (`447n`); HUB converts to `07n` | Conversion must happen before subscription lookup |
| Object EDR processing is isolated from CDR/Usage EDR processing | Changes to Object EDR processing must not affect CDR/EDR billing pipeline |
| Object EDR applies to all subscription types, not only Fusion | This is a deliberate extension from the OCS behaviour (which was Fusion-only) |
