# QA Artefact Framework

This repository defines a structured QA framework for analysing, planning, and executing tests across complex domains.

## Where to start

| Goal | File |
|------|------|
| New to the framework | [artefact-taxonomy.md](artefact-taxonomy.md) |
| Writing a Step Library | [guides/test-step-library-writing.md](guides/test-step-library-writing.md) |
| Reviewing an existing artefact | [guides/test-step-library-review-checklist.md](guides/test-step-library-review-checklist.md) |
| Creating a Scenario Matrix | [guides/scenario-matrix-format-writing.md](guides/scenario-matrix-format-writing.md) |
| Agent communication style | [guides/agent-response-modes.md](guides/agent-response-modes.md) |

## Key principle

```
Domain Context  → explains why
Step Libraries  → explain how
Test Cases      → decide pass or fail
```

## Documentation Hierarchy

This repository follows a strict documentation hierarchy:

1. **Authority documents (canonical)** define truth and ownership.
2. **Guides (instructional)** explain how to apply the authoritative rules.
3. **References / entry points (navigation)** help readers find the right authority.

**Authority documents:**
- `artefact-taxonomy.md` — artefact roles, ownership boundaries, conflict resolution
- `../SKILL.md` — workflow order, pauses, and execution checkpoints

**Rule:** References and guides must defer authority decisions to `artefact-taxonomy.md` and `../SKILL.md`. They must not introduce new ownership or workflow interpretations.

## Folder naming convention

| Folder | Contains |
|--------|----------|
| `guides/` | How to write, review, or communicate — process and standards |
| `domain-context/` | System and business behaviour per domain |
| `test-step-libraries/` | Reusable execution steps and preconditions |
| `technical-artifacts/` | Payload schemas, file specs, and request/response skeletons |

---

### guides/

**Naming convention:** `*-writing.md` = how to write/create an artifact. `*-guide.md` = how to think, decide, or structure a process.

> **Planning** defines what should be tested and why.  
> **Writing** defines how test artifacts are structured.  
> Do not mix planning decisions with writing/format rules.

| File | Role |
|------|------|
| `guides/domain-context-writing.md` | Language, abstraction, and structure for domain context files |
| `guides/test-step-library-writing.md` | Conventions for test step library entries |
| `guides/testcase-writing.md` | Format rules, golden examples, and anti-patterns for test cases |
| `guides/requirement-analysis-guide.md` | Distills Jira requirements into testable logic |
| `guides/test-planning-guide.md` | Scenario extraction, consolidation, and coverage rules |
| `guides/scenario-matrix-format-writing.md` | Scenario Matrix presentation standard and templates |
| `guides/test-evidence-writing.md` | Test evidence Word document formatting and generation rules |
| `guides/technical-artifacts-writing.md` | Naming, structure, and rules for technical artifact files |

### technical-artifacts/

Payload schemas, file specs, and request/response skeletons. See [technical-artifacts-writing.md](guides/technical-artifacts-writing.md) for naming convention and folder structure.

## Key Principles

- **Domain context** = behavior (WHY & WHEN)
- **Step libraries** = execution (HOW & WHAT)
- **Guides** = planning decisions and writing standards
- **Technical artifacts** = shape and schema (WHAT FORMAT)

Do not mix responsibilities across layers.
