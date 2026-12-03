# UAT Estimation Output Format

## Required Sections (1–15)

Every UAT estimation spec must contain all of the following:

1. **Document Metadata** — source ticket/document, date, estimate type (t-shirt or man-days), agent version
2. **UAT Estimate Summary** — totals and breakdown by UAT workstream (t-shirt or PD range)
3. **Breakdown by UAT Workstream** — Planning / Execution / Environment / Coordination / Integration with per-workstream estimates
4. **UAT Scenario Coverage Matrix** — mapping of requirements to UAT test scenarios with:
   - Business process flows requiring validation
   - Integration paths requiring end-to-end verification
   - Regression scope
   - Data migration/transformation validation scenarios
   - Negative/boundary test scenarios

   Example column headers:
   `| Req ID | Scenario | Category | Integration Points | Complexity | Est. Effort (PD) | Automation Coverage |`
5. **Requirements & Integration Tasks Summary** — table: ID, title, type, integration points, UAT scenarios
6. **Business Process Flows Requiring Validation** — end-to-end business workflows affected
7. **Integration Points & End-to-End Paths** — external systems, data flows, APIs traversed
8. **Regression Scope** — existing functionality that must be retested
9. **Reasoning** — why the estimate is what it is, citing evidence:
   - Number and complexity of business scenarios
   - Integration points and cross-system dependencies
   - Historical UAT duration from comparable projects (Jira analogs)
   - Environment and data complexity
   - Stakeholder availability and sign-off chain length
10. **Historical UAT Analogs** — Jira tickets with UAT data used for calibration
11. **Existing Automation Coverage** — ReadyAPI coverage that offsets manual UAT effort
12. **Assumptions & Exclusions** — what must be true, what is not included
13. **Risks & Sensitivities** — what would increase or decrease the UAT estimate
14. **Confidence** — per-workstream + overall confidence percentage with justification
15. **Evidence Appendix** — bullet list of:
    - Nova RAG queries used + top hits (scopes/paths)
    - Jira queries (JQL) + issues referenced
    - SQL queries executed + findings
    - Existing test coverage findings

## Markdown Quality Rules

All generated output must be valid GitHub Flavored Markdown:

1. **Table column consistency** — separator rows must match header column count exactly.
2. **Table header required** — every table must have a header row before the separator.
3. **No orphaned separator rows** — always precede separators with header rows.
4. **Section heading accuracy** — headings referencing sizes must match current estimate values.
5. **Link validity** — do not generate links to nonexistent files.

## Effort vs Elapsed-Time Disambiguation

The estimate MUST clearly distinguish between:

- **Effort (person-days)** — actual working time required from testers/coordinators. This is what drives cost.
- **Elapsed time (calendar days)** — wall-clock duration including wait states (stakeholder availability at 50–70%, sign-off delays, environment provisioning lead time, fix turnaround, weekends). This is what drives schedule.

In the UAT Estimate Summary and Breakdown by Workstream sections:
- State effort in PD ranges (e.g. "3–5 PD effort")
- State elapsed time separately where it materially differs (e.g. "~10 calendar days including sign-off wait")
- Coordination & Governance workstream particularly requires elapsed-time callouts since sign-off cycles are wait-heavy

## T-Shirt Mode Adaptations

When the estimate type is `t-shirt`, adapt the output sections as follows:

- **Section 2 (UAT Estimate Summary):** Replace PD ranges with size bands (XS/S/M/L/XL/XXL/U). Include indicative elapsed-time range per band.
- **Section 3 (Breakdown by UAT Workstream):** Report a single size band per workstream instead of PD breakdown. Provide qualitative complexity descriptors (e.g. "M — moderate integration breadth, multi-stakeholder sign-off").
- **Section 4 (UAT Scenario Coverage Matrix):** Omit the `Est. Effort (PD)` column entirely (the existing `Complexity` column already provides the sizing signal in Low/Medium/High terms). Do not add a duplicate complexity column.
- **Section 9 (Reasoning):** Map scope/complexity indicators to the appropriate size band rather than deriving PD justifications. Cite the sizing scale from `references/sizing-philosophy.md` and explain which band boundary the evidence places the workstream at (e.g. "12 scenarios with 3 integration paths places this at the upper end of S, bordering M").
- **Section 14 (Confidence):** Report confidence as a band (Low/Medium/High) rather than exact percentage.

All other sections remain unchanged — they describe scope, reasoning, and evidence which are format-independent.

## Style Guidelines

- Be concise but rigorous. Prefer bullet points.
- Never fabricate exact numbers from Jira or code. If not available, say "not available".
- Always separate evidence vs assumptions.
- Keep the estimate "high level": do not output a 200-line task list.
