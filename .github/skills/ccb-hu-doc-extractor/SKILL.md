---
name: ccb-hu-doc-extractor
description: "Use when converting a .docx source document into per-chapter baseline markdown files. Triggered during doc-writer baseline preparation or when frozen chapter references are needed for the CCB-HU document pipeline."
---

## When to Use

- When converting a .docx source document into per-chapter baseline markdown
- When preparing frozen chapter references for doc-writer
- When baseline preparation is needed for the CCB-HU document pipeline


# Skill: doc-extractor

## Purpose

Convert a source .docx into per-chapter baseline markdown files.
These baseline files are the frozen reference used by doc-writer (to generate
modified versions) and compute_markdown_diff.py (to compute the diff).

**Baseline files are NEVER edited after creation.**

---

## Trigger

```
"extract UC-006 for editing"
"prepare Allocate CDRs for update"
```

**Prerequisite:** change_plan.json must exist and be confirmed (Gate 1 passed).

---

## Step 1 — Run extract_docx.py

```bash
python .github/scripts/extract_docx.py \
  --input      "specs/tech-docs/Allocate CDRs/UC-006 Allocate CDRs v4.2.docx" \
  --output-dir "specs/working/uc-006-allocate-cdrs/"
```

**Output structure:**
```
specs/working/uc-006-allocate-cdrs/
├── uc-006-allocate-cdrs.md              ← full doc (reference only, never edited)
├── uc-006-allocate-cdrs-index.json      ← heading offsets
├── sections/
│   ├── 01-product-overview.md           ← baseline per chapter (FROZEN)
│   ├── 02-system-overview.md
│   ├── 03-adjustment-processing.md
│   └── ...
├── sections-new/                        ← empty, doc-writer writes here
└── assets/
    ├── image1.png
    └── image2.png
```

---

## Step 2 — Placeholder handling

The extractor emits placeholder comments for content it cannot represent in markdown:

```markdown
<!-- IMAGE: assets/image1.png -->
<!-- TABLE: doc_info -->
<!-- TABLE: issue_history -->
<!-- TABLE: references -->
<!-- TABLE: complex_table_3 -->
```

**Rules:**
- Placeholder lines must never be moved, edited, or deleted
- `doc_info`, `issue_history`, `references` tables are updated by apply_diff_to_docx.py
- Complex data tables are preserved from the original docx (never rebuilt)
- Image placeholders are resolved during apply_diff_to_docx.py run

**Heading detection:**

Heading detection uses **outline level** as the authoritative indicator, not Word 
style names. Any paragraph with an outline level property (0-8) is treated as a 
heading, regardless of style name. This handles both built-in styles (Heading 1-6, 
Title, Appendix) and custom styles (UC main path, UC secondary paths, etc.) 
automatically.

Both `extract_docx.py` and `apply_diff_to_docx.py` use `_get_outline_level_from_para()` 
for consistent heading detection across all documents.

---

## Step 2.5 — Section type classification

After extraction, classify each `###` level heading in the index as one of:

| Type | Criteria |
|------|----------|
| `functional` | Body paragraphs describe system behaviour |
| `references` | Begins with "Refer to the following documents..." or similar pointer language |
| `placeholder` | Contains only "Refer previous document versions" |

Add `"section_type"` to each heading entry in the index JSON:

```json
{ "text": "Discount Bundles", "level": 3, "chapter": "04-discounts", 
  "line": 14, "section_type": "references" }
```

This classification is used by `compute_placement.py` to prevent SOW content 
being placed into references sections.

---

## Step 3 — Report to user

After extraction, show:

```
UC-006 Allocate CDRs — Extracted
──────────────────────────────────
Source    : UC-006 Allocate CDRs v4.2.docx
Chapters  : 12
Paragraphs: 461
Images    : 3  (extracted to assets/)
Tables    : 7  (4 complex → placeholders, 3 simple → markdown)

Chapters:
  01-product-overview.md        (42 paragraphs)
  02-system-overview.md         (38 paragraphs)
  03-adjustment-processing.md   (71 paragraphs)
  ...
```

Do not wait for user confirmation — proceed directly to doc-writer.

---

## Naming convention

Slugify the document name for directory and file names:
- "UC-006 Allocate CDRs" → `uc-006-allocate-cdrs`
- "Interface Agreement — Payment Gateway" → `ia-payment-gateway`

Use lowercase, hyphens only, no spaces or special characters.

<required>
**On activation:**
1. Use `manage_todo_list` to plan extraction steps — mark in-progress before starting, completed immediately after finishing.
2. Identify the target .docx document and determine chapter structure.
3. Convert each chapter to individual baseline markdown files.
4. Validate extracted output against source document structure.
</required>
