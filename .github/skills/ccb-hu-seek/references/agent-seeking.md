# Internal Scouting with Nova-RAG and Explore Subagents

## Search Priority

1. **Nova-RAG** (preferred) — semantic search across 21+ indexed repositories, no subagent overhead
2. **Explore subagents** — local workspace sweep when SCALE ≥ 6 or files not in Nova-RAG index

---

## Nova-RAG Search (Primary Method)

### How It Works

Call Nova-RAG MCP tools directly from the main agent — no subagents needed. Nova-RAG searches across all indexed TM repositories in seconds.

### Pre-Search: Verify Availability

```
mcp_nova-rag_healthcheck()
```
- If healthy → use Nova-RAG
- If unhealthy → skip to Explore subagents section below

### Search Patterns

**Broad search** (start here):
```
mcp_nova-rag_search(query="authentication middleware JWT token")
```

**Filter by file type** (narrow results):
```
mcp_nova-rag_search(query="auth handler", filters={"file_extension": [".java", ".vb"]})
```

**Filter by repository** (target specific codebase):
```
mcp_nova-rag_search(query="customer creation", filters={"source_name": ["cis-hu-tm-server", "cis-hu-tm-java"]})
```

**Filter by scope** (repo + branch):
```
mcp_nova-rag_search(query="ECS config", filters={"scope": ["ccb-hu-tm-aws-terraform/develop"]})
```

**Combine filters** (precise targeting):
```
mcp_nova-rag_search(query="hitransaction status update", filters={"source_name": ["cis-hu-tm-server"], "file_extension": [".pck", ".sql"]})
```

### Expanding Context from Results

When Nova-RAG returns a relevant chunk, get surrounding context:

```
# Get adjacent chunks (chunk_orders are 0-based)
mcp_nova-rag_get_chunks(scope="cis-hu-tm-server/develop", identifier="<content_id>", chunk_orders=[2, 3, 4, 5])

# Get full file content by path
mcp_nova-rag_get_chunks(scope="cis-hu-tm-server/develop", identifier="src/main/sql/pkg_so.pck")
```

### Discovering What's Indexed

```
# See all indexed repos and file types
mcp_nova-rag_discover_index(top_only=false)

# See top-level overview only
mcp_nova-rag_discover_index(top_only=true)
```

Use this when:
- Search returns no results — verify the repository/extension is indexed
- You need to find valid `source_name` or `scope` values for filters
- User asks "what repos can you search?"

### When Nova-RAG Is Sufficient (Skip Subagents)

- Cross-repo search (e.g., "find all usages of `pkg_so.createorder` across repos")
- Semantic/concept search (e.g., "how does SIM swap work")
- File type search (e.g., "find all PL/SQL packages dealing with billing")
- Known repository search (e.g., "find VB forms in cis-hu-tm-vb")
- Pattern discovery (e.g., "how do other tests handle async callbacks")

### When to Complement with Local Search

- Files only in the local workspace (not yet committed/pushed)
- Files in repositories NOT in the Nova-RAG index
- Need to verify current workspace state matches indexed content
- Exact string match needed (use `grep_search` locally)

---

## Explore Subagents (Complement/Fallback)

Use search subagents when SCALE >= 6, Nova-RAG is unavailable, or for local-only files.

### How It Works

Spawn multiple subagents via `searchSubagent` tool to search codebase in parallel.

### Task Tool Configuration

```
subagent_type: "Explore"
```

### Prompt Template

```
Quickly scout {DIRECTORY} for files related to: {USER_PROMPT}

Instructions:
- Search for relevant files matching the task
- Use Glob/Grep for file discovery
- List files with brief descriptions
- Timeout: 3 minutes max
- Skip if timeout reached

Report format:
## Found Files
- `path/file.ext` - description

## Patterns
- Key patterns observed
```

### Spawning Strategy

#### Directory Division
Split codebase logically:
- `src/` - Source code
- `lib/` - Libraries
- `tests/` - Test files
- `config/` - Configuration
- `api/` - API routes

#### Parallel Execution
- Spawn all agents at once
- Each agent gets distinct directory scope
- No overlap between agents

### Example

User prompt: "Find authentication-related files"

```
Agent 1: Scout src/auth/, src/middleware/ for auth files
Agent 2: Scout src/api/, src/routes/ for auth endpoints
Agent 3: Scout tests/ for auth tests
Agent 4: Scout lib/, utils/ for auth utilities
Agent 5: Scout config/ for auth configuration
Agent 6: Scout types/, interfaces/ for auth types
```

### Timeout Handling

- Set 3-minute timeout per agent
- Skip non-responding agents
- Don't restart timed-out agents
- Aggregate available results

---

## Reading File Content

### Preferred: Nova-RAG `get_chunks`

For files in indexed repos, use `get_chunks` instead of spawning Bash agents:

```
# Full file content (by path)
mcp_nova-rag_get_chunks(scope="cis-hu-tm-server/develop", identifier="src/main/sql/pkg_billing.pck")

# Specific chunks from a search result (by content_id)
mcp_nova-rag_get_chunks(scope="cis-hu-tm-server/develop", identifier="<content_id>", chunk_orders=[0, 1, 2, 3])
```

**Advantages over Bash agents:**
- No subagent overhead
- Works for any indexed repo (not just local workspace)
- Instant response

### Fallback: Local Chunking (Unindexed Files)

When needing to read local file content not in Nova-RAG, use chunking to stay within context limits (<150K tokens safe zone).

#### Step 1: Get Line Counts
```bash
wc -l path/to/file1.ts path/to/file2.ts path/to/file3.ts
```

#### Step 2: Calculate Chunks
- **Target:** ~500 lines per chunk (safe for most files)
- **Max files per agent:** 3-5 small files OR 1 large file chunked

**Chunking formula:**
```
chunks = ceil(total_lines / 500)
lines_per_chunk = ceil(total_lines / chunks)
```

#### Step 3: Spawn Parallel Bash Agents

**Small files (<500 lines each):**
```
Task 1: subagent_type="Bash", prompt="cat file1.ts file2.ts"
Task 2: subagent_type="Bash", prompt="cat file3.ts file4.ts"
```

**Large file (>500 lines) - use sed for ranges:**
```
Task 1: subagent_type="Bash", prompt="sed -n '1,500p' large-file.ts"
Task 2: subagent_type="Bash", prompt="sed -n '501,1000p' large-file.ts"
Task 3: subagent_type="Bash", prompt="sed -n '1001,1500p' large-file.ts"
```

#### Chunking Decision Tree
```
File in Nova-RAG index   → Use mcp_nova-rag_get_chunks (no subagent needed)
File < 500 lines         → Read entire file locally
File 500-1500 lines      → Split into 2-3 chunks
File > 1500 lines        → Split into ceil(lines/500) chunks
```

Spawn all in single message for parallel execution.

---

## Result Aggregation

Combine results from **both** Nova-RAG and local agents:
1. Deduplicate file paths (Nova-RAG cross-repo results + local results)
2. Merge descriptions
3. Note source of each result (Nova-RAG vs local)
4. Note any gaps/timeouts
5. List unresolved questions
