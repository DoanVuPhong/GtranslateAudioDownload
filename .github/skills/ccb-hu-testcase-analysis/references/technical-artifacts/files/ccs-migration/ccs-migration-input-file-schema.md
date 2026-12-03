# CCS Migration Input File — Schema

Field definitions, structure rules, and validation behavior for the IP_01 migration input file (PSV format).

> **Scope:** This schema defines file structure only (format, fields, parsing rules, rejection conditions). Processing, batch handling, subscription selection, and migration behavior are described in the [CCS Migration Domain Context](../../../domain-context/ccs-paym/migration.md).

---

## Baseline File

Unless stated otherwise, all variations in this document are described relative to the following baseline:

**Baseline: Valid PAYM File-Based Migration Input**

- Filename: `TM_HUB_CCSMIGEXT_YYYYMMDDHHMMSS_NNNN.psv`
- Delimiter: pipe `|`
- Header record: `H|PAYM|<future_YYYYMMDD>|<record_count>`
- Detail records: `D|<customer_number>` (one per customer)
- Record count matches actual detail records
- Migration date is in the future (> current date)
- All customers belong to the same billing group (when `CCSVALBG = 'Y'`)
- Billing group has a matching future EventDate in BillRunCalendar

---

## File Structure

### Filename Convention

```
TM_HUB_CCSMIGEXT_<timestamp>_<sequence>.psv
```

| Part | Format | Notes |
|------|--------|-------|
| Prefix | `TM_HUB_CCSMIGEXT` | **Mandatory** — A2A Interface matches this prefix |
| Timestamp | `YYYYMMDDHHMMSS` | File creation timestamp |
| Sequence | `NNNN` | Sequential number (zero-padded) |
| Extension | `.psv` | Extension-agnostic (A2A ignores extension) |

### Record Types

| Record | Format | Position | Count |
|--------|--------|----------|-------|
| Header | `H\|<CohortType>\|<MigrationDate>\|<RecordCount>` | First line | Exactly 1 |
| Detail | `D\|<CustomerNumber>` | Lines 2–N | 1 per customer |

---

## Field Definitions

### Header Record (H)

| Field | Position | Type | Mandatory | Values / Rules |
|-------|----------|------|-----------|----------------|
| Record Type | 1 | Char | Yes | Must be `H` |
| Cohort Type | 2 | String | Yes | `PAYM` |
| Migration Date | 3 | Date | Yes | `YYYYMMDD` format, must be future date (> today) |
| Record Count | 4 | Integer | Yes | Positive numeric, must match actual detail record count |

### Detail Record (D)

| Field | Position | Type | Mandatory | Values / Rules |
|-------|----------|------|-----------|----------------|
| Record Type | 1 | Char | Yes | Must be `D` |
| Customer Number | 2 | Numeric | Yes | Rootbuid — must be numeric, must not be empty |

---

## Field Presence Rules

- **Always Present:**
  - Header record (exactly 1, first line)
  - Record Type (`H` or `D`) — first field of every line
  - Migration Date — in header
  - Record Count — in header
  - Customer Number — in every detail record
- **Conditionally Relevant:**
  - Billing Group validation — only when `CCSVALBG = 'Y'` (system property)

---

## Element Absence / Malformation Semantics

An empty, missing, or malformed field is handled differently depending on whether it causes a **parsing error** (silent) or a **business rule rejection** (email sent):

### Structure / Parsing Errors (no rejection email — error in job detail only)

| Condition | Example | Behavior |
|-----------|---------|----------|
| Missing filename prefix | `CCSMIGEXT_20260802120000_0001.psv` | Parsing error — file not picked up |
| Wrong delimiter | `H,PAYM,20260802,3` | Parsing error |
| Missing record type field | `PAYM\|20260802\|3` (no `H` prefix) | Parsing error |
| Wrong header field count | `H\|PAYM\|20260802` (3 fields, expected 4) | Parsing error |
| Non-numeric customer number | `D\|ABC123XYZ` | Parsing error |

**Key distinction:** Parsing errors produce no email — failure is only visible in job detail logs.

### Business Rule Rejections (rejection email sent — entire file rejected)

| Condition | Example | Email Subject |
|-----------|---------|---------------|
| Invalid header record type | Record type ≠ `H` (e.g. `X`) | CCS Migration – IP_01 Input File Rejected |
| Invalid detail record type | Record type ≠ `D` (e.g. `X`) | CCS Migration – IP_01 Input File Rejected |
| Invalid date format | `2026-08-02` (not `YYYYMMDD`) | CCS Migration – IP_01 Input File Rejected |
| Invalid date value | `20269999` (non-existent date) | CCS Migration – IP_01 Input File Rejected |
| Empty migration date | Header field 3 is blank | CCS Migration – IP_01 Input File Rejected |
| Non-numeric / negative record count | `ABC` or `-1` | CCS Migration – IP_01 Input File Rejected |
| Empty customer number | `D\|` (no rootbuid) | CCS Migration – IP_01 Input File Rejected |
| Missing header record | File starts with `D\|` records | CCS Migration – IP_01 Input File Rejected |
| Record count mismatch | Header says 3, actual detail records = 5 | CCS Migration – IP_01 Input File Rejected |
| Past or today migration date | MGDate ≤ current date | CCS Migration – IP_01 Input File Rejected |
| No calendar entry (`CCSVALBG='Y'`) | BillRunCalendar has no EventDate matching MGDate | CCS Migration – IP_01 Input File Rejected |
| No future EventDate (`CCSVALBG='Y'`) | Billing group has no future EventDate | CCS Migration – IP_01 Input File Rejected |
| Mixed billing groups (`CCSVALBG='Y'`) | Customers in file belong to different billing groups | CCS Migration – IP_01 Input File Rejected |
| Stop Migration = `Y` | `Stop Migration IP and PL` property = `Y` | Job does not execute (no email) |

**Key distinction:** Business rule failures reject the **entire file** and send a rejection email. No batch or records are created.

---

## Scenario Variations

| Scenario | Changes from Baseline |
|----------|----------------------|
| `CCSVALBG = N` | Billing group validation bypassed — mixed billing groups accepted |
| Calendar-based (no file) | No physical file — schema does not apply; see domain context for calendar-based structure |

---

## Output Files (generated by IP_01)

| File | When Generated | Content |
|------|---------------|---------|
| `{inputfilename}_error.psv` | When customers fail record validation | Rejected customer records |
| Rejection email | Business rule failure | Subject: "CCS Migration – IP_01 Input File Rejected", Body: filename + reason |
| Success email | Successful load | Load results + error file attached (if any) |

Unless stated otherwise, all variations in this document are described relative to the following baseline:

**Baseline: Valid PAYM File-Based Migration Input**

- Filename: `TM_HUB_CCSMIGEXT_YYYYMMDDHHMMSS_NNNN.psv`
- Delimiter: pipe `|`
- Header record: `H|PAYM|<future_YYYYMMDD>|<record_count>`
- Detail records: `D|<customer_number>` (one per customer)
- Record count matches actual detail records
- Migration date is in the future (> current date)
- All customers belong to the same billing group (when `CCSVALBG = 'Y'`)
- Billing group has a matching future EventDate in BillRunCalendar

---

## File Structure

### Filename Convention

```
TM_HUB_CCSMIGEXT_<timestamp>_<sequence>.psv
```

| Part | Format | Notes |
|------|--------|-------|
| Prefix | `TM_HUB_CCSMIGEXT` | **Mandatory** — A2A Interface matches this prefix |
| Timestamp | `YYYYMMDDHHMMSS` | File creation timestamp |
| Sequence | `NNNN` | Sequential number (zero-padded) |
| Extension | `.psv` | Extension-agnostic (A2A ignores extension) |

### Record Types

| Record | Format | Position | Count |
|--------|--------|----------|-------|
| Header | `H\|<CohortType>\|<MigrationDate>\|<RecordCount>` | First line | Exactly 1 |
| Detail | `D\|<CustomerNumber>` | Lines 2–N | 1 per customer |

---

## Field Definitions

### Header Record (H)

| Field | Position | Type | Mandatory | Values / Rules |
|-------|----------|------|-----------|----------------|
| Record Type | 1 | Char | Yes | Must be `H` |
| Cohort Type | 2 | String | Yes | `PAYM` |
| Migration Date | 3 | Date | Yes | `YYYYMMDD` format, must be future date (> today) |
| Record Count | 4 | Integer | Yes | Positive numeric, must match actual detail record count |

### Detail Record (D)

| Field | Position | Type | Mandatory | Values / Rules |
|-------|----------|------|-----------|----------------|
| Record Type | 1 | Char | Yes | Must be `D` |
| Customer Number | 2 | Numeric | Yes | Rootbuid — must be numeric, must not be empty |

---

## Field Presence Rules

- **Always Present:**
  - Header record (exactly 1, first line)
  - Record Type (`H` or `D`) — first field of every line
  - Migration Date — in header
  - Record Count — in header
  - Customer Number — in every detail record
- **Conditionally Relevant:**
  - Billing Group validation — only when `CCSVALBG = 'Y'` (system property)
- **Not In File (derived by system):**
  - Billing Group — resolved from customer data in HUB, not present in file
  - CCSSUBID — generated as `TMSN` + numeric(SUBKEY) during IP_01 processing

---

## Element Absence / Malformation Semantics

An empty, missing, or malformed field is handled differently depending on whether it causes a **parsing error** (silent) or a **business rule rejection** (email sent):

### Structure / Parsing Errors (no rejection email — error in job detail only)

| Condition | Example | Behavior |
|-----------|---------|----------|
| Missing filename prefix | `CCSMIGEXT_20260802120000_0001.psv` | Parsing error — file not picked up |
| Wrong delimiter | `H,PAYM,20260802,3` | Parsing error |
| Missing record type field | `PAYM\|20260802\|3` (no `H` prefix) | Parsing error |
| Wrong header field count | `H\|PAYM\|20260802` (3 fields, expected 4) | Parsing error |
| Non-numeric customer number | `D\|ABC123XYZ` | Parsing error |

**Key distinction:** Parsing errors produce no email — failure is only visible in job detail logs.

### Business Rule Rejections (rejection email sent — entire file rejected)

| Condition | Example | Email Subject |
|-----------|---------|---------------|
| Invalid header record type | Record type ≠ `H` (e.g. `X`) | CCS Migration – IP_01 Input File Rejected |
| Invalid detail record type | Record type ≠ `D` (e.g. `X`) | CCS Migration – IP_01 Input File Rejected |
| Invalid date format | `2026-08-02` (not `YYYYMMDD`) | CCS Migration – IP_01 Input File Rejected |
| Invalid date value | `20269999` (non-existent date) | CCS Migration – IP_01 Input File Rejected |
| Empty migration date | Header field 3 is blank | CCS Migration – IP_01 Input File Rejected |
| Non-numeric / negative record count | `ABC` or `-1` | CCS Migration – IP_01 Input File Rejected |
| Empty customer number | `D\|` (no rootbuid) | CCS Migration – IP_01 Input File Rejected |
| Missing header record | File starts with `D\|` records | CCS Migration – IP_01 Input File Rejected |
| Record count mismatch | Header says 3, actual detail records = 5 | CCS Migration – IP_01 Input File Rejected |
| Past or today migration date | MGDate ≤ current date | CCS Migration – IP_01 Input File Rejected |
| No calendar entry (`CCSVALBG='Y'`) | BillRunCalendar has no EventDate matching MGDate | CCS Migration – IP_01 Input File Rejected |
| No future EventDate (`CCSVALBG='Y'`) | Billing group has no future EventDate | CCS Migration – IP_01 Input File Rejected |
| Mixed billing groups (`CCSVALBG='Y'`) | Customers in file belong to different billing groups | CCS Migration – IP_01 Input File Rejected |
| Stop Migration = `Y` | `Stop Migration IP and PL` property = `Y` | Job does not execute (no email) |

**Key distinction:** Business rule failures reject the **entire file** and send a rejection email. No batch or records are created.

### Record-Level Validation (per customer — does NOT reject entire file)

| Condition | Pass | Fail |
|-----------|------|------|
| Provisioning System = OCS | Active subs loaded to MS | Customer rejected (all subs) |
| Not already in MS with RollBack ≠ `Y` | Sub loaded to MS | Customer rejected (all subs) |
| Not a standalone CCA subscription | Sub loaded to MS | Sub excluded |

> **Atomic per customer:** If any subscription of a customer fails record validation, ALL subscriptions for that customer are excluded. Other customers continue normally. Failed customers are written to `{inputfilename}_error.psv`.

---

## Scenario Variations

| Scenario | Changes from Baseline |
|----------|----------------------|
| Calendar-based (no file) | No physical file — IP_01 selects customers based on BillRunCalendar + PAYMDAYSBEFOREBILLRUN |
| CCSVALBG = `N` | Billing group validation bypassed — mixed billing groups accepted |
| Existing batch (same MGDate + CohortType) | Subscriptions added to existing batch, SubCount updated (not file rejection) |
| Rollback retry | Customer already in MS with RollBack = `Y` — re-included in new batch |
| Duplicate customer in file | First occurrence loaded, second hits Excl_InMS rule |
| Batch size exceeded (calendar-based) | Multiple CCSMigrationBatch records created, customers split at customer boundary |

---

## Cross-Scenario Comparison

| Element | File-Based | Calendar-Based |
|---------|-----------|----------------|
| Trigger | File placed in `fileinbox` | Daily job + BillRunCalendar match |
| Input source | PSV file | HUB subscription data (query) |
| Customer selection | From file detail records | All eligible OCS subs in matching billing group |
| Billing group handling | Validation via `CCSVALBG` property | Hybrid billing groups auto-excluded |
| Batch size | All customers in 1 batch | Respects `PAYMMIGBATCHSIZE` — may create multiple batches |
| Existing batch + PL_01 done | Subscriptions added to existing batch | IP_01 does not reload (migration in progress) |
| Existing batch + PL_01 not started | Subscriptions added to existing batch | Data reloaded, SubCount recalculated |
| Error output | `{inputfilename}_error.psv` | Per-customer exclusion (no error file) |
| Rejection email | Yes (business rule failures) | N/A — no file to reject |

**Note:** Calendar-based loading does not use a physical file. The "schema" section of this document applies only to file-based loading. Calendar-based behavior is included for comparison.

---

## Output Files (generated by IP_01)

| File | When Generated | Content |
|------|---------------|---------|
| `{inputfilename}_error.psv` | File-based only — when customers fail record validation | Rejected customer records |
| Rejection email | Business rule failure | Subject: "CCS Migration – IP_01 Input File Rejected", Body: filename + reason |
| Success email | Successful load | Load results + error file attached (if any) |
