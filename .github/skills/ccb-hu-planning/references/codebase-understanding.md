# Codebase Understanding Phase

## Core Activities

### Parallel Scout Agents
- Use `/seek` slash command to search the codebase for files needed to complete the task
- Each seek locates files needed for specific task aspects
- Wait for all seek (search agents) to report back before analysis
- Efficient for finding relevant code across large codebases

### Essential Documentation Review
ALWAYS read these files first from the **current working module's `docs/` folder** (e.g., `cis-hu-tm-java/hub_orderService/docs/`, `cis-hu-tm-net/docs/`):

1. **`rules/development-rules.md`** (IMPORTANT, if exists)
   - File Name Conventions
   - File Size Management
   - Development rules and best practices
   - Code quality standards
   - Security guidelines

2. **`./docs/codebase-summary.md`**
   - Project structure and current status
   - High-level architecture overview
   - Component relationships

3. **`./docs/code-standards.md`**
   - Coding conventions and standards
   - Language-specific patterns
   - Naming conventions

4. **`rules/design-guidelines.md`** (if exists)
   - Design system guidelines
   - Branding and UI/UX conventions
   - Component library usage

> **Note:** Paths are relative to the current working module root, not the workspace root.

### Environment Analysis
- Review development environment setup
- Analyze dotenv files and configuration
- Identify required dependencies
- Understand build and deployment processes

### Cross-Repository Discovery via Nova-RAG
- Use `mcp_nova-rag_discover_index(top_only=false)` to identify all indexed repositories and file types
- Search for existing implementations of similar features across all 21 repositories:
  - `mcp_nova-rag_search(query="<feature/component name>", filters={"file_extension": [".java", ".sql", ".pck"]})`
- Discover database schemas, PL/SQL package structures, and proven integration patterns before planning new ones
- Scope searches to key repositories:
  - `cis-hu-tm-server` — HUB schema DDL, PL/SQL packages, patches
  - `cis-hu-tm-java` — OE schema, Java services, KonaKart integration
  - `cis-hu-tm-support` — Datafixes, reporting scripts
- Use `mcp_nova-rag_get_chunks(scope="<scope>", identifier="<content_id_or_file_path>")` for full file content when needed
- Complements local `grep_search` and `/seek` by covering repos not in the workspace

### Pattern Recognition
- Study existing patterns in codebase (local + nova-rag cross-repo results)
- Identify conventions and architectural decisions
- Note consistency in implementation approaches
- Understand error handling patterns

### Integration Planning
- Identify how new features integrate with existing architecture
- Map dependencies between components
- Understand data flow and state management
- Consider backward compatibility

## Best Practices

- Start with documentation before diving into code
- Use scouts for targeted file discovery
- Document patterns found for consistency
- Note any inconsistencies or technical debt
- Consider impact on existing features
