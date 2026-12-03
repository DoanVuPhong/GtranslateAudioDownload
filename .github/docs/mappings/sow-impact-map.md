# SOW Impact Mapping

This file tracks the relationships between Statement of Work (SOW) documents and the project documentation they impact.

**Last Updated:** 2026-01-13T00:00:00Z

## Schema Version
1.0

## Usage

This file is automatically managed by the `@docs` agent. Do not edit manually unless you understand the schema.

### Commands that modify this file:
- `@docs map <sow> <doc>` - Add or update a mapping
- `@docs unmap <sow> <doc>` - Remove a mapping
- `@docs analyze <sow>` - Suggests new mappings
- `@docs update <doc>` - Updates sync timestamps
- `@docs sync` - Batch updates sync timestamps

## Mappings

Currently no mappings exist. Use `@docs map` to create relationships between SOWs and documentation.

### Example Mapping Structure:
```json
{
  "sow": "sows/SOW-2024-001.md",
  "impacts": [
    {
      "doc": "use-cases/authentication.md",
      "sections": ["Login Flow", "Session Management"],
      "lastSync": "2026-01-13T10:30:00Z",
      "status": "synced"
    }
  ],
  "lastModified": "2026-01-13T09:00:00Z"
}
```

### Status Values:
- **synced**: Documentation is up-to-date with SOW
- **outdated**: SOW modified after last sync
- **pending**: Mapping created but document not yet updated
- **conflict**: Manual resolution required

## Quick Start

1. Add your SOW documents to `docs/sows/`
2. Run `@docs analyze <sow-file>` to identify impacts
3. Review suggestions and run `@docs map` to confirm
4. Run `@docs update <doc>` to apply changes
5. Run `@docs status` to monitor sync status
