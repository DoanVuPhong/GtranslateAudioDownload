---
name: ccb-hu-doc-finaliser
description: "Use when applying a computed markdown diff to the original .docx using surgical python-docx edits with OOXML track changes. Triggered when the doc-writer output is ready and the user confirms Gate 2, preserving all tables, images, and formatting."
---

# Skill: doc-finaliser

## Purpose

Apply the computed markdown diff directly to the original .docx using surgical
python-docx edits with proper OOXML track changes. All tables, images, and
formatting in the original document are preserved.

## When to Use

- After doc-writer produces `sections-new/` chapter files and the user confirms Gate 2
- When applying tracked changes to a Word document from markdown diffs
- When converting chapter-diffs.json into OOXML revision marks

**This replaces the previous pandoc rebuild approach.**
The original .docx is never modified — a new versioned file is always created.

---

## Trigger

```
"finalise UC-006"
"apply changes to Allocate CDRs"
"run the finaliser"
```

**Prerequisites — all must exist and be confirmed:**
1. `sections-new/*-new.md` files written by doc-writer
2. `change_plan.json` confirmed (Gate 1 passed)
3. User has seen the diff preview from doc-writer
4. `chapter-diffs.json` has been shown to user and confirmed (Gate 2)

---

## Step 1 — Compute markdown diff

```bash
python .github/scripts/compute_markdown_diff.py \
  --baseline-dir "specs/working/uc-006-allocate-cdrs/sections/" \
  --modified-dir  "specs/working/uc-006-allocate-cdrs/sections-new/" \
  --output        "specs/working/uc-006-allocate-cdrs/chapter-diffs.json" \
  --doc-name      "UC-006 Allocate CDRs" \
  --source-version "v4.2" \
  --target-version "v5.0"
```

**Show the full diff summary to the user (Gate 2).**

Example output:
```
Chapter: 02-system-overview
──────────────────────────────
  INSERT after "System Overview"  [CHSOW-122]
  + ### Architecture Components
  + The CCS EDR platform represents...
  + - CCS EDR Rating Engine
  + - File Reception Layer

Chapter: 08-payments
──────────────────────────────
  REPLACE  [CHSOW-201]
  - Direct debit collections are processed monthly...
  + Direct debit collections are processed on the customer's bill date...

Chapters affected : 2
Total changes     : 3
```

**Wait for explicit user confirmation before proceeding.**

---

## Step 2 — Apply diff to original docx

```bash
python .github/scripts/apply_diff_to_docx.py \
  --original "specs/tech-docs/Allocate CDRs/UC-006 Allocate CDRs v4.2.docx" \
  --diff     "specs/working/uc-006-allocate-cdrs/chapter-diffs.json" \
  --output   "specs/tech-docs/Allocate CDRs/UC-006 Allocate CDRs v5.0.docx" \
  --author   "SOW Automation" \
  --date     "2026-05-20T00:00:00Z"
```

**Key behaviours of apply_diff_to_docx.py:**
- Opens original .docx — never modifies it
- All insertions wrapped in `<w:ins author="SOW Automation" date="...">` OOXML elements
- Deletions wrapped in `<w:del><w:delText>` elements
- Replacements tracked as del + ins pairs
- Complex tables, images, metadata tables completely untouched
- Uses element-reference tracking (not paragraph index) to avoid drift
- Paragraph heading matching is case-insensitive, strip-normalised
- Paragraph text matching uses 75% fuzzy threshold (SequenceMatcher)
- Any unmatched headings or paragraphs are logged as warnings (not failures)

---

## Step 3 — Self-reflection loop (mandatory, 2 passes minimum)

Before reporting results to the user, run this internal review loop at least twice.
Do not skip. Do not surface results until both passes are clean.

### Pass checklist

For each pass, answer every question. If any answer is NO, log the failure, attempt a fix, and restart the pass.

**Script execution**
- [ ] Did `compute_markdown_diff.py` exit with return code 0?
- [ ] Does `chapter-diffs.json` exist and contain at least one diff entry?
- [ ] Did `apply_diff_to_docx.py` exit with return code 0?
- [ ] Does the output `.docx` file exist at the specified output path?

**Change completeness**
- [ ] Does the number of chapters in `chapter-diffs.json` match the number of affected chapters from the change plan?
- [ ] Does the total change count match what was expected from doc-writer's preview?
- [ ] Are there zero unmatched heading warnings in the apply script output? (if warnings exist, flag them explicitly)

**Track changes integrity**
- [ ] Did the apply script report track changes author as "SOW Automation"?
- [ ] Were there zero errors (as opposed to warnings) in the apply script output?

**Document integrity**
- [ ] Is the output file a different path from the original (never overwrote the original)?
- [ ] Does the output filename reflect the correct target version?

**Scope check**
- [ ] Does the warning count from apply_diff_to_docx.py match expectations?
- [ ] Are all unmatched items flagged for manual follow-up in the report to the user?

### Pass format

```
Self-review pass 1/2
─────────────────────
Script execution   : PASS
Change completeness: FAIL — chapter-diffs.json has 2 chapters but change plan had 3
→ Investigating: 05-bill-scheduling chapter has no sections-new file
→ Cannot fix automatically — flagging for user attention
→ Proceeding with 2 of 3 chapters

Self-review pass 1/2 (with flag)
──────────────────────────────────
Script execution   : PASS
Change completeness: PARTIAL — 1 chapter missing (flagged)
Track changes      : PASS
Document integrity : PASS
Scope check        : PASS
→ Pass 1 complete with 1 flag

Self-review pass 2/2
─────────────────────
Script execution   : PASS
Change completeness: PARTIAL — 1 chapter missing (flagged)
Track changes      : PASS
Document integrity : PASS
Scope check        : PASS
→ Pass 2 complete. Ready to present results with flag.
```

Only after two passes (clean or with documented flags) may the agent proceed to the report step.

---

## Step 4 — Version numbering

Determine output version from change_plan.json:
- If all CRs are from the same minor release → increment minor (v4.2 → v4.3)
- If CRs span multiple releases → increment major minor (v4.2 → v5.0)
- If in doubt → ask the user

---

## Step 5 — Report to user

```
UC-006 Allocate CDRs — Finalised
──────────────────────────────────
Output      : UC-006 Allocate CDRs v5.0.docx
CRs applied : 3 (CHSOW-122, HUBSOW-384, CHSOW-201)
Inserted    : 7 paragraphs
Replaced    : 1 paragraph
Deleted     : 0 paragraphs
Tables      : preserved (untouched in original)
Images      : preserved (untouched in original)
Track changes author : SOW Automation
Track changes date   : 2026-05-20

Self-review : 2/2 passes clean
Warnings    : 0
Flags       : none

Next step: open a new chat and run doc-verifier against this output.
```

If flags were raised during self-review, list them explicitly before "Next step":

```
Flags (1):
  ⚠  05-bill-scheduling chapter — no sections-new file found, changes not applied
     Action required: manually apply CHSOW-099 to this chapter
```

---

## Known limitations

| Scenario | Behaviour |
|---|---|
| New images from SOW | Not handled — log warning, flag for manual addition |
| New complex tables (merged cells) | Not handled — log warning, flag for manual addition |
| Simple new tables | Not currently supported — flag for manual addition |
| SOW ref not in diff lines | `sow` field is null in chapter-diffs.json — still applied |
| Heading not found | Warning logged, change skipped — do not fail whole run |

---

## What NOT to do

- Do not use pandoc to rebuild the document
- Do not use CompareDocuments (Word COM) to apply track changes
- Do not modify the original .docx — always write a new versioned file
- Do not run this step without Gate 2 user confirmation
- Do not run doc-verifier in this same chat — open a new chat for that

<required>
**On activation:**
1. Use `manage_todo_list` to plan finalisation steps — mark in-progress before starting, completed immediately after finishing.
2. Load the computed markdown diff and identify target .docx document.
3. Apply surgical python-docx edits with OOXML track changes per chapter.
4. Verify all tables, images, and formatting are preserved in the output.
</required>
