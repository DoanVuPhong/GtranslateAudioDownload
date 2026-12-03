---
name: ccb-hu-ia-jira
description: "Use when creating Jira tickets during the ia-analysis workflow (Phase 5 to 6 boundary). Triggered for ADF field population, image embedding, standard delivery tasks, ticket validation, and issue link creation."
---

## When to Use

- When creating Jira tickets during the ia-analysis workflow (Phase 5-6 boundary)
- When populating ADF fields, embedding images, or creating issue links
- When adding standard delivery tasks or validating ticket structure


# IA Jira Creation Skill

## Purpose

Handles all Jira-facing operations for the `ccb-hu-ia-analysis` workflow: creating Story and Task tickets with full ADF content, populating custom fields, attaching and embedding images, creating standard delivery tasks, validating ticket quality, and creating formal issue links.

## Context Expected from ccb-hu-ia-analysis

This skill is loaded at the Phase 5→6 boundary by `ccb-hu-ia-analysis`. The following session variables must already be set:

| Variable | Source Phase |
|---|---|
| `epic_key`, `epic_project`, `epic_summary` | Phase 0a |
| `field_schema` | Phase 0e |
| `created_tickets` set | Phase 0b (pre-populated from manifest) |
| `nova_rag_available` flag | Phase 0c |
| Spec files at `ccb-hu-tm-specs/ia/<EPIC-KEY>/<REQ-ID>/spec.md` | Phase 4 |
| Approved requirements list | Phase 5 output |

After Phase 6c completes, return to `ccb-hu-ia-analysis` for Phase 7 (Summary Report) and Phase 8 (Sync, on-demand).

---

### Phase 6: CREATE TICKETS - Jira User Stories

**Goal:** Create Jira tickets for approved requirements, or report on existing ones that need modification.

#### Jira Site URL

Derive the Jira site base URL dynamically at the start of Phase 6 by using `atlassian/atlassian-mcp-server/getAccessibleAtlassianResources` or extracting it from the epic's `self` URL returned in Phase 3. Store as `<JIRA-SITE>` and use throughout Phases 6, 6b, and 7 for all ticket links. Do NOT hardcode any Jira domain.

#### Field Schema Enforcement

Before creating any ticket, consult the `field_schema` map built in Step 0e. For each ticket:
1. Determine the issue type (Story or Task).
2. Check which custom fields are available for that issue type.
3. **Skip setting any field marked `false`** in the schema map - do NOT include it in `createJiraIssue` or `editJiraIssue` calls.
4. After creation, add a comment listing any omitted fields and their intended content.
5. Log an audit event for each omitted field: `{"action": "field_omitted", "target": "<TICKET-KEY>", "detail": {"field": "customfield_XXXXX", "reason": "not on screen"}}`

#### Jira Safety Guards

**CRITICAL - enforce these rules throughout Phase 6 and 6b:**

##### Ticket Ownership Tracking (Cross-Session)

The agent tracks which tickets it created using TWO mechanisms:

1. **Session set (`created_tickets`)** - every ticket key created in the current session is added immediately after creation. Pre-populated from manifest in Phase 0b.
2. **Label (`created-by-nova-agent`)** - every ticket created by this agent MUST include `created-by-nova-agent` in its labels at creation time.
3. **Manifest file** - after creating tickets, persist (or append to) `ccb-hu-tm-specs/ia/<EPIC-KEY>/_created_tickets.json`:
   ```json
   {
     "epic": "<EPIC-KEY>",
     "created": [
       { "key": "HTM-XXXXX", "req_id": "CA_23", "created_at": "2026-04-21T10:30:00Z" },
       { "key": "HTM-YYYYY", "req_id": "CR_01", "created_at": "2026-04-21T10:31:00Z" }
     ]
   }
   ```

##### Ownership Rules

A ticket is considered **agent-owned** if ANY of the following are true:
- Its key is in the current session’s `created_tickets` set, OR
- It has the `created-by-nova-agent` label AND is listed in the `_created_tickets.json` manifest for the current epic

Both conditions (label + manifest) must be checked - the label alone is not sufficient.

##### Edit Rules

1. **NEVER delete any Jira ticket** - do not call any delete issue API under any circumstance.
2. **Agent-owned tickets** may be edited via `editJiraIssue`, subject to the status guard below.
3. **Non-owned tickets** (not agent-created) are off-limits for edits. The agent may ONLY add comments via `addCommentToJiraIssue`.
4. **Status guard** - regardless of ownership, a ticket may ONLY be edited if its current status is **"To Do"**. If an agent-owned ticket has been moved out of "To Do" (e.g., "In Progress", "In Review", "Done"), the agent MUST NOT edit it. Instead:
   - Add a comment describing the intended changes
   - Report to the user: `"Ticket <KEY> is in '<status>' status and cannot be modified. Changes listed in comment."`
5. **Before every `editJiraIssue` call**, fetch the ticket’s current status and verify it equals "To Do" (case-insensitive). If not, fall back to comment-only mode for that ticket.

#### Build the Reference Map (before creating any ticket)

**CRITICAL: Build a complete requirement-to-ticket-key reference map BEFORE creating tickets.** This map is used to hyperlink every ticket key reference in descriptions at creation time.

1. Start with **existing ticket mappings** from Phase 3 gap analysis (e.g., `OF_10 → HTM-XXXXX`, `OF_13 → HTM-YYYYY`)
2. Include the **epic key** itself (e.g., `HTM-NNNNN`)
3. As each NEW ticket is created during this phase, **immediately add it to the map** (e.g., `CA_23 → HTM-ZZZZZ`)
4. Store both the requirement ID → ticket key mapping AND the Jira site URL for link construction

This map is used in two passes:
- **First pass**: When creating each ticket, hyperlink all references to tickets that are already known (existing + previously created in this batch)
- **Second pass**: After all tickets are created, re-edit earlier tickets to hyperlink forward references (tickets created later in the batch)

#### Error Recovery: Partial Ticket Creation Failures

If a Jira API error interrupts ticket creation mid-batch (e.g., 12 of 20 tickets created before a 429/500/timeout), the agent MUST:

1. **Persist the manifest immediately** - save `_created_tickets.json` with all tickets created so far. This ensures no created tickets are orphaned.

2. **Log the failure** - append an audit event:
   ```json
   {"action": "error", "phase": "6", "detail": {"message": "<error message>", "tickets_created": <N>, "tickets_remaining": <M>, "last_successful": "<TICKET-KEY>", "next_req_id": "<REQ-ID>"}}
   ```

3. **Report to user with resume instructions:**
   ```
   ⚠ Ticket creation interrupted after <N>/<TOTAL> tickets.
   Error: <error message>
   
   Successfully created: <list of ticket keys>
   Remaining: <list of REQ-IDs not yet created>
   
   To resume: re-run with the same parameters and add REQ_ID filter: <comma-separated remaining IDs>
   The agent will detect existing tickets via _created_tickets.json and skip already-created ones.
   ```

4. **On re-invocation (resume mode):**
   - Phase 0b loads `_created_tickets.json` and populates `created_tickets` set
   - Phase 5 (AUTO-PROCEED) skips requirements whose REQ-ID already has a ticket in `created_tickets`
   - Phase 6 only creates tickets for requirements NOT already in the manifest
   - Phase 6b validates ALL tickets (existing + newly created) to ensure consistency

5. **Rate-limit back-off:** If the error is HTTP 429 (Too Many Requests):
   - Wait 60 seconds (inform user: "Rate limited by Jira API, waiting 60s before retry...")
   - Retry the failed ticket creation once
   - If still failing after retry, fall through to step 3 above

6. **Never attempt automatic rollback** - do NOT delete any created tickets on failure. Partial creation is always preferable to cleanup that may delete tickets someone has already started working on.

---

#### API Throttling (Proactive Rate-Limit Prevention)

Atlassian Cloud enforces rate limits (~100 requests/minute for REST API, lower for some endpoints). A typical IA run with 20 requirements generates 200+ API calls (create + edit + comment + attach + link per ticket). To prevent hitting limits:

1. **Request budget estimation** - at the start of Phase 6, calculate the estimated API call count:
   - Per NEW ticket: ~6 calls (create + editJiraIssue for ADF fields + addComment provenance + attachment upload + attachment ID mapping + ADF embed edit)
   - Per EXISTING ticket: ~2 calls (addComment + optional editJiraIssue)
   - Phase 6a standard tasks: ~12 calls (1 search + up to 10 creates + 1 manifest save)
   - Phase 6b validation: ~2 calls per ticket (getJiraIssue + potential editJiraIssue)
   - Phase 6c links: ~1 call per link
   - Total estimate: `(new_count × 6) + (existing_count × 2) + 12 + (total × 2) + link_count`

2. **Pacing strategy:**
   - If estimated total < 50 calls: no throttling needed
   - If estimated total 50–100 calls: insert a 1-second pause between ticket creation batches (every 5 tickets)
   - If estimated total > 100 calls: insert a 2-second pause between every Jira API call
   - Log: `{"action": "rate_limit_backoff", "detail": {"strategy": "paced", "estimated_calls": <N>, "pause_ms": <M>}}`

3. **Respect `Retry-After` header:** If any Jira API response includes a `Retry-After` header (seconds) or `X-RateLimit-Reset` header, wait that duration before the next call. Override the pacing strategy with the server-specified delay.

4. **Exponential back-off for consecutive errors:**
   - 1st 429/503: wait 60s
   - 2nd consecutive 429/503: wait 120s
   - 3rd consecutive 429/503: abort and fall through to Error Recovery (step 3)

---

#### For NEW Requirements (no existing ticket):

0. **Read the spec file** - before creating any ticket, call `read_file` on `ccb-hu-tm-specs/ia/<EPIC-KEY>/<REQ-ID>/spec.md`. This is MANDATORY and must be done for EVERY requirement, even when Phase 4 was completed in the same session. The spec file is the authoritative source of truth for ticket content. Extract the following sections from the file:
   - **`## Description`** → used verbatim as the Jira Description field
   - **`## Acceptance Criteria`** → used for `customfield_10800`
   - **Technical Notes** under `## Proposed Jira Story` → used for `customfield_25835`
   - **Summary line** under `## Proposed Jira Story` → used as the Jira Summary field
   - **Priority**, **Issue Type**, and **Labels** → used for their respective Jira fields
   - **`## Images`** → used to identify images to attach
   - **`## Verbatim Technical Artifacts`** → appended to Technical Notes in `customfield_25835`
   If the spec file does not exist at that path, **STOP for this requirement** and log: `{"action": "error", "phase": "6", "req_id": "<REQ-ID>", "detail": "Spec file not found at ccb-hu-tm-specs/ia/<EPIC-KEY>/<REQ-ID>/spec.md - run Phase 4 first"}`. Do NOT create a ticket without a spec file.

1. **Create the Jira issue** using `atlassian/atlassian-mcp-server/createJiraIssue`:
   - **Project**: Extract from the epic key (e.g., `PROJ` from `PROJ-40000`)
   - **Issue Type**: Determined by requirement category prefix:
     - `CA_xx`, `CR_xx` → **Story** (issue type id: `10000`)
     - `SU_xx`, `SE_xx` (with deliverables) → **Task** (issue type id: `10001`)
   - **Parent (Epic Link)**: Use the `parent` parameter (e.g. `"HTM-35997"`) to link the issue under the epic. Do NOT use `customfield_10014` - it is not on the HTM create screen and will fail with "Field cannot be set".
   - **Summary**: Format depends on issue type:
     - **Story** (`CA_xx`, `CR_xx`): `<REQ-ID> - <exact quote section title, verbatim>` (e.g. `CA_23 - Top Ups for Pay Monthly`). **Do NOT include a prefix for Stories.**
     - **Task** (`SU_xx`, `SE_xx` with deliverables): `<PREFIX> - <REQ-ID> - <exact quote section title, verbatim>` (e.g. `BEI - SU_01 - Regression Test Support`). Prefix derived per Phase 6a "Prefix Derivation".
     - The title must match the source document section heading exactly - nothing appended.
   - **Description**: Compose the Jira description using the spec's `## Description` section. Include: **ONLY verbatim source document content copied character-for-character from the source document**. NEVER paraphrase, reword, restructure, summarise, simplify, or rephrase any part of the description - the text must be identical to the source after markup format conversion. Do NOT include Technical Notes, User Story, Acceptance Criteria, or Related sections - Technical Notes go into `customfield_25835`, AC goes into `customfield_10800`. All known ticket references must be hyperlinked (see Hyperlinking Rules below). Images must be embedded as ADF `mediaSingle`/`media` nodes with `type: "external"` referencing the attachment content URL - see "Image Embedding via ADF Media Nodes" below. Do NOT use markdown `![image](image.png)` or wiki markup `!image.png|width=700!` for images - these produce broken `type: "external"` nodes.

     > **⚠ ADF List Formatting (MANDATORY)** — If the source document contained bullet or numbered list items (identified by `- ` prefixes in `source.md`, or `w:pStyle="ListParagraph"` / `w:numPr` in the DOCX XML), they MUST be represented as ADF `bulletList`/`listItem` nodes — NOT as a sequence of flat `paragraph` nodes. Using flat paragraphs for list items silently drops all visual bullet formatting in Jira.
     >
     > Correct ADF for a bullet list:
     > ```json
     > {
     >   "type": "bulletList",
     >   "content": [
     >     {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Item one"}]}]},
     >     {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Item two"}]}]}
     >   ]
     > }
     > ```
     > Any group of 2+ consecutive lines in `source.md` that begin with `- ` (or were identified as `ListParagraph` in Phase 1) must become a single `bulletList` node, not separate `paragraph` nodes.
     > **FORBIDDEN at the start of the description** — do NOT prepend any of the following boilerplate lines before the first verbatim paragraph:
     > - The ticket summary or requirement ID (e.g. `BL_15 - Usage EDR Load - Usage Refund Events`)
     > - A source metadata line (e.g. `Source: CHSOW-1 - CCS EDR Quote v1.7.docx ...`)
     > - A horizontal rule separator (`---`)
     >
     > The description MUST start directly with the first verbatim paragraph of source content from `## Description` in the spec file. Metadata (source document, version, date) belongs in the provenance comment, not the description field.

     > **⚠ Smart/Curly Quote Truncation Bug (CRITICAL)** — When `contentFormat: "markdown"` is used,
     > Jira's markdown→ADF converter **silently truncates any text node that contains Unicode
     > curly/smart quote characters** (`“` U+201C, `”` U+201D, `‘` U+2018, `’` U+2019).
     > Everything from the first curly quote to the end of the paragraph is silently dropped — no
     > error is returned, the field appears populated, but content is missing. This affects bullet
     > text, paragraph text, table cells — any text node passed through the markdown path.
     >
     > Source documents (DOCX) frequently contain curly/smart quotes from Microsoft Word's
     > auto-correct. The spec `source.md` will preserve them verbatim.
     >
     > **Prevention:** Before passing any text to `createJiraIssue`/`editJiraIssue` with
     > `contentFormat: "markdown"`, replace all curly/smart quotes with their straight ASCII
     > equivalents:
     > ```powershell
     > $text = $text -replace '\u201c|\u201d', '"'  # curly double quotes → straight "
     > $text = $text -replace '\u2018|\u2019', "'"  # curly single quotes → straight '
     > ```
     > Or build the description as raw ADF so Jira never processes the text through its markdown
     > converter (text nodes in ADF are never truncated).
     >
     > **Detection:** After ticket creation, check every long text node in the ADF against the
     > spec. If a bullet or paragraph ends mid-sentence at a point where the source text contains
     > a curly quote, the truncation bug has occurred. Fix via ADF surgery: fetch the ADF,
     > locate the truncated text node, append the missing portion with straight ASCII quotes, PUT.
   - **`customfield_25835`** (Technical Details): **Do NOT set in the initial `createJiraIssue` call** - rich-text custom fields require ADF JSON, not markdown. Set this field in a separate `editJiraIssue` call after creation (see "Post-Creation: Custom Field ADF Population" below). Populate with the Technical Notes content from the spec.
   - **`customfield_10800`** (Acceptance Criteria): **Do NOT set in the initial `createJiraIssue` call** - rich-text custom fields require ADF JSON, not markdown. Set this field in a separate `editJiraIssue` call after creation (see "Post-Creation: Custom Field ADF Population" below).
   - **`customfield_17829`** (Release Notes): **Do NOT set in the initial `createJiraIssue` call** - same ADF requirement as above. Set this field in the same `editJiraIssue` call after creation (see below).
   - **`components`**: Apply the component(s) determined during Phase 5 step 5. Format as an array of component name objects: `[{"name": "Care"}, {"name": "REST API"}]`
   - **Labels**: `<product-label>`, `created-by-nova-agent` (add `test-only` for test-only requirements, `no-deliverables` for SU_xx/SE_xx Tasks)
   - **Priority**: From spec
   - **contentFormat**: `markdown`
   
   **Immediately add the returned ticket key to the `created_tickets` set AND the reference map.**

   ##### ⚠ Verify-Before-Retry Rule (MANDATORY — prevents duplicates)

   After every ticket creation attempt, if the tool or REST API call returns **no ticket key, truncated output, or an ambiguous result** (e.g. empty response, connection reset, timeout, terminal output cut off):

   1. **DO NOT immediately retry the create call.**
   2. **Search Jira first** — query: `project = <PROJECT> AND parent = <EPIC-KEY> AND summary ~ "<EXACT-SUMMARY>" ORDER BY created DESC`
   3. If a matching ticket is found → use that key. Do NOT create again.
   4. Only proceed with a new create call if the search returns zero results.
   5. Log the ambiguous result as an audit event: `{"action": "verify_before_retry", "summary": "<SUMMARY>", "outcome": "found|not_found"}`

   This rule applies to **both REST API calls and MCP `createJiraIssue` calls**. A silent success followed by a retry is the primary cause of duplicate tickets.

   ##### Post-Creation: Provenance Comment (MANDATORY)

   Immediately after creating each ticket, add a **locked internal comment** stating the ticket was created by the agent. Use `addCommentToJiraIssue` with:
   - **`commentBody`**: `"This ticket was created by the tm.ia-helper agent (Nova AI) on <YYYY-MM-DD> from impact assessment document: <document-name>.\nEpic: <EPIC-KEY> | Requirement: <REQ-ID>"`
   - **`contentFormat`**: `"markdown"`
   - **`commentVisibility`**: `{ "type": "role", "value": "Developer" }` - restricts visibility to the Developer role only. If the project does not have a "Developer" role, fall back to `{ "type": "role", "value": "Administrator" }` and inform the user.

   This comment serves as an auditable record that the ticket was AI-generated. It must be added to every ticket created by the agent, without exception.

   ##### Post-Creation: Custom Field ADF Population (MANDATORY)

   Rich-text custom fields (`customfield_25835`, `customfield_10800`, `customfield_17829`) require **Atlassian Document Format (ADF) JSON objects** - they cannot be set as markdown strings. The `contentFormat: markdown` option on `createJiraIssue` only applies to the `description` field. Passing a plain string to these fields will fail with: _"Operation value must be an Atlassian Document"_.

   > ⚠️ **CRITICAL — `editJiraIssue` with `contentFormat: markdown` silently drops the warning panel**
   >
   > When `editJiraIssue` is called with `contentFormat: "markdown"` for these rich-text custom fields,
   > Jira does NOT fail — it silently accepts the content but its markdown→ADF converter **cannot
   > produce an ADF `panel` node**. The result is a field that appears populated (no error, non-null
   > content) but is **missing the AI-Generated Content warning panel**. This is the root cause of
   > release note warning panels being present on only the first ticket in a batch (the first was
   > created with raw ADF; subsequent ones were passed as markdown strings).
   >
   > **Rule:** Always pass `customfield_25835`, `customfield_10800`, and `customfield_17829` as raw
   > ADF JSON objects — NEVER as markdown strings via `contentFormat: markdown`.

   Immediately after creating the ticket, call `editJiraIssue` to set all three fields using ADF:

   ```json
   {
     "customfield_10800": {
       "type": "doc",
       "version": 1,
       "content": [
         {
           "type": "panel",
           "attrs": { "panelType": "warning" },
           "content": [
             {
               "type": "heading",
               "attrs": { "level": 4 },
               "content": [{ "type": "text", "text": "AI-Generated Content" }]
             },
             {
               "type": "paragraph",
               "content": [{ "type": "text", "text": "The Acceptance Criteria in this section were generated by AI based on automated analysis of the source requirements document. They may be incomplete or inaccurate. They must be reviewed and validated by a Product Owner or Business Analyst before implementation." }]
             }
           ]
         },
         {
           "type": "paragraph",
           "content": [
             { "type": "text", "text": "As a <user type>," },
             { "type": "hardBreak" },
             { "type": "text", "text": "I want <functionality>," },
             { "type": "hardBreak" },
             { "type": "text", "text": "So that <business value>." }
           ]
         },
         {
           "type": "paragraph",
           "content": [{ "type": "text", "text": "<Business context paragraph - 2-4 sentences explaining why this requirement matters, what it replaces or migrates from, and why it is important to the programme. Draw from the spec Description section.>" }]
         },
         {
           "type": "bulletList",
           "content": [
             {
               "type": "listItem",
               "content": [
                 { "type": "paragraph", "content": [{ "type": "text", "text": "<criterion 1>" }] }
               ]
             }
           ]
         }
       ]
     },
     "customfield_25835": {
       "type": "doc",
       "version": 1,
       "content": [
         {
           "type": "panel",
           "attrs": { "panelType": "warning" },
           "content": [
             {
               "type": "heading",
               "attrs": { "level": 4 },
               "content": [{ "type": "text", "text": "AI-Generated Content" }]
             },
             {
               "type": "paragraph",
               "content": [{ "type": "text", "text": "The Technical Details in this section were generated by AI based on automated codebase analysis. They may be incomplete or inaccurate. They must be reviewed and validated by a Developer before implementation." }]
             }
           ]
         },
         {
           "type": "bulletList",
           "content": [
             {
               "type": "listItem",
               "content": [
                 { "type": "paragraph", "content": [{ "type": "text", "text": "<implementation guidance bullet>" }] }
               ]
             }
           ]
         }
       ]
     },
     "customfield_17829": {
       "type": "doc",
       "version": 1,
       "content": [
         {
           "type": "panel",
           "attrs": { "panelType": "warning" },
           "content": [
             {
               "type": "heading",
               "attrs": { "level": 4 },
               "content": [{ "type": "text", "text": "AI-Generated Content" }]
             },
             {
               "type": "paragraph",
               "content": [{ "type": "text", "text": "The Release Notes in this section were generated by AI based on automated analysis of the source requirements document. They must be reviewed and validated by a Product Owner or Business Analyst before publication." }]
             }
           ]
         },
         {
           "type": "paragraph",
           "content": [{ "type": "text", "text": "<Release note sentence>" }]
         }
       ]
     }
   }
   ```

   **Key rules:**
   - All three fields MUST be ADF JSON objects with `type: "doc"`, `version: 1`, and a `content` array
   - **ALL three fields MUST start with the ADF warning panel** (`type: "panel"`, `attrs.panelType: "warning"`) as the very first node in `content`. Do NOT substitute the panel with an emoji paragraph, a plain-text disclaimer, a wiki `{warning}` block, or any other format — only the native ADF `panel` node renders correctly in Jira Cloud.
   - `customfield_10800`: Do NOT include h3 headings for "User Story" or "Acceptance Criteria". Structure: **warning panel** (AI disclaimer) → user story `paragraph` (As a.../I want.../So that...) → **business context `paragraph`** (2-4 sentences explaining why this requirement matters, drawn from the spec Description) → `bulletList` for Gherkin AC criteria. No italic disclaimers - the warning panel replaces them.
   - `customfield_25835`: Structure: **warning panel** (AI disclaimer for Developer review) → `bulletList` for implementation details. Structure mirrors the Technical Notes from the spec. Leave unset for `NO_DELIVERABLES` requirements or placeholder tickets with no TN
   - `customfield_17829`: Structure: **warning panel** (AI disclaimer for BA/PO review) → single `paragraph` node containing the release note sentence. Leave the field unset (omit from the call) for `NO_DELIVERABLES` requirements
   - The AC, TN, and Release Notes warning panels MUST be included in the initial `editJiraIssue` call - do NOT defer them to a later step
   - **If a ticket already has an emoji or plain-text disclaimer paragraph instead of a panel**, replace it: fetch the field ADF, remove the incorrect node(s), insert the correct `panel` node at index 0, PUT via REST API v3

2. **Attach and embed images** - if the requirement has associated images:

   ##### Image Attachment via Jira REST API (BINARY-SAFE - MANDATORY)

   The Atlassian MCP does not support file attachments directly. Use `run_in_terminal` with `System.Net.Http.HttpClient` for **binary-safe** uploads.

   **Pre-upload validation (MANDATORY):**
   Before uploading any file, check its size:
   ```powershell
   $fileInfo = Get-Item "<FILEPATH>"
   $maxSize = 10 * 1024 * 1024  # 10 MB - Jira attachment limit
   if ($fileInfo.Length -gt $maxSize) {
       Write-Warning "SKIP: $($fileInfo.Name) is $([math]::Round($fileInfo.Length/1MB, 1))MB (exceeds 10MB Jira limit)"
       # Add to skipped_attachments list for reporting
   }
   ```
   - If the file exceeds 10MB: **skip the upload**, add to a `skipped_attachments` list, and add a comment on the ticket: `"Image <filename> (<size>MB) exceeds the 10MB Jira attachment limit. Please upload manually after compression."`
   - If the file is 0 bytes: skip (corrupt/empty file)
   - Log: `{"action": "attachment_skipped", "target": "<TICKET-KEY>", "detail": {"file": "<filename>", "size_mb": <N>, "reason": "exceeds_10mb_limit"}}`

   **Upload procedure:**

   ```powershell
   Add-Type -AssemblyName System.Net.Http
   $base64 = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("${JIRA_USER}:${JIRA_API_TOKEN}"))

   # For each image file associated with this requirement:
   $client = New-Object System.Net.Http.HttpClient
   $client.DefaultRequestHeaders.Authorization = New-Object System.Net.Http.Headers.AuthenticationHeaderValue("Basic", $base64)
   $client.DefaultRequestHeaders.Add("X-Atlassian-Token", "no-check")

   $multipart = New-Object System.Net.Http.MultipartFormDataContent
   $fileBytes = [System.IO.File]::ReadAllBytes("<FILEPATH>")
   $byteContent = New-Object System.Net.Http.ByteArrayContent -ArgumentList @(,$fileBytes)
   $byteContent.Headers.ContentType = [System.Net.Http.Headers.MediaTypeHeaderValue]::Parse("image/png")
   $multipart.Add($byteContent, "file", "<FILENAME>")

   $response = $client.PostAsync("https://<JIRA-SITE>/rest/api/3/issue/<TICKET-KEY>/attachments", $multipart).Result
   $result = ($response.Content.ReadAsStringAsync().Result | ConvertFrom-Json)[0]
   # VERIFY: $result.size MUST equal (Get-Item "<FILEPATH>").Length - if not, upload is corrupt
   $client.Dispose()
   ```

   **CRITICAL - DO NOT use string-based multipart body construction:**
   ```powershell
   # WRONG - corrupts binary data (UTF-8 re-encoding inflates file ~50%):
   $enc = [System.Text.Encoding]::GetEncoding("iso-8859-1")
   $fileContent = $enc.GetString($fileBytes)
   $body = "--$boundary`r`n...$fileContent..."
   Invoke-RestMethod ... -Body $body   # ← String body gets re-encoded as UTF-8!
   ```
   Always use `HttpClient` with `ByteArrayContent` + `MultipartFormDataContent` to preserve binary integrity.
   After each upload, verify `$result.size -eq (Get-Item $filePath).Length`.

   **Credential handling:**
   - Check for environment variables `JIRA_USER` and `JIRA_API_TOKEN` first
   - If not set, ask the user once (via `askQuestions`) whether to:
     a) Provide credentials for automated attachment, or
     b) Skip automated attachment - images will be listed for manual upload
   - Cache the decision for the remainder of the session

   ##### Image Sizing Guidelines

   Images in the Jira description MUST be embedded as ADF `mediaSingle`/`media` nodes with `type: "external"` referencing the attachment content URL. Do NOT use wiki markup `!image.png|width=700!` or markdown `![image](image.png)` - these produce broken `type: "external"` nodes that display as "Preview unavailable".

   **Display width rules:**
   - Cap images at **760px** wide (Jira content area width)
   - If the original image is narrower than 760px, use its original dimensions
   - Calculate proportional height: `height = round(displayWidth * origHeight / origWidth)`

   ##### Inline Placement

   Place images **inline where they are contextually relevant** - not dumped at the bottom:
   - Put UI screenshots immediately after the step they illustrate
   - Put API diagrams next to the API endpoint description
   - Put data flow diagrams in the Technical Notes (`customfield_25835`)

   ##### Image Embedding via ADF Media Nodes (MANDATORY)

   After attaching images (binary-safe upload above), images must be embedded in the description using proper ADF `mediaSingle`/`media` nodes with `type: "external"`. This is a multi-step process:

   **Step 1: Collect attachment IDs** - Collect attachment IDs from the upload response. Build a map of `filename → attachmentId`. No UUID discovery needed — the REST attachment ID is used directly in the URL.

   ```powershell
   $attachmentMap = @{}
   foreach ($att in $attachments) {
       $attachmentMap[$att.filename] = $att.id
   }
   ```

   **Step 2: Build image dimension map** from the source image files:

   > **Why this step is mandatory:** If `mediaSingle.attrs.width`/`widthType` or `media.attrs.width`/`height` are omitted, Jira renders the image as a tiny thumbnail regardless of the actual file size. Always include all four dimension fields.

   Preferred method — read PNG header bytes (no .NET assembly load required):
   ```powershell
   $dimMap = @{}
   Get-ChildItem "$mediaDir" -Filter "*.png" | ForEach-Object {
       $b = [System.IO.File]::ReadAllBytes($_.FullName)
       # PNG IHDR: bytes 16-19 = width, 20-23 = height (big-endian)
       $w = ([int]$b[16] -shl 24) -bor ([int]$b[17] -shl 16) -bor ([int]$b[18] -shl 8) -bor $b[19]
       $h = ([int]$b[20] -shl 24) -bor ([int]$b[21] -shl 16) -bor ([int]$b[22] -shl 8) -bor $b[23]
       $dimMap[$_.Name] = @{ width = $w; height = $h }
   }
   ```

   Fallback (System.Drawing — may require elevated permissions or fail in some environments):
   ```powershell
   Add-Type -AssemblyName System.Drawing
   $dimMap = @{}
   Get-ChildItem "$mediaDir" -Filter "*.png" | ForEach-Object {
       $img = [System.Drawing.Image]::FromFile($_.FullName)
       $dimMap[$_.Name] = @{ width = $img.Width; height = $img.Height }
       $img.Dispose()
   }
   ```

   **Step 3: Construct ADF media nodes** - For each image, create the following ADF node structure. **IMPORTANT**: All four dimension fields are required — `mediaSingle.attrs.width` + `widthType` control the display container; `media.attrs.width` + `height` are the original pixel dimensions. Omitting any of these four fields causes Jira to render the image as a tiny thumbnail. This matches the confirmed working Jira Cloud pattern:
   ```json
   {
     "type": "mediaSingle",
     "attrs": {
       "width": <displayWidth>,
       "widthType": "pixel",
       "layout": "align-start"
     },
     "content": [{
       "type": "media",
       "attrs": {
         "type": "external",
         "url": "https://hansentechnologies.atlassian.net/rest/api/3/attachment/content/<attachmentId>",
         "alt": "<filename>",
         "width": <originalWidth>,
         "height": <originalHeight>
       }
     }]
   }
   ```

   > **Why `type: "external"`**: The `type: "file"` + `collection` pattern does NOT work — Jira's REST API silently strips the `collection` value to `""`, and without a valid collection the ADF renderer cannot resolve the image. The API's `renderedFields` preview misleadingly shows a working `<img>` tag — this is a **false positive** (the image renders in the API response but NOT in the browser). `type: "external"` with a direct attachment content URL works because Jira resolves it using the browser's existing authenticated session.

   **Step 4: Insert into description ADF** - Choose the appropriate sub-step:
   - **(a)** The description was pushed as markdown and Jira created broken `type: "external"` media nodes → fix them in place.
   - **(b)** Build the complete ADF from scratch with media nodes at the correct positions, then PUT directly via REST API v3.
   - **(c)** The description was pushed as ADF (correct `type: "external"` nodes not yet present) and you need to INSERT a new `mediaSingle` node at a specific position in an existing valid ADF.

   **Step 4a (Fix existing broken nodes):**
   ```python
   # Fetch ADF via REST API v3
   adf = api_request("GET", f"/rest/api/3/issue/{key}?fields=description")["fields"]["description"]
   
   # Walk ADF content, replace broken media nodes with external-type nodes
   for i, node in enumerate(adf["content"]):
       if node.get("type") == "mediaSingle":
           media = node["content"][0]
           filename = media["attrs"].get("alt") or media["attrs"].get("url", "").split("/")[-1]
           if filename in attachment_map:
               att_id = attachment_map[filename]
               orig_w, orig_h = orig_dims[filename]
               disp_w = min(760, orig_w)
               adf["content"][i] = {
                   "type": "mediaSingle",
                   "attrs": {"width": disp_w, "widthType": "pixel", "layout": "align-start"},
                   "content": [{"type": "media", "attrs": {
                       "type": "external",
                       "url": f"https://hansentechnologies.atlassian.net/rest/api/3/attachment/content/{att_id}",
                       "alt": filename,
                       "width": orig_w, "height": orig_h
                   }}]
               }
   
   # PUT the fixed ADF
   api_request("PUT", f"/rest/api/3/issue/{key}", {"fields": {"description": adf}})
   ```

   **Step 4c (Insert new `mediaSingle` into existing valid ADF via PowerShell string manipulation):**

   Use this when the description ADF is already correct (no broken nodes) and you need to add a new image node at a specific position — for example, after a ticket is created with a full description and the image is attached afterward.

   > **Critical**: Do NOT use `LastIndexOf("    {", $targetIdx)` to locate the insertion point. This matches the **inner** content-array `{` (8-space indent) as well as the outer paragraph `{` (4-space indent), causing the mediaSingle to be inserted inside the wrong node and producing a 400 Bad Request. Always anchor on the **full multi-line paragraph signature**.

   ```powershell
   $attachmentId = "<attachmentId>"                       # from Step 1 upload response map
   $displayW    = 760                                     # or original width if < 760
   $origW       = <originalWidth>
   $origH       = <originalHeight>

   # Build the mediaSingle JSON (compact, no trailing newline)
   $mediaBlock = '{"type":"mediaSingle","attrs":{"layout":"align-start","widthType":"pixel","width":' + $displayW + '},"content":[{"type":"media","attrs":{"type":"external","url":"https://hansentechnologies.atlassian.net/rest/api/3/attachment/content/' + $attachmentId + '","width":' + $origW + ',"height":' + $origH + '}}]},' + "`r`n"

   # Fetch the current ADF description as a raw JSON string
   $r = (Invoke-RestMethod -Uri "https://<JIRA-SITE>/rest/api/3/issue/<KEY>?fields=description" -Headers $headers -Method Get).fields.description | ConvertTo-Json -Depth 20 -Compress
   # OR load from a saved file:
   # $r = [System.IO.File]::ReadAllText("<path_to_saved_adf.json>")

   # Locate the paragraph node IMMEDIATELY BEFORE the target text anchor.
   # Use the full multi-line paragraph JSON signature - this uniquely identifies
   # the outer paragraph node and avoids false matches on inner content nodes.
   # Replace <ANCHOR_TEXT> with the exact text that starts the paragraph you want
   # to insert BEFORE (copy the text value verbatim from the ADF JSON).
   $anchor = "`r`n    {`r`n      `"type`": `"paragraph`",`r`n      `"content`": [`r`n        {`r`n          `"type`": `"text`",`r`n          `"text`": `"<ANCHOR_TEXT>`""
   $insertIdx = $r.IndexOf($anchor)
   if ($insertIdx -lt 0) {
       # Try LF-only line endings
       $anchor = "`n    {`n      `"type`": `"paragraph`",`n      `"content`": [`n        {`n          `"type`": `"text`",`n          `"text`": `"<ANCHOR_TEXT>`""
       $insertIdx = $r.IndexOf($anchor)
   }
   if ($insertIdx -lt 0) { Write-Error "Anchor paragraph not found"; exit 1 }

   # Insert the mediaSingle BEFORE the anchor paragraph (skip the leading comma+newline)
   $insertAt = $insertIdx + 2  # skip the leading ",\r\n" (or ",\n") to land at "    {"
   $updated  = $r.Insert($insertAt, $mediaBlock)

   # Wrap in fields envelope and PUT
   $body = '{"fields":{"description":' + $updated + '}}'
   Invoke-RestMethod -Uri "https://<JIRA-SITE>/rest/api/3/issue/<KEY>" `
       -Headers $headers -Method Put -Body ([System.Text.Encoding]::UTF8.GetBytes($body)) `
       -ContentType "application/json; charset=utf-8"
   ```

   > **Tip**: Save the ADF to a file first (`$r | Set-Content adf.json -Encoding UTF8`), then inspect it to confirm `$insertIdx` lands at the correct `    {` line and that the inserted `$mediaBlock` appears syntactically valid in the array before proceeding with the PUT.

   **Step 4d (Build a complete description ADF from scratch in PowerShell):**

   When a description must be fully rebuilt (e.g. the bullet list structure is wrong), build the ADF with PowerShell helper functions and PUT it directly via REST API. This avoids Jira's markdown-to-ADF conversion bugs.

   > **Why not use `contentFormat: "markdown"`?**  Jira's markdown→ADF converter has a known defect: **top-level bullet items become `paragraph` nodes**, not `bulletList` nodes. Only nested (indented) sub-bullets are preserved as `bulletList`. Always build ADF directly for any description that requires bullet lists.

   > **Critical PowerShell expression-mode rules** (apply to ALL `@()` array expressions):
   >
   > **Rule 1 — Pre-build every node as a variable.** Never call a function with multiple arguments inside an `@()` array constructor. In expression mode, `,` after a function call may pass the rest of the items as additional arguments to that function instead of creating new array elements.
   > ```powershell
   > # WRONG - T receives @('string', boldNode, textNode) as its single $t arg
   > $inline = @(T 'prefix text', (B "bold"), (T 'suffix'))
   > # CORRECT - all commas are between variables (pure array construction)
   > $t1 = T 'prefix text'; $b1 = B "bold"; $t2 = T 'suffix'
   > $inline = @($t1, $b1, $t2)
   > ```
   >
   > **Rule 2 — Pre-build list items as variables.** In a multi-line `BL @(...)`, function calls on lines after a comma fail because PowerShell's expression mode does not parse function calls after line-breaking commas. Only variable references work.
   > ```powershell
   > # WRONG (line 2 is a function call after a comma+newline)
   > $bl = BL @(
   >     $existing_item,
   >     LI @(T "second item")   # ParseError: Missing expression after ','
   > )
   > # CORRECT - pre-build every element as a variable
   > $li2 = LI @(T "second item")
   > $bl  = BL @($existing_item, $li2)
   > ```
   >
   > **Rule 3 — Avoid function names that shadow PowerShell built-in aliases.** `H` is an alias for `Get-History`. Name heading functions `Hdr`, `Heading`, or `HBold` instead.

   Minimal helper functions (no conflicts, no ambiguity):
   ```powershell
   function T($t)   { [ordered]@{type="text";text=$t} }
   function B($t)   { [ordered]@{type="text";text=$t;marks=@([ordered]@{type="strong"})} }
   function I($t)   { [ordered]@{type="text";text=$t;marks=@([ordered]@{type="em"})} }
   function P($il)  { [ordered]@{type="paragraph";content=@($il)} }
   function Hdr($t) { $bn=B $t; [ordered]@{type="paragraph";content=@($bn)} }
   function LI($il) { [ordered]@{type="listItem";content=@(P $il)} }
   function LIS($il,$sub) { [ordered]@{type="listItem";content=@((P $il),$sub)} }
   function BL($items) { [ordered]@{type="bulletList";content=@($items)} }
   function TH($t)  { [ordered]@{type="tableHeader";attrs=[ordered]@{};content=@([ordered]@{type="paragraph";content=@(T $t)})} }
   function TC($t)  { [ordered]@{type="tableCell";attrs=[ordered]@{};content=@([ordered]@{type="paragraph";content=@(T $t)})} }
   function TCI($il){ [ordered]@{type="tableCell";attrs=[ordered]@{};content=@(P $il)} }
   function TR($cells) { [ordered]@{type="tableRow";content=@($cells)} }
   ```

   Correct pattern for a bulletList with mixed-inline items and nested sub-lists:
   ```powershell
   # Inline node arrays: pre-build every node, then combine with variable-only @()
   $t1 = T 'Prefix text '
   $b1 = B "BoldTerm"
   $t2 = T '. Suffix.'
   $li_mixed = LI @($t1,$b1,$t2)

   # Nested sub-list: pre-build sub-list variable, pass to LIS in command mode
   $sub = BL @((LI @(T "sub-item 1")), (LI @(T "sub-item 2")))
   $li_nested = LIS @(T "Parent item text") $sub

   # Simple items: single text node, no ambiguity
   $li_simple = LI @(T "Simple text item.")

   # BL @() with ALL variable references (no function calls)
   $myList = BL @($li_mixed,$li_nested,$li_simple)

   # Table rows: pre-build every cell, wrap each in parens in the TR call
   $row = TR @((TH "Column A"), (TC "Cell value"), (TCI @($t1,$b1,$t2)))
   ```

   PUT the complete ADF via REST:
   ```powershell
   $h1 = Hdr "Section Heading"
   $adf = [ordered]@{version=1;type="doc";content=@($h1,$myList)}
   $body = @{fields=@{description=$adf}} | ConvertTo-Json -Depth 40 -Compress
   $jiraUser=$env:JIRA_USER; $jiraToken=$env:JIRA_API_TOKEN
   $b64=[Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("${jiraUser}:${jiraToken}"))
   $wc = New-Object System.Net.WebClient
   $wc.Headers.Add("Authorization","Basic $b64")
   $wc.Headers.Add("Content-Type","application/json; charset=utf-8")
   $null = $wc.UploadData("https://hansentechnologies.atlassian.net/rest/api/3/issue/<KEY>","PUT",[Text.Encoding]::UTF8.GetBytes($body))
   ```

   **Validation checklist before PUT:**
   - [ ] Run `$src | [System.Management.Automation.Language.Parser]::ParseInput(...)` — zero errors
   - [ ] `ConvertTo-Json | ConvertFrom-Json` round-trip succeeds
   - [ ] Node-by-node test: post each top-level node alone to verify Jira accepts it before sending the full document
   - [ ] No function name shadows built-in aliases (`H`→`Get-History`, etc.)

   ##### Custom Fields Repair Gate (MANDATORY after any description rebuild)

   **After any description rebuild or repair** (Steps 4a–4d above, or any direct REST PUT to the `description` field), immediately verify that the custom fields are still populated:

   ```powershell
   $issue = Invoke-RestMethod -Uri "https://hansentechnologies.atlassian.net/rest/api/3/issue/<KEY>?fields=customfield_25835,customfield_10800,customfield_17829" -Headers $hdrs
   $f = $issue.fields
   # Check 1: field must be non-null
   if (-not $f.customfield_25835) { Write-Warning "customfield_25835 (Technical Details) is NULL - repopulate" }
   if (-not $f.customfield_10800)  { Write-Warning "customfield_10800 (Acceptance Criteria) is NULL - repopulate" }
   if (-not $f.customfield_17829) { Write-Warning "customfield_17829 (Release Notes) is NULL - repopulate" }
   # Check 2: first ADF node must be a warning panel (not just any content)
   # A non-null field without a panel means editJiraIssue was called with markdown, silently dropping the panel.
   if ($f.customfield_25835  -and $f.customfield_25835.content[0].type  -ne 'panel') { Write-Warning "customfield_25835: first node is NOT a panel - panel was silently dropped (markdown path used?)" }
   if ($f.customfield_10800   -and $f.customfield_10800.content[0].type   -ne 'panel') { Write-Warning "customfield_10800:  first node is NOT a panel - panel was silently dropped (markdown path used?)" }
   if ($f.customfield_17829  -and $f.customfield_17829.content[0].type  -ne 'panel') { Write-Warning "customfield_17829: first node is NOT a panel - panel was silently dropped (markdown path used?)" }
   ```

   A description PUT does NOT affect custom fields — but if the custom fields were never set in the first place (ticket created and the post-creation step was skipped), the repair is an opportunity to catch and fix that. If any field is null or the first node is not a `panel`, repopulate it using raw ADF (not markdown) before proceeding.

   **Key rules:**
   - All `mediaSingle` nodes MUST have `layout: "align-start"` or `"center"` (both accepted)
   - All `media` nodes MUST use `type: "external"` with the direct attachment content URL (`/rest/api/3/attachment/content/<attachmentId>`)
   - Do NOT use `type: "file"` or any `collection` field — Jira strips `collection` to `""`, causing browser rendering failure
   - `widthType` MUST be `"pixel"`
   - `mediaSingle.attrs.width` capped at 760px (display container); `media.attrs.width/height` MUST be **original image dimensions** (matching Jira-native behaviour)
   - This process MUST be performed for every ticket that has embedded images

   ##### Technical Notes AI Disclaimer Panel (MANDATORY - ADF only)

   The Technical Notes content in `customfield_25835` (Technical Details) must include an ADF warning panel. Wiki markup `{warning}...{warning}` does NOT render correctly - it appears as plain text.

   When setting `customfield_25835` via `editJiraIssue`, include the following ADF panel node at the start of the `content` array:
   ```json
   {
     "type": "panel",
     "attrs": { "panelType": "warning" },
     "content": [
       {
         "type": "heading",
         "attrs": { "level": 4 },
         "content": [{ "type": "text", "text": "AI-Generated Content" }]
       },
       {
         "type": "paragraph",
         "content": [{ "type": "text", "text": "The Technical Details in this section were generated by AI based on automated codebase analysis. They may be incomplete or inaccurate. They must be reviewed and validated by a Developer before implementation." }]
       }
     ]
   }
   ```

   If a broken `{warning}` text paragraph already exists, replace it with this panel node instead of inserting a duplicate.

   ##### Acceptance Criteria AI Disclaimer Panel (MANDATORY - ADF only)

   The Acceptance Criteria content in `customfield_10800` must include an ADF warning panel. This panel warns that the AC was AI-generated and must be reviewed by a Product Owner or Business Analyst.

   When setting `customfield_10800` via `editJiraIssue`, include the following ADF panel node at the start of the `content` array (before the User Story paragraph):
   ```json
   {
     "type": "panel",
     "attrs": { "panelType": "warning" },
     "content": [
       {
         "type": "heading",
         "attrs": { "level": 4 },
         "content": [{ "type": "text", "text": "AI-Generated Content" }]
       },
       {
         "type": "paragraph",
         "content": [{ "type": "text", "text": "The Acceptance Criteria in this section were generated by AI based on automated analysis of the source requirements document. They may be incomplete or inaccurate. They must be reviewed and validated by a Product Owner or Business Analyst before implementation." }]
       }
     ]
   }
   ```

   > ⚠️ **NEVER use an emoji paragraph** (e.g. `{"type":"paragraph","content":[{"type":"text","text":"⚠️ AI-Generated AC..."}]}`) as the disclaimer. This renders as plain text, not as a coloured panel. Only the native ADF `panel` node renders as the warning banner in Jira Cloud. If a broken emoji paragraph or `{warning}` text paragraph already exists, fetch the field ADF, remove that node, and insert the correct `panel` node at index 0, then PUT via REST API v3.

   ##### Release Notes AI Disclaimer Panel (MANDATORY - ADF only)

   The Release Notes content in `customfield_17829` must include an ADF warning panel as the **first node**, before the release note sentence. This panel warns that the release note was AI-generated and must be reviewed before publication.

   When setting `customfield_17829` via `editJiraIssue`, structure the ADF as:
   ```json
   {
     "type": "doc",
     "version": 1,
     "content": [
       {
         "type": "panel",
         "attrs": { "panelType": "warning" },
         "content": [
           {
             "type": "heading",
             "attrs": { "level": 4 },
             "content": [{ "type": "text", "text": "AI-Generated Content" }]
           },
           {
             "type": "paragraph",
             "content": [{ "type": "text", "text": "The Release Notes in this section were generated by AI based on automated analysis of the source requirements document. They must be reviewed and validated by a Product Owner or Business Analyst before publication." }]
           }
         ]
       },
       {
         "type": "paragraph",
         "content": [{ "type": "text", "text": "<Release note sentence>" }]
       }
     ]
   }
   ```

   > ⚠️ **If the field already contains a paragraph without a panel** — this is the most common
   > failure mode. It occurs when `editJiraIssue` was called with `contentFormat: "markdown"` for
   > this field. Jira accepts the call but its markdown converter cannot produce an ADF `panel` node,
   > so only the plain release-note text paragraph is stored. The symptom is a non-null field whose
   > first node is `type: "paragraph"` instead of `type: "panel"`.
   >
   > **Fix:** fetch the field ADF, deep-copy it to a Hashtable, insert the `panel` node at index 0,
   > PUT via REST API v3:
   > ```powershell
   > $raw = Invoke-RestMethod -Uri "https://hansentechnologies.atlassian.net/rest/api/3/issue/<KEY>?fields=customfield_17829" -Headers $hdrs
   > $adf = ($raw.fields.customfield_17829 | ConvertTo-Json -Depth 20) | ConvertFrom-Json -AsHashtable
   > # build panel as ordered hashtable
   > $panel = [ordered]@{ type='panel'; attrs=[ordered]@{panelType='warning'}; content=@(
   >     [ordered]@{ type='heading'; attrs=[ordered]@{level=4}; content=@([ordered]@{type='text';text='AI-Generated Content'}) },
   >     [ordered]@{ type='paragraph'; content=@([ordered]@{type='text';text='The Release Notes in this section were generated by AI based on automated analysis of the source requirements document. They must be reviewed and validated by a Product Owner or Business Analyst before publication.'}) }
   > )}
   > $ct = [System.Collections.Generic.List[object]]::new(); $ct.Add($panel)
   > foreach ($n in $adf['content']) { $ct.Add($n) }
   > $adf['content'] = $ct.ToArray()
   > $body = (@{ fields = @{ customfield_17829 = $adf } } | ConvertTo-Json -Depth 20 -Compress)
   > Invoke-RestMethod -Uri "https://hansentechnologies.atlassian.net/rest/api/3/issue/<KEY>" -Method Put -Headers $putHdrs -Body $body | Out-Null
   > ```
   > Do NOT duplicate the existing release note paragraph — only prepend the panel node.

   ##### Fallback (No API Credentials)

   If automated attachment is not available, add a comment on the ticket listing all images:
   ```
   Images to attach manually from: ccb-hu-tm-specs/ia/<EPIC>/source_media/media/
   - <image1>.png: <description>
   - <image2>.png: <description>
   
   After attaching, images must be embedded via ADF mediaSingle/media nodes (see "Image Embedding via ADF Media Nodes" above).
   ```

   ##### Image Embedding Gate (MANDATORY - DO NOT SKIP)

   **After uploading images AND after populating Description/Technical Details via `editJiraIssue`, you MUST complete all 4 steps of the "Image Embedding via ADF Media Nodes" process above.** Image attachment alone does NOT embed images inline - they will only appear as downloadable attachments, not rendered in the text.

   The complete sequence is:
   1. Upload images via binary-safe HttpClient (attachment step above)
   2. Populate Description + Technical Details + AC via `editJiraIssue` with ADF (Post-Creation step above)
   3. **Collect attachment IDs** - build a `filename → attachmentId` map from the upload response
   4. **Get original image dimensions** - use PIL (`Image.open(path).size`) or PNG header byte-read to get exact `width` × `height` in pixels
   5. **Construct ADF `mediaSingle`/`media` nodes** with:
      - `type: "external"` and `url: "https://<JIRA-SITE>/rest/api/3/attachment/content/<attachmentId>"`, plus original pixel dims in `media.attrs.width`/`height`
      - `mediaSingle.attrs.widthType: "pixel"`, `mediaSingle.attrs.layout: "align-start"`
      - `mediaSingle.attrs.width`: set to the display width in pixels:
        - Native width ≤ 760 px → use original width
        - Native width > 760 px → cap at 760 px
      - **Bold caption paragraph BEFORE each image** — every `mediaSingle` node must be preceded by a `paragraph` node containing the image label as bold text (`marks: [{"type": "strong"}]`). This is how images were referenced in the source document.
   6. **Fetch the current ADF** for Description and Technical Details via REST API v3
   7. **Insert caption+`mediaSingle` pairs at contextually relevant positions** - place images at the point in the description text where the source document references them (e.g. "...values in the format shown in the screenshots below." → insert immediately after that paragraph)
   8. **PUT the updated ADF** back via REST API v3

   **This gate applies to EVERY ticket that has images.** Do not proceed to standard tasks until all images are embedded inline in the ADF. If you skip this step, Phase 6b validation will catch it and require you to do it anyway - so do it now.

   ##### Post-Creation Field Completion Checklist (MANDATORY)

   After completing the `editJiraIssue` call and image embedding for each ticket, verify ALL fields were populated by checking this list:

   | # | Field | Required For | Verify |
   |---|-------|-------------|--------|
   | 1 | `description` | All tickets | Non-null, contains ADF with verbatim source content |
   | 2 | `customfield_10800` (AC) | Story tickets | Non-null ADF, first node is `type: "panel"` with `panelType: "warning"` |
   | 3 | `customfield_25835` (Technical Details) | Story tickets with TN in spec | Non-null ADF, first node is warning panel |
   | 4 | `customfield_17829` (Release Notes) | Story tickets (non-placeholder) | Non-null ADF, first node is warning panel |
   | 5 | Images attached + embedded | Tickets with images in spec | `mediaSingle` nodes with `type: "external"` present in ADF |
   | 6 | Components | All tickets | Populated per Phase 5 inference |

   **If any available field in the schema map is NOT populated after `editJiraIssue`:** STOP. Do NOT proceed to the next ticket. Populate the missing field immediately. The most common omission is `customfield_25835` — ensure the Technical Notes ADF (with warning panel) is included in the `editJiraIssue` payload alongside AC and Release Notes.

   **Log:** `{"action": "field_checklist", "target": "<TICKET-KEY>", "result": "pass|fail", "missing": ["<field-names>"]}`

   ##### PowerShell-Specific Implementation Notes

   When implementing via PowerShell (as opposed to Python/PIL), apply these rules to avoid known silent failures:

   **Attachment ID mapping** — use the upload response directly. Build `filename → attachmentId` immediately after upload and reuse it for ADF node construction:
   ```powershell
   $attachmentMap = @{}
   foreach ($att in $attachments) {
       $attachmentMap[$att.filename] = $att.id
   }
   ```

   **Image pixel dimensions** — use `System.Drawing.Image` (no Python/PIL required):
   ```powershell
   Add-Type -AssemblyName System.Drawing
   $bmp = [System.Drawing.Image]::FromFile($imagePath); $w = $bmp.Width; $h = $bmp.Height; $bmp.Dispose()
   ```

   **Display width formula** — Jira content area ≈ 760 px:
   ```powershell
   $displayW = [math]::Min(760, $w)
   ```

   > ⚠️ **CRITICAL — PSCustomObject + Hashtable mixing bug**
   >
   > `Invoke-RestMethod` returns `PSCustomObject` trees. If you create new ADF nodes as
   > `Hashtable` (`@{...}`) and mix them with `PSCustomObject` nodes inside an `ArrayList`
   > or array, `ConvertTo-Json` silently produces corrupt ADF — the mediaSingle nodes are
   > dropped. The symptom is a 204 success response but `mediaSingle=0` when you fetch back.
   >
   > **Fix:** always deep-convert the fetched ADF to a pure `Hashtable` tree first, then
   > build new nodes also as `Hashtable` (via `ConvertFrom-Json -AsHashtable`):
   > ```powershell
   > $adf = ($raw.fields.description | ConvertTo-Json -Depth 30) | ConvertFrom-Json -AsHashtable
   > $content = [System.Collections.Generic.List[object]]::new()
   > foreach ($node in $adf['content']) { $content.Add($node) }
   > # Build new nodes from JSON strings → Hashtable (NOT @{} literals)
   > $mediaNode = ('{"type":"mediaSingle",...}') | ConvertFrom-Json -AsHashtable
   > # Insert in descending order so earlier indices aren't shifted
   > $content.Insert($insertAfterIdx + 1, $mediaNode)
   > $adf['content'] = $content.ToArray()
   > $body = (@{ fields = @{ description = $adf } } | ConvertTo-Json -Depth 30 -Compress)
   > Invoke-RestMethod -Uri ".../issue/<KEY>" -Method Put -Headers $putHeaders -Body $body | Out-Null
   > ```

   > **Note:** Do NOT attempt to use `type: "file"` with `collection`. Jira strips `collection` to `""` on save, and the browser ADF renderer cannot resolve the image even though `renderedFields` may preview it successfully.

   > ⚠️ **`widthType: "pixel"` is required for the confirmed working external-image pattern** —
   > set `mediaSingle.attrs.width` to the display pixel width (capped at 760) and
   > `media.attrs.width` / `media.attrs.height` to the original image dimensions.

   ##### Image Position Integrity — Markdown Bullet Merger Bug

   > ⚠️ **CRITICAL — Jira merges consecutive bullets across images during markdown→ADF conversion**
   >
   > When a ticket description is created via `editJiraIssue` with `contentFormat: markdown`,
   > Jira's markdown parser **merges all adjacent bullet points into a single `bulletList` node**
   > even when they are separated by an image in the markdown source. The image is then dumped
   > **after the entire merged list**, not between the bullet items.
   >
   > Example — markdown source:
   > ```markdown
   > - Bullet item 1
   > ![diagram](image.png)   ← should appear between items
   > - Bullet item 2
   > - Bullet item 3
   > ```
   > Jira stores this as: `bulletList [item1, item2, item3]` then `mediaSingle` — **all three
   > bullets are merged and the image lands after all of them**.
   >
   > **Detection:** After creating the ticket, fetch the ADF and confirm that every `mediaSingle`
   > node sits at the correct position relative to the surrounding content. If a `bulletList` has
   > more items than expected and an image follows it, the merger has occurred.
   >
   > **Fix (split-bulletList pattern):** Re-fetch the ADF as a pure `Hashtable`, split the
   > merged `bulletList` into two, and insert the `mediaSingle` between them:
   > ```powershell
   > $adf    = ($raw.fields.description | ConvertTo-Json -Depth 30) | ConvertFrom-Json -AsHashtable
   > $items  = $adf['content'][1]['content']    # 4-item list that should be 1 + image + 3
   > $bl1    = @{ type = 'bulletList'; content = @($items[0]) }   # first 1 item
   > $bl2    = @{ type = 'bulletList'; content = @($items[1], $items[2], $items[3]) }  # rest
   > $ms     = $adf['content'][2]               # the mediaSingle currently sitting after the list
   > $adf['content'] = @($adf['content'][0], $bl1, $ms, $bl2)  # rebuild with image in the middle
   > $body   = (@{ fields = @{ description = $adf } } | ConvertTo-Json -Depth 30 -Compress)
   > Invoke-RestMethod -Uri "..." -Method Put -Headers $putHeaders -Body $body | Out-Null
   > ```
   > When the image should be at the **end** of the list (not in the middle), appending after
   > the merged list is correct — no split needed. Only split when the image belongs between
   > specific items.

   ##### Off-by-One Insertion Index

   When injecting a `mediaSingle` into an existing ADF using `$content.Insert($idx + 1, $node)`,
   a common mistake is computing `$idx` from a stale node count or misidentifying the anchor
   paragraph, resulting in the image landing one position too late (after the paragraph it should
   precede). Always:
   1. Fetch and print the full node list with 0-based indices before deciding where to insert.
   2. Use `$content.Insert(targetIdx, $node)` (not `+1`) when you want the image **before** a node.
   3. After the PUT, immediately re-fetch and verify the `mediaSingle` is at the expected index.

   See `.github/prompts/jira-image-embedding.prompt.md` for the complete annotated workflow with all code patterns.

   **Verification:** After the PUT, fetch the ADF again and confirm:
   - `mediaSingle` nodes exist with `type: "external"` and a direct `/rest/api/3/attachment/content/<attachmentId>` URL
   - `width` on each `mediaSingle` is a pixel display width capped at 760
   - `widthType` is `"pixel"`
   - `width` and `height` pixel dimensions are set on each `media` node
   - Each `mediaSingle` is at the contextually correct position — not merged after a bullet list
     that contained it in the source document, and not offset by ±1 from the intended anchor

3. **Update the spec file** with the created Jira ticket key:
   ```markdown
   ## Jira Ticket
   - **Key**: <TICKET-KEY>
   - **Created**: <date>
   - **URL**: https://<JIRA-SITE>/browse/<TICKET-KEY>
   ```

4. **Update the overview** with the ticket mapping.

5. **Hyperlink all ticket references in descriptions** - this is the most critical formatting step.

   ##### Hyperlinking Rules (MANDATORY)

   Every Jira ticket key (e.g., `HTM-XXXXX`, `HTM-YYYYY`), epic key, **and requirement ID** (e.g., `OF_10`, `CA_25`, `WS_10`) appearing **anywhere** in a ticket description MUST be a clickable hyperlink - **never plain text**.

   > **Verbatim fidelity is NOT violated by hyperlinking.** Converting `IF_01` to an ADF text node with an added `link` mark (or to Jira wiki `[IF_01|https://…/HTM-37375]`) preserves the **visible text** exactly — only the underlying link is added. This is a markup-format transformation (same category as HTML→Markdown conversion), not a content rewrite. **Hyperlinking requirement IDs is ALWAYS permitted and required**, even within verbatim-copied Description text. The displayed text remains unchanged; only clickability is added.

   **Ticket key syntax** (Jira wiki format):
   ```
   [HTM-XXXXX|https://<JIRA-SITE>/browse/HTM-XXXXX]
   ```

   **Requirement ID syntax** - requirement IDs (e.g., `OF_10`, `CA_25`) MUST also be hyperlinked to their corresponding Jira ticket using the requirement-to-ticket reference map built in Phase 6:
   ```
   [OF_10|https://<JIRA-SITE>/browse/HTM-XXXXX]
   [CA_25|https://<JIRA-SITE>/browse/HTM-YYYYY]
   ```

   **Apply in ALL sections:** Description, Acceptance Criteria (`customfield_10800`), Technical Notes (`customfield_25835`), Dependencies, Related, Background - anywhere a ticket key or requirement ID appears.

   **Examples of correct hyperlinking:**
   ```
   * Dependencies: [OF_10|https://<JIRA-SITE>/browse/HTM-XXXXX], [OF_13|https://<JIRA-SITE>/browse/HTM-YYYYY]
   * [CA_25|https://<JIRA-SITE>/browse/HTM-ZZZZZ] - Balance Adjustment
   * Impacts: [OR_10|https://<JIRA-SITE>/browse/HTM-AAAAA], [WS_10|https://<JIRA-SITE>/browse/HTM-BBBBB]
   * Epic: [HTM-NNNNN|https://<JIRA-SITE>/browse/HTM-NNNNN]
   ```

   **First pass (at creation time):** When composing each ticket's description, look up every ticket key in the reference map and render it as a markdown link. This covers:
   - The epic key
   - Existing tickets from gap analysis
   - Tickets created earlier in this batch

   **Second pass (after all tickets created):** Re-scan descriptions of tickets created earlier in the batch for any forward references (ticket keys that weren't yet known at creation time). Update those descriptions via `editJiraIssue` to add the missing links. Only edit tickets in `created_tickets`.

   **ADF-level link repair (all ADF fields):** When content is pushed as markdown, Jira converts markdown links (`[OF_10](https://...)`) into ADF `link` marks automatically. However, if verbatim source content contains bare requirement IDs (e.g. `OF_13`) without markdown link syntax, these will appear as plain text in the ADF. This applies to **all three ADF fields**: `description`, `customfield_10800` (Acceptance Criteria), and `customfield_25835` (Technical Notes). After pushing content, fetch the ADF for each field via REST API v3, walk all `text` nodes, and for any node containing an unlinked requirement ID pattern (`OF_\d+`, `CA_\d+`, `WS_\d+`, etc.):
   1. Split the text node into segments at each requirement ID boundary
   2. Wrap each requirement ID segment with an additional `link` mark: `{"type": "link", "attrs": {"href": "https://<JIRA-SITE>/browse/<TICKET-KEY>"}}`
   3. Preserve any existing marks (e.g. `strong`, `em`) on the original text node
   4. Skip text nodes that already have a `link` mark (already hyperlinked)
   5. PUT the fixed ADF back for all changed fields in a single `editJiraIssue` call

   **If no ticket key is known** for a referenced requirement, leave the requirement ID as plain text with `(no ticket)` suffix.

#### For EXISTING Requirements (ticket already exists):

1. **Do NOT create a new ticket.**

2. **Report the details** in the spec file:
   ```markdown
   ## Existing Coverage
   - **Ticket**: <EXISTING-TICKET-KEY>
   - **Status**: In Progress
   - **Modifications Needed**:
     - Add acceptance criterion: <new criterion from IA>
     - Update description to include: <missing detail>
     - Attach images: <list of images>
   ```

3. **Add a comment on the existing ticket** using `atlassian/atlassian-mcp-server/addCommentToJiraIssue`:
   ```
   Impact Assessment Update (<EPIC-KEY>):
   Requirement <REQ-ID> from <document name> maps to this ticket.
   
   Additional details/criteria identified:
   - <list of additions or changes>
   ```

#### For PARTIAL Requirements:

1. Follow "EXISTING" flow above, but explicitly list what's covered and what's missing.
2. If the gap is substantial enough to warrant a sub-task, offer to create one.

---

> ⚠️ **IMAGE EMBEDDING GATE — MUST PASS BEFORE PHASE 6a**
>
> Before proceeding to Phase 6a, verify that **every ticket created in Phase 6 that has images** has had:
> 1. Images uploaded via the REST attachments API
> 2. Attachment IDs collected from the upload response
> 3. `mediaSingle` nodes injected into the ADF description and PUT back
> 4. ADF re-fetched and verified to contain `mediaSingle` nodes with `type: "external"`
>
> **Do NOT defer image embedding to after Phase 6a.** Image embedding must be completed atomically for each ticket immediately after its description is populated. If you created a ticket without embedding its images, stop here, complete the embedding now, then continue to Phase 6a.

---

### Phase 6a: STANDARD TASKS - Create Fixed Delivery Tasks Under Epic

**Goal:** Ensure the standard set of delivery tasks exists under the epic. Create any that are missing.

#### Prefix Derivation

The task summary prefix is derived in this order of precedence:
1. **User-supplied prefix** - if the user provided a prefix string at invocation (third parameter, e.g. `CCSPAYM`). When a prefix is supplied, use it directly - **do not prompt the user for confirmation or a different prefix**.
2. **Epic summary prefix** - extract the prefix token from the Epic's summary field. The prefix is the first whitespace-delimited token before the first ` - ` separator (e.g. from `CCSPAYM - Pay Monthly Enhancements`, extract `CCSPAYM`).
3. **Epic key** - if no prefix can be determined, use the Epic key itself (e.g. `HTM-33124`).

Store the derived prefix as `<PREFIX>` for use throughout this phase.

#### Standard Task List

The following tasks MUST exist under the epic. Each task summary must start with `<PREFIX> - `:

| Task Summary (after prefix) | Label |
|---|---|
| Analysis - Delivery | `TEMPO_ONLY` |
| Project Management | `TEMPO_ONLY` |
| ST Planning | `TEMPO_ONLY` |
| Automated Testing | `TEMPO_ONLY` |
| Performance Testing | `TEMPO_ONLY` |
| UAT Support (Scrum Team) | `TEMPO_ONLY` |
| Config | `TEMPO_ONLY` |
| UAT Planning and Execution | `TEMPO_ONLY` |
| Scrum Ceremonies | `TEMPO_ONLY` |
| Post Release Work | `TEMPO_ONLY` |

Full summary format: `<PREFIX> - <Task Summary>` (e.g. `CCSPAYM - Analysis - Delivery`).

#### Procedure

1. **Search for existing tasks** - query Jira for all Task-type issues under the epic:
   ```
   project = HTM AND "Epic Link" = <EPIC-KEY> AND issuetype = Task ORDER BY created ASC
   ```
   Build a set of existing task summaries (normalised: trimmed, lowercased) for duplicate detection.

2. **For each standard task**, check whether a task with a matching summary already exists (case-insensitive match on the full `<PREFIX> - <Task Summary>` string):
   - **Exists** → skip, log `ALREADY EXISTS: <KEY> - <summary>`.
   - **Missing** → create it using `atlassian/atlassian-mcp-server/createJiraIssue` with:

   > **⚠ Verify-Before-Retry Rule**: If a create call returns no key, truncated output, or an ambiguous result — **search Jira for the summary under the epic before retrying**. Duplicate standard tasks are caused by retrying a silently successful creation. Only create if search returns zero matches.
     - `summary`: `<PREFIX> - <Task Summary>`
     - `issuetype`: `Task`
     - `project`: same project as the epic (e.g. `HTM`)
     - `parent`: `<EPIC-KEY>` (do NOT use `customfield_10014` - it is not on the HTM create screen)
     - `labels`: `["TEMPO_ONLY", "created-by-nova-agent"]`
     - **DO NOT add the epic key as a label** - standard tasks receive only `TEMPO_ONLY` and `created-by-nova-agent`, never the epic key
     - `description`: ADF with **three separate paragraph nodes** (do NOT embed `\n` or `\n\n` in a single text string):
       ```json
       {
         "type": "doc", "version": 1,
         "content": [
           { "type": "paragraph", "content": [{ "type": "text", "text": "<Task Summary> activities for the <SOW name> (<SOW-KEY> / <EPIC-KEY>)." }] },
           { "type": "paragraph", "content": [{ "type": "text", "text": "<One-sentence scope description for this task type.>" }] },
           { "type": "paragraph", "content": [{ "type": "text", "text": "Source: <source document filename> | Epic: <EPIC-KEY> | Prefix: <PREFIX>" }] }
         ]
       }
       ```
       > ⚠️ **Never put `\n` or `\n\n` inside a text node.** Literal newline escapes render as visible `\n` characters in the Jira UI. Use separate `paragraph` objects in the `content` array instead.
     - Add the created key to `created_tickets` set.

3. **Persist manifest** - append newly created standard task keys to `ccb-hu-tm-specs/ia/<EPIC-KEY>/_created_tickets.json` alongside the requirement-based tickets.

4. **Report** - include a Standard Tasks section in the Phase 7 summary:
   ```
   Standard Tasks:
     Created: CCSPAYM - ST Planning (HTM-XXXXX)
     Already existed: CCSPAYM - Config (HTM-YYYYY)
     ...
   ```

#### Safety Rules

- Apply the same **status guard** and **ownership rules** as Phase 6 - never delete or edit a non-owned task.
- Do NOT add standard tasks if this is a **dry-run** invocation.
- Do NOT apply the Requirement ID filter to this phase - standard tasks are always created regardless of which requirement IDs were specified.

### Phase 6b: VALIDATE TICKETS - Recursive Comparison Against Spec Files

**Goal:** Ensure every created Jira ticket faithfully captures all details from its corresponding spec file, with proper formatting, without scope expansion.

**This phase runs in a loop until zero discrepancies remain.**

#### Validation Procedure (per created ticket)

1. **Fetch the created ticket** using `atlassian/atlassian-mcp-server/getJiraIssue` with the ticket key from Phase 6.

2. **Load the corresponding spec file** - read `ccb-hu-tm-specs/ia/<EPIC>/<REQ-ID>/spec.md` for this ticket.

3. **Compare ticket against spec** - check every aspect:

   | Check | Pass Criteria | Fail Action |
   |-------|--------------|-------------|
   | **Custom fields not null** | `customfield_25835` (Technical Details), `customfield_10800` (Acceptance Criteria), and `customfield_17829` (Release Notes) are all non-null for Story tickets. These are set in the post-creation `editJiraIssue` step — a null value means that step was skipped | Populate the missing field(s) from the spec |
   | **Content completeness** | Every detail from the spec's Description, Technical Notes, Acceptance Criteria, and Assumptions is present in the ticket (Description = verbatim source only; `customfield_25835` = Technical Notes as ADF; `customfield_10800` = User Story + AC as ADF - no h3 headings) | Edit ticket to add missing content |
   | **AC field (`customfield_10800`)** | The Acceptance Criteria field contains the User Story + AC bullet list from the spec's "Acceptance Criteria (→ customfield_10800)" section | Populate or fix customfield_10800 |
   | **Release Notes (`customfield_17829`)** | For non-placeholder tickets, the Release Notes field is populated with a concise release note sentence | Populate customfield_17829 |
   | **Warning panel present in all three custom fields** | The first ADF node of each non-null custom field (`customfield_25835`, `customfield_10800`, `customfield_17829`) must be `type: "panel"` with `panelType: "warning"`. A non-null field whose first node is `type: "paragraph"` means the field was set via `editJiraIssue` with `contentFormat: markdown`, which silently drops the panel. This is the most common cause of missing AI disclaimers across a ticket batch. | Prepend the warning panel using ADF surgery (deep-copy to Hashtable, insert panel at index 0, PUT via REST API v3) |
   | **Components** | The Components field is populated with the component(s) determined in Phase 5 | Populate components |
   | **Component-prefix consistency** | For `RP_xx` requirements the component **must** include `Report`. If only `Care` (or another component) is set, the prefix override was missed during Phase 5 inference. | Fix via `editJiraIssue` with `{"components": [{"name": "Report"}]}` (plus any additional valid components); also correct `**Components**` in the spec file |
   | **Issue Type** | CA/CR → Story, SU/SE (with deliverables) → Task | Fix issue type |
   | **Labels** | SU/SE Tasks include `TEMPO_ONLY` label in addition to standard labels | Add missing labels |
   | **Summary format** | **Stories** (CA/CR): `<REQ-ID> - <title>` (no prefix). **Tasks** (SU/SE): `<PREFIX> - <REQ-ID> - <title>`. No extras appended. | Fix summary |
   | **Scope fidelity** | Ticket does not introduce requirements or details NOT in the spec file | Remove from ticket or flag as addition |
   | **Image references** | All images from the spec are attached and embedded in the description as ADF `mediaSingle`/`media` nodes with `type: "external"`, `layout: "align-start"`, correct attachment content URLs, and proportional dimensions (max 760px wide) | Attach missing images, rebuild attachment ID map, fix ADF media nodes |
   | **Data accuracy** | All numbers, field names, enums, thresholds match the spec exactly | Correct the ticket |
   | **Text completeness (smart-quote truncation)** | Every text node in the description matches the spec in full — no mid-sentence truncation. Spot-check any bullet or paragraph that contains curly/smart quotes (`“ ” ‘ ’`) in the spec: if the Jira text ends at the point where a curly quote appears in the source, the markdown→ADF converter silently dropped the remainder. Fix by fetching the ADF, appending the missing text with straight ASCII quotes, and PUTting back. | Append missing text via ADF surgery; replace curly quotes with straight quotes before the next ticket creation |
   | **Verbatim accuracy** | Description text must be copied verbatim from the spec Description section — no paraphrasing, no sentence merging, no omissions. Dense procedural sections (e.g. "Request Processing", numbered steps, sub-bullets with "That is," clauses) are high-risk: the agent may silently drop sentences or merge two separate statements into a parenthetical. Spot-check sentence-by-sentence against the spec markdown. A merged parenthetical (`"(including X)"`) replacing two explicit sentences is a failure; a dropped concluding clause is a failure. | Fetch the spec Description section; compare each sentence to the Jira text; repair paraphrased or omitted text via `Replace-InTextNodes` ADF surgery — find the exact substring in the offending text node and replace it with the verbatim spec text |
   | **Cross-links** | Every Jira ticket key (`HTM-XXXXX`) **and** every requirement ID (`CA_xx`, `IF_xx`, `RP_xx`, `SU_xx`, etc.) mentioned anywhere in the description (or in customfield_10800 / customfield_25835) must render as a clickable hyperlink pointing to the correct ticket. A bare `CA_01` in plain text is a failure — it must be an ADF link mark to the corresponding Jira ticket. Apply the reference map from Phase 6 to verify every occurrence. | Perform ADF-level link repair: fetch description ADF, deep-copy to hashtable, walk all text nodes, split each node at bare req IDs using `[regex]::Matches`, inject a `link` mark (`{"type":"link","attrs":{"href":"https://…/browse/HTM-XXXXX"}}`), PUT the repaired ADF back |

4. **Verify Jira formatting quality** - check and fix these formatting rules:

   ##### Tables
   - All tabular data MUST use Jira wiki table syntax (`||heading||` for headers, `|cell|` for rows)
   - Tables must have consistent column counts across all rows
   - No broken or orphaned table markup
   - If the ticket uses Markdown-style tables (`|---|`), convert to Jira wiki format

   ##### Images
   - Images MUST be embedded as ADF `mediaSingle`/`media` nodes with `type: "external"` and the correct attachment content URL - NOT wiki markup `!image.png|width=N!` (which produces broken nodes)
   - Display width: cap at 760px (Jira content area). If original is narrower, use original width
   - `media.attrs.width` and `media.attrs.height` MUST be the **original image dimensions** (not scaled). `mediaSingle.attrs.width` controls the display container size
   - All `mediaSingle` nodes MUST have `layout: "align-start"` or `"center"` and `widthType: "pixel"`
   - Sizing guidance: diagrams 800px, screenshots/wizards 700px, API flows 700px, data tables 600px, icons 200px
   - Every image attachment on the ticket MUST have a corresponding `mediaSingle` node in Description or Technical Details - attachments without inline embedding are a validation failure
   - Images MUST be placed inline at the contextually relevant position, NOT grouped at the bottom - split `bulletList` nodes if needed to place images between paragraphs matching the source document layout
   - Verify the `mediaSingle` node's `media.attrs.url` points to `/rest/api/3/attachment/content/<attachmentId>`
   - If any `mediaSingle` node uses `type: "file"` or includes a `collection` requirement, it is broken and must be replaced with the correct `type: "external"` node using the attachment content URL

   ##### Code Blocks and Payloads
   - ALL sample code, API payloads, JSON/XML examples, SQL, config snippets, and URLs with parameters MUST be in code blocks
   - Use Jira `{code:<language>}...{code}` syntax (e.g., `{code:json}`, `{code:sql}`, `{code:xml}`, `{code:java}`)
   - Inline code references (field names, method names, table names) should use `{{monospace}}` syntax
   - No raw code/payload text outside of code blocks

   ##### General Formatting
   - Headings use Jira syntax: `h2.`, `h3.`, etc.
   - Bullet lists use `*` (not `-`)
   - Numbered lists use `#`
   - Links use `[text|url]` syntax

   ##### Requirement Cross-Links
   - Every mention of a Jira ticket key (e.g., `HTM-XXXXX`) or epic key in the ticket description MUST be a clickable markdown hyperlink - never plain text
   - Use markdown link syntax (since tickets use `contentFormat: markdown`): `[HTM-XXXXX](https://<JIRA-SITE>/browse/HTM-XXXXX)`
   - Check all sections: Description, Acceptance Criteria, Technical Notes, Dependencies, Related, Background
   - If a referenced requirement has no known ticket, leave as plain text with `(no ticket)` suffix
   - Verify links resolve to the correct ticket by cross-referencing the requirement-to-ticket reference map built in Phase 6

5. **Record discrepancies** in a validation log:
   ```markdown
   ## Ticket Validation Log - Iteration <N>
   
   | Ticket | Check | Issue | Action Taken |
   |--------|-------|-------|-------------|
   | PROJ-101 | Content completeness | Missing AC-3 from spec | Added to ticket |
   | PROJ-101 | Tables | Markdown table not rendered | Converted to Jira wiki syntax |
   | PROJ-102 | Code blocks | JSON payload not in code block | Wrapped in {code:json} |
   | PROJ-102 | Images | Figure too large, no width set | Added |width=700| per sizing guidelines |
   | PROJ-102 | Images | Image grouped at bottom | Moved inline next to relevant description |
   | PROJ-103 | Images | Missing caption below figure | Added _Figure: ..._ caption |
   | PROJ-103 | Scope fidelity | Extra AC not in spec | Removed from ticket |
   | PROJ-101 | Cross-links | REQ-005 reference not linked to PROJ-99 | Added Jira link |
   ```

6. **Apply fixes** - use `atlassian/atlassian-mcp-server/editJiraIssue` to update each ticket that has discrepancies.

   **GUARD: Only edit tickets in the `created_tickets` set that are in "To Do" status.** If a ticket was pre-existing (not created by this agent), do NOT edit it - instead, add a comment listing the discrepancies found and recommend manual corrections. If an agent-owned ticket is not in "To Do" status, add a comment instead of editing. Never delete any ticket.

7. **Re-run comparison** - fetch the updated tickets and repeat steps 1-6. Continue until an iteration produces **zero discrepancies**.

8. **Append validation summary** to `ccb-hu-tm-specs/ia/<EPIC>/overview.md`:
   ```markdown
   ## Ticket Validation
   - **Iterations**: <N>
   - **Total Discrepancies Found**: <count>
   - **Formatting Fixes**: <tables fixed>, <code blocks added>, <images resized/repositioned>
   - **Final Status**: All tickets validated against specs ✓
   ```

**Safety limit:** Maximum 5 iterations. If discrepancies remain after 5 iterations, list them as unresolved in the overview and notify the user.

### Phase 6c: CREATE ISSUE LINKS - Formal Jira Relationships

**Goal:** Create formal Jira issue links between **Story-type tickets only** so that relationships are navigable in Jira's "Issue Links" panel - not just text references in descriptions. Supports **any** Jira link type available on the instance. Do NOT create links involving Task-type tickets.

#### Step 1: Discover Available Link Types

Call `atlassian/atlassian-mcp-server/getIssueLinkTypes` once at the start of this phase to retrieve the full list of link types configured on the Jira instance. Cache the result for the remainder of the phase.

Each link type has:
- **`name`** - the string to pass as `type` when creating a link (e.g., `"Dependent"`, `"Relates"`, `"Blocks"`, `"Cloners"`, `"Duplicate"`, `"Epic-Story Link"`, `"Problem/Incident"`)
- **`inward`** - label shown on the inward ticket (e.g., `"is depending on"`, `"is blocked by"`)
- **`outward`** - label shown on the outward ticket (e.g., `"prerequisite for"`, `"blocks"`)

Store these in a lookup map so the agent can select the correct type name for each relationship.

#### Step 2: Build the Relationship Map

Scan all spec files and the requirements matrix to identify every inter-ticket relationship **between Story-type tickets only**. Skip any ticket whose issue type is Task, Sub-task, Bug, or anything other than Story.

For each relationship, determine:
- **From ticket** - Jira key (must be a Story)
- **To ticket** - Jira key (must be a Story)
- **Relationship type** - the most appropriate Jira link type from the discovered list

Sources of relationships:

1. **Dependency relationships** - from each spec file's `## Dependencies` section:
   - If Story A lists Story B as a dependency → use a dependency-style link type (e.g., `"Dependent"`, `"Blocks"`, or whatever is available that conveys prerequisite semantics)
   - Resolve each requirement ID to its Jira ticket key using the reference map from Phase 6
   - **Skip** any dependency where either side is a Task-type ticket

2. **Cross-cutting / relates-to relationships** - Stories that reference other Stories in Description, Acceptance Criteria, or Technical Notes but are NOT listed as dependencies:
   - Use a general association link type (e.g., `"Relates"`)
   - For cross-cutting requirements that impact multiple Stories, create links from the cross-cutting Story to each impacted Story
   - **Skip** any relationship where either side is a Task-type ticket

3. **Duplicate / clone relationships** - if any Stories are identified as duplicates or derived copies → use `"Duplicate"` or `"Cloners"` if available

4. **Blocking relationships** - if any Story explicitly states it blocks another Story → use `"Blocks"` if available

5. **Any other relationship types** - if the document or spec files describe other relationship semantics (e.g., "caused by", "is parent of", "split from"), match to the closest available Jira link type from the discovered list. Both sides must be Stories.

6. **Sibling references** - After building links from the sources above, perform a final scan of all Story descriptions for references to **other Story requirement IDs** (e.g., `IF_01` mentions `IF_03` and `IF_04` in its text). For every pair of Stories that reference each other — directly or asymmetrically (A mentions B but B doesn't mention A) — create a `"Relates"` link if no link of any type already exists between them. This catches implicit sibling relationships expressed in natural language (e.g., "uses the same template as IF_03", "see also CF_02") that are NOT listed as formal dependencies. Before creating each link, check if any link already exists between the two tickets (any direction, any type) — skip if already linked.

7. **Deduplicate** - for each ordered pair (A, B, type), create only one link regardless of how many times the relationship appears.

**Hard rule:** Do NOT create any link where either side is a Task-type ticket.

#### Step 3: Select the Best Link Type

For each relationship, choose the link type whose `inward`/`outward` labels best match the intended semantics:

| Relationship Intent | Preferred Type | Fallback |
|--------------------|-----------------|-----------|
| A depends on / requires B | `"Dependent"` (inward="is depending on") | `"Blocks"` (reversed direction) |
| A blocks B | `"Blocks"` (outward="blocks") | `"Dependent"` (reversed direction) |
| A is related to B | `"Relates"` | Any symmetric type |
| A is duplicate of B | `"Duplicate"` | `"Relates"` |
| A is cloned from B | `"Cloners"` | `"Relates"` |
| A caused B (incident) | `"Problem/Incident"` | `"Relates"` |
| Generic / unmatched | `"Relates"` | First symmetric type available |

If the preferred type is not in the discovered list, use the fallback. If the fallback is also unavailable, use `"Relates"` (or the first available symmetric link type).

#### Step 4: Create the Links

Use `atlassian/atlassian-mcp-server/createIssueLink` for each relationship:

```
createIssueLink(
    inwardIssue: "<TICKET-A>",
    outwardIssue: "<TICKET-B>",
    type: "<link type name from discovered list>"
)
```

**Direction semantics (critical for asymmetric link types):**
- `inwardIssue` = the ticket that displays the **inward** label (e.g., "is depending on", "is blocked by")
- `outwardIssue` = the ticket that displays the **outward** label (e.g., "prerequisite for", "blocks")

Example - "A depends on B":
```
createIssueLink(inwardIssue: "A", outwardIssue: "B", type: "Dependent")
// A shows "is depending on B"
// B shows "prerequisite for A"
```

Example - "A blocks B":
```
createIssueLink(inwardIssue: "B", outwardIssue: "A", type: "Blocks")
// A shows "blocks B"
// B shows "is blocked by A"
```

#### Link Scope

Create links between:
- **New Story ↔ New Story** tickets (both in `created_tickets`, both Story type)
- **New Story ↔ Existing Story** tickets (new Story created this session linked to pre-existing Story from gap analysis)
- Do NOT create links between two pre-existing tickets (neither in `created_tickets`)
- Do NOT create links involving Task-type tickets under any circumstances

#### Error Handling

| Error | Action |
|-------|--------|
| `getIssueLinkTypes` fails | Log warning, skip link creation entirely, report to user |
| Preferred link type not available | Use fallback type per the table above |
| Ticket key not found | Skip the link, log warning |
| Duplicate link rejected by Jira | Catch error, skip silently |
| Permission denied | Log warning, continue with remaining links |

#### Record Results

Append link creation results to `ccb-hu-tm-specs/ia/<EPIC>/overview.md`:
```markdown
## Issue Links Created

| # | From | Link Type | Relationship | To | Status |
|---|------|-----------|--------------|----|--------|
| 1 | PROJ-101 | Dependent | is depending on | PROJ-50 | ✓ |
| 2 | PROJ-102 | Dependent | is depending on | PROJ-101 | ✓ |
| 3 | PROJ-105 | Relates | relates to | PROJ-50 | ✓ |
| 4 | PROJ-103 | Blocks | blocks | PROJ-104 | ✓ |

**Summary**: <total> links created across <N> link types
```

<required>
**On activation:**
1. Use `manage_todo_list` to plan Jira ticket creation steps — mark in-progress before starting, completed immediately after finishing.
2. Populate ADF fields and embed images per requirement spec.
3. Create standard delivery tasks, validate ticket structure, and add issue links.
4. Never create duplicate tickets — verify existence before creation.
</required>
