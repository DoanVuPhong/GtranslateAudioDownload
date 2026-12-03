# Domain Context — CCS EDR Allocate & Rate Process

> **Intent:**
> This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> Stories covered: BL_03, BL_04

---

## 1. Domain Overview

The Allocate and Rate processes run after EDR records have been loaded into `bfi_rm1_load`. These are existing HUB billing pipeline processes; CCS EDRs flow through the same pipeline as OCS CDRs with minimal changes.

- **Allocate Process (BL_03)** — links each EDR record to a customer subscription in HUB using the A-Party Number (MSISDN). Also applies CDR suppression.
- **Rate Process (BL_04)** — determines the Call Type for each allocated EDR using Variable 1 (Origin) and Variable 2 (Destination) via A-B Relationships, then calculates any overage charges.

---

## 2. Allocate Process (BL_03)

### Purpose

Allocation links CDR/EDR data to customer subscriptions in the HUB database.

### Changes for CCS EDRs

- The `In Call Type` column (populated from `mtx_container_name`) is used instead of `Bill Feed Type` to identify the event type during allocation
- The HUB Subscription ID (created for CCS subscriptions) is used instead of the OCS Subscriber Key for subscription lookup

> No other structural changes to the Allocate Process are required for CCS EDRs. The process reads the same `bfi_rm1_load` table and applies the same allocation logic.

### Allocation Outcome

- Successfully allocated records are linked to a HUB subscription
- Records that cannot be allocated are stamped with an error code and left in `bfi_rm1_load`
- On every subsequent Allocate Process run, previously unallocated records are re-attempted (in addition to any new records from the current file)

### CDR Suppression

The existing CDR Suppression process (part of Allocation) applies to CCS EDRs in the same way as OCS CDRs:
- B-Party numbers in the Suppressed List (maintained in HUBVB) are logically deleted from `bfi_rm1_load`
- The Suppressed List continues to be manually maintained as a BAU activity
- Suppression applies based on the mapped B-Party Number (after reformatting) — not the raw CCS `calledStationId`/`callingStationId`

> **Related project (out of scope for CCS EDR):** CHSOW-89 – Suppression Improvement project may change the suppression mechanism in future. When that project is implemented, CCS EDR suppression will be retested as a separate activity.

---

## 3. Rate Process (BL_04)

### Purpose

Rating determines the Call Type for each allocated EDR and calculates overage charges where applicable.

### Call Type Determination

Call Types are determined using the same A-B Relationship mechanism as for OCS CDRs:

- **A side (Origin):** Variable 1 = `compositeUsageType` from the EDR
- **B side (Destination):** Variable 2 = `serviceClassification` from the EDR

The A-B Relationship lookup maps (Variable 1, Variable 2) to a Call Usage Group and Sub Call Type, and from there to the final HUB Call Type.

> CCS EDRs share the same GL Codes as OCS CDRs for Hybrid (Fusion Essentials).

### Changes for CCS EDRs

- The `In Call Type` column (not `Bill Feed Type`) is used to identify the event type during rating
- CCS Subscription ID (not OCS Subscriber Key) is used for subscription lookup
- The same GL codes used for OCS CDR Hybrid are also used for CCS EDRs

### Overage Calculation

- Overage is sourced from the `Wholesale Cost` field of `bfi_rm1_load`, which was populated from `BalanceUpdateArray.amount` (sum of currency-class elements with `balanceClassId = 826`) during the Load step
- This is the same approach as for OCS CDRs, where Wholesale Cost sourced from `DEBIT_AMOUNT`

> No change to the Rating formula is required for CCS EDRs — the same downstream logic applies once Wholesale Cost is correctly populated.

---

## 4. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| `In Call Type` is used instead of `Bill Feed Type` for event-type identification | `Bill Feed Type` is always `"CCSE"` for all CCS events and cannot differentiate Voice/Data/Text/MMS |
| CCS Subscription ID is used — not OCS Subscriber Key | OCS Subscriber Key exists in HUB for co-existence but is only used for OCS operations |
| Unallocated CCS EDRs are retried on every subsequent Allocate run | Including records from prior files that failed allocation |
| CDR Suppression applies to CCS EDRs using the same Suppressed List | The Suppressed List is not CCS-specific; it is shared with OCS CDR suppression |
| Rating uses the same A-B Relationship and GL Code structure as OCS for Hybrid | No new rating plans are created by Hansen as part of the CCS EDR project |
