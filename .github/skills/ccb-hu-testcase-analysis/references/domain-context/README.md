# Domain Context Specification

> **Status:** Stable
> 
> **Audience:** Human authors & GitHub Copilot
> (Other LLM-based agents may use this spec on a best-effort basis.)
> 
> **Purpose:** Define mandatory rules for creating and interpreting domain context files.

This specification defines what a domain context is, what it must contain, and what it must NOT contain.
These rules apply to all domain context content, regardless of feature, team, or release.

---

## 1. Authority & Scope

### 1.1 Authority

This specification is authoritative for **domain-context-specific structure, vocabulary, and scope only**.
For cross-artefact ownership, classification, and workflow checkpoints, defer to:
- `../artefact-taxonomy.md`
- `../../SKILL.md`

If a prompt, suggestion, or prior example conflicts with this spec on domain-context-specific writing rules, **this spec MUST be followed**.

### 1.2 Scope

This spec applies to:
- All files inside `domain-context/`
- All subfolders (e.g. `domain-context/ccs-paym/`, `domain-context/esim/`)
- All newly created domain context files

This spec does **NOT** apply to:
- Requirement Analysis files
- Test cases
- Test Case Skeleton files
- Jira tickets or Confluence documentation

---

## 2. Definition: Domain Context

A domain context document:
- Describes **system behavior and rules**
- Is **independent of testing, Jira, and delivery timelines**
- Remains valid even if no test cases exist, no QA team exists, and no current release exists

> Domain context defines **what the system does**, not how it is tested.

---

## 3. When to Create a Domain Context

**MUST** create only when test cases cannot be written correctly using:
- Existing domain context files
- Requirement Analysis
- Jira description alone

**MUST NOT** create:
- "for completeness"
- "just in case"
- to summarize Jira tickets

> Domain context follows testing pressure, not documentation completeness.

---

## 4. File Structure Rules

### 4.1 Single File vs Folder

| Condition | Required Structure |
|-----------|-------------------|
| One cohesive behavior area, fewer than ~4 interaction surfaces | Single file |
| Multiple independent interaction surfaces | Folder with one file per surface |

**Interaction surface** = a boundary where behavior, lifecycle, or error handling changes (e.g. OWS request, async file, callback API, service order lifecycle).

### 4.2 Naming Rules

All domain context filenames **MUST**:
- Use kebab-case
- Describe a domain concept or lifecycle phase
- Avoid ticket codes, plan codes, or implementation IDs

| ✅ Allowed | ❌ Forbidden |
|-----------|------------|
| `tariff-change.md` | `ip01.md` |
| `dual-run.md` | `pl03.md` |
| `rollback.md` | `rb02.md` |

> Filenames speak domain language, not delivery language.
> Ticket references belong inside the document, never in filenames.

---

## 5. Mandatory Writing Rules (Vocabulary Contract)

### 5.1 You MUST

- Use domain language throughout
- State rules as always-true or condition-based
- Describe **outcomes**, not actions
- Write as if testers, QA, and delivery teams do not exist

### 5.2 You MUST NOT

| Forbidden Content | Reason |
|------------------|--------|
| Jira IDs in body text | Delivery-specific |
| Sprint / wave / SOW / project names | Timeline-specific |
| "After bug fix…" / "Following a defect fix…" | Not a domain rule — state as domain truth |
| Test verbs: verify, check, run, assert | Test concerns |
| Tool names (e.g. HUB, Dynatrace, ReadyAPI) | Implementation detail |
| API endpoint paths inside §5 flow diagrams | Not domain vocabulary |
| Payload field names: `serviceRef`, `mobilePhoneNumber` | Too low-level |

---

## 6. Document Structure

> Section numbering aligns with the full template. Optional sections (§4, §5, §8) are omitted when not applicable.

### Mandatory Sections (always required)

| Section | Content |
|---------|---------|
| **§1 Overview** | What this domain/phase is and why it exists; links to related files |
| **§2 Core Domain Concepts** | Named concepts with definitions; no APIs, no tools, no field names |
| **§3 Domain Invariants** | Rules that are always true, regardless of scenario or timing |
| **§6 Decision Rules** | IF / WHEN / THEN business logic |
| **§7 Error Conditions** | Domain-level outcomes; not log entries or HTTP codes |

### Optional Sections (only when the domain requires them)

| Section | When to include |
|---------|----------------|
| **§4 Domain State Model** | When lifecycle states and transitions are central to the domain |
| **§5 Interaction Flow** | When abstract flow order matters; never step-by-step instructions |
| **§8 Glossary** | Only when new terms not previously defined are introduced |

> Do NOT force all sections if they add no clarity.

---

## 7. Separation of Concerns

Cross-artefact responsibilities are defined in `../artefact-taxonomy.md`.

For Domain Context specifically, the practical boundary is:
- do describe what the system does
- do not explain test coverage
- do not list test scenarios
- do not describe verification steps

---

## 8. Research Rules (Bounded, Not Exhaustive)

Goal: gather enough information to state invariant domain rules without guessing.

**Stop condition:**
> Stop research as soon as all domain decision rules can be stated without referring back to Jira.

**MUST NOT:**
- Read all stories for completeness
- Chase hypothetical edge cases not supported by domain evidence
- Predict future behavior or hypothetical extensions

> Domain context exists to define rules, not history.

---

## 9. Copilot Usage Rules

### 9.1 Prompt Requirement

All prompts that create or modify domain context **MUST** reference this spec explicitly.

**Required prompt pattern:**
```
Create domain context following the Domain Context Specification
in domain-context/README.md.
Do not introduce test terminology, Jira identifiers, or implementation details.
```

### 9.2 Context Loading

To maximize correctness:
- Open this file before prompting Copilot, **or**
- Explicitly reference it in the prompt

> Copilot does **not** auto-load rules without prompt activation.

---

## 10. Post-Creation Audit (Required)

Two-pass audit after every file is created or significantly modified:

**Pass 1 — Structural Audit**
- Does the file define domain rules only?
- Is scope confined to one domain or phase?
- Do any test steps or execution instructions leak in?

**Pass 2 — Language Audit**
- Remove all prohibited terms (§5.2)
- Normalize vocabulary to domain language
- Report: violations fixed + known gaps

> Known gaps = content intentionally undocumented because the source story was not read. Always document gaps explicitly.

---

## 11. Definition of Done

A domain context is complete when:
- A tester can design test cases without re-reading Jira
- All behavior rules can be stated without referencing tools or delivery artifacts
- The document remains valid even if testing is removed entirely
- A reviewer can validate correctness without inspecting test cases

---

## 12. Core Principle

> Domain context defines reality.
> Testing adapts to it — never the other way around.

---

## Files in This Folder

> This table is a navigation index only. It does not define domain boundaries.

| Domain | Structure | Entry Point |
|--------|-----------|-------------|
| Ordering (OWS, general) | Single file | [ordering.md](ordering.md) |
| Blank SIM Order Changes | Folder | [blank-sim/README.md](blank-sim/README.md) |
| eSIM Discovery Services | Folder | [esim/README.md](esim/README.md) |
| Real Digital SIM Distribution | Folder | [real-digital/README.md](real-digital/README.md) |
| Hybrid | Folder | [hybrid/README.md](hybrid/README.md) |
| CCS PAYM | Folder | [ccs-paym/README.md](ccs-paym/README.md) |
| CCS PAYM Migration | Folder | [ccs-paym-migration/README.md](ccs-paym-migration/README.md) |
| CCS Essentials | Folder | [ccs-essentials/README.md](ccs-essentials/README.md) |
| CCS EDR | Folder | [ccs-edr/README.md](ccs-edr/README.md) |
| Credit Check / TransUnion | Single file | [credit-check-transunion.md](credit-check-transunion.md) |
| Care IVR PCI | Single file | [care-ivr-pci.md](care-ivr-pci.md) |
