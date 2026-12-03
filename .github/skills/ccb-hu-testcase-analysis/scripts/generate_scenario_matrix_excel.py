#!/usr/bin/env python3
"""Generate Scenario Matrix Excel file from scenario matrix JSON.

Usage:
    python generate_scenario_matrix_excel.py --data scenario-matrix.json
    python generate_scenario_matrix_excel.py --data scenario-matrix.json --output my.xlsx
    python generate_scenario_matrix_excel.py output.xlsx --data scenario-matrix.json        # Legacy: positional output
    
Input JSON format:
{
    "jira_id": "HTM-33785",
    "title": "Block Financial Wizard for Hybrid",
    "account": "Tesco Mobile - Block Financial Wizard for Hybrid - (CHSOW-149)",
    "summary": {
        "epic": "HTM-32266 - Price Rise 2026",
        "tester": "Lucas Tran",
        "team": "System test",
        "sprint": "",
        "version": "25.9",
        "notes": "",
        "stories": [
            {
                "id": "HTM-33096",
                "description": "CA_01 Display inventory level price in Change Tariff SO page",
                "owner": "Lucas Tran",
                "sheet": "HTM-33096"
            }
        ]
    },
    "scenarios": [
        {
            "ac": "AC_01",
            "summary": "Hybrid Account blocked from wizard",
            "conditions": {
                "Account Type": "Hybrid",
                "Action": "Click Apply Financial Transaction"
            },
            "expected": "Error: 'Service order not available to Hybrid Accounts.'"
        }
    ]
}
"""

import argparse
import json
import logging
import os
import re
import sys
from pathlib import Path

try:
    from openpyxl import Workbook
    from openpyxl.styles import Font, Alignment, Border, Side, PatternFill
    from openpyxl.utils import get_column_letter
    from openpyxl.drawing.image import Image as XLImage
    from openpyxl.drawing.spreadsheet_drawing import AnchorMarker, OneCellAnchor
    from openpyxl.drawing.xdr import XDRPositiveSize2D
    from openpyxl.utils.units import pixels_to_EMU
except ImportError:
    print("Error: openpyxl not installed. Run: pip install openpyxl")
    sys.exit(1)

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(levelname)s: %(message)s')
logger = logging.getLogger(__name__)

# Logo constants
LOGO_SCALE = 0.4  # 40% of original size
LOGO_MARGIN_LEFT = 10  # pixels
LOGO_MARGIN_TOP = 10   # pixels

# Font size constants
HEADER_FONT_SIZE_SUMMARY = 11
HEADER_FONT_SIZE_SCENARIO_MATRIX = 10

# Row height constant
DATA_ROW_HEIGHT = 35  # pixels

# Color scheme (shared across sheets) - Trendy 2026 palette
COLOR_HEADER = "1E293B"       # Slate 800 - Modern dark
COLOR_HEADER_TEXT = "FFFFFF"  # White
COLOR_HEADER_INPUT = "0EA5E9" # Sky 500 - Conditions/Input (bright blue)
COLOR_HEADER_OUTPUT = "10B981" # Emerald 500 - Output/Expected (success green)
COLOR_SUBHEADER_INPUT = "38BDF8" # Sky 400 - Lighter for sub-headers
COLOR_ZEBRA_ODD = "FFFFFF"    # White
COLOR_ZEBRA_EVEN = "F8FAFC"   # Slate 50 - Very light gray
COLOR_LINK = "0284C7"         # Sky 600 - Link blue
COLOR_BORDER = "E2E8F0"       # Slate 200 - Light border
COLOR_BORDER_DARK = "CBD5E1"  # Slate 300 - Darker border

# Logo path relative to this script
SCRIPT_DIR = Path(__file__).parent
LOGO_PATH = SCRIPT_DIR.parent / "assets" / "hansen_logo.png"


def _looks_like_bullets(text: str) -> bool:
    for line in (text or "").splitlines():
        s = line.strip()
        if not s:
            continue
        return s.startswith(("-", "•", "*"))
    return False


def _to_bullets(text: str, *, split_semicolon: bool) -> str:
    value = (text or "").strip()
    if not value:
        return ""
    if _looks_like_bullets(value):
        return value

    if "\n" in value:
        items = [x.strip() for x in value.splitlines() if x.strip()]
    elif split_semicolon and ";" in value:
        items = [x.strip() for x in value.split(";") if x.strip()]
    else:
        items = [value]

    return "\n".join(f"- {item}" for item in items)


def extract_feature_from_title(title: str) -> str:
    """Extract a short feature label from a story title.

    Examples:
        "IF_02 TransUnion Interface — ..." -> "IF_02"
        "WS_10 MaintainBundle ..." -> "WS_10"
    """
    if not title:
        return ""

    match = re.search(r"\b[A-Z]{2,}_[0-9]{2,}\b", title)
    return match.group(0) if match else ""


def get_common_styles():
    """Return shared styles used across all sheets."""
    return {
        "header_font": Font(bold=True, color=COLOR_HEADER_TEXT, name="Segoe UI", size=HEADER_FONT_SIZE_SUMMARY),
        "header_font_small": Font(bold=True, color=COLOR_HEADER_TEXT, name="Segoe UI", size=HEADER_FONT_SIZE_SCENARIO_MATRIX),
        "header_fill": PatternFill(start_color=COLOR_HEADER, end_color=COLOR_HEADER, fill_type="solid"),
        "header_fill_input": PatternFill(start_color=COLOR_HEADER_INPUT, end_color=COLOR_HEADER_INPUT, fill_type="solid"),
        "header_fill_output": PatternFill(start_color=COLOR_HEADER_OUTPUT, end_color=COLOR_HEADER_OUTPUT, fill_type="solid"),
        "subheader_font": Font(bold=True, color=COLOR_HEADER_TEXT, name="Segoe UI", size=9),
        "subheader_fill_input": PatternFill(start_color=COLOR_SUBHEADER_INPUT, end_color=COLOR_SUBHEADER_INPUT, fill_type="solid"),
        "label_font": Font(bold=True, name="Segoe UI", size=10),
        "data_font": Font(name="Segoe UI", size=10),
        "link_font": Font(color=COLOR_LINK, underline="single", name="Segoe UI", size=10),
        "thin_border": Border(
            left=Side(style='thin', color=COLOR_BORDER),
            right=Side(style='thin', color=COLOR_BORDER),
            top=Side(style='thin', color=COLOR_BORDER),
            bottom=Side(style='thin', color=COLOR_BORDER)
        ),
        "bottom_border": Border(bottom=Side(style='thin', color=COLOR_BORDER_DARK)),
        "zebra_odd_fill": PatternFill(start_color=COLOR_ZEBRA_ODD, end_color=COLOR_ZEBRA_ODD, fill_type="solid"),
        "zebra_even_fill": PatternFill(start_color=COLOR_ZEBRA_EVEN, end_color=COLOR_ZEBRA_EVEN, fill_type="solid"),
        "wrap_alignment": Alignment(wrap_text=True, vertical='top'),
        "wrap_alignment_left": Alignment(horizontal='left', vertical='top', wrap_text=True),
        "center_alignment": Alignment(horizontal='center', vertical='center'),
        "left_center_alignment": Alignment(horizontal='left', vertical='center'),
        "right_center_alignment": Alignment(horizontal='right', vertical='center'),
    }


def create_summary_sheet(wb: Workbook, data: dict, logo_path: str = None):
    """Create Summary sheet with metadata and stories table.
    
    Builds the main Summary worksheet containing:
    - Company logo scaled to LOGO_SCALE (default 40%) with margin
    - Document title "Scenario Matrix"
    - Metadata section (Epic, Tester, Team, Sprint, Version, Notes)
    - Stories table with Jira hyperlinks and internal sheet links
    
    Args:
        wb: The openpyxl Workbook object.
        data: Dictionary with "summary" containing epic, tester, team, etc.
        logo_path: File path to logo image. If load fails, cell stays empty.
    
    Returns:
        None: Modifies workbook in place.
    """

    ws = wb.active
    ws.title = "Summary"
    
    # Hide gridlines
    ws.sheet_view.showGridLines = False
    
    # Get shared styles
    styles = get_common_styles()
    header_font = styles["header_font"]
    header_fill = styles["header_fill"]
    label_font = styles["label_font"]
    data_font = styles["data_font"]
    thin_border = styles["thin_border"]
    bottom_border = styles["bottom_border"]
    link_font = styles["link_font"]
    zebra_odd_fill = styles["zebra_odd_fill"]
    zebra_even_fill = styles["zebra_even_fill"]
    center_alignment = styles["center_alignment"]
    left_center_alignment = styles["left_center_alignment"]
    right_center_alignment = styles["right_center_alignment"]
    
    # Column widths (no spacer column - start from A)
    ws.column_dimensions['A'].width = 15  # Labels / Stories
    ws.column_dimensions['B'].width = 60  # Values / Story Description
    ws.column_dimensions['C'].width = 12  # Owner
    ws.column_dimensions['D'].width = 15  # Sheet
    
    # Row 1: HANSEN logo + Title (same row, no empty row)
    ws.row_dimensions[1].height = 30
    
    # Logo in A1 with margin (leave empty if load fails)
    if logo_path and Path(logo_path).exists():
        try:
            img = XLImage(logo_path)
            # Scale using constant
            img.width = img.width * LOGO_SCALE
            img.height = img.height * LOGO_SCALE
            
            # Create anchor with offset (col/row 0-indexed, offsets in EMUs)
            marker = AnchorMarker(
                col=0, colOff=pixels_to_EMU(LOGO_MARGIN_LEFT),
                row=0, rowOff=pixels_to_EMU(LOGO_MARGIN_TOP)
            )
            size = XDRPositiveSize2D(pixels_to_EMU(img.width), pixels_to_EMU(img.height))
            img.anchor = OneCellAnchor(_from=marker, ext=size)
            
            ws.add_image(img)
        except Exception as e:
            logger.warning(f"Failed to load logo '{logo_path}': {e}")
            # Leave A1 empty if logo fails to load
    
    # Title in B1
    ws['B1'] = "Scenario Matrix"
    ws['B1'].font = Font(bold=True, size=20)
    ws['B1'].alignment = Alignment(horizontal='center', vertical='center')
    
    # Summary info from data
    summary_data = data.get("summary", {})
    
    # Get tester name for Owner column
    tester_name = summary_data.get("tester", "")
    
    # Metadata rows starting at row 2
    metadata = [
        ("Epic", summary_data.get("epic", "")),
        ("Tester", tester_name),
        ("Team", summary_data.get("team", "")),
        ("Sprint", summary_data.get("sprint", "")),
        ("Version/Release", summary_data.get("version", "")),
        ("Notes", summary_data.get("notes", "")),
    ]
    
    row = 2
    for label, value in metadata:
        # Label in column A, right-aligned, bold
        cell_label = ws.cell(row=row, column=1, value=label)
        cell_label.font = label_font
        cell_label.alignment = right_center_alignment
        
        # Value in column B with bottom border
        cell_value = ws.cell(row=row, column=2, value=value)
        cell_value.border = bottom_border
        cell_value.alignment = left_center_alignment
        row += 1
    
    # Empty row before stories table
    row += 1
    
    # Stories table header
    header_row = row
    
    # Stories header (column A)
    cell = ws.cell(row=header_row, column=1, value="Stories")
    cell.font = header_font
    cell.fill = header_fill
    cell.border = thin_border
    cell.alignment = center_alignment
    
    # Story Description header (column B)
    cell = ws.cell(row=header_row, column=2, value="Story Description")
    cell.font = header_font
    cell.fill = header_fill
    cell.border = thin_border
    cell.alignment = center_alignment
    
    # Owner header (column C)
    cell = ws.cell(row=header_row, column=3, value="Owner")
    cell.font = header_font
    cell.fill = header_fill
    cell.border = thin_border
    cell.alignment = center_alignment
    
    # Sheet header (column D)
    cell = ws.cell(row=header_row, column=4, value="Sheet")
    cell.font = header_font
    cell.fill = header_fill
    cell.border = thin_border
    cell.alignment = center_alignment
    
    # Freeze pane below header row (freeze row containing "Stories")
    ws.freeze_panes = f"A{header_row + 1}"
    
    row = header_row + 1
    
    # Stories data with zebra striping
    stories = summary_data.get("stories", [])
    for idx, story in enumerate(stories):
        story_id = story.get("id", "")
        sheet_name = story.get("sheet", "")
        
        # Zebra striping - alternate row colors
        row_fill = zebra_even_fill if idx % 2 == 0 else zebra_odd_fill
        
        # Story ID as hyperlink to Jira (column A)
        cell = ws.cell(row=row, column=1, value=story_id)
        cell.font = link_font
        cell.border = thin_border
        cell.fill = row_fill
        if story_id:
            cell.hyperlink = f"https://hansentechnologies.atlassian.net/browse/{story_id}"
        cell.alignment = center_alignment

        
        # Description (column B)
        cell = ws.cell(row=row, column=2, value=story.get("description", ""))
        cell.font = data_font
        cell.border = thin_border
        cell.fill = row_fill
        cell.alignment = left_center_alignment
        
        # Owner - use tester_name (column C)
        cell = ws.cell(row=row, column=3, value=tester_name)
        cell.font = data_font
        cell.border = thin_border
        cell.fill = row_fill
        cell.alignment = left_center_alignment
        
        # Sheet link (column D)
        cell = ws.cell(row=row, column=4, value=sheet_name)
        cell.font = link_font
        cell.border = thin_border
        cell.fill = row_fill
        if sheet_name:
            cell.hyperlink = f"#'{sheet_name}'!A1"
        cell.alignment = center_alignment
        
        row += 1


def create_scenario_matrix_sheet(wb: Workbook, data: dict):
    """Create a Scenario Matrix sheet with scenarios and dynamic condition sub-columns."""
    ws = wb.create_sheet(title=data.get("jira_id", "Scenario-Matrix"))
    
    # Hide gridlines
    ws.sheet_view.showGridLines = False
    
    # Get shared styles
    styles = get_common_styles()
    header_font = styles["header_font_small"]
    subheader_font = styles["subheader_font"]
    data_font = styles["data_font"]
    header_fill = styles["header_fill"]
    header_fill_input = styles["header_fill_input"]
    header_fill_output = styles["header_fill_output"]
    subheader_fill_input = styles["subheader_fill_input"]
    zebra_odd_fill = styles["zebra_odd_fill"]
    zebra_even_fill = styles["zebra_even_fill"]
    thin_border = styles["thin_border"]
    wrap_alignment = styles["wrap_alignment"]
    wrap_alignment_left = styles["wrap_alignment_left"]
    center_alignment = styles["center_alignment"]
    
    # Golden template: fixed columns aligned with Markdown
    scenarios = data.get("scenarios", [])

    # Layout: A(spacer) | B(Scenario #) | C(Feature) | D(Summary) | E(Variations) | F(Preconditions / Data) | G(Trigger) | H(Expected Results)
    col_offset = 2
    col_num = col_offset         # B
    col_feature = col_offset + 1 # C
    col_summary = col_offset + 2 # D
    col_variations = col_offset + 3 # E
    col_preconditions = col_offset + 4 # F
    col_trigger = col_offset + 5 # G
    col_output = col_offset + 6  # H
    
    # Title row (row 2)
    jira_id = data.get("jira_id", "")
    title = data.get("title", "")
    last_col_letter = get_column_letter(col_output)
    ws.merge_cells(f'B2:{last_col_letter}2')
    ws['B2'] = f"{jira_id} {title}"
    ws['B2'].font = Font(bold=True, size=12, color="0563C1", underline="single")
    
    
    # === Row 4-5: Fixed headers (merged vertically) ===
    def _header(col: int, label: str, fill):
        cell = ws.cell(row=4, column=col, value=label)
        cell.font = header_font
        cell.fill = fill
        cell.border = thin_border
        cell.alignment = center_alignment
        ws.merge_cells(start_row=4, start_column=col, end_row=5, end_column=col)
        ws.cell(row=5, column=col).border = thin_border

    _header(col_num, "#", header_fill)
    _header(col_feature, "Feature", header_fill)
    _header(col_summary, "Summary", header_fill)
    _header(col_variations, "Test Conditions", header_fill_input)
    _header(col_preconditions, "Preconditions", header_fill_input)
    _header(col_trigger, "Trigger Event / When", header_fill_input)
    _header(col_output, "Expected Outcome", header_fill_output)
    
    # === Data rows (starting from row 6) ===
    data_start_row = 6
    default_feature = (
        data.get("feature")
        or extract_feature_from_title(data.get("title", ""))
        or ""
    )
    for row_idx, scenario in enumerate(scenarios, data_start_row):
        feature = scenario.get("feature") or default_feature or "-"
        num = scenario.get("number", row_idx - data_start_row + 1)
        summary = scenario.get("summary", "")
        conditions = scenario.get("conditions", {}) if isinstance(scenario.get("conditions", {}), dict) else {}
        # Support both "expected" and "actions_results" field names
        expected = scenario.get("expected", "") or scenario.get("actions_results", "")

        # New standard keys (preferred)
        variations = conditions.get("Test Conditions", "")
        preconditions = conditions.get("Preconditions", "")
        trigger = conditions.get("Trigger Event / When", "")

        # Backward compatibility
        if not variations:
            variations = conditions.get("Variations", "")
        if not preconditions:
            preconditions = conditions.get("Preconditions / Data", conditions.get("Preconditions", ""))
        if not trigger:
            trigger = conditions.get("Trigger", "") or conditions.get("Test Action (E2E Trigger)", "")
        
        # Zebra striping
        row_fill = zebra_even_fill if (row_idx - data_start_row) % 2 == 0 else zebra_odd_fill
        
        # Scenario # column
        cell = ws.cell(row=row_idx, column=col_num, value=num)
        cell.font = data_font
        cell.border = thin_border
        cell.fill = row_fill
        cell.alignment = center_alignment

        # Feature column
        cell = ws.cell(row=row_idx, column=col_feature, value=feature)
        cell.font = data_font
        cell.border = thin_border
        cell.fill = row_fill
        cell.alignment = center_alignment
        
        # Summary column
        cell = ws.cell(row=row_idx, column=col_summary, value=summary)
        cell.font = data_font
        cell.border = thin_border
        cell.fill = row_fill
        cell.alignment = wrap_alignment
        
        # Variations / Preconditions / Trigger columns
        cell = ws.cell(row=row_idx, column=col_variations, value=variations)
        cell.font = data_font
        cell.border = thin_border
        cell.fill = row_fill
        cell.alignment = wrap_alignment_left

        cell = ws.cell(
            row=row_idx,
            column=col_preconditions,
            value=_to_bullets(str(preconditions), split_semicolon=True),
        )
        cell.font = data_font
        cell.border = thin_border
        cell.fill = row_fill
        cell.alignment = wrap_alignment_left

        cell = ws.cell(row=row_idx, column=col_trigger, value=trigger)
        cell.font = data_font
        cell.border = thin_border
        cell.fill = row_fill
        cell.alignment = wrap_alignment_left
        
        # Output column
        cell = ws.cell(
            row=row_idx,
            column=col_output,
            value=_to_bullets(str(expected), split_semicolon=True),
        )
        cell.font = data_font
        cell.border = thin_border
        cell.fill = row_fill
        cell.alignment = wrap_alignment_left
    
    # === Column widths ===
    ws.column_dimensions['A'].width = 3  # Spacer
    ws.column_dimensions[get_column_letter(col_num)].width = 10        # Scenario #
    ws.column_dimensions[get_column_letter(col_feature)].width = 10    # Feature
    ws.column_dimensions[get_column_letter(col_summary)].width = 40    # Summary
    ws.column_dimensions[get_column_letter(col_variations)].width = 30 # Variations
    ws.column_dimensions[get_column_letter(col_preconditions)].width = 45 # Preconditions / Data
    ws.column_dimensions[get_column_letter(col_trigger)].width = 30    # Trigger
    ws.column_dimensions[get_column_letter(col_output)].width = 45     # Expected
    
    # Auto-adjust row heights for data rows
    for row in range(data_start_row, data_start_row + len(scenarios)):
        ws.row_dimensions[row].height = DATA_ROW_HEIGHT


def create_scenario_matrix_excel(data: dict, output_path: str, logo_path: str = None, tester: str = None):
    """Create Scenario Matrix Excel file from scenario data.
    
    Supports two modes:
    1. Single sheet: data contains "scenarios" list directly
    2. Multi-sheet: data contains "sheets" dict with sheet_name -> {scenarios: [...]}
    """
    wb = Workbook()
    
    # Use default logo if not provided
    if logo_path is None and LOGO_PATH.exists():
        logo_path = str(LOGO_PATH)
    
    # Override tester if provided
    if tester:
        if "summary" not in data:
            data["summary"] = {}
        data["summary"]["tester"] = tester
    
    # Create Summary sheet (first sheet)
    create_summary_sheet(wb, data, logo_path)
    
    # Check if multi-sheet mode (has "sheets" dict)
    if "sheets" in data and isinstance(data["sheets"], dict):
        # Multi-sheet mode: create one sheet per entry
        for sheet_name, sheet_data in data["sheets"].items():
            # Get story info from summary.stories if available
            story_info = {}
            for story in data.get("summary", {}).get("stories", []):
                if story.get("sheet") == sheet_name or story.get("id") == sheet_name:
                    story_info = story
                    break
            
            # Build sheet data with jira_id and title
            story_sheet_data = {
                "jira_id": sheet_name,
                "title": story_info.get("description", ""),
                "scenarios": sheet_data.get("scenarios", [])
            }
            create_scenario_matrix_sheet(wb, story_sheet_data)
    elif "scenarios" in data:
        # Single sheet mode: create one sheet
        create_scenario_matrix_sheet(wb, data)
    
    try:
        wb.save(output_path)
    except PermissionError:
        logger.error(
            f"Permission denied writing '{output_path}'. "
            "If the file is open in Excel, close it and retry, or pass --output to a new filename."
        )
        sys.exit(2)

    print(f"Scenario Matrix generated: {output_path}")


def get_jira_display_name():
    """Try to get Jira display name from environment or config."""
    # Check environment variable first
    if os.environ.get("JIRA_USER_NAME"):
        return os.environ.get("JIRA_USER_NAME")
    # Check for .jira_user file in home directory
    user_file = Path.home() / ".jira_user"
    if user_file.exists():
        return user_file.read_text().strip()
    # Fallback to system username
    return os.environ.get("USERNAME", os.environ.get("USER", ""))


def extract_sow_code(account: str) -> str:
    """Extract SOW code from Jira Account field.
    
    Example:
        Input:  "Tesco Mobile - CCS Migration - (CHSOW-140)"
        Output: "CHSOW-140"
    
    Args:
        account: The Account field from Jira ticket.
        
    Returns:
        SOW code or None if not found.
    """
    if not account:
        return None
    
    # Extract ID from parentheses at the end, e.g., (CHSOW-149)
    match = re.search(r'\(([^)]+)\)\s*$', account)
    if match:
        return match.group(1)
    return None


def parse_account_to_filename(account: str) -> str:
    """Parse Jira Account field to generate Scenario Matrix filename.
    
    Example:
        Input:  "Tesco Mobile - Block Financial Wizard for Hybrid - (CHSOW-149)"
        Output: "CHSOW-149 - Tesco Mobile - Block Financial Wizard for Hybrid - Scenario-Matrix.xlsx"
    
    Args:
        account: The Account field from Jira ticket.
        
    Returns:
        Generated filename with .xlsx extension.
    """
    if not account:
        return None
    
    # Extract ID from parentheses at the end, e.g., (CHSOW-149)
    match = re.search(r'\(([^)]+)\)\s*$', account)
    if match:
        ticket_id = match.group(1)
        # Get the rest before the parentheses, strip trailing " - "
        rest = account[:match.start()].strip().rstrip('-').strip()
        return f"{ticket_id} - {rest} - Scenario-Matrix.xlsx"
    
    # Fallback: use account as-is with suffix
    # Clean any characters not allowed in filenames
    clean_name = re.sub(r'[<>:"/\\|?*]', '-', account)
    return f"{clean_name} - Scenario-Matrix.xlsx"


def main():
    parser = argparse.ArgumentParser(description="Generate Scenario Matrix Excel file")
    parser.add_argument("output", nargs='?', help="Output Excel file path (optional if --data has account field)")
    parser.add_argument("--data", help="JSON file with scenario data")
    parser.add_argument("--output", "-o", dest="output_opt", help="Output Excel file path")
    parser.add_argument("--logo", help="Path to logo image (PNG)")
    parser.add_argument("--tester", help="Tester name (auto-detect if not provided)")
    args = parser.parse_args()
    
    if args.data:
        with open(args.data, 'r', encoding='utf-8') as f:
            data = json.load(f)
    else:
        print("Reading JSON from stdin...")
        data = json.load(sys.stdin)
    
    # Determine output path
    output_path = args.output_opt or args.output
    
    if not output_path:
        # Try to generate from account field
        account = data.get("account", "")
        jira_id = data.get("jira_id", "")
        
        if account:
            filename = parse_account_to_filename(account)
            logger.info(f"Auto-generated filename: {filename}")
        else:
            # Fallback to jira_id
            filename = f"{jira_id} - Scenario-Matrix.xlsx"
            logger.info(f"Using jira_id for filename: {filename}")
        
        # Place file in test/{SOW-Code}/ directory
        sow_code = extract_sow_code(account) if account else None
        
        if sow_code:
            # Structure: test/CHSOW-XXX/CHSOW-XXX - Account Name - Scenario-Matrix.xlsx
            output_path = os.path.join("test", sow_code, filename)
            logger.info(f"Output path with SOW code: {output_path}")
        else:
            # Fallback: current directory
            output_path = filename
            logger.info(f"Output path without SOW code: {output_path}")
        
        # Create directory if it doesn't exist
        os.makedirs(os.path.dirname(output_path), exist_ok=True)
    
    # Auto-detect tester if not in data and not provided
    tester = args.tester
    if not tester and not data.get("summary", {}).get("tester"):
        tester = get_jira_display_name()
    
    create_scenario_matrix_excel(data, output_path, logo_path=args.logo, tester=tester)


if __name__ == "__main__":
    main()
