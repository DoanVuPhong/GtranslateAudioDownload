---
name: ccb-hu-nova-feature-management
description: "Use when managing multi-feature workflows via Node.js scripts. Triggered for @feature commands and checking active feature context for Nova agents."
---

# Feature Management Skill

Deterministic feature creation, switching, listing, and status tracking for Nova agents.

## When to Use This Skill

- User invokes `@feature` commands (create, switch, list, status, help)
- Agent activation requires checking current feature context
- Working with features in the `ccb-hu-tm-specs/specs/` directory

## Instructions

### Pre-Usage: CWD Safety Check (IMPORTANT)

Before running any `feature-cli.js` command, make sure the current working directory (CWD) is the workspace root that contains both `.nova/` and `ccb-hu-tm-specs/`.

If `.nova/` is missing in the current folder:
- Change directory to the correct workspace root (the one that should own Nova features).
- If that workspace root doesn't have `.nova/` yet, run `gh nova init` from that workspace root.

Only after the CWD is correct, run the `feature-cli.js` command.

### Repo Checkout Requirement

Feature folders and spec files are created under `ccb-hu-tm-specs/specs/`. The CLI **requires** the `ccb-hu-tm-specs/` repository to be checked out (present as a folder) under the workspace root.

**If a command returns `code: "SPECS_REPO_MISSING"`:**
1. MUST use `vscode_askQuestions` (or equivalent `askQuestions`) to ask the user to clone or pull `ccb-hu-tm-specs` into the workspace.
2. MUST NOT silently fall back to a root-level `specs/` directory.
3. Example prompt to user: "The `ccb-hu-tm-specs` repository is not checked out in this workspace. Please clone or pull it (e.g. `git clone <url> ccb-hu-tm-specs`) and then retry."

### Usage

Execute commands via:
```bash
node .github/skills/ccb-hu-nova-feature-management/scripts/feature-cli.js <command> [args]
```

| Command | Usage | Description |
|---------|-------|-------------|
| `create` | `create <path>` | Create new feature, initialize requirements.md |
| `switch` | `switch <path>` | Switch to existing feature |
| `list` | `list [category]` | List features in tree view |
| `status` | `status` | Show current active feature |
| `help` | `help [command]` | Show command help |

**Path format:** lowercase letters, numbers, hyphens, underscores. Each segment must start with a lowercase letter. Use `/` for categories (e.g., `auth/login`).

**Output:** JSON with `{ "success": true/false, "data": {...} }` or `{ "error": "...", "code": "..." }`.

## Examples

### Create a feature
```bash
node .github/skills/ccb-hu-nova-feature-management/scripts/feature-cli.js create auth/login
```
Map JSON to output: `data.feature`, `data.breadcrumb`, `data.specsRoot`
```
✅ Feature Created: {data.feature}
📍 Location: {data.breadcrumb}
📄 Initialized: {data.specsRoot}/{data.feature}/requirements.md
📦 Specs root: {data.specsRoot}
```

### Switch feature
```bash
node .github/skills/ccb-hu-nova-feature-management/scripts/feature-cli.js switch dashboard
```
Map JSON to output: `data.feature`, `data.breadcrumb`, `data.specsRoot`
```
🔄 Switched to: {data.feature}
📍 Location: {data.breadcrumb}
📦 Specs root: {data.specsRoot}
```

### Check status (run on agent activation)
```bash
node .github/skills/ccb-hu-nova-feature-management/scripts/feature-cli.js status
```
Check `data.hasActiveFeature` to determine which format:

**If `data.hasActiveFeature` is true:** use `data.activeFeature`, `data.breadcrumb`, `data.specsRoot`
```
🎯 Active Feature: {data.activeFeature}
📍 Location: {data.breadcrumb}
📦 Specs root: {data.specsRoot}
```

**If `data.hasActiveFeature` is false:**
```
📂 No active feature

🚀 Quick Actions:
• @feature create <name>              Create new feature
• @feature create <category>/<name>   Create in category
• @feature switch <path>              Switch to existing
• @feature list                       Show all features
```

### List features
```bash
node .github/skills/ccb-hu-nova-feature-management/scripts/feature-cli.js list
```
Map JSON to output: `data.total`, iterate `data.features[].path`
```
📂 Features ({data.total}):
• {data.features[0].path}
• {data.features[1].path}
...
```

## Reference

**Feature detection:** A directory is a feature if it contains `requirements.md`, `design.md`, or `tasks.md`.

**Error codes:** `INVALID_PATH`, `FEATURE_EXISTS`, `FEATURE_NOT_FOUND`, `MISSING_DIRECTORIES`, `SPECS_REPO_MISSING`

<required>
**On activation:**
1. Use `manage_todo_list` to plan feature management steps — mark in-progress before starting, completed immediately after finishing.
2. Parse the @feature command and determine the target operation.
3. Execute the appropriate Node.js script for the feature lifecycle action.
4. Verify active feature context is consistent after the operation.
</required>
