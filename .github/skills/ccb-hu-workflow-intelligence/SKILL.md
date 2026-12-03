---
name: ccb-hu-workflow-intelligence
description: "Use when planning, implementing, testing, reviewing, or debugging flows with sequencing, dependencies, async boundaries, retries, downstream effects, validation checkpoints, or handoffs between agents."
---

## When to Use

- When planning or implementing multi-step technical flows
- When managing sequencing, dependencies, or async boundaries
- When reasoning about retries, downstream effects, or agent handoffs


# Workflow Intelligence

Centralize reusable workflow reasoning so orchestration logic is not duplicated across planners, developers, testers, reviewers, or domain packages.

Use this skill when a task involves:

- sequencing
- dependencies
- preconditions
- async boundaries
- retries and polling
- downstream effects
- validation checkpoints
- handoffs between agents
- cross-module or cross-system behavior

## Workflow Map

Represent complex flows as a structured map before implementation or execution.

```yaml
workflow: <workflow_name>
primary_owner: <agent_or_role>
domains:
  - <domain_or_module>
requires:
  - <precondition_or_prior_step>
steps:
  - id: <step_id>
    action: <business_or_technical_action>
    preferred_methods:
      - <existing_method_helper_script_or_tool>
    async_boundary: true|false
    produces:
      - <variable_state_artifact_or_record>
    validations:
      - <validation_checkpoint>
failure_modes:
  - <known_failure_mode>
handoff:
  next_agent: <agent_or_role>
  reason: <why_handoff_is_needed>
```

## Composition Rules

1. Select one primary owner for the current phase.
2. Load or reference multiple domain skills when a flow crosses modules.
3. Keep workflow reasoning in the workflow map, not buried inside generated code.
4. Identify async boundaries before choosing assertions or success criteria.
5. Attach validation checkpoints to the state produced by each step.
6. Define retry or polling only where the system is asynchronous or externally unstable.
7. Hand off execution, failure analysis, or evidence gathering to the right downstream owner.

## Validation Checkpoint Types

| Checkpoint type | Purpose | Typical owner |
| --- | --- | --- |
| `unit.*` | Validate isolated code behavior | developer / tester |
| `integration.*` | Validate module or service interaction | developer / tester |
| `api.*` | Validate API response or downstream side effect | tester / developer |
| `db.*` | Validate database state, schema, or generated records | tester / developer |
| `ui.*` | Validate browser or visible user state | tester |
| `async.*` | Validate queue, job, event, polling, or delayed state | tester / developer |
| `artifact.*` | Validate logs, reports, screenshots, build outputs, or evidence | tester / reviewer |

## Handoff Contract

When one agent depends on another agent's work, use report artifacts instead of implicit chat memory.

```text
Producer output: specs/{slug}/reports/{phase-or-topic}.md
Consumer input: read the producer output before starting dependent work
```

The report should include:

- scope and assumptions
- workflow map or task map
- dependencies and unresolved questions
- validation checkpoints
- known risks and likely failure modes
- recommended next owner

## Active Feature Context

Agents should use the active feature context when it exists so multi-agent work stays connected across sessions.

Default locations:

```text
.nova/context/active-feature.json
specs/{slug}/tasks.md
specs/{slug}/reports/
```

Process:

1. Read active context before planning, implementing, testing, reviewing, documenting, or committing.
2. State the active feature or report path briefly when it affects the work.
3. Write downstream summaries under `specs/{slug}/reports/` when another agent must consume the result.
4. Update active context only when the current agent owns the state transition.
5. Do not overwrite another agent's report; add a new phase-specific report instead.

Active context should track at least:

```json
{
  "activeFeature": "<slug>",
  "reportsPath": "specs/<slug>/reports/",
  "branch": "<git_branch>",
  "lastOwner": "<agent_or_role>",
  "lastReport": "specs/<slug>/reports/<phase>.md"
}
```

## Generic Routing Rules

Nova core agents should route by phase and let domain overlays add product-specific routes.

| Intent or phase | Default owner | Expected artifact |
| --- | --- | --- |
| research, discovery, external docs | `tm.researcher` | `reports/research.md` |
| architecture, design, task breakdown | `tm.planner` | `tasks.md`, `reports/plan.md` |
| implementation, refactor, bug fix | `tm.developer` | code changes, `reports/implementation.md` |
| QA strategy, tests, validation | `tm.tester` | tests, `reports/validation.md` |
| code quality, security, reuse review | `tm.code-reviewer` | `reports/review.md` |
| technical documentation | `tm.technical-doc` | docs changes, `reports/docs.md` |
| commit, branch, PR | `tm.gitmanager` | commit or PR summary |

Routing process:

1. Classify the request by phase.
2. Check active feature context and existing reports.
3. Select one primary owner for the next phase.
4. Load shared skills first, then domain overlay skills if the domain requires them.
5. Require a handoff report when the next owner depends on prior analysis, design, validation, or review.

Domain overlays may add routes, but should not replace generic Nova owners unless the task is truly domain-specific.

## Anti-Patterns

- Do not create one visible agent per workflow step.
- Do not place domain-specific flow logic directly in the orchestrator.
- Do not duplicate sequencing rules across planner, developer, tester, and reviewer prompts.
- Do not add retries before identifying the async boundary.
- Do not hide large procedural workflows in prose when a structured map would be clearer.
- Do not hand off work without an artifact path or concrete summary.

<required>
I always use manage_todo_list to track multi-step tasks. I mark tasks in-progress before starting, completed immediately after finishing.
</required>
