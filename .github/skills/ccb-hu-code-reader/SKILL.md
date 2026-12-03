---
name: ccb-hu-code-reader
description: "Use when reading an existing document, scanning the codebase via nova-rag MCP to identify delta, and producing a change_plan.json grounded in code evidence. Code is the primary content source — SOWs validate scope only."
---

## When to Use

- When updating a Use Case or Interface Agreement document based on code changes
- When building a code delta report between existing documentation and current implementation
- When producing a change_plan.json for the document pipeline (doc-writer → doc-finaliser)
- When triggered with "read code for [document name]" or "update [document name]"

<required>
**On activation:**
1. Use `manage_todo_list` to plan the code-reader steps — mark in-progress before starting, completed immediately after finishing.
2. Locate the target document at the provided `SOURCE_DOCS_PATH`.
3. Resolve the current release branch dynamically (Step 0).
4. Read the document and build doc-inventory.json (Step 1).
5. Run nova-rag MCP code discovery and build the delta report (Steps 2-5).
6. Fetch SOWs via bulk JQL for scope validation (Step 3.5).
7. Run automated quality checks on all content items (Step 8).
8. Run the mandatory self-review passes (Step 11).
9. Produce change_plan.json and proceed autonomously through the pipeline (Steps 9-10).
</required>

## Purpose

For a given Use Case or Interface Agreement document, read the existing 
document in full, scan the relevant codebase via nova-rag MCP, identify 
the delta between what the document describes and what the code 
implements, and produce update-ready content grounded entirely in code.

This skill is the primary content source for document updates.
SOWs are used only for validation after the code delta is established.

**Content hierarchy:**
1. Code (primary) — what the system actually implements
2. SOWs (validation) — confirms scope, flags gaps
3. Existing doc (style/structure) — governs tone, person, tense, headings

---

## Trigger

"read code for [document name]"
"code-reader [document name]"
"update [document name]"

When triggered with a document name, the skill automatically:
1. Locates source document at the provided `SOURCE_DOCS_PATH`:
   `<SOURCE_DOCS_PATH>/[Document Name]/`
   This path must be provided by the caller — there is no default.
   Finds the highest version .docx file in that folder.
2. Resolves current release branch dynamically (Step 0)
3. Reads document and extracts ALL key terms including:
   CCS, eSIM, Fusion, Offer Manager, PayOn, Hybrid, OCS,
   Pre-Pay Broker, O2 SOA, plus all document-specific terms
4. Discovers modules dynamically across all repos:
   cis-hu-tm-java, cis-hu-tm-vb, cis-hu-tm-server, cis-hu-tm-net
5. Runs code delta analysis via nova-rag MCP
6. Fetches ALL SOWs via bulk JQL, scores against document
7. Cross-references code delta with SOW scan
8. Runs automated quality checks on all content items
9. Builds change_plan.json with items passing quality checks
10. Proceeds autonomously through doc-writer, finaliser, verifier

No user interaction required unless:
- Jira credentials not set (prompts once)
- nova-rag MCP unavailable (reports and stops)
- Zero changes found (reports and stops)
- Pipeline script fails (reports and stops)

No additional instructions needed after the trigger.
Do not ask permission between steps.
`SOURCE_DOCS_PATH` must be provided by the calling agent.
Do not ask which repos to check — always check all four.
Do not ask which SOWs to fetch — always fetch all via bulk JQL.
Do not pause for manual approval — quality checks are automated.

**Prerequisites:**
- `SOURCE_DOCS_PATH` provided by calling agent
- nova-rag MCP connected and working
- GitHub MCP connected and working (for document reading and branch resolution only)
- Jira credentials set (`JIRA_USER`, `JIRA_API_TOKEN` environment variables)
- Jira instance: hansentechnologies.atlassian.net

---

## Step 0 — Resolve current release branch

Before any code query, determine the current latest release branch 
dynamically. Never hardcode a branch name.

Run:
gh api repos/hansen-technologies/cis-hu-tm-java/branches \
  --paginate \
  --jq '[.[] | select(.name | startswith("release/CI_"))] | 
        max_by(.name | sub("release/CI_"; "") | 
        split(".") | map(tonumber)) | .name'

Store the result as current_branch and use it for ALL subsequent 
GitHub MCP queries in this skill run.

Apply the same dynamic resolution for:
- cis-hu-tm-server → same release/CI_* pattern
- cis-hu-tm-vb → uses master (stable, no versioning)
- ccb-hu-tm-api-specs → uses main (stable, no versioning)

Log the resolved branch in the Gate 0 report:
"Code scanned against: [resolved branch] (resolved at runtime)"

---

## Step 1 — Read the existing document in full

Extract the full markdown baseline using doc-extractor:

python .github/scripts/extract_docx.py \
  --input "specs/tech-docs/[Document Name]/[Document Name] v[X.X].docx" \
  --output-dir "specs/working/[doc-slug]/"

**Document size check:**

After extraction, check paragraph count from extract_docx.py output.

- **If document < 1500 paragraphs:** Proceed with full document analysis
- **If document >= 1500 paragraphs:** Focus mode required

**Focus mode for large documents:**

1. Build document inventory as normal
2. After nova-rag code searches (Step 3.2), identify which sections have code evidence
3. After SOW scoring (Step 3.5), identify which sections relate to in-scope SOWs
4. **Only map changes to sections matching these criteria:**
   - Headings matching file paths from nova-rag findings (e.g., "Flexible Cap" matches FlexibleCapService.java)
   - Headings matching SOW functional areas (e.g., "Change Bundle" matches HUBSOW about bundle changes)
5. Do NOT attempt to map all 40+ use case paths
6. Flag unmapped sections in change plan as "Not reviewed - outside delta scope"

**Example focus:**
For Care - Modify Subscription (2,694 paragraphs, 47 headings):
- Nova-rag finds: Flexible Cap, CCS integration, Trial period code
- SOWs in scope: 10 SOWs about Flexible Cap and Netcracker
- **Map changes to:** "Change Flexible Cap" section and "Special Requirements - CCS"
- **Skip:** 43 other use case paths not in delta scope

From the extracted markdown, build a complete inventory.
For each section/heading, record:
- Heading text and level
- Full paragraph content under that heading
- Key functional terms mentioned (system names, process names, 
  field names, API names, status values)
- What the doc claims the system does

Store as specs/working/[doc-slug]/doc-inventory.json:

{
  "document": "Care - Modify Subscription",
  "version": "v6.3",
  "sections": [
    {
      "heading": "Change Flexible Cap (Safety Buffer / High Usage Limit)",
      "level": 3,
      "content": "...",
      "key_terms": ["Safety Buffer", "High Usage Limit", "Flexible Cap", "OCS"],
      "claims": ["CSA can add Safety Buffer via three methods"]
    }
  ]
}

---

## Step 2 — Identify relevant repos and modules

Based on the document type and functional areas identified in Step 1,
determine which GitHub repos and modules to scan.

Primary repos to always check:
- cis-hu-tm-java branch [current_branch] — main HUB Java application
- cis-hu-tm-server branch [current_branch] — server layer
- cis-hu-tm-vb branch master — VB agent frontend (Care documents)

Document-type specific repos:
- Care agent docs → also check cis-hu-tm-vb (agent UI logic)
- Self Care docs → focus on hub_selfcare module in cis-hu-tm-java
- Interface Agreement docs → also check ccb-hu-tm-api-specs
- CDR/Rating docs → focus on ocs, usage modules
- Payment docs → focus on payment_api, billing_partner, payon_payment

Module selection from cis-hu-tm-java/tesco_mobile/:
1. Extract key_terms from doc-inventory.json
2. Search module names and package names for those terms
3. Start broad — include any module that could plausibly relate
4. Narrow after initial scan based on actual content found

---

## Step 3 — Identify delta since last document update

### 3.1 — Find last document release

Read the Issue History table from the extracted document markdown.
Find the last SOW incorporated and its release number.

Example: "Last update: HUBSOW-838, Release 22.4"
Store as: last_doc_release = "CI_22.4"

If Issue History table is empty or cannot determine release:
- Use the earliest known release branch (CI_9.1)
- Flag in report: "No prior release identified, scanning full codebase"

### 3.2 — Discover relevant code via nova-rag MCP

**Use nova-rag MCP exclusively for all code discovery.**
Nova-rag MCP performs semantic search across all indexed repos with no file limits.

**If nova-rag MCP is unavailable, PAUSE the pipeline and report to user.**
Do NOT attempt GitHub Compare API or GitHub code search.

**Step 3.2.1 — Extract key business terms**

From doc-inventory.json (built in Step 1), extract all key functional terms:
- System names (OCS, CCS, Netcracker, Offer Manager, ReD)
- Process names (Subscription Deactivation, Service Provisioning)
- Entity names (TransactionDeactivate*, ServiceOrder, Agreement)
- API names (POST /subscriptions/deactivate, DELETE /subscription/deactivate)
- Status values (DEACTIVATESNO, PROVISION_WAIT, DEREG, NCCOMP, CCSCOMP)
- Field names (deactivationReason, masterMPN, ocsSubscriberKey, csSubscriberKey)

Store as: document_terms = list of 20-50 key terms

**Step 3.2.2 — Search code for document terms via nova-rag MCP**

For EACH key term, run semantic search across all indexed repos:

```javascript
mcp_nova-rag_search(
    query="[key_term] [document_context]",
    top_k=10
)
```

Run queries for each functional area:
- **Core workflow terms:** "deactivation service order", "subscription provisioning"
- **Integration terms:** "CCS Matrixx", "Netcracker deactivation", "Offer Manager hybrid", "eSIM cancellation"
- **Business terms:** "ETC calculation", "trial period", "family perk", "credit agreement"
- **Technical terms:** "API endpoints", "DTO", "status transitions"

**CRITICAL: Parse each nova-rag result immediately after search**

Nova-rag MCP returns formatted text output, not JSON. After EACH search call:

1. Parse the formatted output string line by line
2. Extract structured data:
   - **Source path:** Look for "Source:" or "File path:" field
   - **Relevance score:** Look for "Relevance score:" field (0.000-1.000)
   - **Chunk text:** Look for "Chunk text:" or "Content:" field
3. Store in structured list before moving to next search
4. **Only store results with score >= 0.500**

Example parsing pattern:
```javascript
const results = [];
const outputLines = novaRagOutput.split('\n');
let currentResult = {};

for (const line of outputLines) {
  if (line.includes('Source:') || line.includes('File path:')) {
    if (currentResult.path) results.push(currentResult);
    currentResult = { path: extractPath(line) };
  } else if (line.includes('Relevance score:')) {
    currentResult.score = parseFloat(extractScore(line));
  } else if (line.includes('Chunk text:') || line.includes('Content:')) {
    currentResult.content = extractContent(line);
  }
}
```

Do NOT attempt to process 80KB of raw text in one pass.
Parse incrementally after each search.

For each result with score >= 0.500:
- Note the source file path and module
- Note the relevance score
- Record which repo/module it came from (cis-hu-tm-java, cis-hu-tm-vb, cis-hu-tm-server)

Store discovered files as:
```json
{
  "relevant_files": [
    {
      "path": "tesco_mobile/billing_partner/resources/SubscriptionsResource.java",
      "module": "billing_partner",
      "repo": "cis-hu-tm-java",
      "relevance_score": 0.785,
      "matched_terms": ["CCS", "selected-balances", "Matrixx"]
    }
  ],
  "discovery_method": "nova_rag_mcp",
  "terms_searched": 25,
  "files_found": 42
}
```

**Critical rule:** Missing a relevant file = missed delta = wrong output.
Over-scanning is ALWAYS safer than under-scanning. When in doubt, include the file.

### 3.3 — Read file content via nova-rag MCP

For each file in relevant_files[] discovered in Step 3.2:

**Step 3.3.1 — Read full file content via nova-rag MCP**

Use nova-rag MCP to fetch complete file content with additional context:

```javascript
mcp_nova-rag_search(
    query="file:[file_path] full content",
    top_k=1
)
```

If nova-rag does not return full file content, use GitHub MCP as read-only fallback:

```javascript
github_get_file_contents(
    owner="hansen-technologies",
    repo="cis-hu-tm-java",
    path="tesco_mobile/billing_partner/resources/SubscriptionsResource.java",
    ref="release/CI_26.7"
)
```

**Step 3.3.2 — Extract implementation details**

From each file, extract:
- **API endpoints:** HTTP method, path, parameters, request/response DTOs
- **Method signatures:** public methods, parameters, return types, annotations
- **Business logic:** conditions, state transitions, validation rules
- **Field names:** entity fields, DTO fields, enum values
- **Status values:** workflow states, error codes
- **Error handling:** try-catch blocks, error responses, fallback behavior

**Step 3.3.3 — Map to document sections**

Using doc-inventory.json section headings:
- Match extracted code to document sections by functional area
- Flag code found that has NO corresponding section (candidate for new content)
- Flag sections that have NO code evidence (candidate for removal/deprecation)

Build code_evidence:
```json
{
  "file": "tesco_mobile/accounts_partner/resources/HybridAccountsResource.java",
  "api_endpoint": "DELETE /{billing_account_id}/subscription/deactivate",
  "parameters": ["ocs_subscriber_key", "cs_subscriber_key", "mpn"],
  "document_section": "Third Party Interfaces > Offer Manager",
  "relevance": "HIGH",
  "confidence": 0.892
}
```

### 3.4 — Find changes since last document update via nova-rag MCP

For files discovered in Step 3.2, use nova-rag MCP to filter by date/release
to identify what changed since last document update.

**Step 3.4.1 — Determine last document date**

From Issue History table in the extracted document (Step 1):
- Find the last SOW incorporated and its release date
- Store as: `last_doc_date` (e.g., "2022-11-15" for Release CI_22.4)
- Store as: `last_doc_release` (e.g., "CI_22.4")

If Issue History is empty or cannot determine:
- Use earliest known release (CI_9.1, 2014-01-01)
- Flag in report: "No prior release identified, scanning full history"

**Step 3.4.2 — Search for changes after last document date via nova-rag**

For each functional area identified in Step 3.2.1:

```javascript
mcp_nova-rag_search(
    query="[functional_area] modified after [last_doc_date] release [last_doc_release]",
    top_k=20
)
```

Run targeted date-filtered queries:
- "CCS integration modified after 2022-11-15 release CI_22.4"
- "Netcracker deactivation modified after 2022-11-15 release CI_22.4"
- "Offer Manager API modified after 2022-11-15 release CI_22.4"
- "eSIM cancellation modified after 2022-11-15 release CI_22.4"

**Only use results scoring >= 0.500**

Filter to files modified AFTER last_doc_date.
These are candidates for delta items.

**Step 3.4.3 — Read modified files via nova-rag**

For each file identified in Step 3.4.2:
- Read full content via nova-rag MCP (from Step 3.3 method)
- Extract implementation details (APIs, methods, business logic)
- Note what functionality appears to have changed

Store as:
```json
{
  "modified_files": [
    {
      "path": "tesco_mobile/billing_partner/resources/SubscriptionsResource.java",
      "last_modified": "2024-03-15",
      "commit_message": "feat: add CCS selected balances API",
      "document_section": "Third Party Interfaces",
      "relevance_score": 0.823
    }
  ]
}
```

### 3.5 — Get SOWs in scope

#### 3.5.1 — Fetch delivered SOWs via bulk JQL

**CRITICAL: Only fetch delivered SOWs (Task Complete status)**

Never fetch all statuses — this includes hundreds of irrelevant tickets.
Use this EXACT JQL pattern:

```javascript
const jql = `project in (HUBSOW, CHSOW) 
             AND status = 'Task Complete' 
             AND resolved >= '${last_doc_date}' 
             ORDER BY resolved ASC`;
```

Where `last_doc_date` is extracted from Issue History table (Step 3.4.1).

**Pagination:**
- Use maxResults=100 per page
- Loop until startAt >= total
- Do NOT stop at first 100 results

Example pagination loop:
```javascript
let startAt = 0;
const maxResults = 100;
let allSows = [];
let total = 0;

do {
  const result = await jiraSearch(jql, startAt, maxResults);
  if (startAt === 0) total = result.total;
  allSows.push(...result.issues);
  startAt += maxResults;
} while (startAt < total);
```

Fields to fetch per SOW:
- summary
- description
- status
- fixVersions
- resolutiondate (resolved field)
- issuelinks

Expected: 50-150 delivered SOWs (not 200+)
Performance: ~2-3 API calls with pagination

Store as: `specs/working/[doc-slug]/all-sows.json`

#### 3.5.2 — Read doc-matrix for document scope

Read doc-matrix.xlsx for this document — find all Y-marked SOWs.
These define which SOWs are in-scope for this document.

Build initial candidate list from Y markers.

#### 3.5.3 — Filter SOWs by delivery date

For each SOW in all-sows.json:

**Check resolutiondate field:**
- SOW `resolutiondate < last_doc_date` → skip (already incorporated)
- SOW `resolutiondate >= last_doc_date` → candidate for review
- SOW `status = "In Progress"` or `"Quote Accepted"` → flag, don't document yet
- SOW `status = "Done"` or `"Closed"` → review for inclusion
- SOW `status = "Cancelled"` or `"Declined"` → skip

For each candidate SOW:
- Fetch HTM delivery stories via "is delivered by" Jira links
- Extract technical terms from HTM story descriptions
- Match technical terms against changed_files list
- Confirm: does the SOW change appear in the git diff?

SOW matching results:
```json
{
  "sow_id": "HUBSOW-1234",
  "release": "CI_24.3",
  "resolutiondate": "2024-03-15",
  "status": "Done",
  "matched_files": ["tesco_mobile/hub_provision/services/ServiceProvisioner.java"],
  "match_confidence": "HIGH"
}
```

### 3.6 — Content source mapping by section type

Different document sections require different primary sources.
Apply this mapping when building the change plan:

| Section Type | Primary Source | Secondary Source |
|---|---|---|
| Third Party Interfaces | Code (API endpoints, DTOs) | SOW for context |
| Data Attributes | Code (field names, types, validation) | SOW for business meaning |
| Use Case Paths | Code + SOW (two content types) | See TYPE 1/TYPE 2 rules below |
| Business Rules | SOW (rule definitions, conditions) | Code to confirm logic |
| Special Requirements | Both equally | Cross-reference required |
| Pre/Post conditions | SOW (business conditions) | Code to confirm |
| System Properties | Code (property keys, usage) | SOW for business context |

**Rules:**

**1. For Use Case Paths — Two Content Types:**

**TYPE 1 — System behaviour steps (code-first):**
- Pattern: "HUB calls [API]", "HUB updates [status]", "HUB sends transaction to [system]"
- Primary source: nova-rag MCP (confirms implementation)
- Extract: API calls, status transitions, system actions
- Only include if confirmed in code
- Tag: `[CODE]`

**TYPE 2 — Agent interaction steps (SOW-first):**
- Pattern: "CSA selects [option]", "HUB presents [screen]", "CSA explains [to customer]"
- Primary source: SOW descriptions and HTM stories
- Secondary: cis-hu-tm-vb (VB agent frontend — confirms UI exists)
- Search nova-rag with scope filter for cis-hu-tm-vb:
  ```javascript
  mcp_nova-rag_search(
      query="[step description]",
      top_k=5,
      filters={"scope": ["cis-hu-tm-vb/master"]}
  )
  ```
- Include if found in SOW + VB UI confirms screen exists
- Include as `[SOW-ONLY]` with flag if VB not found
- Tag: `[SOW]` or `[SOW-ONLY]`

**Content gate for Use Case Paths:**
- Remove: "TM would like", "we require", "it is requested"
- Remove: Project metadata, names, dates, OKRs
- KEEP: "HUB [verb]...", "CSA [verb]...", "If [condition]..."
- KEEP: Conditional workflow logic
- KEEP: Step descriptions even if phrased as "the system will [verb]" — convert to present tense
  - "the system will send" → "HUB sends"

**2. For Business Rules:**
- Extract workflow changes from SOW descriptions
- Confirm each step exists in code before including
- If SOW describes workflow change but code not found → flag as `[SOW-ONLY]`
- If code shows new logic but no SOW → flag as `[CODE-ONLY]`

**3. For Third Party Interfaces and Data Attributes:**
- Extract from code first (API paths, field names, HTTP methods, DTOs)
- Use SOW for business context and terminology only
- Never use SOW API descriptions as primary — always verify against actual code

**4. For Special Requirements:**
- Combine both sources
- Code provides: property keys, validation rules, system behaviour
- SOW provides: business rationale, trigger conditions

**5. Content gate still applies to all sources:**
- No requirement language from SOWs
- No class names or method names from code
- All content in 3rd person present tense

### 3.7 — Build delta

For each changed file confirmed relevant:
- Map to document section using doc-inventory.json key_terms
- Determine: is this change reflected in the document?
  - Yes → mark section "confirmed current"
  - No → delta item, document update needed
- Draft proposed content from code evidence only

For each in-scope SOW not found in changed_files:
- Flag as "SOW delivered but code change not found in relevant modules"
- Use nova-rag MCP to search for SOW-related changes across all repos:
  ```javascript
  mcp_nova-rag_search(
      query="[SOW_functional_area] [SOW_technical_terms] modified after [last_doc_date]",
      top_k=20
  )
  ```
- Check cis-hu-tm-server and cis-hu-tm-vb using nova-rag date-filtered queries
- Only use results scoring >= 0.500

Record code evidence:
```json
{
  "section": "Subscription Deactivation - Main Path",
  "doc_claim": "CSA initiates deactivation via Care Hub wizard",
  "code_evidence": [
    {
      "file": "tesco_mobile/hub_provision/services/ServiceProvisioner.java",
      "status": "modified",
      "changes": 47,
      "evidence": "Deactivation batch job processes DEACTIVATESNO service orders",
      "confidence": "HIGH"
    }
  ],
  "delta": "Code confirms workflow as documented",
  "update_needed": false
}
```

Confidence levels:
- HIGH: Direct match, code change maps to document section
- MEDIUM: Indirect match, related functionality identified
- LOW: Weak match, may be tangential change
- NONE: No code evidence found — flag as unverifiable

---

## Step 5 — Build complete delta report

After analyzing nova-rag search results and changed files, compile delta report.

Each delta item must be tagged with its source:
- `[CODE]` — found in code, confirmed
- `[SOW]` — found in SOW, code confirmed  
- `[SOW-ONLY]` — found in SOW, code not confirmed
- `[CODE-ONLY]` — found in code, no SOW coverage

Format:

```
[Document Name] — Code Delta Report
─────────────────────────────────────────────
Document version : vX.X
Code version     : [current_branch] (resolved at runtime)
Last doc release : [last_doc_release] (from Issue History)
Scan date        : [today]

Code discovery   : nova-rag MCP semantic search
Relevant modules : N modules scanned
Changed files    : N files modified in relevant modules
In-scope SOWs    : N SOWs delivered since last doc release

Sections reviewed: N
Sections with delta: N
Sections confirmed current: N
Sections not verifiable: N

DELTA ITEMS:
─────────────────────────────────────────────

1. Section: [heading]
   Source: [CODE] / [SOW] / [SOW-ONLY] / [CODE-ONLY]
   Status: UPDATE NEEDED / NEW CONTENT NEEDED / CONFIRMED CURRENT / UNVERIFIABLE
   Changed file: [filename] ([N] changes, [status])
   Doc says: [current doc content]
   Code shows: [what code implements]
   SOW says: [what SOW describes] (if source is [SOW] or [SOW-ONLY])
   Confidence: HIGH / MEDIUM / LOW
   SOW confirmation: [HUBSOW-XXXX] (optional)
   Proposed content: [new paragraph grounded in code evidence]

2. [Continue for all delta items...]

SECTIONS CONFIRMED CURRENT (no code changes):
─────────────────────────────────────────────
  [heading 1] — no changes found via nova-rag search
  [heading 2] — no changes found via nova-rag search

UNVERIFIABLE SECTIONS:
─────────────────────────────────────────────
  [heading] — no code evidence found in changed files
  Action: Manual review needed

SOW COVERAGE:
─────────────────────────────────────────────
  [CODE] items: N (code confirmed, documented)
  [SOW] items: N (SOW + code confirmed)
  [SOW-ONLY] items: N (SOW delivered, code not found) → escalate
  [CODE-ONLY] items: N (code changed, no SOW) → undocumented changes
  
  Matched to code changes: N SOWs
  Not found via nova-rag search: N SOWs → [SOW-IDs] (escalate)
  Not relevant to document: N SOWs → [SOW-IDs] (dropped)
```

---

## Step 7 — SOW validation summary

SOWs are validated in Step 3.5 during delta building.
This step produces the final summary for Gate 0 presentation.

For each SOW checked in Step 3.5:
- Matched via nova-rag search → include in delta report with HIGH confidence
- Found in secondary repo (server/vb) via nova-rag → include with MEDIUM confidence
- Not found in any repo → escalate as "SOW not evidenced in code"

SOW validation summary format:
```
SOW Validation — [Document Name]
──────────────────────────────────
SOWs checked: N
Confirmed via nova-rag search: N
Found in secondary repos: N
Not found in code: N → [SOW-IDs] (escalate)
Not relevant to document: N → [SOW-IDs] (dropped)
```

Escalation criteria:
- SOW marked Y in matrix but no code changes found
- SOW delivered in release range but not found via nova-rag search
- HTM story describes technical change but no matching files

Action: Flag for manual review before Gate 0 presentation.

---

## Step 8 — Automated quality checks (runs before adding items to change plan)

<system-reminder name="content-quality-gate">
No content item may enter change_plan.json until it has passed every
check in the Quality Check Loop below. Run each check explicitly — do
not assume an item is clean. Excluded items are logged and the pipeline
continues; never pause for user confirmation.
</system-reminder>

For each proposed content item from the delta report (Step 5):

### Quality Check Loop

1. **Content source validation:**
   - Code-first items ([CODE]): nova-rag score >= 0.500
   - SOW items ([SOW]): must have HTM story confirmation
   - If neither condition met → exclude item, log as "excluded - insufficient evidence"

2. **Requirement language scan:**
   - Search content for blocklist terms:
     - "shall", "must", "should", "will" (in requirement context)
     - "have requested", "would like", "TM would like"
     - "to be advised", "proof of concept", "trial"
     - "the following changes are required", "has led to"
   - If found → exclude item, log as "excluded - requirement language"

3. **Technical detail scan:**
   - Search content for:
     - Java class names (CamelCase ending in .java context)
     - Method names (camelCase with parentheses)
     - File paths (contains .java, .vb, .cs)
   - If found → exclude item, log as "excluded - implementation details"

4. **Tense and person check:**
   - All verbs must be present tense ("sends" not "will send")
   - All content must be 3rd person ("HUB", "CSA", not "you", "we")
   - If future tense or wrong person → attempt auto-correction
   - If correction fails → exclude item, log as "excluded - tense/person"

5. **Interface Agreement content filter (if applicable):**
   - If document type is "Interface Agreement":
     - Search content for UI/agent workflow terms:
       - "CSA selects", "agent clicks", "screen displays"
       - "Care Hub wizard", "front-end validation"
       - "agent permissions", "user interface"
     - If found → exclude item, log as "excluded - UI content in IA"

6. **Collision detection:**
   - Check if multiple items target the same heading
   - If collision detected:
     - Keep highest confidence item
     - Log others as "excluded - collision with higher priority item"

### Quality Check Results Log

After all items processed, produce log:

```json
{
  "quality_check_summary": {
    "total_items_scanned": 15,
    "items_passed": 12,
    "items_excluded": 3,
    "exclusions": [
      {
        "item": "Business Rules > BR 42 Credit Check",
        "reason": "requirement language",
        "detected_phrase": "TM would like to implement"
      },
      {
        "item": "Third Party Interfaces > OCS Integration",
        "reason": "insufficient evidence",
        "nova_rag_score": 0.423
      },
      {
        "item": "Data Attributes > Subscriber Key",
        "reason": "implementation details",
        "detected_phrase": "OcsSubscriberDTO.getSubscriberKey()"
      }
    ]
  }
}
```

### Auto-Proceed After Quality Checks

If `items_passed >= 1`:
- Build change_plan.json with passing items
- Log excluded items for reference
- Proceed automatically to Step 9 (produce change plan)

If `items_passed == 0`:
- Report to user: "No valid content items after quality checks"
- Show exclusion log
- Stop pipeline (genuine blocker)

Never pause for manual approval — quality checks are deterministic.
Never ask user to review excluded items — log and proceed.

---

## Step 9 — Produce change plan

After automated quality checks complete (Step 8), produce change_plan.json 
in the standard format consumed by doc-writer:

{
  "document": "[Document Name]",
  "source_version": "vX.X",
  "target_version": "vX.Y",
  "generated_by": "code-reader",
  "code_version": "[current_branch resolved at runtime]",
  "scan_date": "[today]",
  "quality_check_summary": {
    "items_passed": 12,
    "items_excluded": 3,
    "exclusions_logged": true
  },
  "changes": [
    {
      "type": "replace_paragraph",
      "target_heading": "[heading]",
      "current_content": "...",
      "new_content": "...",
      "code_evidence": ["file1.java", "file2.java"],
      "sow_confirmation": ["HUBSOW-XXXX"]
    }
  ]
}

Save to: specs/working/change-plans/[doc-slug]-change-plan.json

Auto-proceed to doc-extractor — no user confirmation needed.

---

## Step 10 — Continue pipeline autonomously

After change_plan.json is saved:

1. **Run doc-extractor automatically** (if not already run in Step 1)
2. **Run doc-writer automatically** → produces sections-new/*-new.md
3. **Run compute_markdown_diff.py automatically** → produces chapter-diffs.json
4. **Run apply_diff_to_docx.py automatically** → produces vX.Y.docx
5. **Run doc-verifier automatically** → reports PASS/FAIL

No pauses between steps.
No user confirmation required.
Only stop if:
- Script execution fails (report error and stop)
- Verifier reports FAIL (show specific failures)

Final report to user:
```
Document updated: [Document Name] vX.Y
───────────────────────────────────────────────

Paragraphs added: 34
Items excluded (quality check): 3
  - BR 42: requirement language
  - OCS Integration: insufficient evidence
  - Subscriber Key: implementation details

Manual updates required:
  - Section 11 Data Attributes table cell (see MANUAL-UPDATE-*.md)

Verifier: PASS

Output: specs/tech-docs/[Document Name]/[Document Name] vX.Y.docx
```

---

## Step 11 — Self-review passes (mandatory, runs automatically)

<system-reminder name="self-review-code-delta">
Before proceeding to doc-writer, run this quality validation automatically.
No user interaction.

Content quality:
- [ ] Does every proposed paragraph describe system behaviour, 
      not code structure?
- [ ] Are Java class names, method names, file paths absent 
      from all proposed content?
- [ ] Is content in 3rd person present tense?
- [ ] Does any paragraph contain requirement language? 
      → If yes: exclude and log
- [ ] Is every claim traceable to a specific code file? 
      → If no: exclude and log

Delta completeness:
- [ ] Has every section of the document been checked against code?
- [ ] Are unverifiable sections explicitly flagged?
- [ ] Are new features found in code but missing from doc captured?
- [ ] Are obsolete features (in doc but not in code) flagged?

SOW coverage:
- [ ] Has every matrix-tagged SOW been checked?
- [ ] Are SOWs not found in code explicitly flagged?
- [ ] Are dropped SOWs recorded with reason?

Branch resolution:
- [ ] Was current_branch resolved dynamically (not hardcoded)?
- [ ] Is the resolved branch logged in the change plan?

If any check fails: exclude that item and log reason.
Never stop pipeline for failed items — continue with passing items.
</system-reminder>

---

## What NOT to do

- Do not use SOW text as content — it is validation only
- Do not fabricate behaviour not evidenced in code
- Do not mention Java class names, method names, or file paths 
  in proposed document content
- Do not skip sections — every heading in the doc must be checked
- Do not hardcode branch names — always resolve dynamically via Step 0
- Do not pause for user confirmation after quality checks
- Do not ask user to review excluded items — log and proceed
- Do not stop pipeline unless zero items pass quality checks
- Do not guess at functionality — if code evidence is absent, 
  exclude item and log, never fabricate
