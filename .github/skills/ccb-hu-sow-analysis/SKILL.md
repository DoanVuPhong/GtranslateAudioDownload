---
name: ccb-hu-sow-analysis
description: "Use when extracting and parsing requirements from Statement of Work (SOW) documents. Triggered for SOW metadata extraction, functional requirement parsing, impact detection, keyword matching, or conflict detection in the CCB Hub TM documentation workflow."
---

## When to Use

- When extracting requirements from Statement of Work (SOW) documents
- When performing SOW metadata extraction or functional requirement parsing
- When detecting keyword matches, impacts, or conflicts across SOWs


# SOW Analysis Skill

**Version:** 1.0.0  
**Last Updated:** 2026-01-27  
**Scope:** Statement of Work (SOW) Document Parsing and Analysis

---

## Purpose

This skill defines rules, patterns, and logic for analyzing SOW documents to extract requirements, identify impacted use cases and interface agreements, and generate comprehensive analysis summaries.

---

## SOW Document Structure

### Expected Sections

```markdown
# Statement of Work: [Title]

## SOW Information
- **SOW ID:** HUBSOW-XXX
- **Release:** RXX.XX or XX.XX
- **Priority:** HIGH | MEDIUM | LOW
- **Status:** Draft | In Progress | Approved | Completed

## Business Context
[Business justification and value]

## Scope
### In Scope
- Feature 1
- Feature 2

### Out of Scope
- Excluded item 1

## Functional Requirements
| ID | Requirement | Priority | Category |
|----|-------------|----------|----------|
| FR-001 | Description | High | Category |

## Technical Requirements
[Implementation details]

## Impacted Systems
| System | Component | Change Type | Description |
|--------|-----------|-------------|-------------|

## Dependencies
[Dependencies on other SOWs or systems]

## Acceptance Criteria
[Success criteria]
```

---

## Extraction Rules

### ER-001: SOW Metadata Extraction

**Input:** SOW document markdown  
**Output:** Structured metadata

```javascript
function extractSowMetadata(document) {
  return {
    sowId: extractPattern(document, /SOW ID:\*\* (HUBSOW-\d+(-[A-Z]+)?)/),
    release: extractPattern(document, /Release:\*\* (R?\d+\.\d+)/),
    priority: extractPattern(document, /Priority:\*\* (HIGH|MEDIUM|LOW)/),
    title: extractPattern(document, /# Statement of Work: (.+)/),
    status: extractPattern(document, /Status:\*\* (Draft|In Progress|Approved|Completed)/)
  };
}
```

**Example:**
```javascript
Input: "**SOW ID:** HUBSOW-1530\n**Release:** R24.10"
Output: {
  sowId: "HUBSOW-1530",
  release: "R24.10"
}
```

---

### ER-002: Functional Requirements Extraction

**Pattern:** Extract requirements from markdown table

```javascript
function extractFunctionalRequirements(document) {
  const tableRegex = /\| (FR-\d+) \| (.+?) \| (HIGH|MEDIUM|LOW) \| (.+?) \|/g;
  const requirements = [];
  
  let match;
  while ((match = tableRegex.exec(document)) !== null) {
    requirements.push({
      id: match[1],
      description: match[2].trim(),
      priority: match[3],
      category: match[4].trim()
    });
  }
  
  return requirements;
}
```

---

### ER-003: Impacted Systems Identification

**Pattern:** Extract system impacts from table or bullet lists

```javascript
function extractImpactedSystems(document) {
  // Try table format first
  const tableRegex = /\| (.+?) \| (.+?) \| (New|Modify|Delete|Integrate) \| (.+?) \|/g;
  const systems = [];
  
  let match;
  while ((match = tableRegex.exec(document)) !== null) {
    systems.push({
      system: match[1].trim(),
      component: match[2].trim(),
      changeType: match[3],
      description: match[4].trim()
    });
  }
  
  // Fallback to bullet list parsing
  if (systems.length === 0) {
    const bulletRegex = /[-•] \*\*(.+?)\*\*:? (.+)/g;
    while ((match = bulletRegex.exec(document)) !== null) {
      systems.push({
        system: match[1].trim(),
        description: match[2].trim()
      });
    }
  }
  
  return systems;
}
```

---

## Impact Analysis Rules

### IA-001: Use Case Impact Detection

**Rule:** Identify use cases impacted by SOW based on keyword matching and system references

```javascript
function detectUseCaseImpacts(sowData, useCases) {
  const impacts = [];
  
  // Extract keywords from SOW
  const keywords = extractKeywords(sowData);
  const systems = sowData.impactedSystems.map(s => s.system.toLowerCase());
  
  for (const useCase of useCases) {
    let score = 0;
    
    // Keyword matching (each match +10 points)
    keywords.forEach(keyword => {
      if (useCase.content.toLowerCase().includes(keyword.toLowerCase())) {
        score += 10;
      }
    });
    
    // System matching (each match +20 points)
    systems.forEach(system => {
      if (useCase.content.toLowerCase().includes(system)) {
        score += 20;
      }
    });
    
    // Threshold: score >= 30 indicates impact
    if (score >= 30) {
      impacts.push({
        doc: useCase.path,
        docType: 'FS',
        confidence: score >= 50 ? 'high' : (score >= 30 ? 'medium' : 'low'),
        matchedKeywords: keywords.filter(k => 
          useCase.content.toLowerCase().includes(k.toLowerCase())
        )
      });
    }
  }
  
  return impacts;
}
```

---

### IA-002: Interface Agreement Impact Detection

**Rule:** Identify interface agreements impacted by integration or API changes

```javascript
function detectInterfaceImpacts(sowData, interfaceAgreements) {
  const impacts = [];
  
  // Keywords that suggest interface changes
  const integrationKeywords = [
    'api', 'interface', 'integration', 'endpoint', 
    'rest', 'soap', 'messaging', 'kafka', 'mq'
  ];
  
  const externalSystems = [
    'netcracker', 'ocs', 'magento', 'salesforce',
    'email service', 'sms gateway'
  ];
  
  for (const ia of interfaceAgreements) {
    let score = 0;
    
    // Integration keyword matching
    integrationKeywords.forEach(keyword => {
      if (sowData.content.toLowerCase().includes(keyword)) {
        score += 15;
      }
    });
    
    // External system matching
    externalSystems.forEach(system => {
      if (sowData.content.toLowerCase().includes(system) &&
          ia.content.toLowerCase().includes(system)) {
        score += 25;
      }
    });
    
    if (score >= 25) {
      impacts.push({
        doc: ia.path,
        docType: 'IA',
        confidence: score >= 40 ? 'high' : 'medium',
        reason: 'Integration or API changes detected'
      });
    }
  }
  
  return impacts;
}
```

---

## Analysis Output Format

### Analysis Summary Template

```markdown
# SOW Analysis: {SOW Title}

## Metadata
- **SOW ID:** {sowId}
- **Release:** {release}
- **Priority:** {priority}
- **Analysis Date:** {date}

## Requirements Summary
### Functional Requirements ({count})
{list of FR-XXX with descriptions}

### Technical Requirements ({count})
{list of technical requirements}

## Impact Analysis

### Impacted Use Cases ({count})
| Use Case | Document | Confidence | Reason |
|----------|----------|------------|--------|
| UC-XXX | use-cases/xxx.md | High | Keywords: billing, treatment |

### Impacted Interface Agreements ({count})
| Interface | Document | Confidence | Reason |
|-----------|----------|------------|--------|
| IA-XXX | interface-agreements/xxx.md | Medium | System: Email Service |

### Suggested New Documents ({count})
- **use-cases/email-notification.md** - No existing UC covers email notifications
- **interface-agreements/sms-gateway.md** - New integration with SMS provider

## Recommended Actions
1. Update use-cases/treatments.md with email/SMS notification flows
2. Create new interface-agreements/email-service-provider.md
3. Review billing system integration points

## Notes
{Additional observations or concerns}
```

---

## Conflict Detection Rules

### CD-001: Same Section Impact

**Rule:** When multiple SOWs modify the same use case section, flag for manual review

```javascript
function detectSectionConflicts(impacts, sowRelease) {
  const conflicts = [];
  
  // Group impacts by document
  const byDoc = groupBy(impacts, 'doc');
  
  for (const [doc, docImpacts] of Object.entries(byDoc)) {
    if (docImpacts.length > 1) {
      // Multiple SOWs impact same document
      const releases = docImpacts.map(i => i.sowRelease);
      const latest = getLatestRelease(releases);
      
      if (latest !== sowRelease) {
        conflicts.push({
          doc: doc,
          currentSow: sowRelease,
          latestSow: latest,
          action: 'defer',
          reason: `SOW ${latest} has higher precedence`
        });
      }
    }
  }
  
  return conflicts;
}
```

---

### CD-002: Contradictory Requirements

**Rule:** Detect contradictory statements across SOWs

```javascript
function detectContradictions(sowData, existingDocs) {
  const contradictions = [];
  
  const negationPatterns = [
    /(?:no longer|not|never|remove|delete|disable)\s+(.+)/gi,
    /(?:deprecated|obsolete|replaced by)\s+(.+)/gi
  ];
  
  // Check if SOW removes something that another SOW adds
  for (const doc of existingDocs) {
    for (const pattern of negationPatterns) {
      const matches = sowData.content.matchAll(pattern);
      for (const match of matches) {
        const feature = match[1];
        
        if (doc.content.includes(`add ${feature}`) ||
            doc.content.includes(`enable ${feature}`)) {
          contradictions.push({
            doc: doc.path,
            feature: feature,
            currentSow: 'removes',
            existingSow: 'adds',
            severity: 'high'
          });
        }
      }
    }
  }
  
  return contradictions;
}
```

---

## Examples

### Example 1: Email Notification SOW

**Input SOW:**
```markdown
# Statement of Work: Treatment Email/SMS Notifications

**SOW ID:** HUBSOW-1530
**Release:** R24.10
**Priority:** HIGH

## Functional Requirements
| ID | Requirement | Priority | Category |
|----|-------------|----------|----------|
| FR-001 | Support email notifications for treatments | High | Notification |
| FR-002 | Support SMS notifications for treatments | High | Notification |
| FR-003 | Customer preference for notification channel | Medium | Self-care |

## Impacted Systems
- **HUB Billing** - Add notification channel selection
- **Email Service Provider** - New integration
- **SMS Gateway** - New integration
```

**Analysis Output:**
```json
{
  "sowId": "HUBSOW-1530",
  "release": "R24.10",
  "priority": "HIGH",
  "requirements": [
    {
      "id": "FR-001",
      "description": "Support email notifications for treatments",
      "priority": "High",
      "category": "Notification"
    }
  ],
  "impacts": [
    {
      "doc": "use-cases/treatments.md",
      "docType": "FS",
      "confidence": "high",
      "matchedKeywords": ["treatment", "notification", "billing"],
      "score": 60
    },
    {
      "doc": "interface-agreements/email-service-provider.md",
      "docType": "IA",
      "confidence": "high",
      "reason": "New integration: Email Service Provider",
      "suggestCreate": true
    }
  ]
}
```

---

## Keyword Extraction

### KE-001: Domain-Specific Keywords

```javascript
const DOMAIN_KEYWORDS = {
  billing: ['bill', 'invoice', 'payment', 'charge', 'arrears', 'balance'],
  treatment: ['treatment', 'payment plan', 'suspension', 'service break'],
  notification: ['email', 'sms', 'letter', 'notification', 'alert'],
  subscription: ['subscription', 'activate', 'deactivate', 'modify', 'provision'],
  network: ['network', 'ocs', 'netcracker', 'provision', 'deregister'],
  customer: ['customer', 'subscriber', 'account', 'profile']
};

function extractKeywords(sowContent) {
  const keywords = [];
  const contentLower = sowContent.toLowerCase();
  
  for (const [category, terms] of Object.entries(DOMAIN_KEYWORDS)) {
    for (const term of terms) {
      if (contentLower.includes(term)) {
        keywords.push({
          term: term,
          category: category,
          frequency: (contentLower.match(new RegExp(term, 'g')) || []).length
        });
      }
    }
  }
  
  // Sort by frequency
  return keywords.sort((a, b) => b.frequency - a.frequency);
}
```

---

## Test Cases

### TC-001: Extract SOW Metadata
```javascript
test('should extract complete SOW metadata', () => {
  const sow = readFile('sows/hubsow-1530.md');
  const metadata = extractSowMetadata(sow);
  
  expect(metadata.sowId).toBe('HUBSOW-1530');
  expect(metadata.release).toBe('R24.10');
  expect(metadata.priority).toBe('HIGH');
});
```

### TC-002: Detect Use Case Impacts
```javascript
test('should detect high-confidence use case impacts', () => {
  const sowData = parseSow('sows/hubsow-1530.md');
  const useCases = loadUseCases();
  
  const impacts = detectUseCaseImpacts(sowData, useCases);
  
  expect(impacts).toContainEqual({
    doc: 'use-cases/treatments.md',
    docType: 'FS',
    confidence: 'high'
  });
});
```

### TC-003: Conflict Detection
```javascript
test('should detect conflicting SOW releases', () => {
  const impacts = [
    { doc: 'use-cases/treatments.md', sowRelease: 'R24.9' },
    { doc: 'use-cases/treatments.md', sowRelease: 'R24.10' }
  ];
  
  const conflicts = detectSectionConflicts(impacts, 'R24.9');
  
  expect(conflicts).toHaveLength(1);
  expect(conflicts[0].action).toBe('defer');
  expect(conflicts[0].latestSow).toBe('R24.10');
});
```

---

## Integration Points

### With Python Scripts
```python
# analyze_treatments_sows.py
from skills.sow_analysis import (
    extract_sow_metadata,
    extract_functional_requirements,
    detect_use_case_impacts
)

def analyze_sow_document(sow_path):
    sow_content = read_file(sow_path)
    
    # Use skill for extraction
    metadata = extract_sow_metadata(sow_content)
    requirements = extract_functional_requirements(sow_content)
    
    # Load existing docs
    use_cases = load_all_use_cases()
    
    # Detect impacts using skill logic
    impacts = detect_use_case_impacts(
        {'content': sow_content, 'metadata': metadata},
        use_cases
    )
    
    return generate_analysis_report(metadata, requirements, impacts)
```

---

## Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 1.0.0 | 2026-01-27 | Initial skill definition | Dan Grecu |

---

## Related Skills
- `ccb-hu-sow-impact-mapping` - Impact tracking and mapping
- `ccb-hu-use-case-schema` - Use case document structure
- `interface-agreement-schema` - IA document structure

---

## Notes
- This skill provides the logic used by @docs agent for SOW analysis
- Python implementation: `analyze_treatments_sows.py`, `analyze_treatments_detailed.py`
- Confidence scoring thresholds are calibrated based on historical analysis accuracy

<required>
**On activation:**
1. Use `manage_todo_list` to plan SOW analysis steps — mark in-progress before starting, completed immediately after finishing.
2. Extract metadata and functional requirements from the SOW document.
3. Perform impact detection, keyword matching, and conflict analysis.
4. Produce structured output with categorised requirements and findings.
</required>
