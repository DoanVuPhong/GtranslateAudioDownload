---
name: ccb-hu-code-review
description: "Use when reviewing code quality with technical rigor, providing evidence-based feedback, and verifying completion claims. Triggered before PRs, after implementing features, when claiming task completion, or for subagent reviews."
argument-hint: "[file-path|JIRA-ticket|plan-folder|PR-url]"
---

# Code Review

Guide proper code review practices emphasizing technical rigor, evidence-based claims, and verification over performative responses.

## Overview

Code review supports three distinct scenarios with auto-detection:

1. **File/Class Review** - Deep dive on specific files (e.g., `OrderService.java`)
2. **Plan Implementation Review** - Validate implementation against plan (e.g., `HTM-34445`)
3. **Pull Request Review** - Comprehensive PR analysis (e.g., GitHub PR URL)

Agent auto-detects scenario from input and follows appropriate protocol.

**Core Principles:**
- Technical correctness over social comfort
- Evidence before claims, always
- Verify before implementing feedback
- YAGNI, KISS, DRY in all recommendations

## When to Use

### Requesting Code Review
Trigger when:
- Completing tasks in subagent-driven development (after EACH task)
- Finishing major features or refactors
- Before merging to main branch
- Stuck and need fresh perspective
- After fixing complex bugs
- Before creating pull request

**Scenario Detection (Auto):**
- File path → File review (e.g., `Review OrderService.java`)
- JIRA code/plan folder → Plan review (e.g., `Review HTM-34445 implementation`)
- PR URL → PR review (e.g., `Review https://github.com/.../pull/1192`)

**References:**
- **File Review:** `references/file-review.md`
- **Plan Review:** `references/plan-review.md`
- **PR Review:** `references/pr-review.md`
- **General Process:** `references/requesting-code-review.md`

### Receiving Feedback
Trigger when:
- Receiving code review comments from any source
- Feedback seems unclear or technically questionable
- Multiple review items need prioritization
- External reviewer lacks full context
- Suggestion conflicts with existing decisions

**Reference:** `references/code-review-reception.md`

### Verification Gates
Trigger when:
- About to claim tests pass, build succeeds, or work is complete
- Before committing, pushing, or creating PRs
- Moving to next task
- Any statement suggesting success/completion
- Expressing satisfaction with work

**Reference:** `references/verification-before-completion.md`

## Quick Decision Tree

```
SITUATION?
│
├─ Need code review
│  ├─ Specific file? → ccb-hu-code-reviewer with file path
│  ├─ Plan implementation? → ccb-hu-code-reviewer with JIRA/plan folder
│  └─ Pull request? → ccb-hu-code-reviewer with PR URL
│
├─ Received feedback
│  ├─ Unclear items? → STOP, clarify first
│  ├─ From user? → Understand, implement
│  └─ External? → Verify technically first
│
└─ About to claim completion
   ├─ Have evidence? → State WITH evidence
   └─ No evidence? → RUN verification first
```

## Skill Components

This skill consists of modular protocols. Load appropriate reference based on situation:

### 1. Requesting Code Review
Load: `references/requesting-code-review.md`
**Use when:** Need review of file, plan implementation, or PR

**Scenario-Specific References:**
- File review: `references/file-review.md`
- Plan review: `references/plan-review.md`
- PR review: `references/pr-review.md`

### 2. Receiving Feedback
Load: `references/code-review-reception.md`
**Use when:** Processing review comments, unclear feedback, external suggestions

### 3. Verification Gates
Load: `references/verification-before-completion.md`
**Use when:** About to claim completion, success, or pass status

## Quick Reference

**Requesting Code Review:**
```
runSubagent(
  agentName: "ccb-hu-code-reviewer",
  prompt: "[file path | JIRA code | PR URL]",
  description: "Code review"
)
```

**Examples:**
- File: `Review OrderService.java`
- Plan: `Review HTM-34445 implementation`
- PR: `Review https://github.com/.../pull/1192`
- With tests: `Review HTM-34445 and run tests`

**Receiving Feedback:**
- Pattern: READ → UNDERSTAND → VERIFY → EVALUATE → RESPOND → IMPLEMENT
- No performative agreement
- Verify external feedback technically
- If unclear: STOP and clarify ALL items first

**Verification Gates:**
- Iron Law: NO CLAIMS WITHOUT FRESH EVIDENCE
- Gate: IDENTIFY → RUN → READ → VERIFY → THEN claim

## Integration with Workflows

- **Subagent-Driven:** Review after EACH task, verify before next
- **Pull Requests:** Verify tests pass, invoke ccb-hu-code-reviewer before merge
- **General:** Apply verification gates before any status claims

## Review Coverage Checklist

For complex changes and pull requests, cover these areas when relevant:

- Static health: lint, format, type check, compile, dry-run, changed-file tests, conflict markers, generated noise, and unrelated churn.
- Correctness and security: requirements, plan alignment, YAGNI, KISS, DRY, OWASP/SAST-sensitive paths, error handling, observability, and public contracts.
- Reuse and workflow: missed reuse, unnecessary abstractions, method maps, workflow maps, async boundaries, downstream effects, and handoff artifacts.
- Integration and configuration: environment variables, config keys, credentials boundaries, certificates, build steps, artifacts, deployment behavior, and runtime behavior.
- Residual risk: likely regressions, unverified areas, evidence supporting the conclusion, and post-merge watch points.

## Failure Review Checklist

For flaky tests, retry logic, timeout changes, runtime recovery, or failed validation, use `ccb-hu-failure-intelligence` and verify these points when relevant:

- Classification: deterministic bug, flaky test, async timeout, environment, dependency, data state, or unknown with a next diagnostic step.
- Evidence: logs, test output, artifacts, screenshots, metrics, rerun result, or reproduction notes support the classification.
- Async boundary: retry or timeout changes identify the queue, job, event, polling loop, external system, or other delayed boundary.
- Fix type: product fix, test fix, config fix, data fix, retry or timeout adjustment, or investigation-only result is clear.
- Residual risk: passing reruns are not treated as proof of a fix without root-cause evidence, and deterministic defects are not hidden as flaky behavior.

## Nova-RAG Integration

Use nova-rag MCP tools to enhance code reviews with cross-repository context from 21 indexed repositories (34,000+ files including `.java`, `.sql`, `.pck`, `.vb`).

### When to Use Nova-RAG During Reviews

- **Cross-repo impact**: Modified class/method may be used in other repositories beyond `grep_search` scope
- **Pattern validation**: Verify new code follows established patterns by searching for similar implementations
- **Security comparison**: Check how similar security-sensitive operations are handled elsewhere
- **Database change review**: Validate SQL/PL/SQL changes against actual table DDL and package logic
- **Duplication detection**: Search for existing implementations before flagging missing abstractions

### Nova-RAG Query Patterns for Reviews

```
# Cross-repo usage search for a class or method
mcp_nova-rag_search(query="OrderService processOrder", filters={"file_extension": [".java"]})

# Validate PL/SQL package changes against existing patterns
mcp_nova-rag_search(query="pkg_so procedure", filters={"file_extension": [".pck"], "source_name": ["cis-hu-tm-server"]})

# Check database schema for reviewed SQL changes
mcp_nova-rag_search(query="CREATE TABLE orders_status", filters={"file_extension": [".sql"]})

# Get full file when search snippet is insufficient (use scope + identifier from search results)
mcp_nova-rag_get_chunks(scope="<scope_from_result>", identifier="<content_id_or_file_path>")
```

## Core Principles

**Technical rigor over social performance**
- Verify. Question. Then implement.
- Evidence. Then claim.
- YAGNI, KISS, DRY always.

<required>
**On activation:**
1. Use `manage_todo_list` to plan review steps — mark in-progress before starting, completed immediately after finishing.
2. Auto-detect review scenario from input (file path → file review, JIRA → plan review, PR URL → PR review).
3. Load the appropriate reference file for the detected scenario.
4. Apply verification gates before any completion claims — no claims without fresh evidence.
</required>
