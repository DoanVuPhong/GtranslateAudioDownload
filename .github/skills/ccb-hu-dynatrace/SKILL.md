---
name: ccb-hu-dynatrace
description: "Use when querying Dynatrace observability and security data using DQL and Davis AI. Triggered for incident investigation, deployment impact analysis, production error triage, performance regression detection, release validation, or security vulnerability analysis."
argument-hint: "[query] [--incident|--deployment|--errors|--performance|--release|--security]"
---

## When to Use

- When investigating production incidents or deployment impact
- When triaging errors or detecting performance regressions
- When validating releases or analyzing security vulnerabilities
- When querying Dynatrace data using DQL or Davis AI


# Dynatrace Skill

Query Dynatrace for observability and security data via DQL or Davis AI MCP tools.

## Auto-Routing (no flag needed)

| Keywords in query | Load reference |
|---|---|
| problem, failure, down, crash | `references/workflows-observability.md` Workflow 1 |
| deploy, rollout, after deploy | `references/workflows-observability.md` Workflow 2 |
| exception, triage, what errors | `references/workflows-observability.md` Workflow 3 |
| slow, latency, performance, SLO | `references/workflows-observability.md` Workflow 4 |
| gate, health check, validate release | `references/workflows-security.md` Workflow 5 |
| CVE, vulnerability, compliance, OWASP | `references/workflows-security.md` Workflow 6 |
| DQL syntax, how to query | `references/dql.md` |

## MCP Tools Available

| Tool | Purpose |
|---|---|
| `execute_dql` | Run DQL queries against Grail |
| `list_problems` | Fetch active Davis AI problems |
| `list_exceptions` | Fetch exception list |
| `list_vulnerabilities` | Fetch open security vulnerabilities |
| `find_entity_by_name` | Resolve service/host entity IDs |
| `generate_dql_from_natural_language` | Translate NL to DQL |
| `execute_davis_analyzer` | Run Davis causal analysis |
| `chat_with_davis_copilot` | Ask Davis AI directly |
| `get_environment_info` | Get Dynatrace environment metadata |
| `get_kubernetes_events` | Fetch K8s cluster events |

## Output Format

```
## Dynatrace Analysis: [Topic]
**Workflow:** [name] | **Timeframe:** [range]
### Findings
### Business Impact -- Affected users: N | Error rate: X% | SLO: pass/warn/block
### DQL Queries Used
### Recommended Actions
```

## References

- `references/workflows-observability.md` -- Workflows 1-4 (incident, deployment, errors, performance)
- `references/workflows-security.md` -- Workflows 5-6 (release gate, security/compliance)
- `references/dql.md` -- DQL command reference, service naming, timeframes, common pitfalls

<required>
I always use manage_todo_list to track multi-step tasks. I mark tasks in-progress before starting, completed immediately after finishing.
</required>
