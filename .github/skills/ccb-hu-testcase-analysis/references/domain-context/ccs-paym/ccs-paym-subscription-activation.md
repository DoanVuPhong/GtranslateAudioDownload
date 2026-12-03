# Domain Context — CCS PAYM Subscription Activation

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

CCS PAYM Subscription Activation is the domain responsible for creating new Pay Monthly subscriptions on the Convergent Charging System (CCS) and provisioning the associated network services.

The domain manages three key operations: CCS account creation, Netcracker service provisioning, and error recovery. A new CCS PAYM subscription requires an account to exist in CCS before the subscription is created. The domain also handles multi-step error recovery for partial-success responses and an asynchronous retry mechanism for failed activations.

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| OWS | Ordering Web Services — entry point for new orders from sales channels |
| HUBVB | Orchestration engine — manages activation lifecycle, CCS account creation, and error recovery |
| CCS (Matrixx) | Convergent Charging System — creates accounts and subscriptions, manages initial wallet and credit limits |
| Netcracker (NC) | Network management — provisions the service with CCS-specific attributes |
| Billing-Partner API | CCS-facing interface — account creation, subscription creation, wallet initialization, and credit limits operations |
| Offer Manager (OM) | Product configuration — provides tariff and bundle definitions |

### CCS Account Identity

| Attribute | Format | Description |
|-----------|--------|-------------|
| accountId | TMAC\<HMbrID\> | CCS account identifier — prefix TMAC followed by the HUB Member ID |
| subscriptionId | TMSN\<OriginalDiscountGroupCode\> | CCS subscription identifier — prefix TMSN followed by the original discount group code |

### Account Creation Mode

| Condition | Behavior |
|-----------|----------|
| New customer (no existing CCS account) | Both account and subscription are created |
| Existing customer (CCS account exists) | Only subscription is added to existing account |

### Safety Buffer and High Usage Limit

| Attribute | Source | Rule |
|-----------|--------|------|
| Safety Buffer (SB) | Order data | Mandatory — if not present in the order, use Consumption Limit Ceiling as default |
| High Usage Limit (HUL) | Order data | Mandatory — if not present in the order, use Consumption Limit Ceiling as default |

Both SB and HUL are set during activation and cannot be omitted. The Consumption Limit Ceiling acts as the fallback value when the order does not specify SB or HUL explicitly.

### Billing Cycle Attributes (PayMonthly Only)

| Attribute | Description |
|-----------|-------------|
| billingCycleId | Cycle type identifier — 200 (Monthly) for PAYM |
| billingDateOffset | Day of month offset for billing cycle alignment |

These attributes are only included in the account creation request for PayMonthly subscriptions. They are not applicable to other subscription types.

### Netcracker Service Provisioning (CCS-Specific)

Netcracker receives provisioning system indicators that distinguish CCS subscriptions from OCS subscriptions at the network level:

- CCS PAYM subscriptions are identified by a CCS-specific provisioning system indicator (distinct from OCS subscriptions).
- A new charging system identifier is set for CCS subscriptions — this parameter does not exist for OCS provisioning.

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| CCS account must exist before subscription creation | A subscription cannot be created without a parent account in CCS |
| Safety Buffer and High Usage Limit are both mandatory in activation | If not in the order, the Consumption Limit Ceiling default is used |
| Billing cycle attributes are only included for PayMonthly | Other subscription types do not include billing cycle configuration in the account creation |
| New customers require both account and subscription creation; existing customers require subscription only | The system determines the creation mode based on whether the customer already has a CCS account |
| Account Holder ID (TMAH format) is not sent to Netcracker | NC continues to receive the OCS Customer Key format |
| CCS subscriptions are identified by a distinct provisioning system indicator at network level | Distinct from OCS subscriptions |
| A new charging system identifier is set for CCS subscriptions in NC | Does not exist for OCS subscription provisioning |

---

## 4. Domain State Model

### Activation Lifecycle

| State | Description |
|-------|-------------|
| Order Received | New order received via OWS — activation processing not started |
| Account Creation | CCS createAccount request in progress (if new customer) |
| Subscription Creation | CCS createSubscription request in progress |
| Wallet Initialization | Wallet state retrieved and credit limits configured |
| NC Provisioning | Netcracker createService request in progress |
| Activated | All CCS and NC operations complete — subscription active |
| Activation Failed | One or more operations failed — enters retry logic |
| Retry In Progress | Asynchronous retry attempting to complete failed operations |

**State transitions:**
- Order Received → Account Creation: new customer (no existing CCS account)
- Order Received → Subscription Creation: existing customer (CCS account already exists)
- Account Creation → Subscription Creation: account created successfully
- Subscription Creation → Wallet Initialization: subscription created in CCS
- Wallet Initialization → NC Provisioning: wallet and credit limits set
- NC Provisioning → Activated: all operations complete
- Any step → Activation Failed: operation fails
- Activation Failed → Retry In Progress: asynchronous retry triggered
- Retry In Progress → Activated: retry succeeds
- Retry In Progress → Activation Failed: retry exhausted

### Retry Schedule (Asynchronous)

| Attempt | Delay |
|---------|-------|
| 1 | 2 minutes |
| 2 | 10 minutes |
| 3 | 1 hour |
| 4 | 2 hours |
| 5–10 | 24 hours each |

After all retry attempts are exhausted, the activation remains in failed state. A daily automated process attempts to activate any remaining failed subscriptions.

---

## 5. Domain Interaction Flow (Conceptual)

### New Subscription Activation

```
Order received (OWS)
        |
        v
Provisioning system determination
        |
        +-- [CCS PAYM?]
        |     NO:  Legacy OCS flow
        |     YES: Proceed with CCS activation
        |
        v
        +-- [New customer?]
        |     YES: Account and subscription creation
        |           - Account ID: TMAC<HMbrID>
        |           - Subscription ID: TMSN<OriginalDiscountGroupCode>
        |           - SB and HUL from order (or Consumption Limit Ceiling default)
        |           - Billing cycle configuration (PayMonthly only)
        |
        |     NO:  Subscription creation only
        |           - Account already exists — subscription added to existing account
        |
        v
Subscription created in CCS
        |
        v
Wallet initialization
  - Initial wallet state retrieved
  - SB and HUL credit limits set
        |
        v
NC service provisioning
  - Service created in Netcracker
  - CCS provisioning system indicators set
  - Customer identity: OCS Customer Key (not Account Holder ID)
        |
        v
Subscription Activated
```

### Error Recovery (Partial Success)

```
CCS operation returns partial success
        |
        v
System evaluates which sub-operations failed
        |
        +-- [Subscription creation failed?]
        |     Retry subscription creation only
        |     (Account was already created — do not recreate)
        |
        +-- [Wallet or credit limit setup failed?]
        |     Retry credit limits operation directly
        |     (Bypass the full account creation flow)
        |
        +-- [Other sub-operation failed?]
              Retry full account creation request unchanged
        |
        v
Asynchronous retry schedule begins if initial retry fails
  2m → 10m → 1h → 2h → 24h × 6
        |
        v
Daily automated process catches any remaining failures
```

---

## 6. Domain Decision Rules

### Account Creation

- WHEN the customer is new (no existing CCS account), both account and subscription are created.
- WHEN the customer already has a CCS account, only the subscription is added to the existing account.
- WHEN the order does not include Safety Buffer value, the system uses the Consumption Limit Ceiling as the default.
- WHEN the order does not include High Usage Limit value, the system uses the Consumption Limit Ceiling as the default.
- WHEN the subscription is PayMonthly, billing cycle configuration (cycle type and day offset) is included in the account creation.
- WHEN the subscription is not PayMonthly, billing cycle attributes are omitted.

### NC Service Provisioning

- WHEN the subscription is CCS PAYM, CCS-specific provisioning system indicators are set in the Netcracker service creation.
- WHEN the subscription is OCS PAYM, OCS-specific provisioning system indicators are set instead.
- WHEN the subscription is CCS PAYM, a new charging system identifier is included — this does not exist for OCS.
- The customer identity in the NC request uses the OCS Customer Key — the CCS Account Holder ID (TMAH format) is never sent to NC.

### Partial Success Error Recovery

- WHEN a partial success is returned and the failed sub-operation indicates subscription creation failure, the retry creates only the subscription (account already exists).
- WHEN a partial success is returned and the failed sub-operation indicates wallet or credit limit failure, the retry invokes the credit limits operation directly instead of the full account creation flow.
- WHEN a partial success is returned with other failure codes, the retry sends the full account creation request unchanged.

### Retry Logic

- WHEN an activation fails, the asynchronous retry schedule begins: 2 minutes, 10 minutes, 1 hour, 2 hours, then 24 hours for up to 6 additional attempts.
- WHEN all retry attempts are exhausted, the activation remains in failed state.
- A daily automated process runs at 22:30 and attempts to activate any subscriptions still in failed state.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| CCS account creation fails (new customer) | Account not created — activation cannot proceed; enters retry |
| CCS subscription creation fails (partial success) | Retry subscription creation only — account already exists |
| CCS wallet or credit limit setup fails (partial success) | Retry credit limits operation directly |
| NC service creation fails | Subscription exists in CCS but not provisioned on network — enters retry |
| All retry attempts exhausted | Activation remains in failed state — daily automated process attempts recovery |
| SB or HUL not in order and no Consumption Limit Ceiling available | Activation fails — mandatory values missing |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Account Creation | CCS operation that creates a new account and/or subscription — mode depends on whether the customer is new or existing |
| Account ID | CCS account identifier — format TMAC\<HMbrID\> |
| Subscription ID | CCS subscription identifier — format TMSN\<OriginalDiscountGroupCode\> |
| Account Holder ID | CCS-specific identity format TMAH\<RootBUID\> — not sent to Netcracker |
| OCS Customer Key | Legacy customer identifier format — continues to be used in NC requests |
| Consumption Limit Ceiling | Default value used for SB and HUL when the order does not specify them |
| Safety Buffer (SB) | Monetary allowance — customer spend limit during the billing cycle |
| High Usage Limit (HUL) | Monetary threshold — maximum spend before service restriction |
| Provisioning System Indicator | Network-level attribute in NC that identifies whether a subscription is on CCS or OCS |
| Charging System Identifier | New NC attribute for CCS subscriptions — does not exist for OCS provisioning |
| Partial Success Response | CCS response indicating some sub-operations succeeded and others failed — triggers targeted retry |
| Daily Automated Process | Scheduled daily process that attempts to activate subscriptions remaining in failed state |
| Asynchronous Retry | Graduated retry schedule for failed activations: 2m → 10m → 1h → 2h → 24h × 6 |
