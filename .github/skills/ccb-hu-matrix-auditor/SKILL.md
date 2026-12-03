---
name: ccb-hu-matrix-auditor
description: "Use when new or recently changed Jira SOWs need checking against document indexes. Triggered to keep the doc-matrix CSV current with SOW changes."
---

## When to Use

- When new or recently changed Jira SOWs need checking against document indexes
- When the doc-matrix CSV needs updating with SOW changes
- When auditing matrix coverage for completeness


# Skill: matrix-auditor

## Purpose

Keep the doc-matrix current by checking new or recently changed Jira SOWs
against all document indexes and updating the matrix CSV accordingly.

Run this:
- After `rebuild_matrix.py` has produced the initial clean matrix
- Periodically (e.g. start of each sprint) to pick up new SOWs
- Before starting any document pipeline run, to ensure the SOW list is current

This skill does NOT replace `rebuild_matrix.py` — it is an incremental
updater, not a full rebuild.

---

## ⚠️ CRITICAL: Scoring is a Signal, Not a Decision

**The matrix-auditor is a diagnostic tool, not an authoritative correction mechanism.**

Four key principles:

1. **Scoring is a signal, not a decision**
   - High scores (≥ 0.10) flag SOWs as candidates for review
   - They do NOT automatically justify adding Y markers
   - Low scores (< 0.05) suggest possible false positives
   - They do NOT automatically justify removing Y markers

2. **Human decisions during Gate 1 take precedence**
   - SOWs deliberately dropped for content quality → correct removal, ignore score
   - SOWs dropped for document type mismatch (e.g., Interface vs Functional) → correct removal, ignore score
   - SOWs dropped as problem statements vs system requirements → correct removal, ignore score
   - Gate 1 review captures domain knowledge that scoring cannot

3. **The authoritative correction mechanism is Step 8 in cr-reader**
   - Run cr-reader for a document → builds change plan with all candidate SOWs
   - Gate 1 review → user drops anything that doesn't belong
   - Step 8 auto-corrects matrix based on scoring + user decisions
   - This pipeline process is the proper way to clean the matrix

4. **Never apply auditor output directly**
   - Always present findings as "candidates for review"
   - Never bulk-update Y markers without user confirmation
   - Prefer running the document pipeline over manual matrix edits
   - When in doubt, mark SOWs and let Gate 1 review decide

**Matrix correction workflow:**
```
1. Mark known SOWs with Y (from change plan or deliberate review)
2. Run cr-reader → fetches all candidates (scored + marked)
3. Gate 1 → user reviews, drops anything that doesn't belong
4. Step 8 → matrix auto-corrects (removes dropped SOWs if score < threshold)
5. Pipeline continues → document updated with validated SOWs only
```

Over time, after all 48 documents have been through the pipeline once,
the matrix will be accurate. Until then, scoring audits are sanity checks,
not correction commands.

---

## Trigger

```
"audit the doc matrix"
"check for new SOWs since last run"
"update the matrix before starting [document name]"
"what SOWs have been added since [date]?"
```

---

## Step 1 — Find new or changed SOWs

Query Jira for SOWs created or updated since the matrix was last rebuilt:

```
GET /rest/api/2/search?jql=project in (HUBSOW,CHSOW) 
    AND updated >= "[last_audit_date]"
    AND status not in (Done, Closed, "Won't Do")
ORDER BY updated DESC
```

`last_audit_date` is stored in `docs/doc-matrix-audit-log.json`:
```json
{
  "last_audit": "2026-05-20T10:00:00Z",
  "sow_count": 147,
  "doc_count": 37
}
```

If the audit log doesn't exist, default to 90 days ago and note that a
full rebuild may be needed.

---

## Step 2 — Score new SOWs against all documents

For each new/changed SOW:

1. Fetch full Jira description + S3/nova-rag content
2. Build token set from title + description + S3 chunks
3. Score against every document index in `specs/working/`
4. Any document scoring above threshold (0.10) → mark Y

This reuses the same scoring logic as `compute_placement.py` and
`rebuild_matrix.py`.

---

## Step 3 — Update the matrix CSV

Load `docs/doc-matrix-release.csv` and:

- For each new SOW: add a new row with Y in relevant document columns
- For each changed SOW: update existing row (status changes, new document impacts)
- For SOWs now closed/done: mark status but keep row for history

Write updated CSV back to `docs/doc-matrix-release.csv`.

---

## Step 4 — Run rebuild_matrix.py if drift detected

If the audit finds more than 20 new SOWs, or the last full rebuild was
more than 6 months ago, recommend a full rebuild:

```bash
python .github/scripts/rebuild_matrix.py \
  --index-dir   "specs/working/" \
  --sow-inventory "specs/working/change-plans/sow-content-inventory.json" \
  --output      "docs/doc-matrix-rebuilt.csv" \
  --report      "docs/doc-matrix-audit-report.md" \
  --old-matrix  "docs/doc-matrix-release.csv"
```

---

## Step 5 — Report to user

```
Doc Matrix Audit — 2026-05-20
───────────────────────────────
Last audit    : 2026-04-01
New SOWs      : 8
Changed SOWs  : 3
Closed SOWs   : 1 (removed from active)

New SOW impacts found:
  HUBSOW-1412 → HUB Functional Overview, Care - View and Modify Account
  HUBSOW-1398 → Payments Interface Agreement
  CHSOW-91    → HUB Functional Overview
  [5 more...]

Matrix updated: docs/doc-matrix-release.csv
Audit log updated: docs/doc-matrix-audit-log.json

⚠ Recommendation: Full rebuild due (last rebuild > 6 months ago)
  Run: python .github/scripts/rebuild_matrix.py ...
```

---

## Step 6 — Update audit log

Write `docs/doc-matrix-audit-log.json`:
```json
{
  "last_audit": "2026-05-20T10:00:00Z",
  "last_full_rebuild": "2026-01-15T00:00:00Z",
  "sow_count": 155,
  "doc_count": 37,
  "new_sows_found": 8,
  "changed_sows_found": 3
}
```

---

## Running a full rebuild (one-time or periodic)

Before running `rebuild_matrix.py`, Copilot must:

1. Fetch ALL open SOWs from Jira (not just recent ones)
2. Fetch S3 content for each
3. Ensure all documents have been extracted (`extract_docx.py` run)
   so `specs/working/[doc-slug]/[doc-slug]-index.json` exists for each

Then run:

```bash
python .github/scripts/rebuild_matrix.py \
  --index-dir    "specs/working/" \
  --jira-export  "specs/working/change-plans/exports/" \
  --output       "docs/doc-matrix-rebuilt.csv" \
  --report       "docs/doc-matrix-audit-report.md" \
  --old-matrix   "docs/doc-matrix-release.csv" \
  --threshold    0.10
```

Review the audit report before replacing the old matrix:
- Check unmatched SOWs — are they genuinely non-functional?
- Check impact counts — does the distribution look right?
- Spot-check 2-3 documents you know well

Only replace `doc-matrix-release.csv` with the rebuilt version after review.

---

## What NOT to do

- Do not run this skill instead of `rebuild_matrix.py` if the matrix is
  known to be stale — do a full rebuild first
- Do not automatically replace the matrix without showing the audit report
- Do not score SOWs with status Done/Closed/Won't Do — exclude them
- Do not update the matrix based on Jira labels or components alone —
  always score against the actual document heading indexes
- **Do not apply audit findings directly to the matrix** — present as
  "candidates for review" and let the document pipeline (cr-reader + Gate 1)
  make the authoritative decisions
- **Do not override deliberate human decisions** — if a SOW was dropped at
  Gate 1 but scores high, that's a correct removal, not a false negative
- **Do not assume high scores = must add Y** — scoring flags candidates,
  Gate 1 review validates them
- **Do not assume low scores = must remove Y** — the SOW may have been
  correctly applied based on content quality or domain knowledge beyond token matching

<required>
**On activation:**
1. Use `manage_todo_list` to plan audit steps — mark in-progress before starting, completed immediately after finishing.
2. Identify new or changed Jira SOWs requiring doc-matrix updates.
3. Cross-reference SOWs against document indexes and flag gaps.
4. Update the doc-matrix CSV with findings and report discrepancies.
</required>
