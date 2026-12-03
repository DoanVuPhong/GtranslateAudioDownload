"""
compute_markdown_diff.py
------------------------
Compares baseline vs modified chapter markdown files and produces
a structured chapter-diffs.json for use by apply_diff_to_docx.py.

Usage:
    python compute_markdown_diff.py \
        --baseline-dir "docs/working/hub-functional-overview/sections/" \
        --modified-dir  "docs/working/hub-functional-overview/sections-new/" \
        --output        "docs/working/hub-functional-overview/chapter-diffs.json" \
        --doc-name      "HUB Functional Overview" \
        --source-version "v5.1" \
        --target-version "v6.0"

Output schema:
    chapter-diffs.json  (matches the format expected by apply_diff_to_docx.py)
"""

import argparse
import difflib
import json
import logging
import re
import sys
from pathlib import Path

logging.basicConfig(level=logging.INFO, format="%(levelname)s  %(message)s")
log = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Markdown parsing helpers
# ---------------------------------------------------------------------------

HEADING_RE = re.compile(r"^(#{1,6})\s+(.*)")
SOW_RE     = re.compile(r"\bSOW[-_]?\d+\b|\bHUBSOW[-_]?\d+\b|\bCHSOW[-_]?\d+\b", re.IGNORECASE)
BULLET_RE  = re.compile(r"^\s*[-*+]\s+(.*)")


def parse_blocks(lines: list[str]) -> list[dict]:
    """
    Parse markdown lines into a flat list of typed blocks:
        {"type": "heading",   "level": 2, "text": "...", "line": N}
        {"type": "paragraph", "text": "...",              "line": N}
        {"type": "bullet",    "text": "...",              "line": N}
        {"type": "blank",                                 "line": N}
    """
    blocks = []
    for i, raw in enumerate(lines):
        line = raw.rstrip("\n")
        m = HEADING_RE.match(line)
        if m:
            blocks.append({"type": "heading", "level": len(m.group(1)),
                            "text": m.group(2).strip(), "line": i})
            continue
        m = BULLET_RE.match(line)
        if m:
            blocks.append({"type": "bullet", "text": m.group(1).strip(), "line": i})
            continue
        if line.strip() == "":
            blocks.append({"type": "blank", "line": i})
            continue
        blocks.append({"type": "paragraph", "text": line.strip(), "line": i})
    return blocks


def blocks_to_lines(blocks: list[dict]) -> list[str]:
    """Round-trip blocks back to raw strings for difflib."""
    out = []
    for b in blocks:
        if b["type"] == "heading":
            out.append("#" * b["level"] + " " + b["text"])
        elif b["type"] == "bullet":
            out.append("- " + b["text"])
        elif b["type"] == "blank":
            out.append("")
        else:
            out.append(b["text"])
    return out


# ---------------------------------------------------------------------------
# SOW attribution
# ---------------------------------------------------------------------------

def extract_sow(lines: list[str]) -> str | None:
    """
    Try to find a SOW reference in the added lines.
    Returns the first match or None.
    """
    for line in lines:
        m = SOW_RE.search(line)
        if m:
            return m.group(0).upper()
    return None


# ---------------------------------------------------------------------------
# Diff logic
# ---------------------------------------------------------------------------

def find_preceding_heading(baseline_blocks: list[dict], insert_line_index: int) -> dict | None:
    """
    Walk backwards from insert_line_index in the baseline block list
    to find the nearest heading above the insertion point.
    """
    for i in range(insert_line_index - 1, -1, -1):
        if baseline_blocks[i]["type"] == "heading":
            return baseline_blocks[i]
    return None


def group_content_blocks(added_lines: list[str]) -> list[dict]:
    """
    Convert a run of added markdown lines into content_blocks
    suitable for the diff JSON schema.
    """
    raw_blocks = parse_blocks(added_lines)
    content_blocks = []
    bullet_buffer: list[str] = []

    def flush_bullets():
        if bullet_buffer:
            content_blocks.append({"block_type": "bullet_list", "items": list(bullet_buffer)})
            bullet_buffer.clear()

    for b in raw_blocks:
        if b["type"] == "blank":
            flush_bullets()
            continue
        if b["type"] == "heading":
            flush_bullets()
            content_blocks.append({"block_type": "heading",
                                    "level": b["level"],
                                    "text": b["text"]})
        elif b["type"] == "bullet":
            bullet_buffer.append(b["text"])
        else:
            flush_bullets()
            content_blocks.append({"block_type": "paragraph", "text": b["text"]})

    flush_bullets()
    return content_blocks


def compute_diff(baseline_path: Path, modified_path: Path, chapter_slug: str) -> dict | None:
    """
    Diff a single chapter pair.  Returns a chapter diff dict or None
    if no differences found.
    """
    baseline_lines = baseline_path.read_text(encoding="utf-8").splitlines(keepends=True)
    modified_lines = modified_path.read_text(encoding="utf-8").splitlines(keepends=True)

    baseline_blocks = parse_blocks([l.rstrip("\n") for l in baseline_lines])
    baseline_repr   = blocks_to_lines(baseline_blocks)

    modified_blocks = parse_blocks([l.rstrip("\n") for l in modified_lines])
    modified_repr   = blocks_to_lines(modified_blocks)

    matcher = difflib.SequenceMatcher(None, baseline_repr, modified_repr, autojunk=False)
    opcodes = matcher.get_opcodes()

    changes: list[dict] = []

    for tag, i1, i2, j1, j2 in opcodes:
        if tag == "equal":
            continue

        added_lines   = modified_repr[j1:j2]
        removed_lines = baseline_repr[i1:i2]

        sow = extract_sow(added_lines) or extract_sow(removed_lines)

        if tag == "insert":
            # Pure insertion — find the heading just above insertion point in baseline
            heading = find_preceding_heading(baseline_blocks, i1)
            content_blocks = group_content_blocks(added_lines)
            if not content_blocks:
                continue
            change = {
                "type": "insert_after",
                "target_heading": heading["text"] if heading else None,
                "target_heading_level": heading["level"] if heading else None,
                "content_blocks": content_blocks,
            }
            if sow:
                change["sow"] = sow
            changes.append(change)

        elif tag == "replace":
            # Single-paragraph replace
            if len(removed_lines) == 1 and len(added_lines) == 1:
                change = {
                    "type": "replace_paragraph",
                    "old_text": removed_lines[0],
                    "new_text": added_lines[0],
                }
                if sow:
                    change["sow"] = sow
                changes.append(change)
            else:
                # Multi-line replace: treat as delete + insert
                if removed_lines:
                    change = {
                        "type": "delete_paragraphs",
                        "texts": removed_lines,
                    }
                    if sow:
                        change["sow"] = sow
                    changes.append(change)
                if added_lines:
                    heading = find_preceding_heading(baseline_blocks, i1)
                    content_blocks = group_content_blocks(added_lines)
                    if content_blocks:
                        change = {
                            "type": "insert_after",
                            "target_heading": heading["text"] if heading else None,
                            "target_heading_level": heading["level"] if heading else None,
                            "content_blocks": content_blocks,
                        }
                        if sow:
                            change["sow"] = sow
                        changes.append(change)

        elif tag == "delete":
            change = {
                "type": "delete_paragraphs",
                "texts": removed_lines,
            }
            if sow:
                change["sow"] = sow
            changes.append(change)

    if not changes:
        return None

    # Derive a human-readable chapter heading from first heading in baseline
    chapter_heading = next(
        (b["text"] for b in baseline_blocks if b["type"] == "heading"),
        chapter_slug
    )

    return {
        "chapter": chapter_slug,
        "chapter_heading": chapter_heading,
        "baseline_file": str(baseline_path),
        "modified_file": str(modified_path),
        "changes": changes,
    }


# ---------------------------------------------------------------------------
# Human-readable summary
# ---------------------------------------------------------------------------

def print_summary(result: dict) -> None:
    print("\n" + "=" * 60)
    print(f"  Diff summary: {result['document']}")
    print(f"  {result['source_version']}  →  {result['target_version']}")
    print("=" * 60)
    for chapter in result["diffs"]:
        print(f"\nChapter: {chapter['chapter_heading']}")
        print("-" * 40)
        for change in chapter["changes"]:
            sow_tag = f"  [{change.get('sow', 'no-SOW')}]"
            if change["type"] == "insert_after":
                heading = change.get("target_heading") or "(start of chapter)"
                n_blocks = len(change["content_blocks"])
                print(f"  INSERT after: \"{heading}\"{sow_tag}")
                for cb in change["content_blocks"]:
                    if cb["block_type"] == "heading":
                        print(f"    + {'#' * cb['level']} {cb['text']}")
                    elif cb["block_type"] == "bullet_list":
                        for item in cb["items"]:
                            print(f"    + - {item}")
                    else:
                        preview = cb["text"][:80] + ("…" if len(cb["text"]) > 80 else "")
                        print(f"    + {preview}")
            elif change["type"] == "replace_paragraph":
                print(f"  REPLACE{sow_tag}")
                old = change["old_text"][:60] + ("…" if len(change["old_text"]) > 60 else "")
                new = change["new_text"][:60] + ("…" if len(change["new_text"]) > 60 else "")
                print(f"    - {old}")
                print(f"    + {new}")
            elif change["type"] == "delete_paragraphs":
                print(f"  DELETE{sow_tag}")
                for t in change["texts"]:
                    preview = t[:70] + ("…" if len(t) > 70 else "")
                    print(f"    - {preview}")
    total_changes = sum(len(d["changes"]) for d in result["diffs"])
    print(f"\n  Chapters affected : {result['chapters_affected']}")
    print(f"  Total changes     : {total_changes}")
    print()


# ---------------------------------------------------------------------------
# CLI entry point
# ---------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(description="Compute markdown diffs between chapter pairs.")
    parser.add_argument("--baseline-dir",    required=True, help="Directory containing baseline chapter .md files")
    parser.add_argument("--modified-dir",    required=True, help="Directory containing modified chapter .md files (suffix -new.md)")
    parser.add_argument("--output",          required=True, help="Output path for chapter-diffs.json")
    parser.add_argument("--doc-name",        default="Unknown Document")
    parser.add_argument("--source-version",  default="vN")
    parser.add_argument("--target-version",  default="vN+1")
    parser.add_argument("--suffix",          default="-new", help="Suffix on modified filenames before .md (default: -new)")
    args = parser.parse_args()

    baseline_dir = Path(args.baseline_dir)
    modified_dir = Path(args.modified_dir)
    output_path  = Path(args.output)

    if not baseline_dir.is_dir():
        log.error(f"Baseline dir not found: {baseline_dir}")
        sys.exit(1)
    if not modified_dir.is_dir():
        log.error(f"Modified dir not found: {modified_dir}")
        sys.exit(1)

    # Match baseline files to their modified counterparts
    baseline_files = sorted(baseline_dir.glob("*.md"))
    if not baseline_files:
        log.error("No .md files found in baseline dir.")
        sys.exit(1)

    diffs = []
    for bf in baseline_files:
        stem = bf.stem  # e.g. "01-product-overview"
        mf = modified_dir / f"{stem}{args.suffix}.md"
        if not mf.exists():
            log.info(f"  No modified file for {bf.name} — skipping")
            continue

        log.info(f"  Diffing {bf.name} vs {mf.name}")
        chapter_diff = compute_diff(bf, mf, stem)
        if chapter_diff:
            diffs.append(chapter_diff)
            log.info(f"    → {len(chapter_diff['changes'])} change(s) found")
        else:
            log.info(f"    → No changes")

    result = {
        "document":          args.doc_name,
        "source_version":    args.source_version,
        "target_version":    args.target_version,
        "chapters_affected": len(diffs),
        "diffs":             diffs,
    }

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    log.info(f"Written: {output_path}")

    print_summary(result)


if __name__ == "__main__":
    main()
