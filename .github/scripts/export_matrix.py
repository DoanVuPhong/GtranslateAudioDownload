"""
export_matrix.py
----------------
Exports docs/doc-matrix.xlsx to two CSVs used by the cr-reader skill.

The matrix is a wide pivot table:
  Sheet 3: Release | SOW | Description | [48 document columns] ...
  Sheet 1: Document status information

Usage:
    python export_matrix.py \
        --input  docs/doc-matrix.xlsx \
        --output docs/

Outputs:
    docs/doc-matrix-release.csv   ← Release, SOW, Description, + all doc columns
    docs/doc-matrix-status.csv    ← Document name, Status columns from sheet 1

Requirements:
    pip install openpyxl pandas
"""

import argparse
import logging
import sys
from pathlib import Path

import pandas as pd

logging.basicConfig(level=logging.INFO, format="%(levelname)s  %(message)s")
log = logging.getLogger(__name__)


def export_matrix(input_path: Path, output_dir: Path) -> None:

    log.info(f"Reading: {input_path}")

    xl = pd.ExcelFile(str(input_path), engine="openpyxl")
    log.info(f"Sheets found: {xl.sheet_names}")

    # -----------------------------------------------------------------------
    # Sheet 3 — CR-to-document pivot
    # -----------------------------------------------------------------------
    try:
        # Try sheet index 2 first (0-based), then look for name matches
        sheet_names = xl.sheet_names
        cr_sheet = None
        for candidate in [sheet_names[2] if len(sheet_names) > 2 else None,
                          next((s for s in sheet_names if "matrix" in s.lower()), None),
                          next((s for s in sheet_names if "cr" in s.lower()), None),
                          sheet_names[-1]]:
            if candidate:
                cr_sheet = candidate
                break

        log.info(f"Using CR sheet: {cr_sheet}")
        df_cr = pd.read_excel(str(input_path), sheet_name=cr_sheet, engine="openpyxl")

        # Normalise column names — strip whitespace
        df_cr.columns = [str(c).strip() for c in df_cr.columns]

        # Drop completely empty rows
        df_cr = df_cr.dropna(how="all")

        # Ensure Y values are uppercase stripped
        doc_cols = [c for c in df_cr.columns if c not in ("Release", "SOW", "Description")]
        for col in doc_cols:
            df_cr[col] = df_cr[col].astype(str).str.strip().str.upper()
            df_cr[col] = df_cr[col].replace({"NAN": "", "NONE": ""})

        out_cr = output_dir / "doc-matrix-release.csv"
        df_cr.to_csv(str(out_cr), index=False, encoding="utf-8")
        log.info(f"Written: {out_cr}  ({len(df_cr)} rows, {len(df_cr.columns)} columns)")
        log.info(f"Document columns ({len(doc_cols)}): {doc_cols[:5]}{'...' if len(doc_cols) > 5 else ''}")

    except Exception as e:
        log.error(f"Failed to export CR sheet: {e}")
        sys.exit(1)

    # -----------------------------------------------------------------------
    # Sheet 1 — Document status
    # -----------------------------------------------------------------------
    try:
        status_sheet = sheet_names[0]
        log.info(f"Using status sheet: {status_sheet}")
        df_status = pd.read_excel(str(input_path), sheet_name=status_sheet, engine="openpyxl")
        df_status.columns = [str(c).strip() for c in df_status.columns]
        df_status = df_status.dropna(how="all")

        out_status = output_dir / "doc-matrix-status.csv"
        df_status.to_csv(str(out_status), index=False, encoding="utf-8")
        log.info(f"Written: {out_status}  ({len(df_status)} rows)")

    except Exception as e:
        log.warning(f"Could not export status sheet: {e}")

    # -----------------------------------------------------------------------
    # Summary
    # -----------------------------------------------------------------------
    print(f"\n{'='*50}")
    print(f"  Export complete")
    print(f"  CR matrix  : {out_cr}")
    print(f"  Doc columns: {len(doc_cols)}")
    print(f"  CR rows    : {len(df_cr)}")
    print(f"{'='*50}\n")

    # Print document column list for reference
    print("Document columns found:")
    for i, col in enumerate(doc_cols, 1):
        print(f"  {i:3}. {col}")


def find_crs_for_document(csv_path: Path, doc_name: str, threshold: float = 0.7) -> list[dict]:
    """
    Helper: find all CRs affecting a named document.
    Uses fuzzy column name matching.

    Returns list of dicts: {sow, release, description}
    """
    import difflib

    df = pd.read_csv(str(csv_path))
    doc_cols = [c for c in df.columns if c not in ("Release", "SOW", "Description")]

    # Fuzzy match document name to column
    matches = difflib.get_close_matches(doc_name, doc_cols, n=3, cutoff=threshold)
    if not matches:
        log.warning(f"No column match found for '{doc_name}' (threshold={threshold})")
        log.info(f"Available columns: {doc_cols}")
        return []

    best_match = matches[0]
    log.info(f"Column match: '{doc_name}' → '{best_match}'")

    affected = df[df[best_match] == "Y"]
    results = []
    for _, row in affected.iterrows():
        results.append({
            "sow":         str(row.get("SOW", "")).strip(),
            "release":     str(row.get("Release", "")).strip(),
            "description": str(row.get("Description", "")).strip(),
        })

    log.info(f"Found {len(results)} CRs affecting '{best_match}'")
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description="Export doc-matrix.xlsx to CSVs.")
    parser.add_argument("--input",  required=True, help="Path to doc-matrix.xlsx")
    parser.add_argument("--output", required=True, help="Output directory for CSVs")
    parser.add_argument("--find",   default=None,
                        help="Optional: find CRs for a specific document name")
    args = parser.parse_args()

    input_path  = Path(args.input)
    output_dir  = Path(args.output)

    if not input_path.exists():
        log.error(f"Input file not found: {input_path}")
        sys.exit(1)

    output_dir.mkdir(parents=True, exist_ok=True)
    export_matrix(input_path, output_dir)

    if args.find:
        csv_path = output_dir / "doc-matrix-release.csv"
        crs = find_crs_for_document(csv_path, args.find)
        print(f"\nCRs affecting '{args.find}':")
        for cr in crs:
            print(f"  {cr['sow']:20} {cr['release']:8} {cr['description'][:60]}")


if __name__ == "__main__":
    main()
