---
name: ccb-hu-sow-impact-mapping
description: "Use when managing the SOW impact map linking requirements to affected documentation artefacts. Triggered for schema validation, status lifecycle management, release precedence rules, conflict resolution, or add/update/sync operations."
---

## When to Use

- When managing the SOW impact map linking requirements to documentation
- When validating schema or managing status lifecycle of mapped artefacts
- When applying release precedence rules or resolving conflicts


# SOW Impact Mapping Skill

**Version:** 1.0.0  
**Last Updated:** 2026-01-27  
**Scope:** Statement of Work (SOW) to Documentation Impact Analysis

---

## Purpose

This skill defines the schema, logic, and validation rules for mapping SOW documents to impacted documentation (use cases, interface agreements). It ensures consistent analysis and tracking of how SOWs affect project documentation.

---

## Schema Definition

### SOW Impact Map Structure

```json
{
  "version": "string",
  "lastUpdated": "ISO8601 datetime",
  "mappings": [
    {
      "sow": "string (relative path)",
      "sowId": "string (HUBSOW-XXX format)",
      "release": "string (e.g., '21.3', 'R24.10')",
      "description": "string",
      "impacts": [
        {
          "doc": "string (relative path)",
          "docType": "FS | IA",
          "lastSync": "ISO8601 datetime | null",
          "status": "pending | synced | conflicted"
        }
      ]
    }
  ]
}
```

### Field Definitions

| Field | Type | Required | Description | Validation Rule |
|-------|------|----------|-------------|-----------------|
| `version` | string | Yes | Schema version | Semantic versioning (e.g., "1.0") |
| `lastUpdated` | datetime | Yes | Last modification timestamp | ISO8601 format |
| `mappings` | array | Yes | Collection of SOW mappings | Min length: 0 |
| `sow` | string | Yes | SOW file path relative to docs/ | Must start with "sows/" |
| `sowId` | string | Yes | SOW identifier | Pattern: `HUBSOW-\d+(-[A-Z]+)?` |
| `release` | string | Yes | Release version | Pattern: `\d+\.\d+` or `R\d+\.\d+` |
| `description` | string | Yes | Brief SOW description | Max length: 200 chars |
| `impacts` | array | Yes | Impacted documents | Min length: 0 |
| `doc` | string | Yes | Document path relative to docs/ | Must start with "use-cases/" or "interface-agreements/" |
| `docType` | enum | Yes | Document type | Must be "FS" (Functional Spec) or "IA" (Interface Agreement) |
| `lastSync` | datetime | No | Last sync timestamp | ISO8601 format or null |
| `status` | enum | Yes | Sync status | Must be "pending", "synced", or "conflicted" |

---

## Business Rules

### BR-001: SOW Identifier Format
**Rule:** SOW IDs must follow the pattern `HUBSOW-{number}` with optional suffix  
**Examples:**
- Valid: `HUBSOW-384`, `HUBSOW-1530`, `HUBSOW-1421-SCR`
- Invalid: `SOW-384`, `HUBSOW384`, `hub-sow-384`

**Enforcement:** Validation on create/update operations

---

### BR-002: Document Type Classification
**Rule:** Documents must be classified as either Functional Spec (FS) or Interface Agreement (IA)  
**Classification Logic:**
- Path starts with `use-cases/` → Type = "FS"
- Path starts with `interface-agreements/` → Type = "IA"

**Enforcement:** Auto-inferred from document path

---

### BR-003: Release Version Format
**Rule:** Release versions must follow either `{major}.{minor}` or `R{major}.{minor}` format  
**Examples:**
- Valid: `21.3`, `R24.10`, `25.6`
- Invalid: `21`, `R24`, `24.10.1`

**Enforcement:** Validation on SOW mapping creation

---

### BR-004: Status Lifecycle
**Rule:** Impact status follows a defined lifecycle  
**States:**
1. `pending` - SOW analyzed, changes not yet applied to document
2. `synced` - Changes applied, document updated
3. `conflicted` - Multiple SOWs affect same section, manual resolution needed

**Transitions:**
- `pending` → `synced` (after successful document update)
- `pending` → `conflicted` (when conflict detected)
- `conflicted` → `synced` (after manual conflict resolution)

**Enforcement:** State machine validation

---

### BR-005: Latest Release Wins
**Rule:** When multiple SOWs impact the same document section, the latest release takes precedence  
**Precedence Logic:**
```javascript
function compareReleases(release1, release2) {
  const r1 = parseRelease(release1); // Extract major.minor
  const r2 = parseRelease(release2);
  
  if (r1.major !== r2.major) return r1.major - r2.major;
  return r1.minor - r2.minor;
}

// Latest release wins
const winner = compareReleases(sow1.release, sow2.release) > 0 
  ? sow1 : sow2;
```

**Enforcement:** Applied during document update operations

---

## Validation Rules

### V-001: Path Validation
```javascript
function validateDocumentPath(path) {
  const validPrefixes = ['use-cases/', 'interface-agreements/'];
  return validPrefixes.some(prefix => path.startsWith(prefix)) 
    && path.endsWith('.md');
}
```

### V-002: SOW ID Format Validation
```javascript
function validateSowId(sowId) {
  const pattern = /^HUBSOW-\d+(-[A-Z]+)?$/;
  return pattern.test(sowId);
}
```

### V-003: Release Format Validation
```javascript
function validateRelease(release) {
  const pattern = /^R?\d+\.\d+$/;
  return pattern.test(release);
}
```

### V-004: Duplicate Detection
```javascript
function detectDuplicateImpact(mappings, sowId, docPath) {
  return mappings.some(mapping => 
    mapping.sowId === sowId && 
    mapping.impacts.some(impact => impact.doc === docPath)
  );
}
```

---

## Examples

### Example 1: Single SOW with Multiple Impacts

```json
{
  "version": "1.0",
  "lastUpdated": "2026-01-27T10:30:00Z",
  "mappings": [
    {
      "sow": "sows/hubsow-384.md",
      "sowId": "HUBSOW-384",
      "release": "21.3",
      "description": "Service Break & Payment Plans (Phase 2.2)",
      "impacts": [
        {
          "doc": "use-cases/customer-billing.md",
          "docType": "FS",
          "lastSync": "2026-01-20T14:22:00Z",
          "status": "synced"
        },
        {
          "doc": "interface-agreements/payment-gateway.md",
          "docType": "IA",
          "lastSync": null,
          "status": "pending"
        }
      ]
    }
  ]
}
```

### Example 2: Multiple SOWs Affecting Same Document

```json
{
  "version": "1.0",
  "lastUpdated": "2026-01-27T10:30:00Z",
  "mappings": [
    {
      "sow": "sows/hubsow-1530.md",
      "sowId": "HUBSOW-1530",
      "release": "R24.10",
      "description": "Treatment Email/SMS Notifications",
      "impacts": [
        {
          "doc": "use-cases/treatments.md",
          "docType": "FS",
          "lastSync": "2026-01-25T09:15:00Z",
          "status": "synced"
        }
      ]
    },
    {
      "sow": "sows/hubsow-1421.md",
      "sowId": "HUBSOW-1421",
      "release": "R24.9",
      "description": "Treatment Letter Accessibility",
      "impacts": [
        {
          "doc": "use-cases/treatments.md",
          "docType": "FS",
          "lastSync": "2026-01-25T09:15:00Z",
          "status": "synced"
        }
      ]
    }
  ]
}
```
**Note:** R24.10 takes precedence over R24.9 per BR-005 (Latest Release Wins)

---

## Operations

### OP-001: Add SOW Impact Mapping

**Input:**
```json
{
  "sowId": "HUBSOW-537",
  "sowPath": "sows/hubsow-537.md",
  "release": "21.3",
  "description": "OWS Address Lookup Increase",
  "impactedDocs": [
    "use-cases/address-validation.md",
    "interface-agreements/ows-integration.md"
  ]
}
```

**Process:**
1. Validate SOW ID format (V-002)
2. Validate release format (V-003)
3. For each impacted document:
   - Validate document path (V-001)
   - Infer document type from path (BR-002)
   - Check for duplicates (V-004)
   - Create impact entry with status "pending"
4. Add mapping to collection
5. Update `lastUpdated` timestamp

**Output:**
```json
{
  "success": true,
  "sowId": "HUBSOW-537",
  "impactsCreated": 2
}
```

---

### OP-002: Mark Impact as Synced

**Input:**
```json
{
  "sowId": "HUBSOW-537",
  "docPath": "use-cases/address-validation.md"
}
```

**Process:**
1. Find mapping by SOW ID
2. Find impact by document path
3. Update `status` to "synced"
4. Update `lastSync` to current timestamp
5. Update map `lastUpdated` timestamp

**Output:**
```json
{
  "success": true,
  "sowId": "HUBSOW-537",
  "docPath": "use-cases/address-validation.md",
  "syncedAt": "2026-01-27T10:45:00Z"
}
```

---

### OP-003: Detect Conflicts

**Input:**
```json
{
  "docPath": "use-cases/treatments.md"
}
```

**Process:**
1. Find all mappings with impacts on specified document
2. Group by document sections (if section metadata available)
3. For each section:
   - If multiple SOWs impact same section:
     - Compare releases
     - Apply BR-005 (Latest Release Wins)
     - Mark conflicted if manual review needed

**Output:**
```json
{
  "docPath": "use-cases/treatments.md",
  "conflicts": [
    {
      "section": "Notification Channels",
      "sows": ["HUBSOW-1530", "HUBSOW-1421"],
      "recommendation": "Apply HUBSOW-1530 (R24.10) - latest release"
    }
  ]
}
```

---

## Test Cases

### TC-001: Valid SOW Mapping Creation
```javascript
test('should create valid SOW mapping', () => {
  const input = {
    sowId: 'HUBSOW-999',
    sowPath: 'sows/hubsow-999.md',
    release: 'R25.1',
    description: 'Test SOW',
    impactedDocs: ['use-cases/test-case.md']
  };
  
  const result = createSowMapping(input);
  
  expect(result.success).toBe(true);
  expect(result.impactsCreated).toBe(1);
});
```

### TC-002: Invalid SOW ID Rejection
```javascript
test('should reject invalid SOW ID format', () => {
  const input = {
    sowId: 'SOW-999', // Invalid format
    sowPath: 'sows/sow-999.md',
    release: 'R25.1',
    description: 'Test SOW',
    impactedDocs: ['use-cases/test-case.md']
  };
  
  expect(() => createSowMapping(input))
    .toThrow('Invalid SOW ID format');
});
```

### TC-003: Conflict Detection
```javascript
test('should detect conflicts on same document', () => {
  const map = loadImpactMap();
  const conflicts = detectConflicts('use-cases/treatments.md');
  
  expect(conflicts.length).toBeGreaterThan(0);
  expect(conflicts[0]).toHaveProperty('recommendation');
});
```

---

## Integration Points

### With @docs Agent
The @docs agent uses this skill to:
1. Validate SOW analysis results before saving
2. Update impact map after analyzing new SOWs
3. Detect conflicts before applying changes
4. Generate impact reports

### With Python Scripts
```python
# analyze_treatments_sows.py integration
from skills.sow_impact_mapping import (
    validate_sow_id,
    create_impact_mapping,
    detect_conflicts
)

def analyze_sow(sow_path):
    sow_data = parse_sow_document(sow_path)
    
    # Validate using skill
    if not validate_sow_id(sow_data['id']):
        raise ValueError(f"Invalid SOW ID: {sow_data['id']}")
    
    # Create mapping using skill
    mapping = create_impact_mapping(sow_data)
    
    # Check for conflicts
    conflicts = detect_conflicts(mapping)
    
    return mapping, conflicts
```

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 1.0.0 | 2026-01-27 | Initial skill definition | Dan Grecu |

---

## Related Skills
- `ccb-hu-use-case-schema` - Use case document structure
- `ccb-hu-sow-analysis` - SOW document parsing rules
- `track-changes-generation` - Word track changes formatting

---

## Notes
- This skill is referenced in the `ccb-hu-technical-doc` agent
- Mapping file location: `docs/mappings/sow-impact-map.json`
- Validation logic is implemented in Python scripts and agent prompts

<required>
I always use manage_todo_list to track multi-step tasks. I mark tasks in-progress before starting, completed immediately after finishing.
</required>
