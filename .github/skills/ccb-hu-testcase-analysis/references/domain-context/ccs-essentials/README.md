# Domain Context — CCS Essentials

> **Namespace:** `domain-context/ccs-essentials/`
> **Scope:** CCS Essentials (Hybrid Essentials product provisioned on CCS) BAU domain behavior.
> **Project:** CHSOW-1 — CCS Project
>
> **Related domain:** See [`domain-context/ccs-edr/`](../ccs-edr/) — CCS EDR processing (BL_01–BL_13, RA_01, CF_01, RP_01/RP_02) covers Usage EDR and Object EDR ingestion, billing display, and reporting for both Essentials and PAYM subscriptions.

---

## Structure

| File | Domain | Covers |
|------|--------|--------|
| [ccs-essentials-overview.md](ccs-essentials-overview.md) | CCS Essentials Master Overview | Systems, entity identity, CCS System Switch, PSC, Entity States, Netcracker CCS parameters, getSubscriptionSummary, shared invariants, glossary |
| [ccs-essentials-new-subscription.md](ccs-essentials-new-subscription.md) | New Subscription Activation | POST /accounts flow, PSC/Entity States lookup, NC createService CCS changes, Subscription ID storage |
| [ccs-essentials-change-mpn-port-in.md](ccs-essentials-change-mpn-port-in.md) | Change MPN / Port In | /subscription/number service, NC modifyService, OM Subscription ID vs OCS Key |
| [ccs-essentials-deactivation.md](ccs-essentials-deactivation.md) | Deactivation | 4 deactivation reasons, CCS Cancel at Deregistration, CCS Delete timing, NC Delete, CCSRETRYLIM |
| [ccs-essentials-barring.md](ccs-essentials-barring.md) | Barring | Network Bars supported via NC, 4 OCS bars disabled, /Barring API update, Treatment Bar out of scope |
| [ccs-essentials-sim-preprovisioning.md](ccs-essentials-sim-preprovisioning.md) | SIM Pre-provisioning | CCS CSPP statuses, date-effective charging system property, NC batch changes, CCS batch process, OM /hybrid-accounts/bulk, /sim service, reporting |
| [ccs-essentials-sim-activation.md](ccs-essentials-sim-activation.md) | SIM Activation | /sim/activate updates, SVC-CCS caller detection, CCS subscription status update, CS Activation Timestamp |
| [ccs-essentials-sim-deprovision.md](ccs-essentials-sim-deprovision.md) | SIM De-provisioning & SIM Swap | CCS delete services for CCS SIMs, eligibility conditions, SIM Swap (no CCS changes) |

---

## Rules

1. **ccs-essentials-overview.md** is wide and shallow — systems, entity identity, shared configuration, invariants common to all Essentials flows.
2. **Each domain file** is narrow and deep — one functional area, full decision rules, state model, flow, error conditions.
3. **File naming:** all files use the `ccs-essentials-` prefix.
4. **No overlap** — concepts shared across areas belong in overview, not repeated in area files. Area files reference overview for shared concepts.
5. **All files follow** the mandatory template: `references/templates/domain-context-template.md`
6. **Test-agnostic** — no Jira IDs, AC references, test steps, or verification actions.

---

For cross-artefact boundaries, defer to `../README.md` and `../../artefact-taxonomy.md`.
