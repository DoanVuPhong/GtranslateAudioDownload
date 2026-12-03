# Scenario Matrix Format Writing Guide

> **Status: EVOLVING** — This guide may be refined based on usage feedback.
> Audience: QA engineers writing or reviewing Scenario Matrices.

This document defines the current Scenario Matrix presentation standard for Business Analyst / stakeholder review. It focuses on **what is tested and what outcome is verified**, not detailed step design.

**Scope note:** Scenario Matrix is a **human-review artefact**.
Audience: BA / PM / QA.
It optimizes readability, not traceability.

**UX principle (follow strictly):**
If a column does not read naturally to a business user, rename it.

**Design one-liner (frozen):**
Scenario Matrix should read like a sequence of situations, events, and outcomes — not test variations and triggers.

**Repository standard rule (Standard v2 — frozen):**
- Scenario Matrix (JSON/Markdown/Excel) MUST NOT include AC IDs or Execution Paths.
- Traceability lives in Requirement Analysis + Test Case Skeleton.
- Markdown and Excel MUST be consistent: same scenario content, same columns.

---

## Output Files

Scenario Matrix is story-scoped.

| File | Purpose |
|------|---------|
| `test/{SOW-Code}/{Jira-ID}/{Jira-ID}-scenario-matrix.json` | Source of truth for Scenario Matrix and Excel export |
| `test/{SOW-Code}/{Jira-ID}/{Jira-ID}-scenario-matrix.md` | Fast review copy generated from JSON before Excel export |
| `test/{SOW-Code}/{SOW-Code} - {Account-Name} - Scenario-Matrix.xlsx` | Excel export generated from the Scenario Matrix JSON |

---

## Standard Presentation (Golden Template)

**HTM-34446 defines the standard presentation.**

Agent MUST always generate Scenario Matrix using this single table format:

`# | Feature | Summary | Test Conditions | Preconditions | Trigger Event / When | Expected Outcome`

🚫 MUST NOT include:
- AC column
- Paths column
- Internal traceability section

**Important:** Scenario Matrix format selection must be driven by how behavior differs between scenarios, not by how many columns look convenient.
If formats **A** and **B** both seem acceptable, choose **A**.

---

### Step 3 — Content depth rule (applies to ALL formats)

**Scenario Matrix level (include):**
- Scenario name — business-meaningful
- Conditions / preconditions — state and inputs (HOW-lite)
- Test Action — trigger at integration/UI level
- Expected Outcome — observable system behavior or state change

**Test Case level (do NOT include):**
- Step-by-step sequences
- Field-level payload construction details
- Tool mechanics (where to click, which log query, etc.)

---

## Language & Wording Rules (Scenario Matrix)

**Purpose:** keep Scenario Matrix at **WHAT + HOW-lite** level and readable for BA/PM/QA.

### Use

- **Outcome-oriented verbs**: returns, completes, triggers, records, remains, rejects.
- **Business-meaningful nouns**: order, request, validation, event, state, lifecycle.
- **Observable outcomes**: “HTTP 200 returned”, “order reaches terminal state”, “error recorded”, “no state change”.
- **Neutral phrasing** a BA/PM can understand without knowing tools or modules.

### Avoid

- **Step-by-step language**: “Step 1/2/3”, click/navigate, exact verification steps.
- **Low-level technical details**: headers, query params, TLS versions, payload field lists, schema/table names.
- **Internal implementation references**: module names, class names, internal codes (unless your BA/PM explicitly uses them).
- **Execution-jargon terms** that require internal diagrams to understand: leg, handler, pipeline, processor, worker.
- **Non-observable claims**: “processed correctly”, “handled gracefully” (without stating what is actually observed).

### Rule of Thumb

If a sentence could be copied directly into a runnable test case step, it does not belong in the Scenario Matrix.

If you need to explain a word (e.g., “what does this mean?”), it likely does not belong in the Scenario Matrix.

### Examples

Good:
- “Submit order → credit check triggered → HTTP 200 returned → Application ID stored.”
- “Reprocess after terminal state → event recorded → no decision action triggered.”

Too detailed:
- “Verify request headers/query params and confirm TLS 1.2.”
- “Inspect payload fields to confirm client_sequence/client_listener values.”

Rewrite example (avoid “leg”):
- ❌ “Leg: Application or Reprocess”
- ✅ “Call Step: Application or Reprocess” (or “Request Type: Application or Reprocess”)

---

## Compact / Shorthand Writing (Recommended)

If the Scenario Matrix reads “correct but too wordy”, prefer compact shorthand. This improves scanability in both Markdown and Excel.

### Allowed shorthand

- Use symbols to show flow/causality: `→`, `@`, `=`, `/`, `;`.
- Keep **Preconditions / Data** as a short list (semicolon-separated or short bullets).
- Keep **Expected Results** as short bullets (3–5 lines). Prefer short phrases over full sentences.

### Keep it readable

- Shorthand must still be understandable by BA/PM. If a reviewer asks “what does this mean?”, rewrite.
- Avoid introducing new jargon terms (e.g., leg/handler/pipeline). Use plain labels like `Call Step`, `HTTP`, `order terminal`.

### Example (compact but readable)

- Preconditions / Data: `TU active provider; IF_01 token OK; client_sequence/client_listener configured; TU mock=200`
- Trigger: `Submit order → credit check`
- Expected: `TU returns 200; Application ID stored (linked to order); mapping spec OK (spot-check); result associated to order`

---

## Expected Outcome Writing Rules

- MUST be a bullet list (3–5 bullets ideal)
- Each bullet is one observable outcome
- Avoid long sentences joined by “and”

## Preconditions Writing Rules

- MUST be a bullet list
- Short phrases; state/data only (no step-by-step)

Example:
```
- API request sent referencing batch file
- Status set to Sent; SentDate=now
- Success file processed; status Complete
```

---

## JSON Validation Checklist

Before generating Excel, verify your JSON has ALL required fields:

- [ ] Root level: `jira_id`, `title`, `account`, `summary`, `scenarios`
- [ ] Summary object contains:
  - [ ] `epic`, `tester`, `team`, `version`
  - [ ] **`stories` array with at least 1 story** ⚠️ Most commonly forgotten!
  - [ ] Each story has: `id`, `description`, `owner`, `sheet`
- [ ] Scenarios array contains:
  - [ ] Each scenario has: `number`, `ac`, `category`, `summary`, `conditions`, `expected`
  - [ ] `conditions` object has relevant condition key-value pairs

**Common Mistakes:**
- ❌ Missing `stories` array → Summary sheet will have NO story information
- ❌ Empty `scenarios` array → No test scenarios in Excel
- ❌ Missing `number` field in scenarios → Scenarios won't be numbered correctly

---

## JSON Structure (REQUIRED for Excel Generation)

> JSON should follow this exact structure for the Excel generator to work:

### Required Root Fields

```json
{
  "jira_id": "HTM-XXXXX",              // REQUIRED
  "title": "Story Title",               // REQUIRED
  "account": "Account Name - Description - (SOW)",  // REQUIRED
  "summary": {                          // REQUIRED object
    "epic": "HTM-XXXXX - Epic Name",    // REQUIRED
    "tester": "Tester Name",            // REQUIRED
    "team": "System Test",              // REQUIRED
    "sprint": "Sprint Name or empty",   // Optional (can be "")
    "version": "Release X.Y",           // REQUIRED
    "notes": "Additional notes",        // Optional (can be "")
    "stories": [                        // ⚠️ REQUIRED array - DO NOT OMIT
      {
        "id": "HTM-XXXXX",              // Story Jira ID
        "description": "Story description",  // Story title/summary
        "owner": "Tester Name",         // Story tester/owner
        "sheet": "HTM-XXXXX"            // Sheet name (usually same as id)
      }
    ]
  },
  "scenarios": [ /* scenario array */ ]  // REQUIRED array
}
```

**⚠️ Common Mistake:**
Missing `stories` array in `summary` object will cause Summary sheet to have NO story information. Always include at least one story entry.

**Example with current story:**
```json
"summary": {
  "epic": "CHSOW-140 - CCS Migration",
  "tester": "Lucas Tran",
  "team": "System Test",
  "sprint": "",
  "version": "Release 26.3",
  "notes": "Test scenarios grouped into 3 tables",
  "stories": [
    {
      "id": "HTM-35289",
      "description": "CCSMIG - OM_02 - Ordering Web Services (OWS) Changes – Add to Cohort",
      "owner": "Lucas Tran",
      "sheet": "HTM-35289"
    }
  ]
}
```

### Matrix Format (Option 1) - Scenarios Array

```json
"scenarios": [
  {
    "number": 1,
    "ac": "AC_01",
    "category": "Positive",
    "summary": "Scenario summary",
    "conditions": {
      "Deal Type": "SIMO",
      "Tariff CPI": "Yes",
      "Account Type": "Standard"
    },
    "expected": "Expected result"
  }
]
```

### Single Column Format (Option 2) - Scenarios Array

```json
"scenarios": [
  {
    "number": 1,
    "ac": "AC_01",
    "category": "Positive",
    "summary": "Scenario summary",
    "conditions": {
      "Preconditions": "Deal Type = SIMO, Tariff CPI = Yes"
    },
    "expected": "Expected result"
  }
]
```

---

## Generate Excel

```bash
python .github/skills/testcase-analysis/scripts/generate_scenario_matrix_excel.py --data test/{SOW-Code}/{Jira-ID}/{Jira-ID}-scenario-matrix.json
```

**Note:** Avoid specifying `--output` unless you have a special reason; the generator auto-builds a consistent filename from the `account` field.

---

## Workflow Prompts (agent)

After creating the Scenario Matrix JSON:

```
I have created the Scenario Matrix file. Would you like to export it to Excel?
```
