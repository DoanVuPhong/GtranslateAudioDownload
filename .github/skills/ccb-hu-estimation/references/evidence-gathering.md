# Evidence Gathering Patterns

## Tool Availability Verification

Run these checks at the start of Phase 1 (before step 1a):

```python
# 1. Nova RAG
healthcheck()  # Success = available. Error/timeout = mark "RAG unavailable"

# 2. Atlassian MCP
searchJiraIssuesUsingJql(jql="key = HTM-1", maxResults=1)  # 200 = available. Error = load skills/ccb-hu-jira-search/references/jira-fallback.md

# 3. SQLcl
mcp_sqlcl-mcp-ser_connections_list()  # Returns connections = available. Error = mark "DB unavailable"
```

> **Tool naming**: SQLcl MCP tool names are derived from the configured MCP server id and can differ between
> workstations. If `mcp_sqlcl-mcp-ser_*` is not present, look for the equivalently-suffixed tool
> (`*_connections_list`, `*_connect`, `*_sql_run`, `*_disconnect`) in the available tool list before
> concluding "DB unavailable". Do **not** silently skip DB verification because a hardcoded name did not resolve.

Record status: `{nova_rag: ok|unavailable, atlassian: ok|fallback, sqlcl: ok|unavailable}`. Reference this throughout Phase 1 to skip/adjust steps as needed.

## Nova RAG Codebase Search

Search **both** content types for each impacted area:

```
# Code search
search(query="<module/component>", filters={"content_type": "code", "source_name": ["cis-hu-tm-server"]})

# Document search (specs, runbooks, READMEs, design docs)
search(query="<topic>", filters={"content_type": "document"})

# Full file when snippets insufficient
get_chunks(scope="<scope>", identifier="<content_id_or_file_path>")
```

For each impacted area assess: coupling/dependencies, test seams, integration points (DB/Kafka/REST/batch), deployment config (Docker/ECS/Terraform).

### Result Relevance Floor

Nova RAG returns a relevance score per hit and **pads results up to the requested count**, so a query with
no real matches still returns hits sitting on the score floor.

- **Discard any hit scoring below 0.60.** Floor-scored results are padding, not evidence.
- **Never count a discarded hit** toward the `1e` confidence increment in `sizing-philosophy.md`, nor toward
  the *Codebase evidence* category of the Phase 1→2 gate.
- Before citing a hit, confirm it actually names a component, table, property key, domain code or code path
  that appears in the requirements. A hit from an unrelated corpus (compliance packs, vendor questionnaires,
  tables of dates/years, other clients' documents) is noise regardless of its score.
- If every hit for a requirement falls below the floor, record that requirement as **"no codebase evidence"**,
  widen its range, and take no confidence increment. Do **not** substitute a weak hit to make the gate pass.

## Analog Evidence Depth

Historical analogs (Jira tickets, Confluence pages, prior estimates) are the single strongest input to sizing.
They must be read at full depth:

- **Never derive an effort figure from a search result snippet.** `search`, `searchJiraIssuesUsingJql` and
  `searchConfluenceUsingCql` all return truncated excerpts. A snippet tells you a page exists; it does not
  tell you what it says.
- For every analog you intend to cite, open it: `getJiraIssue(key)` for tickets, `getConfluencePage(pageId)`
  (or `fetch(url)`) for pages, `get_chunks(...)` for RAG documents.
- Extract the **breakdown**, not just the total — which workstreams the figure covered, whether it was an
  estimate or an actual, and what the change direction was (add / modify / remove).
- If an analog cannot be opened, cite it as **"referenced, not verified"** and take no confidence increment
  for it.

## DB Verification (auto1, read-only)

Use `ccb-hu-sql-query` skill. Connect via `auto1`. **Never** run DML/DDL.

```sql
-- Check ETL extract configuration
SELECT ec.descr, ect.*, ectp.*
FROM extractconfig ec
JOIN extractconfigtable ect ON ec.extractconfigid = ect.extractconfigid
LEFT JOIN extractconfigtableprop ectp ON ect.extracttableid = ectp.extracttableid
WHERE ec.descr LIKE '%keyword%';

-- Verify domain codes exist
SELECT dc.domainkey, dc.code, dc.descr, dc.dnuflag
FROM domaincode dc
WHERE dc.domainkey = 'DOMAIN_KEY';

-- Check propertyset configuration
SELECT ps.pskey, ctl.*, ctlp.propertykey, ctlp.propvalchar
FROM propertyset ps
JOIN codetableline ctl ON ps.psid = ctl.psid
JOIN ctlineproperty ctlp ON ctl.codetablelineid = ctlp.codetablelineid
WHERE ps.pskey = 'CODE_TABLE_KEY';
```

Query confirms data/path exists → reduce uncertainty. Gap found → validate or upsize estimate. Either way, **confidence increases**.
Always disconnect: `mcp_sqlcl-mcp-ser_disconnect`

## Hidden Consumer Search

For each constant, domain code, or property key being modified:
1. Search literal value (e.g. `'FRD'`, `'DEACTRSN'`) across **all indexed repos**
2. Search property key pattern (e.g. `propertykey = 'KEY_NAME'`)
3. Additional consumers found → update touch map, adjust estimate

## Automated Test Coverage Search

Search `ccb-hu-tm-automation-robotfw` for keywords per requirement:
- Tests found → auto estimate can leverage them (potential downsize)
- No tests found → greenfield confirmed, uncertainty reduced

## Existing Estimate Validation

If source ticket has `timeoriginalestimate`:
```powershell
# Fetch changelog to find who set the estimate and when
$issue = Invoke-RestMethod `
    -Uri "https://hansentechnologies.atlassian.net/rest/api/3/issue/{key}?expand=changelog&fields=timeoriginalestimate" `
    -Headers $headers -Method Get
$issue.changelog.histories | Where-Object {
    $_.items | Where-Object { $_.field -eq 'timeoriginalestimate' }
} | Select-Object -First 3 | ConvertTo-Json -Depth 5
```
Check if it covers all workstreams (Dev+QA+Auto+DevOps) or just Dev. Significant divergence warrants explanation.

## Lateral Sweep

After building the initial code touch map (step 1e), perform a reverse lateral sweep of process entry points:

1. **Shell/batch scripts**: Search indexed repos for shell scripts (`.sh`, `.ps1`, `.bat`) containing domain keywords from the requirements.
2. **Process variants**: Search for all named process variants — API path, batch path, async path, scheduled job path.
3. **Shell-to-package chains**: Trace calls from shell scripts into PL/SQL packages or Java services.
4. **Reverse caller lookup**: For each primary package identified in 1e, search for all callers (who invokes this package/procedure?).
5. **Update code touch map**: Add newly discovered in-scope components. Mark components that are out-of-scope but affected (for risk assessment).

**Stopping limit**: Max 5 searches. If more candidates exist, note them for future investigation.

## Confluence Cross-Reference

Search Confluence for developer-authored breakdown or design notes:

```
# CQL search patterns
searchConfluenceUsingCql("text ~ '{ticket-key}' AND type = 'page'")
searchConfluenceUsingCql("text ~ '{feature-keyword}' AND space = 'TM' AND type = 'page'")
searchConfluenceUsingCql("title ~ '{component-name} design' AND type = 'page'")
```

If pages found:
- **Open the page body before citing it** — call `getConfluencePage(pageId)` or `fetch(url)`. CQL returns
  truncated excerpts only; see §Analog Evidence Depth. Never lift an effort figure, component list or scope
  boundary from a CQL snippet.
- Extract component lists, architecture decisions, and scope boundaries.
- Reconcile against the code touch map from 1e and lateral sweep from 1l.
- Flag discrepancies (components mentioned in Confluence but not found in code, or vice versa).

**Stopping limit**: Max 3 CQL queries. If no pages found, move on. Page fetches for pages already located do
not count against this limit — reading what you found is not searching.

## Quote / Commercial Estimate Search

When step 1f.2 requires locating the commercial quote or SOW estimate:

1. **Jira attachments**: Check the source ticket and its parent/epic for `.docx`/`.pdf` attachments containing "quote", "estimate", or "SOW" in the filename.
2. **Local specs folder**: `ls ccb-hu-tm-specs/estimates/` for existing estimates referencing the same CHSOW.
3. **Confluence CQL**:
   ```
   searchConfluenceUsingCql("text ~ '{CHSOW-key} quote' AND type = 'page'")
   searchConfluenceUsingCql("title ~ '{CHSOW-key}' AND space = 'TM' AND type = 'page'")
   ```
4. **Document parsing**: If a quote document is found, parse it via `docx-to-markdown` or `pdf-to-markdown` and extract the total person-days or commercial value.
5. Record the quote figure (or "Not available") for use in Document Metadata (§1) and Calibration Notes (§17).

## Component Validation

For each component newly discovered by the lateral sweep (1l) or Confluence cross-reference (1m):

1. **Confirm existence**: Search Nova RAG for the component name/package/service.
2. **Assess domain reference**: Does it reference the same domain codes, property keys, or tables as the primary components?
3. **Determine change surface area**: How many files/procedures/classes would need modification?
4. **Update estimate ranges**: Narrow ranges based on findings (confirmed component → tighter range; unconfirmed → wider range).
5. **Update confidence**: +2% per confirmed component, up to +6% total.

**Stopping limit**: Max 10 newly discovered components. Validate the 10 highest-risk ones. Note remainder as "unvalidated — lower confidence."

## Nova RAG Fallback Strategy

If Nova RAG is unavailable or returns errors, follow this degradation chain:

1. **Try Nova RAG MCP tools** (`healthcheck`, `search`, `get_chunks`) → if available, use them.
2. **Local workspace search** (`grep_search`, `semantic_search`, `file_search`) → search workspace repos directly. Less comprehensive (only repos in workspace) but still evidence-based.
3. **Explore subagent** → launch targeted subagents to search specific repos/directories.
4. **All above fail** → state the limitation explicitly in the spec, mark affected code areas as "unverified — RAG unavailable", widen estimate ranges, lower confidence by 10–15%.

## SQLcl Connection

**Connection target:** Always use the `auto1` named connection (non-production, safe for read-only verification).

**Credential source:** `data/env_configs/auto1.yml` (same structure as `ccb-hu-tm-automation-robotfw/data/env_configs/auto1.yml`). Parse YAML to extract `Database.Host`, `Database.Port`, `Database.ServiceName`, `NoneOEDatabase.User`, `NoneOEDatabase.Password`, `OEDatabase.User`, `OEDatabase.Password`.

**Primary path — SQLcl MCP tools:**
1. `mcp_sqlcl-mcp-ser_connections_list` — check available connections
2. `mcp_sqlcl-mcp-ser_connect` — connect to `auto1`
3. `mcp_sqlcl-mcp-ser_sql_run` — execute SELECT queries
4. `mcp_sqlcl-mcp-ser_disconnect` — always disconnect when done

> Tool names come from the local MCP server id. Match by suffix (`_connections_list`, `_connect`,
> `_sql_run`, `_disconnect`) rather than assuming the exact prefix above.

**Fallback — CLI (if MCP tools fail):**

```powershell
# Read connection details from config file
$yamlContent = Get-Content -Raw "data/env_configs/auto1.yml"
# Try ConvertFrom-Yaml (requires powershell-yaml module)
# If ConvertFrom-Yaml is not available, parse with Select-String:
if (Get-Command ConvertFrom-Yaml -ErrorAction SilentlyContinue) {
    $config = ConvertFrom-Yaml $yamlContent
} else {
    # Manual extraction fallback
    $dbHost    = ($yamlContent | Select-String 'Host:\s*(.+)').Matches[0].Groups[1].Value.Trim()
    $dbPort    = ($yamlContent | Select-String 'Port:\s*(.+)').Matches[0].Groups[1].Value.Trim()
    $dbService = ($yamlContent | Select-String 'ServiceName:\s*(.+)').Matches[0].Groups[1].Value.Trim()
    $dbUser    = ($yamlContent | Select-String 'NoneOEDatabase[\s\S]*?User:\s*(.+)').Matches[0].Groups[1].Value.Trim()
    $dbPass    = ($yamlContent | Select-String 'NoneOEDatabase[\s\S]*?Password:\s*(.+)').Matches[0].Groups[1].Value.Trim()
}

# Option A: sqlcl CLI (preferred)
sql "${dbUser}/${dbPass}@${dbHost}:${dbPort}/${dbService}" <<< "SET PAGESIZE 1000; SET LINESIZE 200; <YOUR_SQL_HERE>;"

# Option B: sqlplus
sqlplus "${dbUser}/${dbPass}@(DESCRIPTION=(ADDRESS=(PROTOCOL=TCP)(HOST=${dbHost})(PORT=${dbPort}))(CONNECT_DATA=(SERVICE_NAME=${dbService})))"
```

**If both SQLcl MCP and CLI fallback are unavailable:** State the limitation, mark affected confidence items as "unverified — DB unavailable", and lower confidence by 5–10%.
