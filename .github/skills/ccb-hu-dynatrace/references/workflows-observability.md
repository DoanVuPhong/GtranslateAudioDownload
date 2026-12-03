# Dynatrace Observability Workflows

## Workflow 1: Incident Response & Root Cause Analysis

1. List active Davis problems: `list_problems` tool
2. **MANDATORY** — expand `span.events` to find exception root cause:
```dql
fetch spans, from:now()-4h
| filter request.is_failed == true and isNotNull(span.events)
| expand span.events
| filter span.events[span_event.name] == "exception"
| summarize exception_count = count(), by: {
    service_name = entityName(dt.entity.service),
    exception_message = span.events[exception.message],
    exception_type = span.events[exception.type]
}
| sort exception_count desc
```
3. Correlate: `fetch logs, from:now()-4h | filter loglevel == "ERROR"`
4. Report: exception message, file/line, trace ID, affected users, error rate %

---

## Workflow 2: Deployment Impact Analysis

Define `BEFORE` (−30m→deploy) and `AFTER` (deploy→+30m) windows, then compare:
```dql
timeseries {
  total = sum(dt.service.request.count, scalar:true),
  failed = sum(dt.service.request.failure_count, scalar:true)
}, by:{dt.entity.service}, from:"TIMEFRAME"
| fieldsAdd service_name = entityName(dt.entity.service)
| fieldsAdd error_rate = (failed / total) * 100
```
Also compare P50/P95/P99 latency. **HEALTHY:** error delta <1%, latency delta <20%.

---

## Workflow 3: Production Error Triage

```dql
// Backend — last 24h
fetch spans, from:now()-24h
| filter request.is_failed == true and isNotNull(span.events)
| expand span.events | filter span.events[span_event.name] == "exception"
| summarize exception_count = count(), by: {
    service_name = entityName(dt.entity.service),
    exception_type = span.events[exception.type]
}
| sort exception_count desc | limit 20

// Frontend — last 24h
fetch user.events, from:now()-24h | filter error.type == "exception"
| summarize occurrences = count(),
    affected_users = countDistinct(dt.rum.instance.id, precision:9)
| sort occurrences desc | limit 10
```
Categorise: **NEW / ESCALATING / CRITICAL / RECURRING**

---

## Workflow 4: Performance Regression Detection

```dql
timeseries {
  p95 = percentile(dt.service.request.response_time, 95, scalar:true),
  rps = sum(dt.service.request.count, scalar:true, rate:1s),
  error_rate = sum(dt.service.request.failure_count, scalar:true, rate:1m),
  cpu = avg(dt.host.cpu.usage, scalar:true)
}, by:{dt.entity.service}, from:now()-2h
| fieldsAdd service_name = entityName(dt.entity.service)
```
Regression thresholds: P95 **>20% increase** | error rate **>2× baseline** | CPU sustained **>80%**. Correlate timestamp with recent deployments.
