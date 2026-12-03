# Domain Context — CCS EDR

> **Namespace:** `domain-context/ccs-edr/`
> **Scope:** CCS EDR (Electronic Data Records from Matrixx CCS) processing domain for Tesco Mobile.

---

## Structure

| File | Domain | Covers |
|------|--------|--------|
| [ccs-edr-overview.md](ccs-edr-overview.md) | CCS EDR Master Overview | Systems, EDR types (Usage / Object), subscription eligibility, file format overview, processing pipeline, glossary |
| [ccs-edr-file-loading.md](ccs-edr-file-loading.md) | EDR File Loading | BL_01/BL_09/BL_10/BL_11/BL_13 — JSONL format, filename masks, GPG encryption, field mapping (HUB column → CCS EDR source), Record Sequence Number, B-Party number reformatting, validation rules |
| [ccs-edr-variable-calculation.md](ccs-edr-variable-calculation.md) | Variable 1 / 2 / 5 Calculation | BL_06/BL_07 — Variable 1 (compositeUsageType), Variable 2 (serviceClassification), Variable 5 (BalanceUpdateArray bit-flag logic), allowance and overage charge determination |
| [ccs-edr-allocate-rate.md](ccs-edr-allocate-rate.md) | Allocate & Rate Process | BL_03/BL_04 — Allocation to subscription, CDR suppression, Call Type determination, Overage calculation |
| [ccs-edr-reference-data.md](ccs-edr-reference-data.md) | Reference Data & System Properties | BL_02/CF_01 — CCS Configuration Property Set, all system properties, Origin Zones, Termination Zones, A-B Relationships |
| [ccs-edr-object-edr-activation.md](ccs-edr-object-edr-activation.md) | Object EDR (Activation Date) | RA_01 — Object EDR file format, VMO2StatusChangeEvent processing, CS Activation Date update rules |
| [ccs-edr-reconciliation.md](ccs-edr-reconciliation.md) | Control File Reconciliation | BL_12 — Control file format, naming convention, reconciliation process, output CSV report |
| [ccs-edr-display.md](ccs-edr-display.md) | Customer-Facing Display | BL_05/CA_01/SC_01/WS_01 — HUB.net (Unbilled Call Details, Live Bill, Invoices), Self Care, Web Services (getBillEstimate, Usage Daily Summary, Mobile App) |
| [ccs-edr-reporting.md](ccs-edr-reporting.md) | Reporting | RP_01/RP_02 — Monthly Hybrid CDR Report (GL Report), BO_CDR Datamart extract (EDR Filename column) |

---

## Rules

1. **ccs-edr-overview.md** is wide and shallow — systems, EDR types, subscription eligibility, processing pipeline, glossary.
2. **Each domain file** is narrow and deep — one functional area, full decision rules, state model, error conditions.
3. **File naming:** all files use the `ccs-edr-` prefix.
4. **No overlap** — concepts shared across areas belong in overview, not repeated in area files. Area files reference overview for shared concepts.
5. **All files follow** the mandatory template: `references/templates/domain-context-template.md`
6. **Test-agnostic** — no Jira IDs, AC references, test steps, or verification actions.

---

For cross-artefact boundaries, defer to `../README.md` and `../../artefact-taxonomy.md`.
