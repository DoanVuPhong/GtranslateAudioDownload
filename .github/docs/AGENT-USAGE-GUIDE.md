# @docs Agent - Usage Guide

**Version:** 1.0  
**Last Updated:** January 15, 2026  
**Owner:** Dan Grecu

---

## Overview

The **@docs agent** is an automated documentation synchronization tool that keeps use case and interface agreement documents up-to-date with SOW (Statement of Work) changes. It eliminates manual document updates by automatically analyzing SOWs and applying tracked changes to impacted documentation.

### What It Does

- ✅ Analyzes SOW documents (PDF/DOCX) and extracts requirements
- ✅ Identifies which documentation files are impacted by each SOW
- ✅ Detects conflicts when multiple SOWs modify the same content
- ✅ Applies "latest release wins" precedence rules
- ✅ Generates updated documents with track changes markup
- ✅ Maintains traceability between SOWs and documentation updates

### Business Value

- **Time Savings**: Reduces weeks of manual documentation updates to minutes
- **Accuracy**: Ensures no SOW requirements are missed in documentation
- **Traceability**: Complete audit trail showing which SOW drove each change
- **Consistency**: Applies standardized update patterns across all documents

---

## Prerequisites

### Access Requirements

1. **SharePoint Access**: https://hansentech.sharepoint.com/sites/int/Clients/TescoMobile
2. **GitHub Copilot**: Required for agent invocation in VS Code
3. **VS Code**: Latest version with Copilot Chat extension
4. **Python Environment** (optional): If running advanced workflows

### Required Files

The system needs three key components:

1. **SOW Documents** (`docs/sows/`)
   - Downloaded from SharePoint: Tesco Mobile/Requirements/SOW Documents
   - Supported formats: PDF, DOCX

2. **Documentation Files** (`docs/use-cases/`, `docs/interface-agreements/`)
   - Use cases downloaded from: Tesco Mobile/Requirements/Functional Specs
   - Interface agreements from: Tesco Mobile/Requirements/Interface Agreements

3. **Mapping File** (`docs/mappings/sow-impact-map.json`)
   - Generated from "Updated documents matrix.xlsx"
   - Maps which SOWs impact which documents

---

## Quick Start Guide

### Step 1: Download Required Documents

**From SharePoint:**

Navigate to: `https://hansentech.sharepoint.com/sites/int/Clients/TescoMobile`

**Download SOWs:**
- Path: `Requirements/SOW Documents/`
- Save to: `docs/sows/`
- Example: `HUBSOW-384 - Service Break & Payment Plans Quote v1.1.pdf`

**Download Use Cases:**
- Path: `Requirements/Functional Specs/`
- Save to: `docs/use-cases/`
- Example: `Customer Billing v3.0.doc`

**Download Interface Agreements:**
- Path: `Requirements/Interface Agreements/`
- Save to: `docs/interface-agreements/`
- Example: `Bill Ready Notification v2.0.docx`

### Step 2: Open Workspace

1. Open VS Code
2. File → Open Folder → Navigate to workspace root
3. Ensure you see the `.nova/` folder in the file tree

### Step 3: Invoke @docs Agent

**In VS Code Copilot Chat:**

```
@docs analyze HUBSOW-384
```

This will:
- Load the SOW file
- Identify impacted documents from the mapping
- Extract requirements
- Show you a preview of changes

### Step 4: Review and Apply Updates

**View impact summary:**
```
@docs map HUBSOW-384
```

**Update a specific document:**
```
@docs update use-cases/customer-billing.md from HUBSOW-384
```

**Update all impacted documents:**
```
@docs sync HUBSOW-384
```

---

## Common Commands

### Analyze a SOW

```
@docs analyze <SOW-ID>
```

**Example:**
```
@docs analyze HUBSOW-962
```

**Output:**
- Requirements extracted from SOW
- Impacted documents list
- Confidence scores for each impact
- Preview of key changes

---

### Check Document Impact

```
@docs map <document-name>
```

**Example:**
```
@docs map use-cases/treatments.md
```

**Output:**
- List of all SOWs impacting this document
- Release chronology
- Sync status (pending/completed)

---

### Update Single Document

```
@docs update <document-path> from <SOW-ID>
```

**Example:**
```
@docs update use-cases/customer-billing.md from HUBSOW-384
```

**Output:**
- Document with track changes markup
- ~~Deletions shown in strikethrough~~
- **Additions shown in bold**
- *[SOW references in comments]*

---

### Sync Multiple SOWs to One Document

When a document is impacted by multiple SOWs:

```
@docs sync use-cases/treatments.md
```

**Process:**
1. Loads all 7 SOWs impacting Treatments (example)
2. Sorts chronologically by release
3. Applies precedence rules (latest wins)
4. Generates comprehensive update with all changes

---

### Check Sync Status

```
@docs status
```

**Output:**
- Documents pending update
- Recently synced documents
- SOWs not yet analyzed
- Conflict warnings

---

### List All Mappings

```
@docs list
```

**Options:**
- `@docs list sows` - All SOW documents
- `@docs list use-cases` - All use case documents
- `@docs list pending` - Documents needing sync
- `@docs list conflicts` - Documents with multiple SOW impacts

---

## Advanced Workflows

### Multi-SOW Document Update

**Scenario:** Customer Billing is impacted by 56 SOWs

**Workflow:**
1. Check current mappings:
   ```
   @docs map use-cases/customer-billing.md
   ```

2. See chronological order and conflicts:
   ```
   @docs analyze use-cases/customer-billing.md --conflicts
   ```

3. Generate comprehensive update:
   ```
   @docs sync use-cases/customer-billing.md
   ```

4. Review in preview mode before applying:
   ```
   @docs update use-cases/customer-billing.md --preview
   ```

---

### Handling Conflicts

When newer SOWs contradict older ones:

**Example Conflict:**
- HUBSOW-782 (R21.7): "Send treatment letters via email only"
- HUBSOW-1530 (R24.10): "Support both email AND SMS for treatment letters"

**Resolution:**
- Agent automatically applies R24.10 (latest wins)
- Marks the change: *[Updated per HUBSOW-1530, supersedes HUBSOW-782]*

**Manual Review:**
```
@docs analyze use-cases/treatments.md --show-conflicts
```

Shows which requirements were overridden and why.

---

### Batch Processing

Update multiple documents at once:

```
@docs sync --release 21.3
```

Updates all documents impacted by SOWs in release 21.3.

---

## File Structure

```
gh-nova-tm/
├── .nova/
│   └── agents/
│       └── docs/
│           ├── instructions.md          # Agent behavior definition
│           └── workflows/
│               ├── sow-impact-analysis.md  # SOW parsing workflow
│               └── doc-update.md          # Document update workflow
├── docs/
│   ├── sows/                           # SOW documents (PDF/DOCX)
│   ├── use-cases/                      # Use case documents
│   ├── interface-agreements/           # Interface agreement documents
│   ├── mappings/
│   │   └── sow-impact-map.json         # SOW → Document mappings
│   └── README.md
└── README.md
```

---

## Mapping File Format

**`sow-impact-map.json` structure:**

```json
{
  "version": "1.0",
  "lastUpdated": "2026-01-15T00:00:00Z",
  "mappings": [
    {
      "sow": "sows/hubsow-384.md",
      "sowId": "HUBSOW-384",
      "release": "21.3",
      "description": "Service Break & Payment Plans",
      "impacts": [
        {
          "doc": "use-cases/customer-billing.md",
          "docType": "FS",
          "lastSync": "2026-01-15T10:30:00Z",
          "status": "synced"
        },
        {
          "doc": "use-cases/refill-engine-and-setting-caps.md",
          "docType": "FS",
          "lastSync": null,
          "status": "pending"
        }
      ]
    }
  ]
}
```

---

## Troubleshooting

### Agent Not Responding

**Issue:** `@docs` commands don't trigger the agent

**Solution:**
1. Verify you're in the correct workspace (check for `.nova/` folder)
2. Check `.nova/agents/docs/instructions.md` exists
3. Restart VS Code Copilot Chat
4. Try: `@docs help`

---

### Document Not Found

**Issue:** "Could not find use-cases/customer-billing.md"

**Solution:**
1. Check file exists in `docs/use-cases/` folder
2. Verify file extension (.md, .doc, .docx)
3. Check mapping file uses correct path format
4. Try listing: `@docs list use-cases`

---

### SOW Not in Mapping

**Issue:** "HUBSOW-999 not found in mapping matrix"

**Solution:**
1. Check `docs/mappings/sow-impact-map.json`
2. Verify SOW ID matches exactly
3. If SOW is new, update mapping file manually or from Excel matrix
4. Alternative: Use direct analysis: `@docs analyze docs/sows/HUBSOW-999.pdf`

---

### Multiple Document Versions

**Issue:** Conflicting versions of same document

**Solution:**
1. Use latest version as baseline
2. Rename older versions with version suffix (e.g., `Treatments v1.5 - OLD.docx`)
3. Update mapping to point to latest version
4. Run sync to catch up on all SOW changes

---

## Best Practices

### 1. Regular Sync Cadence

**Recommended:** Weekly sync of all pending documents

```bash
# Monday morning routine:
@docs status
@docs sync --all-pending
```

### 2. Review Before Applying

Always preview changes before applying:

```
@docs update <doc> --preview
```

Review tracked changes, then confirm:

```
@docs update <doc> --apply
```

### 3. Maintain Mapping Accuracy

- Update `sow-impact-map.json` when new SOWs are delivered
- Review mapping quarterly for obsolete documents
- Use the CLEANUP-REPORT.md to identify data quality issues

### 4. Document Versions

- Keep original documents in SharePoint
- Use version numbers in filenames (e.g., `v3.0`)
- Tag updated documents with SOW references
- Create backups before bulk updates

### 5. Traceability

- Always include SOW references in change comments
- Maintain changelog in document header
- Link to SOW documents in documentation notes

---

## Integration with Existing Workflow

### Current Process (Manual)

1. SOW delivered → saved to SharePoint
2. BA reads SOW and identifies impacted docs
3. BA manually updates each document
4. Review and approval process
5. Upload updated docs to SharePoint

**Time:** 2-5 days per SOW

### With @docs Agent

1. SOW delivered → saved to SharePoint
2. Download SOW to `docs/sows/`
3. Run: `@docs analyze HUBSOW-XXX`
4. Review generated changes (with track changes)
5. Apply: `@docs sync HUBSOW-XXX`
6. Upload updated docs to SharePoint

**Time:** 30-60 minutes per SOW

**Savings:** 80-90% time reduction

---

## Support & Contact

**Agent Owner:** Dan Grecu (dan.grecu@hansencx.com)

**Documentation Issues:**
- Check `.nova/agents/docs/instructions.md` for agent behavior
- Review workflow files in `.nova/agents/docs/workflows/`
- See `docs/mappings/CLEANUP-REPORT.md` for data quality issues

**SharePoint Access:**
- Contact Tesco Mobile team admin
- Ensure you have read access to Requirements folders

**Technical Issues:**
- VS Code Copilot not working: Restart VS Code
- Python dependencies: Run in `.venv` terminal
- File parsing errors: Check file format (PDF vs DOCX)

---

## Example: Complete Workflow

**Scenario:** HUBSOW-1234 "New Payment Feature" just delivered

### Step 1: Download SOW
- Navigate to SharePoint → Requirements/SOW Documents/
- Download: `HUBSOW-1234 - New Payment Feature Quote v1.0.pdf`
- Save to: `docs/sows/`

### Step 2: Analyze Impact
```
@docs analyze HUBSOW-1234
```

**Output shows:**
- 3 documents impacted:
  - use-cases/customer-billing.md
  - use-cases/payment-credit-card-processing.md
  - interface-agreements/external-payments.md

### Step 3: Check Document Status
```
@docs map use-cases/customer-billing.md
```

**Shows:**
- Customer Billing already impacted by 56 SOWs
- HUBSOW-1234 is newest (R25.8)
- Some conflicts expected with payment allocation logic

### Step 4: Preview Changes
```
@docs update use-cases/customer-billing.md from HUBSOW-1234 --preview
```

**Review:**
- Section 3.2 "Payment Processing" gets 12 new requirements
- Section 5.1 "API Specifications" updated with new endpoint
- ~~Old validation rules removed~~
- **New validation rules added**

### Step 5: Apply Updates
```
@docs update use-cases/customer-billing.md from HUBSOW-1234 --apply
```

**Result:**
- `Customer Billing v3.1.docx` created with tracked changes
- Change log updated with HUBSOW-1234 reference
- Mapping file updated: `lastSync` timestamp added

### Step 6: Repeat for Other Documents
```
@docs sync HUBSOW-1234
```

Updates all 3 impacted documents in one command.

### Step 7: Upload to SharePoint
- Review all changes
- Get approval if needed
- Upload updated documents back to SharePoint

---

## Change Log

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 1.0 | 2026-01-15 | Initial agent creation and usage guide | Dan Grecu |

---

## Appendix: Command Reference

| Command | Purpose | Example |
|---------|---------|---------|
| `@docs analyze <SOW>` | Extract requirements from SOW | `@docs analyze HUBSOW-384` |
| `@docs map <document>` | Show SOWs impacting document | `@docs map use-cases/treatments.md` |
| `@docs update <doc> from <SOW>` | Update single document | `@docs update use-cases/customer-billing.md from HUBSOW-384` |
| `@docs sync <SOW>` | Update all documents from SOW | `@docs sync HUBSOW-384` |
| `@docs sync <document>` | Apply all SOWs to document | `@docs sync use-cases/treatments.md` |
| `@docs status` | Show sync status | `@docs status` |
| `@docs list` | List mappings | `@docs list pending` |
| `@docs help` | Show help | `@docs help` |

---

*End of Guide*
