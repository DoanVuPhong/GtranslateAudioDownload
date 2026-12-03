# Technical Artifacts Writing Guide

This document defines how technical artifacts (payloads, file formats, schemas) must be structured and maintained.

Technical artifacts describe **shape and structure**, not test logic.

---

## Scope

Technical artifacts include:
- API requests/responses (XML, JSON)
- File-based inputs/outputs (PSV, TXT, DAT)
- Error payloads and response samples

They do **NOT** define test scenarios, steps, or expected results.

## Artifact Types

Each interface may include up to 3 file types:

| Type | Purpose | Extension |
|------|---------|-----------|
| `schema` | Field definitions, rules, absence semantics, validation errors | `.md` |
| `skeleton` | Structural template with `{PLACEHOLDER}` values | `.xml` / `.json` / `.psv` |
| `sample` | Concrete reference example | `.xml` / `.json` / `.psv` |

Never combine multiple types into one file.

When in doubt, schema definitions take precedence over skeletons and samples. Do not infer rules from a sample that are not stated in the schema.

## Schema Structure (canonical)

A schema `.md` file should follow this section order:

1. **Baseline** — anchor scenario all variations reference
2. **Field Definitions** — elements/fields with path, type, mandatory, rules
3. **Field Presence Rules** — always / conditionally present / mutually exclusive
4. **Element Absence Semantics** — absent vs empty vs malformed behavior
5. **Scenario Variations** — delta changes from baseline
6. **Cross-Scenario Comparison** — side-by-side table
7. **Validation Rules & Errors** — rule → error mapping (non-exhaustive)

Not all sections are required for every artifact. Include only sections that apply.

## Schema vs Domain Context — Boundary Rules

Technical schemas define **what the system consumes**, not **what the system does**.

✅ A schema MAY describe:
- File or payload structure (fields, order, format)
- Mandatory / optional / conditional elements
- Absence vs empty semantics
- Structural validation errors (e.g. invalid format, missing required field)

❌ A schema MUST NOT describe:
- Processing flows, job steps, or execution order
- Batching, scheduling, retry, or rollback logic
- Business decisions (e.g. who is included, excluded, or retried)
- Thresholds or ratios that influence processing behavior

> If the statement would change when the processing implementation changes, it belongs in **Domain Context**, not in the schema.

## Rules

- Do NOT embed artifacts inside test step libraries
- Do NOT hard-code scenario-specific values in schema or skeleton files
- Do NOT reference Jira IDs, ACs, or test data IDs in artifacts
- Do NOT include test steps, expected results, or verification logic
- Step libraries reference artifacts via links but never embed content
- Test cases provide concrete values based on these references
- Do NOT infer or document system behavior beyond what is explicitly stated in schema sources

## Naming Convention

```
<system>-<interface>-<artifact>-<type>.<ext>
```

| Part | Meaning | Examples |
|------|---------|----------|
| `<system>` | Source system | `ows`, `ccs`, `nc`, `ocs`, `oakwood` |
| `<interface>` | API / flow / batch | `createorder`, `billingpartner`, `migration-input` |
| `<artifact>` | Object role | `request`, `response`, `error`, `file` |
| `<type>` | File purpose | `schema`, `skeleton`, `sample` |
| `<ext>` | Format | `.md`, `.xml`, `.json`, `.psv`, `.txt` |

For samples with multiple variants, append a scenario suffix:
`ows-createorder-request-sample-new-instore.xml`

**Forbidden in filenames:** story IDs, version suffixes (`v2`, `final`), generic names (`example1`, `test`).

## Folder Structure

```
technical-artifacts/
├── api/                    # API request/response references
│   └── <system>/
│       ├── <system>-<interface>-<artifact>-schema.md
│       ├── <system>-<interface>-<artifact>-skeleton.<ext>
│       └── <system>-<interface>-<artifact>-sample.<ext>
└── files/                  # Batch/migration file format specs
    └── <domain>/
        ├── <domain>-<interface>-<artifact>-schema.md
        ├── <domain>-<interface>-<artifact>-skeleton.<ext>
        └── <domain>-<interface>-<artifact>-sample.<ext>
```

## Completion Criteria

A technical artifact is considered complete when:
- Its type (`schema` / `skeleton` / `sample`) is explicit
- It can be referenced without adding test logic
- Removing or changing it does not require updating test scenarios

---

> **Schema explains. Skeleton builds. Sample illustrates.**
> Artifacts define structure, not behavior.
