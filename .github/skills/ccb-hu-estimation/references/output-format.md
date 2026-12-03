# Estimation Output Format

## Output Location

Write to: `ccb-hu-tm-specs/estimates/<JIRA-TICKET-ID>-estimate.md`

- If input was a Jira ticket (e.g. `HTM-33124`), use the ticket key: `HTM-33124-estimate.md`
- If the ticket is a CHSOW epic (e.g. `CHSOW-113`), use: `CHSOW-113-estimate.md`
- If input was a document with no ticket ID, derive a slug from the filename: `quote-v1-estimate.md`
- If the file already exists, overwrite it (each run produces the latest estimate).

## Estimation Spec YAML Frontmatter

```yaml
---
title: "Estimation: {brief title}"
source: "{Jira key or doc path}"
type: "t-shirt | man-days"
status: draft
created: {YYYY-MM-DD}
confidence: "High | Med | Low ({xx}%)"
overall-estimate: "{size or Low/Likely/High PD}"
---
```

## Required Sections (non-negotiable)

Section order follows the CHSOW-113 canonical structure. All 13 sections are mandatory.

### 1. Document Metadata
Table with: Source, Epic, Date, Estimate Type, Requester, Assignee, Quote Estimate (if known), Existing Jira OE (if any), Status, Related CHSOWs.

### 2. Estimate Summary
Totals + breakdown by workstream (Dev / QA / Auto / DevOps):
- **man-days**: Low / Likely / High range in person-days per workstream + overall total
- **t-shirt**: XS–XXL per workstream + overall size with relative sizing rationale
- Include a `Confidence` column per workstream in the summary table
- Calibration note comparing to quote/OE if available

### 3. Breakdown by Workstream
Per-workstream sub-sections (§3.1 Development, §3.2 QA, §3.3 Automated Testing, §3.4 DevOps / Config / PM):
- Each sub-section has a table: Task | Low | Likely | High | Rationale
- Rationale column cites evidence: actuals from Jira (bold `**Actual (HTM-XXXXX): X PD**`), Nova RAG findings, complexity drivers
- Task rows are granular (one per deliverable unit, not grouped by requirement)

### 4. Requirements Summary
- Table: ID | Title | Type | Priority | In Scope
- Numbered IDs (OR_01, DC_01, SU_01, SE_01, OOS-01, etc.)
- In-scope / Out-of-scope / N/A classification

### 5. Functional Requirements Detail
- Prose expansion of each functional requirement from §4
- Business rules, acceptance criteria, conditional logic
- User-facing behavior descriptions

### 6. Non-Functional Requirements Detail
- Security, performance, backward compatibility requirements
- Infrastructure constraints
- Compliance or regulatory notes

### 7. Scope Boundaries
- **In Scope**: Explicit list of what the estimate covers
- **Out of Scope**: Explicit list of excluded work with reason (separate CHSOW, deferred, not applicable)

### 8. Reasoning
Why the estimate is what it is. Contains two sub-parts:

**Code Touch Map** (table):
| Component | Repository | Magnitude | Evidence |
- Magnitude: Trivial / Minor / Moderate / Major / Complex
- Evidence: Nova RAG chunk references, file paths, PR links

**"Why Likely = X PD" narratives** — one per workstream explaining:
- Specific code areas (file paths, modules, services) from Nova RAG
- Comparable Jira analogs: key, actual vs estimate
- Complexity factors that drive the number

### 9. Historical Analogs
- Table: Jira Key | Summary | OE (PD) | Actual (PD) | Status
- Top 3–5 Jira analogs with actuals
- Epic trajectory analysis (total logged vs projected)
- Quote vs Reality comparison paragraph

### 10. Assumptions & Exclusions
**Assumptions** (bullet list):
- What must be true for estimate to hold
- Environment assumptions (e.g. "existing test data available on auto1")
- Technology assumptions (e.g. "JRXML rendering, not code-generated PDF")

**Exclusions** (bullet list):
- What is explicitly not included
- References to other CHSOWs that own excluded scope

### 11. Risks & Sensitivities
**Risks** table: Risk | Impact | Likelihood | Mitigation
- Named risks with PD impact range
- Cross-team dependencies and lead-time risks

**Sensitivities** (what moves the estimate):
- Bullet list of "Down: if X → −Y PD" and "Up: if X → +Y PD"

### 12. Confidence Scores
- Table: Workstream | Confidence | Justification
- Per-workstream confidence % with specific justification citing evidence
- Overall confidence level: High (80–100%) / Med (50–79%) / Low (< 50%)
- **Top 5 Confidence Drivers**: numbered list with (+X%) or (−X%) per driver

### 13. Confidence Boosting Log
Tracks each verification step performed during evidence gathering and its delta impact on confidence:

| Verification | Finding | Score Delta |
|---|---|---|
| Nova RAG: {query description} | {what was found/confirmed} | +X% |
| Jira: {what was checked} | {result} | +X% |
| DB: {query run} | {confirmed/denied} | +X% |
| Lateral sweep: {scope checked} | {result} | +X% or −X% |

Rules:
- One row per verification action actually performed
- Score Delta must be traceable to the confidence formula in `sizing-philosophy.md`
- Sum of deltas + baseline (40%) should approximate the overall confidence %
- Include negative deltas when evidence was missing or contradictory
- Minimum 5 rows; more rows for higher-evidence estimates

## Optional Sections (include when relevant)

> **Numbering rule**: Optional sections carry **fixed canonical numbers (§14–§18)**. When one or more optional sections are not applicable and are omitted, the remaining included sections **retain their canonical numbers** — do not renumber sequentially. This allows cross-references in `process.md` and other documents (e.g., "§15 Multi-Ticket Aggregation") to remain stable across all estimate files.

### 14. Evidence Appendix
- Nova RAG queries used + top hits (scopes/paths)
- JQL queries + Jira issues referenced
- DB queries run + findings
- Any assumptions that replaced missing evidence
- Stopping criteria reached (if any)

### 15. Multi-Ticket Aggregation
When estimating an epic or batch of tickets:
- Per-ticket estimates
- Overlap deductions (shared code areas)
- Aggregated total with dependency notes

### 16. Deployment & Rollback Considerations
- Environment-specific deployment steps
- Rollback strategy complexity

### 17. Calibration Notes
- Comparison with existing estimates in `ccb-hu-tm-specs/estimates/`
- Explanation of scale differences with comparable CHSOWs

### 18. Open Questions
- Items requiring stakeholder clarification before estimate can be refined
- Impact on estimate if questions are resolved in different directions

## Markdown Quality Rules

1. **No empty table cells** — use `—` or `N/A` as placeholder.
2. **Consistent heading hierarchy** — `#` for title, `##` for sections, `###` for subsections. Never skip levels.
3. **All tables must have alignment row** — `|---|---|---|`.
4. **No trailing whitespace** — clean lines only.
