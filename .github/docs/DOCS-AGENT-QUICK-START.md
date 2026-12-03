# @docs Agent - Quick Start Guide

**Purpose:** Automate documentation updates from SOW requirements using AI-powered analysis and native Word track changes.

---

## 📋 Prerequisites

1. **Access to SharePoint**: [Tesco Mobile Documents](https://hansentech.sharepoint.com/sites/int/Clients/TescoMobile/Shared%20Documents/Forms/AllItems.aspx)
2. **VS Code** with GitHub Copilot extension
3. **Microsoft Word** installed locally
4. **Python environment** with pywin32 (handled automatically)

---

## 🚀 Quick Workflow

### 1. Download Documents (Manual)
Navigate to SharePoint and download:
- **SOWs**: `SOW Documents/` folder
- **Use Cases**: `Documentation/Use Cases/` folder  
- **Interface Agreements**: `Documentation/Interface Agreements/` folder

Save to: `docs/sows/`, `docs/use-cases/`, `docs/interface-agreements/`

### 2. Analyze SOWs
```
@docs analyze [document-name]
```
Example: `@docs analyze HUBSOW-1530.docx`

**Output:** Extracts all requirements with confidence scores and identifies impacted documents.

### 3. Update Documentation
```
@docs sync [use-case-name]
```
Example: `@docs sync Treatments`

**Output:** 
- Analysis summary (markdown) with all requirements listed
- Updated document (Word) with native track changes
- SOW reference comments for traceability

### 4. Review Track Changes
Open the generated `.docx` file in Word:
- Enable **Review → Track Changes → All Markup**
- Navigate through revisions (Previous/Next buttons)
- Verify SOW references in comments
- Accept/reject changes as needed

---

## 📁 Key Files

| File | Purpose | Location |
|------|---------|----------|
| `sow-impact-map.json` | SOW → Document mapping | `docs/mappings/` |
| Analysis summaries | Extracted requirements | `docs/use-cases/*-Analysis-Summary.md` |
| Track changes docs | Updated documentation | `docs/use-cases/*v1.7.docx` |

---

## 🔍 Example: Treatments Update

**Scenario:** Update Treatments use case from 7 SOWs (R21.7 - R25.6)

**Steps:**
1. Downloaded 7 SOWs: HUBSOW-782, 962, 1300, 1421, 1530, CHSOW-11, HUBSOW-1421-SCR
2. Downloaded baseline: `Treatments v1.6.docx`
3. Ran: `@docs sync Treatments`
4. **Result**: 
   - 312 requirements extracted in <15 seconds
   - `Treatments v1.7.docx` created with 10 tracked revisions
   - 5 new sections added (suspension, multi-channel, accessibility, etc.)
   - All changes linked to specific SOWs via comments

**Review artifacts:**
- [Treatments-Analysis-Summary.md](use-cases/Treatments-Analysis-Summary.md) - All 312 requirements
- [Treatments v1.7.docx](use-cases/Treatments%20v1.7.docx) - Updated document with track changes

---

## ✅ Review Checklist

When reviewing updated documentation:
- [ ] All SOW requirements covered in analysis summary
- [ ] Track changes visible in Word (All Markup view)
- [ ] Each change has SOW reference in comments
- [ ] No conflicts with existing content
- [ ] Formatting matches baseline document
- [ ] Latest release wins for conflicting requirements

---

## 🔧 Advanced Commands

```bash
@docs status [document]          # Show sync status and pending SOWs
@docs list                        # List all mapped documents
@docs map [sow] [document]        # Add new SOW → Document mapping
@docs help                        # Full command reference
```

---

## ⚠️ Current Limitations

1. **Agent Status**: ✅ **NOW INTEGRATED** with Nova Framework - available via `@docs` commands in GitHub Copilot
2. **Installation**: Requires `gh nova-tm init` to install agent files (or upgrade existing installation)
3. **Coverage**: Demonstration shows approach with major sections; full implementation would modify existing content throughout
4. **SharePoint**: Manual downloads required (automation blocked by auth issues)

---

## 📞 Support

**Documentation:** [AGENT-USAGE-GUIDE.md](AGENT-USAGE-GUIDE.md) - Comprehensive 25-page guide  
**Mapping Data:** [sow-impact-map.json](mappings/sow-impact-map.json) - 128 SOWs, 301 document impacts  
**Contact:** dan.grecu@hansencx.com

---

**Last Updated:** January 16, 2026  
**Version:** 1.0 (Proof of Concept)
