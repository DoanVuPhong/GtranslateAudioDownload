---
name: ccb-hu-doc-verifier
description: "Use when verifying that the output .docx contains all changes specified in a merged change plan. Triggered as a separate verification step before document delivery."
---

## When to Use

- When verifying output .docx contains all changes from a merged change plan
- When running the separate verification step before document delivery
- When checking tracked-change fidelity after document generation


# Skill: doc-verifier

## Purpose

Independently verify that the output .docx contains all changes specified in
the merged change plan. Runs in a **separate chat** from the one that did the writing.

---

## Trigger

```
"verify UC-006 against the change plan"
"check the output for Allocate CDRs"
"run doc-verifier"
```

**This skill must always run in a new chat session.**
Never verify in the same chat that ran doc-writer or doc-finaliser.

---

## Step 1 — Run verify_output.py

```bash
python .github/scripts/verify_output.py \
  --output    "specs/tech-docs/Allocate CDRs/UC-006 Allocate CDRs v5.0.docx" \
  --plan      "specs/working/change-plans/UC-006-change-plan.json" \
  --diff      "specs/working/uc-006-allocate-cdrs/chapter-diffs.json"
```

---

## Step 2 — Checks performed

For each change in `chapter-diffs.json`:

| Check | Method |
|---|---|
| Inserted paragraph present | Search docx paragraphs for inserted text (fuzzy, 80% threshold) |
| Inserted paragraph tracked | Verify paragraph is wrapped in `<w:ins>` element |
| Deleted paragraph absent or tracked | Verify old text is wrapped in `<w:del>` or absent |
| Replaced paragraph updated | Verify new text present, old text in `<w:del>` |
| Track changes author correct | `w:author` = "SOW Automation" on all `<w:ins>` elements |
| No baseline content removed | Headings from baseline all still present (unless in delete list) |
| Tables present | Count tables in output vs original — must match |
| Images present | Count images in output vs original — must match |
| HTML comment lines skipped | Lines starting with `<!--` are pipeline metadata, not document content — excluded from verification checks |

---

## Step 3 — Report format

```
UC-006 Allocate CDRs v5.0 — Verification Report
─────────────────────────────────────────────────
Change plan : UC-006-change-plan.json
Diff file   : chapter-diffs.json
Output      : UC-006 Allocate CDRs v5.0.docx

Checks: 14 passed, 0 failed, 0 warnings

CHSOW-122  insert after "System Overview"     ✓ present  ✓ tracked
HUBSOW-384 insert after "Architecture"        ✓ present  ✓ tracked
CHSOW-201  replace paragraph "Direct debit"  ✓ replaced ✓ tracked

Tables     : 7/7 present  ✓
Images     : 3/3 present  ✓
Baseline   : all headings present  ✓

RESULT: PASS — ready for review branch PR
```

---

## Step 4 — On failure

If any check fails:

```
RESULT: FAIL

Failed checks:
  ✗ HUBSOW-384 — inserted paragraph not found in output
    Expected : "The CCS EDR platform represents..."
    Searched : UC-006 Allocate CDRs v5.0.docx
    Threshold: 80%

Recommended action:
  Re-open the writing chat and re-run doc-finaliser for the failed changes only.
  Do not re-run the full pipeline — only the failed changes need remediation.
```

---

## What NOT to do

- Do not run this in the same chat as doc-writer or doc-finaliser
- Do not auto-fix failures — report them and let the user decide
- Do not pass if any tracked-change check fails (untracked insertions are not acceptable)
- Do not compare against Jira directly — compare against the change plan only
- Do not flag missing `<!-- SOW: -->` comment markers as failures — these are intentionally stripped before OOXML generation and will never appear in the output document

<required>
**On activation:**
1. Use `manage_todo_list` to plan verification steps — mark in-progress before starting, completed immediately after finishing.
2. Load the output .docx and the merged change plan for comparison.
3. Verify each change from the plan is present in the output document.
4. Report pass/fail status with specific discrepancies if any.
</required>
