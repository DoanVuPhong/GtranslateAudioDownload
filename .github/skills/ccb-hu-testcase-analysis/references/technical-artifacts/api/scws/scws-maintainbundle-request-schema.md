# SCWS maintainBundle — Request Schema

Field definitions and payload variations for the `maintainBundleRequest` SOAP operation.

---

## Endpoints

| Environment | Version | URL |
|-------------|---------|-----|
| Dev (TSD01) | i2 | `http://tmdevtsd01.hsntech.int:38081/selfcare/i2/SelfCareService` |
| Dev (TSD01) | i3 | `http://tmdevtsd01.hsntech.int:38081/selfcare/i3/SelfCareService` |

---

## Key Elements

| Element | Location | Allowed Values | Notes |
|---------|----------|----------------|-------|
| `effective` | `maintainBundleAction@effective` | `NEXTBILLDATE` / `IMMEDIATE` / `TEMPORARY` | Determines provisioning timing |
| `acceptWarning` | `maintainBundleAction@acceptWarning` | `true` / `false` | When `true`, suppresses warning-level response faults |
| `externalSystemId` | `maintainBundleAction` | `ADMIN` | Identifies the calling system |
| `accountNumber` | `maintainBundleAction` | Test account number | From test data |
| `subscriptionNumber` | `maintainBundleAction` | Test subscription number | From test data |
| `actionType` | `bundleAction@actionType` | `ADD` / `REMOVE` | Multiple `bundleAction` elements allowed |
| `group` | `bundleAction` | `ADDITIONAL` | Bundle group — typically `ADDITIONAL` for Change Bundle |
| `groupCode` | `bundleAction` | Bundle group code | From test data (bundle catalogue) |
| `bundleCode` | `bundleAction` | Bundle product code | From test data (bundle catalogue) |

---

## Payload Variants

| Variant | Effective Date | Actions | Skeleton File |
|---------|---------------|---------|---------------|
| ADD only — NEXTBILLDATE | `NEXTBILLDATE` | ADD | [scws-maintainbundle-request-skeleton-add-nbd.xml](scws-maintainbundle-request-skeleton-add-nbd.xml) |
| REMOVE + ADD — NEXTBILLDATE | `NEXTBILLDATE` | REMOVE + ADD | [scws-maintainbundle-request-skeleton-remove-add-nbd.xml](scws-maintainbundle-request-skeleton-remove-add-nbd.xml) |
| REMOVE + ADD — IMMEDIATE | `IMMEDIATE` | REMOVE + ADD | [scws-maintainbundle-request-skeleton-remove-add-immediate.xml](scws-maintainbundle-request-skeleton-remove-add-immediate.xml) |
| ADD only — TEMPORARY | `TEMPORARY` | ADD | [scws-maintainbundle-request-skeleton-add-temporary.xml](scws-maintainbundle-request-skeleton-add-temporary.xml) |

---

## Notes

- Multiple `<sel:bundleAction>` elements can be nested inside `<sel:bundleActions>` for requests with both REMOVE and ADD in a single call.
- `TEMPORARY` effective date is ADD-only — no REMOVE action is included for one-off bundles.
- `{placeholder}` values in skeleton files must be replaced with actual test data before submission.

## Placeholder Naming Convention

| Context | Placeholder Names | Used In |
|---------|------------------|---------|
| ADD-only (fresh add) | `{additionalGroup}`, `{additionalBundleCode}` | `skeleton-add-nbd.xml`, `skeleton-add-temporary.xml` |
| REMOVE+ADD (change) — REMOVE part | `{currentGroup}`, `{currentBundleCode}` | `skeleton-remove-add-nbd.xml`, `skeleton-remove-add-immediate.xml` |
| REMOVE+ADD (change) — ADD part | `{newGroup}`, `{newBundleCode}` | `skeleton-remove-add-nbd.xml`, `skeleton-remove-add-immediate.xml` |

> The naming difference is intentional: `{newGroup}` communicates "the bundle being switched to", `{additionalGroup}` communicates "a fresh bundle being added with no prior state".
