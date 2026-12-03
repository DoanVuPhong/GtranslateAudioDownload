# OWS createOrder — Request Schema

Field definitions, conditional rules, and scenario variations for the Blank SIM `createOrder` SOAP request.

---

## Baseline Scenario

Unless stated otherwise, all variations in this document are described relative to the following baseline:

**Baseline: NEW Instore — Blank SIM — New Customer (DEVICE)**

- `createOrder@type = NEW`
- `orderDetail@salesChannel = instore`
- Full `<account>` block provided (contact, address, billing, payment)
- `<sim>` element present with:
  - `type = BLANK`
  - `ssn` provided (tester supplies)
  - `distributor` NOT set (instore = NONE)
- `<device>` element present (`simRequested = 4G-SIM`)
- `deliveryMethod = INHAND`
- `dealSKU = DEAL-INHAND`

---

## Key Elements

| Element | Path | Notes |
|---------|------|-------|
| Order Type | `createOrder@type` | `NEW` / `UPGRADE` |
| Sales Channel | `orderDetail@salesChannel` | `instore` / `online` / `telesales` / `Care (CSA)` |
| MPN | `serviceRef` | Required for instore, optional for non-instore channels |
| SIM Type | `sim@type` | Always `BLANK` for Blank SIM orders |
| SSN | `sim@ssn` | Provided for instore, omitted for online/telesales |
| SIM Distributor | `sim@distributor` | `OAKWOOD` (online/telesales/Care (CSA)) or not set (instore = NONE) |
| SIM Requested | `device/simRequested` | `4G-SIM` (DEVICE) or omit (SIMO) |
| Delivery Method | `tariff/deliveryMethod` | `INHAND` (instore) / `DELIVERY` (online) |
| Deal SKU | `orderItem@dealSKU` | `DEAL-INHAND` / `DEAL-DELIVERY` |
| Payment Method | `orderDetail@paymentMethod` | `TILL` (instore) / `CARD` (online/telesales/Care (CSA)) |
| Provisioning System | `createOrder@provisioningSystem` | Optional override (`OCS` / `CCS`), not set = system decides |

## Field Presence Rules

- **Always Present:**
  - `createOrder@type`
  - `orderDetail@salesChannel`
  - `sim@type` (when `<sim>` element exists)
- **Conditionally Present:**
  - `sim@ssn` — instore only
  - `sim@distributor` — online / telesales / Care (CSA)
  - `<device>` element — DEVICE orders only (omit for SIMO)
  - `device/simRequested` — DEVICE orders only
  - `createOrder@provisioningSystem` — optional override, not set = system decides
- **Mutually Exclusive:**
  - Full `<account>` block (new customer) **OR** `account@accountNumber` (existing customer) — never both

## Element Absence Semantics

An element being **absent** is semantically different from being present with an empty or null value:

| Element | Absent | Present but empty |
|---------|--------|-------------------|
| `serviceRef` (MPN) | Element not present in payload | Validation error — field present but has no value |
| `sim@ssn` | Attribute not present — SSN not provided by caller | Treated the same as absent |
| `<sim>` element | Element not present — no SIM record in request | N/A — element has required attributes |
| `<device>` element | Element not present — no device record in request | N/A — element has required children |
| `provisioningSystem` | Attribute not set — not specified by caller | N/A — attribute value is required if present |

> For processing consequences of absent elements, see [Ordering Domain Context](../../../domain-context/ordering.md).

## Conditional Fields

| Field | Required When |
|-------|---------------|
| `sim@ssn` | `salesChannel = instore` AND `sim@type = BLANK` |
| `sim@distributor` | `salesChannel = online`, `telesales`, or `Care (CSA)` |
| `device` element | DEVICE orders only (omit for SIMO) |
| `device/simRequested` | DEVICE orders only |
| Full `account` block | New customer only (contact, address, billing, payment) |
| `account@accountNumber` | Existing customer only (replaces full account block) |

## Scenario Variations

| Scenario | Changes from NEW Instore base |
|----------|-------------------------------|
| Online (OAKWOOD) | `salesChannel="online"`, remove `sim@ssn`, add `sim@distributor="OAKWOOD"`, `deliveryMethod="DELIVERY"`, `dealSKU="DEAL-DELIVERY"` |
| SIMO (no device) | Remove `<device>` element, remove `<simRequested>` |
| UPGRADE | `createOrder@type="UPGRADE"`, existing customer (`accountNumber` only) |
| eSIM | `sim@distributor="DS"`, `simRequested="eSIM"` |
| No SIM element | Remove entire `<sim>` element |
| Pre/Back Order | Product out of stock, `resumePreOrBackOrder="true"` |
| MPN not provided | Remove `<serviceRef>` value (online only) |

**Note:** "Remove `<serviceRef>` value" means the element is omitted entirely, not present with an empty value. See Element Absence Semantics.

## Cross-Scenario Comparison

| Element | NEW instore (new customer) | NEW telesales (existing) | UPGRADE online (existing) | Care (CSA) (existing) |
|---------|----------------------------|--------------------------|---------------------------|------------------------|
| Account | Full contact/address/billing | `accountNumber` only | `accountNumber` only | `accountNumber` only |
| Sales Channel | `instore` | `telesales` | `online` | `Care (CSA)` |
| Payment Method | `TILL` | `CARD` | `CARD` | `CARD` |
| SIM SSN | Provided | Empty (Oakwood assigns) | Empty (Oakwood assigns) | Empty (Oakwood assigns) |
| SIM Distributor | Not set (NONE) | `OAKWOOD` | `OAKWOOD` | `OAKWOOD` |
| Provisioning System | Not set | `OCS` (override) | `OCS` (override) | `OCS` (override) |
| Order Event | Not included | Present | Present | Present |

**Note:** Provisioning system overrides shown above are examples. If not provided, the system selects provisioning system based on configuration.

## Validation Rules & Errors (Non-Exhaustive)

| Rule | Error |
|------|-------|
| `sim@ssn` missing for instore + BLANK SIM | `CO_129` |
| `deliveryMethod` / `dealSKU` mismatch | Order rejected |
| Unsupported `provisioningSystem` override value | Order rejected |
| `serviceRef` present but empty (instore) | Validation error |
| `<sim>` element present without `type` attribute | SOAP Fault |
