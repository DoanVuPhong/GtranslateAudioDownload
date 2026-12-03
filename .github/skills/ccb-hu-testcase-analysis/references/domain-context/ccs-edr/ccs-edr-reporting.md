# Domain Context — CCS EDR Reporting

> **Intent:**
> This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> Stories covered: RP_01, RP_02

---

## 1. Domain Overview

Two reporting changes are required to include CCS EDR data:

1. **RP_01 — Monthly Hybrid CDR Report (GL Report):** An existing monthly report that aggregates CDR usage for Hybrid subscriptions is extended to include CCS EDR data
2. **RP_02 — BO_CDR Datamart Extract:** The Datamart extract for CDR/EDR data gains a new column to identify the EDR filename from which each record originated

---

## 2. GL Report for Hybrid (RP_01)

### Report Description

The Monthly Hybrid CDR Report (also known as the GL Report) was developed for HUBSOW-1493 / CHSOW-47. It is a monthly aggregated report of CDR usage data for Fusion Essentials (Hybrid) subscriptions.

### Extension for CCS EDRs

CCS EDR data for Fusion Essentials subscriptions is included in this report alongside OCS CDR data:
- CCS EDR records and OCS CDR records are aggregated together in the same report rows — they are not separated by source system
- All existing report columns continue to be populated in the same way

### Duration Column Change

For OCS CDRs, the Duration column in the report is determined using `Bill Feed Type`. For CCS Essentials EDR records, the `In Call Type` column is used instead, because:
- All CCS EDRs share a single `Bill Feed Type = "CCSE"` regardless of event type
- `In Call Type` (`mtx_container_name`) identifies whether the record is Voice, Data, Text, or MMS and therefore determines the correct duration calculation

### Scope

RP_01 covers Fusion Essentials (Hybrid) subscriptions only. PAYM subscriptions are not included in this report.

---

## 3. BO_CDR Datamart Extract (RP_02)

### Dependency Note

RP_02 is delivered in the same release as CHSOW-177.

### Change Description

The BO_CDR Datamart extract is updated to include a new column:

| New Column | Description |
|------------|-------------|
| EDR Filename | The filename of the Usage EDR file from which each EDR record originated |

- The new column is appended to the end of each record in the extract
- This allows downstream BI consumers to trace each BO_CDR record back to its source file for troubleshooting, audit, and reconciliation

### Record Sequence Number and Uniqueness

The `Record Sequence Number` field is the key field in the BO_CDR Datamart extract. Because CCS EDRs use `{SubDomain}{eventId}` as the Record Sequence Number, this field is guaranteed to be unique across SD11 and SD12 sources. This constraint must be preserved; the BO_CDR extract relies on Record Sequence Number uniqueness.

---

## 4. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| GL Report aggregates OCS CDRs and CCS EDRs in the same rows | No separate "CCS" section; data is combined |
| `In Call Type` replaces `Bill Feed Type` for Duration calculation in the GL Report | `Bill Feed Type = "CCSE"` does not discriminate event types; `In Call Type` does |
| RP_02 new EDR Filename column is appended at the end | No change to existing column positions in the Datamart extract |
| BO_CDR Record Sequence Number uniqueness is maintained by Sub Domain prefix | `SD11{eventId}` and `SD12{eventId}` ensure cross-domain uniqueness |
