---
name: ccb-hu-doc-writer
description: "Use when applying SOW change insertions to frozen baseline markdown chapters. Triggered when a change plan is ready and the user initiates chapter writing, producing modified chapter files in sections-new/ for the CCB-HU document pipeline."
---

# Skill: doc-writer

## Purpose

For each chapter affected by the change plan, read the frozen baseline markdown,
apply SOW insertions, and write a new modified chapter file to `sections-new/`.

## When to Use

- After cr-reader has produced a `change_plan.json` and the user confirms Gate 1
- When writing modified chapter markdown files from SOW insertions
- When applying change requests to baseline documentation chapters

**Never edit baseline files in `sections/`.**
**Never edit the same file twice for different CRs — all CRs for a chapter are applied in one pass.**

---

## Trigger

```
"apply the change plan to UC-006"
"write the changes for Allocate CDRs"
```

**Prerequisites:**
- `change_plan.json` confirmed (Gate 1 passed)
- `sections/*.md` baseline files exist (doc-extractor has run)

---

## Step 1 — Identify affected chapters

From `change_plan.json`, collect all unique `target_heading` values.

Cross-reference with `uc-006-allocate-cdrs-index.json` to find which chapter
file contains each heading.

```json
// index.json example
{
  "headings": [
    { "text": "System Overview", "level": 2, "chapter": "02-system-overview", "line": 14 },
    { "text": "Architecture",    "level": 2, "chapter": "02-system-overview", "line": 47 },
    { "text": "Payment Processing", "level": 2, "chapter": "08-payments", "line": 8 }
  ]
}
```

---

## Step 2 — Apply changes chapter by chapter

For each affected chapter:

1. Read `sections/[chapter].md` (baseline — do not modify)
2. Apply **all** CRs targeting this chapter in sequence number order
3. Write result to `sections-new/[chapter]-new.md`

**CRITICAL: Line ending handling**

Markdown files extracted from .docx on Windows have `\r\n` (CRLF) line endings,
not `\n` (LF). All heading detection patterns MUST use regex with `\r?\n` to match
both formats, or duplicate sections will be created.

**Correct pattern:**
```python
heading_exists = bool(re.search(
    rf'(\r?\n)### {re.escape(heading)}(\r?\n)', 
    content
))
```

**Never use:**
```python
heading_pattern = f"\n### {heading}\n"  # WRONG — fails on Windows CRLF files
heading_exists = heading_pattern in content
```

**Insertion rules:**

For `insert_after`:
- **CRITICAL:** First check if the target heading (`### Heading`) already exists in the baseline file using the correct line ending pattern
- If heading exists: insert new content immediately after it (before the next heading or paragraph)
- If heading does NOT exist: create new section with heading + content at appropriate position in chapter
- Preserve a blank line before and after inserted content
- Do not alter any other content
- **Never create duplicate headings** — if `### Payment Allocation` exists at line 390, do not create another at line 506

For `replace_paragraph`:
- Find the paragraph by text match (fuzzy OK, log the match confidence)
- Replace the full paragraph text
- Preserve surrounding blank lines

For `delete_paragraph`:
- Remove the paragraph
- Collapse surrounding blank lines to one

For `new_section`:
- Only used when heading does not exist in baseline
- Insert heading + content at the specified position in chapter
- Use the heading level specified in the change plan

**Collision handling (same heading, multiple CRs):**
- Apply in sequence order (as confirmed by user at Gate 1)
- Add a comment above each block: `<!-- SOW: CHSOW-122 -->`

---

## Step 3 — SOW attribution comments

Every inserted block must be preceded by an attribution comment:

```markdown
<!-- SOW: CHSOW-122 -->
The CCS EDR (Event Data Records) platform processes incoming usage records
and applies rating rules before passing them to the billing engine.
```

**SOW IDs must NEVER appear in the visible document body.** The `<!-- SOW: -->` 
comment is the only place a SOW reference belongs. Do not prefix paragraphs with
`**CHSOW-122**:` or any similar visible label.

**Attribution comments are markdown-only artefacts.** All `<!-- SOW: ... -->` and 
`<!-- MANUAL CONTENT REQUIRED: ... -->` comment lines are automatically stripped 
by `apply_diff_to_docx.py` before writing to the Word document. They exist only as 
pipeline metadata for diff generation and verification — they never appear in the 
final .docx output.

**Inline markdown formatting is automatically converted.** When writing content to
markdown files, use standard markdown formatting for emphasis:

```markdown
**bold text** → converts to bold runs in Word (<w:b/>)
*italic text* → converts to italic runs in Word (<w:i/>)
```

The `apply_diff_to_docx.py` script parses these patterns and generates proper OOXML
formatting. **Never write raw asterisks** like `\*\*bold\*\*` or pass markdown 
formatting through as literal characters — the script handles the conversion automatically.

---

## Step 3.5 — Content gate (mandatory before writing any file)

Before writing any `-new.md` file, run this check on every content block in the
change plan. This gate exists because cr-reader may occasionally pass content that
did not fully meet extraction rules.

For each content block, reject it (mark as `content: blocked`, do not write to file,
flag to user) if it contains ANY of the following:

**Requirement language:**
- "would like", "we would like", "TM would like"
- "it is required that", "is required to"
- "the ask is", "the request is"
- "should be", "needs to be", "must be" (unless describing a system constraint already in production)
- "has been identified", "a gap has been identified"
- "have requested", "have identified"

**Project metadata:**
- Requester names, squad names, BA names, SD names
- "Anticipated go-live", "go-live date", release dates
- OKR references, benefit statements ("this would increase efficiency")
- Supplier references ("Hansen", "Blackhawk" as project parties)

**Cross-reference noise:**
- "HUBSOW-XXX was raised to...", "HUBSOW-XXX introduced..."
- "as per HUBSOW-XXX", "see HUBSOW-XXX"
- "(per CHSOW-XXX)", "(see CHSOW-XXX)"

**Problem statements:**
- "This has led to poor customer experience..."
- "Currently there is a gap whereby..."
- "The current experience is causing..."

If a content block is partially blocked (some sentences pass, some fail):
- Remove the failing sentences only
- Retain the passing sentences
- If fewer than one complete, coherent sentence remains → mark entire block as `content: blocked`

Report all blocked content to the user at Step 6 preview before proceeding.

---

## Step 4 — Output

```
specs/working/uc-006-allocate-cdrs/sections-new/
├── 02-system-overview-new.md       ← CHSOW-122, HUBSOW-384 applied
└── 08-payments-new.md              ← CHSOW-201 applied
```

Only write files for chapters that have changes.
Chapters with no changes have no corresponding `-new.md` file.

---

## Step 4.5 — Multi-SOW threshold rule

When multiple SOWs target the **same section heading**, apply this rule:

**1 SOW → Insert as extracted**
- Single SOW content is written directly into the section
- Content gate applied (Step 3.5)
- Attribution: `<!-- SOW: CHSOW-22 -->`

**2 SOWs → Insert both sequentially**
- Insert both SOW content blocks sequentially with blank line separator
- Combined attribution: `<!-- SOW: HUBSOW-1354, HUBSOW-1385 -->`
- Content gate applied to both (Step 3.5)

**3+ SOWs → Automatic placeholder (manual authoring required)**
- Copilot **cannot** produce coherent prose from 3+ disconnected feature extracts
- Simple concatenation produces fragmented paragraphs, not unified narrative
- This requires system knowledge and editorial judgment only a human author has
- Insert placeholder comment instead:

```markdown
### Payment Allocation

<!-- MANUAL CONTENT REQUIRED: 11 SOWs need human synthesis -->
<!-- SOWs: CHSOW-22, CHSOW-48, CHSOW-54, CHSOW-76, CHSOW-79, HUBSOW-1092, 
     HUBSOW-1176, HUBSOW-1334, HUBSOW-1376, HUBSOW-778, HUBSOW-837 -->
<!-- Extracted content available in change plan JSON at:
     specs/working/change-plans/[doc-name]-change-plan.json
     Requires domain expert to write 2-3 coherent paragraphs describing
     [Section Name] system behavior incorporating all listed SOWs -->
```

**Why this threshold?**
- 1 SOW: Content is atomic and self-contained, no synthesis needed
- 2+ SOWs: Even two fragments concatenated together produce disconnected prose
- LLM lacks system knowledge to understand relationships between features
- Honest approach: flag for human authoring rather than produce poor quality output

---

## Step 5 — Content normalisation (mandatory, runs before self-reflection)

After writing all `-new.md` files, apply these normalisation rules to every
**inserted block only**.

⚠️ CRITICAL: Normalisation applies ONLY to text that is new — content that
does not exist in the corresponding `sections/` baseline file. Never modify
any text that came from the baseline.

### British English spelling

Replace American spellings with British equivalents throughout all inserted content.
Common substitutions — apply all of these:

| American | British |
|---|---|
| installment | instalment |
| installments | instalments |
| penalize | penalise |
| penalized | penalised |
| penalizing | penalising |
| authorize | authorise |
| authorized | authorised |
| authorizing | authorising |
| recognize | recognise |
| recognized | recognised |
| organize | organise |
| organized | organised |
| organization | organisation |
| organizations | organisations |
| minimize | minimise |
| maximize | maximise |
| analyze | analyse |
| analyzed | analysed |
| behavior | behaviour |
| behaviors | behaviours |
| color | colour |
| colors | colours |
| center | centre |
| centers | centres |
| license | licence (noun only) |
| prioritize | prioritise |
| customize | customise |
| fulfill | fulfil |
| fulfillment | fulfilment |
| enrollment | enrolment |
| enroll | enrol |
| traveling | travelling |
| canceling | cancelling |
| canceled | cancelled |
| modeling | modelling |

### Terminology blocklist

Replace these terms with the correct Tesco Mobile / HUB equivalents:

| Avoid | Use instead |
|---|---|
| dunning | treatment |
| dunning notification | treatment notification |
| dunning process | treatment process |
| dunning stage | treatment stage |
| debt collection process | treatment process |
| collections process | treatment process |
| arrears management | treatment processing |

### Requirement ID filtering

Remove internal system reference IDs from inserted content.

Patterns to remove:
- Batch job IDs: `CL_01`, `CL_02`, `CL_03`, `BJ_XX` style references
- Internal job names in parentheses: `(CL_02)`, `(batch job CL_02)`
- Internal ticket cross-references within content text: `(see HUBSOW-XXX)`, `(per HUBSOW-XXX)`
- Database table names used as primary references

If removing a reference ID leaves an incomplete sentence, rewrite the sentence to
be complete without it.

---

## Step 6 — Self-reflection loop (mandatory, 2 passes minimum)

Before showing any output to the user, run this internal review loop at least twice.
Do not skip. Do not surface results until both passes are clean.

### Pass checklist

**File integrity**
- [ ] Are all output files in `sections-new/` only? (never in `sections/`)
- [ ] Are all baseline files in `sections/` byte-for-byte unchanged?
- [ ] Does every affected chapter have a corresponding `-new.md` file?
- [ ] Do chapters with no changes have NO `-new.md` file?

**Content correctness**
- [ ] Does every change in `change_plan.json` appear in the output?
- [ ] Are CRs applied in `sequence` order, not Jira order?
- [ ] Is every inserted block preceded by a `<!-- SOW: CHSOW-XXX -->` comment?
- [ ] Is the insertion positioned after the correct target heading?
- [ ] Are blank lines preserved before and after every inserted block?

**Content gate (Step 3.5)**
- [ ] Does any inserted sentence contain requirement language ("would like", "is required", "has been identified", "have requested")? → FAIL if yes
- [ ] Does any inserted sentence contain project metadata (requester names, go-live dates, OKRs)? → FAIL if yes
- [ ] Does any inserted sentence contain cross-reference noise ("HUBSOW-XXX was raised", "as per CHSOW-XXX")? → FAIL if yes
- [ ] Does any inserted sentence contain problem statements ("led to poor customer experience", "gap has been identified")? → FAIL if yes
- [ ] Does any visible paragraph begin with a SOW ID label (`**CHSOW-XX**:`)? → FAIL if yes

**Multi-SOW threshold**
- [ ] Are sections with 3+ SOWs marked with manual content placeholder? → FAIL if not
- [ ] Are sections with exactly 2 SOWs inserted sequentially with blank line separator? → FAIL if not
- [ ] Are any multi-SOW sections showing concatenated content instead of placeholder? → FAIL if yes
- [ ] Are duplicate section headings created? (e.g., ### Payment Allocation appears twice) → FAIL if yes

**Content normalisation**
- [ ] Are all American spellings replaced with British equivalents?
- [ ] Does the content contain any "dunning" references? → FAIL if yes
- [ ] Does the content contain any batch job IDs? → FAIL if yes

**Content purity**
- [ ] Does the output contain ONLY content specified in the change plan?
- [ ] Are there NO summary/intro sections ("Key Functional Enhancements", "Summary of Changes", "What's New")? → FAIL if yes
- [ ] Is there no track change markup in any markdown file?

### Pass format

```
Self-review pass 1/2
─────────────────────
File integrity   : PASS
Content correct  : PASS
Content gate     : FAIL — CHSOW-79 block contains "If an account is pending 
                   disconnection" preceded by requirement sentence
→ Removing failing sentence, retaining rest of block, restarting pass 1

Self-review pass 1/2 (retry)
─────────────────────────────
File integrity   : PASS
Content correct  : PASS
Content gate     : PASS
Prose merging    : PASS
Normalisation    : PASS
Content purity   : PASS
→ Pass 1 complete

Self-review pass 2/2
─────────────────────
All checks       : PASS
→ Pass 2 complete. Ready to present results.
```

---

## Step 7 — Preview to user

Show a brief preview per chapter before compute_markdown_diff.py runs:

```
UC-006 — Changes written
────────────────────────
Chapter: 02-system-overview
  CHSOW-122  → inserted after "System Overview"
  HUBSOW-384 → inserted after "Architecture"

Chapter: 08-payments
  CHSOW-22, CHSOW-48, CHSOW-54 → merged prose inserted after "Payment Allocation"

Blocked content (did not pass content gate):
  HUBSOW-XXX → 2 sentences blocked (requirement language) — shown below for review

Self-review: 2/2 passes clean
```

Show any blocked content to the user and ask:
- "Should I discard this content entirely, or would you like to provide a replacement?"

Wait for user response on blocked content before proceeding to compute_markdown_diff.py.

---

## What NOT to do

- Do not insert track change markup in markdown
- Do not edit `sections/*.md` baseline files
- Do not apply CRs in Jira order — use `sequence` from change_plan.json
- Do not skip chapters — all affected chapters must be written in one pass
- Do not generate content not in the change plan
- **Do not prefix visible paragraphs with SOW IDs.** `<!-- SOW: -->` comments are the only SOW reference in output files.
- **Do not concatenate 3+ SOW extracts.** Use the placeholder approach for 3+ SOWs targeting the same section. For exactly 2 SOWs, insert both sequentially with blank line separator.
- **Do not insert content into sections that begin with "Refer to the following documents"** — these are reference pointer sections, not functional sections. Flag to user and ask for correct placement.
- **Do not write requirement language into the document.** If it slipped through cr-reader, the content gate in Step 3.5 catches it here.
- **Do not create summary, overview, or introduction sections.** Never add headings like "Key Functional Enhancements", "Summary of Changes", "What's New".
- **Do not paraphrase or fabricate.** Every sentence must be traceable to the change plan. But do merge and sequence sentences from multiple SOWs into coherent paragraphs.

<required>
**On activation:**
1. Use `manage_todo_list` to plan chapter writing steps — mark in-progress before starting, completed immediately after finishing.
2. Load the merged change plan and identify target baseline chapters.
3. Apply SOW change insertions to each chapter, producing sections-new/ files.
4. Run content gates to verify no requirement language or project metadata leaked into output.
</required>
