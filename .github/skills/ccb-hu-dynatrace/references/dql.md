# DQL Quick Reference

## Core Commands
| Command | Use |
|---|---|
| `fetch logs/spans/events/user.events/security.events` | Load data |
| `filter field == "val"` | Exact match |
| `filter matchesPhrase(f, "text")` | Text search |
| `filter contains(f, "sub")` | Substring |
| `filter f in ["a","b"]` | Array membership |
| `summarize count() / avg(x) / percentile(x,95)` | Aggregate |
| `fieldsAdd name = entityName(dt.entity.service)` | Resolve entity name |
| `sort field desc \| limit N` | Order + cap |
| `dedup {key}, sort:{timestamp desc}` | Latest snapshot per key |
| `expand array_field` | Unnest arrays into rows |
| `timeseries metric, from:now()-Xh` | Time-series aggregation |

## Service Naming — ALWAYS use `entityName()`
```dql
// ✅ Works across all instrumentation
| fieldsAdd service_name = entityName(dt.entity.service)
// ❌ OTel only — never use for filtering
| filter service.name == "payment"
```

## Timeframes by Use Case
| Use Case | Range |
|---|---|
| Incident / live | `now()-1h` to `now()-4h` |
| Deployment | ±1h around deploy time |
| Error triage | `now()-24h` |
| Performance baseline | `now()-7d` |
| Security / compliance | `now()-30d` |
| Vulnerability state | `now()-7d` |

## Rate Normalization
```dql
timeseries sum(dt.service.request.count, scalar:true, rate:1s)  // per-second, comparable
```

## Common Pitfalls
```dql
// ❌ LIKE not supported → use contains() or matchesPhrase()
// ❌ round(x, 2)        → use round(x, decimals:2)
// ❌ from: outside timeseries block → include from: inside timeseries {}
// ❌ Aggregate security events over time → use two-step latest-scan pattern (see workflows-security.md)
```

## Exception Analysis (mandatory for incidents)
```dql
fetch spans | filter request.is_failed == true and isNotNull(span.events)
| expand span.events
| filter span.events[span_event.name] == "exception"
```

## Field Discovery
```dql
fetch dt.semantic_dictionary.fields
| filter matchesPhrase(name, "search_term") and stability == "stable"
| fields name, type, description | sort name
```
