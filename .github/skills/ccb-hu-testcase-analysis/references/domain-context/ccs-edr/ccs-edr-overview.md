# Domain Context — CCS EDR (Overview)

> **Intent:**
> This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> The content in this document MUST remain valid even if:
> - no test cases exist
> - no QA team exists
> - no specific delivery milestone exists

---

## 1. Domain Overview

CCS EDR is the domain governing the ingestion, processing, and downstream consumption of Electronic Data Records (EDRs) produced by the Matrixx CCS charging system for Tesco Mobile subscriptions.

CCS EDRs replace OCS CDRs (Call Detail Records) as the source of per-event usage data for subscriptions provisioned on CCS. The domain handles:
- Loading Usage EDRs (voice, data, text, MMS events) from JSONL files into HUB billing tables
- Loading Object EDRs (subscription lifecycle events) to capture CCS Activation Date
- Allocating and rating EDR records against customer subscriptions
- Exposing EDR data through HUB.net, Self Care, and Web Service APIs
- Reporting EDR usage in the Monthly Hybrid CDR (GL) Report and BO_CDR Datamart

CCS EDRs apply to two subscription types:
- **Fusion Essentials (PAYG/Hybrid)** — initial scope; uses hybrid invoice
- **Pay Monthly (PAYM)** — extension scope (BL_08 onwards); uses standard PAYM invoice

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| Matrixx CCS | Convergent Charging System — generates EDR files when usage events occur on CCS-provisioned subscriptions |
| GCP (Google Cloud Platform) | Tesco Mobile's cloud platform — receives EDR files from CCS and transfers them to Hansen via MFT |
| MFT / SFTP | Managed File Transfer — delivers EDR files to the Hansen SFTP landing folder for pickup by HUB |
| HUB (Rating Engine) | Ingests EDR files, maps fields to `bfi_rm1_load` table, triggers allocation and rating |
| HUBVB | Orchestration and configuration — manages system properties (CCS Configuration Property Set), A-B Relationships, Origin/Destination Zones, and Suppressed list |
| bfi_rm1_load | HUB database table — the primary store for both OCS CDR and CCS EDR usage records; shared schema |
| Datamart (BO_CDR) | Downstream BI extract — consumes rated EDR data for reporting |
| HUB.net (CARE) | Customer management portal — displays unbilled call details, live bill estimates, and invoice call details |
| Self Care | Customer-facing online portal — displays call history and downloadable call data spreadsheet |
| SCWS (Self Care Web Services) | API layer serving Self Care and Mobile App — consumes HUB's rated EDR data |
| OCS (Huawei) | Legacy charging system — co-exists with CCS; CDR processing path is unchanged |

### Two EDR Types

| EDR Type | File Description | Format | Subscription Scope |
|----------|-----------------|--------|--------------------|
| Usage EDR | Per-event usage records (Voice, Data, Text, MMS) | JSONL | PAYG Essentials & PAYM |
| Object EDR | Subscription lifecycle events (status changes) | JSONL | All subscription types |

> Both file types use JSONL format. Each line in the file is a single self-contained JSON record. There are no header or trailer records.

### Subscription Types Supported

| Subscription Type | Tariff Type | EDR Scope |
|-------------------|------------|-----------|
| Fusion Essentials (PAYG/Hybrid) | Hybrid tariff | Usage EDR (Voice, Data, Text, MMS) + Object EDR |
| Pay Monthly (PAYM) | PAYM tariff | Usage EDR (Voice, Data, Text, MMS) + Object EDR |

> OCS CDRs and CCS EDRs coexist in the same `bfi_rm1_load` table. EDR records are distinguished by `Bill Feed Type = "CCSE"`.

### Usage EDR Event Types

| CCS EDR Container Name (In Call Type) | Event Category | HUB B-Party default |
|----------------------------------------|----------------|---------------------|
| `VMO2VoiceEvent` | Voice call (MO/MT) | From `calledStationId` or `callingStationId` based on `roleOfNodeName` |
| `VMO2DataEvent` | Data session | Always `"MOBILE WEB"` |
| `VMO2TextEvent` | SMS | From `calledStationId` or `callingStationId` based on `roleOfNodeName` |
| `VMO2MmsEvent` | MMS | From `calledStationId` or `callingStationId` based on `roleOfNodeName` |

### File Naming Conventions

| File Type | Filename Pattern | Example |
|-----------|----------------|---------|
| Usage EDR | `TM_SD{nn}_Usage_EDR_{YYYYMMDDHHmmss}_{nnnnnn}.JSONL` | `TM_SD11_Usage_EDR_20260312112658_000001.JSONL` |
| Object EDR | `TM_SD{nn}_Object_EDR_{YYYYMMDDHHmmss}_{nnnnnn}.JSONL` | `TM_SD11_Object_EDR_20260312112710_000001.JSONL` |
| Control File (Usage) | `CTRL_SD{nn}_Usage_EDR_{YYYYMMDDHHmmss}_{nnnnnn}.JSON` | `CTRL_SD11_Usage_EDR_20260312112658_000001.JSON` |
| Control File (Object) | `CTRL_SD{nn}_Object_EDR_{YYYYMMDDHHmmss}_{nnnnnn}.JSON` | `CTRL_SD11_Object_EDR_20260312112710_000001.JSON` |

**Sub Domains:** `SD11` and `SD12`. Event IDs may be non-unique across Sub Domains — see [ccs-edr-file-loading.md](ccs-edr-file-loading.md) for Record Sequence Number construction.

> **File identification masks:**
> - Usage EDR: `TM_SD*Usage_EDR*.JSONL`
> - Object EDR: `TM_SD*Object_EDR*.JSONL`

### File Encryption

All Usage EDR and Object EDR files are GPG-encrypted by TM/GCP before transfer. Hansen generates a GPG Key Pair (separate pairs for test and production). Hansen shares the public key with TM/GCP for encryption. On receipt, Hansen decrypts before processing.

> Control files are NOT encrypted.

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Bill Feed Type for CCS EDRs is always `"CCSE"` | Regardless of event type (Voice, Data, Text, MMS). OCS distinguishes by file type; CCS uses a single feed type |
| `In Call Type` field identifies the event type | Populated from `mtx_container_name` in the JSON record — determines which mapping rules apply |
| CCS EDRs and OCS CDRs share the same `bfi_rm1_load` table | No schema change; CCS EDR data is loaded to match the existing OCS CDR structure |
| JSONL files have no header or trailer records | Each line is parsed independently; errors on one line do not prevent other lines from being processed |
| Files with duplicate filenames are discarded | HUB standard file-processing rule applies to both Usage and Object EDR files |
| All timestamps from CCS are in UTC | HUB converts to local time (BST or GMT) before storage in `bfi_rm1_load` |
| Control files must match their EDR counterpart by filename and record count | Reconciliation verifies both; mismatches are reported but do not block EDR processing |
| The Record Sequence Number must be unique within HUB | Constructed as `{SubDomain}{eventId}` to guarantee uniqueness across SD11 and SD12 |

---

## 4. High-Level Processing Pipeline

```
CCS (Matrixx)
    ↓ generates Usage EDR files (JSONL, GPG-encrypted)
    ↓ generates Object EDR files (JSONL, GPG-encrypted)
    ↓ generates Control files (JSON, unencrypted)
GCP → MFT → Hansen SFTP folder
    ↓
HUB Rating Engine detects file by filename mask
    ↓ Decrypt (GPG)
    ↓ Parse JSONL (line by line)
    ↓ Validate mandatory fields, data types, formats
    ↓ Reject invalid records (error code stamped)
    ↓ Load valid records → bfi_rm1_load
         ↓
    Allocate Process   (links EDR → subscription)
         ↓
    Rate Process       (determines Call Type, calculates overage)
         ↓
    Object EDR Process (updates CS Activation Date for VMO2StatusChangeEvent)
         ↓
    Downstream consumption
         ├── HUB.net (CA_01): Unbilled Call Details, Live Bill, Invoices
         ├── Self Care (SC_01): Call history, downloadable call data
         ├── Web Services (WS_01): getBillEstimate, Usage Daily Summary, Mobile App
         ├── Hybrid Invoice (BL_05): Zero-charge invoice line items
         ├── GL Report (RP_01): Monthly Hybrid CDR Report
         └── BO_CDR Datamart (RP_02): EDR Filename column
         ↓
    Reconciliation Process (BL_12): Control file vs EDR file count validation
```

---

## 5. Glossary

| Term | Definition |
|------|-----------|
| EDR | Electronic Data Record — CCS equivalent of the OCS CDR |
| CDR | Call Detail Record — legacy OCS per-usage record |
| Usage EDR | EDR containing a single voice/data/text/MMS event |
| Object EDR | EDR containing a subscription lifecycle event (e.g. status change for activation date capture) |
| JSONL | JSON Lines format — one JSON object per line; no header/trailer |
| Sub Domain | CCS infrastructure partition: SD11 or SD12; used in filename and Record Sequence Number |
| Bill Feed Type | HUB column that identifies the CDR/EDR source system: `CCSE` for CCS, `OCSVO`/`OCSS`/`OCSMM`/`OCSDA` for OCS |
| In Call Type | HUB column populated from `mtx_container_name`; identifies Voice/Data/Text/MMS for CCS EDRs |
| compositeUsageType | CCS EDR field stored in Variable 1; defines the event origin zone for A-B relationship mapping |
| serviceClassification | CCS EDR field stored in Variable 2; defines the event destination zone for A-B relationship mapping |
| Variable 5 | Bit-flag field in `bfi_rm1_load` that encodes allowance and overage disposition for the event |
| BalanceUpdateArray | CCS EDR array containing balance debit entries; used to calculate Variable 5 and Wholesale Cost |
| BalanceClassID | Identifies the balance type within `BalanceUpdateArray`: 826 = Currency, 20007 = Voice, 20006 = Data, 20003 = Text |
| BalanceTemplateID | Identifies the balance template within `BalanceUpdateArray`: 21160 = Postpaid Currency (Safety Buffer), 21163 = PAYM Top-Up, 21021 = PAYG Top-Up |
| A-B Relationship | HUB configuration mapping Origin (Variable 1) + Destination (Variable 2) to a Call Type |
| CCS Configuration Property Set | System property group in HUB VB containing all CCS-specific configuration values |
| Control File | Companion JSON file for each EDR file; contains `outputDataFileName` and `outputRecordCount` for reconciliation |
| CS Activation Date | CCS Activation Date stored on the HUB Subscription record; captured from Object EDR `eventTime` |
| GPG | GNU Privacy Guard — file encryption method; Hansen generates key pair and shares public key with TM/GCP |
| Suppressed List | HUBVB-maintained list of B-Party numbers to be logically deleted from `bfi_rm1_load` during allocation |
