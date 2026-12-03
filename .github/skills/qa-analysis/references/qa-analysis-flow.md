# QA Analysis Flow

Use this flow after `qa-analysis` has accepted a QA validation request.

## Purpose And Owner

Owner: `qa-analysis`.

Purpose: classify candidate QA assertions by source authority, ambiguity, and execution safety, and surface suspected bugs or debate points, before any of it is used in QA answers or downstream test artefacts.

## Ordered Work

| Step | Action | Output |
|---|---|---|
| 1 | Load [qa-analysis-guide.md](qa-analysis-guide.md). | Source authority, classification, output shape, examples, and self-audit rules. |
| 2 | Establish scope: identify the story or ticket ID under review. | Scope anchor used to test whether each source is same-scope. |
| 3 | Split the candidate behavior into assertion slices. | Separate trigger, setup, output, absence, field, status, count, generated artefact, and lifecycle slices. |
| 4 | Classify each slice as `Confirmed`, `Ambiguous`, or `Unproven`. | Slice-level safety decision with source note or block reason. |
| 5 | Capture suspected bugs and Dev/BA debate points as questions or risks. | Concerns that must be clarified upstream, never confirmed defects. |
| 6 | Fill the output shape from [qa-analysis-guide.md](qa-analysis-guide.md). | One concise QA Analysis. |
| 7 | Run the self-audit from [qa-analysis-guide.md](qa-analysis-guide.md), applying fail-closed. | Downgraded or removed unsafe assertions before response. |

The classification rules, source rules, and self-audit checks live in [qa-analysis-guide.md](qa-analysis-guide.md). This flow does not restate them; it points to that guide as the single source of truth. Use the examples there when classification is uncertain or pattern inference risk is high.

## Response Policy

- Return one QA Analysis only.
- Cite the accepted same-scope source for every `Confirmed` behavior.
- Keep `Ambiguous` items as questions or blocked assertions. When an ambiguous slice is needed to write an expected result, ask the user before proceeding.
- Keep `Unproven` items out of QA answers and downstream test artefact assertions.
- Keep suspected bugs and debate points framed as questions or risks for Dev or BA.

## Failure Policy

- If no accepted same-scope source can be cited, mark the slice `Unproven`.
- If two accepted sources conflict on a slice, mark it `Ambiguous` and require upstream clarification.
- If any self-audit check does not pass decisively, downgrade the slice rather than confirm it (fail-closed).
- If the request drifts into design, implementation, or architecture trade-offs, state that it is outside QA validation scope.
- If uncertainty remains after review, preserve the ambiguity explicitly.
