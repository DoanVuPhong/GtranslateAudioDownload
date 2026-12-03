"""
apply_diff_to_docx.py
---------------------
Applies a chapter-diffs.json (produced by compute_markdown_diff.py)
directly to the original .docx, preserving all tables and formatting.
All insertions are wrapped in proper OOXML <w:ins> track-change markup.

Usage:
    python apply_diff_to_docx.py \
        --original  "docs/ccs/HUB Functional Overview/HUB Functional Overview v5.1.docx" \
        --diff      "docs/working/hub-functional-overview/chapter-diffs.json" \
        --output    "docs/ccs/HUB Functional Overview/HUB Functional Overview v6.0.docx" \
        --author    "SOW Automation" \
        --date      "2026-05-20T00:00:00Z"

Requirements:
    pip install python-docx lxml
"""

import argparse
import copy
import json
import logging
import sys
from datetime import datetime, timezone
from pathlib import Path

from docx import Document
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from lxml import etree

logging.basicConfig(level=logging.INFO, format="%(levelname)s  %(message)s")
log = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# OOXML track-change helpers
# ---------------------------------------------------------------------------

def make_ins_element(author: str, date: str, ins_id: int) -> etree._Element:
    """
    Create a <w:ins> wrapper element for track changes.
    All inserted runs must be children of this element.
    """
    ins = OxmlElement("w:ins")
    ins.set(qn("w:id"),     str(ins_id))
    ins.set(qn("w:author"), author)
    ins.set(qn("w:date"),   date)
    return ins


def make_run(text: str, rpr_element=None) -> etree._Element:
    """
    Create a <w:r> run element using etree.fromstring for reliable serialisation.
    The OxmlElement approach loses text content when elements are inserted
    into the body via body.insert() in some python-docx versions.
    """
    safe_text = (text
                 .replace("&", "&amp;")
                 .replace("<", "&lt;")
                 .replace(">", "&gt;")
                 .replace('"', "&quot;"))
    space_attr = ' xml:space="preserve"' if (text.startswith(" ") or text.endswith(" ")) else ""
    xml_str = (
        f'<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
        f' xmlns:xml="http://www.w3.org/XML/1998/namespace">'
        f'<w:t{space_attr}>{safe_text}</w:t>'
        f'</w:r>'
    )
    return etree.fromstring(xml_str)


def make_paragraph(text: str, style_name: str, author: str, date: str,
                   ins_id: int, doc: Document) -> etree._Element:
    """
    Build a <w:p> element with text content and OOXML track-change markup.

    Uses etree.fromstring() with explicit namespace declarations to avoid the
    OxmlElement serialisation bug where <w:t> text content is lost when the
    element is inserted into the document body via body.insert().

    Structure produced:
        <w:p>
          <w:pPr>
            <w:pStyle w:val="Normal"/>
            <w:rPr>
              <w:ins w:id="10001" w:author="..." w:date="..."/>
            </w:rPr>
          </w:pPr>
          <w:ins w:id="1" w:author="..." w:date="...">
            <w:r>
              <w:t xml:space="preserve">actual text</w:t>
            </w:r>
          </w:ins>
        </w:p>
    """
    style_id = _resolve_style_id(doc, style_name)
    safe_text = (text
                 .replace("&", "&amp;")
                 .replace("<", "&lt;")
                 .replace(">", "&gt;")
                 .replace('"', "&quot;"))
    space_attr = ' xml:space="preserve"' if (text.startswith(" ") or text.endswith(" ")) else ""

    xml_str = (
        f'<w:p xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
        f' xmlns:xml="http://www.w3.org/XML/1998/namespace">'
        f'<w:pPr>'
        f'<w:pStyle w:val="{style_id}"/>'
        f'<w:rPr>'
        f'<w:ins w:id="{ins_id + 10000}" w:author="{author}" w:date="{date}"/>'
        f'</w:rPr>'
        f'</w:pPr>'
        f'<w:ins w:id="{ins_id}" w:author="{author}" w:date="{date}">'
        f'<w:r>'
        f'<w:t{space_attr}>{safe_text}</w:t>'
        f'</w:r>'
        f'</w:ins>'
        f'</w:p>'
    )
    return etree.fromstring(xml_str)


def _resolve_style_id(doc: Document, style_name: str) -> str:
    """
    Map a friendly style name (e.g. 'Heading 2', 'List Bullet')
    to the Word styleId used in the document.
    Falls back to 'Normal' if not found.
    """
    # Build a lookup from name -> styleId
    styles_part = doc.part.styles
    for style in styles_part.element.findall(qn("w:style")):
        name_el = style.find(qn("w:name"))
        if name_el is not None:
            val = name_el.get(qn("w:val"), "")
            if val.lower() == style_name.lower():
                return style.get(qn("w:styleId"), style_name.replace(" ", ""))
    # Common fallback mappings
    fallbacks = {
        "heading 1": "Heading1",
        "heading 2": "Heading2",
        "heading 3": "Heading3",
        "heading 4": "Heading4",
        "list bullet": "ListBullet",
        "normal": "Normal",
    }
    return fallbacks.get(style_name.lower(), "Normal")


# ---------------------------------------------------------------------------
# Document navigation
# ---------------------------------------------------------------------------

def find_heading_index(doc: Document, heading_text: str) -> int | None:
    """
    Find the index of a paragraph whose style starts with 'Heading'
    and whose text matches heading_text (case-insensitive strip).
    Returns paragraph index or None.
    """
    target = heading_text.strip().lower()
    for i, para in enumerate(doc.paragraphs):
        if para.style.name.lower().startswith("heading"):
            if para.text.strip().lower() == target:
                return i
    return None


def find_paragraph_index(doc: Document, text: str, threshold: float = 0.75) -> int | None:
    """
    Find a paragraph whose text fuzzy-matches the given text.
    Uses SequenceMatcher with a configurable threshold.
    Returns paragraph index or None.
    """
    import difflib
    target = text.strip().lower()
    best_ratio = 0.0
    best_idx = None
    for i, para in enumerate(doc.paragraphs):
        ratio = difflib.SequenceMatcher(None, para.text.strip().lower(), target).ratio()
        if ratio > best_ratio:
            best_ratio = ratio
            best_idx = i
    if best_ratio >= threshold:
        return best_idx
    return None


# ---------------------------------------------------------------------------
# Insertion engine
# ---------------------------------------------------------------------------

def insert_paragraph_after_index(doc: Document, ref_index: int,
                                  p_element: etree._Element) -> None:
    """
    Insert p_element into doc.paragraphs immediately after ref_index.
    Uses lxml addnext on the underlying XML element.
    Works on paragraph refs — not index-stable after multiple inserts,
    so callers must re-fetch by element reference, not by index.
    """
    ref_para = doc.paragraphs[ref_index]
    ref_para._element.addnext(p_element)


def apply_insert_after(doc: Document, change: dict, author: str, date: str,
                        ins_id_counter: list) -> int:
    """
    Apply an insert_after change.  Returns number of paragraphs inserted.

    Insertion strategy:
    - Find the target heading element in the document body
    - Insert all content blocks sequentially using addnext chaining
    - CRITICAL: after each addnext, verify the new element's parent is the
      document body (not a nested element) before using it as the next anchor
    - For multiple insert_after calls targeting the same heading (multiple CRs),
      find the LAST paragraph before the next same-or-higher heading to anchor
      the second batch — this prevents second batch from inserting before first batch

    ins_id_counter is a mutable list[int] used as a shared counter.
    """
    target_heading = change.get("target_heading")
    content_blocks = change.get("content_blocks", [])

    if not content_blocks:
        return 0

    body = doc.element.body

    if target_heading:
        ref_index = find_heading_index(doc, target_heading)
        if ref_index is None:
            log.warning(f"    Heading not found: '{target_heading}' — skipping insert")
            return 0

        # Find the LAST paragraph before the next same-or-higher-level heading.
        # This ensures that if a previous CR already inserted content after this
        # heading, we anchor AFTER that content, not back at the heading itself.
        target_heading_level = _get_heading_level(doc.paragraphs[ref_index])
        anchor_index = ref_index

        for i in range(ref_index + 1, len(doc.paragraphs)):
            para = doc.paragraphs[i]
            if para.style.name.lower().startswith("heading"):
                level = _get_heading_level(para)
                if level <= target_heading_level:
                    # Hit next heading at same or higher level — stop before it
                    break
            anchor_index = i

        current_ref_element = doc.paragraphs[anchor_index]._element
        log.debug(f"    Anchor: paragraph {anchor_index} "
                  f"(heading at {ref_index}, last para before next heading at {anchor_index})")
    else:
        # Insert at very start of body
        current_ref_element = doc.paragraphs[0]._element if doc.paragraphs else None
        if current_ref_element is None:
            log.warning("    Document has no paragraphs — cannot insert")
            return 0

    inserted = 0

    for block in content_blocks:
        btype = block.get("block_type")

        if btype == "paragraph":
            ins_id_counter[0] += 1
            p_el = make_paragraph(block["text"], "Normal", author, date,
                                   ins_id_counter[0], doc)
            _insert_after_body_element(body, current_ref_element, p_el)
            current_ref_element = p_el
            inserted += 1

        elif btype == "heading":
            level = block.get("level", 2)
            ins_id_counter[0] += 1
            p_el = make_paragraph(block["text"], f"Heading {level}", author, date,
                                   ins_id_counter[0], doc)
            _insert_after_body_element(body, current_ref_element, p_el)
            current_ref_element = p_el
            inserted += 1

        elif btype == "bullet_list":
            for item in block.get("items", []):
                ins_id_counter[0] += 1
                p_el = make_paragraph(item, "List Bullet", author, date,
                                       ins_id_counter[0], doc)
                _insert_after_body_element(body, current_ref_element, p_el)
                current_ref_element = p_el
                inserted += 1

    return inserted


def _get_heading_level(para) -> int:
    """Return the numeric heading level of a paragraph (1-6), or 999 if not a heading."""
    name = para.style.name.lower()
    if name.startswith("heading"):
        try:
            return int(name.split()[-1])
        except (ValueError, IndexError):
            pass
    return 999


def _insert_after_body_element(body, ref_element, new_element) -> None:
    """
    Insert new_element immediately after ref_element in the document body.

    Uses body.insert() with an index lookup rather than addnext, which ensures
    the new element is always inserted as a direct child of the body — never
    accidentally nested inside a table cell or other container that ref_element
    might be part of.
    """
    # Walk up from ref_element to find its direct body-level ancestor
    body_level_ref = ref_element
    while body_level_ref is not None and body_level_ref.getparent() is not body:
        body_level_ref = body_level_ref.getparent()

    if body_level_ref is None or body_level_ref.getparent() is not body:
        # Fallback: just use addnext on whatever we have
        log.warning("    Could not find body-level anchor — using addnext fallback")
        ref_element.addnext(new_element)
        return

    # Find the index of body_level_ref in body's children
    children = list(body)
    try:
        idx = children.index(body_level_ref)
        body.insert(idx + 1, new_element)
    except ValueError:
        # Fallback
        log.warning("    Anchor not found in body children — using addnext fallback")
        body_level_ref.addnext(new_element)


def apply_replace_paragraph(doc: Document, change: dict, author: str, date: str,
                              ins_id_counter: list) -> bool:
    """
    Apply a replace_paragraph change using track changes:
    - Wrap old run text in <w:del><w:delText>
    - Wrap new run text in <w:ins><w:t>
    Returns True if paragraph was found and replaced.
    """
    old_text = change.get("old_text", "")
    new_text = change.get("new_text", "")

    para_index = find_paragraph_index(doc, old_text)
    if para_index is None:
        log.warning(f"    Paragraph not found for replace: '{old_text[:60]}…'")
        return False

    para = doc.paragraphs[para_index]
    p_el = para._element

    # Remove existing runs from the paragraph (keep pPr)
    for r in p_el.findall(qn("w:r")):
        p_el.remove(r)
    for existing_ins in p_el.findall(qn("w:ins")):
        p_el.remove(existing_ins)
    for existing_del in p_el.findall(qn("w:del")):
        p_el.remove(existing_del)

    W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    XML = "http://www.w3.org/XML/1998/namespace"

    def safe(t):
        return t.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;").replace('"',"&quot;")

    # Build <w:del> for old text using fromstring
    ins_id_counter[0] += 1
    del_xml = (
        f'<w:del xmlns:w="{W}" xmlns:xml="{XML}"'
        f' w:id="{ins_id_counter[0]}" w:author="{author}" w:date="{date}">'
        f'<w:r><w:delText xml:space="preserve">{safe(old_text)}</w:delText></w:r>'
        f'</w:del>'
    )
    p_el.append(etree.fromstring(del_xml))

    # Build <w:ins> for new text using fromstring
    ins_id_counter[0] += 1
    space_attr = ' xml:space="preserve"' if (new_text.startswith(" ") or new_text.endswith(" ")) else ""
    ins_xml = (
        f'<w:ins xmlns:w="{W}" xmlns:xml="{XML}"'
        f' w:id="{ins_id_counter[0]}" w:author="{author}" w:date="{date}">'
        f'<w:r><w:t{space_attr}>{safe(new_text)}</w:t></w:r>'
        f'</w:ins>'
    )
    p_el.append(etree.fromstring(ins_xml))

    return True


def apply_delete_paragraphs(doc: Document, change: dict, author: str, date: str,
                              ins_id_counter: list) -> int:
    """
    Mark paragraphs for deletion using track changes.
    Wraps existing run text in <w:del><w:delText>.
    Returns number of paragraphs marked.
    """
    W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    XML = "http://www.w3.org/XML/1998/namespace"

    def safe(t):
        return t.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;").replace('"',"&quot;")

    deleted = 0
    for text in change.get("texts", []):
        para_index = find_paragraph_index(doc, text)
        if para_index is None:
            log.warning(f"    Paragraph not found for delete: '{text[:60]}'")
            continue

        para = doc.paragraphs[para_index]
        p_el = para._element

        # Collect existing run texts
        existing_runs = p_el.findall(qn("w:r"))
        all_text = "".join(
            (r.find(qn("w:t")).text or "") for r in existing_runs
            if r.find(qn("w:t")) is not None
        )

        # Remove existing runs
        for r in existing_runs:
            p_el.remove(r)

        # Wrap in <w:del> using fromstring
        ins_id_counter[0] += 1
        content = safe(all_text or text)
        del_xml = (
            f'<w:del xmlns:w="{W}" xmlns:xml="{XML}"'
            f' w:id="{ins_id_counter[0]}" w:author="{author}" w:date="{date}">'
            f'<w:r><w:delText xml:space="preserve">{content}</w:delText></w:r>'
            f'</w:del>'
        )
        p_el.append(etree.fromstring(del_xml))
        deleted += 1

    return deleted


# ---------------------------------------------------------------------------
# Main apply function
# ---------------------------------------------------------------------------

def apply_diff(original_path: Path, diff_path: Path, output_path: Path,
               author: str, date: str) -> None:

    log.info(f"Opening: {original_path}")
    doc = Document(str(original_path))

    diff_data = json.loads(diff_path.read_text(encoding="utf-8"))
    log.info(f"Diff: {diff_data['document']} "
             f"{diff_data['source_version']} → {diff_data['target_version']}")
    log.info(f"Chapters affected: {diff_data['chapters_affected']}")

    ins_id_counter = [1]  # Mutable counter passed by reference
    total_insertions  = 0
    total_replacements = 0
    total_deletions   = 0
    errors            = []

    for chapter in diff_data.get("diffs", []):
        log.info(f"  Chapter: {chapter['chapter_heading']}")

        for change in chapter.get("changes", []):
            ctype = change.get("type")
            sow   = change.get("sow", "")
            sow_tag = f" [{sow}]" if sow else ""

            if ctype == "insert_after":
                heading = change.get("target_heading") or "(start)"
                n = apply_insert_after(doc, change, author, date, ins_id_counter)
                log.info(f"    INSERT after '{heading}'{sow_tag} → {n} paragraph(s)")
                total_insertions += n

            elif ctype == "replace_paragraph":
                ok = apply_replace_paragraph(doc, change, author, date, ins_id_counter)
                if ok:
                    log.info(f"    REPLACE{sow_tag} → ok")
                    total_replacements += 1
                else:
                    errors.append(f"REPLACE not found: {change.get('old_text', '')[:60]}")

            elif ctype == "delete_paragraphs":
                n = apply_delete_paragraphs(doc, change, author, date, ins_id_counter)
                log.info(f"    DELETE{sow_tag} → {n} paragraph(s) marked")
                total_deletions += n

            else:
                log.warning(f"    Unknown change type: {ctype} — skipping")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(output_path))

    print("\n" + "=" * 60)
    print(f"  Output : {output_path}")
    print(f"  Paragraphs inserted  : {total_insertions}")
    print(f"  Paragraphs replaced  : {total_replacements}")
    print(f"  Paragraphs deleted   : {total_deletions}")
    print(f"  Track changes author : {author}")
    print(f"  Track changes date   : {date}")
    if errors:
        print(f"\n  WARNINGS ({len(errors)}):")
        for e in errors:
            print(f"    ⚠  {e}")
    print("=" * 60)
    print()


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(
        description="Apply chapter-diffs.json to original .docx with OOXML track changes."
    )
    parser.add_argument("--original", required=True,
                        help="Path to original .docx (input, not modified)")
    parser.add_argument("--diff",     required=True,
                        help="Path to chapter-diffs.json")
    parser.add_argument("--output",   required=True,
                        help="Path for output .docx")
    parser.add_argument("--author",   default="SOW Automation",
                        help="Author name for track changes (default: SOW Automation)")
    parser.add_argument("--date",     default=None,
                        help="ISO date string for track changes (default: now)")
    args = parser.parse_args()

    date = args.date or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    original_path = Path(args.original)
    diff_path     = Path(args.diff)
    output_path   = Path(args.output)

    if not original_path.exists():
        log.error(f"Original docx not found: {original_path}")
        sys.exit(1)
    if not diff_path.exists():
        log.error(f"Diff file not found: {diff_path}")
        sys.exit(1)

    apply_diff(original_path, diff_path, output_path, args.author, date)


if __name__ == "__main__":
    main()
