#!/usr/bin/env python3
"""Generate a review-friendly Scenario Matrix Markdown file from Scenario Matrix JSON.

Purpose:
- Provide a fast human-review artefact derived from the Scenario Matrix JSON.
- Use ONE standard presentation (golden template) aligned with Excel.

Usage:
  python .github/skills/testcase-analysis/scripts/generate_scenario_matrix_md.py --data test/CHSOW-129/HTM-34446/HTM-34446-scenario-matrix.json
  python .github/skills/testcase-analysis/scripts/generate_scenario_matrix_md.py --data scenario-matrix.json --output scenario-matrix.md

Notes:
- If JSON contains a `sheets` object, one Markdown section is created per sheet.
- If JSON contains a top-level `scenarios` array, a single table is created.
"""

import argparse
import json
import re
from pathlib import Path
from typing import Any


def _extract_feature_from_title(title: str) -> str:
    if not title:
        return ""
    match = re.search(r"\b[A-Z]{2,}_[0-9]{2,}\b", title)
    return match.group(0) if match else ""


def _escape_table_cell(text: Any) -> str:
    if text is None:
        return ""
    value = str(text)
    value = value.replace("|", "\\|")
    value = value.replace("\r\n", "\n").replace("\r", "\n")
    # Keep tables readable: render newlines as <br> inside cells
    value = value.replace("\n", "<br>")
    return value


def _looks_like_bullets(text: str) -> bool:
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        return s.startswith(('-', '•', '*'))
    return False


def _to_bullets(text: str, *, split_semicolon: bool) -> str:
    """Normalize text into a bullet list.

    Rules:
    - If already bullet-formatted, keep as-is.
    - If multiline, each non-empty line becomes a bullet.
    - If single-line and split_semicolon=True, split by ';' into bullets.
    """
    value = (text or "").strip()
    if not value:
        return ""
    if _looks_like_bullets(value):
        return value

    items: list[str]
    if "\n" in value:
        items = [x.strip() for x in value.splitlines() if x.strip()]
    elif split_semicolon and ";" in value:
        items = [x.strip() for x in value.split(";") if x.strip()]
    else:
        items = [value]

    return "\n".join(f"- {item}" for item in items)


def _md_metadata_table(data: dict) -> str:
    jira_id = data.get("jira_id", "")
    title = data.get("title", "")
    account = data.get("account", "")
    summary = data.get("summary", {}) if isinstance(data.get("summary", {}), dict) else {}

    epic = summary.get("epic", "")
    tester = summary.get("tester", "")
    team = summary.get("team", "")
    sprint = summary.get("sprint", "")
    version = summary.get("version", "")

    jira_link = f"https://hansentechnologies.atlassian.net/browse/{jira_id}" if jira_id else ""

    rows = [
        ("Jira ID", f"[{jira_id}]({jira_link})" if jira_id and jira_link else jira_id),
        ("Title", title),
        ("Account", account),
        ("Epic", epic),
        ("Tester", tester),
        ("Team", team),
        ("Sprint", sprint),
        ("Version", version),
    ]

    lines = ["## Metadata", "", "| Field | Value |", "|-------|-------|"]
    for field, value in rows:
        lines.append(f"| {field} | {_escape_table_cell(value)} |")
    return "\n".join(lines)


def _extract_condition_keys(scenarios: list[dict]) -> list[str]:
    keys: list[str] = []
    for scenario in scenarios:
        if not isinstance(scenario, dict):
            continue
        conditions = scenario.get("conditions", {})
        if not isinstance(conditions, dict):
            continue
        for key in conditions.keys():
            # Defensive: ignore any stray internal keys if present
            if str(key).strip().lower() in {"paths", "path", "coverage"}:
                continue
            if key not in keys:
                keys.append(key)
    return keys


def _scenario_table_standard(scenarios: list[dict]) -> str:
    headers = [
        "#",
        "Feature",
        "Summary",
        "Test Conditions",
        "Preconditions",
        "Trigger Event / When",
        "Expected Outcome",
    ]

    lines = [
        "| " + " | ".join(headers) + " |",
        "|" + "|".join(["---"] * len(headers)) + "|",
    ]

    for scenario in scenarios:
        if not isinstance(scenario, dict):
            continue

        number = scenario.get("number", "")
        feature = scenario.get("feature", "")
        summary = scenario.get("summary", "")
        expected = scenario.get("expected", "")

        conditions = scenario.get("conditions", {}) if isinstance(scenario.get("conditions", {}), dict) else {}

        # New standard keys (preferred)
        variations = conditions.get("Test Conditions", "")
        preconditions = conditions.get("Preconditions", "")
        trigger = conditions.get("Trigger Event / When", "")

        # Backward compatibility (legacy keys)
        if not variations:
            variations = conditions.get("Variations", "")
        if not preconditions:
            preconditions = conditions.get("Preconditions / Data", conditions.get("Preconditions / Data", ""))
            if not preconditions:
                preconditions = conditions.get("Preconditions", "")
        if not trigger:
            trigger = conditions.get("Trigger", "")
        if not trigger:
            # Back-compat: older Type-A used a combined field
            trigger = conditions.get("Test Action (E2E Trigger)", "")

        # If any extra condition keys exist, append them to Variations
        if isinstance(conditions, dict):
            extras = []
            for key, value in conditions.items():
                if key in {
                    "Test Conditions",
                    "Preconditions",
                    "Trigger Event / When",
                    "Variations",
                    "Preconditions / Data",
                    "Trigger",
                    "Test Action (E2E Trigger)",
                }:
                    continue
                if value is None or str(value).strip() == "":
                    continue
                extras.append(f"{key}: {value}")
            if extras:
                variations = (variations + ("; " if variations else "") + "; ".join(extras)).strip()

        # Presentation normalization
        preconditions = _to_bullets(preconditions, split_semicolon=True)
        expected = _to_bullets(str(expected), split_semicolon=True)

        row = [
            _escape_table_cell(number),
            _escape_table_cell(feature),
            _escape_table_cell(summary),
            _escape_table_cell(variations),
            _escape_table_cell(preconditions),
            _escape_table_cell(trigger),
            _escape_table_cell(expected),
        ]
        lines.append("| " + " | ".join(row) + " |")

    return "\n".join(lines)


def _normalize_scenarios(scenarios: list[Any], default_feature: str) -> list[dict]:
    normalized: list[dict] = []
    for s in scenarios:
        if not isinstance(s, dict):
            continue
        out = dict(s)
        if default_feature and not out.get("feature"):
            out["feature"] = default_feature

        # Remove legacy traceability/mapping keys that could sneak into conditions
        if isinstance(out.get("conditions"), dict):
            c = dict(out["conditions"])
            c.pop("Paths", None)
            c.pop("Path", None)
            c.pop("Coverage", None)
            out["conditions"] = c

        normalized.append(out)
    return normalized


def generate_markdown(data: dict) -> str:
    jira_id = data.get("jira_id", "")
    default_feature = data.get("feature") or _extract_feature_from_title(data.get("title", ""))

    sections: list[str] = [
        f"# {jira_id} - Scenario Matrix" if jira_id else "# Scenario Matrix",
        "",
        "> Purpose: review-friendly Scenario Matrix before Excel export.",
        "",
        _md_metadata_table(data),
        "",
        "---",
        "",
    ]

    sheets = data.get("sheets")
    if isinstance(sheets, dict) and sheets:
        for sheet_name, sheet_data in sheets.items():
            scenarios = sheet_data.get("scenarios", []) if isinstance(sheet_data, dict) else []
            if not isinstance(scenarios, list):
                scenarios = []
            normalized = _normalize_scenarios(scenarios, default_feature)
            sections.extend([f"## {sheet_name}", "", _scenario_table_standard(normalized), ""])
    else:
        scenarios = data.get("scenarios", [])
        if not isinstance(scenarios, list):
            scenarios = []
        normalized = _normalize_scenarios(scenarios, default_feature)
        sections.extend([f"## {jira_id}" if jira_id else "## Scenarios", "", _scenario_table_standard(normalized), ""])

    return "\n".join(sections).rstrip() + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate Scenario Matrix Markdown from Scenario Matrix JSON")
    parser.add_argument("--data", required=True, help="Path to scenario-matrix.json")
    parser.add_argument("--output", "-o", help="Output .md path (defaults to same path with .md extension)")
    args = parser.parse_args()

    data_path = Path(args.data)
    if not data_path.exists():
        raise SystemExit(f"Data file not found: {data_path}")

    with data_path.open("r", encoding="utf-8") as f:
        data = json.load(f)

    output_path = Path(args.output) if args.output else data_path.with_suffix(".md")
    output_path.parent.mkdir(parents=True, exist_ok=True)

    output_path.write_text(generate_markdown(data), encoding="utf-8")
    print(f"Scenario Matrix markdown generated: {output_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
