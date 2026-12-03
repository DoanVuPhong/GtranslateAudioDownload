---
name: ccb-hu-ia-analysis
description: "Use when parsing IA/quote/SOW documents to extract requirements, perform gap analysis against Jira and codebase via RAG, generate per-requirement spec files, and create Jira user stories. Triggered when a user provides an IA document and a Jira epic key."
---

# Impact Assessment Analysis Skill

## Purpose

End-to-end workflow for processing Impact Assessment (IA), quote, or scope-of-work documents into actionable, tracked Jira user stories with full traceability and gap analysis.

## When to Use

- User provides an IA document (`.docx`, `.pdf`, `.xlsx`, or URL) and a Jira epic key
- User asks to create user stories from a quote or SOW document
- User wants gap analysis between a requirements document and existing Jira/codebase coverage

## Prerequisites

- Atlassian MCP server connected (for Jira read/write)
- Nova-RAG MCP server available (for codebase search)
- Document conversion tools available (`docx-to-markdown`, `pdf-to-markdown`, or `xlsx` skills)

## Requirement Filter (Optional)

The user may provide a comma-separated list of requirement IDs as a fourth parameter (e.g. `CA_23,CA_25,CR_01`). When a filter is provided:

- **Phase 1 (Parse)**: Runs normally - the full document is always parsed.
- **Phase 2 (Extract)**: All requirements are extracted, but only filtered IDs are marked as `IN_SCOPE`. Non-filtered requirements are marked `OUT_OF_SCOPE` and excluded from subsequent phases.
- **Phase 3 (Gap Analysis)**: Only `IN_SCOPE` requirements are gap-analyzed.
- **Phase 3b (Nova-RAG)**: Only `IN_SCOPE` requirements get codebase searches.
- **Phase 4 (Generate Specs)**: Only `IN_SCOPE` requirements get spec files.
- **Phase 4b/4c (Validate)**: Only `IN_SCOPE` spec files are validated.
- **Phase 5 (Auto-Proceed)**: Only `IN_SCOPE` requirements proceed to ticket creation. No user prompt - the agent automatically creates tickets for all `IN_SCOPE` requirements that don't already have tickets.
- **Phase 6 (Create Tickets)**: Only approved `IN_SCOPE` requirements get tickets.
- **Phase 6a (Standard Tasks)**: Runs unconditionally - the Requirement ID filter does NOT affect standard task creation. All 10 standard tasks are always checked and created if missing.

When no filter is provided, all requirements are `IN_SCOPE` (default behaviour - no change).

---

## Step-by-Step Workflow

### Phase 0: INITIALIZE - Nova-RAG Setup

**Goal:** Validate the epic key, load cross-session state, verify Nova-RAG availability, and discover the indexed codebase structure.

#### Step 0a: Epic Validation (MANDATORY - BLOCKING)

1. Fetch the issue using `getJiraIssue` with the provided epic key.
2. Check that `fields.issuetype.name` equals `"Epic"` (case-insensitive).
3. If the issue type is NOT Epic, **STOP immediately** and return an error:
   ```
   ERROR: <KEY> is a <actual-issue-type>, not an Epic.
   The tm.ia-helper agent requires an Epic key as the second parameter.
   Please provide a valid Epic key (e.g., HTM-33124).
   ```
4. **Check epic status** - verify `fields.status.name` is NOT in a terminal state:
   - **Blocked statuses**: `Done`, `Closed`, `Cancelled`, `Resolved` (case-insensitive)
   - If the epic is in a terminal status, **STOP immediately**:
     ```
     ERROR: <KEY> is in status "<status>" and cannot accept new child tickets.
     Re-open the epic or use a different one.
     ```
5. **Check project permissions** - call `getJiraIssueTypeMetaWithFields` for the project + Story issue type. If the API returns an error (403 Forbidden, or empty `fields` response), report:
   ```
   ERROR: Insufficient permissions to create issues in project <PROJECT>.
   Ensure the agent's Jira account has "Create Issues" permission in this project.
   ```
6. **Store epic metadata** for later use:
   - `epic_status`: current status name
   - `epic_project`: project key
   - `epic_summary`: summary text (used for prefix derivation in Phase 6a)
7. Do NOT proceed to any subsequent phase if any check fails.

#### Step 0b: Load Cross-Session Ticket Manifest

1. Check if `ccb-hu-tm-specs/ia/<EPIC-KEY>/_created_tickets.json` exists.
2. If it exists, read it and pre-populate the `created_tickets` set with all ticket keys from the `created` array.
3. For each ticket in the manifest, verify it still has the `created-by-nova-agent` label (via `getJiraIssue`). Remove from the set if the label was removed.
4. If the file does not exist, start with an empty `created_tickets` set.

#### Step 0c: Nova-RAG Health Check
   - If **healthy**: set `nova_rag_available = true` and continue.
   - If **unhealthy/unavailable**: set `nova_rag_available = false`. Codebase analysis in Phases 2, 3b, and 4 will be skipped with a note "CODEBASE: Not analyzed (Nova-RAG unavailable)".

2. **Discover the index** - call `mcp_nova-rag_discover_index(top_only=false)` to learn:
   - Which repositories are indexed (and their branch/scope identifiers)
   - Available file types (`.java`, `.sql`, `.pck`, `.xml`, `.ts`, `.js`, etc.)
   - Available `source_name` and `scope` filter values

3. **Store the discovery results** in session memory for reference throughout the workflow. Key items:
   - List of `source_name` values (repository identifiers)
   - List of `scope` values (repo/branch combinations)
   - Available file extension filters

#### Step 0d: Initialize Audit Log

1. Set the audit log path: `ccb-hu-tm-specs/ia/<EPIC-KEY>/_audit_log.jsonl`
2. If the file already exists, **append** to it (do NOT overwrite - previous session entries are preserved).
3. Write the session-start event:
   ```json
   {"ts":"<ISO-8601>","phase":"0","action":"session_start","detail":{"epic":"<EPIC-KEY>","doc":"<document-path>","filter":<req-id-list-or-null>,"nova_rag":true|false}}
   ```
4. Throughout all subsequent phases, append events per the **Audit Logging Protocol** below.

#### Step 0e: Validate Jira Field Schema (MANDATORY)

**Goal:** Verify that required custom fields exist and are writable in the target project BEFORE any ticket creation is attempted.

1. Extract the project key from the epic key (e.g., `HTM` from `HTM-33124`).
2. Call `getJiraIssueTypeMetaWithFields` for **both** issue types used by this agent:
   - Story (issue type id: `10000`)
   - Task (issue type id: `10001`)
3. From the response, extract the list of available field keys for each issue type.
4. Validate that the following **required custom fields** are present:

   | Custom Field | Name | Purpose |
   |---|---|---|
   | `customfield_10800` | Acceptance Criteria | AC from spec |
   | `customfield_25835` | Technical Details | Technical Notes |
   | `customfield_17829` | Release Notes | Release notes content |

5. For each field, check:
   - **Present**: The field key appears in the issue type's metadata → field is available on the create/edit screen.
   - **Writable**: The field's `hasDefaultValue` or `operations` includes `"set"` (if exposed by the API).

6. Store the validated field availability in a `field_schema` map:
   ```json
   {
     "Story": { "customfield_10800": true, "customfield_25835": true, "customfield_17829": true },
     "Task": { "customfield_10800": false, "customfield_25835": true, "customfield_17829": false }
   }
   ```

7. **If a required field is missing for an issue type:**
   - Log an audit event: `{"action": "field_schema_check", "result": "failure", "detail": {"field": "customfield_10800", "issue_type": "Story", "reason": "not on screen"}}`
   - **Do NOT abort** - store the field as unavailable in the schema map. During Phase 6, skip setting that field and add a warning comment to the created ticket noting: `"Field <field-name> (customfield_XXXXX) is not available on the <IssueType> create/edit screen in project <PROJECT>. Content was omitted."`

8. If ALL three custom fields are available for both issue types, log:
   ```json
   {"ts":"<ISO-8601>","phase":"0","action":"field_schema_check","result":"success","detail":{"project":"<PROJECT>","fields_validated":3}}
   ```

9. Report to user:
   - All fields valid: `✓ Field schema validated - all custom fields available in <PROJECT>`
   - Partial: `⚠ Field schema warning - <N> field(s) unavailable: <list>. Tickets will be created without those fields.`

---

## Audit Logging Protocol

**File:** `ccb-hu-tm-specs/ia/<EPIC-KEY>/_audit_log.jsonl` (JSON Lines - one event per line, append-only)

### Event Schema

```json
{
  "ts": "2026-05-29T14:30:00Z",
  "phase": "6",
  "action": "ticket_create",
  "target": "HTM-36001",
  "req_id": "CA_23",
  "result": "success",
  "detail": {}
}
```

| Field | Type | Description |
|-------|------|-------------|
| `ts` | string | ISO-8601 UTC timestamp |
| `phase` | string | Phase number (`"0"` – `"7"`) |
| `action` | string | Action identifier (see table below) |
| `target` | string? | The entity acted upon (ticket key, file path, req ID) |
| `req_id` | string? | Requirement ID when applicable |
| `result` | string | `"success"` \| `"failure"` \| `"skipped"` \| `"info"` |
| `detail` | object? | Additional context (error message, reason for skip, field values) |

### Action Catalogue

| Action | When to Log |
|--------|-------------|
| `session_start` | Phase 0 - beginning of a run |
| `session_end` | After Phase 6/7 - final summary |
| `phase_start` | Entering any phase |
| `phase_end` | Completing any phase |
| `doc_parse` | Phase 1 - document parsed successfully or failed |
| `req_extract` | Phase 2 - each requirement extracted |
| `req_filter` | Phase 2 - requirement marked IN_SCOPE or OUT_OF_SCOPE |
| `gap_jira` | Phase 3a - Jira gap result per requirement |
| `gap_codebase` | Phase 3b - codebase gap result per requirement |
| `spec_create` | Phase 4 - spec file written |
| `spec_validate` | Phase 4b/4c - validation iteration result |
| `ticket_create` | Phase 6 - Jira ticket created |
| `ticket_edit` | Phase 6 - Jira ticket edited (ADF fields, links) |
| `ticket_skip` | Phase 6 - ticket creation skipped (existing/no-deliverables/not-approved) |
| `ticket_link` | Phase 6 - issue link created between tickets |
| `comment_add` | Phase 6 - provenance or fallback comment added |
| `standard_task` | Phase 6a - standard task created or already exists |
| `image_attach` | Phase 6 - image attached/embedded |
| `field_schema_check` | Phase 0 - field availability validated per issue type |
| `field_omitted` | Phase 6 - custom field skipped because not on screen |
| `guard_placeholder_scan` | Phase 4d - GR-1 residual placeholder scan result |
| `guard_overview_integrity` | Phase 4d - GR-2 overview.md structural check |
| `guard_stale_ref_check` | Phase 4d - GR-3 stale Nova-RAG reference validation |
| `guard_source_tracing` | Phase 4d - GR-4 source tracing annotation check |
| `guard_verbatim_fidelity` | Phase 4d - GR-5 final description verbatim check |
| `error` | Any phase - recoverable or blocking error |
| `ticket_creation_interrupted` | Phase 6 - batch interrupted, manifest saved with partial results |
| `ticket_creation_resumed` | Phase 6 - resumed from manifest, skipping already-created tickets |
| `rate_limit_backoff` | Phase 6 - HTTP 429 received, waiting before retry |
| `api_throttle_pause` | Phase 6 - proactive pacing delay inserted (estimated budget exceeded threshold) |
| `epic_status_check` | Phase 0 - epic status validation (pass/fail with status name) |
| `epic_permission_check` | Phase 0 - project permission verification result |
| `attachment_skipped` | Phase 6 - file skipped (exceeds 10MB limit or zero-byte) |
| `manifest_save` | Phase 6 - `_created_tickets.json` persisted |

### Logging Rules

1. **Append immediately** after the action completes - do not batch events.
2. **Never truncate or rotate** the log file during a session. Old entries from previous sessions are preserved.
3. **Errors MUST include** the error message/code in `detail.error` and whether the workflow continued or aborted in `detail.recovery`.
4. **Skips MUST include** the reason in `detail.reason` (e.g., `"existing_ticket"`, `"no_deliverables"`, `"not_approved"`, `"out_of_scope"`, `"status_not_todo"`).
5. **At session end**, write a `session_end` event summarising: tickets created, tickets skipped, errors encountered, phases completed.
6. **Phase completion output** - after writing each `phase_end` event, output a single-line summary to the user:
   ```
   ✓ Phase <N> complete - <event_count> events logged to _audit_log.jsonl
   ```
   If the phase had errors, use: `⚠ Phase <N> complete with <error_count> error(s) - <event_count> events logged to _audit_log.jsonl`

### Example Log (fragment)

```jsonl
{"ts":"2026-05-29T14:00:00Z","phase":"0","action":"session_start","detail":{"epic":"HTM-35997","doc":"docs/Quote-v1.5.docx","filter":["CA_23","CA_25"],"nova_rag":true}}
{"ts":"2026-05-29T14:00:05Z","phase":"1","action":"phase_start","result":"info"}
{"ts":"2026-05-29T14:00:30Z","phase":"1","action":"doc_parse","target":"docs/Quote-v1.5.docx","result":"success","detail":{"pages":42,"sections":18}}
{"ts":"2026-05-29T14:00:31Z","phase":"1","action":"phase_end","result":"success"}
{"ts":"2026-05-29T14:01:00Z","phase":"2","action":"req_extract","target":"CA_23","req_id":"CA_23","result":"success","detail":{"title":"Top Ups for Pay Monthly","type":"Functional"}}
{"ts":"2026-05-29T14:01:01Z","phase":"2","action":"req_filter","target":"CA_23","req_id":"CA_23","result":"success","detail":{"scope":"IN_SCOPE"}}
{"ts":"2026-05-29T14:05:00Z","phase":"6","action":"ticket_create","target":"HTM-36001","req_id":"CA_23","result":"success","detail":{"issue_type":"Story","summary":"CA_23 - Top Ups for Pay Monthly"}}
{"ts":"2026-05-29T14:05:10Z","phase":"6","action":"ticket_skip","target":"SU_04","req_id":"SU_04","result":"skipped","detail":{"reason":"no_deliverables"}}
{"ts":"2026-05-29T14:06:00Z","phase":"6","action":"error","target":"HTM-36002","req_id":"CA_25","result":"failure","detail":{"error":"403 Forbidden - field customfield_25835 not editable","recovery":"continued_without_technical_details"}}
{"ts":"2026-05-29T14:10:00Z","phase":"6","action":"session_end","result":"success","detail":{"tickets_created":5,"tickets_skipped":3,"errors":1,"phases_completed":["0","1","2","3","4","4b","4c","5","6"]}}
```

---

### Phase 1: PARSE - Document Ingestion

**Goal:** Convert the source document into structured markdown with images extracted.

1. **Determine document type** from the file extension or URL:
   | Type | Action |
   |------|--------|
   | `.docx` | Load `docx-to-markdown` skill → `python scripts/docx_to_md.py <file> <output.md> --media-dir ./ccb-hu-tm-specs/ia/<EPIC>/images` |
   | `.pdf` | Load `pdf-to-markdown` skill → `python scripts/pdf_to_md.py <file> <output.md> --extract-images ./ccb-hu-tm-specs/ia/<EPIC>/images --extract-tables` |
   | `.xlsx` | Load `xlsx` skill → extract sheets to markdown |
   | SharePoint URL | Download first using `web` tool, then convert |
   | Confluence URL | Use `atlassian/atlassian-mcp-server/getConfluencePage` to fetch content |

2. **Extract images** into `ccb-hu-tm-specs/ia/<EPIC>/images/` during conversion. Name them descriptively (e.g., `figure-3-1-network-diagram.png`).

3. **Preserve list formatting when extracting `.docx` content** — this is a mandatory step that is easy to miss.

   Word documents store bullet/numbered list items as paragraphs with either `w:pStyle w:val="ListParagraph"` or a `w:numPr` child element in `<w:pPr>`. Plain lxml/XML text extraction strips this metadata, causing list items to appear as flat paragraphs in `source.md`. This loss then propagates into Jira ticket descriptions where bullets are silently dropped.

   **When writing Python to extract DOCX content, always detect list items:**
   ```python
   import zipfile, re, json

   NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

   def para_is_list(p_elem):
       pPr = p_elem.find('{%s}pPr' % NS)
       if pPr is None:
           return False
       if pPr.find('{%s}numPr' % NS) is not None:
           return True
       pStyle = pPr.find('{%s}pStyle' % NS)
       if pStyle is not None and 'list' in pStyle.get('{%s}val' % NS, '').lower():
           return True
       return False
   ```

   For any paragraph where `para_is_list()` returns `True`, prefix its text with `- ` in the `source.md` output so the list structure is preserved.

   **Verification after extraction:** Search `source.md` for sections where 2+ consecutive short lines appear without `- ` prefix — these are likely flattened list items that need to be re-checked against the raw DOCX XML.

4. **Read the converted markdown** and identify the document structure:
   - Title, version, date
   - Table of contents / section structure
   - Scope sections
   - Requirements sections (look for numbered items, "shall" statements, acceptance criteria)
   - Assumptions and exclusions
   - Effort estimates / pricing tables

**Key Patterns to Look For in IA Documents:**
- Numbered requirement sections (e.g., "3.1 Requirement: ...", "REQ-001", "CR-1.1")
- "The system shall..." or "The solution must..." statements
- Acceptance criteria blocks
- Change request items with effort estimates
- Functional vs non-functional requirement sections
- In-scope / out-of-scope lists
- Business rules and constraints
- Interface requirements (API, UI, integration)
- Data migration requirements
- Configuration changes
- Test requirements

### Phase 2: EXTRACT - Identify All Requirements

**Goal:** Produce a structured list of every discrete requirement in the document.

1. **Scan the entire document** for requirement patterns. A requirement is any statement that describes:
   - A new feature or capability
   - A change to existing functionality
   - A configuration change
   - A data migration
   - A new integration or API
   - A UI/UX change
   - A non-functional requirement (performance, security, etc.)

2. **Assign a requirement ID** to each requirement using this format:
   ```
   <EPIC-KEY>-REQ-<NNN>
   ```
   Example: `PROJ-40000-REQ-001`, `PROJ-40000-REQ-002`
   
   If the document already has requirement IDs (e.g., `CR-1.1`, `REQ-3.2`), preserve the original ID and create a mapping:
   ```
   PROJ-40000-REQ-001 → CR-1.1 (original)
   ```

3. **For each requirement, extract:**
   - **ID**: The assigned requirement ID
   - **Original ID**: The document's own ID (if any)
   - **Title**: A concise summary (max 80 chars)
   - **Description**: Full requirement text from the document
   - **Source Section**: Document section/page reference
   - **Type**: Functional | Non-Functional | Configuration | Data Migration | Integration | UI/UX
   - **Priority**: As stated in document, or inferred (Critical | High | Medium | Low)
   - **Effort Estimate**: As stated in document (if available)
   - **Dependencies**: Other requirements this depends on
   - **Associated Images**: Images from the document that illustrate this requirement
   - **Assumptions**: Any assumptions stated in the document for this requirement
   - **Approval Status**: Capture from the source document. Look for status indicators like "Approved", "Not Approved", "Pending", "Draft", "TBC". Default to `Approved` if no explicit status is stated.
   - **Deliverable Status**: `HAS_DELIVERABLES` or `NO_DELIVERABLES`. Classify as `NO_DELIVERABLES` if the requirement section explicitly states there are no deliverables/requirements for this SOW. Detection phrases:
     - "There are no [X] requirements for this SOW"
     - "Not applicable"
     - "No specific [X] requirements"
     - "N/A"
     - Any equivalent statement that the section has no work to deliver
   - **Category Prefix**: The requirement ID prefix (`CA`, `CR`, `SU`, `SE`, `WS`, `SC`, `OR`, etc.) - used later to determine issue type

4. **Classify requirements for ticket eligibility:**

   | Deliverable Status | Approval Status | Category | Ticket Eligibility |
   |---|---|---|---|
   | `HAS_DELIVERABLES` | `Approved` | `CA_xx` / `CR_xx` | **Story** - eligible for ticket creation |
   | `HAS_DELIVERABLES` | `Approved` | `SU_xx` / `SE_xx` | **Task** with `TEMPO_ONLY` label - eligible for ticket creation |
   | `HAS_DELIVERABLES` | `Not Approved` / `Pending` | Any | Spec only - **no ticket** (unless user explicitly requests) |
   | `NO_DELIVERABLES` | Any | Any | Spec only - **no ticket** |

   Store this classification for use in Phase 5 (AUTO-PROCEED) and Ticket Creation.

5. **Apply requirement filter** (if provided):
   - If the user provided a comma-separated list of requirement IDs in the invocation, mark only those as `IN_SCOPE`. All others are `OUT_OF_SCOPE`.
   - Match filter values against both the assigned ID (e.g. `CA_23`) and the original ID (e.g. `CR-1.1`). The match is case-insensitive.
   - If a filtered ID does not match any extracted requirement, warn the user: `"Requirement ID '<ID>' from filter does not match any extracted requirement - skipping."`
   - Log the filter result: `"Requirement filter applied: <N> of <M> requirements in scope: <list>"`
   - If no filter was provided, all requirements are `IN_SCOPE`.

6. **Validate terminology against codebase** (if `nova_rag_available`):
   - For key entities mentioned in requirements (table names, package names, API endpoints, property keys, UI components), run targeted Nova-RAG searches to confirm correct naming:
     ```
     mcp_nova-rag_search(query="<entity name from requirement>", filters={"file_extension": [".java", ".sql", ".pck"]})
     ```
   - If the document uses a different name than the codebase (e.g., document says "Customer Balance" but codebase uses `CI_ACCT_BAL`), note the codebase term alongside the document term in the requirement description.
   - This early validation prevents misalignment in later phases.

4. **Create the overview file** at `ccb-hu-tm-specs/ia/<EPIC>/overview.md`:

   ```markdown
   # Impact Assessment Analysis: <EPIC-KEY>
   
   ## Source Document
   - **File**: <document path or URL>
   - **Version**: <document version>
   - **Date**: <document date>
   - **Analyzed**: <current date>
   
   ## Requirements Summary
   | Req ID | Title | Type | Priority | Approved | Deliverables | Status |
   |--------|-------|------|----------|----------|--------------|--------|
   | REQ-001 | ... | Functional | High | Approved | HAS_DELIVERABLES | New |
   | REQ-002 | ... | Config | Medium | Approved | HAS_DELIVERABLES | Existing (PROJ-xxxxx) |
   | SU_04 | ... | Supporting | Low | N/A | NO_DELIVERABLES | Spec only - no ticket |
   | CR_01 | ... | Functional | Critical | Not Approved | HAS_DELIVERABLES | Spec only - not approved |
   
   ## Out of Scope
   - <items explicitly marked out of scope>
   
   ## Assumptions
   - <document-level assumptions>
   ```

### Phase 3: GAP ANALYSIS - Check Existing Coverage

**Goal:** For each requirement, determine if it is already covered by existing Jira tickets or implemented in the codebase.

#### 3a. Jira Gap Analysis

1. **Fetch the epic** using `atlassian/atlassian-mcp-server/getJiraIssue` with the provided epic key.

2. **Search for existing child issues** under the epic:
   ```
   JQL: "Epic Link" = <EPIC-KEY> OR parent = <EPIC-KEY> ORDER BY created ASC
   ```
   Use `atlassian/atlassian-mcp-server/searchJiraIssuesUsingJql`.

3. **For each existing ticket**, extract:
   - Key, summary, description, status, acceptance criteria
   - Compare against each extracted requirement using semantic similarity

4. **Also search broader project** for potentially related tickets:
   ```
   JQL: project = <PROJECT> AND text ~ "<requirement keywords>" ORDER BY created DESC
   ```

5. **Classify each requirement:**
   | Status | Meaning |
   |--------|---------|
   | `NEW` | No existing ticket covers this requirement |
   | `EXISTING` | An existing ticket under the epic covers this (link the ticket) |
   | `PARTIAL` | An existing ticket partially covers this (note the gap) |
   | `RELATED` | A ticket outside the epic is related (link for reference) |

#### 3b. Codebase Gap Analysis (via Nova-RAG)

**Skip this sub-phase if `nova_rag_available = false`.** Note "CODEBASE: Not analyzed" in specs.

**Goal:** For each requirement, search the indexed codebase (34,000+ files across 21+ repositories) to determine if the functionality already exists, partially exists, or needs to be built from scratch. This produces implementation guidance that goes into the spec files.

##### Nova-RAG Repository Reference

The following repositories are the primary codebase for the TM platform. When scanning for implementation details, search **all applicable repos** for each requirement - not just the Java tier:

| Repository | Scope | Files | Layer | Content |
|---|---|---|---|---|
| `cis-hu-tm-java` | `release/CI_26.3` | ~10,885 | Java/EJB | Business logic, REST services, billing-partner client, Netcracker client, OCS/CCS handlers, models, controllers, tests |
| `cis-hu-tm-java` | `release_selfcare/CI_26.2.1` | ~10,037 | Java/EJB | Selfcare (SCWS) entry points, selfcare-specific handlers |
| `cis-hu-tm-server` | `release/CI_26.3` | ~5,212 | PL/SQL | Database packages (`pkg_so_*.pck`), wizard logic, Service Order validation, data patches (`pdm*.sql`), domain/property setup |
| `cis-hu-tm-net` | `release_aws/CI_26.3` | ~928 | .Net/XSLT | Hub.net (Care) UI, XSLT display templates, .Net controllers |
| `cis-hu-tm-larc` | `release/CI_26.3` | ~538 | Java | LARC billing/rating module - template ID constants, balance class IDs, system property enums, EDR processing |
| `cis-hu-tm-vb` | `master` | ~1,014 | VB6 | Legacy HUBLogon - generally not relevant for new CCS requirements |
| `ccb-hu-tm-nova` | `main` | ~302 | Java/React | Nova UI/API - order management portal, not relevant for CCS billing changes |

**Layer-to-repo mapping for Technical Notes:**
- **Java business logic / API clients / models / tests** → `cis-hu-tm-java` (both scopes)
- **PL/SQL packages / wizard logic / database patches** → `cis-hu-tm-server`
- **Hub.net Care UI / XSLT rendering** → `cis-hu-tm-net`
- **Template IDs / balance class constants / system properties** → `cis-hu-tm-larc`
- **Configuration / domain patches** → `cis-hu-tm-server` (Patches/pdm/)

##### Nova-RAG Search Strategy

For each requirement, run a **multi-layered search** using different query/filter combinations:

1. **Broad semantic search** - find conceptually related code:
   ```
   mcp_nova-rag_search(query="<requirement description keywords>")
   ```

2. **Filtered by file type** - focus on implementation files:
   ```
   mcp_nova-rag_search(query="<requirement keywords>", filters={"file_extension": [".java", ".sql", ".pck", ".xml", ".ts", ".js"]})
   ```

3. **Filtered by repository** - scope to the most relevant repo when you know the domain:
   ```
   mcp_nova-rag_search(query="<requirement keywords>", filters={"source_name": ["<relevant-repo>"]})
   ```

4. **Database schema search** - for requirements involving data changes:
   ```
   mcp_nova-rag_search(query="<table/column name>", filters={"file_extension": [".sql", ".pck"]})
   ```

5. **Expand context** on promising results - when a search snippet isn't sufficient:
   ```
   mcp_nova-rag_get_chunks(scope="<scope>", identifier="<content_id_or_file_path>")
   ```
   Use `get_chunks` to retrieve the full file or adjacent chunks to understand the complete implementation context.

##### Assess Implementation Status

| Status | Meaning |
|--------|---------|
| `NOT_IMPLEMENTED` | No relevant code found |
| `PARTIALLY_IMPLEMENTED` | Some related code exists but doesn't fully cover the requirement |
| `IMPLEMENTED` | Code already satisfies the requirement |
| `NEEDS_MODIFICATION` | Existing code needs changes to meet the requirement |

##### Record Findings

For each requirement, capture:
- **File paths** - exact paths from Nova-RAG results (scope + file path)
- **Relevant code snippets** - key functions, table definitions, or package references
- **Repository/scope** - which repository and branch the code lives in
- **Rationale** - why the code is relevant and what it covers/misses
- **Implementation guidance** - based on findings, what needs to be built, modified, or configured

### Phase 4: GENERATE SPECS - Per-Requirement Specification Files

**Goal:** Create one spec file per requirement under `ccb-hu-tm-specs/ia/<EPIC>/<REQ-ID>/`.

For each requirement, create:

#### `ccb-hu-tm-specs/ia/<EPIC>/<REQ-ID>/spec.md`

```markdown
# <REQ-ID>: <Title>

## Requirement
- **ID**: <REQ-ID>
- **Original ID**: <document ID if any>
- **Source**: <document name>, Section <X.Y>, Page <N>
- **Type**: <Functional | Non-Functional | Config | ...>
- **Priority**: <Critical | High | Medium | Low>
- **Estimated Effort**: <from document, if available>

## Description
<VERBATIM content from the source document section for this requirement - copy the ENTIRE descriptive content EXACTLY as written in the source, preserving all paragraphs, bullet points, tables, code/XML snippets, image references, bold/underline formatting, and error handling notes. Do NOT interpret, summarise, paraphrase, restructure, or rewrite the source content in any way. The only permitted transformation is converting the source document's markup (e.g. HTML) to the target format (e.g. Jira wiki or Markdown) while preserving the exact wording and structure.>

## Verbatim Technical Artifacts
<Preserve ALL technical artifacts from the source section EXACTLY as they appear - do NOT summarise, paraphrase, or omit them. Include each artifact in a fenced code block with the appropriate language tag. This section is MANDATORY whenever the source contains any of the following:>
- XML payloads / request-response examples
- API endpoint definitions, HTTP request/response samples
- SQL queries, PL/SQL blocks, stored procedure signatures
- JSON / YAML configuration snippets
- Data mapping tables (field-by-field)
- Error code tables
- CLI commands or shell scripts
- Regular expressions or validation patterns
- Protocol-level message formats (SOAP, REST, gRPC, etc.)

**Code block formatting**: When the content in a fenced code block is JSON or XML, it MUST be pretty-printed with proper indentation (2-space indent for JSON, standard XML indentation). Single-line or compressed JSON/XML payloads MUST be reformatted for readability. This applies to both the spec file and the Jira ticket description. The content itself must remain verbatim - only whitespace/indentation is adjusted. **Exception**: JSON/XML content that appears inside tables (e.g. as example values in Element/Attribute mapping tables) should be left as-is - do NOT attempt to pretty-print table cell contents.

<If the source section contains NONE of the above, write: "No technical artifacts in source section.">

## Acceptance Criteria
<Extracted or derived acceptance criteria in EARS format>
- WHEN <trigger>, THE <system> SHALL <response>
- ...

**Acceptance Criteria Elaboration Rules:**
- AC MUST cover ALL business rules, edge cases, error handling paths, and constraints present in the source document section - not just the happy path.
- Each AC MUST be specific enough that a tester can write a test case without needing the source document. Include exact values, thresholds, field names, data formats, and conditions from the source.
- For API-related requirements, AC MUST reference the specific endpoint path (e.g. `/subscriptions/top-up`), HTTP method, expected status codes, and key request/response fields.
- For display/UI-related requirements, AC MUST specify exactly which columns, labels, or fields change, what replaces them, and any conditional logic (e.g. "for CCS subscriptions only").
- AC MUST be cross-checked against:
  1. **Source document** - every condition, constraint, and rule in the source MUST have a corresponding AC. If the source says "if X then Y", there must be an AC for it.
  2. **Nova-RAG codebase** - AC should use actual codebase terminology (field names, model class names, API paths) where it adds clarity. E.g. instead of "the amount field", say "`amount` (type: `Double`)".
- AC MUST NOT be added for placeholder tickets where the source explicitly states no deliverables (e.g. "no requirements for this SOW").
- AC for test-only requirements MUST specify what to test (positive/negative) and expected outcomes.

## Gap Analysis

### Jira Coverage
- **Status**: <NEW | EXISTING | PARTIAL | RELATED>
- **Existing Ticket(s)**: <linked tickets, if any>
- **Gap Details**: <what's missing from existing coverage>

### Codebase Coverage
- **Status**: <NOT_IMPLEMENTED | PARTIALLY_IMPLEMENTED | IMPLEMENTED | NEEDS_MODIFICATION>
- **Relevant Files**:
  - `<scope>:<file path>` - <brief description of relevance>
- **Repository**: <source_name from Nova-RAG>
- **Implementation Notes**: <what needs to be built or changed>

## Dependencies
- <other REQ-IDs this depends on>

## Assumptions
- <requirement-specific assumptions>

## Images
<Reference any extracted images relevant to this requirement>
![<description>](images/<filename>)

## Proposed Jira Story

**Summary**: Depends on issue type:
- **Story** (`CA_xx`, `CR_xx`): `<REQ-ID> - <exact quote section title, verbatim>` (e.g. `CA_23 - Top Ups for Pay Monthly`). NO prefix.
- **Task** (`SU_xx`, `SE_xx` with deliverables): `<PREFIX> - <REQ-ID> - <exact quote section title, verbatim>` (e.g. `CCSPAYM - SU_01 - Regression Test Support`). Prefix derived per Phase 6a "Prefix Derivation".

> The title portion MUST match the quote/source document section heading exactly - nothing appended, no agent-generated descriptions.

**Issue Type**: Story (for `CA_xx`, `CR_xx`) | Task (for `SU_xx`, `SE_xx` with deliverables)

**Description** (VERBATIM source content ONLY):
<Copy the ENTIRE Description section above into the Jira description EXACTLY as-is. This is the verbatim content from the source document - do NOT rewrite, interpret, or restructure it. Do NOT include Technical Notes, User Story, Acceptance Criteria, or Related sections in the Description. Technical Notes go into `customfield_25835` (Technical Details); AC goes into `customfield_10800`.>

### Technical Notes (→ `customfield_25835` Technical Details)
> **⚠️ AI-Generated Content**: This section was generated by AI based on automated codebase analysis. It should be reviewed and validated by the developer before implementation.

> **Wire format**: `customfield_25835` (Technical Details) is a rich-text field that requires **ADF JSON** (Atlassian Document Format), not a plain string. Passing a string will fail with: _"Operation value must be an Atlassian Document"_. See the ADF template in Phase 6 "Post-Creation: Custom Field ADF Population" for the exact structure.

> **Jira rendering**: The AI disclaimer MUST be rendered as a native ADF `panel` node with `panelType: "warning"` inside the `customfield_25835` ADF content. Do NOT use wiki markup.

- <implementation guidance from codebase analysis>
- **Verbatim technical artifacts** (copy the Verbatim Technical Artifacts section above - these MUST appear in the ticket so developers see the exact payloads, schemas, and examples without needing to open the source document)
- **Relevant codebase files** (from Nova-RAG):
  - `<scope>:<file_path>` - <what this file does and why it's relevant>
- **Existing patterns to follow**: <reference similar implementations found via Nova-RAG>
- **Database objects**: <tables, columns, packages identified from `.sql`/`.pck` search>
- **Configuration**: <relevant config files or properties found>

**Technical Notes Elaboration Rules:**
- TN MUST include specific, verified codebase references discovered via Nova-RAG searches - never guessed or assumed.
- TN MUST include the following when applicable:
  1. **Exact model class names** with their module path (e.g. `AdjustBalanceRequest` in `billing_partner-model/src/main/.../model/generated/`). Include all fields that map to the requirement's data elements.
  2. **Exact method signatures** to create or modify, with the class they belong to (e.g. `BillingPartnerClient.selectedBalancesSearch()`).
  3. **Existing API call patterns** to follow as implementation templates - cite a specific existing method that uses the same client→controller→manager delegation pattern.
  4. **Mock endpoint classes and paths** (e.g. `MockSubscriptionsResource` at `/{subscriptionId}/selected-balances/search`) so developers know where to add mocks for new endpoints.
  5. **Unit test file paths** showing existing test patterns to follow (e.g. `BillingPartnerClientTest.java`).
  6. **OpenAPI/YAML spec filenames** and relevant field definitions (e.g. `HansenTech-billing-partner_api-resolved.yaml` - `dataGrant` is "in KB").
  7. **Configuration table references** - which tables (OF_10, OF_13, etc.) need new rows and what values.
  8. **Response model classes** - the model used for deserialising the API response (e.g. `TopupResponse` with fields: `balanceTemplateId`, `newBalanceAmount`, `oldBalanceAmount`).
- TN MUST NOT be added for placeholder tickets where the source says no deliverables or no code changes.
- TN MUST be verified against Nova-RAG: every class name, method name, and file path mentioned MUST have been returned by a Nova-RAG search. If a search returns no results for a referenced class, remove or correct the reference.
- TN MUST include findings from **all relevant repositories** - not just the Java tier. For each requirement, scan:
  - `cis-hu-tm-java` for Java business logic, models, clients, and tests
  - `cis-hu-tm-server` for PL/SQL packages, wizard logic, and database patches
  - `cis-hu-tm-net` for .Net/XSLT display templates
  - `cis-hu-tm-larc` for template ID constants, balance class IDs, and system property enums
  Cross-reference findings across repos to build a complete implementation picture (e.g., Java client references a template ID → verify the constant in LARC → find the PL/SQL wizard that uses it → find the .Net display that renders it).
- For test-only requirements, TN should describe what to test, which wizard/SO to use, and any CCS-specific flow differences to verify.

### Acceptance Criteria (→ `customfield_10800`)

> This section defines the content for the Jira **Acceptance Criteria** custom field (`customfield_10800`), NOT the Description. When creating tickets, populate `customfield_10800` with the combined User Story + Acceptance Criteria content below.

> **⚠️ AI-Generated Content**: The Acceptance Criteria in this section were generated by AI based on automated analysis of the source requirements document. They must be reviewed and validated by a Product Owner or Business Analyst before implementation.

**IMPORTANT - Wire format**: `customfield_10800` is a rich-text field that requires **ADF JSON** (Atlassian Document Format), not a plain markdown string. Passing a string will fail with: _"Operation value must be an Atlassian Document"_. See the ADF template in Phase 6 "Post-Creation: Custom Field ADF Population" for the exact structure.

**IMPORTANT - Jira rendering**: The disclaimer MUST be rendered as a native ADF `panel` node with `panelType: "warning"`. Do NOT use wiki markup `{warning}...{warning}`. Instead, after creating the ticket, use the ADF API (v3) to insert the panel node directly into the `customfield_10800` ADF content array before the User Story.

#### User Story
As a <user type>,
I want <functionality>,
So that <business value>.

#### Criteria
- [ ] <criterion 1>
- [ ] <criterion 2>

### Release Notes (→ `customfield_17829`)

<A single sentence describing the user-facing change, suitable for inclusion in a product release note.>

Example: "Added support for CCS Pay Monthly top-ups via the /subscriptions/top-up API."

> **Wire format**: `customfield_17829` is a rich-text field that requires **ADF JSON** (Atlassian Document Format), not a plain markdown string. See the ADF template in Phase 6 "Post-Creation: Custom Field ADF Population" for the exact structure.

Leave empty for `NO_DELIVERABLES` requirements.

### Components

<Component name(s) - user-specified or agent-inferred during Phase 5. See component inference rules below.>

**Story Points**: <estimate if available>
**Labels**: `<product-label>` (add `test-only` for test-only requirements, `no-deliverables` for SU_xx/SE_xx Tasks)
```

#### Image Handling

1. **Copy relevant images** from `ccb-hu-tm-specs/ia/<EPIC>/images/` into `ccb-hu-tm-specs/ia/<EPIC>/<REQ-ID>/images/`
2. **Map images to requirements** - if a figure in the document illustrates requirement REQ-003, copy it to `ccb-hu-tm-specs/ia/<EPIC>/REQ-003/images/`
3. **Reference images** in the spec file using relative paths
4. **When creating Jira tickets**, attach the images from the requirement's `images/` folder

### Phase 4b: VALIDATE SPECS - Recursive Comparison Against Source Document

**Goal:** Ensure every spec file faithfully covers all details from the corresponding section of the original IA document, without adding scope that does not exist in the source.

**This phase runs in a loop until zero discrepancies remain.**

#### Validation Procedure (per requirement)

1. **Re-read the original source section** - load the converted markdown from Phase 1 and locate the section/page that maps to this requirement (using the `Source Section` field in the spec).

2. **Compare spec against source** - for each spec file (`ccb-hu-tm-specs/ia/<EPIC>/<REQ-ID>/spec.md`), check:

   | Check | Pass Criteria | Fail Action |
   |-------|--------------|-------------|
   | **Completeness** | Every detail, constraint, business rule, data point, and example in the source section is present in the spec | Add missing details to spec |
   | **Verbatim fidelity** | The Description section is character-for-character identical to the source document content (after markup conversion). No paraphrasing, rewording, restructuring, summarising, or interpretation has occurred | Replace the entire Description with the original source text |
   | **Scope fidelity** | Spec does not introduce requirements, acceptance criteria, or constraints NOT in the source | Remove or flag as "Agent-inferred - verify with stakeholder" |
   | **Image coverage** | All figures/diagrams referenced in the source section are linked in the spec's Images section | Copy missing images, add references |
   | **Data accuracy** | Numbers, thresholds, field names, API paths, and enums match the source exactly | Correct to match source |
   | **Verbatim artifacts** | Every XML payload, API example, SQL block, JSON/YAML snippet, data mapping table, error code table, CLI command, and protocol message in the source section appears verbatim (character-for-character) in the spec's "Verbatim Technical Artifacts" section AND in the Proposed Jira Story description | Copy the missing artifact from the source into both the spec and the Jira story description inside a fenced code block |
   | **Assumption alignment** | Spec assumptions match those stated in the source, no fabricated assumptions | Remove fabricated, add missing |

3. **Record discrepancies** in a validation log:
   ```markdown
   ## Spec Validation Log - Iteration <N>
   
   | REQ-ID | Check | Issue | Action Taken |
   |--------|-------|-------|-------------|
   | REQ-001 | Completeness | Missing field mapping table from Section 3.2 | Added table to Description |
   | REQ-003 | Scope fidelity | AC-4 not in source document | Removed, flagged as inferred |
   | REQ-005 | Image coverage | Figure 5.1 not referenced | Copied to REQ-005/images/, added link |
   ```

4. **Apply fixes** - edit the spec files to resolve every discrepancy found.

5. **Re-run comparison** - repeat steps 1-4 with the updated spec files. Continue until an iteration produces **zero discrepancies**.

6. **Append validation summary** to `ccb-hu-tm-specs/ia/<EPIC>/overview.md`:
   ```markdown
   ## Spec Validation
   - **Iterations**: <N>
   - **Total Discrepancies Found**: <count>
   - **Final Status**: All specs validated against source ✓
   ```

**Safety limit:** Maximum 5 iterations. If discrepancies remain after 5 iterations, list them as unresolved in the overview.

### Phase 4c: CROSSCHECK - Recursive Validation of AC and TN Against Source + Nova-RAG

**Goal:** Ensure Acceptance Criteria and Technical Notes are both comprehensive and accurate by cross-referencing against the original source document AND the live codebase (via Nova-RAG). This phase catches:
- ACs that are too vague or miss edge cases present in the source
- TNs that reference incorrect class names, method names, or file paths
- Missing ACs for business rules clearly stated in the source
- TNs that omit relevant codebase files discoverable via Nova-RAG

**This phase runs in a loop until zero discrepancies remain (max 3 iterations).**

#### 4c.1 Acceptance Criteria Cross-Check (per requirement)

For each requirement that has Acceptance Criteria (skip placeholders with no deliverables):

1. **Re-read the source section** for this requirement.
2. **Extract every testable condition** from the source:
   - Every "if X then Y" statement
   - Every error handling path (e.g. "non-HTTP 200 response → no retry")
   - Every data value constraint (e.g. "in KB for Data", "ISO 8601 UTC")
   - Every negative case (e.g. "will NOT be shown for CCS subscriptions")
   - Every comparison/threshold (e.g. "NV < Current Amount → Debit")
3. **Map each condition to an existing AC.** If a condition has no corresponding AC, flag it as MISSING.
4. **Check each existing AC against the source.** If an AC describes something not in the source, flag it as SCOPE_EXPANSION.
5. **Verify AC specificity.** Each AC must contain enough detail for a tester:
   - BAD: "System handles errors correctly" - too vague
   - GOOD: "WHEN `/subscriptions/top-up` returns non-HTTP 200, THE system SHALL NOT retry and SHALL log error in event log"
6. **Run Nova-RAG search** for any technical terms in the AC (field names, API paths, model names) to confirm they match codebase reality:
   ```
   mcp_nova-rag_search(query="<field/class/path from AC>", filters={"source_name": ["<relevant-repo>"]})
   ```
   If the AC uses a term not found in the codebase, correct it to match the actual codebase term.

#### 4c.2 Technical Notes Cross-Check (per requirement)

For each requirement that has Technical Notes (skip placeholders):

1. **For every class name mentioned in TN**, run a Nova-RAG search to verify it exists:
   ```
   mcp_nova-rag_search(query="<ClassName>", filters={"file_extension": [".java"]})
   ```
   - If found: verify the field names, method signatures, and package path match
   - If NOT found: remove or correct the reference
2. **For every method name mentioned**, verify it exists in the claimed class.
3. **For every file path mentioned**, verify it exists in the claimed scope/repository.
4. **Search for additional relevant files** not yet mentioned:
   - Search for the API endpoint path to find controller/client/mock files
   - Search for model class names to find request/response DTOs
   - Search for test files to find existing test patterns
5. **Add any newly discovered relevant files** to the TN with brief descriptions.
6. **Verify implementation patterns**: If TN says "follow pattern X from class Y", confirm that class Y actually uses pattern X.

#### 4c.3 Record and Resolve

1. Log all discrepancies found:
   ```markdown
   ## AC/TN Cross-Check Log - Iteration <N>
   
   | REQ-ID | Section | Issue | Action |
   |--------|---------|-------|--------|
   | CA_23 | AC | Missing AC for error handling path | Added: "WHEN /subscriptions/top-up fails, THE system SHALL log error..." |
   | CA_25 | TN | Referenced GrantDetails.java but actual model is AdjustBalanceRequest | Corrected model reference |
   | CA_27 | TN | Mock file InventoryManagementServiceMock.java not mentioned | Added mock file reference |
   ```
2. Apply fixes to spec files and/or Jira ticket descriptions.
3. Re-run checks until zero discrepancies in an iteration.

**Safety limit:** Maximum 3 iterations. If discrepancies persist, list them and flag to user.

---

### Phase 4d: GUARD RAILS - Pre-Ticket Quality Gates

**Goal:** Final quality sweep before ticket creation. These gates catch residual issues that slip through Phases 4b/4c and prevent broken or incomplete data from reaching Jira.

**Run this phase once after 4c completes. All gates run on every `IN_SCOPE` spec file.**

#### GR-1: Residual Placeholder Scan

Scan every spec file for placeholder tokens that should have been resolved during earlier phases.

1. **Pattern match** each spec file for these placeholder indicators:
   - `<TODO>`, `<TBD>`, `[TODO]`, `[TBD]`, `{{...}}` (template variables)
   - `<placeholder>`, `<PLACEHOLDER>`, `[PLACEHOLDER]`
   - `<insert ...>`, `<add ...>`, `<specify ...>`
   - `___` (triple underscore blanks)
   - Lines containing only `...` (ellipsis-only lines indicating incomplete content)

2. **Exclude false positives:**
   - Fenced code blocks where `{{...}}` may be valid syntax (e.g., Handlebars templates in verbatim artifacts)
   - Markdown format indicators like `<details>`, `<summary>`

3. **For each placeholder found:**
   - Attempt resolution: re-read the source document section for the missing information
   - If resolvable: replace the placeholder with actual content
   - If NOT resolvable (info genuinely missing from source): replace with `⚠ UNRESOLVED: <original-placeholder> - information not in source document`

4. **Log:** `{"action": "guard_placeholder_scan", "target": "<REQ-ID>/spec.md", "result": "success|failure", "detail": {"found": <count>, "resolved": <count>, "unresolved": <count>}}`

5. **Gate pass condition:** Zero unresolved placeholders, OR all unresolved ones are explicitly marked with the `⚠ UNRESOLVED:` prefix.

#### GR-2: Overview Structural Integrity Check

Verify that `overview.md` has not been corrupted or left incomplete during iterative edits.

1. **Required sections** - confirm the following headings exist (in order):
   - `# Impact Assessment Analysis: <EPIC-KEY>`
   - `## Source Document` (with File, Version, Date, Analyzed fields)
   - `## Requirements Summary` (with the markdown table)
   - `## Out of Scope`
   - `## Assumptions`

2. **Table completeness** - verify the Requirements Summary table has:
   - A row for EVERY extracted requirement (from Phase 2), regardless of scope
   - No empty cells in Req ID, Title, or Status columns
   - Status values are one of: `New`, `Existing (<KEY>)`, `Spec only - no ticket`, `Spec only - not approved`, `OUT_OF_SCOPE`

3. **Cross-reference** - every `IN_SCOPE` requirement with `New` status must have a corresponding spec file at `ccb-hu-tm-specs/ia/<EPIC>/<REQ-ID>/spec.md`

4. **Fix any issues** found (missing rows, broken table formatting, missing sections).

5. **Log:** `{"action": "guard_overview_integrity", "result": "success|failure", "detail": {"sections_ok": true|false, "table_rows": <count>, "missing_specs": [<list>]}}`

#### GR-3: Stale Nova-RAG Reference Check

Verify that codebase references in Technical Notes are still valid at the point of ticket creation (the codebase may have changed since Phase 3b/4c ran).

1. **Extract all codebase references** from each spec file's Technical Notes section:
   - Class names (e.g., `BillingPartnerClient`, `AdjustBalanceRequest`)
   - File paths (e.g., `cis-hu-tm-java:billing_partner-client/src/main/.../BillingPartnerClient.java`)
   - Method signatures (e.g., `selectedBalancesSearch()`)

2. **Spot-check a sample** - for efficiency, validate up to 3 key references per spec file (prioritise classes and file paths over method names):
   ```
   mcp_nova-rag_search(query="<ClassName>", filters={"source_name": ["<repo>"]}, top_k=3)
   ```

3. **For each reference:**
   - **Found**: Mark as valid - no action needed
   - **Not found**: Mark as potentially stale. Re-search with broader terms (partial name, related terms).
     - If re-search finds a renamed/moved equivalent: update the TN reference
     - If genuinely gone: add a warning annotation: `⚠ STALE: <reference> not found in current codebase index - verify manually`

4. **Log:** `{"action": "guard_stale_ref_check", "target": "<REQ-ID>", "result": "success|warning", "detail": {"checked": <count>, "valid": <count>, "stale": <count>, "updated": <count>}}`

5. **Gate pass condition:** All references either valid or explicitly marked as `⚠ STALE`. Does NOT block ticket creation - stale markers are informational.

#### GR-4: Source Tracing for Codebase References

Ensure every codebase reference in Technical Notes has a provenance annotation showing WHERE in the Nova-RAG results it was discovered.

1. **For each codebase reference in TN**, verify it has a source-tracing comment in the format:
   ```markdown
   - `cis-hu-tm-java:billing_partner-client/.../BillingPartnerClient.java`
     <!-- nova-rag: query="BillingPartnerClient", repo="cis-hu-tm-java", chunk_id="abc123", confidence=0.92 -->
   ```

2. **If missing** (references added in Phase 3b/4c without tracing): re-run the Nova-RAG query for the reference and add the tracing comment with:
   - `query`: the search query used
   - `repo`: the source repository
   - `chunk_id`: the RAG chunk identifier (from `get_chunks` or search result metadata)
   - `confidence`: the similarity score (if available from search results)

3. **Purpose**: Source tracing enables:
   - Auditors to verify that TN content was RAG-grounded (not hallucinated)
   - Future sessions to skip re-searching already-verified references
   - Staleness detection (chunk_id can be checked against current index)

4. **Log:** `{"action": "guard_source_tracing", "target": "<REQ-ID>", "result": "success|failure", "detail": {"references": <count>, "traced": <count>, "added": <count>}}`

5. **Gate pass condition:** Every codebase reference has a tracing comment. This gate is MANDATORY - do not proceed to Phase 5 until all references are traced.

#### GR-5: Description Verbatim Fidelity (Final Check)

Final verification that the Description section of each spec file is still character-for-character identical to the source document content. This catches drift introduced by Phase 4c edits (which may have inadvertently touched the Description while fixing AC/TN).

1. **For each `IN_SCOPE` spec file**, extract the `## Description` section (between the heading and the next `##` heading).

2. **Re-read the source document section** that maps to this requirement (using the `Source Section` field in the spec).

3. **Perform a multi-level comparison** between the spec Description and the source content (after markup conversion to Markdown):

   **Level A — Structure check:**
   - Count bullet points (`- ` or `* ` lines) in source vs spec. If spec has fewer bullets → `STRUCTURE_MISMATCH` (bullets were likely merged into prose)
   - Count numbered list items (`1. `, `2. `, etc.) in source vs spec. Fewer in spec → `STRUCTURE_MISMATCH`
   - Count paragraphs (text blocks separated by blank lines) in source vs spec. Significantly fewer in spec → `STRUCTURE_MISMATCH`
   - If structure mismatch is detected, the Description was rewritten — flag and replace immediately without proceeding to Level B

   **Level B — Content check (paragraph-by-paragraph):**
   - For each paragraph/bullet in the source, verify a character-match exists in the spec (allowing only whitespace normalization and Markdown formatting differences like `**bold**` vs `__bold__`)
   - If a source paragraph/bullet has NO match in the spec → `CONTENT_DROPPED`
   - If the spec contains paragraphs NOT present in the source → `CONTENT_ADDED` (agent inserted its own text)

   **Level C — Paraphrase detection:**
   - If a source sentence appears in a different form (synonyms, passive→active voice, merged into another sentence) → `PARAPHRASED`
   - Common failure pattern: agent converts bullet list items into flowing prose paragraphs. Detect by checking if the spec has fewer list items but more paragraph text covering similar topics

   - Ignore whitespace-only differences (trailing spaces, blank line count)
   - Ignore Markdown formatting differences that don't change content (e.g., `**bold**` vs `__bold__`)
   - Flag ANY content-changing difference: word substitutions, deletions, additions, reordering, paraphrasing

4. **For each discrepancy found:**
   - **Replace the entire Description** with the original source text (same as Phase 4b "Verbatim fidelity" fail action)
   - Do NOT attempt partial patches - always overwrite from source to prevent cascading drift

5. **Log:** `{"action": "guard_verbatim_fidelity", "target": "<REQ-ID>/spec.md", "result": "success|failure", "detail": {"diffs_found": <count>, "reset_from_source": true|false}}`

6. **Gate pass condition:** Zero content-changing differences across all spec files. This gate is MANDATORY - if any spec fails, it is reset from source before proceeding.

> **Known failure mode:** LLMs naturally paraphrase and restructure text. The most common GR-5 violation is converting bullet lists into flowing prose paragraphs — the "meaning" is preserved but the structure and exact wording are lost. This violates verbatim fidelity. The structure check (Level A) exists specifically to catch this pattern early. If Level A fails, do NOT attempt to salvage the spec — replace the entire Description from source.

#### Guard Rails Summary Output

After all gates complete, output to user:
```
✓ GR-1: Placeholder scan - <N> specs clean, <M> unresolved placeholders
✓ GR-2: Overview integrity - all sections present, <N> rows verified
✓ GR-3: Stale ref check - <valid>/<total> references valid, <stale> stale
✓ GR-4: Source tracing - <traced>/<total> references traced
✓ GR-5: Verbatim fidelity - <N> specs verified against source
```

If any gate has warnings: `⚠ GR-<N>: <summary of issues>`

---

### Phase 5: AUTO-PROCEED - Validation and Component Inference

**Goal:** Validate specs, auto-infer components, and proceed directly to ticket creation. No user prompts in this phase.

1. **Log the overview** - output the `overview.md` summary table with all `IN_SCOPE` requirements and their gap analysis status to the chat. If a requirement filter was applied, note it:
   ```
   Requirement filter active: processing <N> of <M> total requirements.
   ```

2. **Determine which requirements get tickets** - automatically, based on the invocation arguments:
   - If the user provided **Requirement IDs** (fourth parameter), create tickets only for those `IN_SCOPE` requirements that have deliverables and don't already have tickets.
   - If **no Requirement IDs** were provided, create tickets for **all** `IN_SCOPE` requirements that have deliverables and don't already have tickets.
   - Requirements classified as `NO_DELIVERABLES`, `EXISTING` (already have tickets), or `OUT_OF_SCOPE` are skipped automatically.

3. **Auto-infer Component assignment** - use the **Component Inference Rules** below to map each requirement's Technical Notes content to components. Apply the inferred components directly - do NOT prompt the user for confirmation. Store the component(s) for use in Phase 6 ticket creation.

4. **Proceed to Phase 6** - no user approval gate. Continue directly to ticket creation.

#### Component Inference Rules

When the agent infers components (option 3 above), apply the following mapping. Multiple components may apply to a single ticket. Components indicate **test scope** - a component should be included if the requirement has a scenario that needs to be tested via that component's application, even if the code changes happen in a different layer.

> **⚠ Prefix-based overrides — checked FIRST, before any content/signal analysis.**
> If the requirement ID matches a prefix below, set the listed component and skip content-signal inference for that component slot:
>
> | Requirement ID Prefix | Mandatory Component | Rationale |
> |---|---|---|
> | `RP_xx` | **Report** | RP = Reporting requirement category. Always maps to the `Report` component regardless of Technical Notes content. Never assign `Care` or any other component in place of `Report` for `RP_` requirements. |
>
> Only after applying prefix overrides should the content-signal table below be consulted for **additional** components (e.g. an RP_ ticket may also need `Care` if the report is accessible from the Hub.net Care UI).

| Signal in Requirement / TN | Component | Rationale |
|---|---|---|
| Scenario tested via Hub.net Care (wizards, SOs, .Net screens) - e.g. Financial Transaction Wizard, Payment Deferral Wizard, Replacement Order, Network Request SO, Balance Adjustment SO | **Care** | Hub.net (HUB.net) is the agent-facing Care application; include whenever a Care UI test path exists |
| Java `billing-partner` client/model, `/subscriptions/*` or `/accounts/*` endpoints, `BillingPartnerClient`, or any billing-partner API call | **REST API** | Billing-partner REST API integration |
| Java `selfcare`, `SelfCareWS.*`, SCWS entry points, `hub_selfcare`, or SCWS-triggered flows (e.g. `maintainPayment`) | **SCWS** | Self Care Web Services entry points |
| OWS request references, `Ordering Web Services`, OWS-triggered SO creation | **OWS** | Ordering Web Services |
| Java Netcracker client/services, `NetcrackerClient`, `NetcrackerController`, or Netcracker API calls | **REST API** | Netcracker REST integration |
| `CCSConverter`, usage handlers, `UsageSummaryBuilder`, or cross-cutting REST API code changes | **REST API** | Cross-cutting REST API code changes |
| LARC module references, `Variable5Calculator`, `SystemPropertyService` | _(no separate component)_ | LARC is a supporting module within the Java layer, not a standalone component |
| Configuration-only changes, property keys | **Configuration** | If the only change is configuration |

**Rules:**
- **Care = test scope, not code layer.** Include Care whenever the requirement describes a scenario that is tested through the Hub.net Care UI (wizard, SO, screen), regardless of whether the actual code change is in Java, PL/SQL, or .NET.
- If a requirement has an SCWS entry point (e.g. `SelfCareWS.maintainPayment()`), add **SCWS** even if Care and REST API are already assigned.
- If a requirement can be triggered via OWS (e.g. OWS replacement order), add **OWS** even if Care is already assigned.
- Requirements with `no-deliverables` or `Cancelled` status should have no components.
- When uncertain, apply the best-match component(s) and note the uncertainty in the ticket's Technical Notes.


### Phase 6 onwards: JIRA TICKET CREATION AND VALIDATION

> **⛔ MANDATORY SKILL LOAD — DO NOT PROCEED WITHOUT THIS STEP**
>
> **STOP. You MUST load the `ccb-hu-ia-jira` skill by reading `skills/ccb-hu-ia-jira/SKILL.md` IN FULL before executing ANY Phase 6 action.**
>
> Do NOT rely on conversation history, summarised context, or memory of previous skill loads. Context compaction during long sessions strips skill content — the detailed ADF templates, warning panel structures, image embedding steps, field population rules, and validation checks will be LOST if you proceed from memory.
>
> **Action:** Call `read_file` on `skills/ccb-hu-ia-jira/SKILL.md` NOW. Wait for the full content to load. Then proceed with Phase 6.
>
> The `ccb-hu-ia-jira` skill covers:
> - **Phase 6**: Create Tickets (ADF population, image handling, hyperlinking)
> - **Phase 6a**: Standard Tasks
> - **Phase 6b**: Validate Tickets
> - **Phase 6c**: Create Issue Links
>
> **Log:** `{"action": "skill_load", "target": "ccb-hu-ia-jira", "phase": "6"}`
>
> After Phase 6c completes, continue below with Phase 7.

---

### Phase 7: SUMMARY REPORT

After all tickets are created, validated, and formatted:

1. **Update `ccb-hu-tm-specs/ia/<EPIC>/overview.md`** with final status:
   ```markdown
   ## Ticket Creation Summary
   | Req ID | Title | Jira Action | Ticket Key |
   |--------|-------|-------------|------------|
   | REQ-001 | ... | Created | PROJ-101 |
   | REQ-002 | ... | Existing | PROJ-50 (comment added) |
   | REQ-003 | ... | Created | PROJ-102 |
   ```

2. **Present final summary** to the user:
   - Total requirements extracted
   - Tickets created (with links)
   - Existing tickets updated (with links)
   - Issue links created (count by link type)
   - Requirements needing manual attention
   - Images requiring manual upload

---

### Phase 8: SYNC TICKETS → SPECS (On-Demand Only)

**This phase is NOT part of the default workflow.** It runs only when the user explicitly asks to sync Jira ticket content back to spec files (e.g. after manual ticket edits or post-creation AC/TN elaboration).

**Goal:** Update spec files to reflect the current state of their corresponding Jira tickets, so that spec files remain the single source of truth after any post-creation ticket modifications.

#### When to Use

- After AC or TN sections have been elaborated or rewritten directly on Jira tickets
- After a user manually edits ticket descriptions and wants specs to match
- When the user explicitly requests: "sync tickets to specs", "update spec files from Jira", or similar

#### Sync Procedure (per ticket)

1. **Discover tickets to sync** - do NOT limit to `_created_tickets.json`. Instead:
   - Enumerate all subdirectories under `ccb-hu-tm-specs/ia/<EPIC>/` that contain a `spec.md` file. Each subdirectory name is a `<REQ-ID>`.
   - For each `<REQ-ID>`, search Jira using JQL to find the corresponding ticket:
     ```
     project = HTM AND "Epic Link" = <EPIC> AND summary ~ "<REQ-ID>" ORDER BY created ASC
     ```
     OR if the spec contains an `**Existing Ticket(s)**` entry under `## Gap Analysis`, use that key directly.
   - If multiple tickets match, prefer the one whose summary starts with the REQ-ID (e.g. `CA_23 -`).
   - If no ticket is found for a REQ-ID, skip it and note it in the report.

2. **Fetch each ticket** using `atlassian/atlassian-mcp-server/getJiraIssue` with `expand=renderedFields` to get the current description.

3. **Load the corresponding spec file** - `ccb-hu-tm-specs/ia/<EPIC>/<REQ-ID>/spec.md`.

4. **Extract AC and TN from the ticket:**
   - Parse `customfield_10800` (Acceptance Criteria field) - extract the User Story and all AC bullet items (stripping ADF checkbox markup if present)
   - Parse the "Technical Notes (from Codebase Analysis)" section from the Description field - extract all content (paragraphs, bullet lists, bold headers)
   - Skip warning panels (these are AI-generated disclaimers, not content)

5. **Update three sections in the spec file:**

   | Spec Section | Source from Ticket | Format |
   |---|---|---|
   | `## Acceptance Criteria` | AC bullet items from `customfield_10800` | Markdown bullets with WHEN...SHALL pattern |
   | `### Acceptance Criteria (→ customfield_10800)` (under Proposed Jira Story) | User Story + AC bullet items from `customfield_10800` | User Story + Markdown checkboxes `- [ ] <summary>` |
   | `### Technical Notes` (under Proposed Jira Story) | TN content from Description | Markdown with bold headers, bullets, code spans |

6. **Preserve non-AC/TN content** - do NOT touch other spec sections (Description, Gap Analysis, Dependencies, Images, etc.).

7. **Skip tickets with no AC/TN** - placeholder tickets (e.g. SU_04, SE_01) where the source states no deliverables should not be modified.

#### Validation After Sync

1. **Diff check** - after updating, verify each spec file has no duplicate AC or TN items.
2. **Readability check** - verify AC items are proper sentences (WHEN...SHALL or equivalent), not terse fragments.
3. **Report** - list all spec files updated with a count of AC and TN items synced.

#### Safety Rules

- **Never overwrite the `## Description` section** - this is verbatim source document content and must not be changed by ticket sync.
- **Never overwrite `## Gap Analysis`** - this is codebase analysis from the original run.
- **Never sync if the ticket description is empty or malformed** - report the issue and skip.
- **Always read the spec file before writing** - use `replace_string_in_file` to surgically update only the AC/TN sections.

---

## Quality Standards

- Every requirement MUST trace back to a specific document section
- Every spec file MUST include gap analysis results
- Every spec file MUST include Nova-RAG codebase findings when available (file paths, repository, relevant patterns)
- Every Jira ticket MUST reference the source requirement ID
- Images MUST be preserved, attached to Jira tickets, and rendered inline with appropriate sizing
- NEVER create duplicate Jira tickets
- ALWAYS verify existing tickets before creating new ones
- ALWAYS use Nova-RAG to validate terminology and discover existing implementations before generating specs
- Use EARS patterns for acceptance criteria where possible
- Specs MUST be recursively validated against source document before user review (Phase 4b)
- Jira tickets MUST be recursively validated against spec files after creation (Phase 6b)

### Jira Ticket Formatting Standards

- **Tables**: Use Jira wiki syntax (`||header||` / `|cell|`), never Markdown-style tables
- **Images**: Always include explicit width - diagrams 800px, screenshots/wizards 700px, API flows 700px, tables 600px, icons 200px. Place inline with `_Figure: <desc>_` caption. All images MUST be left-aligned (ADF `mediaSingle` layout = `"align-start"`) with correct aspect-ratio height (not the default 183px).
- **Code blocks**: ALL code, payloads, JSON, XML, SQL, API examples MUST use `{code:<lang>}...{code}`
- **Inline code**: Field names, method names, table names use `{{monospace}}`
- **No scope creep**: Ticket content must not exceed what is in the spec file

## Error Handling

| Error | Action |
|-------|--------|
| Document cannot be parsed | Report error, suggest manual conversion, ask user for alternative format |
| Nova-RAG healthcheck fails | Set `nova_rag_available = false`. Skip Phases 0 discovery, 2 terminology validation, 3b codebase gap analysis, and 4 technical notes enrichment. Note "CODEBASE: Not analyzed (Nova-RAG unavailable)" in every spec |
| Nova-RAG search returns no results | Try broader query terms, remove filters, try alternate `source_name` values. If still empty, note "CODEBASE: No matches found" for that requirement |
| Nova-RAG get_chunks fails | Fall back to search snippets only. Note "Full context unavailable" in findings |
| Jira MCP unavailable | Generate all specs but skip ticket creation, save proposed tickets in specs |
| Image extraction fails | Note missing images in spec, proceed without them |
| Epic not found | Ask user to verify the epic key |

## Example Invocation

```
@ia-helper docs/Quote-v1.0.docx PROJ-41000
```

This will:
1. Initialize Nova-RAG - healthcheck + discover available indexes
2. Convert `Quote-v1.0.docx` to markdown, extracting images
3. Parse all requirements; validate terminology against codebase via Nova-RAG
4. Search Jira for existing tickets under PROJ-41000
5. Search codebase via Nova-RAG for existing implementations (multi-layered: semantic, filtered by file type, filtered by repo, schema-specific)
6. Generate spec files under `ccb-hu-tm-specs/ia/PROJ-41000/` with Nova-RAG-enriched technical notes
7. Recursively validate specs against source document until no discrepancies
8. Present for user review
9. On approval, create Jira stories under PROJ-41000
10. Recursively validate tickets against specs (formatting, images, code blocks, scope)
11. Discover available Jira link types, then create formal issue links (dependencies, relates, blocks, etc.) between tickets
12. Present final summary with validation results and link creation report

> **Phase 8 (on-demand):** If asked to sync ticket changes back to specs, run `Phase 8: SYNC TICKETS → SPECS` to update spec files from current Jira ticket content.

<required>
**On activation:**
1. Use `manage_todo_list` to plan IA analysis phases — mark in-progress before starting, completed immediately after finishing.
2. Parse the provided IA/SOW document and extract structured requirements.
3. Perform gap analysis against existing Jira tickets and codebase via RAG.
4. Generate per-requirement spec files and create Jira user stories under the epic.
</required>
