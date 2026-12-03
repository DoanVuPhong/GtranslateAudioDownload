---
name: ccb-hu-plsql
description: Use when writing PL/SQL packages, procedures, types, triggers, or data patches following CIS HU TM Server standards, generating Oracle database objects, or querying databases via SQLcl MCP connections.
---

# PL/SQL Development Skill

I generate production-ready PL/SQL code following CIS HU TM Server code standards, execute queries against Oracle databases, and manage database objects (packages, procedures, types, triggers) with audit logging, error handling, and validation patterns pre-injected.

## When to Use

- Generating new PL/SQL packages/procedures that must follow naming conventions and error handling standards
- Writing database queries against pre-configured Oracle connections
- Creating custom types, views, or triggers with auto-formatted compliance
- Migrating or refactoring existing PL/SQL code to current standards
- Retrieving schema metadata or querying data from connected databases
- Implementing patterns: batch processing, rate limiting, allocation, audit trails
- Creating data patches for reference data (properties, domains, system properties, third-party configs)

## How I Work

### 1. Connection Management

Before executing any database operation, I establish connection via `list-connections` then `connect`:

```
1. Use mcp_sqlcl-mcp-ser_connections_list to view available databases
2. Call mcp_sqlcl-mcp-ser_connect with connection name to activate
3. Execute queries/scripts
4. Call mcp_sqlcl-mcp-ser_disconnect when done
```

**References**: [Connection Setup](references/connection-setup.md)

### 2. Code Generation & Standards

I generate code that automatically complies with naming, error handling, and audit patterns:

- **Naming Conventions**: Review [naming-conventions.md](references/naming-conventions.md) for package (`pkg_*`), procedure (`create_/update_/get_`), variable (`i/o/l/c/g{name}`) prefixes
- **Error Handling**: Use error code ranges (-20000 to -20999); see [error-handling.md](references/error-handling.md) for templates
- **Package Patterns**: Reference [package-patterns.md](references/package-patterns.md) for batch processing, rate limiting, allocation, audit logging patterns
- **Type Definitions**: See [type-definitions.md](references/type-definitions.md) for object types and collection structures
- **Trigger Standards**: Use [trigger-patterns.md](references/trigger-patterns.md) for AIUR pattern with audit trail
- **Data Patches**: Use [data-patches.md](references/data-patches.md) for creating reference data patches (properties, domains, system configs)

### 3. Workflow

**Generate new package**:
```
1. Define domain, package name, procedures needed
2. Reference naming conventions + error handling patterns
3. Write code using templates as scaffolding
4. Format using standards (audit logging, comments, validation)
5. Execute queries to retrieve metadata if needed
6. Test via connection before commit
```

**Query database**:
```
1. Connect to target database
2. Use mcp_sqlcl-mcp-ser_schema_information to inspect schema
3. Execute queries with mcp_sqlcl-mcp-ser_sql_run
4. Results returned as CSV format
```

**Create data patch**:
```
1. Generate patch filename: pdm{YYMMDD}{initials}{sequence}.sql
2. Use standard patch template with header and audit logging
3. Add reference data changes (properties, domains, system configs)
4. Include existence checks (WHERE NOT EXISTS) to prevent duplicates
5. Log all operations with row counts
6. Test on development database before deployment
```

### 4. Code Quality Checklist

- [ ] Naming follows `pkg_{domain}_{function}`, `PROCEDURE {verb}_{entity}`, variable prefixes
- [ ] Error handling with custom exceptions (-20XXX range)
- [ ] Audit logging via `pkg_audit.log_change()` or `pkg_audit.setInfo()`
- [ ] Input validation on all parameters
- [ ] Comments for complex logic (multilingual where applicable)
- [ ] Batch processing uses SAVEPOINT for transaction control
- [ ] Types defined with proper documentation
- [ ] Views marked READ ONLY when appropriate
- [ ] Triggers follow AIUR pattern with audit trail
- [ ] Data patches use `WHERE NOT EXISTS` to prevent duplicates
- [ ] Data patches follow naming convention `pdm{YYMMDD}{initials}{seq}.sql`
- [ ] All DML operations log row counts

## Related Skills

- `ccb-hu-sql-query` - Connection management, basic SQL execution
- `code-analysis` - Code review and architecture analysis

## Nova-RAG Integration

I use nova-rag MCP tools to search the indexed codebase (4,980 `.sql` files, 476 `.pck` files across 21 repositories) for real-world examples before generating PL/SQL code.

### When to Use Nova-RAG

- **New package creation**: Find existing packages in the same domain to match naming, structure, and patterns
- **Naming convention verification**: Search for actual `pkg_{domain}_` naming patterns in indexed `.pck` files
- **Error handling patterns**: Discover how existing packages use custom exceptions (-20XXX range) and `pkg_audit` calls
- **Data patch templates**: Find recent `pdm*.sql` patches to match current header format and logging style
- **Unknown table/column**: Look up DDL definitions and column usage across the codebase
- **Trigger patterns**: Search for existing AIUR-pattern triggers as reference implementations

### Nova-RAG Query Patterns for PL/SQL

```
# Find existing packages in a domain
mcp_nova-rag-mcp_search(query="pkg_so procedure function", filters={"file_extension": [".pck"]})

# Search for naming patterns and conventions
mcp_nova-rag-mcp_search(query="CREATE OR REPLACE PACKAGE pkg_", filters={"source_name": ["cis-hu-tm-server"], "file_extension": [".pck"]})

# Find data patch examples with current format
mcp_nova-rag-mcp_search(query="pdm SET SERVEROUTPUT INSERT INTO", filters={"file_extension": [".sql"], "source_name": ["cis-hu-tm-server"]})

# Look up table DDL and column definitions
mcp_nova-rag-mcp_search(query="CREATE TABLE hitransaction", filters={"file_extension": [".sql"], "source_name": ["cis-hu-tm-server"]})

# Get full package source when snippet is insufficient (use scope + identifier from search results)
mcp_nova-rag-mcp_get_chunks(scope="<scope_from_result>", identifier="<content_id_or_file_path>")
```

### Key Source Repositories for PL/SQL

| Repository | Contains |
|------------|----------|
| `cis-hu-tm-server` | HUB schema DDL (`Database/`), PL/SQL packages (`Database/`), patches (`Patches/pdm/`) |
| `cis-hu-tm-support` | Production datafixes (`DATAFIX/`), reporting scripts (`Reports/`) |

## References

All references are organized for progressive disclosure:

- **Connection Setup** → [connection-setup.md](references/connection-setup.md)
- **Naming Standards** → [naming-conventions.md](references/naming-conventions.md)
- **Error Handling** → [error-handling.md](references/error-handling.md)
- **Package Patterns** → [package-patterns.md](references/package-patterns.md)
- **Type Definitions** → [type-definitions.md](references/type-definitions.md)
- **Trigger Patterns** → [trigger-patterns.md](references/trigger-patterns.md)
- **Data Patches** → [data-patches.md](references/data-patches.md)

**Code Examples** → [query-examples.md](references/query-examples.md)

<required>
On activation I will:
1. Establish connection via `mcp_sqlcl-mcp-ser_connect` before executing any database operations.
2. Read `references/naming-conventions.md` and `references/error-handling.md` before generating code.
3. Search Nova-RAG for existing patterns in the same domain.
4. Always disconnect via `mcp_sqlcl-mcp-ser_disconnect` when done.
5. Use the manage_todo_list tool to track multi-step progress when the task involves multiple phases.
</required>
