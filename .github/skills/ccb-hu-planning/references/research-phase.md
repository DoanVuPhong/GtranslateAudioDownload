# Research & Analysis Phase

**When to skip:** If provided with researcher reports, skip this phase.

## Core Activities

### Parallel Researcher Agents
- Use `runSubagent` to spawn multiple `tm.researcher` agents in parallel to investigate different approaches
- Wait for all researcher agents to report back before proceeding
- Each researcher investigates a specific aspect or approach

### Sequential Thinking
- Use `think` tool to setup sequential thinking for dynamic and reflective problem-solving
- Structured thinking process for complex analysis
- Enables multi-step reasoning with revision capability

### Jira search
- Use `ccb-hu-jira-search` skill to gather requirement from Jira issues and relevant knowledge from relevant confluence pages
- Produce analytical summaries of relevant Jira tickets


### Documentation Research
- Use `docs-seeker` skill to read and understand documentation
- Research plugins, packages, and frameworks
- Find latest technical documentation using llms.txt standard

### GitHub Analysis
- Use `gh` command to read and analyze:
  - GitHub Actions logs
  - Pull requests
  - Issues and discussions
- Extract relevant technical context from GitHub resources

### Debugger Delegation
- Delegate to `debugger` agent for root cause analysis
- Use when investigating complex issues or bugs
- Debugger agent specializes in diagnostic tasks

### Codebase Search via Nova-RAG
- Use `mcp_nova-rag_search` to search indexed source code (34,000+ files across 21 repositories) for existing implementations, patterns, and database schemas
- Search for table DDL, PL/SQL packages, and Java service implementations: `mcp_nova-rag_search(query="<component/table/package>", filters={"file_extension": [".java", ".sql", ".pck"]})`
- Scope to specific repositories when needed: `mcp_nova-rag_search(query="<pattern>", filters={"source_name": ["cis-hu-tm-server"]})`
- Use `mcp_nova-rag_get_chunks` for full file content when search snippets are insufficient
- Complements local `grep_search` by covering repositories not in the workspace

## Best Practices

- Research breadth before depth
- Document findings for synthesis phase
- Identify multiple approaches for comparison
- Consider edge cases during research
- Note security implications early
- Use nova-rag early to discover existing patterns before designing new ones
