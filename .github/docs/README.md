# Documentation Directory

This directory contains project documentation managed by the `@docs` agent.

## Structure

```
docs/
├── use-cases/              # Business use case documentation
│   ├── .template.md        # Template for new use cases
│   └── [use-case-files]    # Individual use case documents
│
├── interface-agreements/   # API and interface specifications
│   ├── .template.md        # Template for new interface docs
│   └── [interface-files]   # Individual interface agreements
│
├── sows/                   # Statement of Work documents
│   ├── .template.md        # Template for new SOWs
│   └── [sow-files]         # Individual SOW documents
│
└── mappings/              # SOW impact tracking
    ├── sow-impact-map.json # Machine-readable mappings
    └── sow-impact-map.md   # Human-readable documentation
```

## Getting Started

### 1. Add a SOW Document

```bash
# Copy the template
cp docs/sows/.template.md docs/sows/SOW-2024-001.md

# Edit with your SOW details
# Then analyze its impact
@docs analyze sows/SOW-2024-001.md
```

### 2. Create Documentation

```bash
# For use cases
cp docs/use-cases/.template.md docs/use-cases/authentication.md

# For interface agreements
cp docs/interface-agreements/.template.md docs/interface-agreements/auth-api.md
```

### 3. Map SOW to Documentation

```bash
@docs map sows/SOW-2024-001.md use-cases/authentication.md
```

### 4. Update Documentation

```bash
# Update specific document
@docs update use-cases/authentication.md

# Or sync all documentation
@docs sync
```

### 5. Check Status

```bash
@docs status
```

## Templates

### Use Case Template
Located at: `use-cases/.template.md`

Use this template when documenting:
- Business workflows
- User interactions
- System behaviors
- Feature specifications

### Interface Agreement Template
Located at: `interface-agreements/.template.md`

Use this template when documenting:
- REST APIs
- GraphQL endpoints
- Message queue contracts
- Database schemas
- File transfer specifications

### SOW Template
Located at: `sows/.template.md`

Use this template when creating:
- Project scope documents
- Change requests
- Feature requirements
- Work packages

## Naming Conventions

### Use Cases
Format: `[feature-area]-[specific-case].md`
Examples:
- `authentication-login.md`
- `billing-invoice-generation.md`
- `reporting-monthly-summary.md`

### Interface Agreements
Format: `[system-or-api-name].md`
Examples:
- `auth-api.md`
- `payment-gateway.md`
- `reporting-service.md`

### SOWs
Format: `SOW-[YYYY]-[XXX].md` or `SOW-[YYYY]-[XXX]-[short-name].md`
Examples:
- `SOW-2024-001.md`
- `SOW-2024-002-oauth-integration.md`
- `SOW-2025-015-payment-upgrade.md`

## Workflow

```
┌─────────────┐
│  Add SOW    │
└──────┬──────┘
       │
       ▼
┌─────────────────┐
│ @docs analyze   │ ← Identify impacts
└──────┬──────────┘
       │
       ▼
┌─────────────────┐
│ @docs map       │ ← Create mappings
└──────┬──────────┘
       │
       ▼
┌─────────────────┐
│ @docs update    │ ← Apply changes
└──────┬──────────┘
       │
       ▼
┌─────────────────┐
│ @docs status    │ ← Verify sync
└─────────────────┘
```

## Best Practices

1. **Always analyze before mapping**
   - Run `@docs analyze` to understand SOW impact
   - Review suggestions before creating mappings

2. **Keep SOWs organized**
   - Use consistent naming with dates
   - Include brief descriptive names
   - Maintain SOW template structure

3. **Map to specific sections**
   - Don't map entire documents
   - Target specific sections that need updates
   - Use section headings exactly as they appear

4. **Review before applying**
   - Always preview changes with `@docs update`
   - Check for conflicts between multiple SOWs
   - Validate generated content

5. **Regular synchronization**
   - Run `@docs status` to check for outdated docs
   - Schedule regular `@docs sync` runs
   - Keep mappings current as SOWs change

6. **Maintain audit trail**
   - Change markers show SOW source
   - Change History tables track modifications
   - Mapping file logs sync timestamps

## Integration with Nova Framework

The `@docs` agent integrates with other Nova agents:

### From @requirements
```
If a feature needs interface documentation:
@docs create interface-agreements/[feature]-api.md
```

### From @design
```
Reference interface agreements in design docs:
See docs/interface-agreements/auth-api.md for API contract
```

### From @plan/@code
```
Link tasks to documentation:
Task: Implement endpoint per docs/interface-agreements/auth-api.md
```

## Commands Quick Reference

| Command | Purpose |
|---------|---------|
| `@docs analyze <sow>` | Identify documentation impacts |
| `@docs map <sow> <doc>` | Create SOW → Doc mapping |
| `@docs unmap <sow> <doc>` | Remove mapping |
| `@docs update <doc>` | Update document from SOWs |
| `@docs sync` | Batch update all docs |
| `@docs status` | Show sync status |
| `@docs list [type]` | List documentation |
| `@docs help` | Show all commands |

## Questions?

Use `@docs help` for detailed command information or `@docs help <command>` for specific command usage.
