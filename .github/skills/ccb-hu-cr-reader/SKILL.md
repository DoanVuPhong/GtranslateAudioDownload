---
name: ccb-hu-cr-reader
description: "Use when finding open CRs impacting a Use Case document. Triggered to fetch CR details from Jira and S3 and produce a merged change_plan.json ordered by CHSOW sequence number."
---

## When to Use

- When finding all open CRs impacting a specific Use Case document
- When fetching CR details from Jira and S3 for document pipeline
- When producing a merged change_plan.json for downstream processing

<required>
**On activation:**
1. Use `manage_todo_list` to plan the CR reading steps — mark in-progress before starting, completed immediately after finishing.
2. Read the doc matrix to identify impacting SOWs for the target Use Case.
3. Fetch CR details from Jira and S3 for each impacting SOW (Steps 2-3).
4. Parse and transform change instructions, then detect collisions (Steps 4-5).
5. Present the Gate 0 fetch review and run the self-review passes.
6. Produce a merged `change_plan.json` ordered by CHSOW sequence number (Step 7).
7. Correct the doc matrix after Gate 1 user review (Step 8).
</required>

## Purpose

Given a Use Case document name, find every open CR that impacts it,
fetch the detail from Jira and S3, and produce a single merged
`change_plan.json` ordered by CHSOW sequence number.

This is the **only** place CR data enters the pipeline.
Downstream skills consume the plan — they never read Jira or S3 directly.

---

## Trigger

```
"work on UC-006"
"what CRs affect Allocate CDRs?"
"read CRs for the payment gateway doc"
```

---

## Step 1 — Read the doc matrix

The doc matrix is a wide pivot table. Each row is a SOW. Each column after
the first three is a document name. A cell value of `Y` means that SOW
impacts that document.

**Column structure (sheet 3 of doc-matrix.xlsx):**
```
Release | SOW | Description | Allocate CDRs | Adjust Balance | ... (48 doc columns)
```

**To find CRs for a document:**
1. Run `export_matrix.py` to get `docs/doc-matrix-release.csv`
2. Load the CSV
3. Find the column whose header matches the document name (fuzzy match OK)
4. Filter rows where that column = `Y`
5. Extract `SOW` values — these are the CR IDs (e.g. `CHSOW-122`, `HUBSOW-384`)

```bash
python .github/scripts/export_matrix.py \
  --input  docs/doc-matrix.xlsx \
  --output docs/
```

**Do not assume a row-per-CR format. The matrix is column-pivot.**

**Zero Y markers in the matrix does NOT mean zero SOWs and does NOT 
mean the pipeline cannot proceed.** When zero Y markers are found:

1. Read the Issue History table from the source document to find 
   the last release incorporated
2. Check specs/working/change-plans/ for any existing change plans
3. Score all open SOWs from the inventory against this document 
   index (threshold 0.10) to surface untracked candidates
4. **Verify Jira connection is working** by attempting to fetch at least 
   one candidate SOW. If Jira is unavailable or returning errors during 
   status checks, mark the document as 'Review incomplete - Jira unavailable' 
   and pause. Do not conclude a document is current based on partial or 
   cached data.
5. Present findings to user — never stop, never offer options, 
   never ask what to do

Never present 'PAUSED' or 'BLOCKER FOUND' for zero Y markers. 
This is expected for documents not yet fully indexed in the matrix. 
Always investigate before concluding no SOWs exist.

**When zero Y markers investigation concludes that all candidate SOWs are 
Done/Closed/Cancelled:** Confirm Jira was successfully queried for status 
verification. Mark the document as reviewed in doc-matrix-status.csv 
with today's date and last confirmed release in the Notes column. Do not ask 
the user — record this automatically and report it in the Gate 0 summary.

---

## Step 2 — Fetch CR detail from Jira

**Jira fetch method priority:**

1. **Always use fetch-sows-with-linked-issues.js (Node.js REST API)** 
   for bulk SOW fetches — this is the primary method
2. Only use Jira MCP for single-ticket lookups when the Node.js 
   script is not suitable
3. Never attempt bulk fetches via MCP — rate limits and OAuth 
   expiry make it unreliable for multiple concurrent calls

**Before any Jira fetch, verify the existing `JIRA_USER` and 
`JIRA_API_TOKEN` environment variables are already set.** These are the 
standard Jira credential variables used across all ccb-hu agents and 
skills. Never set, echo, or embed credential values in commands, scripts, 
or chat output. If either variable is missing, stop and ask the user to 
set it themselves, then proceed.

**Credential check:** If Jira script fails with authentication error, 
check that environment variables are set. If 404 "Site temporarily 
unavailable", pause and report to user — do not retry in a loop.

For each CR ID found in step 1:

```powershell
# Verify credentials are present (reports only whether they are set)
if (-not $env:JIRA_USER -or -not $env:JIRA_API_TOKEN) {
  Write-Error "JIRA_USER / JIRA_API_TOKEN not set — see Credential Setup below"
}

# Primary method - Node.js script for bulk fetch
# Reads JIRA_USER / JIRA_API_TOKEN from the environment
node fetch-sows-with-linked-issues.js CHSOW-122 HUBSOW-384 HUBSOW-390
```

**To set credentials (one-time, persists across sessions):**
```powershell
[System.Environment]::SetEnvironmentVariable('JIRA_USER',      'your.email@hansencx.com', 'User')
[System.Environment]::SetEnvironmentVariable('JIRA_API_TOKEN', '<your-api-token>',        'User')
```
API tokens are generated at: https://id.atlassian.com/manage-profile/security/api-tokens

Extract from JSON output:
- `main.summary` → human-readable title
- `main.description` → full SOW text (may be long)
- `main.status` → only include if not `Done` / `Closed` / `Won't Do`
- `main.fixVersions[].name` → release version
- `linked_issues[]` → all HTM delivery stories and sub-tasks

Skip CRs where status is `Done`, `Closed`, or `Won't Do`.

---

## Step 2.5 — Analyse target document writing style

**This step is mandatory. Do not fetch S3 content or build any change plan until it is complete.**

Read 2–3 representative body paragraphs from the target document (not headings, not tables).

### 2.5.1 — Identify document type

| Document type         | Characteristics                                                                 |
|-----------------------|---------------------------------------------------------------------------------|
| Functional Overview   | System-focused, 3rd person, describes what the system does and how it works    |
| Interface Agreement   | Technical/contract style, describes API inputs/outputs, field-level detail      |
| Use Case document     | Scenario-driven, describes actors, preconditions, flow steps, postconditions    |
| Requirements/SOW      | Project tracking metadata kept — requester, dates, dependencies are valid here |

### 2.5.2 — Extract tone patterns

From the sample paragraphs, note:
- Person: 1st / 2nd / 3rd person
- Subject: system-first ("The system...") or user-first ("Customers can...")
- Tense: present tense describing current behaviour
- Metadata presence: does the doc contain requesters, dates, BA names? (almost never for Functional/UC docs)

Store these as `doc_style` on the working context. They will govern Step 4.

### 2.5.3 — Set transformation rules

**For Functional Overview and Use Case documents:**

The only content that belongs in these documents is a description of **what was implemented
and how it works**. SOW request forms describe what was *wanted* — they are not the same thing.

**Extract only:**
- Descriptions of delivered system functionality
- How a feature works (system behaviour, process flow, field-level detail)
- What changed in system behaviour as a result of the CR
- Technical implementation detail (API changes, data model changes, UI behaviour)

**Discard entirely — do not reword, do not rephrase, just remove:**
- Requirements and requests ("We would like...", "It is required that...", "TM wants...")
- Business justifications ("This would increase efficiency...", "Over 1600 customers contact...")
- Project metadata: Requester, Requesting Squad, PO, BA, SD, Suppliers Impacted
- OKR links and benefit statements
- Anticipated Go-live dates, release dates, dependencies
- Any forward-looking or aspirational language

**Key principle:** If the sentence describes what was *wanted or requested*, discard it.
Only keep sentences that describe what the system *does*.

**If a SOW contains only requirement statements and no implementation detail:**
- Do not fabricate a description
- Flag the SOW as `content: none` in the change plan
- Surface it to the user at Gate 0 with: "CHSOW-XXX contains only requirements — no
  implemented functionality description found. Skip or provide description manually?"

**For Interface Agreement documents:**

Interface Agreements describe **system-to-system contracts** — API specs, data models,
and integration points. They are NOT documentation of end-user application behavior.

**Explicit scope filter — extract ONLY:**
- API/service endpoint specifications (methods, parameters, response formats)
- Data model fields (field names, data types, constraints, enumerations)
- Gateway configurations (payment gateway settings, 3DS parameters, external integrations)
- System-to-system data flows (event logging to tables, webhook payloads, batch file formats)
- Request/response schemas (XML/JSON structures, SOAP/REST contracts)
- Error codes and system-level validation rules (e.g., "API returns 400 if field X is null")

**Explicit scope filter — reject ENTIRELY:**
- UI page behavior descriptions ("The Forgotten Username screen...", "Self Care provides a login page...")
- Front-end validation rules ("allows only numeric input", "requires 11 characters", "displays error message")
- Website copy/hyperlinks/promotional text ("Clubcard website hyperlink", "Not got a Clubcard? Get one now")
- Business permission rules for human agents ("Care agents are prevented from...", "FIS agents can still...")
- User journey descriptions, customer-facing flows, screen-by-screen walkthroughs
- Any content describing what users see or do in a UI

**Why this filter exists:**
Interface Agreements document the programmatic interface between systems. UI behavior,
validation logic, and agent permissions belong in application documentation (Functional
Overview, Use Case documents), not in the interface contract. Mixing UI detail into
Interface Agreements creates scope confusion and bloats the contract with implementation
detail that external consumers don't need.

**If a SOW for an Interface Agreement contains only UI/front-end content:**
- Flag as `content: none`
- Report at Gate 0: "HUBSOW-XXX describes UI behavior — not applicable to Interface Agreement. Skip or escalate?"

Discard all project metadata using the same rules as Functional Overview documents.

**For Requirements/SOW documents:**

Keep all content including project metadata. These documents ARE project tracking records.
No transformation required beyond basic formatting.

---

## Step 3 — Fetch supporting content from S3/OpenSearch and Jira child stories

### Step 3a — S3/OpenSearch fetch

**Integration method: nova-rag MCP (working, no auth issues)**

The nova-rag MCP server provides search access to S3-indexed SOW documents stored in OpenSearch.
Use `mcp_nova-rag_search()` directly — this is the ONLY S3 integration point.

For each open CR, search nova-rag for matching SOW document chunks:

```python
# Via MCP tool call
mcp_nova-rag_search(
    query=f"{CR_ID} {summary}",
    filters={"source_type": ["s3"], "file_extension": [".docx"]}
)
```

Use the returned chunks to supplement the Jira description with:
- Specific field/table changes mentioned in the SOW
- Acceptance criteria sections
- Any referenced interface changes

### Step 3b — Jira child story fetch (mandatory fallback)

**Integration method: Jira REST API (via existing scripts)**

The top-level SOW ticket (HUBSOW-xxxx / CHSOW-xxxx) is the request form and typically
contains only requirements. Implementation detail lives in the delivery stories linked
to the SOW.

**For every SOW, regardless of whether S3 content looks sufficient:**

1. Fetch the SOW's linked issues from Jira:
```bash
# Use existing script or direct API call
GET /rest/api/2/issue/{SOW_ID}?fields=issuelinks
```

2. Filter links where `type.name = "is delivered by"` (or `type.inward = "is delivered by"`)

3. For each linked HTM-yyyyy story found:
```
GET /rest/api/2/issue/HTM-{yyyyy}?fields=summary,description,issuelinks
```

4. From each HTM story, also fetch its own linked HTM stories (one level deeper):
```
GET /rest/api/2/issue/HTM-{child}?fields=summary,description
```

5. Collect all descriptions from: SOW top-level + S3 chunks + HTM delivery stories
   + HTM child stories. This is the full content pool for Step 4 extraction.

**Why not use Atlassian MCP?** OAuth tokens expire daily, making it impractical.
The existing REST API scripts use stored credentials and work reliably.

**Story URL format:**
- `https://hansentechnologies.atlassian.net/browse/HUBSOW-{n}`
- `https://hansentechnologies.atlassian.net/browse/CHSOW-{n}`
- `https://hansentechnologies.atlassian.net/browse/HTM-{n}`

**If no `is delivered by` links are found on a SOW:**
- Note it in the fetch summary at Gate 0 Part A
- Fall back to SOW top-level + S3 only
- If that also yields no implementation content → `content: none`

**When SOW top-level is 100% project/trial language with no implementation detail:**
- Prioritize HTM delivery story content over SOW top-level
- If HTM stories contain implementation descriptions (how the system works, what changed),
  use ONLY the HTM content — discard the unsalvageable top-level text entirely
- Example: "TM would like to run a trial", "to be advised", "POC consisting of 5 stores"
  → all project coordination, zero implementation detail → extract from HTM stories instead
- Do not attempt to "clean" top-level text that is 100% blocklist phrases

**Do not mark a SOW as `content: none` until Step 3b has been attempted.**
A SOW that returns empty from S3 and top-level Jira may still have implementation
detail in its HTM delivery stories.

---

## Step 4 — Parse and transform change instructions

For each CR, extract structured change instructions from the description + RAG chunks,
then apply the transformation rules established in Step 2.5 **before** writing any
content into the change plan.

**Do not write raw SOW request form text into the change plan under any circumstances.**

### Transformation process (per CR):

1. Read the full SOW description, S3 chunks, and HTM delivery stories
2. Identify sentences that describe **implemented system functionality** — how the system
   behaves, what it does, what changed. These are candidates for the `content` field.
3. Apply the full content gate blocklist (from doc-writer SKILL.md Step 3.5):
   - **Requirement language:** "would like", "we would like", "TM would like", "it is required that",
     "is required to", "the ask is", "the request is", "should be", "needs to be", "must be"
     (unless describing a system constraint already in production), "has been identified",
     "a gap has been identified", "have requested", "have identified", "the following changes are required"
   - **Project metadata:** Requester names, squad names, BA names, SD names, "Anticipated go-live",
     "go-live date", release dates, OKR references, benefit statements, Supplier references
   - **Cross-reference noise:** "HUBSOW-XXX was raised to...", "as per HUBSOW-XXX", "see HUBSOW-XXX"
   - **Problem statements:** "This has led to poor customer experience", "Currently there is a gap",
     "The current experience is causing", "to be advised"
   Discard all matching content — do not rephrase, remove it entirely.
4. If no implementation-description sentences remain after step 3, set `content: none`
   and flag the SOW for user review at Gate 0. Do not fabricate content.
5. Write only the extracted implementation descriptions into the `content` field,
   in 3rd person present tense matching the target document's tone.
6. Verify the content reads naturally alongside existing document paragraphs before
   writing to the change plan.

### Output structure:

```json
{
  "cr_id": "CHSOW-122",
  "title": "Add CCS EDR platform description",
  "release": "25.10",
  "sequence": 3,
  "target_document": "UC-006 Allocate CDRs",
  "changes": [
    {
      "type": "insert_after",
      "target_heading": "System Overview",
      "content": "The CCS EDR platform provides...",
      "rationale": "SOW section 3.1 — new system introduced"
    }
  ]
}
```

Change types:
- `insert_after` — insert new content after a named heading
- `replace_paragraph` — replace specific existing paragraph
- `delete_paragraph` — mark paragraph for deletion
- `new_section` — insert a new heading + content block

---

## Step 5 — Detect collisions

<system-reminder name="collision-gate">
Collisions are never resolved automatically. When two CRs target the same
heading, both content blocks are shown side by side and the stacking order
is confirmed by the user before anything is written.
</system-reminder>

A collision is when two CRs target the **same heading** in the same document.

For each heading that appears in more than one CR's changes:
- Do NOT resolve it automatically
- Show the user both content blocks side by side
- Ask: "CHSOW-122 and HUBSOW-384 both target 'System Overview'. Which goes first?"
- Wait for explicit confirmation before writing the plan

---

## Step 6 — Gate 0: SOW fetch review (mandatory)

Before building the change plan, show the user a SOW fetch summary, confirm the
document type detected, and show ONE transformed content sample for approval.

**This gate has three parts. All three must be confirmed before proceeding.**

### Part A — Fetch summary

```
SOW Fetch Results — HUB Functional Overview
─────────────────────────────────────────────
Total SOWs found in matrix : 34
Open (to be applied)       : 32
Skipped (Done/Closed)      : 2  → HUBSOW-099 (Done), CHSOW-11 (Won't Do)

Content classification:
  S3-RICH  (>10 chunks) : 26 SOWs  ← S3 will be primary source
  S3-EXISTS (≤10 chunks):  6 SOWs  ← S3 + Jira merged
  Jira-only             :  0 SOWs

HTM delivery stories fetched:
  SOWs with HTM links   : 30  (via "is delivered by")
  SOWs with no HTM links:  2  ← top-level + S3 only
  Total HTM stories read: 87

⚠ Thin content SOWs (under 100 words usable text after all sources):
  None
```

### Part B — Document style confirmation

```
Target document type detected: Functional Overview
Tone pattern: 3rd person, system-focused, present tense, no project metadata

Extraction rules that will be applied:
  ✓ Extract: Implemented functionality descriptions, system behaviour, technical detail
  ✗ Discard: Requirements, requests, justifications, business case language
  ✗ Discard: Requester, Squad, BA, SD, Suppliers, OKRs, Go-live dates, Dependencies
  ✗ Discard: Any sentence describing what was wanted — only keep what was delivered

SOWs with no extractable implementation content will be flagged for manual review.

Is this correct? (Y/N)
```

**Wait for explicit confirmation before continuing.**

### Part C — Extraction sample

Show the highest-value SOW (most S3 content) in two forms:

```
Sample extraction — HUBSOW-384: Service Break & Payment Plans
──────────────────────────────────────────────────────────────

RAW SOW content (what was fetched):
  Requester – John Preston
  Requesting Squad Name – Billing Operations
  Many customers contact customer service to change their payment date.
  Currently this can only be done in Care and we'd like customers to be
  able to self-serve. Enhance the API so that change payment date
  functionality can be executed in self-serve channels.

EXTRACTED content (what will be inserted into the document):
  [If S3/Jira contains implementation detail]:
    "The payment date (bill date) change operation is available via the
    self-service API. The API accepts a new billing cycle date and applies
    it to the account..."
  [If only requirements found — no implementation detail]:
    ⚠ No implementation description found in this SOW.
    Content: NONE — flagged for manual review.

Does the extracted content match the document style? (Y/N)
```

**If the user answers N:**
- Ask what specifically is wrong with the tone or content
- Adjust transformation rules
- Show the sample again
- Do not proceed until the user confirms Y

**If the user answers Y:**
- Proceed to self-review passes and change plan build

**Do not skip Gate 0 even if the fetch results look clean.**

---

## Self-review passes

<system-reminder name="self-review-loop">
The self-review loop runs at least twice and both passes must be clean
before the change plan is surfaced. Each checklist item is verified
explicitly against the fetched data — an item is never assumed clean.
</system-reminder>

Before presenting the change plan to the user (Gate 1), run this loop at least twice.
Do not surface the plan until both passes are clean.

### Pass checklist

**Completeness**
- [ ] Was the doc matrix column found by name (or fuzzy match with >70% confidence)?
- [ ] Were all rows with `Y` in that column captured? (spot-check 2-3 against the raw CSV)
- [ ] Was each CR ID fetched from Jira individually?
- [ ] Were CRs with status Done/Closed/Won't Do excluded?
- [ ] Were "is delivered by" linked HTM stories fetched for every SOW (Step 3b)?
- [ ] Were HTM child stories (one level deeper) also fetched?
- [ ] Was `content: none` only set AFTER Step 3b returned no implementation content?

**Change plan quality**
- [ ] Does every CR in the plan have at least one `change` entry?
- [ ] Does every change have a `target_heading` that exists in the document index?
- [ ] Are changes ordered by `sequence` ascending?
- [ ] Are collision headings flagged (not silently resolved)?

**Content extraction quality (full blocklist scan)**
- [ ] Does every `content` field contain only implementation descriptions (what the system does)?
- [ ] Scan every `content` field for blocklist phrases:
  - Requirement language: "have requested", "would like", "TM would like", "should be", "needs to be",
    "the following changes are required", "it is required that", "the ask is"
  - Problem statements: "has led to poor customer experience", "currently there is a gap",
    "this has led to", "the current experience"
  - Project language: "to be advised", "anticipated go-live", "proof of concept (POC)"
  - First-person: "we", "I", "our"
  → FAIL the pass if ANY blocklist phrase is found, re-clean before retrying
- [ ] Does any `content` field contain: Requester, Squad, BA, SD, Go-live date, OKR, Supplier? → FAIL if yes
- [ ] Does any `content` field contain business justifications or benefit statements? → FAIL if yes
- [ ] Are SOWs with no extractable content flagged as `content: none` rather than fabricated? → FAIL if fabricated

**Scope discipline**
- [ ] Does the plan contain ONLY changes for the requested document?
- [ ] Are there no changes inferred beyond what Jira + S3 content specifies?

### Pass format

```
Self-review pass 1/2
─────────────────────
Completeness        : PASS (12 CRs found, 2 excluded as Done)
Plan quality        : FAIL — CHSOW-099 has no target_heading
→ Re-reading Jira description for CHSOW-099...
→ Target heading identified: "Error Handling"
→ Fixed. Restarting pass 1.

Self-review pass 1/2 (retry)
─────────────────────────────
Completeness        : PASS
Plan quality        : PASS
Transformation      : PASS — no metadata or first-person language found in any content field
Scope               : PASS
→ Pass 1 complete

Self-review pass 2/2
─────────────────────
Completeness        : PASS
Plan quality        : PASS
Transformation      : PASS
Scope               : PASS
→ Pass 2 complete. Ready to present Gate 1 summary.
```

---
<system-reminder name="self-review-gate1">
Before surfacing Gate 1 to the user, verify:
1. Every content field has been scanned for blocklist phrases —
   not just described as "clean". Run the scan explicitly.
2. No content field contains literal truncated text (ending mid-sentence).
3. For Interface Agreement documents: every content field passes the 
   IA scope filter (no UI behavior, no front-end validation, no agent 
   permissions, no website copy).
4. All HTM delivery stories were actually fetched (not just identified 
   from links) — zero descriptions is a red flag, re-fetch.
5. Gate 1 must show literal paragraph text for every SOW — 
   not summaries, not descriptions of what was extracted.
   If the literal text cannot be pasted, the plan is not ready for Gate 1.
</system-reminder>
---

## Step 7 — Write change plan and present to user (Gate 1)

Write to `specs/working/change-plans/UC-006-change-plan.json` then run placement:

```bash
# Run placement algorithm to assign correct target_heading to every SOW
python .github/scripts/compute_placement.py \
  --index   "specs/working/[doc-slug]/[doc-slug]-index.json" \
  --sows    "specs/working/change-plans/sow-content-inventory.json" \
  --plan    "specs/working/change-plans/[doc-slug]-change-plan.json" \
  --taxonomy ".github/skills/ccb-hu-doc-writer/[doc-slug]-taxonomy.json" \
  --output  "specs/working/change-plans/[doc-slug]-change-plan-placed.json" \
  --report  "specs/working/[doc-slug]/placement-report.md"
```

**If no taxonomy file exists for this document**, generate a template first:
```bash
python .github/scripts/compute_placement.py \
  --index    "specs/working/[doc-slug]/[doc-slug]-index.json" \
  --sows     "specs/working/change-plans/sow-content-inventory.json" \
  --plan     "specs/working/change-plans/[doc-slug]-change-plan.json" \
  --output   "/dev/null" \
  --generate-taxonomy ".github/skills/ccb-hu-doc-writer/[doc-slug]-taxonomy.json"
```
Then show the user the generated template and ask them to review keyword mappings before re-running.

Show the placement report to the user as part of Gate 1:

```
Placement complete
  SOWs placed (scoring)  : 28
  SOWs placed (taxonomy) : 4
  Needs new section      : 2  ← these require human decision

  ⚠  Manual review required for:
     HUBSOW-1123 → suggested: 'Security - Encode Incoming Url Parameters'
     CHSOW-74    → suggested: 'Ofcom Contract Extract'
```

For any SOW flagged as `needs_new_section`, ask the user:
- Should this become a new `###` heading? If so, what should it be called?
- Or should it be folded into an existing section?

**Do not proceed to doc-writer until all `needs_new_section` SOWs are resolved.**

Show a summary before saving:

```
UC-006 Allocate CDRs — Change Plan
───────────────────────────────────
CRs found    : 3
CRs skipped  : 1 (CHSOW-099 — status: Done)
Collisions   : 0

Changes (in apply order):
  1. CHSOW-122  → insert after "System Overview"   (25.10)
  2. HUBSOW-384 → insert after "Architecture"       (25.10)
  3. CHSOW-201  → replace paragraph in "Payments"   (25.11)

Confirm to proceed?
```

**Wait for explicit user confirmation before moving to doc-extractor.**

---

## Step 8 — Matrix correction after Gate 1 user review

After the user reviews the placed change plan and drops any SOWs as "doesn't belong
in this document", Copilot must run this step before proceeding to doc-writer.

**This step is mandatory whenever the user drops one or more SOWs at Gate 1.**

### Step 8.1 — Classify dropped SOWs by placement score

For each SOW dropped by the user, check its placement score from the placement report:

| Score range      | Classification         | Action                          |
|------------------|------------------------|---------------------------------|
| 0.000            | No keyword overlap     | Strong mis-tag → remove Y       |
| 0.001 – 0.049    | Very weak match        | Likely mis-tag → remove Y       |
| 0.050 – 0.099    | Weak match             | Possible mis-tag → flag for review |
| 0.100+           | Reasonable match       | User preference drop → keep Y, note reason |

### Step 8.2 — Update the doc matrix

For each SOW classified as "Strong mis-tag" or "Likely mis-tag" (score < 0.05):
- Open `docs/doc-matrix.xlsx`
- Find the row for that SOW
- Find the column for the current document
- Set the cell value from `Y` to blank
- Save the file

For SOWs with score 0.05–0.099 (Possible mis-tag):
- Do not update automatically
- Flag to the user: "HUBSOW-xxxx scored 0.038 and was dropped. Confirm whether the Y
  should be removed from the matrix for [document name]."
- Wait for explicit confirmation before updating

For SOWs dropped with score 0.100+ (user preference, not a mis-tag):
- Do not touch the matrix
- Record the drop reason in the change plan JSON as `"dropped_reason": "user preference"`

### Step 8.3 — Report matrix corrections

After updating, show a summary:

```
Matrix Corrections — HUB Functional Overview
──────────────────────────────────────────────
SOWs dropped by user        : 6
Auto-corrected (score < 0.05): 4  → Y removed from matrix
  CHSOW-48    (score 0.000) ← removed
  HUBSOW-1256 (score 0.000) ← removed
  HUBSOW-778  (score 0.000) ← removed
  HUBSOW-1306 (score 0.038) ← removed

Flagged for user review (score 0.05–0.099):
  HUBSOW-886  (score 0.061) — Remove Y from matrix? (Y/N)

Kept in matrix (score 0.100+, user preference drop):
  HUBSOW-1136 (score 0.167) — retained in matrix, drop noted in change plan
```

**Wait for confirmation on flagged SOWs before updating those cells.**

### Step 8.4 — Re-export the matrix CSV

After corrections are saved:

```bash
python .github/scripts/export_matrix.py \
  --input  docs/doc-matrix.xlsx \
  --output docs/
```

This ensures the CSV used by future runs reflects the corrected matrix.

**Only proceed to doc-writer after this step is complete.**
