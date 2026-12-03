# UAT Evidence Gathering Patterns

Tactical search patterns and verification steps used during Phase 1 research.
Referenced from `process.md` steps 1a, 1b, 1e, 1f, 1g, 1h.

---

## Nova RAG Search Patterns

> **Note:** The filter key names below (e.g. `content_type`, `path_contains`) are illustrative. Confirm exact filter parameter names from the `discover_index(top_only=false)` output before your first search call. Adjust keys if the API uses different names (e.g. `path`, `file_path`, `scope`).

### UAT Historical Documents (Step 1a)

Search for prior UAT plans, effort estimates, evidence packs, and sign-off records:

```
search(query="UAT plan estimate evidence sign-off", filters={content_type: "document", path_contains: "uat"})
search(query="user acceptance testing", filters={content_type: "document"})
```

Path filters to try: `uat-documents/`, `uat-estimates/`, `uat-evidence/`, `test-evidence/`.

**Before querying Nova RAG**, check the local workspace first:
- `ccb-hu-tm-uat-specs/estimates/` — prior UAT estimate files (instant, free)

### ReadyAPI Coverage Analysis (Step 1f)

Only **ReadyAPI (SmartBear)** test projects offset manual UAT effort. Search for:

```
search(query="ReadyAPI test suite project", filters={content_type: "code", file_extension: ".xml"})
search(query="SoapUI test assertion", filters={content_type: "code"})
```

Look for: `.xml` test project files, test suites with assertions, REST/SOAP service tests.

**Do NOT count Robot Framework tests** — they are engineering regression automation, not UAT.

### Integration Path Verification (Step 1g)

For each integration task from step 1c, verify implementation exists:

```
search(query="<integration-keyword> API endpoint contract", filters={content_type: "code"})
search(query="<integration-keyword> batch interface message", filters={content_type: "document"})
```

Identify: API contracts (OpenAPI/Swagger), batch job definitions, message queue configs, external service clients.

### Codebase Impact Search

When mapping requirements to code:

```
search(query="<requirement-keyword>", filters={content_type: "code", repo: "<target-repo>"})
search(query="<requirement-keyword>", filters={content_type: "document", repo: "<target-repo>"})
```

Always search BOTH `content_type=code` AND `content_type=document` to capture specs, runbooks, and READMEs alongside source.

---

## Database Verification Patterns (Step 1h)

Connect to `auto1` (non-production, read-only). Use `ccb-hu-sql-query` skill.

### Connection Sequence

1. `mcp_sqlcl-mcp-ser_connections_list` — verify `auto1` is available
2. `mcp_sqlcl-mcp-ser_connect` — connect to `auto1`
3. Execute queries (read-only SELECT only)
4. `mcp_sqlcl-mcp-ser_disconnect` — always disconnect when done

> Tool names come from the local MCP server id and may differ between workstations. Match by suffix
> (`_connections_list`, `_connect`, `_sql_run`, `_disconnect`) rather than assuming the exact prefix.

### Common Verification Queries

**Reference data availability:**
```sql
SELECT COUNT(*) FROM <table> WHERE <condition>;
```

**Test data existence:**
```sql
SELECT customer_ref, status FROM customer WHERE <test_data_criteria> AND ROWNUM <= 5;
```

**Data model compatibility:**
```sql
SELECT column_name, data_type FROM all_tab_columns WHERE table_name = '<TABLE>' AND owner = '<SCHEMA>';
```

**Integration configuration:**
```sql
SELECT * FROM configuration WHERE config_key LIKE '%<integration>%';
```

### Constraints
- **Read-only only** — never INSERT/UPDATE/DELETE/DDL
- Always disconnect after queries
- Never hardcode credentials — read from `data/env_configs/auto1.yml`
- Max 5 SQL queries per estimation run (see Research Stopping Criteria)

### SQLcl Failure Fallback

If SQLcl connection fails (timeout, credentials missing, connection refused, or `auto1` not listed in `connections_list`):

1. **Do NOT retry** more than once — a second failure confirms the issue.
2. Set `sqlcl_available = false`.
3. Apply −5% confidence deduction (per sizing-philosophy.md §Deductions — "SQLcl/DB verification unavailable").
4. **Skip all DB verification** in step 1h. Record in the Evidence Appendix: "SQLcl connection to auto1 unavailable — DB verification skipped."
5. **Proceed with remaining evidence** — do not block the estimate on DB access. Environment/data complexity assessment falls back to inference from requirements and Nova RAG documentation only.
6. In the output §Assumptions & Exclusions, note: "Test data availability not verified via DB — assumes adequate test data exists."

---

## Jira Search Patterns (Steps 1b, 1e)

### Source Ticket Analysis (Step 1b)

```
getJiraIssue(key="<TICKET-ID>")  → description, AC, labels, components, attachments, status
```

Follow: linked issues, parent/epic chain, child issues.

### UAT Historical Analog Search (Step 1e)

JQL patterns to find comparable tickets with UAT data:

```jql
project = HTM AND labels in (UAT, "acceptance-testing") AND component = "<component>" AND status = Done ORDER BY resolved DESC
```

```jql
project = HTM AND summary ~ "UAT" AND component = "<component>" AND status in (Done, Closed) ORDER BY resolved DESC
```

```jql
project = HTM AND issuetype = Sub-task AND summary ~ "UAT" AND parent in linkedIssuesOf("<TICKET-ID>") ORDER BY resolved DESC
```

For each analog found, extract: key, title, UAT duration (worklogs), defect count, retest cycles, sign-off elapsed time.

**Max 3 JQL queries** — stop if top 3 analogs identified.

---

## Local Filesystem Checks (Before Remote Queries)

Always check the local workspace before burning remote queries:

| What | Where to look | Tool |
|------|---------------|------|
| Prior UAT estimates | `ccb-hu-tm-uat-specs/estimates/` | `list_dir` / `read_file` |
| Dev estimates (scope context) | `ccb-hu-tm-specs/estimates/` | `list_dir` / `read_file` |
| IA/spec documents | `ccb-hu-tm-specs/ia/` | `list_dir` / `read_file` |
| Existing test evidence | `ccb-hu-tm-specs/` subfolders | `file_search` |

These checks are instant and free — always do them before Nova RAG or Jira queries.
