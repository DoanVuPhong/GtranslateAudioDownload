# Domain Context — Credit Check (TransUnion)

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

Credit Check is the domain responsible for assessing the creditworthiness of customers submitting new or upgrade orders through the Tesco Mobile ordering system. When an order is submitted with a credit check requested, the system contacts an external credit check provider, receives a decision, and uses that decision to determine whether the order proceeds, is declined, or is referred for manual handling.

The domain supports two credit check providers — Equifax (existing) and TransUnion (new). The active provider is governed by a system-level configuration switch. Both providers are integrated through the same order processing flow, but TransUnion introduces additional behavior: a second credit check call made after order completion or cancellation (the Reprocess request), which has no Equifax equivalent.

TransUnion authentication is token-based. A short-lived token must be obtained from the TransUnion Token Server before each API call. Tokens may be reused if still valid; a new token is requested only when the current one has expired.

The domain covers:
- Provider selection and configuration
- Token lifecycle management
- Application credit check request and decision outcome processing
- Reprocess request after order completion or cancellation (TransUnion only)
- Customer data mapping from order data to the provider's required format
- Credit check decision integration into the order flow
- Order validation bypass rules specific to the TransUnion provider

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| OWS | Ordering Web Services — entry point for new and upgrade orders; carries the credit check request flag |
| HUBVB | Orchestration engine — manages order processing, provider selection, token acquisition, and credit check integration |
| TransUnion Token Server | External authentication service — issues short-lived tokens required for Decision Engine calls |
| TransUnion Decision Engine | External credit check service — receives Application and Reprocess requests; returns credit decisions |
| Equifax | Existing external credit check provider — behavior unchanged |
| Credit Check Provider Configuration | System-level property that controls which provider handles all credit checks |
| Credit Check Data Mapping | Reference data table that defines how order data fields are transformed into the provider's request format |

### Credit Check Providers

| Provider | Status | Supports Application | Supports Reprocess |
|----------|--------|---------------------|-------------------|
| Equifax | Existing | Yes | No |
| TransUnion | New | Yes | Yes (after order completion or cancellation) |

### Request Types (TransUnion)

| Request Type | When Issued | Purpose |
|-------------|-------------|---------|
| Application | During order processing — at the same stage as the Equifax credit check | Obtain a credit decision to determine order outcome |
| Reprocess | After order completes or is cancelled | Inform the provider of the final order outcome — creates a record only; no decision outcome is processed |

### Credit Check Decision Outcomes (Application)

| Outcome | Description |
|---------|-------------|
| Accept | Credit check passed — order proceeds |
| Decline | Credit check failed — order rejected |
| Refer | Credit check requires manual review — order referred for handling |

The three outcomes are processed in the same way as Equifax outcomes — no behavioral difference between providers for the Application decision.

### Data Mapping Types

The Credit Check Data Mapping configuration governs how order data is transformed into the credit check provider's request format. Four transformation types exist:

| Mapping Type | Description |
|-------------|-------------|
| Simple | Source value passed to the provider unchanged |
| Enumeration | Source value converted to a different value for the provider |
| Complex | Value derived according to a specific derivation rule encoded in the configuration |
| Default | A fixed default value is placed in the provider request regardless of source data |

Each mapping entry specifies which request type it applies to: Application only, Reprocess only, or both.

### Address Sources

For customer address data, three sources exist depending on customer type and data format:

| Source | Condition |
|--------|-----------|
| Existing customer address | Customer already known to the system — address retrieved from stored records |
| New customer — coarse format | New customer address in simplified form within the order request |
| New customer — granular format | New customer address in detailed form within the order request |

Billing Address, Previous Address, and Delivery Address are each resolved from one of these three sources.

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| The credit check provider is fixed for the lifetime of an order | The provider is determined when the order is first submitted; it cannot change even if the system configuration changes before the order completes |
| A valid token must be obtained before any TransUnion call | TransUnion authentication is mandatory — no API call is made without a current, valid token |
| A token may be reused across Application and Reprocess calls | If the token obtained for the Application call has not expired when Reprocess is triggered, the same token is used |
| The Reprocess request is only issued for orders that performed a TransUnion Application credit check | Orders processed under Equifax do not trigger a Reprocess call; orders that did not request a credit check do not trigger Reprocess |
| Reprocess does not produce a credit decision | The Reprocess response creates an event record only — it does not trigger any order flow action, acceptance, rejection, or referral |
| The Application credit decision is stored with the order event | Decision outcome, score, and descriptive code are persisted against the order regardless of the decision outcome |
| A defined set of order validation checks is bypassed when TransUnion is the active provider | The bypassed checks are fixed and apply to both new and upgrade orders; the same checks remain active when Equifax is the provider |
| Delivery Address does not include a post office box | Post office box is excluded from the address data sent in the provider request for the Delivery Address field |
| Credit check data mapping is configuration-driven | The transformation from order data to provider request format is fully determined by the Credit Check Data Mapping reference table |

---

## 4. Domain State Model

### Order Credit Check Lifecycle

| State | Description |
|-------|-------------|
| Credit Check Not Requested | Order submitted without a credit check request — provider not contacted |
| Token Acquisition | System obtains or validates a current token from the provider's authentication service |
| Application Pending | Application credit check request submitted — awaiting decision |
| Application Complete | Application decision received: Accept, Decline, or Refer |
| Order Processing | Order proceeds based on Application decision (same flow as Equifax) |
| Order Terminal | Order reaches a terminal state — completed or cancelled |
| Reprocess Pending | Reprocess request submitted to the provider after order reaches terminal state (TransUnion only) |
| Reprocess Complete | Reprocess response received — event record created; no further order action |

**State transitions:**
- Credit Check Not Requested: order bypasses credit check flow entirely
- Token Acquisition → Application Pending: valid token obtained; Application request submitted
- Application Pending → Application Complete: provider returns a decision
- Application Complete → Order Processing: Declined → order rejected; Refer → manual handling; Accept → order proceeds
- Order Processing → Order Terminal: order completes or is cancelled
- Order Terminal → Reprocess Pending: TransUnion provider and Reprocess condition met; request submitted
- Reprocess Pending → Reprocess Complete: Reprocess response received and recorded

### Token State

| State | Description |
|-------|-------------|
| No Token | No token exists or no prior token was obtained |
| Valid | Token obtained and within its validity period |
| Expired | Token validity period has passed |

**Transitions:**
- No Token / Expired → Valid: new token requested from Token Server and received
- Valid → Expired: token validity period elapses naturally

---

## 5. Domain Interaction Flow (Conceptual)

### Application Credit Check (TransUnion)

```
Order submitted with credit check requested
        |
        v
Credit Check Provider determined: TransUnion
        |
        v
Token state evaluated
        |
        +-- [Valid token exists?]
        |     YES: Reuse existing token
        |     NO:  New token requested from Token Server
        |
        v
Application request built from Credit Check Data Mapping
  - Mapping entries applicable to Application request selected
  - Customer address resolved from correct source (Existing / New Coarse / New Granular)
        |
        v
Application request submitted to Decision Engine
        |
        v
Decision received: Accept / Decline / Refer
        |
        v
Decision outcome, score, and code stored with order event
        |
        +-- [Accept]  → Order proceeds
        +-- [Decline] → Order rejected
        +-- [Refer]   → Order referred for manual handling
```

### Reprocess Request (TransUnion only)

```
Order reaches terminal state (completed or cancelled)
        |
        v
[TransUnion provider AND Application credit check was performed?]
        |
        NO:  Reprocess not triggered
        YES:
        |
        v
Token state evaluated (same logic as Application)
        |
        v
Reprocess request built from Credit Check Data Mapping
  - Mapping entries applicable to Reprocess request selected
  - Contains same customer/address data as Application plus additional order outcome items
        |
        v
Reprocess request submitted to Decision Engine
        |
        v
Response received → Order Status History event created
  [No order flow action is triggered — Reprocess is informational only]
```

### Provider Selection

```
Order submitted
        |
        v
Credit Check Provider configuration read
        |
        +-- [Equifax]     → Existing Equifax credit check flow (unchanged)
        +-- [TransUnion]  → TransUnion flow (Application + Reprocess)
        |
Provider locked for the lifetime of this order
```

---

## 6. Domain Decision Rules

### Provider Selection

- WHEN an order is submitted with a credit check requested, the system reads the Credit Check Provider configuration at that point in time.
- WHEN the provider is set to TransUnion, the TransUnion credit check flow applies for the entirety of the order — including the Reprocess call.
- WHEN the Credit Check Provider configuration changes after an order has been submitted, the change does not affect that in-flight order. The provider determined at submission remains in effect.

### Token Lifecycle

- WHEN a TransUnion API call is required, the system first evaluates whether a current valid token is available.
- WHEN a valid token exists, it is reused without requesting a new one.
- WHEN no token exists or the token has expired, a new token is requested from the Token Server before the API call proceeds.

### Application Decision Processing

- WHEN the Application response indicates Accept, the order proceeds through the normal acceptance flow.
- WHEN the Application response indicates Decline, the order is rejected.
- WHEN the Application response indicates Refer (including credit referral and fraud referral variants), the order is routed for manual handling.
- WHEN an Application credit check is performed, the decision outcome, score, and descriptive code are stored with the order event regardless of the decision outcome.

### Reprocess Trigger

- WHEN an order that used TransUnion for its Application credit check reaches a completed state, a Reprocess request is issued as the final step of the order completion process.
- WHEN an order that used TransUnion for its Application credit check is cancelled, a Reprocess request is issued as the final step of the cancellation process.
- WHEN an order did not perform a TransUnion Application credit check, no Reprocess request is issued.

### Data Mapping

- WHEN the Application request is built, only mapping entries configured for Application or Both are included.
- WHEN the Reprocess request is built, only mapping entries configured for Reprocess or Both are included.
- WHEN a mapping entry is disabled, it is excluded from the request regardless of its type or request-type configuration.
- WHEN the mapping type is Simple, the source value is passed to the provider unchanged.
- WHEN the mapping type is Enumeration, the source value is converted to the provider-specific equivalent.
- WHEN the mapping type is Complex, the value is derived according to the derivation rule specified in the mapping configuration.
- WHEN the mapping type is Default, a fixed value is placed in the request regardless of source data.

### Order Validation Bypass (TransUnion only)

- WHEN the active credit check provider is TransUnion and a credit check is requested, a defined set of order validation checks is bypassed for both new and upgrade orders.
- WHEN the active credit check provider is Equifax, all standard order validation checks remain in effect.
- The bypassed checks cover: overdue invoice restriction, maximum subscriptions per account, maximum order value, active or recent payment plan restriction, alternate deal risk score comparison, and bond product requirement.

### Address Resolution

- WHEN the customer already exists in the system, the address for the credit check request is retrieved from the stored customer record.
- WHEN the customer is new and the order contains a simplified address format, that format is used.
- WHEN the customer is new and the order contains a detailed address format, that format is used.
- For Delivery Address, post office box information is excluded from the credit check request regardless of address source.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| Token Server is unavailable or returns an error | Token cannot be obtained — credit check cannot proceed; order processing is blocked at the credit check step |
| Application request rejected by the provider due to a client-side data or configuration issue | The system is responsible for resolving the issue — the order cannot proceed until the error is corrected |
| Application request fails due to a provider-side error (server unavailable, timeout, or gateway error) | Handling is governed by the configured behaviour for provider-side errors |
| Application response returns an unrecognised decision value | The decision cannot be classified as Accept, Decline, or Refer — order cannot proceed |
| Reprocess request fails | The failure is recorded — no order flow is affected (order is already in a terminal state) |
| Credit Check Data Mapping is misconfigured or incomplete | The provider request is built incorrectly — the provider may receive incomplete or invalid data |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Credit Check | Assessment of a customer's creditworthiness performed during order processing |
| Credit Check Provider | System-level configuration that determines which external provider handles credit checks: Equifax or TransUnion |
| Application | The primary credit check request sent to TransUnion during order processing — produces a credit decision |
| Reprocess | A follow-up request sent to TransUnion after order completion or cancellation — informational only; no decision produced |
| Decision Engine | TransUnion's external credit assessment service — receives Application and Reprocess requests |
| Token Server | TransUnion's external authentication service — issues short-lived tokens required before each Decision Engine call |
| Token | Short-lived credential issued by the Token Server — must be current and valid for any Decision Engine call |
| Token Reuse | Behaviour where a token obtained for the Application call is used again for the Reprocess call if it has not expired |
| Accept | Credit check decision outcome — order proceeds |
| Decline | Credit check decision outcome — order rejected |
| Refer | Credit check decision outcome — order routed for manual review (includes credit referral and fraud referral variants) |
| Credit Check Data Mapping | Reference data configuration table defining how order data is transformed into the provider request format |
| Mapping Type | Classification of how a data field is transformed: Simple, Enumeration, Complex, or Default |
| Request Type | Scope of a mapping entry — which request the entry applies to: Application only, Reprocess only, or Both |
| Provider Lock | Rule that the credit check provider is fixed at order submission time and cannot change for the duration of that order |
| Order Validation Bypass | The set of order validation checks that are skipped when TransUnion is the active credit check provider |
| Coarse Address | New customer address in simplified form — fewer address components |
| Granular Address | New customer address in detailed form — more address components |
