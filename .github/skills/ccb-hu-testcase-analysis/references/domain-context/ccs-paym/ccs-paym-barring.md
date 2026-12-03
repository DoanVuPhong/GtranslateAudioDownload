# Domain Context — CCS PAYM Barring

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

CCS PAYM Barring is the domain responsible for applying and removing service restrictions (treatment bars) on Pay Monthly subscriptions within the Convergent Charging System (CCS).

A treatment bar restricts specific services (voice, data, SMS) when triggered by business rules such as debt management or policy enforcement. The domain manages dual-system provisioning: CCS receives the bar as an offer resource, and Netcracker applies the corresponding network-level class 9 barring. Both systems must be updated for the bar to be fully effective.

---

## 2. Core Domain Concepts

### Key Systems

| System | Role |
|--------|------|
| CARE | Customer management portal — CSR initiates barring actions |
| HUBVB | Orchestration engine — manages Barring SO lifecycle and sequences CCS and NC operations |
| CCS (Matrixx) | Convergent Charging System — records treatment bar as an offer resource |
| Netcracker (NC) | Network management — applies class 9 barring at network level for CCS subscriptions |
| Billing-Partner API | CCS-facing interface — Get Offer and Post Offer operations for bar management |

### Treatment Bar in CCS

| Attribute | Value |
|-----------|-------|
| Catalogue Item ID | `paym_bar` |
| Catalogue Item Type | `paym_bar_treatment` |
| Resource Type | Offer |

A treatment bar is represented in CCS as an offer resource. Adding a bar creates a new offer with the treatment bar catalogue item. Removing a bar cancels the existing Active offer.

### Barring Reference Data

The system maintains a Barring Reference Table that maps each bar type to:

| Column | Purpose |
|--------|---------|
| Bar Type | Identifier for the specific restriction (e.g., outgoing calls, international roaming) |
| NC Bar Class 9 Code | Netcracker class 9 code applied at network level |
| CCS Treatment Bar Code | CCS-specific bar code sent in the offer resource |
| Apply To System | Which systems receive the barring instruction (CCS, NC, or both) |

Two additional columns exist for CCS PAYM subscriptions that extend the legacy OCS barring reference data.

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| A subscription can have at most one Active treatment bar in CCS at any time | Adding a bar when one already exists is rejected |
| CCS barring and NC class 9 barring both apply for CCS PAYM subscriptions | Network-level restrictions must match charging-system restrictions |
| Barring is not available for Hybrid (co-existence) subscriptions via the barring wizard | The CARE barring wizard is hidden when the subscription is in co-existence state |
| Removing a non-existent bar is not an error | If the bar's resourceId does not exist in Active state, the system logs the condition but does not fail the operation |
| Treatment bar uses the Offer resource type in CCS | Bars are not bundles — they follow the Get Offer / Post Offer pattern |

---

## 4. Domain State Model

### Barring SO Lifecycle

| State | Description |
|-------|-------------|
| Created | SO exists; barring provisioning not started |
| In Progress | CCS and NC barring operations underway |
| Completed | Both CCS and NC barring operations successful |
| Failed | CCS or NC barring operation failed — terminal state |

**State transitions:**
- Created → In Progress: processing begins
- In Progress → Completed: both CCS offer change and NC class 9 barring succeed
- In Progress → Failed: CCS or NC operation fails

### CCS Treatment Bar State

| State | Description |
|-------|-------------|
| Not Present | No treatment bar exists on the subscription in CCS |
| Active | Treatment bar offer resource exists and is in effect |

**Transitions:**
- Not Present → Active: Add Bar operation creates treatment bar offer
- Active → Not Present: Remove Bar operation cancels treatment bar offer

---

## 5. Domain Interaction Flow (Conceptual)

### Add Treatment Bar

```
Bar request received (Add)
        |
        v
Barring SO created
        |
        v
Get Offer: retrieve current CCS offer state
        |
        +-- [Active treatment bar already exists?]
        |     YES: Operation rejected — cannot add a second bar
        |     NO:  Proceed
        |
        v
Post Offer: create treatment bar offer resource
  - Catalogue Item ID: paym_bar
  - Catalogue Item Type: paym_bar_treatment
  - Bar code from Barring Reference Table
        |
        v
NC class 9 barring applied at network level
        |
        v
Barring SO: Completed
```

### Remove Treatment Bar

```
Bar request received (Remove)
        |
        v
Barring SO created
        |
        v
Get Offer: retrieve current CCS offer state
        |
        +-- [Active treatment bar with matching resourceId exists?]
        |     YES: Proceed with cancellation
        |     NO:  Log condition — not treated as an error
        |           Barring SO: Completed (no-op on CCS side)
        |
        v
Post Offer: cancel treatment bar offer resource
  - Matching resourceId identified and ended
        |
        v
NC class 9 barring removed at network level
        |
        v
Barring SO: Completed
```

---

## 6. Domain Decision Rules

### Add Bar Rules

- WHEN an Add Bar request is received, the domain first queries CCS for existing Active treatment bars.
- WHEN an Active treatment bar already exists, the Add Bar operation is rejected — a subscription cannot have multiple concurrent treatment bars.
- WHEN no Active treatment bar exists, the system creates a new offer resource with the treatment bar catalogue item.

### Remove Bar Rules

- WHEN a Remove Bar request is received, the domain queries CCS for the treatment bar's Active resourceId.
- WHEN the Active resourceId exists, the system cancels the treatment bar offer.
- WHEN the Active resourceId does not exist (bar already removed or never applied), the system does not raise an error — it logs the condition and completes the operation as a no-op for the CCS side.
- NC class 9 barring removal still proceeds regardless of CCS state.

### Provisioning System Rules

- WHEN the subscription is provisioned on CCS, both CCS treatment bar and NC class 9 barring are applied.
- WHEN the subscription is in Hybrid/co-existence state, the CARE barring wizard is not available — barring must be managed through alternative channels.
- WHEN the subscription is provisioned on OCS, legacy barring flow applies — CCS treatment bar is not involved.

### Barring Reference Table Lookup

- WHEN applying a bar, the system looks up the Barring Reference Table to determine the correct CCS Treatment Bar Code and NC Bar Class 9 Code.
- WHEN the reference table entry indicates the bar should apply to CCS, the CCS Get Offer / Post Offer flow is executed.
- WHEN the reference table entry indicates the bar should apply to NC, the NC class 9 barring is applied.
- Most treatment bars apply to both systems for CCS PAYM subscriptions.

---

## 7. Error Conditions (Domain-Level)

| Condition | Business Outcome |
|-----------|-----------------|
| Add Bar requested when Active treatment bar already exists | Operation rejected — no CCS change applied |
| CCS Post Offer fails to create or cancel the treatment bar | Barring SO transitions to Failed |
| NC class 9 barring fails to apply or remove | Barring SO transitions to Failed |
| Barring wizard accessed for Hybrid subscription | Wizard is hidden — operation not available |
| Remove Bar requested but no Active resourceId found in CCS | Logged as informational — operation completes as no-op (not an error) |

---

## 8. Domain Glossary

| Term | Meaning |
|------|---------|
| Treatment Bar | Service restriction applied to a subscription — limits specific service types (voice, data, SMS) |
| Barring SO | Service Order created for adding or removing a treatment bar |
| `paym_bar` | Catalogue Item ID for the CCS treatment bar offer resource |
| `paym_bar_treatment` | Catalogue Item Type for the CCS treatment bar — the discriminating field for bar identification |
| Class 9 Barring | Netcracker network-level barring mechanism applied in parallel with CCS treatment bar |
| Barring Reference Table | Configuration table mapping bar types to CCS and NC codes, with system applicability |
| resourceId | CCS identifier for the Active treatment bar instance on a subscription |
| Get Offer | CCS operation to retrieve current offer state — used to check for existing bars |
| Post Offer | CCS operation to create or cancel offer resources — used to add or remove treatment bars |
| Hybrid Subscription | Subscription in co-existence state between OCS and CCS — barring wizard not available |
