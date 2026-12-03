# Jira REST API Fallback

## Fallback Decision Tree

```
1. Try granular MCP tools (getJiraIssue, searchJiraIssuesUsingJql, fetchAtlassian)
   → data returned: use it

2. Try mcp_atlassian_search / mcp_com_atlassian_search (Rovo Search)
   → returns summaries (not full structured data) — useful for quick context

3. Jira REST API via run_in_terminal (PowerShell + Basic Auth from env vars)
   → see patterns below

4. ALL above fail
   → "Jira access unavailable — please paste the ticket description and AC directly"
```

## Credential Setup

```powershell
$jiraUser  = $env:JIRA_USER        # e.g. user@hansencx.com
$jiraToken = $env:JIRA_API_TOKEN   # Atlassian API token
$base64Auth = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("${jiraUser}:${jiraToken}"))
$headers = @{ Authorization = "Basic $base64Auth"; Accept = "application/json" }
```

**If credentials not set**, check user-scope: `[System.Environment]::GetEnvironmentVariable('JIRA_USER', 'User')`
Do NOT ask user for credentials unless all fallbacks fail.

**To set (one-time):**
```powershell
[System.Environment]::SetEnvironmentVariable('JIRA_USER',      'your.email@hansencx.com', 'User')
[System.Environment]::SetEnvironmentVariable('JIRA_API_TOKEN', 'your-api-token',           'User')
```

## REST API Patterns

**Base URL:** `https://hansentechnologies.atlassian.net`

### Fetch single issue
```powershell
$issue = Invoke-RestMethod `
    -Uri "https://hansentechnologies.atlassian.net/rest/api/3/issue/{key}?fields=summary,description,issuetype,status,priority,issuelinks,attachment,labels,components,parent" `
    -Headers $headers -Method Get
$issue | ConvertTo-Json -Depth 10
```

### Search with JQL
```powershell
$jql = 'project = HTM AND component = "MyComponent" AND issuetype = Story ORDER BY created DESC'
$encoded = [Uri]::EscapeDataString($jql)
$results = Invoke-RestMethod `
    -Uri "https://hansentechnologies.atlassian.net/rest/api/3/search/jql?jql=$encoded&maxResults=20&fields=summary,status,issuetype,timeoriginalestimate,timespent" `
    -Headers $headers -Method Get
$results.issues | ConvertTo-Json -Depth 10
```

> **IMPORTANT:** Never use `/rest/api/3/search` — returns HTTP 410. Always use `/rest/api/3/search/jql`.
