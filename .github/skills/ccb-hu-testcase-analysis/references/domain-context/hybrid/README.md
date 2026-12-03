# Domain Context — Hybrid (Project Fusion)

> **Namespace:** `domain-context/hybrid/`
> **Scope:** Hybrid — a zero-cost PAYM-based subscription type provisioned exclusively on OCS; topup-driven; Magento-mastered tariffs.
> **Related domain:** See [`domain-context/ccs-paym/`](../ccs-paym/) for BAU PAYM operations (Hybrid shares many SO flows).

---

## Structure

| File | Domain | Covers |
|------|--------|--------|
| [hybrid-overview.md](hybrid-overview.md) | Hybrid Overview | Product concept, Customer Type, invariants, state model, shared concepts, glossary |
| [hybrid-subscription.md](hybrid-subscription.md) | Subscription & Account Model | OWS new Hybrid order, account constraints, single-subscription rule, product subclass, Magento product load |
| [hybrid-tariff-change.md](hybrid-tariff-change.md) | Tariff Change (PAYM → Hybrid) | Validation rules, Change Tariff SO, bill-date deferral, Customer Type change, one-way transition |
| [hybrid-service-orders.md](hybrid-service-orders.md) | Service Orders | Enabled SOs, disabled SOs, unsupported SOs, topup (FT → OCS Recharge Request), deactivation |
| [hybrid-billing.md](hybrid-billing.md) | Billing, Rating & Collections | Billing group, auto-confirm, zero usage charges, invoice notification suppression, payment, treatment |

---

## Rules

1. **hybrid-overview.md** is wide and shallow — shared invariants, state model, glossary.
2. **Each area file** is narrow and deep — one functional area with full decision rules, error conditions.
3. **File naming:** all files use the `hybrid-` prefix to distinguish from future `hybrid-v2-` or related domains.
4. **Test-agnostic** — no Jira IDs, AC references, test steps, or verification actions.
5. **All files follow** the mandatory template: `references/templates/domain-context-template.md`

---

## Naming Note

This domain is also referred to as "Project Fusion" in delivery context. The domain name "Hybrid" reflects the product's identity as it appears to customers and in HUB (Customer Type = Hybrid).
