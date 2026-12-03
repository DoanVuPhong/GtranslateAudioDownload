# Domain Context — CCS PAYM

> **Namespace:** `domain-context/ccs-paym/`
> **Scope:** CCS PAYM (Pay Monthly on Convergent Charging System) BAU domain behavior.
> **Migration domain:** See [`domain-context/ccs-paym-migration/`](../ccs-paym-migration/) — separate folder (one-time operation).

---

## Structure

| File | Domain | Covers |
|------|--------|--------|
| [ccs-paym-overview.md](ccs-paym-overview.md) | CCS PAYM Master Overview | Systems, provisioning determination, co-existence rules, product segment catalogue, glossary |
| [ccs-paym-change-bundle.md](ccs-paym-change-bundle.md) | Change Bundle | Bundle types, effective date rules, pending SO handling, FP type logic, combined bundle rule |
| [ccs-paym-tariff-change.md](ccs-paym-tariff-change.md) | Tariff Change / Upgrade / Cancel Upgrade | Get Offer → Post Offer → Credit Limits flow, cancel logic, effective date rules, pending state resolution |
| [ccs-paym-barring.md](ccs-paym-barring.md) | Treatment Barring | Treatment bar add/remove via Get/Post Offer, NC class 9 barring, reference data, Hybrid restriction |
| [ccs-paym-deactivation.md](ccs-paym-deactivation.md) | Deactivation | 4 deactivation reasons, usage charge calculation, CCS→NC deletion order, OM exclusion |
| [ccs-paym-sim-swap.md](ccs-paym-sim-swap.md) | SIM Swap / Replacement | No CCS changes — NC Modify Service only, testing-focused domain |
| [ccs-paym-billing-cycle.md](ccs-paym-billing-cycle.md) | Bill Cycle Change | Account-level billing cycle update, cancellation revert, new subscription interaction |
| [ccs-paym-usage-summary.md](ccs-paym-usage-summary.md) | Usage Summary | Selected-balances query, balance calculation (Amount negative), OF_13 mapping, filter construction |
| [ccs-paym-subscription-activation.md](ccs-paym-subscription-activation.md) | Subscription Activation | createAccount flow, partial-success recovery, NC provisioning, retry logic |
| [ccs-paym-safety-buffer.md](ccs-paym-safety-buffer.md) | Safety Buffer / Consumption Limits | SB & HUL permanent/temporary values, 5 scenarios (NBD/IMMEDIATE/TEMP/FREEZE), cancellation, freeze logic |
| [ccs-paym-payment-plan.md](ccs-paym-payment-plan.md) | Payment Plans (DR/BDG/DRL) | Plan add/remove/change, SBK tariff transition, zero SB, treatment bar during setup |
| [ccs-paym-change-mpn-port-in.md](ccs-paym-change-mpn-port-in.md) | Change MPN / Port In | CCS→NC order for Change MPN, NC→CCS reverse for Port In, OM exclusion for PAYM |
| [ccs-paym-top-up.md](ccs-paym-top-up.md) | Top Up | CCS top-up replaces OCS Recharge, two channels, Adhoc Payment SO lifecycle |
| [ccs-paym-balance-adjustment.md](ccs-paym-balance-adjustment.md) | Balance Adjustment | Two-step retrieve/adjust, per-allowance credit/debit, display differences, unit conversion |

---

## Rules

1. **ccs-paym-overview.md** is wide and shallow — systems, glossary, provisioning rules, invariants shared across all areas.
2. **Each domain file** is narrow and deep — one functional area, full decision rules, state model, error conditions.
3. **File naming:** all files use the `ccs-paym-` prefix to distinguish from future `ccs-payg-` files.
4. **Create on demand** — only when a tester cannot write correct tests from RA + Jira alone.
5. **No overlap** — if a concept belongs in overview, it does not repeat in area files. Area files reference overview for shared concepts.
6. **All files follow** the mandatory template: `references/templates/domain-context-template.md`
7. **Test-agnostic** — no Jira IDs, AC references, test steps, or verification actions.

---

For cross-artefact boundaries, defer to `../README.md` and `../../artefact-taxonomy.md`.
