# UI Fix Workflow

For fixing visual/UI issues. Requires design skills. Uses the `manage_todo_list` tool for phase tracking.

## Required Skills (activate in order)
1. `ui-ux-pro-max` - Design database + principles (ALWAYS FIRST)
2. `frontend-design` - Implementation patterns

## Pre-fix Research
Use the `ui-ux-pro-max` skill to look up product-type, style, and accessibility guidance for the
component being fixed. Follow that skill's own instructions for any helper scripts it provides.

## Todo Setup (Before Starting)

```
manage_todo_list(todoList=[
  { id: 1, title: "Analyze visual issue", status: "not-started" },
  { id: 2, title: "Implement UI fix",     status: "not-started" },
  { id: 3, title: "Verify visually",      status: "not-started" },
  { id: 4, title: "Browser DevTools check", status: "not-started" },
  { id: 5, title: "Test compilation",     status: "not-started" },
  { id: 6, title: "Update design docs",   status: "not-started" },
])
```

## Workflow

### Step 1: Analyze
Mark todo 1 `in-progress`.
Analyze screenshots/videos with the `screenshot_page` / `read_page` browser tools.

- Read `./docs/design-guidelines.md` first
- Identify exact visual discrepancy

Mark todo 1 `completed`.

### Step 2: Implement
Mark todo 2 `in-progress`.
Spawn a `ccb-hu-ui-ux` subagent via `runSubagent` (or activate the `frontend-design` skill).

Mark todo 2 `completed`.

### Step 3: Verify Visually
Mark todo 3 `in-progress`.
Capture with `screenshot_page` and analyze the result.

- Capture parent container, not whole page
- Compare to design guidelines
- If incorrect → keep todo 3 `in-progress`, loop back to Step 2

Mark todo 3 `completed`.

### Step 4: Browser DevTools Check
Mark todo 4 `in-progress`.
Use the `web-testing` skill or the browser tools (`open_browser_page`, `read_page`, `click_element`, `screenshot_page`) to inspect and interact with the page.

Mark todo 4 `completed`.

### Step 5: Test
Mark todo 5 `in-progress`.
Spawn a `ccb-hu-tester` subagent via `runSubagent` for a compilation/build check.

Mark todo 5 `completed`.

### Step 6: Document
Mark todo 6 `in-progress`.
Update `./docs/design-guidelines.md` if needed.

Mark todo 6 `completed`.

## Tips
- Use the browser tools (`screenshot_page`, `read_page`) to capture and analyze visual state
- Use the `ui-ux-pro-max` skill for design references and the `web-design-guidelines` skill for accessibility/UX review
