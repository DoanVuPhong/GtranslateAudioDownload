# Spec File Template

Use this template when generating `ccb-hu-tm-specs/ia/<EPIC>/<REQ-ID>/spec.md` files.

Replace all `<placeholder>` values with actual content from the IA document and gap analysis.

---

```markdown
# <REQ-ID>: <Title>

## Requirement
- **ID**: <REQ-ID>
- **Original ID**: <document's own ID, e.g. CR-1.1, or "N/A">
- **Source**: <document name>, Section <X.Y>, Page <N>
- **Type**: <Functional | Non-Functional | Configuration | Data Migration | Integration | UI/UX>
- **Priority**: <Critical | High | Medium | Low>
- **Estimated Effort**: <from document, or "Not specified">

## Description

<Full requirement text copied verbatim from the source document. Include all relevant context, business rules, and constraints mentioned in the source section.>

## Acceptance Criteria

<Write each criterion using EARS format (see verify-requirements skill)>

- WHEN <trigger>, THE <system> SHALL <response>
- WHILE <condition>, THE <system> SHALL <response>
- IF <unwanted condition>, THEN THE <system> SHALL <response>

## Gap Analysis

### Jira Coverage
- **Status**: <NEW | EXISTING | PARTIAL | RELATED>
- **Existing Ticket(s)**: <HTM-XXXXX (link), or "None">
- **Gap Details**: <What is not covered by existing tickets, or "Fully new requirement">

### Codebase Coverage
- **Status**: <NOT_IMPLEMENTED | PARTIALLY_IMPLEMENTED | IMPLEMENTED | NEEDS_MODIFICATION>
- **Relevant Files**:
  - `<repo/path/to/file.ext>` — <brief description of relevance>
  - `<repo/path/to/file2.ext>` — <brief description>
- **Implementation Notes**: <What needs to be built, changed, or configured>

## Dependencies
- <REQ-ID of other requirements this depends on, or "None">

## Assumptions
- <Requirement-specific assumptions from the document>

## Images

<Reference images extracted from the document that are relevant to this requirement>

![<Figure description>](images/<filename.png>)

## Proposed Jira Story

**Summary**: <REQ-ID> - <exact quote section title, verbatim>

> The title must match the source document section heading exactly — nothing appended.

**Issue Type**: Story (for `CA_xx`, `CR_xx`) | Task (for `SU_xx`, `SE_xx` with deliverables)

**Description** (VERBATIM source content ONLY):

<Verbatim source document content — copied exactly from ## Description above. Do NOT include Technical Notes, metadata headers, or Related sections here.>

### Technical Notes (→ `customfield_25835` Technical Details)
- <Implementation guidance from codebase gap analysis>
- <Relevant existing patterns found via Nova-RAG>
- <Database tables, APIs, or services affected>

> **Wire format**: `customfield_25835` requires ADF JSON. See Phase 6 "Post-Creation: Custom Field ADF Population" in SKILL.md.

### Acceptance Criteria (→ `customfield_10800`)

> This section defines the content for the Jira Acceptance Criteria custom field, not the Description.

#### User Story
As a <user type>,
I want <functionality described in the requirement>,
So that <business value or outcome>.

#### Criteria
- [ ] <testable criterion derived from EARS statements above>
- [ ] <another criterion>
- [ ] <another criterion>

### Release Notes (→ `customfield_17829`)

<Single sentence describing the user-facing change for release notes>

### Components

<Component name(s) — determined during Phase 5>

**Story Points**: <estimate from document, or "To be estimated">
**Labels**: `impact-assessment`, `<EPIC-KEY>`, `<REQ-ID>` (add `TEMPO_ONLY` for SU_xx/SE_xx Tasks)
```
