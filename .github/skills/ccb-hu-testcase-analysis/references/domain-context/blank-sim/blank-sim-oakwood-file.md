# Domain Context — Blank SIM Order Changes: Oakwood Order Update File

> **Intent:** This document describes domain behavior and domain rules only.
> It is independent of Jira stories, test design, and verification mechanics.
>
> **Prerequisite:** Read [blank-sim-overview.md](blank-sim-overview.md) for shared concepts, invariants, and scope boundaries before reading this file.

---

## 1. Domain Overview

For online BLANK SIM NEW orders, the Oakwood Order Update file is the mechanism through which the SSN reaches Hansen. Under the new Blank SIM process, receipt of this file (containing the SSN) is the event that triggers creation of the Activate Subscription Service Order — the step that provisions the subscription on Netcracker.

Two behavioral changes apply to the Oakwood Order Update file processing for BLANK SIM orders:

1. **Activation SO trigger** — the Activate Subscription Service Order is not created during OWS synchronous processing. It is created when the Oakwood Order Update file is received and the SSN is available.
2. **MPN ignore rule** — the MPN that may be present in the Oakwood Order Update file is ignored by Hansen. The MPN used for provisioning is the one from the Create Order request or from NC Soft Reserve — the same MPN that was already sent to Oakwood in the Confirm request.

These two changes together ensure that:
- Activation always occurs with a definitive SSN (not a placeholder).
- The MPN used for NC provisioning is consistent with the MPN already communicated to Oakwood at Confirm time.

This applies to all online/telesales/Care (CSA) channel NEW orders and to Pre/Back-Order NEW orders. Instore NEW orders are not affected (no Oakwood Order Update file involvement; all data is present in the Create Order request).

---

## 2. Core Domain Concepts

| Concept | Description |
|---------|-------------|
| Oakwood Order Update File | A file-based delivery mechanism from Oakwood to Hansen. For BLANK SIM online NEW orders, this file carries the SSN for the order. The file may also carry an MPN field, but that field is ignored by Hansen for BLANK SIM orders. |
| SSN from Oakwood File | The SIM Serial Number contained in the Oakwood Order Update file. For online BLANK SIM NEW orders, this is the mandatory data point that unlocks Activation SO creation. |
| MPN Ignore Rule | The rule by which Hansen discards any MPN field present in the Oakwood Order Update file for BLANK SIM online orders. Hansen uses only the MPN from the original Create Order request or the MPN obtained via NC Soft Reserve. |
| Activation SO Creation on File Receipt | For online BLANK SIM NEW orders, the Activate Subscription Service Order is created by Hansen when the Oakwood Order Update file is processed — if and only if the Activation SO has not already been created. |
| Activation Awaited State | The state of an online BLANK SIM NEW order while both the MPN and SSN conditions have not yet both been satisfied. The order is held in this state until the Oakwood Order Update file arrives with the SSN. |
| Pre/Back-Order Activation Timing | For Pre/Back-Order NEW BLANK SIM orders, the Oakwood Order Update file still delivers the SSN, and the Activation SO is still deferred to file receipt. The difference is that NC Soft Reserve (if applicable) occurs at order resume rather than at initial order creation. |

---

## 3. Domain Invariants

| Invariant | Explanation |
|-----------|-------------|
| The Activate Subscription SO for online BLANK SIM NEW orders is created exactly once | The file processing checks whether the Activation SO already exists before creating a new one; de-duplication is required |
| The MPN in the Oakwood Order Update file is never used for BLANK SIM online orders | The provisioning MPN always originates from the Create Order request or NC Soft Reserve; the file's MPN field is discarded |
| The SSN from the Oakwood Order Update file is the only source of SSN for online BLANK SIM orders | SSN is not present in the Create Order request for online channels; the Oakwood file is the sole SSN source |
| The Oakwood Confirm request always precedes the Oakwood Order Update file | Hansen submits the Confirm (containing the MPN) before Oakwood dispatches the SIM and returns the Order Update file; the two are part of the same order lifecycle |
| Instore NEW orders are not affected by Oakwood Order Update file changes | Instore orders carry SSN in the Create Order request; no Oakwood file involvement applies |
| UPGRADE orders are not affected by Oakwood Order Update file changes | UPGRADE order processing is unchanged for all channels and SIM configurations |

---

## 4. Domain State Model

### Activation SO Creation on Oakwood File Receipt — Outcome Table

| File Event | Condition | Outcome |
|-----------|-----------|---------|
| Oakwood Order Update file received | Activation SO not yet created; SSN present in file | Activation SO created using SSN from file and MPN from order or NC Soft Reserve |
| Oakwood Order Update file received | Activation SO already exists | No new Activation SO created; de-duplication prevents duplicate processing |
| Oakwood Order Update file contains MPN field | Any condition | MPN from file discarded; Hansen-held MPN used |
| Oakwood Order Update file received; SSN absent from file | Any condition | Activation SO conditions not satisfied; subscription remains in Activation Awaited state |
| Oakwood Order Update file received; Pre/Back-Order NEW, MPN not present in order | MPN assignment condition satisfied at order resume (NC Soft Reserve completed) | Activation SO created using SSN from file and reserved MPN |

---

## 5. Domain Interaction Flow (Conceptual)

### Conditions Required for Activation SO Creation

| Condition | Source | Notes |
|-----------|--------|-------|
| MPN available | Create Order request (SalesHub) or NC Soft Reserve | For Pre/Back-Order without MPN, soft reserve must complete first (at order resume) |
| SSN available | Oakwood Order Update file | The file triggers the check; only the SSN from the file is used |
| Activation SO not yet created | Internal state check | Prevents duplicate Activation SOs |

### State Progression

```
Online BLANK SIM NEW Order created (MPN held; SSN not yet available)
       │
       └── [SSN condition not satisfied — Activation Awaited]
               │
               Oakwood Order Update file received
               │
               ├── [Activation SO already exists] → no action
               │
               └── [Activation SO not yet created]
                       ├── SSN extracted from file
                       ├── MPN from file: discarded
                       └── [MPN available from order or reserve]
                               Both MPN and SSN conditions satisfied
                               └── Activation SO created
```

---

## 6. Domain Decision Rules

| Condition | Rule |
|-----------|------|
| Oakwood file received; BLANK SIM online NEW; Activation SO not yet created; SSN in file | Activation SO created using SSN from file + MPN from order or reserve |
| Oakwood file received; Activation SO already exists | No action; no duplicate SO created |
| Oakwood file contains MPN field | MPN from file is discarded regardless of value |
| Oakwood file received; Pre/Back-Order NEW; MPN absent; NC Soft Reserve not yet completed | Activation SO creation deferred; both MPN and SSN conditions must be satisfied first |
| Oakwood file received; Pre/Back-Order NEW; MPN absent; NC Soft Reserve complete | Both conditions satisfied; Activation SO created using SSN from file + reserved MPN |
| UPGRADE order; Oakwood file received | Existing processing applies; new trigger logic does not apply |
| Instore order; SSN in Create Order request | Existing processing applies; Oakwood file not involved |

---

## 7. Error Conditions

| Condition | Outcome |
|-----------|---------|
| Oakwood Order Update file not received | Activate Subscription SO is not created; subscription remains in Activation Awaited state indefinitely |
| Oakwood Order Update file received; SSN absent | SSN condition is not satisfied; Activation SO is not created |
| Activation SO creation attempted but MPN not yet available | Both conditions must be satisfied before Activation SO is created; order remains in Activation Awaited state |

---

## 8. Glossary

| Term | Meaning |
|------|---------|
| Oakwood Order Update File | File sent by Oakwood to Hansen containing the SSN for an online SIM order; triggers Activation SO creation for BLANK SIM NEW orders |
| SSN | SIM Serial Number; the physical SIM identifier delivered by the Oakwood Order Update file for online orders |
| MPN Ignore Rule | The rule that causes Hansen to discard any MPN present in the Oakwood Order Update file for BLANK SIM online orders |
| Activation SO | Activate Subscription Service Order; the internal domain object that triggers subscription provisioning on Netcracker |
| Activation Awaited | The state of an online BLANK SIM NEW order while it is waiting for the Oakwood Order Update file to provide the SSN |
| Pre/Back-Order Resume | The point at which a Pre/Back-Order restarts processing after stock becomes available; NC Soft Reserve (if applicable) occurs at this point before the Oakwood Confirm is submitted |
| Provisioning MPN | The MPN used by Hansen for NC provisioning; always originates from the Create Order request or NC Soft Reserve; the Oakwood file MPN is not the provisioning MPN |
