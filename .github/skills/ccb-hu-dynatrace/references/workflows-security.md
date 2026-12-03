# Dynatrace Security & Release Workflows

## Workflow 5: Release Validation & Health Gate

**Pre-deployment:**
```dql
fetch dt.davis.problems, from:now()-30m
| filter status == "ACTIVE" and not(dt.davis.is_duplicate)
| fields display_id, title, severity_level
```

**Post-deployment** (run 10–30min after deploy):
```dql
timeseries {
  error_rate = sum(dt.service.request.failure_count, scalar:true, rate:1m),
  p95_latency = percentile(dt.service.request.response_time, 95, scalar:true)
}, from:"DEPLOY_TIME + 10m", to:"DEPLOY_TIME + 30m"
```
Decision: ✅ **APPROVE** (no problems, SLO met) | ⚠️ **WATCH** (degraded, not critical) | 🚫 **BLOCK** (P1/P2 or SLO breach)

---

## Workflow 6: Security Vulnerability Response

**CRITICAL RULE — always use latest scan only (two-step):**

```dql
// Step 1: Get latest scan ID
fetch security.events, from:now()-30d
| filter event.type == "COMPLIANCE_SCAN_COMPLETED" AND object.type == "AWS"
| sort timestamp desc | limit 1
| fields scan.id

// Step 2: Query that scan only
fetch security.events, from:now()-30d
| filter event.type == "COMPLIANCE_FINDING" AND scan.id == "SCAN_ID_FROM_STEP_1"
| filter violation.detected == true
| summarize finding_count = count(), by:{compliance.rule.severity.level}
```

**Current vulnerability state (deduplicated):**
```dql
fetch security.events, from:now()-7d
| filter event.type == "VULNERABILITY_STATE_REPORT_EVENT"
| dedup {vulnerability.display_id, affected_entity.id}, sort:{timestamp desc}
| filter vulnerability.resolution_status == "OPEN"
| filter vulnerability.severity in ["CRITICAL","HIGH"]
```
Prioritize: CRITICAL → HIGH → MEDIUM → LOW. Map to CIS, PCI-DSS, HIPAA, SOC2.
