---
name: ccb-hu-method-selection
description: "Use when writing or refactoring code, tests, automation, scripts, SQL, UI components, or integration glue. Triggered to discover existing reusable methods, avoid duplication, choose established helpers/templates, and decide when new abstraction is justified."
---

## When to Use

- Before writing or refactoring code, tests, automation, or scripts
- When needing to discover existing reusable methods or helpers
- When deciding whether a new abstraction is justified


# Method Selection

Use this skill before generating new implementation logic. Its purpose is simple: search and reuse proven project methods before creating new ones.

## Selection Workflow

1. Identify the flow steps and expected outputs.
2. Search for existing methods, helpers, components, scripts, tests, templates, or page objects by action and domain.
3. Search examples of similar usage in the current repository and indexed repositories.
4. Build a method map.
5. Mark real gaps explicitly.
6. Create new code only for real gaps or meaningful orchestration glue.

## Reuse Before Create Gate

For non-trivial implementation, test, automation, script, SQL, or UI work, pass this gate before adding new helpers or abstractions.

Required evidence:

- searched current module or feature area
- searched shared helpers, libraries, components, scripts, templates, fixtures, or page objects
- checked examples in tests or docs
- built a method map for each important flow step
- justified every new method, helper, component, script, template, or abstraction

Decision rule:

```text
IF an existing candidate covers the same action with stable inputs and outputs
THEN reuse or lightly wrap it
ELSE create the smallest missing glue at the correct ownership boundary
```

Reviewer rule:

- Missing method map is a review finding for complex work.
- Duplicated helper logic is a review finding unless the new copy is intentionally isolated.
- New generic abstractions require more than one real call site or a documented boundary reason.

## Method Map Template

```text
Flow step: <business_or_technical_step>
Domain/module: <domain_or_module>
Existing candidates:
  - <method_helper_component_script_template> | <file_or_package> | <why_it_fits>
Selected method: <existing_method_or_new_method>
Inputs required: <arguments_data_config_templates>
Outputs produced: <state_artifact_return_value>
Validation checkpoint: <unit/integration/api/db/ui/async/artifact checkpoint>
New code needed: yes/no
Reason if yes: <missing orchestration glue, missing assertion, missing wrapper, missing adapter>
```

## Search Priority

Adapt locations to the project, but follow this order:

| Priority | Search target | Use for |
| --- | --- | --- |
| 1 | Current module/package/folder | Local conventions and direct reuse |
| 2 | Shared libraries/helpers/components | Existing abstractions and utilities |
| 3 | Tests and fixtures | Expected behavior and usage examples |
| 4 | Scripts/templates/config | Existing operational patterns |
| 5 | Documentation/specs/plans | Intent, constraints, and historical decisions |
| 6 | Nova-RAG indexed repositories | Cross-repo patterns, schemas, and proven implementations |

## Selection Criteria

Prefer an existing method when it:

- already performs the same business or technical action
- has stable arguments and outputs
- is used by current passing tests or production paths
- follows local naming and ownership conventions
- avoids duplicating low-level setup, API, DB, UI, or file logic
- can be composed with light wrapper glue

Create a new method only when:

- no existing method covers the action
- a wrapper is needed to compose several existing methods
- assertion or validation logic is missing for a new checkpoint
- a new adapter is needed at a clear boundary
- the new method improves reuse across multiple call sites

## Common Reuse Checks

Before writing 3+ lines of boilerplate, search for an existing helper. Common examples:

- connection/session setup
- authentication and authorization wrappers
- database query helpers
- API client wrappers
- file upload/download helpers
- UI page object setup
- config/env loading
- retry/polling utilities
- report/evidence generation scripts

## Domain Packages

Domain packages may add their own anchors and search priorities. Keep those anchors in the domain package, not in this generic skill.

Examples:

- Robot Framework keyword anchors belong in an automation domain package.
- Product-specific SOAP templates belong in that product's package.
- Job orchestration naming rules belong in the domain or automation package that owns them.

## Anti-Patterns

- Do not duplicate an existing helper because its name is imperfect.
- Do not create a generic abstraction before there are real repeated call sites.
- Do not inline low-level DB/API/UI/connection setup when reusable helpers exist.
- Do not guess table, column, endpoint, property, or config names; verify in code or docs.
- Do not hide important domain state behind vague wrappers.

<required>
I always use manage_todo_list to track multi-step tasks. I mark tasks in-progress before starting, completed immediately after finishing.
</required>
