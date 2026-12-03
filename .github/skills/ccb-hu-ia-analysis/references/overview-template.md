# Overview File Template

Use this template when generating `ccb-hu-tm-specs/ia/<EPIC>/overview.md`.

---

```markdown
# Impact Assessment Analysis: <EPIC-KEY>

## Source Document
- **File**: <document path or URL>
- **Title**: <document title>
- **Version**: <document version>
- **Date**: <document date>
- **Analyzed**: <current date>
- **Analyzed By**: ia-helper agent

## Executive Summary

<2-3 sentence summary of the IA document scope and key findings>

- **Total Requirements Extracted**: <N>
- **New (need Jira stories)**: <X>
- **Already Covered (existing tickets)**: <Y>
- **Partially Covered (need updates)**: <Z>

## Requirements Summary

| Req ID | Original ID | Title | Type | Priority | Jira Status | Ticket Key |
|--------|-------------|-------|------|----------|-------------|------------|
| <EPIC>-REQ-001 | CR-1.1 | ... | Functional | High | NEW | — |
| <EPIC>-REQ-002 | CR-1.2 | ... | Config | Medium | EXISTING | HTM-XXXXX |
| <EPIC>-REQ-003 | CR-2.1 | ... | Integration | High | PARTIAL | HTM-YYYYY |

## Codebase Coverage Summary

| Req ID | Implementation Status | Key Files |
|--------|----------------------|-----------|
| REQ-001 | NOT_IMPLEMENTED | — |
| REQ-002 | NEEDS_MODIFICATION | `repo/path/file.java` |
| REQ-003 | PARTIALLY_IMPLEMENTED | `repo/path/pkg.pck` |

## Scope

### In Scope
<List items explicitly in scope from the document>

### Out of Scope
<List items explicitly out of scope from the document>

### Assumptions
<Document-level assumptions>

### Exclusions
<Explicitly excluded items>

## Dependency Graph

<List inter-requirement dependencies>

- REQ-001 → REQ-003 (REQ-003 depends on REQ-001)
- REQ-004 → REQ-002

## Ticket Creation Summary

| Req ID | Title | Jira Action | Ticket Key | Notes |
|--------|-------|-------------|------------|-------|
| REQ-001 | ... | Created | <TICKET-1> | — |
| REQ-002 | ... | Existing | <EXISTING-TICKET> | Comment added |
| REQ-003 | ... | Created | <TICKET-2> | Images need manual upload |

## Images Requiring Manual Upload

| Ticket | Image | Local Path |
|--------|-------|------------|
| <TICKET-1> | Network diagram | `ccb-hu-tm-specs/ia/<EPIC>/REQ-001/images/figure-3-1.png` |
| <TICKET-2> | UI mockup | `ccb-hu-tm-specs/ia/<EPIC>/REQ-003/images/figure-5-2.png` |

## Unresolved Questions
- <Any ambiguities or questions arising from the analysis>
```
