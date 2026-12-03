# Domain Context — CCS EDR Variable Calculation

> **Intent:**
> This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> Stories covered: BL_06, BL_07

---

## 1. Domain Overview

Three of the `bfi_rm1_load` variable columns require specific calculation logic when loading CCS EDRs:

- **Variable 1** — populated from `compositeUsageType`; used as the Origin in A-B Relationship lookup
- **Variable 2** — populated from `serviceClassification`; used as the Destination in A-B Relationship lookup
- **Variable 5** — calculated from `BalanceUpdateArray` balance entries; encodes a bit-flag representing how the event was charged (allowance, overage, safety buffer, top-up)

Variable 3 and Variable 4 are not calculated — Variable 3 uses existing OCS logic; Variable 4 is always blank.

For OCS CDRs, Variable 1 was always `"All Locations"` and Variable 2 was derived from charge codes (`FeeDeduction`/`USAGE_SERVICE_TYPE`). These defaults no longer apply to CCS EDRs.

---

## 2. Variable 1: compositeUsageType (BL_06)

### Source

Variable 1 is read from the `compositeUsageType` element of the CCS EDR record.

```json
"compositeUsageType": "Voice_MO_UK_800"
```

### Purpose

Variable 1 is stored in `bfi_rm1_load` as the "Origin" value. During the Allocate/Rate process, this value is matched against the Origin side of the A-B Relationship table to determine the Call Type and Sub Call Type.

### Key Points

- `compositeUsageType` values come from Tesco Mobile and are loaded as reference data into HUBVB as CCS Origin Zones
- Each distinct `compositeUsageType` value must exist as an Origin Zone in HUBVB for correct A-B Relationship matching
- Example values: `Voice_MO_UK_UK`, `Data_MO_UK_UK`, `Text_MO_UK_UK`, `MMS_MO_UK_800` (subject to change — TM provides the full list)
- EDRs with a `compositeUsageType` that does not match any configured Origin Zone may fail allocation or be rated to an incorrect Call Type

---

## 3. Variable 2: serviceClassification (BL_06)

### Source

Variable 2 is read from the `serviceClassification` element of the CCS EDR record.

```json
"serviceClassification": "MOBILE"
```

### Purpose

Variable 2 is stored in `bfi_rm1_load` as the "Destination" (Termination Zone) value. During the Allocate/Rate process, this value is matched against the Destination side of the A-B Relationship table together with Variable 1 to determine the Call Type.

### Key Points

- `serviceClassification` values come from Tesco Mobile and are loaded as reference data into HUBVB as CCS Termination Zones
- Example values: `MOBILE`, `Standard_Mobile_Calls`, `Free_Voice`, `International_800`, `SMS_Free`, `Standard_Landline_Calls`, `Tesco_Free`, `Emergency_Calls`, `Government_Helplines` (subject to change)
- Together, (Variable 1, Variable 2) = (compositeUsageType, serviceClassification) form the key for A-B Relationship lookup

### A-B Relationship Example

| compositeUsageType (Origin) | serviceClassification (Destination) | Resulting Call Type |
|-----------------------------|--------------------------------------|---------------------|
| `Voice_MO_UK_UK` | `Standard_Mobile_Calls` | Call |
| `Data_MO_UK_UK` | `MOBILE` | Data call |

See [ccs-edr-reference-data.md](ccs-edr-reference-data.md) for reference data setup.

---

## 4. Variable 5: BalanceUpdateArray Bit Flags (BL_07)

### Purpose

Variable 5 is a cumulative bit-flag value stored in `bfi_rm1_load`. It indicates how the event was charged — from an allowance, from overage (currency), from safety buffer, or from top-up. Downstream systems use Variable 5 to determine if a call should be flagged as "outside allowance" on the invoice or in call-details screens.

### Balance Class IDs and Template IDs

| BalanceClassID | Represents |
|---------------|-----------|
| `826` | Currency balance (overage / safety buffer / top-up) |
| `20007` | Voice Allowance |
| `20006` | Data Allowance |
| `20003` | Text Allowance |

| BalanceTemplateID | Represents |
|------------------|-----------|
| `21160` | Postpaid Currency (Safety Buffer / Consumption Limit) |
| `21163` | PAYM Pre-paid / Top-Up balance |
| `21021` | PAYG Top-Up balance |

### Bit Flag Definitions

Each EDR record is evaluated against the following bit rules. All matching bit values are summed to produce Variable 5.

| Bit Value | Flag Name | Rule |
|-----------|-----------|------|
| **1** | Excluded from Allowances | B-Party is in the "Excluded Flexible Credit" config list in HUBVB |
| **2** | Eligible for an Allowance | B-Party is NOT in the Excluded list (i.e. NOT bit 1) |
| **4** | Overage / Not Discounted | `BalanceUpdateArray` contains exactly ONE element AND its `balanceClassId = 826` (currency only; no allowance element) |
| **8** | Partially Discounted via Allowances | `BalanceUpdateArray` contains at least one element with `balanceClassId = 826` AND at least one with an Allowance Class ID (`20007`, `20006`, or `20003`) |
| **16** | Fully Discounted via Allowances | `BalanceUpdateArray` contains NO element with `balanceClassId = 826`, but at least one element with an Allowance Class ID (`20007`, `20006`, or `20003`) |
| **32** | Charged from Safety Buffer (Consumption Limit) | At least one element in `BalanceUpdateArray` with `balanceClassId = 826` has `balanceTemplateId = 21160` (Postpaid Currency) |
| **64** | Charged from Bonus Money | Never set (not applicable for Tesco Mobile CCS) |
| **128** | Charged from Real Money (Top-Up) | At least one element in `BalanceUpdateArray` with `balanceClassId = 826` has `balanceTemplateId = 21163` (PAYM Top-Up) OR `balanceTemplateId = 21021` (PAYG Top-Up) |

> **Note on Wholesale Cost when fully discounted:** When the event is fully covered by allowance (no `balanceClassId = 826` element in `BalanceUpdateArray`), Wholesale Cost must be stored as `0`. Do not default to any non-zero value.

### Calculation Method

1. Evaluate each bit rule independently against the `BalanceUpdateArray` of the EDR record
2. Sum all bit values for which the rule is TRUE
3. Store the sum in Variable 5

### Variable 5 Examples

| Scenario | Bit Values Summed | Variable 5 Result |
|----------|------------------|-------------------|
| Fully from allowance (no currency element) | 16 + 2 | **18** |
| Partially from allowance + safety buffer | 8 + 32 + 2 | **42** |
| Full overage from currency, eligible for allowance | 4 + 2 | **6** |
| Full overage from Top-Up (PAYM), eligible for allowance | 4 + 128 + 2 | **134** |
| Full overage from Top-Up (PAYM), excluded from allowance | 4 + 128 + 1 | **133** |
| Excluded from allowances, charged from currency | 4 + 1 | **5** |

> Variable 5 = 18 was the default value used in earlier non-BL_07 releases for Fusion Essentials. BL_07 introduces per-record calculation replacing the default.

---

## 5. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Variable 1 and Variable 2 must both be populated for A-B Relationship lookup to succeed | If either is missing, the EDR cannot be rated to a Call Type |
| Bit 1 (Excluded) and Bit 2 (Eligible) are mutually exclusive | An EDR is either excluded from allowances OR eligible — never both |
| Bit 64 (Bonus Money) is never set for Tesco Mobile CCS | No bonus money balance applies |
| Wholly discounted EDRs have Wholesale Cost = 0 | When no `balanceClassId = 826` element exists, Wholesale Cost is 0, not calculated from other elements |
| Multiple bits in Variable 5 can be set simultaneously | E.g. partially discounted (8) + safety buffer (32) + eligible (2) gives 42 |
| BalanceUpdateArray may have zero elements | If the array is empty, no allowance or currency debit occurred; Wholesale Cost = 0 |
