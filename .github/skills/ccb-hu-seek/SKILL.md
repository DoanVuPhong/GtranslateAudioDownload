---
name: ccb-hu-seek
description: Use when searching the codebase for files, gathering task context, performing cross-repo impact analysis, or running quick searches across directories. Leverages Nova-RAG semantic search and parallel Explore subagents.
---

# Seek

I perform fast, token-efficient codebase seeking using **Nova-RAG semantic search** (preferred) and parallel Explore subagents (fallback/complement).

## Arguments
- Default: Nova-RAG first, then Explore subagents for local-only files (`./references/agent-seeking.md`)

## When to Use

- Beginning work on feature spanning multiple directories
- User mentions needing to "find", "locate", or "search for" files
- Starting debugging session requiring file relationships understanding
- User asks about project structure or where functionality lives
- Before changes that might affect multiple codebase parts
- **Cross-repo impact analysis** - find usages of a class/method/table across all 21+ indexed repositories
- **Pattern discovery** - find how similar functionality is implemented elsewhere
- **Unknown file location** - search by content/concept when file path is unknown

## Quick Start

1. Analyze user prompt to identify search targets
2. **Run `mcp_nova-rag-mcp_search` first** - fastest path for cross-repo and semantic matches
3. Use `mcp_nova-rag-mcp_get_chunks` to expand context on relevant results
4. Complement with local Grep/Glob for workspace-only files not in the index
5. Spawn parallel Explore subagents only for large-scale local sweeps
6. Use `searchResult` to collect results into concise report

## Workflow

### 0. Nova-RAG Preflight (New - Always Run First)
- Call `mcp_nova-rag-mcp_healthcheck` to verify service is available
- If **healthy**: proceed with Nova-RAG as primary search method
- If **unhealthy/unavailable**: fall back to Step 1 (Explore subagents only)

### 1. Nova-RAG Search (Primary)
For each search target identified from the user prompt:

```
# Broad semantic search
mcp_nova-rag-mcp_search(query="<search terms>")

# Filtered by file type
mcp_nova-rag-mcp_search(query="<terms>", filters={"file_extension": [".java", ".sql"]})

# Filtered by repository
mcp_nova-rag-mcp_search(query="<terms>", filters={"source_name": ["cis-hu-tm-server"]})

# Filtered by scope (repo + branch)
mcp_nova-rag-mcp_search(query="<terms>", filters={"scope": ["ccb-hu-tm-automation-robotfw/develop"]})
```

**Expand context** on promising results:
```
# Get adjacent chunks for more context (0-based indexing)
mcp_nova-rag-mcp_get_chunks(scope="<scope>", identifier="<content_id>", chunk_orders=[3, 4, 5])

# Get full file content
mcp_nova-rag-mcp_get_chunks(scope="<scope>", identifier="<file_path>")
```

**Use `mcp_nova-rag-mcp_discover_index`** when:
- You need to know what repositories/file types are indexed
- Search returns no results and you want to verify filter values
- User asks what's available to search

> **RULE - Latest Version Only**: When search results contain multiple versions of the same file/document (identified by version indicators in the file name or path, e.g. `_v1`/`_v2`, `v1.0`/`v2.0`, `_r1`/`_r2`, `_20240101`, `_2024-01-01`), **always use only the result with the highest/latest version**. Discard all older versions from consideration.

> **RULE - Developer Code is Reference Only**: Results from these developer source code repos: `cis-hu-tm-server`, `cis-hu-tm-java`, `cis-hu-tm-net`, `cis-hu-tm-vb` - should be used **for reference only** when other authoritative sources are insufficient. Developer code may contain bugs. **Source of truth** must always be: official documents, domain knowledge, API YAML specs, requirements, or design docs.

### 2. Analyze Task (for Local Complement)
- Identify search targets NOT found via Nova-RAG (workspace-only, unindexed files)
- Use local Grep and Glob patterns for those targets
- Determine if parallel subagents are needed (SCALE ≥ 6)

### 3. Divide and Conquer (Local Only)
- **Skip if:** Nova-RAG found all needed files
- Split remaining local search into logical segments per agent
- Assign each agent specific directories or patterns
- Ensure no overlap, maximize coverage

### 4. Register Search Tasks
- **Skip if:** Agent count ≤ 2 (overhead exceeds benefit)
- Check for existing search tasks in session
- If not found, `searchSubagent` per agent with scope metadata
- See `references/task-management-seeking.md` for patterns and examples

### 5. Spawn Parallel Agents
Load appropriate reference based on decision tree:
- **Internal (Default):** `references/agent-seeking.md` (search subagents)

**Notes:**
- Prompt detailed instructions for each subagent with exact directories or files it should read
- Remember that each subagent has less than 200K tokens of context window
- Amount of subagents to-be-spawned depends on the current system resources available and amount of files to be scanned
- Each subagent must return a detailed summary report to a main agent

### 6. Collect Results
- Merge Nova-RAG results with local agent results
- Deduplicate file paths (Nova-RAG results take precedence for cross-repo context)
- Timeout: 3 minutes per local agent (skip non-responders)
- Aggregate findings into single report
- List unresolved questions at end

## Decision Tree: Nova-RAG vs Local Search

```
Search target identified
  ├─ Cross-repo? (other repos, DB schemas, packages) → Nova-RAG ONLY
  ├─ Concept/semantic search? ("how does X work") → Nova-RAG first
  ├─ Exact string match in current workspace? → Local grep_search
  ├─ File by name/path in current workspace? → Local file_search
  └─ Large-scale sweep (many dirs, unknown location) → Nova-RAG first, then local agents
```

## Nova-RAG Query Patterns

### By Search Goal

| Goal | Query Pattern |
|------|---------------|
| Cross-repo class usage | `mcp_nova-rag-mcp_search(query="OrderService processOrder", filters={"file_extension": [".java"]})` |
| Database table/column | `mcp_nova-rag-mcp_search(query="hitransaction histatus", filters={"file_extension": [".sql", ".pck"]})` |
| Robot Framework keywords | `mcp_nova-rag-mcp_search(query="Create Customer Via API", filters={"file_extension": [".robot"]})` |
| Config/infrastructure | `mcp_nova-rag-mcp_search(query="ECS task definition", filters={"file_extension": [".tf", ".yml"]})` |
| PL/SQL business logic | `mcp_nova-rag-mcp_search(query="pkg_so procedure", filters={"source_name": ["cis-hu-tm-server"]})` |
| VB/HubNet UI code | `mcp_nova-rag-mcp_search(query="ServiceOrder form", filters={"file_extension": [".vb"]})` |
| Find pattern examples | `mcp_nova-rag-mcp_search(query="async NC response callback", filters={"source_name": ["ccb-hu-tm-automation-robotfw"]})` |

### Indexed Repositories (Key Sources)

| Repository | Contains |
|------------|----------|
| `cis-hu-tm-server` | HUB schema DDL, PL/SQL packages, database patches |
| `cis-hu-tm-java` | OE schema, KonaKart, Java services |
| `cis-hu-tm-net` | .NET/HubNet UI, VB code |
| `cis-hu-tm-vb` | VB modules |
| `ccb-hu-tm-automation-robotfw` | Robot Framework tests, keywords, resources |
| `cis-hu-tm-automation-suite` | Selenium/Java test automation |
| `ccb-hu-tm-aws-terraform` | AWS infrastructure (Terraform) |
| `cis-hu-tm-aws` | AWS deployment configs |
| `ccb-hu-tm-ecs-configs` | ECS service configurations |
| `cis-hu-tm-support` | Production datafixes, reporting scripts |
| `cis-hu-tm-docker` | Docker configurations |
| `gh-nova-tm` | Copilot agents, skills, prompts |

## Report Format

```markdown
# Scout Report

## Nova-RAG Results (Cross-Repo)
- `repo/path/to/file.ext` [scope] - Brief description
- ...

## Local Results (Current Workspace)
- `path/to/file.ts` - Brief description
- ...

## Unresolved Questions
- Any gaps in findings
```

## References

- `references/agent-seeking.md` - Using Explore subagents for searching (includes Nova-RAG integration)
- `references/task-management-seeking.md` - Claude Task patterns for scout coordination

<required>
On activation I will:
1. Run `mcp_nova-rag-mcp_healthcheck` first.
2. Use Nova-RAG as primary search method; fall back to Explore subagents only if unhealthy or for unindexed local files.
3. Use the manage_todo_list tool to track multi-step progress when the task involves multiple phases.
</required>
