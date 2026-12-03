"""
compute_placement.py
--------------------
Deterministic placement algorithm for SOW content into document sections.

Given:
  - A doc index (from extract_docx.py) listing all headings and their levels
  - A SOW content inventory listing SOW titles, summaries, and content blocks
  - An optional taxonomy file of keyword→heading overrides

Produces:
  - A revised change plan JSON with correct target_heading for every SOW
  - Each SOW placed exactly ONCE in the most relevant ### heading
  - SOWs with no match flagged as needs_new_section: true

Usage:
    python compute_placement.py \
        --index    "docs/working/hub-functional-overview/hub-functional-overview-index.json" \
        --sows     "docs/working/change-plans/sow-content-inventory.json" \
        --plan     "docs/working/change-plans/hub-functional-overview-change-plan-v6.0-s3-enhanced.json" \
        --taxonomy "docs/working/hub-functional-overview/placement-taxonomy.json" \
        --output   "docs/working/change-plans/hub-functional-overview-change-plan-placed.json" \
        --report   "docs/working/hub-functional-overview/placement-report.md"

Reusable across all documents — only --index and --sows inputs change per doc.

Requirements:
    pip install python-docx  (no extra deps — stdlib only)
"""

import argparse
import json
import logging
import re
import sys
from collections import defaultdict
from pathlib import Path

logging.basicConfig(level=logging.INFO, format="%(levelname)s  %(message)s")
log = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Text normalisation
# ---------------------------------------------------------------------------

STOP_WORDS = {
    "a", "an", "the", "and", "or", "of", "to", "in", "for", "with",
    "is", "are", "was", "were", "be", "been", "being", "have", "has",
    "had", "do", "does", "did", "will", "would", "could", "should",
    "may", "might", "can", "this", "that", "these", "those", "it",
    "its", "by", "from", "at", "on", "as", "into", "through", "during",
    "new", "add", "adds", "added", "update", "updates", "updated",
    "change", "changes", "changed", "phase", "hub", "tesco", "mobile",
    "tm", "sow", "chsow", "hubsow", "functionality", "function",
    "support", "supports", "allow", "allows", "enable", "enables",
}


def tokenise(text: str) -> list[str]:
    """Lowercase, strip punctuation, remove stop words."""
    tokens = re.findall(r"[a-z][a-z0-9]*", text.lower())
    return [t for t in tokens if t not in STOP_WORDS and len(t) > 2]


def token_set(text: str) -> set[str]:
    return set(tokenise(text))


# ---------------------------------------------------------------------------
# Heading extraction
# ---------------------------------------------------------------------------

def extract_headings(index: dict) -> list[dict]:
    """
    Extract headings from doc index.
    Returns list of {text, level, chapter} sorted by document order.
    Only includes level 2 (##) and level 3 (###) headings.
    Level 2 = chapter anchors, level 3 = insertion targets.
    """
    headings = []
    for h in index.get("headings", []):
        level = h.get("level", 0)
        if level in (2, 3):
            headings.append({
                "text":    h["text"],
                "level":   level,
                "chapter": h.get("chapter", ""),
                "tokens":  token_set(h["text"]),
            })
    return headings


def get_chapter_headings(headings: list[dict]) -> list[dict]:
    """Return only level-2 headings (chapter anchors)."""
    return [h for h in headings if h["level"] == 2]


def get_section_headings(headings: list[dict]) -> list[dict]:
    """Return only level-3 headings (insertion targets)."""
    return [h for h in headings if h["level"] == 3]


def get_placeable_section_headings(headings: list[dict]) -> list[dict]:
    """
    Return only level-3 headings that are valid insertion targets.
    Excludes references sections (those beginning with 'Refer to the following documents').
    Requires section_type field from doc-extractor index.
    """
    return [
        h for h in headings
        if h["level"] == 3
        and h.get("section_type", "functional") != "references"
    ]


def get_chapter_for_heading(heading: dict, all_headings: list[dict]) -> str:
    """
    Find the level-2 chapter heading that contains a given level-3 heading.
    Walks backwards through the heading list.
    """
    idx = next((i for i, h in enumerate(all_headings) if h["text"] == heading["text"]), None)
    if idx is None:
        return ""
    for i in range(idx - 1, -1, -1):
        if all_headings[i]["level"] == 2:
            return all_headings[i]["text"]
    return ""


# ---------------------------------------------------------------------------
# Scoring
# ---------------------------------------------------------------------------

def score_sow_against_heading(sow_tokens: set, heading: dict,
                               chapter_tokens: set) -> float:
    """
    Score a SOW against a target heading.

    Scoring components:
    - Heading token overlap: tokens in SOW that appear in heading text (weight 3)
    - Chapter token overlap: tokens in SOW that appear in chapter heading (weight 1)
    - Normalised by SOW token count to avoid length bias

    Returns float score (higher = better match).
    """
    if not sow_tokens:
        return 0.0

    heading_overlap  = len(sow_tokens & heading["tokens"])
    chapter_overlap  = len(sow_tokens & chapter_tokens)

    raw_score = (heading_overlap * 3) + (chapter_overlap * 1)

    # Normalise by number of SOW tokens (prevents longer SOWs dominating)
    normalised = raw_score / max(len(sow_tokens), 1)

    return normalised


def build_sow_token_set(sow: dict) -> set[str]:
    """
    Build a combined token set from SOW title + summary + content block texts.
    Used for scoring against headings.
    """
    parts = []
    parts.append(sow.get("title", ""))
    parts.append(sow.get("summary", ""))
    parts.append(sow.get("description", ""))

    # Extract text from content_blocks if present
    for block in sow.get("content_blocks", []):
        if block.get("block_type") == "paragraph":
            parts.append(block.get("text", ""))
        elif block.get("block_type") == "heading":
            parts.append(block.get("text", ""))
        elif block.get("block_type") == "bullet_list":
            parts.extend(block.get("items", []))

    # Also check nested changes array
    for change in sow.get("changes", []):
        parts.append(change.get("heading", ""))
        for block in change.get("content_blocks", []):
            if isinstance(block, dict):
                parts.append(block.get("text", ""))

    return token_set(" ".join(parts))


# ---------------------------------------------------------------------------
# Taxonomy override
# ---------------------------------------------------------------------------

def load_taxonomy(taxonomy_path: Path | None) -> dict[str, str]:
    """
    Load keyword→heading override taxonomy.

    Format:
    {
      "payment plan": "Payment Allocation",
      "service break": "Payment Allocation",
      "forbearance": "Payment Allocation",
      "dishonour": "Dishonour/Void Payment",
      "write off": "Core Functionality",
      "chargeback": "Dishonour/Void Payment"
    }

    Keys are lowercased keyword phrases. Values are exact heading text from the doc.
    """
    if taxonomy_path is None or not taxonomy_path.exists():
        return {}
    data = json.loads(taxonomy_path.read_text(encoding="utf-8"))
    # Normalise keys to lowercase
    return {k.lower().strip(): v for k, v in data.items()}


def apply_taxonomy(sow: dict, taxonomy: dict[str, str]) -> str | None:
    """
    Check if any taxonomy keyword matches the SOW title or summary.
    Returns the override heading if matched, None otherwise.
    First match wins (order defined by taxonomy dict iteration).
    """
    combined = (
        sow.get("title", "") + " " +
        sow.get("summary", "") + " " +
        sow.get("description", "")
    ).lower()

    for keyword, heading in taxonomy.items():
        if keyword in combined:
            log.debug(f"    Taxonomy match: '{keyword}' → '{heading}'")
            return heading

    return None


# ---------------------------------------------------------------------------
# Suggest new section heading
# ---------------------------------------------------------------------------

def suggest_new_heading(sow: dict) -> str:
    """
    When no existing heading matches, suggest a new ### heading name
    derived from the SOW title.
    Strip SOW IDs, 'TM:', release prefixes.
    """
    title = sow.get("title", sow.get("sow_id", "New Section"))

    # Remove common prefixes
    title = re.sub(r"^(TM:|HUB|TESCO|CHSOW-\d+|HUBSOW-\d+)\s*:?\s*", "", title, flags=re.IGNORECASE)
    title = re.sub(r"\s*[-–]\s*(Phase \d+|Stream \d+|v\d+\.?\d*).*$", "", title, flags=re.IGNORECASE)
    title = title.strip()

    # Title case
    return title.title() if title else "New Functionality"


# ---------------------------------------------------------------------------
# Core placement algorithm
# ---------------------------------------------------------------------------

def place_sows(sows: list[dict], all_headings: list[dict],
               taxonomy: dict[str, str],
               score_threshold: float = 0.15) -> list[dict]:
    """
    Place each SOW at exactly one target_heading.

    Algorithm:
    1. Check taxonomy override first (deterministic, highest priority)
    2. Score SOW tokens against all ### headings
    3. Assign to highest-scoring heading above threshold
    4. If score below threshold → flag as needs_new_section

    Returns list of placement results.
    """
    section_headings = get_placeable_section_headings(all_headings)
    chapter_headings = get_chapter_headings(all_headings)

    # Pre-compute chapter token sets
    chapter_token_map = {h["text"]: h["tokens"] for h in chapter_headings}

    results = []

    for sow in sows:
        sow_id    = sow.get("sow_id", sow.get("cr_id", "UNKNOWN"))
        sow_title = sow.get("title", "")

        # Step 1: taxonomy override
        taxonomy_heading = apply_taxonomy(sow, taxonomy)
        if taxonomy_heading:
            # Verify the heading actually exists in the doc
            match = next((h for h in all_headings if h["text"].strip().lower() == taxonomy_heading.strip().lower()), None)
            if match:
                results.append({
                    "sow_id":          sow_id,
                    "title":           sow_title,
                    "target_heading":  match["text"],
                    "chapter":         get_chapter_for_heading(match, all_headings),
                    "score":           999.0,  # taxonomy = highest priority
                    "method":          "taxonomy",
                    "needs_new_section": False,
                    "suggested_heading": None,
                })
                log.info(f"  {sow_id}: taxonomy → '{match['text']}'")
                continue
            else:
                log.warning(f"  {sow_id}: taxonomy heading '{taxonomy_heading}' not found in doc — falling through to scoring")

        # Step 2: score against all ### headings
        sow_tokens = build_sow_token_set(sow)
        if not sow_tokens:
            log.warning(f"  {sow_id}: no tokens extracted — flagging for manual review")
            results.append({
                "sow_id":            sow_id,
                "title":             sow_title,
                "target_heading":    None,
                "chapter":           None,
                "score":             0.0,
                "method":            "no_tokens",
                "needs_new_section": True,
                "suggested_heading": suggest_new_heading(sow),
            })
            continue

        scores = []
        for heading in section_headings:
            # Get chapter tokens for this heading
            chapter_text = get_chapter_for_heading(heading, all_headings)
            chapter_tokens = chapter_token_map.get(chapter_text, set())

            score = score_sow_against_heading(sow_tokens, heading, chapter_tokens)
            scores.append((score, heading))

        scores.sort(key=lambda x: x[0], reverse=True)

        best_score, best_heading = scores[0] if scores else (0.0, None)

        if best_score >= score_threshold and best_heading:
            chapter = get_chapter_for_heading(best_heading, all_headings)
            results.append({
                "sow_id":            sow_id,
                "title":             sow_title,
                "target_heading":    best_heading["text"],
                "chapter":           chapter,
                "score":             round(best_score, 3),
                "method":            "scoring",
                "needs_new_section": False,
                "suggested_heading": None,
                "runner_up":         scores[1][1]["text"] if len(scores) > 1 else None,
                "runner_up_score":   round(scores[1][0], 3) if len(scores) > 1 else 0.0,
            })
            log.info(f"  {sow_id}: score {best_score:.3f} → '{best_heading['text']}' [{chapter}]")
        else:
            # Below threshold — needs new section
            suggested = suggest_new_heading(sow)
            # Find best chapter even if no section match
            chapter_scores = []
            for ch in chapter_headings:
                ch_score = score_sow_against_heading(sow_tokens, ch, set())
                chapter_scores.append((ch_score, ch))
            chapter_scores.sort(key=lambda x: x[0], reverse=True)
            best_chapter = chapter_scores[0][1]["text"] if chapter_scores else None

            results.append({
                "sow_id":            sow_id,
                "title":             sow_title,
                "target_heading":    None,
                "chapter":           best_chapter,
                "score":             round(best_score, 3),
                "method":            "below_threshold",
                "needs_new_section": True,
                "suggested_heading": suggested,
            })
            log.info(f"  {sow_id}: score {best_score:.3f} below threshold → needs new section '{suggested}' in [{best_chapter}]")

    return results


# ---------------------------------------------------------------------------
# Apply placements back to change plan
# ---------------------------------------------------------------------------

def apply_placements_to_plan(plan: dict, placements: list[dict]) -> dict:
    """
    Update target_heading in the change plan based on placement results.
    Also removes SOW-named headings from content_blocks.
    """
    placement_map = {p["sow_id"]: p for p in placements}

    updated_changes = []

    for change in plan.get("changes", []):
        sow_id = change.get("cr_id", change.get("sow_id", ""))
        placement = placement_map.get(sow_id)

        if not placement:
            log.warning(f"  No placement found for {sow_id} — keeping as-is")
            updated_changes.append(change)
            continue

        # Update target_heading
        change["target_heading"]    = placement["target_heading"]
        change["chapter"]           = placement["chapter"]
        change["placement_method"]  = placement["method"]
        change["placement_score"]   = placement["score"]
        change["needs_new_section"] = placement["needs_new_section"]

        if placement["needs_new_section"]:
            change["suggested_heading"] = placement["suggested_heading"]

        # Clean content_blocks: remove SOW-named headings
        if "content_blocks" in change:
            change["content_blocks"] = clean_content_blocks(
                change["content_blocks"], sow_id
            )

        # Also handle nested changes array
        if "changes" in change:
            for sub in change["changes"]:
                if "content_blocks" in sub:
                    sub["content_blocks"] = clean_content_blocks(
                        sub["content_blocks"], sow_id
                    )

        updated_changes.append(change)

    plan["changes"] = updated_changes
    plan["placement_applied"] = True
    return plan


def clean_content_blocks(blocks: list[dict], sow_id: str) -> list[dict]:
    """
    Remove heading blocks that contain SOW IDs or 'TM:' prefixes.
    These are artefacts from the previous generation step.
    """
    cleaned = []
    sow_pattern = re.compile(
        r"(TM:|HUBSOW-\d+|CHSOW-\d+|SOW-\d+|Key Functional|Summary of Changes|What.s New)",
        re.IGNORECASE
    )
    for block in blocks:
        if block.get("block_type") == "heading":
            heading_text = block.get("text", "")
            if sow_pattern.search(heading_text):
                log.debug(f"    Removed SOW-named heading: '{heading_text}'")
                continue  # Skip this block
            # Also clean 'TM:' prefix from otherwise valid headings
            block["text"] = re.sub(r"^TM:\s*", "", heading_text).strip()
        cleaned.append(block)
    return cleaned


# ---------------------------------------------------------------------------
# Report generation
# ---------------------------------------------------------------------------

def generate_report(placements: list[dict], output_path: Path) -> None:
    """Generate a human-readable placement report in markdown."""
    lines = [
        "# SOW Placement Report",
        "",
        f"Total SOWs: {len(placements)}",
        f"Placed (scoring): {sum(1 for p in placements if p['method'] == 'scoring')}",
        f"Placed (taxonomy): {sum(1 for p in placements if p['method'] == 'taxonomy')}",
        f"Needs new section: {sum(1 for p in placements if p['needs_new_section'])}",
        f"No tokens: {sum(1 for p in placements if p['method'] == 'no_tokens')}",
        "",
        "---",
        "",
    ]

    # Group by chapter
    by_chapter = defaultdict(list)
    for p in placements:
        chapter = p.get("chapter") or "⚠ Unplaced"
        by_chapter[chapter].append(p)

    for chapter, chapter_placements in sorted(by_chapter.items()):
        lines.append(f"## {chapter}")
        lines.append("")
        for p in sorted(chapter_placements, key=lambda x: x["sow_id"]):
            status = "⚠ NEEDS NEW SECTION" if p["needs_new_section"] else "✓"
            method = p["method"]
            score  = p["score"]
            target = p["target_heading"] or f"[NEW: {p.get('suggested_heading', '?')}]"
            lines.append(f"- {status} **{p['sow_id']}** — {p['title']}")
            lines.append(f"  - Target: `{target}`")
            lines.append(f"  - Method: {method} (score: {score})")
            if p.get("runner_up"):
                lines.append(f"  - Runner-up: `{p['runner_up']}` (score: {p.get('runner_up_score', 0)})")
            if p["needs_new_section"] and p.get("suggested_heading"):
                lines.append(f"  - Suggested heading: `### {p['suggested_heading']}`")
            lines.append("")

    # Needs-review summary
    needs_review = [p for p in placements if p["needs_new_section"]]
    if needs_review:
        lines.extend([
            "---",
            "",
            "## ⚠ Manual Review Required",
            "",
            "These SOWs could not be placed automatically:",
            "",
        ])
        for p in needs_review:
            lines.append(f"- **{p['sow_id']}** ({p['title']})")
            lines.append(f"  Suggested: `### {p.get('suggested_heading', '?')}` under `{p.get('chapter', '?')}`")
            lines.append("")

    output_path.write_text("\n".join(lines), encoding="utf-8")
    log.info(f"Report written: {output_path}")


# ---------------------------------------------------------------------------
# Taxonomy bootstrap
# ---------------------------------------------------------------------------

def generate_taxonomy_template(all_headings: list[dict], output_path: Path) -> None:
    """
    Generate a blank taxonomy template from the doc's headings.
    The user fills in keyword → heading mappings.
    """
    section_headings = [h["text"] for h in get_section_headings(all_headings)]
    template = {
        "_instructions": (
            "Map keyword phrases to exact heading text from this document. "
            "Keys are lowercase phrases found in SOW titles/summaries. "
            "Values must exactly match a heading in this document. "
            "Taxonomy overrides scoring — use for high-confidence known mappings only."
        ),
        "_available_headings": section_headings,
        "example keyword phrase": "Example Heading Text",
    }
    output_path.write_text(json.dumps(template, indent=2), encoding="utf-8")
    log.info(f"Taxonomy template written: {output_path}")


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(
        description="Deterministic SOW-to-heading placement for document pipeline."
    )
    parser.add_argument("--index",    required=True,
                        help="Doc index JSON from extract_docx.py")
    parser.add_argument("--sows",     required=True,
                        help="SOW content inventory JSON")
    parser.add_argument("--plan",     required=True,
                        help="Change plan JSON to update with placements")
    parser.add_argument("--taxonomy", default=None,
                        help="Optional keyword→heading taxonomy JSON")
    parser.add_argument("--output",   required=True,
                        help="Output path for placed change plan JSON")
    parser.add_argument("--report",   default=None,
                        help="Output path for placement report markdown")
    parser.add_argument("--threshold", type=float, default=0.15,
                        help="Minimum score to accept a placement (default: 0.15)")
    parser.add_argument("--generate-taxonomy", default=None,
                        help="Generate a taxonomy template at this path and exit")
    args = parser.parse_args()

    index_path    = Path(args.index)
    sows_path     = Path(args.sows)
    plan_path     = Path(args.plan)
    output_path   = Path(args.output)
    taxonomy_path = Path(args.taxonomy) if args.taxonomy else None

    for p in [index_path, sows_path, plan_path]:
        if not p.exists():
            log.error(f"File not found: {p}")
            sys.exit(1)

    # Load inputs
    index    = json.loads(index_path.read_text(encoding="utf-8"))
    sows_raw = json.loads(sows_path.read_text(encoding="utf-8"))
    plan     = json.loads(plan_path.read_text(encoding="utf-8"))
    taxonomy = load_taxonomy(taxonomy_path)

    all_headings = extract_headings(index)
    log.info(f"Headings loaded: {len(all_headings)} "
             f"({sum(1 for h in all_headings if h['level']==2)} chapters, "
             f"{sum(1 for h in all_headings if h['level']==3)} sections)")

    # Generate taxonomy template if requested
    if args.generate_taxonomy:
        generate_taxonomy_template(all_headings, Path(args.generate_taxonomy))
        log.info("Taxonomy template generated. Fill it in and re-run with --taxonomy.")
        sys.exit(0)

    # Normalise SOWs input — handle both flat list and dict formats
    if isinstance(sows_raw, list):
        sows = sows_raw
    elif isinstance(sows_raw, dict) and "sows" in sows_raw:
        sows = sows_raw["sows"]
    else:
        # Try to treat dict keys as SOW IDs
        sows = [{"sow_id": k, **v} for k, v in sows_raw.items()]

    log.info(f"SOWs to place: {len(sows)}")
    log.info(f"Taxonomy entries: {len(taxonomy)}")

    if taxonomy:
        log.info(f"Taxonomy keys: {list(taxonomy.keys())[:5]}{'...' if len(taxonomy) > 5 else ''}")

    # Run placement
    log.info("Running placement algorithm...")
    placements = place_sows(sows, all_headings, taxonomy, args.threshold)

    # Apply to change plan
    updated_plan = apply_placements_to_plan(plan, placements)
    updated_plan["placement_threshold"] = args.threshold

    # Write output
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(updated_plan, indent=2, ensure_ascii=False), encoding="utf-8")
    log.info(f"Placed change plan written: {output_path}")

    # Write report
    if args.report:
        generate_report(placements, Path(args.report))

    # Summary
    placed       = sum(1 for p in placements if not p["needs_new_section"])
    needs_review = sum(1 for p in placements if p["needs_new_section"])
    taxonomy_hit = sum(1 for p in placements if p["method"] == "taxonomy")

    print(f"\n{'='*55}")
    print(f"  Placement complete")
    print(f"  SOWs placed (scoring)  : {placed - taxonomy_hit}")
    print(f"  SOWs placed (taxonomy) : {taxonomy_hit}")
    print(f"  Needs new section      : {needs_review}")
    print(f"  Threshold used         : {args.threshold}")
    if needs_review:
        print(f"\n  ⚠  Manual review required for:")
        for p in placements:
            if p["needs_new_section"]:
                print(f"     {p['sow_id']} → suggested: '{p.get('suggested_heading', '?')}'")
    print(f"{'='*55}\n")


if __name__ == "__main__":
    main()
