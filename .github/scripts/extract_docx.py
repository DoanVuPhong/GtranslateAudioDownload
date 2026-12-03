"""
extract_docx.py
---------------
Extracts a .docx file into per-chapter baseline markdown files.
Images are extracted to an assets/ directory.
Complex tables and metadata tables become placeholder comments.

Usage:
    python extract_docx.py \
        --input      "specs/tech-docs/Allocate CDRs/UC-006 Allocate CDRs v4.2.docx" \
        --output-dir "specs/working/uc-006-allocate-cdrs/"

Output:
    specs/working/uc-006-allocate-cdrs/
    ├── uc-006-allocate-cdrs.md              (full doc, reference only)
    ├── uc-006-allocate-cdrs-index.json      (heading offsets)
    ├── sections/
    │   ├── 01-product-overview.md
    │   └── ...
    ├── sections-new/                        (empty, for doc-writer)
    └── assets/
        └── image1.png

Requirements:
    pip install python-docx lxml Pillow
"""

import argparse
import json
import logging
import re
import sys
from pathlib import Path

from docx import Document
from docx.oxml.ns import qn

logging.basicConfig(level=logging.INFO, format="%(levelname)s  %(message)s")
log = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Metadata table identification
# ---------------------------------------------------------------------------

METADATA_TABLE_MARKERS = [
    "document information",
    "issue history",
    "date",          # issue history alt first cell
    "reference id",
    "references",
    "revision history",
    "document control",
    "approvals",
]

COMPLEX_CELL_THRESHOLD = 3  # tables with >N merged cells treated as complex


def is_metadata_table(table) -> tuple[bool, str]:
    """Return (True, table_id) if this is a known metadata table."""
    try:
        first_cell_text = table.cell(0, 0).text.strip().lower()
    except Exception:
        return False, ""

    for marker in METADATA_TABLE_MARKERS:
        if marker in first_cell_text:
            slug = first_cell_text.replace(" ", "_").replace("/", "_")[:30]
            return True, slug

    return False, ""


def is_complex_table(table) -> bool:
    """Detect tables with merged cells (gridSpan or vMerge elements)."""
    xml = table._element.xml
    return xml.count("gridSpan") + xml.count("vMerge") > COMPLEX_CELL_THRESHOLD


def table_to_markdown(table) -> str:
    """Convert a simple table to markdown pipe format."""
    rows = []
    for i, row in enumerate(table.rows):
        cells = [cell.text.strip().replace("\n", " ") for cell in row.cells]
        rows.append("| " + " | ".join(cells) + " |")
        if i == 0:
            rows.append("|" + "|".join(["---"] * len(cells)) + "|")
    return "\n".join(rows)


# ---------------------------------------------------------------------------
# Image extraction
# ---------------------------------------------------------------------------

def extract_images(doc: Document, assets_dir: Path) -> dict[str, str]:
    """Extract all images from doc relationships. Returns {rId: filename}."""
    assets_dir.mkdir(parents=True, exist_ok=True)
    image_map = {}
    counter = 1

    for rel in doc.part.rels.values():
        if "image" in rel.reltype:
            try:
                img_data = rel.target_part.blob
                ext = rel.target_part.content_type.split("/")[-1]
                if ext == "jpeg":
                    ext = "jpg"
                filename = f"image{counter}.{ext}"
                out_path = assets_dir / filename
                out_path.write_bytes(img_data)
                image_map[rel.rId] = filename
                counter += 1
            except Exception as e:
                log.warning(f"  Could not extract image {rel.rId}: {e}")

    return image_map


def get_inline_image_rid(para) -> str | None:
    """Return the rId of an inline image in a paragraph, or None."""
    for drawing in para._element.findall(".//" + qn("a:blip"), para._element.nsmap):
        return drawing.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed")
    # Fallback: look for blipFill
    for blip in para._element.iter(qn("a:blip")):
        rId = blip.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed")
        if rId:
            return rId
    return None


# ---------------------------------------------------------------------------
# Paragraph conversion
# ---------------------------------------------------------------------------

def para_to_markdown(para, image_map: dict) -> str | None:
    """Convert a single paragraph to markdown. Returns None to skip."""
    style_name = para.style.name.lower() if para.style else ""
    text = para.text.strip()

    # Headings
    for level in range(1, 7):
        if f"heading {level}" in style_name:
            if text:
                return f"{'#' * level} {text}"
            return None

    # Inline image
    rid = get_inline_image_rid(para)
    if rid and rid in image_map:
        return f"<!-- IMAGE: assets/{image_map[rid]} -->"

    # Empty paragraph
    if not text:
        return ""

    # List bullet / list paragraph
    if "list" in style_name or para._element.find(qn("w:numPr")) is not None:
        return f"- {text}"

    # Code / preformatted
    if "code" in style_name or "mono" in style_name:
        return f"`{text}`"

    # Normal paragraph
    return text


# ---------------------------------------------------------------------------
# Chapter splitting
# ---------------------------------------------------------------------------

def split_into_chapters(lines: list[str]) -> list[dict]:
    """
    Split full markdown into chapters at top-level headings (# ...).
    Returns list of {heading, slug, lines}.
    """
    chapters = []
    current_heading = "preamble"
    current_lines = []

    for line in lines:
        if line.startswith("# ") and not line.startswith("## "):
            if current_lines:
                chapters.append({
                    "heading": current_heading,
                    "lines": current_lines
                })
            current_heading = line[2:].strip()
            current_lines = [line]
        else:
            current_lines.append(line)

    if current_lines:
        chapters.append({
            "heading": current_heading,
            "lines": current_lines
        })

    return chapters


def slugify(text: str) -> str:
    text = text.lower().strip()
    text = re.sub(r"[^a-z0-9\s-]", "", text)
    text = re.sub(r"[\s]+", "-", text)
    return text[:60]


# ---------------------------------------------------------------------------
# Index building
# ---------------------------------------------------------------------------

def build_index(chapters: list[dict]) -> dict:
    """Build heading index across all chapters."""
    index = {"headings": []}
    line_offset = 0

    for chapter in chapters:
        for i, line in enumerate(chapter["lines"]):
            m = re.match(r"^(#{1,6})\s+(.*)", line)
            if m:
                index["headings"].append({
                    "text":    m.group(2).strip(),
                    "level":   len(m.group(1)),
                    "chapter": chapter.get("slug", ""),
                    "line":    i,
                })
        line_offset += len(chapter["lines"])

    return index


# ---------------------------------------------------------------------------
# Main extraction
# ---------------------------------------------------------------------------

def extract(input_path: Path, output_dir: Path) -> None:
    log.info(f"Opening: {input_path}")
    doc = Document(str(input_path))

    assets_dir   = output_dir / "assets"
    sections_dir = output_dir / "sections"
    sections_new = output_dir / "sections-new"
    sections_dir.mkdir(parents=True, exist_ok=True)
    sections_new.mkdir(parents=True, exist_ok=True)

    # Extract images
    log.info("Extracting images...")
    image_map = extract_images(doc, assets_dir)
    log.info(f"  {len(image_map)} image(s) extracted")

    # Convert body elements to markdown lines
    lines = []
    table_counter = 0
    para_count = 0
    table_count = 0
    complex_count = 0

    body = doc.element.body
    child_idx = 0

    for child in body:
        tag = child.tag.split("}")[-1] if "}" in child.tag else child.tag

        if tag == "p":
            # Paragraph
            from docx.text.paragraph import Paragraph
            para = Paragraph(child, doc)
            md = para_to_markdown(para, image_map)
            if md is not None:
                lines.append(md)
            para_count += 1

        elif tag == "tbl":
            # Table
            from docx.table import Table
            table = Table(child, doc)
            table_count += 1

            is_meta, meta_id = is_metadata_table(table)
            if is_meta:
                lines.append(f"<!-- TABLE: {meta_id} -->")
                log.info(f"  Metadata table → placeholder: {meta_id}")
            elif is_complex_table(table):
                complex_count += 1
                placeholder_id = f"complex_table_{complex_count}"
                lines.append(f"<!-- TABLE: {placeholder_id} -->")
                log.info(f"  Complex table → placeholder: {placeholder_id}")
            else:
                md_table = table_to_markdown(table)
                lines.append(md_table)

    log.info(f"Body processed: {para_count} paragraphs, {table_count} tables "
             f"({complex_count} complex)")

    # Write full doc markdown (reference only)
    doc_slug = slugify(input_path.stem)
    full_md_path = output_dir / f"{doc_slug}.md"
    full_md_path.write_text("\n".join(lines), encoding="utf-8")
    log.info(f"Full markdown: {full_md_path}")

    # Split into chapters
    chapters = split_into_chapters(lines)
    log.info(f"Chapters found: {len(chapters)}")

    for i, chapter in enumerate(chapters):
        slug = slugify(chapter["heading"])
        chapter["slug"] = f"{i+1:02d}-{slug}"
        chapter_path = sections_dir / f"{chapter['slug']}.md"
        chapter_path.write_text("\n".join(chapter["lines"]), encoding="utf-8")
        log.info(f"  {chapter_path.name}  ({len(chapter['lines'])} lines)")

    # Write index
    index = build_index(chapters)
    index_path = output_dir / f"{doc_slug}-index.json"
    index_path.write_text(json.dumps(index, indent=2, ensure_ascii=False), encoding="utf-8")
    log.info(f"Index: {index_path}  ({len(index['headings'])} headings)")

    # Summary
    print(f"\n{'='*55}")
    print(f"  Extracted: {input_path.name}")
    print(f"  Chapters : {len(chapters)}")
    print(f"  Paragraphs: {para_count}")
    print(f"  Images   : {len(image_map)}")
    print(f"  Tables   : {table_count} ({complex_count} complex → placeholders)")
    print(f"{'='*55}")
    print(f"\nChapter files:")
    for chapter in chapters:
        n_lines = len([l for l in chapter["lines"] if l.strip()])
        print(f"  {chapter['slug']}.md  ({n_lines} non-empty lines)")
    print()


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract .docx to per-chapter baseline markdown.")
    parser.add_argument("--input",      required=True, help="Path to source .docx")
    parser.add_argument("--output-dir", required=True, help="Output directory")
    args = parser.parse_args()

    input_path = Path(args.input)
    output_dir = Path(args.output_dir)

    if not input_path.exists():
        log.error(f"Input not found: {input_path}")
        sys.exit(1)

    output_dir.mkdir(parents=True, exist_ok=True)
    extract(input_path, output_dir)


if __name__ == "__main__":
    main()
