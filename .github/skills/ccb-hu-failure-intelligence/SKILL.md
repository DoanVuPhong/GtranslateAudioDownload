---
name: ccb-hu-failure-intelligence
description: "Use when analyzing failed tests, flaky behavior, rerun strategy, async timeouts, environment instability, missing artifacts, runtime validation failures, or recovery heuristics for Nova-TM execution triage."
---

## When to Use

- When analyzing failed tests or flaky behavior patterns
- When determining rerun strategy for unstable tests
- When diagnosing async timeouts or environment instability
- When investigating missing artifacts or runtime validation failures


# Failure Intelligence

Centralize failure reasoning so retry heuristics, async handling, and environment recovery patterns are not scattered across testers, reviewers, developers, and domain packages.

## Failure Analysis Model

```yaml
failure:
  symptom: <observable_error_or_behavior>
  source_artifact: <test_report|log|screenshot|db|runtime_metric|trace>
  likely_layer: <code|test|test_data|environment|system_under_test|async|dependency>
  confidence: <low|medium|high>
  rerun_candidate: true|false
  recovery_strategy: <rerun|fix_code|fix_test|fix_data|fix_env|escalate>
  evidence_required:
    - <artifact_query_log_or_command>
```

## Failure Categories

| Category | Indicators | Preferred owner |
| --- | --- | --- |
| Code defect | deterministic exception, failing unit assertion, regression in changed code | developer / reviewer |
| Test logic defect | missing fixture, invalid assertion, bad selector, wrong mock, wrong variable type | tester / reviewer |
| Test data defect | missing or stale data, invalid config, missing template, wrong environment fixture | tester |
| Async timeout | pending job/event/queue state, delayed downstream record, polling timeout | tester / developer |
| Environment instability | DB/service unavailable, certificate/config issue, browser or runner infrastructure issue | tester / developer |
| System defect | consistent business failure with valid data and stable environment | researcher / tester / developer |
| Flaky UI/runtime behavior | race condition, page load timing, intermittent external dependency | tester / developer |

## Rerun Heuristics

Rerun is appropriate when:

- failure is known flaky or infrastructure-related
- logs indicate timeout without deterministic assertion failure
- an external service or environment recovered after failure
- previous attempts show intermittent pass/fail behavior
- there is no compile, import, resource, or syntax error

Rerun is not appropriate when:

- compile, static analysis, or dry-run fails
- imports/resources/dependencies are missing
- deterministic assertion fails with valid data
- required test data was never created
- security/config files are missing
- logs point to a clear code defect

## Async Handling Rules

1. Capture baseline before submitting async work.
2. Avoid delay between baseline capture and submission.
3. Poll for records after the baseline, not globally latest records.
4. Separate waiting failure from business validation failure.
5. Record timeout thresholds and actual observed duration.
6. If async timeout recurs, classify environment/system/test strategy before adding more retries.

## Evidence Checklist

Collect enough evidence to distinguish code, test, data, environment, and system failures:

- failing test/build/job name
- branch, commit, suite, environment, and parameters
- relevant log excerpt or stack trace
- report artifact path
- screenshot/browser log for UI failures
- query result for state failures
- job/event/queue status for async failures
- rerun result if rerun was attempted

## Anti-Patterns

- Do not hide deterministic defects behind reruns.
- Do not increase timeouts without identifying the async boundary.
- Do not classify environment instability as flaky test behavior without evidence.
- Do not report root cause without source artifact evidence.

<required>
I always use manage_todo_list to track multi-step tasks. I mark tasks in-progress before starting, completed immediately after finishing.
</required>
