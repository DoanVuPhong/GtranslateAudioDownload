"""
verify_output.py
----------------
Verifies that all changes in chapter-diffs.json are present in the output .docx,
with correct OOXML track changes markup.

Run this in a SEPARATE chat from the one that produced the output.

Usage:
    python verify_output.py \
        --output  "specs/tech-docs/Allocate CDRs/UC-006 Allocate CDRs v5.0.docx" \
        --plan    "specs/working/change-plans/UC-006-change-plan.json" \
        --diff    "specs/working/uc-006-allocate-cdrs/chapter-diffs.json"

Requirements:
    pip install python-docx lxml
"""

import argparse
import difflib
import json
import logging
import sys
from pathlib import Path

from docx import Document
from docx.oxml.ns import qn

logging.basicConfig(level=logging.INFO, format="%(levelname)s  %(message)s")
log = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def get_all_paragraphs(doc: Document) -> list[str]:
    """Return list of all paragraph texts in document."""
    return [p.text.strip() for p in doc.paragraphs]


def get_tracked_insertions(doc: Document) -> list[str]:
    """Return texts of all paragraphs that are wrapped in <w:ins> elements."""
    results = []
    for para in doc.paragraphs:
        p_el = para._element
        ins_elements = p_el.findall(".//" + qn("w:ins"))
        if ins_elements:
            # Get text from <w:t> inside <w:ins>
            for ins in ins_elements:
                for t in ins.findall(".//" + qn("w:t")):
                    if t.text:
                        results.append(t.text.strip())
    return results


def get_tracked_deletions(doc: Document) -> list[str]:
    """Return texts of all <w:delText> elements."""
    results = []
    for para in doc.paragraphs:
        for del_t in para._element.findall(".//" + qn("w:delText")):
            if del_t.text:
                results.append(del_t.text.strip())
    return results


def get_track_change_authors(doc: Document) -> set[str]:
    """Return all unique authors on <w:ins> elements."""
    authors = set()
    body = doc.element.body
    for ins in body.iter(qn("w:ins")):
        author = ins.get(qn("w:author"))
        if author:
            authors.add(author)
    return authors


def fuzzy_match(needle: str, haystack: list[str], threshold: float = 0.80) -> tuple[bool, float]:
    """Return (matched, best_ratio) for fuzzy text search."""
    needle = needle.strip().lower()
    best = 0.0
    for candidate in haystack:
        ratio = difflib.SequenceMatcher(None, needle, candidate.strip().lower()).ratio()
        if ratio > best:
            best = ratio
        if best >= threshold:
            return True, best
    return False, best


def count_tables(doc: Document) -> int:
    return len(doc.tables)


def count_images(doc: Document) -> int:
    count = 0
    for rel in doc.part.rels.values():
        if "image" in rel.reltype:
            count += 1
    return count


# ---------------------------------------------------------------------------
# Check runners
# ---------------------------------------------------------------------------

class CheckResult:
    def __init__(self):
        self.passed: list[str] = []
        self.failed: list[str] = []
        self.warnings: list[str] = []

    def ok(self, msg: str):
        self.passed.append(msg)

    def fail(self, msg: str):
        self.failed.append(msg)

    def warn(self, msg: str):
        self.warnings.append(msg)


def run_checks(output_path: Path, plan_path: Path, diff_path: Path) -> CheckResult:
    result = CheckResult()

    log.info(f"Opening output: {output_path}")
    doc = Document(str(output_path))

    diff_data = json.loads(diff_path.read_text(encoding="utf-8"))
    plan_data = json.loads(plan_path.read_text(encoding="utf-8"))

    all_paras    = get_all_paragraphs(doc)
    tracked_ins  = get_tracked_insertions(doc)
    tracked_del  = get_tracked_deletions(doc)
    tc_authors   = get_track_change_authors(doc)
    table_count  = count_tables(doc)
    image_count  = count_images(doc)

    log.info(f"Paragraphs: {len(all_paras)}, Tracked ins: {len(tracked_ins)}, "
             f"Tracked del: {len(tracked_del)}, Tables: {table_count}, Images: {image_count}")

    # -----------------------------------------------------------------------
    # Check track change author
    # -----------------------------------------------------------------------
    expected_author = "SOW Automation"
    if expected_author in tc_authors:
        result.ok(f"Track changes author '{expected_author}' present")
    elif tc_authors:
        result.warn(f"Track changes found but author unexpected: {tc_authors}")
    else:
        result.warn("No track changes found in output (may be expected if no changes were needed)")

    # -----------------------------------------------------------------------
    # Check each change in diff
    # -----------------------------------------------------------------------
    for chapter in diff_data.get("diffs", []):
        for change in chapter.get("changes", []):
            ctype = change.get("type")
            sow   = change.get("sow", "unknown")
            chapter_name = chapter.get("chapter_heading", "")

            if ctype == "insert_after":
                # Check each content block is present
                for block in change.get("content_blocks", []):
                    btype = block.get("block_type")

                    if btype == "paragraph":
                        text = block.get("text", "")
                        present, ratio = fuzzy_match(text, all_paras)
                        tracked, _ = fuzzy_match(text, tracked_ins)

                        if present and tracked:
                            result.ok(f"[{sow}] INSERT paragraph present+tracked "
                                      f"({ratio:.0%}): '{text[:50]}'")
                        elif present and not tracked:
                            result.fail(f"[{sow}] INSERT paragraph present but NOT tracked: "
                                        f"'{text[:50]}'")
                        else:
                            result.fail(f"[{sow}] INSERT paragraph NOT found "
                                        f"(best match {ratio:.0%}): '{text[:50]}'")

                    elif btype == "heading":
                        text = block.get("text", "")
                        present, ratio = fuzzy_match(text, all_paras)
                        if present:
                            result.ok(f"[{sow}] INSERT heading present ({ratio:.0%}): '{text}'")
                        else:
                            result.fail(f"[{sow}] INSERT heading NOT found: '{text}'")

                    elif btype == "bullet_list":
                        for item in block.get("items", []):
                            present, ratio = fuzzy_match(item, all_paras)
                            if present:
                                result.ok(f"[{sow}] INSERT bullet present: '{item[:40]}'")
                            else:
                                result.fail(f"[{sow}] INSERT bullet NOT found: '{item[:40]}'")

            elif ctype == "replace_paragraph":
                old_text = change.get("old_text", "")
                new_text = change.get("new_text", "")

                # Old text should be in tracked deletions
                old_deleted, ratio_del = fuzzy_match(old_text, tracked_del)
                # New text should be in document
                new_present, ratio_new = fuzzy_match(new_text, all_paras)

                if new_present and old_deleted:
                    result.ok(f"[{sow}] REPLACE tracked correctly: '{old_text[:40]}' → '{new_text[:40]}'")
                elif new_present and not old_deleted:
                    result.warn(f"[{sow}] REPLACE new text present but old text not in tracked deletions: "
                                f"'{old_text[:40]}'")
                elif not new_present:
                    result.fail(f"[{sow}] REPLACE new text NOT found ({ratio_new:.0%}): '{new_text[:40]}'")

            elif ctype == "delete_paragraphs":
                for text in change.get("texts", []):
                    deleted, ratio = fuzzy_match(text, tracked_del)
                    still_present, _ = fuzzy_match(text, all_paras)

                    if deleted:
                        result.ok(f"[{sow}] DELETE tracked: '{text[:50]}'")
                    elif not still_present:
                        result.ok(f"[{sow}] DELETE paragraph removed (not tracked): '{text[:50]}'")
                    else:
                        result.fail(f"[{sow}] DELETE paragraph still present and not tracked: '{text[:50]}'")

    # -----------------------------------------------------------------------
    # Structural checks (we can only check against original if provided,
    # so just report current counts as reference)
    # -----------------------------------------------------------------------
    result.ok(f"Tables in output: {table_count}")
    result.ok(f"Images in output: {image_count}")

    return result


# ---------------------------------------------------------------------------
# Report rendering
# ---------------------------------------------------------------------------

def print_report(result: CheckResult, output_path: Path, plan_path: Path, diff_path: Path) -> bool:
    total  = len(result.passed) + len(result.failed)
    passed = len(result.passed)
    failed = len(result.failed)
    warned = len(result.warnings)

    print(f"\n{'='*60}")
    print(f"  Verification Report")
    print(f"  Output : {output_path.name}")
    print(f"  Plan   : {plan_path.name}")
    print(f"  Diff   : {diff_path.name}")
    print(f"{'='*60}")
    print(f"  Checks : {total} total — {passed} passed, {failed} failed, {warned} warnings")
    print()

    for msg in result.passed:
        print(f"  ✓ {msg}")

    for msg in result.warnings:
        print(f"  ⚠  {msg}")

    for msg in result.failed:
        print(f"  ✗ {msg}")

    print()
    if failed == 0:
        print(f"  RESULT: PASS — ready for review branch PR")
    else:
        print(f"  RESULT: FAIL — {failed} check(s) require attention")
        print()
        print("  Recommended action:")
        print("  Re-open the writing chat and re-run doc-finaliser for the failed changes only.")
        print("  Do not re-run the full pipeline — only failed changes need remediation.")

    print(f"{'='*60}\n")
    return failed == 0


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(description="Verify output .docx against change plan.")
    parser.add_argument("--output", required=True, help="Path to output .docx")
    parser.add_argument("--plan",   required=True, help="Path to change-plan.json")
    parser.add_argument("--diff",   required=True, help="Path to chapter-diffs.json")
    args = parser.parse_args()

    output_path = Path(args.output)
    plan_path   = Path(args.plan)
    diff_path   = Path(args.diff)

    for p in [output_path, plan_path, diff_path]:
        if not p.exists():
            log.error(f"File not found: {p}")
            sys.exit(1)

    result = run_checks(output_path, plan_path, diff_path)
    passed = print_report(result, output_path, plan_path, diff_path)
    sys.exit(0 if passed else 1)


if __name__ == "__main__":
    main()
