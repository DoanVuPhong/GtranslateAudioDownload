# Estimation Process

## Pre-Check: Reuse Existing Plan

Before starting Phase 1, check if `ccb-hu-tm-specs/estimates/` contains a recent estimate for this ticket/feature.
Also check if `specs/` contains a recent `tasks.md` for the same feature.
If found and < 2 weeks old → use it as the requirements baseline and skip to step 1d.

## Phase 1: Research & Evidence Gathering

**Goal:** Build a complete picture of what needs to be estimated — requirements, codebase evidence, historical analogs, and database verification — all before sizing.

### Tool Availability Check

Before beginning step 1a, confirm tool availability:
1. Nova RAG: attempt `healthcheck()`. If fails → mark "RAG unavailable", plan to use local search + Explore subagent.
2. Atlassian MCP: attempt `searchJiraIssuesUsingJql` with a trivial JQL (e.g. `key = HTM-1`). If fails → load `skills/ccb-hu-jira-search/references/jira-fallback.md` and use fallback chain for all Jira operations.
3. SQLcl: attempt `mcp_sqlcl-mcp-ser_connections_list` (match by suffix `*_connections_list` if the prefix differs on this workstation). If fails → mark "DB unavailable", skip steps 1g.
4. Document tools: if the source is a document, verify **both** (a) the skill files exist for `docx-to-markdown` / `pdf-to-markdown`, and (b) a terminal tool is available to run their converter scripts. If no terminal tool is available, **STOP immediately** and tell the user the agent cannot read binary documents in this configuration — ask them to paste the content or supply a `.md`. Do not attempt to read the binary with `readFile`.

Record availability status. Proceed with available tools; apply confidence deductions per `sizing-philosophy.md` §Deductions for any unavailable tool. Exception: an unreadable source document is a hard stop, not a confidence deduction.

### 1a) Confirm data availability
- `healthcheck()` — Nova RAG system status
- `discover_index(top_only=false)` — confirm which target repos/branches are indexed
- Note which document types are indexed (markdown, yaml, json, etc.)

### 1b) Analyse the source

> **Jira Fallback**: If Atlassian MCP calls fail at any point during this step, immediately switch to the fallback chain in `skills/ccb-hu-jira-search/references/jira-fallback.md`.

**Single Jira ticket:**
1. `getJiraIssue(key)` — description, AC, labels, components, attachments, status
2. Fetch all linked issues (blocks, relates-to, duplicates) — summary, type, status, AC
3. Traverse parent/epic chain — pull description, AC, child issues
4. Parse `.docx`/`.pdf` attachments via `docx-to-markdown` or `pdf-to-markdown`
5. Pull changelog/worklogs to detect scope creep signals

**Scope creep action**: If changelog reveals > 2 scope expansions (field changes to description, AC, or linked issues added after creation), note it as a risk in §11 and apply a +10–20% range widening in Phase 2. If the ticket appears to still be evolving (last scope change < 5 days ago), warn the user that the estimate may be premature.

**Epic / CHSOW / Batch (multiple tickets):**
1. Fetch the epic/parent and **all** child/linked issues.
2. Group tickets into logical work items (some tickets overlap or are sub-tasks of a single deliverable).
3. For each group, apply steps 1–5 above to the primary ticket in the group.
4. Note inter-group dependencies (shared code areas, sequencing requirements).
5. Track overlap — if two tickets touch the same code area, note it for deduction during Phase 2.

If the user provides multiple ticket IDs without a parent epic, treat them as an ad-hoc batch: fetch each, then group by component/code area.

**Document path:**
1. Determine type → `docx-to-markdown` (`.docx`) or `pdf-to-markdown` (`.pdf`)
2. Run the skill's converter script **via the terminal** (e.g. `python scripts/docx_to_md.py "<file>" "<out>.md"`), then read the resulting `.md`.
3. If document references a Jira key, fetch that ticket and children per above

**Binary document guardrail (HARD STOP):**
- `.docx` / `.pdf` / `.xlsx` are compressed binary containers. NEVER read them directly with `readFile` — it returns an unusable hex dump. NEVER attempt to hand-parse the ZIP central directory or deflate streams; it cannot succeed.
- If the converter fails, diagnose and retry **once** (missing Python, missing dependency, wrong path, file locked).
- If still unreadable, **STOP**. Ask the user to paste the requirement text, supply a converted `.md`, or give a ticket ID with a populated description.
- **NEVER infer requirements from the filename or document title.** Do not proceed to steps 1c–1o or Phase 2 on a title-derived scope, and do not write a spec file.

### 1c) Extract requirements
Produce a structured list:
- **ID** — use the source's own requirement IDs (e.g. `OR_01`, `WS_01`, `DC_01`, `SU_02`, `SE_01`) where present
- **Verbatim text** — quote the requirement from the source. Every requirement must carry a quote or a
  precise source reference. A requirement you cannot quote is an assumption; label it as such
- **Change direction** — classify each as **Add / Modify / Remove / Decommission / Support**. This drives
  sizing (see `sizing-philosophy.md` §Removal / Decommission Sizing Heuristics). If the direction is not
  stated in the source, mark it *inferred* and apply the fidelity cap in §Requirement-Fidelity Cap
- **Functional** — new features, integrations, UI/data changes, migrations
- **Non-functional** — performance, security, scalability, compliance
- **Supporting** — regression support, witness/integration testing support, rollout support. These are
  first-class estimable line items, not overhead to be folded into Dev
- **In-scope / Out-of-scope / Ambiguous** (flag ambiguous for risk adjustment)

**Explicit non-changes are evidence too.** If the source states something does *not* change ("there are no
XSD changes", "the code is retained, only the description changes"), record it verbatim as a constraint and
size accordingly. Do not add work the source has explicitly ruled out.

**Clarification protocol for ambiguous requirements:**
If ≥ 2 requirements are flagged as "Ambiguous":
1. Attempt to resolve via linked tickets, parent epic description, or Confluence docs (step 1m can help).
2. If still ambiguous after cross-referencing, ask the user a **single batch question** listing all ambiguous items with specific yes/no or choice options.
3. If the user is unavailable or says "proceed without clarification":
   - Treat each ambiguous requirement as in-scope (conservative).
   - Add an explicit assumption per ambiguous item in §10 (Assumptions & Exclusions).
   - Apply −5% confidence per unresolved ambiguous item (cap −15%) per `sizing-philosophy.md` §Deductions.
   - Record them in §18 (Open Questions) for follow-up.

**Early-exit check:** If the source yields zero extractable requirements (no description, no AC, no attachments, no linked issues with content), stop immediately. Inform the user: "Source contains no estimable content. Please provide a ticket with acceptance criteria, a linked spec document, or paste requirements directly." Do not proceed to steps 1d–1n.

### 1d) Historical analog search (Jira)

> **Jira Fallback**: If `searchJiraIssuesUsingJql` fails here, follow the fallback chain in `skills/ccb-hu-jira-search/references/jira-fallback.md` to obtain analogs via alternative means.

1. `searchJiraIssuesUsingJql` — same component/labels/keywords, prefer issues with estimate + actuals
2. Top 3–5 analogs: key, title, original estimate, time spent, story points, components
3. **Open every analog you intend to cite** — `getJiraIssue(key)`, and `getConfluencePage(pageId)` / `fetch(url)` for any linked breakdown. Never take an effort figure from a search snippet (see `references/evidence-gathering.md` §Analog Evidence Depth). An analog you could not open is cited as "referenced, not verified" and earns no confidence increment.
4. Match on **change direction**, not just keywords — an analog that *added* a feature is a poor anchor for a requirement that *removes* one.
5. Note patterns: do actuals exceed estimates? By how much?

### 1e) Codebase analysis via Nova RAG
Load: `references/evidence-gathering.md` (§Nova RAG Codebase Search)

Map each requirement to impacted modules → run searches → determine magnitude per component:
`Trivial` / `Minor` / `Moderate` / `Major` / `Complex`

### 1f) Cross-reference
Map: requirement → impacted code areas → historical analogs.
Flag requirements with no codebase match (net-new = higher uncertainty).

### 1f.1) Context checkpoint (large scope)

If the source is an epic/CHSOW with **> 5 requirements** OR **> 8 impacted components** from 1e:
1. Summarise findings so far in a compact internal note (requirements count, components touched, analogs found, gaps remaining).
2. Verify context-window headroom. If > 70% consumed, prioritise remaining Core confidence steps (1g, 1h, 1i) and defer Extended steps.
3. If critical evidence is still missing (0 analogs, 0 RAG hits), warn the user before proceeding: "Large scope with limited evidence — estimate confidence will be Low unless additional context is provided."

### 1f.2) Fetch quote / commercial estimate

If the source references a quote, SOW, or commercial estimate:
1. Check if the source ticket's parent/epic has an attached `.docx`/`.pdf` containing a commercial estimate. Parse it via `docx-to-markdown` or `pdf-to-markdown`.
2. Search `ccb-hu-tm-specs/estimates/` for existing estimates referencing the same CHSOW.
3. Search Confluence: `searchConfluenceUsingCql("text ~ '{CHSOW-key} quote' AND type = 'page'")`
4. If a quote figure is found, record it in the Document Metadata (§1) as "Quote Estimate" and compare against your independent estimate in §2.
5. If no quote exists, record "Quote Estimate: Not available" in Document Metadata.

### Confidence Steps Priority

Steps 1g–1n are confidence-boosting verifications. They are tiered by impact-to-cost ratio:

**Core (always perform if tools available):**
- 1g — DB verification (+5% per query, cheap, high-signal)
- 1h — Hidden consumer search (+5%, prevents surprise scope expansion)
- 1i — Automated test coverage (+5%, directly affects Auto workstream sizing)

**Extended (perform when time permits or scope is large):**
- 1j — Existing estimate validation (+3%, calibration check)
- 1k — Historical analog breakdown (+5%, structural insight)
- 1l — Lateral sweep (+3%, completeness assurance)
- 1m — Confluence cross-reference (+3%, documentation alignment)
- 1n — Component validation (+2% each, diminishing returns beyond 5 components)

If under time pressure or context-window constraints, complete all Core steps before starting Extended steps.

### 1g) Confidence boosting — DB verification
Load: `references/evidence-gathering.md` (§DB Verification)

Connect to `auto1` via SQLcl. Run targeted read-only queries to verify assumptions from 1c–1f.
Confirms data/path → reduce uncertainty. Gap found → validate or upsize. Either way: confidence increases.

### 1h) Confidence boosting — hidden consumers
Load: `references/evidence-gathering.md` (§Hidden Consumer Search)

Search all indexed repos for literal constants, domain codes, and property keys being modified.
If additional consumers found → update code touch map, adjust estimate.

### 1i) Confidence boosting — automated test coverage
Load: `references/evidence-gathering.md` (§Automated Test Coverage Search)

Search `ccb-hu-tm-automation-robotfw` for keywords per requirement.
Tests found → auto estimate can leverage (potential downsize). No tests → greenfield confirmed.

### 1j) Confidence boosting — validate existing estimate source
Load: `references/evidence-gathering.md` (§Existing Estimate Validation)

If source ticket has `timeoriginalestimate`, determine who set it, when, and what it covers.
Significant divergence from your estimate warrants explanation.

### 1k) Confidence boosting — historical analog breakdown

For the top 1–2 closest Jira analogs from 1d:
1. Fetch subtasks/child issues to understand the work breakdown pattern.
2. Check for worklogs to see time distribution across developers.
3. Search Nova RAG for commit messages referencing the analog ticket key.

**Incomplete worklog handling**: If worklogs sum to < 50% of the ticket's `timeSpent`, the analog's actual data is unreliable. In that case:
- Prefer the ticket's `timeoriginalestimate` over worklog totals.
- Note "Worklog incomplete — using OE as proxy" in the Confidence Boosting Log.
- Apply only +3% confidence increment (instead of +5%) for this step.

This provides structural calibration — not just the total, but how work was distributed.

### 1l) Completeness check — lateral sweep of process entry points
Load: `references/evidence-gathering.md` (§Lateral Sweep)

After building the initial code touch map in 1e, perform a reverse lateral sweep:
1. Enumerate shell scripts, batch jobs, and schedulers in indexed repos for domain keywords.
2. Search for all named process variants (API path, batch path, async path, etc.).
3. Check shell-to-package call chains for additional package dependencies.
4. Reverse lookup: who calls the primary packages identified in 1e?
5. Update the code touch map with newly discovered in-scope/out-of-scope components.

### 1m) Completeness check — Confluence cross-reference
Load: `references/evidence-gathering.md` (§Confluence Cross-Reference)

Search Confluence for developer-authored breakdown or design notes for the source ticket/epic.
Reconcile any component lists found against the code touch map from 1e and 1l.

### 1n) Validate newly discovered components
Load: `references/evidence-gathering.md` (§Component Validation)

For each component added by 1l or 1m, validate via Nova RAG before Phase 2:
- Confirm existence, domain reference, and change surface area.
- Narrow estimate ranges based on findings.
- Update confidence score (+2% per confirmed component, up to +6% total).

### 1o) Calibration — compare against existing estimates

Before leaving Phase 1, check `ccb-hu-tm-specs/estimates/` for existing estimates of similar CHSOWs.
Compare your code touch map and requirement count against those estimates to sanity-check scale.
If your current scope is materially larger/smaller than a comparable CHSOW, note why.

---

## Phase 1→2 Gate

Before entering Phase 2, verify **minimum viable evidence**. Requires **Source requirements (mandatory)** PLUS at least **1 of the remaining 3** categories:

| Category | Mandatory? | What qualifies |
|----------|-----------|---------------|
| Source requirements | **YES** | Structured requirements list extracted from the **actual text** of the ticket/document, each with a verbatim quote and a change direction (Add/Modify/Remove/Decommission/Support) |
| Codebase evidence | no | ≥1 Nova RAG hit **scoring ≥ 0.60** and naming a component actually referenced in the requirements |
| Jira analog | no | ≥1 comparable ticket **opened, not snippet-read**, with estimate or actual effort data |
| DB verification | no | ≥1 SQL query confirming a data path or configuration |

**Source requirements does NOT qualify if:**
- The document could not be opened/converted and requirements were inferred from the filename or title
- Only the ticket summary line was available (no description / acceptance criteria / requirement table)
- Requirements were guessed from historical analogs of a similarly-named ticket
- The requirements cannot be quoted from the source

**If Source requirements is missing → HARD STOP.**
- Do NOT proceed to Phase 2. Do NOT write a spec file.
- Ask the user to paste the requirement text, supply a converted `.md`, or give a ticket ID with a populated description.
- A title-derived estimate is a guess, not an estimate — never emit one, regardless of how wide the range or how low the stated confidence.

**If gate fails on the second category only** (requirements present, but 0 of the other 3):
- Warn user: "Insufficient supporting evidence to produce a defensible estimate."
- List missing categories and what would be needed.
- If user says proceed: set confidence to Low (< 30%), flag all estimates as assumption-backed.

---

## Phase 2: Sizing

**Goal:** Calculate estimates for each workstream using Phase 1 evidence.

### 2a) Build work breakdown
Load: `references/sizing-philosophy.md`

For **each** workstream (Dev / QA / Auto / DevOps):
1. List coarse-grained tasks per requirement.
2. Assign estimates per requested type:
   - **man-days**: Low / Likely / High range in person-days
   - **t-shirt**: XS–XXL with sizing rationale
3. Identify cross-repo ripple effects.

### 2b) Calibrate against historical data
1. Select 1–3 closest Jira analogs from 1d.
2. Adjust for deltas: size, risk, novelty, test coverage, deployment complexity.
3. If actuals consistently exceed estimates in analogs, apply uplift factor.

### 2c) Calculate confidence scores
Load: `references/sizing-philosophy.md` (§Confidence Baseline)

Calculate confidence % incorporating all evidence from Phase 1:
- For each verification (1g–1n) that replaced an assumption with evidence: apply increments per the confidence baseline formula.
- For each verification that revealed a new risk/gap: document it, still increment (uncertainty reduced).
- Produce per-workstream and overall confidence with justification and top 5 drivers.

---

## Phase 3: Write Estimation Spec

**Goal:** Write the complete spec document in a single pass incorporating all Phase 1 evidence and Phase 2 estimates.

Load: `references/output-format.md`

1. **Create the spec file** at `ccb-hu-tm-specs/estimates/<JIRA-TICKET-ID>-estimate.md`
   - If input was a document (no ticket ID), derive a slug from the document filename.
   - If the file already exists, overwrite it (each run produces the latest estimate).
   - For batch/epic estimates, produce one aggregated file (e.g. `CHSOW-113-estimate.md`) with per-ticket breakdowns in §15 (Multi-Ticket Aggregation).
2. **Write ALL sections** per the format defined in `references/output-format.md`.
3. **Validate output** before finalizing:
   - Verify all 13 required sections are present (check for `## 1.` through `## 13.` or equivalent headings).
   - Verify YAML frontmatter is complete (all fields populated).
   - Verify no empty table cells (use `—` or `N/A`).
   - Verify confidence % in frontmatter matches the value computed in §12.
   - Verify Estimate Summary totals are arithmetically consistent with Breakdown tables.
   - If any check fails, fix before writing the file.
4. **Report completion** to the user: state the file path written, overall estimate (size or PD range), confidence level, and top risk. Keep it to 3–4 lines.

---

## Research Stopping Criteria

Phase 1 research is bounded. Apply these limits:

| Step | Max | If limit hit |
|------|-----|-------------|
| Nova RAG queries | 20 | Prioritise high-impact requirements |
| Hidden consumer search (1h) | 3 rounds | Stop if no new consumers |
| Lateral sweep (1l) | 5 searches | Note remainder for future investigation |
| Confluence cross-ref (1m) | 3 CQL queries | Move on if no pages found |
| Component validation (1n) | 10 components | Validate 10 highest-risk; note remainder as unvalidated |

If you hit a limit, note it in the Evidence Appendix and adjust confidence accordingly.

---

## Retry / Skip Strategy

When a tool call fails (timeout, error, unexpected response):

| Failure | Action |
|---------|--------|
| Nova RAG `search` returns error | Retry once with simplified query. If still fails → fall back to local `grep_search`/`semantic_search`. |
| Nova RAG `get_chunks` fails | Skip chunk expansion; rely on search snippet. Note in Evidence Appendix. |
| Atlassian MCP fails | Load `skills/ccb-hu-jira-search/references/jira-fallback.md`. Follow 4-step fallback chain. |
| SQLcl connect/query fails | Skip DB verification (step 1g). Apply −5% confidence. Note limitation. |
| Document parse fails | Ask user to paste key content. If unavailable, proceed with ticket-only data. |
| Confluence CQL returns 0 | Acceptable — not all tickets have Confluence pages. No retry needed. |
| Any tool: 2 consecutive failures | Skip that tool for remainder of this estimation run. State limitation in spec. |

**Never block the entire estimation on a single tool failure.** Degrade gracefully, widen ranges, and reduce confidence transparently.
