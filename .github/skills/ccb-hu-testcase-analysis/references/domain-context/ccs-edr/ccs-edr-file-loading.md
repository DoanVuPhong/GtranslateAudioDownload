# Domain Context — CCS EDR File Loading

> **Intent:**
> This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> Stories covered: BL_01, BL_09, BL_10, BL_11, BL_13

---

## 1. Domain Overview

The Usage EDR Load domain governs how Usage EDR files from CCS are received, decrypted, parsed, validated, and loaded into the HUB `bfi_rm1_load` table. The load process is designed to co-locate CCS EDR data alongside OCS CDR data in the same table, preserving the same downstream billing and reporting flows.

Key changes vs. OCS CDR load:
- File format changed from flat file to JSONL (JSON Lines)
- File naming convention changed to `TM_SD{nn}_Usage_EDR_*.JSONL`
- Record Sequence Number is now constructed from `{SubDomain} + eventId` (not just `eventId`)
- `Bill Feed Type` is always `"CCSE"` (OCS varied by file type)
- `In Call Type` (= `mtx_container_name`) drives event-type-specific field mapping
- Timestamps arrive in UTC and are converted to local time (BST/GMT) during load
- B-Party number reformatting rules are different from OCS (fewer criteria, no hotline indicator)
- Variable 1 is populated from `compositeUsageType` (no longer a default "All Locations")
- Variable 2 is populated from `serviceClassification` (no longer a default charge code)
- Variable 5 is calculated from `BalanceUpdateArray` (no longer a default of 18)

---

## 2. File Format and Trigger

### JSONL Format (BL_09)

- Each file contains many EDR records in JSON Lines (JSONL) format
- One JSON object per line; each line is a self-contained usage event
- No header record; no trailer record
- All files are GPG-encrypted; HUB decrypts before parsing
- File identification mask: `TM_SD*Usage_EDR*.JSONL`

### Processing Trigger

The load process starts when a `TM_SD*Usage_EDR*.JSONL` file is placed in the Hansen SFTP folder. Files from both SD11 and SD12 are processed using the same filename mask.

### Duplicate File Handling

If a file with a duplicate filename is received, it is discarded without processing.

---

## 3. Record Sequence Number Construction (BL_10)

Because Usage EDRs may come from two Sub Domains (SD11 and SD12), the `eventId` within the EDR is not guaranteed to be unique across both Sub Domains. To ensure uniqueness in HUB:

**Record Sequence Number = `{SubDomain}` + `{eventId}`**

- `SubDomain` is extracted from the filename (e.g. `SD11` from `TM_SD11_Usage_EDR_*.JSONL`)
- `eventId` is taken from the EDR record: `VMO2{type}Event.eventId`
- Example result: `SD11JE30:1:52:54813`

> This rule applies to Usage EDRs only. Object EDRs are not subject to this Sub Domain prefix rule.

> Record Sequence Number must be unique within HUB. Duplicate Record Sequence Numbers within a file or across files are treated as errors (error code TBC).

**Replay / Out-of-sequence note:** CCS may occasionally provide an EDR that should have been included in a prior file. HUB does not verify the sequence of `eventId` values — out-of-sequence events are accepted as normal records.

---

## 4. Field Mapping: HUB Column → CCS EDR Source (BL_01 / BL_11)

The following table defines how each column in `bfi_rm1_load` is populated from the CCS Usage EDR. Rules marked with (BL_11) contain validation or refinements added after BL_01.

| HUB Column (`bfi_rm1_load`) | Source for CCS EDRs | Validation / Notes |
|-----------------------------|---------------------|--------------------|
| **Bill Feed Type** | Always `"CCSE"` | Fixed value; not event-type-dependent |
| **Record Sequence Number** | `{SubDomain}` + `VMO2{type}Event.eventId` | Mandatory. String ≤ 250 chars. Must be unique (BL_10) |
| **A Party Number** | `VMO2PrimaryEventExtension.msisdn` | Mandatory. String ≤ 250 chars (expected 11 chars) |
| **B Party Number** | See B-Party rules below | Mandatory. String ≤ 250 chars |
| **Timestamp** | See Timestamp rules below | Mandatory. Converted from UTC to local time (BST/GMT) |
| **Duration** | `msgAmount` from `usageQuantityList.MtxEventUsageQuantity` (for specific `quantityType` per event type — see below) | Mandatory. For Data: value is divided by 1024 (bytes→KB); rounded up for billing display |
| **Service Class** | Always `"B"` (Direct Dialled) | Fixed value |
| **Inbound Flag** | Always `"N"` | Fixed value |
| **In Call Type** | `mtx_container_name` — identifies event type: `VMO2VoiceEvent`, `VMO2DataEvent`, `VMO2TextEvent`, `VMO2MmsEvent` | Drives all event-type-specific mapping rules |
| **Call Rate Type** | `VMO2PrimaryEventExtension.propType` | String stored as-is; not used in core business logic. Example: `"Fusion Essentials"` for PAYG, different value for PAYM |
| **Wholesale Cost** | Sum of `BalanceUpdateArray.MtxBalanceUpdate.amount` where `balanceClassId = 826` (Currency). If no element with `balanceClassId = 826` exists → Wholesale Cost = 0 | Used to calculate overage charges |
| **Access Type** | Empty for Hybrid (PAYG/Essentials) tariffs | Future requirement needed for PAYM |
| **Variable 1** | `compositeUsageType` from the EDR record | See [ccs-edr-variable-calculation.md](ccs-edr-variable-calculation.md) |
| **Variable 2** | `serviceClassification` from the EDR record | See [ccs-edr-variable-calculation.md](ccs-edr-variable-calculation.md) |
| **Variable 3** | Package discount plan product code for calls included in allowance (same as OCS logic) | Not a new change; existing OCS logic continues |
| **Variable 4** | Blank / empty | Not used |
| **Variable 5** | Calculated from `BalanceUpdateArray` — bit-flag logic | See [ccs-edr-variable-calculation.md](ccs-edr-variable-calculation.md) |
| **Number 1** | 0 | Fixed value |
| **Number 2** | 0 | Fixed value |
| **Number 3** | 4 (defaulted based on observed OCS behaviour) | TM may raise future requirement if CCS-specific value is needed |

### B-Party Source Rules (BL_11)

B-Party is sourced differently by event type:

| In Call Type | B-Party Source |
|-------------|---------------|
| `VMO2DataEvent` | Always `"MOBILE WEB"` |
| `VMO2VoiceEvent` | `calledStationId` if `roleOfNodeName = "MO"` or `"MF"`; `callingStationId` if `roleOfNodeName = "MT"` |
| `VMO2TextEvent` | Same as VoiceEvent |
| `VMO2MmsEvent` | Same as VoiceEvent |

**Validation rules for B-Party (BL_11):**
- If `roleOfNodeName` is absent or not in (`"MO"`, `"MF"`, `"MT"`) → reject the record (error code TBC)
- If the relevant `calledStationId` or `callingStationId` is absent or null → reject the record (error code TBC)

### Timestamp Rules (BL_11)

- Source field by event type:
  - `VMO2DataEvent` → `eventTime`
  - `VMO2VoiceEvent` → `callAnswerTime`
  - `VMO2TextEvent` → `eventTime`
  - `VMO2MmsEvent` → `eventTime`
- CCS sends timestamps in UTC. HUB converts to local UK time before storage:
  - During BST period (last Sunday in March → last Sunday in October): add 1 hour
  - During GMT period (all other months): no offset change
- Accepted timestamp formats:
  - BST: `2025-09-12T11:39:51.000000+01:00` → stored as `2025-09-12 11:39:51`
  - GMT: `2025-11-13T17:22:13.000000Z` → stored as `2025-11-13 17:22:13`
- Mandatory. Format must be `YYYY-MM-DD"T"HH24:MI:SS.FF6"Z"` or with offset. Invalid format → reject (error code TBC)

### Duration / msgAmount Source by Event Type (BL_11)

The `usageQuantityList` array may contain multiple elements with different `quantityType` values. Only the element with the matching `quantityType` per event type is used:

| In Call Type | `quantityType` to read `msgAmount` from |
|-------------|----------------------------------------|
| `VMO2DataEvent` | `"total_data"` |
| `VMO2VoiceEvent` | `"actual_duration"` |
| `VMO2TextEvent` | `"service_specific"` |
| `VMO2MmsEvent` | `"service_specific"` |

Other `quantityType` values in the array are ignored and do not contribute to `msgAmount`.

- Data: `msgAmount` is in bytes. HUB divides by 1024 to convert to KB before storing. For billing display, rounds up to the nearest KB (e.g. 5.13456 KB → stored and billed as 6 KB)
- Voice: `msgAmount` is in seconds (verified against system property `VOICE_UNIT = "seconds"`). If decimal value received, it is stored as-is in `bfi_rm1_load` and rounded up for billing display
- Text, MMS: unit is assumed to be count (no of messages); no unit verification property applies

---

## 5. B-Party Number Reformatting Rules (BL_13)

After the raw B-Party number is read from the EDR (per the mapping rules above), the following reformatting criteria are applied to normalise the number format. These are applied to CCS EDRs specifically; OCS CDR reformatting criteria differ (notably: no OCS Hotline Indicator concept applies to CCS).

**Criteria #1 — International numbers:**
- If B-Party does NOT begin with `44` → prepend `00`

**Criteria #2 — Short codes (5–8 digits starting with 44):**
- If B-Party is between 5 and 8 digits long AND begins with `44` → remove the leading `44`

**Criteria #3 — Full-length UK numbers (≥ 9 digits starting with 44):**
- If `serviceClassification` value is in the system property `B Party Reformat - Service Classifications` (default: `Emergency_Calls|Government_Helplines`) AND the number does NOT begin with `448` or `447` → remove leading `44` and store remainder
- Else → replace leading `44` with `0`

**Criteria #4 — Not applicable to CCS** (OCS hotline indicator logic does not apply)

**Criteria #5 — Fallback:**
- If none of the above criteria match → store the number as received

New system properties supporting BL_13 reformatting:

| Property Name | Property Set | Group | Type | Default Value | Notes |
|---------------|-------------|-------|------|---------------|-------|
| `B Party Reformat - Service Classifications` | CCS Configuration Property Set | EDR Processing | String (pipe-separated) | `Emergency_Calls\|Government_Helplines` | Optional, not editable via HUB VB |
| `B-Party Reformat - Leading Digits` | CCS Configuration Property Set | EDR Processing | String (pipe-separated) | TBC | Optional, not editable via HUB VB |

---

## 6. Error Handling and Record Rejection

| Condition | Behaviour |
|-----------|-----------|
| Mandatory field missing (Record Sequence Number, A-Party, B-Party, Timestamp, Duration) | Record rejected with error code stamped; error counter incremented |
| Record Sequence Number not unique | Record rejected; error code stamped |
| Timestamp format invalid | Record rejected; error code TBC |
| `roleOfNodeName` absent or not in (`MO`, `MF`, `MT`) | Record rejected for B-Party determination |
| Relevant `calledStationId` / `callingStationId` absent/null | Record rejected |
| File with duplicate filename received | Entire file discarded without processing |
| Record fails allocation (unallocated) | Error code stamped on `bfi_rm1_load` record; re-allocation attempted on next run |

> Unallocated records from previous files are re-attempted on every subsequent Allocate Process run (not only on the current file's records).

---

## 7. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| OCS CDR and CCS EDR share `bfi_rm1_load` without schema change | CCS EDR data is mapped to fit the existing OCS CDR table structure |
| `Bill Feed Type = "CCSE"` for all CCS records | All event types (Voice, Data, Text, MMS) use the same feed type |
| `In Call Type` drives all per-event field selection | Without `In Call Type`, the correct source fields for B-Party, Duration, and Timestamp cannot be determined |
| Data `msgAmount` is in bytes from CCS; HUB converts to KB | Byte value is not stored directly; conversion is applied during load |
| Voice `msgAmount` is in seconds; verified against `VOICE_UNIT` property | If unit does not match the expected property value, the record is rejected (error handling TBC) |
| Timestamps are always UTC from CCS | HUB's BST/GMT conversion is a load-time transformation; UTC values are never stored in `bfi_rm1_load` |
