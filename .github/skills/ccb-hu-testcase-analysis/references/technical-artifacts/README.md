# Technical Artifacts

This folder contains **technical reference artifacts** used during test execution:
API payloads, file formats, schemas, and sample inputs/outputs.

**Purpose:**
- Define **payload and file structure** (XML, JSON, PSV, TXT)
- Provide **schema, skeletons, and examples** for reference only

**Guidelines:**
- Artifacts here do NOT define test logic or scenarios
- Test Step Libraries may reference these files, but must not embed them
- Test Cases provide concrete values based on these references

This folder supports execution, not planning or domain behavior.

---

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

**Type definitions:**
- **schema** (.md) — field definitions, rules, conditions
- **skeleton** (.xml/.json/.psv) — template with `{PLACEHOLDER}` values
- **sample** (.xml/.json/.psv) — concrete reference example

**Rules:**
- Always use kebab-case
- Always include artifact role (`request` / `response` / `error` / `file`)
- Always include type (`schema` / `skeleton` / `sample`)
- Never use story IDs, version suffixes (`v2`, `final`), or test-specific names
