# Domain Context — CCS PAYM Payment Plan

> **Intent:**
> This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> The content in this document MUST remain valid even if:
> - no test cases exist
> - no QA team exists
> - no specific delivery milestone exists

---

## 1. Domain Overview

CCS PAYM Payment Plan is the domain responsible for managing the impact of payment plan changes on Pay Monthly subscriptions within the Convergent Charging System (CCS).

When a payment plan is added to, removed from, or changed on an account, the system adjusts each subscription's tariff, data bundle, and consumption limits accordingly. Debt Recovery (DR) and Budget Payment Plans (BDG) require subscriptions to move to a service-break tariff with zero safety buffer. Debt Recovery Lite (DRL) allows subscriptions to retain their original products. The domain reuses the Change Tariff SO lifecycle for all CCS provisioning.

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| CARE | Customer management portal — agent manages payment plans |
| HUBVB | Orchestration engine — raises Change Tariff SOs for each subscription on the account |
| CCS (Matrixx) | Convergent Charging System — receives tariff and credit-limits changes |
| Billing-Partner API | CCS-facing interface — Get Offer, Post Offer, and Credit-Limits operations |

### Payment Plan Types

| Type | Abbreviation | Impact on Subscriptions |
|------|-------------|------------------------|
| Debt Recovery | DR | Subscriptions moved to service-break tariff, SBK data bundle, zero SB |
| Budget Payment Plan | BDG | Same impact as DR |
| Debt Recovery Lite | DRL | Subscriptions retain original products — no tariff change |

### Service-Break Configuration

When a DR or BDG plan is applied, each subscription on the account is moved to:

| Component | Value |
|-----------|-------|
| Tariff | Service-break (SBK) tariff |
| Permitted Data Bundle | SBK Permitted Data bundle |
| Safety Buffer | Zero |

### Treatment Bar During Payment Plan Setup

When a DR or DRL payment plan is being set up, the system may also apply a treatment bar to the subscription. This follows the same Get Offer / Post Offer pattern as the standard barring domain but occurs as part of the payment plan setup flow.

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| Payment plan changes affect all subscriptions on the account | Each subscription on the account receives a separate Change Tariff SO |
| DR and BDG plans have identical impact on subscriptions | Both require service-break tariff, SBK data bundle, and zero SB |
| DRL plans do not change subscription products | Subscriptions retain their original tariff, bundles, and SB |
| The Change Tariff SO uses the same lifecycle as standard tariff changes | Get Offer → Post Offer → Credit-Limits sequence applies |
| Credit-limits update is called immediately after Post Offer for CCS | Unlike OCS, the credit-limits call does not wait for the next bill cycle start |
| Original products are stored for restoration on plan removal | The system retains the pre-plan tariff, bundle, and SB product for each subscription |

---

## 4. Domain State Model

### Subscription State (Payment Plan Context)

| State | Description |
|-------|-------------|
| Normal | Original tariff, bundles, and SB/HUL active — no payment plan |
| Service Break | DR/BDG plan active — SBK tariff, SBK data, zero SB |
| Payment Plan Active (DRL) | DRL plan active — original products retained |

**Transitions:**
- Normal → Service Break: DR or BDG plan added to account
- Normal → Payment Plan Active (DRL): DRL plan added to account
- Service Break → Normal: DR/BDG plan removed from account
- Service Break → Payment Plan Active (DRL): DR/BDG changed to DRL
- Payment Plan Active (DRL) → Service Break: DRL changed to DR/BDG
- Payment Plan Active (DRL) → Normal: DRL plan removed from account

### Change Tariff SO Lifecycle (Payment Plan)

The SO follows the same lifecycle as the standard Change Tariff domain — see [ccs-paym-tariff-change.md](ccs-paym-tariff-change.md) for the full state model.

---

## 5. Domain Interaction Flow (Conceptual)

### Add DR/BDG Payment Plan

```
DR or BDG payment plan added to account
        |
        v
For each subscription on the account:
        |
        v
Change Tariff SO created
        |
        v
Get Offer: retrieve current CCS state
        |
        v
Post Offer: move subscription to SBK tariff + SBK Permitted Data
        |
        v
Credit-Limits: set SB to zero (called immediately after Post Offer)
        |
        v
Change Tariff SO: Completed
Subscription state: Service Break
```

### Remove DR/BDG Payment Plan

```
DR or BDG payment plan removed from account
        |
        v
For each subscription on the account:
        |
        v
Change Tariff SO created
        |
        v
Get Offer: retrieve current CCS state (SBK tariff)
        |
        v
Post Offer: restore original tariff + original Permitted Data bundle
        |
        v
Credit-Limits: restore original SB/HUL product value
  (called immediately after Post Offer)
        |
        v
Change Tariff SO: Completed
Subscription state: Normal
```

### Change DR/BDG ↔ DRL

```
Payment plan change
        |
        +-- [DR/BDG → DRL]:
        |     Change Tariff SO to restore original products
        |     (same as Remove DR/BDG flow)
        |
        +-- [DRL → DR/BDG]:
              Change Tariff SO to move to service-break
              (same as Add DR/BDG flow)
```

### Treatment Bar During Payment Plan Setup

```
DR or DRL payment plan being set up
        |
        v
Treatment bar may be applied to the subscription
        |
        v
Get Offer: retrieve current CCS offer state
        |
        v
Post Offer: create treatment bar offer resource
        |
        v
Barring SO: Completed
```

---

## 6. Domain Decision Rules

### Plan Addition

- WHEN a DR or BDG plan is added, the system raises a Change Tariff SO for each subscription to move to the SBK tariff, SBK data bundle, and zero SB.
- WHEN a DRL plan is added, no tariff change is required — subscriptions retain their original products.
- WHEN a DR or DRL plan is added, a treatment bar may be applied as part of the setup process.

### Plan Removal

- WHEN a DR or BDG plan is removed, the system raises a Change Tariff SO for each subscription to restore the original tariff, original data bundle, and original SB/HUL product.
- WHEN a DRL plan is removed, no tariff change is required — subscriptions already have their original products.

### Plan Change (DR/BDG ↔ DRL)

- WHEN an account moves from DR/BDG to DRL, each subscription is restored to its original products (same as plan removal).
- WHEN an account moves from DRL to DR/BDG, each subscription is moved to service-break (same as plan addition).
- WHEN a plan changes between DR and BDG (both service-break types), no Change Tariff SO is raised — subscriptions are already on the SBK tariff.

### CCS Provisioning

- WHEN a Change Tariff SO is raised due to a payment plan change, it uses the same Get Offer → Post Offer → Credit-Limits flow as a standard tariff change.
- Credit-limits is called immediately after Post Offer — unlike OCS, there is no wait for the next bill cycle start.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| Get Offer or Post Offer fails during plan addition | Change Tariff SO transitions to Cancelled — subscription remains on original products |
| Credit-Limits update fails after Post Offer | Change Tariff SO transitions to Cancelled — tariff may have changed but SB not zeroed |
| Get Offer or Post Offer fails during plan removal | Change Tariff SO transitions to Cancelled — subscription remains on SBK tariff |
| Treatment bar application fails during plan setup | Barring SO transitions to Failed — payment plan setup may be incomplete |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Payment Plan | Arrangement for managing customer debt — DR, BDG, or DRL |
| Debt Recovery (DR) | Payment plan that requires subscriptions to move to service-break tariff |
| Budget Payment Plan (BDG) | Payment plan with identical subscription impact to DR |
| Debt Recovery Lite (DRL) | Payment plan that preserves original subscription products |
| Service-Break (SBK) Tariff | Restricted tariff applied during active DR/BDG plan — limited services |
| SBK Permitted Data | Restricted data bundle associated with the SBK tariff |
| Zero Safety Buffer | SB value set to zero during service-break — no spending above allowance |
| Original Products | Pre-plan tariff, data bundle, and SB/HUL product stored for restoration |
| Change Tariff SO | Service Order reused from the tariff change domain — handles payment plan provisioning |
