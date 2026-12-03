# Domain Context — CCS EDR Reference Data & System Properties

> **Intent:**
> This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> Stories covered: BL_02, CF_01

---

## 1. Domain Overview

The Reference Data domain covers two areas:
1. **System Properties (BL_02)** — configuration values stored in the "CCS Configuration Property Set" in HUBVB, used by the EDR load and processing logic
2. **Origin Zones, Termination Zones, and A-B Relationships (CF_01)** — lookup tables that map (`compositeUsageType`, `serviceClassification`) pairs from CCS EDRs to HUB Call Types

Both are set up as configuration data in HUBVB before EDR processing can produce correct billing results.

---

## 2. CCS Configuration Property Set (BL_02)

A new System Property Set named **"CCS Configuration Property Set"** is created in HUBVB to store all CCS-specific configuration values. Each property within this set has a Page/Group Description of **"EDR Processing"**.

> Properties in this set cannot be updated via HUB VB by regular users. Updates require a database script executed by the Hansen Support team (unless a property is explicitly marked as Updateable).

### System Properties — All CCS EDR Properties

| Property Name | Type | Mandatory | Updateable via HUB VB | Default / Initial Value | Purpose |
|---------------|------|-----------|----------------------|------------------------|---------|
| `CurrencyBalanceClassID` | Numeric | Yes | No | `826` | Balance Class ID used to identify currency (overage) entries in `BalanceUpdateArray`; used for Wholesale Cost calculation and Variable 5 bit 4/8/16 logic |
| `VOICE_UNIT` | String | Yes | No | `"seconds"` | Unit verification for voice `msgAmount`; if EDR unit ≠ this value, record may be rejected |
| `DATA_UNIT` | String | Yes | No | `"bytes"` | Unit verification for data `msgAmount`; if EDR unit ≠ this value, record may be rejected |
| `EDR Activation Status Before` | String | Yes | Yes | TBC (likely `"1"`) | Expected value of `statusBefore` in Object EDR `VMO2StatusChangeEvent` records for activation detection |
| `EDR Activation Status After` | String | Yes | Yes | TBC (likely `"4"`) | Expected value of `statusAfter` in Object EDR `VMO2StatusChangeEvent` records for activation detection |
| `EDR Reconciliation Delay (Minutes)` | Numeric | Yes | Yes | TBC | How many minutes before the reconciliation run to exclude from the reconciliation window (to avoid processing files only just received) |
| `B Party Reformat - Service Classifications` | String (pipe-separated) | No | No | `Emergency_Calls\|Government_Helplines` | List of `serviceClassification` values for which Criteria #3 (non-448/447 leads are stripped instead of replaced with 0) applies during B-Party reformatting |
| `B-Party Reformat - Leading Digits` | String (pipe-separated) | No | No | TBC | Leading digit patterns for which additional reformatting exception applies during Criteria #3 |

> **Balance Class ID reference (not stored as a single property — enumerated in code):**
>> Voice Allowance Class ID: `20007`
>> Data Allowance Class ID: `20006`
>> Text Allowance Class ID: `20003`
>> Top-Up Template IDs: `21021` (PAYG Top-Up), `21163` (PAYM Top-Up)
>> Postpaid Currency (Safety Buffer) Template ID: `21160`

---

## 3. Origin Zones — compositeUsageType (CF_01)

Origin Zones define the origin (starting point) of an A-B Relationship for CCS EDRs.

- For OCS, there is only one Origin: `"All Locations"` (also used as the Variable 1 default before BL_06)
- For CCS, each distinct `compositeUsageType` value from the EDR becomes a distinct Origin Zone
- A new parent node **"CCS OrigZones"** is created in HUBVB to house CCS Origin Zones separately from OCS/HPIN origin zones

**Example CCS Origin Zone values** (subject to change; final list provided by TM):

| compositeUsageType | Event Category |
|--------------------|---------------|
| `Voice_MO_UK_UK` | Domestic voice (mobile originated) |
| `Voice_MO_UK_800` | Voice to 0800 numbers |
| `Data_MO_UK_UK` | Domestic data session |
| `Text_MO_UK_UK` | Domestic SMS |
| `MMS_MO_UK_800` | MMS to 0800 numbers |
| `MMS_MO_UK_801` | MMS to 0801 numbers |

---

## 4. Termination Zones — serviceClassification (CF_01)

Termination Zones define the destination (end point) of an A-B Relationship for CCS EDRs.

- A new parent node **"CCS TermZones"** may be created in HUBVB to house CCS Termination Zones
- If there is no overlap between existing OCS/HPIN Term Zone values and CCS values, the new parent will be created. If overlap exists, CCS Term Zones are placed under the existing `"Term Zones"` or `"OCS Term Zones"` node

**Example CCS Termination Zone values** (subject to change; final list provided by TM):

| serviceClassification | Description |
|----------------------|-------------|
| `Standard_Mobile_Calls` | Standard mobile call |
| `Free_Voice` | Free voice calls |
| `International_800` | International 0800 calls |
| `SMS_Free` | Free SMS |
| `Standard_Landline_Calls` | Standard landline |
| `Tesco_Free` | Tesco-internal free calls |
| `Emergency_Calls` | Emergency services |
| `Government_Helplines` | Government helplines |
| `MOBILE` | Generic data/mobile session |

---

## 5. A-B Relationships (CF_01)

Once Origin and Termination Zones are configured, A-B Relationships map each (Origin, Destination) pair to a HUB Call Type (Invoice Group Code + Sub Call Type).

- Hansen Onsite team creates A-B Relationships in HUBVB based on the spreadsheet provided by Tesco Mobile
- The spreadsheet defines: `compositeUsageType`, `serviceClassification`, and the target HUB Sub-Call Type
- Existing OCS A-B Relationships remain in HUBVB until a future OCS decommissioning project removes them
- No new Rating Plans are created by Hansen as part of CF_01 setup; TM may manually create Rating Plans if required

**Example A-B Relationship mapping:**

| Origin (Variable 1) | Destination (Variable 2) | Call Type | Invoice Group Code |
|---------------------|--------------------------|-----------|-------------------|
| `Voice_MO_UK_UK` | `Standard_Mobile_Calls` | Call | UK Calls |
| `Data_MO_UK_UK` | `MOBILE` | Data Call | Data |

---

## 6. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| `CurrencyBalanceClassID` default value is `826` | This value identifies the currency balance in `BalanceUpdateArray`; must match what CCS sends |
| CCS EDR properties cannot be updated via HUB VB (except where marked Updateable) | Changes require Hansen Support team intervention via database script |
| Each distinct `compositeUsageType` value must exist as an Origin Zone | EDRs with unrecognised `compositeUsageType` will fail A-B Relationship lookup |
| OCS A-B Relationships are not removed by CBD_01 changes | Existing OCS configurations remain active until OCS decommissioning |
| A-B Relationship data is provided by Tesco Mobile | Hansen does not independently define the Origin/Destination/Call Type mappings |
