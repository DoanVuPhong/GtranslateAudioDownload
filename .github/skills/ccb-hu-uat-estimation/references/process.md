# UAT Estimation Process

## Pre-Check: Reuse Existing UAT Estimate

Before starting Phase 1, check if a UAT estimate file already exists at `ccb-hu-tm-uat-specs/estimates/<TICKET-ID>-uat-estimate.md`.
Also check `ccb-hu-tm-specs/estimates/<TICKET-ID>-estimate.md` for a development estimate that provides scope context.

**Freshness check:** Use `run_in_terminal` with `(Get-Item '<path>').LastWriteTime` to read the file's last-modified timestamp.

| Age | Action |
|-----|--------|
| < 2 weeks | Reuse as-is — skip to step 1d using the existing estimate's requirements baseline |
| 2–4 weeks | Reuse as baseline — load the existing file, re-validate key assumptions (scope unchanged? same integration points? no new tickets added?). If assumptions hold, skip to Phase 2 with the existing data. If any assumption is invalid, proceed with full Phase 1 but use the existing file as a head-start for steps 1b–1c |
| > 4 weeks | Stale — re-estimate from scratch (full Phase 1). Note the old file in the Evidence Appendix for reference only |

If a recent (< 2 weeks) UAT estimate is found:
1. Read the existing estimate file.
2. Extract its §Requirements & Integration Tasks Summary as the structured requirements baseline (substituting for steps 1b–1c).
3. Skip to step 1d (scenario complexity mapping) using the extracted requirements.

If only a development estimate is found (no UAT estimate), note it as scope context for steps 1b–1c but do NOT skip — proceed with the full Phase 1.

## Phase 1: Research & Evidence Gathering

**Goal:** Build a complete picture of the UAT scope — requirements, integration points, business processes, historical UAT data, and existing test coverage.

### 1a) Confirm data availability

Load: `references/evidence-gathering.md` (for search patterns and local filesystem checks)

- **Check local workspace first** (instant, free):
  - List `ccb-hu-tm-uat-specs/estimates/` directory for existing UAT estimate files.
  - List `ccb-hu-tm-specs/estimates/` for development estimates that provide scope context.
  - Only query Nova RAG for UAT documents NOT already on disk.
- `healthcheck()` — Nova RAG system status. **If healthcheck fails or times out**: set `nova_rag_available = false`, apply −10% confidence deduction (per sizing-philosophy.md §Deductions), skip all Nova RAG queries in steps 1a/1f/1g, and rely on local workspace + Jira + DB evidence only. Do NOT retry healthcheck — proceed immediately.
- `discover_index(top_only=false)` — confirm which target repos/branches are indexed (skip if `nova_rag_available = false`)
- Note which document types are indexed (markdown, yaml, xml, etc.)
- **Search UAT folders** — query Nova RAG with `content_type=document` and path filters for `uat-documents/`, `uat-estimates/`, and `uat-evidence/`. Retrieve any prior UAT plans, effort estimates, evidence packs, and sign-off records related to the feature area. If matching historical UAT data is found, it takes precedence over heuristic estimation — adjust only where the current scope demonstrably differs from the historical baseline. If no UAT-specific documents are found, note this as a gap (reduces confidence by 5%) and proceed with heuristic-based estimation.

### 1b) Analyse the source

**If a Jira ticket ID was provided:**
1. `getJiraIssue(key)` — description, AC, labels, components, attachments, status
2. Fetch all linked issues — summary, type, status, AC
3. Traverse parent/epic chain — pull description, AC, child issues
4. Parse `.docx`/`.pdf` attachments via `docx-to-markdown` or `pdf-to-markdown`. If parsing fails (corrupt file, inaccessible URL, unsupported format), log the failure in the Evidence Appendix, reduce confidence by 3%, and continue with whatever content was successfully extracted.
5. Pull dev estimates — check the local filesystem first: `ccb-hu-tm-specs/estimates/<JIRA-TICKET-ID>-estimate.md`. If not found locally, search Nova RAG with `content_type=document` and the ticket ID. The dev estimate provides complexity context and scope baseline.

See `references/evidence-gathering.md` §Jira Search Patterns for query templates and patterns.

**Epic / CHSOW / Batch (multiple tickets):**
1. Fetch the epic/parent and **all** child/linked issues.
2. Group tickets into logical work items (some tickets overlap or represent sub-tasks of a single deliverable).
3. For each group, apply steps 1–5 above to the primary ticket.
4. Note inter-group dependencies (shared integration paths, sequencing requirements).
5. Track overlap — if two tickets touch the same integration area, the combined UAT scope should be less than the sum of individual scopes.

If the user provides multiple ticket IDs without a parent epic, treat them as an ad-hoc batch: fetch each, then group by component/integration area.

**If a document path was provided:**
1. Determine type → `docx-to-markdown` (`.docx`) or `pdf-to-markdown` (`.pdf`)
2. Run the skill's converter script **via the terminal** (e.g. `python scripts/docx_to_md.py "<file>" "<out>.md"`), then read the resulting `.md`.
3. If the document references a Jira key, fetch that ticket and children per above

**Binary document guardrail (HARD STOP):**
- `.docx` / `.pdf` / `.xlsx` are compressed binary containers. NEVER read them directly with `readFile` — it returns an unusable hex dump. NEVER attempt to hand-parse the ZIP central directory or deflate streams; it cannot succeed.
- If the converter fails, diagnose and retry **once** (missing Python, missing dependency, wrong path, file locked).
- If still unreadable, **STOP**. Ask the user to paste the requirement text, supply a converted `.md`, or give a ticket ID with a populated description.
- **NEVER infer requirements from the filename or document title.** Do not proceed to Phase 2 on a title-derived scope, and do not write a spec file.

### 1c) Extract requirements & integration tasks

From the combined analysis, produce:
- **Functional requirements** — user-facing features requiring business validation
- **Integration tasks** — cross-system touchpoints requiring end-to-end verification (APIs, batch jobs, data flows, third-party systems)
- **Data requirements** — data migrations, transformations, or new data flows needing validation
- **Business process flows** — end-to-end business workflows affected by the change
- **Regression surface** — existing functionality that shares components with the change

**Early-exit check:** If the source yields zero extractable requirements (no description, no AC, no attachments, no linked issues with content), stop immediately. Inform the user: "Source contains no estimable UAT content. Please provide a ticket with acceptance criteria, a linked spec document, or paste requirements directly." Do not proceed to steps 1d–1j.

### 1d) Map UAT scenario complexity

For each requirement/integration task, assess:
- **Number of test scenarios** (happy path + alternate paths + negative cases)
- **Data combinations** needed for adequate coverage
- **Integration depth** — how many systems are traversed end-to-end
- **User roles** involved in the business process
- **Pre-conditions** complexity (environment state, reference data, timing)

### 1e) Historical UAT analog search

1. `searchJiraIssuesUsingJql` — find similar/related tickets that have completed UAT (see `references/evidence-gathering.md` §UAT Historical Analog Search for JQL templates):
   - Match on: same component(s), label(s), keywords, and issue types
   - Look for UAT-specific tickets (labels like `UAT`, `acceptance-testing`, subtasks with UAT in title)
   - Prefer issues with known UAT duration (time spent/worklogs on UAT subtasks)
2. For the top 3–5 analogs: key, title, UAT duration, defect count during UAT, number of retest cycles, sign-off elapsed time
3. Note patterns: how many UAT cycles were needed? What was the defect discovery rate? Did UAT overrun?

### 1f) Existing test coverage analysis (ReadyAPI only)

Search for **ReadyAPI (SmartBear)** test projects that cover the feature area. Only ReadyAPI tests count as UAT automation offset:

1. Query Nova RAG for ReadyAPI/SoapUI project files (`.xml` test projects, test suites, assertions) related to the requirements identified in 1c
2. Map ReadyAPI test coverage to UAT scenarios from 1d — determine overlap percentage
3. Identify gaps where no ReadyAPI coverage exists — these require pure manual UAT effort
4. Check for existing UAT test scripts, templates, or runbooks via Nova RAG
5. **Do NOT count Robot Framework tests** as UAT offset — they are engineering regression automation

**If no ReadyAPI coverage is found** (no matching test projects in the index): record automation offset as 0%, note "No ReadyAPI coverage found for this feature area" in the Evidence Appendix, and proceed. Apply the −5% confidence deduction per §Confidence Baseline.

### 1g) Integration point analysis via Nova RAG

For each integration task identified in 1c:
1. Search for the integration implementation (API contracts, batch interfaces, message formats)
2. Identify all systems involved in the end-to-end flow
3. Assess integration test environment availability (stubs, mocks, live connections)
4. Determine if integration partners need to participate in UAT (adds coordination overhead)

### 1h) Environment & data complexity assessment

1. **Environment needs** — dedicated vs shared, specific configurations, third-party connectivity
2. **Test data needs** — production-like volumes, specific customer scenarios, data masking, pre-seeded data
3. **Database verification** — connect to `auto1` via SQLcl and verify:
   - Reference data availability for test scenarios
   - Data model compatibility with test requirements
   - Existing test data that can be reused

### 1i) Stakeholder & governance analysis

1. Identify who must participate in UAT (business owners, product managers, operations)
2. Determine sign-off authority chain (single approver vs. committee)
3. Check for regulatory or compliance requirements affecting UAT
4. Assess stakeholder availability constraints

### 1j) Defect density prediction

Based on historical analogs and change complexity:
1. Estimate expected defect count during UAT (use historical defect density per scenario)
2. Estimate fix turnaround time (dev team responsiveness during UAT)
3. Calculate retest effort based on predicted defects
4. Factor in potential UAT blockers (critical defects that halt progress)

---

## Research Stopping Criteria

Phase 1 research is bounded. Apply these limits:

| Step | Max | If limit hit |
|------|-----|-------------|
| Nova RAG queries (1a, 1f, 1g) | 15 | Prioritise highest-impact integration paths |
| Historical UAT analog search (1e) | 3 JQL queries | Stop if top 3 analogs identified |
| Integration point analysis (1g) | 5 per requirement | Note remainder as lower confidence |
| Database verification (1h) | 5 SQL queries | Focus on highest-risk data paths |
| Defect density estimation (1j) | 3 analogs | Use average of available data |

If you hit a limit, note it in the Evidence Appendix and adjust confidence accordingly (−2% per limit reached).

---

## Phase 1→2 Gate

Before entering Phase 2, verify **minimum viable evidence**. Requires **Source requirements (mandatory)** PLUS at least **1 of the remaining 3** categories:

**Note:** If the Pre-Check (2–4 week reuse path) validated assumptions and directed a skip to Phase 2, the evidence from the loaded existing estimate satisfies this gate — proceed directly to Phase 2 without re-evaluating.

| Category | Mandatory? | What qualifies |
|----------|-----------|---------------|
| Source requirements | **YES** | Structured requirements/integration tasks extracted from the **actual text** of a ticket, document, or a development estimate (`ccb-hu-tm-specs/estimates/`) |
| UAT historical analog | no | ≥1 comparable ticket with UAT duration or effort data |
| Codebase/integration evidence | no | ≥1 Nova RAG hit mapping a requirement to an integration path |
| Environment/data evidence | no | ≥1 verified data path or environment constraint |

**Source requirements does NOT qualify if** requirements were inferred from a filename/title, or only a ticket summary line was available.

**If Source requirements is missing → HARD STOP.** Do not proceed to Phase 2 and do not write a spec file. Ask the user to paste the requirement text, supply a converted `.md`, or give a ticket ID with a populated description.

**If gate fails on the second category only** (requirements present, but 0 of the other 3):
- Warn user: "Insufficient supporting evidence to produce a defensible UAT estimate."
- List missing categories and what would be needed.
- If user says proceed: set confidence to Low (< 30%), flag all estimates as assumption-backed. Continue with Phase 2 steps 2a–2e as normal, but prefix each workstream estimate with '[Assumption-backed]' and cap overall confidence at 30%.

---

## Phase 2: Produce UAT Estimates

**Goal:** Calculate UAT estimates for each workstream using Phase 1 evidence.

### Estimate-Type Decision

Branch based on the requested estimate type (from user input):

- **t-shirt**: Produce a single T-shirt size per workstream (XS/S/M/L/XL/XXL/U) using the sizing scale in `references/sizing-philosophy.md`. Skip detailed per-item PD calculations — map directly from scope/complexity indicators to size band. Still apply confidence and cite evidence.
- **man-days** (default): Produce detailed person-day breakdowns per workstream using the full work breakdown below.

### 2a) Build UAT work breakdown

**T-shirt mode:** Use step 2a only to identify complexity drivers per workstream (number of scenarios, integration breadth, stakeholder count, data complexity). Do NOT produce per-item PD calculations — jump to the size-band mapping after identifying the key drivers.

**Man-days mode:** For **each** UAT workstream, produce the full detailed breakdown:

**UAT Planning & Preparation:**
- Test strategy & approach document
- UAT scenario design and scripting
- Entry/exit criteria definition
- Test data requirements specification
- Environment requirements specification
- UAT schedule and resource plan

**UAT Test Execution:**
- Number of test scenarios × average execution time per scenario
- Defect logging effort
- Retest effort (predicted defects × retest time)
- Exploratory testing allowance
- Regression testing scope

**UAT Environment & Data:**
- Environment provisioning and configuration
- Test data creation/refresh
- Environment maintenance during UAT
- Data validation post-setup

**UAT Coordination & Governance:**
- Kick-off and daily stand-ups
- Defect triage meetings
- Progress reporting
- Go/no-go decision meetings
- Formal sign-off process

**UAT Integration Testing:**
- End-to-end scenario execution across systems
- Integration partner coordination
- Cross-system data validation
- Performance validation (if applicable)

### 2b) Calibrate against historical UAT data
1. Select 1–3 closest UAT analogs from Phase 1 step 1e.
2. Adjust for deltas: scope size, integration complexity, stakeholder count, defect density.
3. If UAT historically overruns for similar features, apply the observed overrun ratio.

### 2c) Calculate confidence scores

Apply the confidence baseline formula (see `references/sizing-philosophy.md` §Confidence Baseline).
Produce per-workstream and overall confidence with justification.

### 2d) Derive elapsed time from effort

**T-shirt mode:** Skip PD→calendar derivation. Instead, provide an indicative elapsed-time range per size band in the Summary section:
- XS: < 1 week | S: 1–2 weeks | M: 3–5 weeks | L: 6–10 weeks | XL: 11–18 weeks | XXL: 19–30 weeks

**Man-days mode:** For each workstream, calculate elapsed calendar time:
1. **Planning & Preparation / Execution / Integration** — divide effort by available headcount, then apply business-tester availability (50–70% per sizing-philosophy.md). E.g., 10 PD effort ÷ 2 testers ÷ 0.6 availability ≈ 8–9 calendar days.
2. **Environment & Data** — add provisioning lead time (typically 3–5 business days before UAT starts) as calendar overhead beyond effort.
3. **Coordination & Governance** — sign-off cycles are wait-heavy: add 2–5 business days of elapsed time beyond the effort PD (per sizing-philosophy.md §UAT Overhead Factors).
4. Report both effort (PD) and elapsed time (calendar days) in the output per `references/output-format.md` §Effort vs Elapsed-Time Disambiguation.

### 2e) Check for Unbounded ("U") size

**Man-days mode:** If the total UAT effort exceeds **300 person-days**, flag as U.

**T-shirt mode:** Flag as U when **any** of these qualitative triggers are met (since PDs are not calculated):
- 30+ distinct UAT scenarios across all workstreams
- 10+ external integration paths requiring end-to-end verification
- 5+ distinct stakeholder groups required for sign-off
- Scope boundaries are unclear or still evolving (no stable AC)
- Multiple overlapping feature streams with unresolved sequencing dependencies

**When U is triggered (either mode):**
1. Flag the estimate as size **U (Unbounded)**.
2. **Do NOT produce a single monolithic estimate.** Instead:
   - Recommend decomposing the scope into 2–4 smaller estimable phases/batches.
   - Suggest natural split points (e.g., per integration, per release, per UAT cycle).
   - Provide indicative per-phase size ranges where possible.
3. Warn the user: "Total UAT effort exceeds defensible sizing threshold. Recommend splitting into phased UAT estimates."
4. If user says proceed as single estimate: apply Low confidence (≤25%), note in Risk section.

---

## Phase 3: Write UAT Estimation Spec Document

**Goal:** Write the complete UAT estimation spec document in a single pass.

1. **Create the spec file** at `ccb-hu-tm-uat-specs/estimates/<JIRA-TICKET-ID>-uat-estimate.md`
   - If the `ccb-hu-tm-uat-specs/estimates/` directory does not exist, create it first (`create_directory`).
   - If input was a document (no ticket ID), derive a slug from the document filename (e.g. `Quote-CCS-Payments-v1.5-uat-estimate.md`).
   - If the file already exists, overwrite it (each run produces the latest estimate).
   - **Batch/epic naming**: Use the parent epic key as the filename (e.g. `HTM-50-uat-estimate.md`). If there is no parent epic (ad-hoc multi-ticket batch), use the first ticket ID with a `-batch` suffix (e.g. `HTM-100-batch-uat-estimate.md`). Produce one aggregated file with per-ticket breakdowns inside.
2. **Write ALL sections** per the format defined in `references/output-format.md`.
3. **Validate markdown** per the quality rules in `references/output-format.md` before finalizing.
4. **xlsx output** (conditional): If the user requested spreadsheet format, ALSO produce an `.xlsx` version using the `xlsx` skill. The `.md` file is always written as the canonical artifact; the `.xlsx` is a supplementary export at the same path with a `.xlsx` extension.
5. **Report completion** to the user: state the file path written, overall UAT estimate (size or PD range), confidence level, and top risk. Keep it to 3–4 lines.
