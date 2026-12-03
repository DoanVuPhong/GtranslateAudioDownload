---
name: ccb-hu-sql-query
description: Use when writing or executing SQL queries against Oracle database, querying propertyset framework tables, or exploring table relationships and data models.
---

# SQL Query Skill

I generate and execute SQL queries against CIS HU TM Oracle database with full understanding of:
- **Propertyset Framework**: Metadata-driven object+property table pairs
- **Table Mappings**: Base tables and their associated property tables
- **Common Query Patterns**: Pre-validated queries for frequent use cases
- **Domain Knowledge**: Business context for property keys and their meanings

## When to Use

- Query customer data (subscriptions, accounts, orders)
- Investigate service orders and transactions
- Analyze billing and payment data
- Debug property values for business objects
- Research product configurations and tariffs
- Troubleshoot data issues in non-production environments

## How I Work

### 1. Connection Management

Before querying, establish database connection:

```
1. Use mcp_sqlcl-mcp-ser_connections_list to view available databases
2. Call mcp_sqlcl-mcp-ser_connect with connection name (TMDEV3, OED3, etc.)
3. Execute queries via mcp_sqlcl-mcp-ser_sql_run
4. Disconnect with mcp_sqlcl-mcp-ser_disconnect when done
```

### 2. Understanding Propertyset Framework

Core pattern: **Object Table + Property Table**

```sql
-- Standard join pattern
SELECT obj.*, prop.propertykey, prop.propvalchar, prop.propvalnumber, prop.propvaldate
FROM {object_table} obj
JOIN {property_table} prop ON obj.{id_column} = prop.{fk_column}
WHERE prop.propertykey = '{PROPERTY_KEY}'
```

**Example**: Find subscription by MPN
```sql
SELECT i.inventoryid, i.rootbuid, ip.propvalchar as mpn
FROM inventory i
JOIN invproperty ip ON i.inventoryid = ip.inventoryid
WHERE ip.propertykey = 'SNO'  -- SNO = Subscriber Number (MPN)
  AND ip.propvalchar = '07700900123'
  AND i.datedeactive IS NULL
```

### 3. Table Mapping Reference

Always consult [table-mappings.md](references/table-mappings.md) to find:
- Which property table belongs to which base table
- ID and FK column names for joins
- Whether object supports UDP (User Defined Properties)

**Key Mappings**:
- `inventory` → `invproperty` (subscriptions, devices)
- `businessunit` → `buproperty` (customers, accounts)
- `hitransaction` → `hitransactionproperty` (service orders)
- `product` → `productmetaproperty` (tariffs, products)
- `receipt` → `receiptproperty` (payments)

See full list: [references/table-mappings.md](references/table-mappings.md)

### 4. Common Property Keys

**Inventory/Subscription** (`invproperty`):
- `SNO` - Subscriber Number (MPN)
- `SUBSTATUS` - Subscription Status
- `DEALTYPE` - Deal Type (BAU, AUFREEDOM, etc.)
- `CNTMTH` - Contract Months
- `ORDREF` - Order Reference
- `ICCIDSSN` - SIM ICCID
- `SUBPROVSYS` - Provisioning System (O=OCS, H=HPIN)

**Product** (`productmetaproperty`):
- `DEALTYPE` - Deal Type
- `BUNDLEGRP` - Bundle Group ID
- `REFMASTER` - Reference Master (HUB/MAGENTO)
- `OEORDPRICE` - Order Price
- `AGRMTHCHG` - Agreement Monthly Charge

**Business Unit** (`buproperty`):
- `BUSTATUS` - Business Status
- `PROVSYS` - Provisioning System

See framework details: [references/propertyset-framework.md](references/propertyset-framework.md)

### 5. Query Patterns

**Pattern: Find Properties for Object**
```sql
SELECT propertykey, propvalchar, propvalnumber, propvaldate
FROM {property_table}
WHERE {fk_column} = :object_id
  AND dateend IS NULL  -- Current properties only
```

**Pattern: Filter by Property Value**
```sql
SELECT obj.*
FROM {object_table} obj
WHERE EXISTS (
  SELECT 1 FROM {property_table} prop
  WHERE prop.{fk_column} = obj.{id_column}
    AND prop.propertykey = '{KEY}'
    AND prop.propvalchar = :value
)
```

### 6. Pre-Built Queries

Use proven queries from the cheat sheet index:

[cheatsheet/index.md](cheatsheet/index.md)

Categories:
- Subscriptions & Inventory
- Service Orders
- Payments & Billing
- Products & Tariffs
- Customers & Accounts
- Bundles & Discounts
- CDR & Usage
- System & Reference Data

### 7. Workflow

**Generate Custom Query**:
```
1. Identify object type (subscription, order, product, etc.)
2. Look up table mapping in references/table-mappings.md
3. Identify required property keys
4. Build query using standard join pattern
5. Add filters for datedeactive IS NULL, dateend IS NULL
6. Execute and validate results
```

**Use Pre-Built Query**:
```
1. Browse cheatsheet/index.md by category
2. Select matching query file
3. Read query with business context
4. Modify parameters as needed
5. Execute via mcp_sqlcl-mcp-ser_sql_run
```

## Related Skills

- `ccb-hu-plsql` - PL/SQL development with same framework knowledge

## Nova-RAG Integration

Use nova-rag MCP tools to supplement local references with indexed source code from 21 project repositories (34,000+ files including 4,980 `.sql` and 476 `.pck` files).

### When to Use Nova-RAG

- **Unknown table/column**: Search indexed code for table references when not found in local references
- **Complex joins**: Find proven query patterns from `Reports/` and `DATAFIX/` scripts
- **PL/SQL business logic**: Discover how packages like `pkg_so.pck`, `pkg_hi_so.pck`, `pkg_oe.pck` implement business rules
- **Status codes / domain values**: Find constant declarations and `InsertDomainCode` calls in patch scripts
- **HUB vs OE schema clarification**: Determine which schema owns a table

### Nova-RAG Query Patterns

```
# Discover what's indexed
mcp_nova-rag-mcp_discover_index(top_only=false)

# Search for table/column usage in SQL and PL/SQL files
mcp_nova-rag-mcp_search(query="hitransaction histatus transactiondate", filters={"file_extension": [".sql", ".pck"]})

# Scope search to specific repository
mcp_nova-rag-mcp_search(query="orders_status_history", filters={"source_name": ["cis-hu-tm-server"]})

# Get full file content when search chunk is insufficient (use scope + identifier from search results)
mcp_nova-rag-mcp_get_chunks(scope="<scope_from_result>", identifier="<content_id_or_file_path>")
```

### Key Source Repositories for Database Artifacts

| Repository | Contains |
|------------|----------|
| `cis-hu-tm-server` | HUB schema DDL, PL/SQL packages (`Database/`), patches (`Patches/pdm/`) |
| `cis-hu-tm-support` | Production datafixes (`DATAFIX/`), reporting scripts (`Reports/`) |
| `cis-hu-tm-java` | OE schema scripts, KonaKart order entry DDL |

## References

- **Table Mappings** → [table-mappings.md](references/table-mappings.md)
- **Framework Core** → [propertyset-framework.md](references/propertyset-framework.md)
- **Query Index** → [cheatsheet/index.md](cheatsheet/index.md)

---

**Last Updated**: January 24, 2026  
**Maintained By**: Development Team  
**Database**: CIS HU TM Oracle 19c 

<required>
On activation I will:
1. Establish connection via `mcp_sqlcl-mcp-ser_connect` before querying.
2. Use read-only queries only.
3. Always disconnect when done.
4. Use the manage_todo_list tool to track multi-step progress when the task involves multiple phases.
</required>