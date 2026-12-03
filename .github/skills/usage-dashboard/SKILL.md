---
name: usage-dashboard
description: 'Use when the user asks to see, open, refresh, or set up their Copilot AIC/credit usage dashboard or report — trigger phrases: "usage dashboard", "AIC report", "credit usage", "usage report", "how many credits", "open the usage dashboard", "show my copilot usage", "set up usage tracking", "install the usage collector/hook".'
---

## When to Use

- User asks to "open the usage dashboard" or "show my usage/credits"
- User asks for an "AIC report", "credit usage", or "usage report"
- User asks how many AIC credits/tokens they've used, by agent/skill/spec/phase/model/day
- User asks to "set up usage tracking" or "install the usage collector/hook"

# Usage Dashboard

One switch does everything. `setup.js` is idempotent — it registers the `Stop` hook in this
repo's `.github/hooks/settings.json` if missing, ensures both Windows scheduled tasks, sanity-
checks the spec attribution sources, refreshes the data, and opens the dashboard. Already-done
steps are no-ops, so the same command serves first-time setup AND every later "open the
dashboard".

## Steps

1. Run the single switch:

   ```powershell
   node .github/skills/usage-dashboard/scripts/usage-collector/setup.js --open
   ```

2. Read its output and relay anything actionable:
   - `hook — added` on first run; `already present` afterwards (both fine).
   - `task … — failed (WARNING …)` is non-fatal — the hook still collects; offer to retry.
   - `config — WARNING: none of the spec source folders…` means spec/phase attribution is off:
     find the user's spec repo folder name (or ask), set `specRepoMarker` (or a custom
     `specSources` list — see the collector README "Spec attribution sources") in
     `scripts/usage-collector/config.json`, and re-run step 1. Per-repo config.json survives
     version refreshes, so this edit is safe.

3. If setup exits non-zero (the collect step failed), do NOT open a stale dashboard. Diagnose:

   ```powershell
   node .github/skills/usage-dashboard/scripts/usage-collector/collect.js --status
   ```

   Read `lastError`/`lastErrorAt` and explain the cause (corrupt `state.json`, permission
   error, moved journal root — see the collector README "Troubleshooting" for fixes).

## Notes

- The dashboard has its own in-page time-range filter (Today/7d/30d/All + custom dates), charts,
  tables, and CSV/Markdown export buttons — no need to re-run the collector for those, they
  re-aggregate client-side from the already-embedded data.
- The Breakdown tab holds the drill-down tables: Tokens per Spec (click a spec for its
  per-phase breakdown) and Agent → Skill (click an agent for the skills triggered in its
  requests). Phase attribution credits a request to a phase only when a tool call touched
  that `phase-NN-*.md` file.
- For a quick terminal-only answer instead of opening the dashboard, use
  `node .github/skills/usage-dashboard/scripts/usage-collector/collect.js --report` (add
  `--since`/`--until`/`--agent` to filter).
- To hook ANOTHER repo (setup.js only wires the repo this skill lives in), run
  `node .github/skills/usage-dashboard/scripts/usage-collector/install-hook.js <repo-path>`
  (`--dry-run` first; `--root <path>` if the target lives outside this repo's parent folder).
- If `--status` never shows a hook-triggered run after a real Copilot agent turn, apply the
  README "Fallbacks" section (switch the hook event to `UserPromptSubmit`, re-run setup.js)
  on the user's behalf.

<required>
**On activation:**
1. Run `node .github/skills/usage-dashboard/scripts/usage-collector/setup.js --open` and check its exit code.
2. Relay setup's WARNING lines to the user (fix `specRepoMarker`/`specSources` yourself when the workspace makes the right value obvious, then re-run).
3. On non-zero exit, run `collect.js --status` and report the diagnosed cause instead of opening a broken/stale page.
</required>
