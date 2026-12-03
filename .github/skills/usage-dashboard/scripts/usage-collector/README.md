# usage-collector

Collects GitHub Copilot / VS Code agent usage (AIC credits, agent/skill/spec attribution) from
local chat-session journals into one shared, privacy-scrubbed JSONL ledger, without depending on
the user remembering to run anything. Phase 1 (journal replay + incremental state) and Phase 2
(attribution + ledger + write lock) built the collector; this phase (3) wires it into a Copilot
lifecycle hook, a Windows logon/daily scheduled task, and a `--status` diagnostic — the
"automation" layer that makes collection happen on its own.

## Architecture

```
Copilot agent turn ends (Stop hook fires)
        │
        ▼
node collect.js --quiet   ──throttled/locked──▶  skip (recent success, or another run holds the lock)
        │
        ▼ (not throttled, lock acquired)
discover workspaces → replay journals (Phase 1) → attribute agent/skill/spec (Phase 2)
        → build schema-whitelisted records → append to the shared ledger (Phase 2)
        → record lastSuccessAt/lastError in collector-run-meta.json
```

Every repo that installs the hook gets its OWN COPY of this folder under
`<repo>/.github/skills/usage-dashboard/scripts/usage-collector/`, but every copy reads/writes the SAME
user-level `dataRoot` (default `%USERPROFILE%\.copilot-usage`, see `config.json`) and is
serialized by Phase 2's exclusive file lock — so N repos with the hook installed still produce
ONE ledger, safely, regardless of which repo's copy happens to fire.

Catch-up channels (a hook only fires while an agent session is active):

- **Windows logon task** (`install-scheduled-task.js`, `/SC ONLOGON`): catches the very first
  activity after a reboot/logon and closes the gap for sessions that ended right before the
  machine was shut down.
- **Windows daily task** (same script, `/SC DAILY`, 09:00): catches long-running sessions that
  never log off/on, and generally bounds "how stale can the ledger get" to at most a day even if
  the hook never fires.
- **Manual run** (`node collect.js` or `--force`): always available, bypasses the throttle.

## Hook event verification

**Decision: `Stop`** (documented, not yet observed firing live — see "Manual user verification
steps" below).

On-machine evidence (read-only inventory of all three local repos' `.github/hooks/settings.json`,
this run): every existing hook entry uses `UserPromptSubmit` (all three repos) or `SessionStart`
(WORKSPACE, AGENTSHUB), both PascalCase, both wired to `dev-rules-reminder.cjs` /
`feature-context-injector.cjs`. **No post-tool or session-end event was found live on this
machine** — this only establishes what's *proven*, not what's *available*.

Live docs (fetched this run):

- `code.visualstudio.com/docs/agent-customization/hooks` lists eight PascalCase hook events:
  `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PreCompact`, `SubagentStart`,
  `SubagentStop`, **`Stop`** ("Agent session ends" — fires once per agent turn completing).
- `docs.github.com/en/copilot/reference/hooks-reference` confirms the same event under an
  `agentStop`/`Stop` alias ("Main agent finishes a turn"), plus notes hook stdout is parsed as
  JSON and exit code 2 is a blocking error — the basis for the `--quiet` contract below.

Per the phase's decision rule ("verify whether a session-stop/end event exists — preferred if it
fires reliably, since it aligns with 'when an agent run finishes'"): `Stop` is chosen over
`PostToolUse` (fires once per *tool call*, i.e. many times per turn — noisier, no better signal
once throttled anyway) and over the `UserPromptSubmit` fallback (fires at the *start* of the
*next* prompt, so it captures the *previous* turn one prompt later — `Stop` captures it
immediately, modulo Phase 1's flush lag). `Stop` also matches the PascalCase casing already live
in all three repos (this is the VS Code hook surface, not the standalone Copilot CLI's camelCase
naming).

**Not verified by an actual firing in this run** — the implementation task this README shipped
under was explicitly scope-restricted from triggering an interactive Copilot request. This is a
real, open manual verification step (see below). If `Stop` turns out not to fire reliably on a
given VS Code build, change `HOOK_EVENT_NAME` in `install-hook.js` to `'UserPromptSubmit'`
(proven live in all three repos) and re-run the installer — the scheduled task and `--status`
staleness detection are independent of which event is chosen, so this is a safe, low-cost
fallback.

## Setup

**Single switch (preferred):** `node .github/skills/usage-dashboard/scripts/usage-collector/setup.js --open`
— idempotently registers the hook in THIS repo, ensures both scheduled tasks, sanity-checks
the spec attribution sources, runs a full collection, and opens the dashboard. The
usage-dashboard skill runs exactly this on every activation. The steps below remain for hooking
OTHER repos and for doing the pieces individually.

## Spec attribution sources

Spec/phase attribution scans each request's `file://` URIs against a list of **spec sources**.
The built-in defaults (derived from `config.json`'s `specRepoMarker`, default
`ccb-hu-tm-specs`) cover every layout the team uses, with no config edit needed:

| Layout on disk                        | Emitted spec key            | Who uses it |
|---------------------------------------|-----------------------------|-------------|
| `<marker>/specs/<slug>/…`             | `<slug>` (bare — historical)| dev         |
| `<marker>/testing-spec/<ticket>/…`    | `testing-spec/<ticket>`     | QA          |
| `<marker>/ia/<ticket>/…`              | `ia/<ticket>`               | IA          |
| `<marker>/estimates/<TICKET>-*.md`    | `estimates/<TICKET>`        | BA          |
| `specs/<slug>/…` (any repo root)      | `<slug>` (bare)             | dev         |

Estimate files are flat, so their spec id comes from the file name: everything matching
`^([A-Z]+-[0-9]+)` groups under that ticket (`CHSOW-139-estimate.md` and
`CHSOW-139-req-breakdown.md` both roll up to `estimates/CHSOW-139`); non-conforming names fall
back to the full basename. Phase files (`phase-NN-*.md`, flat or under `phases/`) are captured
for every folder-kind source, composited as `<specKey>/<phase>` — the dashboard's spec→phase
drill-down works for all of them. URIs under `.github/`, `.claude/`, or `node_modules/` are
never spec-attributed (skill packages contain `specs/`-shaped decoy paths).

Teams with a different layout can replace the defaults wholesale via `specSources` in
`config.json` (the presence of the key disables ALL defaults):

```json
"specSources": [
  { "match": "my-specs-repo/specs/", "kind": "folder" },
  { "match": "my-specs-repo/quotes/", "kind": "file", "label": "quotes", "idPattern": "^(Q-[0-9]+)" }
]
```

`match` is compared at a `/` path-segment boundary; `kind` is `folder` (id = first segment
after the match) or `file` (id = `.md` basename, optionally reduced by `idPattern`); `label`
prefixes the emitted key so same-named ids from different categories never merge. Attribution
history is rebuilt for whatever journals still exist on disk by `node collect.js --full-rescan`.

### 1. Install the hook into a repo

```
node .github/skills/usage-dashboard/scripts/usage-collector/install-hook.js <target-repo-path> [--dry-run] [--root <repos-root>]
```

- `<target-repo-path>` must resolve under the allowed repos root — by default the parent
  directory of the repo this installer ships in (derived at runtime, no per-machine script
  edit needed); pass `--root <path>` for targets living elsewhere. The target must contain
  `.git` and `.github/`.
- Copies this whole folder into `<target>/.github/skills/usage-dashboard/scripts/usage-collector/` (overwrite —
  re-running is how you push a version update to an already-hooked repo). A pre-existing
  `config.json` at the target is preserved on refresh, so per-repo settings such as
  `specRepoMarker`/`specSources` survive version updates.
- Merges `{"type":"command","command":"node .github/skills/usage-dashboard/scripts/usage-collector/collect.js --quiet"}`
  into `<target>/.github/hooks/settings.json`'s `Stop` array, creating the file if it doesn't
  exist. A `settings.json.bak-<epoch-ms>` backup is written first whenever a settings.json
  already existed. Every other entry, in every other event array, is left untouched — re-run
  the installer as many times as you like, it's a no-op past the first successful run (verified
  in `__tests__/install-hook.test.js` against copies of the real WORKSPACE/AGENTSHUB/
  QUOTATRACKING settings.json content).
- `--dry-run` prints the exact plan (file list, resulting settings.json text) and writes nothing.

### 2. Install the scheduled tasks (default install — not optional)

```
node .github/skills/usage-dashboard/scripts/usage-collector/install-scheduled-task.js
```

Creates two Windows Task Scheduler tasks (`schtasks /Create`) running THIS repo's
`collect.js --quiet` with absolute `node.exe` + script paths:

- `CopilotUsageCollector_Logon` — `/SC ONLOGON`
- `CopilotUsageCollector_Daily` — `/SC DAILY /ST 09:00`

Both run as the current user, only while logged on (`/RL LIMITED`, no `/RU`/`/RP` — no stored
credentials). Use `--print` to see the exact `schtasks` command lines without running them, and
`--remove` to uninstall both tasks (combine with `--print` to preview the delete commands).

### 3. Verify

```
node .github/skills/usage-dashboard/scripts/usage-collector/collect.js --status
```

Should show a recent `lastSuccessAt` and `lastError: (none)` shortly after the hook or scheduled
task first fires. See "Manual user verification steps" below for what to actually watch for.

## `--quiet` contract (why the hook is safe to leave in place)

Hook stdout is parsed as JSON by the VS Code/Copilot hook runner, and exit code 2 blocks the
session — so `collect.js --quiet`:

- **Always exits 0** — a top-level try/catch (two layers, belt-and-suspenders) guarantees this
  even if `config.json` itself is unreadable.
- **Never writes to stdout**, on any path — success, throttled, lock-held, or a thrown error
  deep in the pipeline. Diagnostics go to `collector-run-meta.json`'s `lastError` (always) and
  optionally stderr (a human running the hook command by hand can still see it; the hook runner
  itself does not surface stderr specially).
- **Throttles**: exits immediately (no lock even attempted) if the last *successful* run was
  less than `throttleSeconds` (config.json, default 60) ago. `--force` bypasses the throttle
  but still goes through the lock — a concurrently-running collection still wins.

Verified in `__tests__/quiet-contract.test.js` by spawning real child processes with four
induced failures (corrupt `state.json`, a held lock, a thrown error from a blocked ledger-write
path, and a corrupt `config.json`) — every one exits 0 with empty stdout.

## `--status`

Read-only, never runs a collection pass (safe to invoke anytime, including while another run
holds the lock). Reports: `dataRoot`/`ledgerPath` location, `lastRunAt`/`lastSuccessAt` + age,
`lastError`/`lastErrorAt`, ledger line count (raw lines, unique `requestId` count, torn-line
count), pending (not-yet-finalized) request count, pruned-file count from the last successful
run, and the collector version. Add `--json` for a machine-readable payload.

## Flush-lag behavior

The request that's actively streaming when a hook fires is, by Phase 1 design, never captured by
that same fire — `copilotCredits` (or the grace-period fallback) isn't final yet mid-stream. This
is fine by design: the NEXT trigger (the next hook fire, the daily task, or a manual run) picks
it up incrementally. The one gap this doesn't close on its own is "the very last request of the
day, right before the machine sleeps/shuts down" — that's exactly what the scheduled tasks exist
for (logon catches it the next morning; daily catches it if the machine never actually shuts
down).

## Fallbacks

- **Chosen event doesn't fire**: switch `HOOK_EVENT_NAME` in `install-hook.js` to
  `'UserPromptSubmit'` (proven live) and re-run the installer on every hooked repo. The
  scheduled task and `--status` are unaffected either way.
- **Hook fires but throws on every run**: `--quiet` still exits 0/silent (session never breaks);
  `--status` surfaces `lastError` so the failure is visible on demand rather than silently
  invisible forever.
- **No trigger fires at all** (hook removed, repo moved, scheduled task deleted): `--status`'s
  `lastSuccessAt` goes stale — this is the generic dead-hook detection surface Phase 4's
  dashboard staleness banner is built on top of.

## Packaging to `ccb-hu-nova-packages`

QUOTATRACKING is a POC; the production distribution path is `ccb-hu-nova-packages`
(`ccb-hu-distro`), the same mechanism that already ships `dev-rules-reminder.cjs` /
`feature-context-injector.cjs` into WORKSPACE and AGENTSHUB. Migration is now a copy operation,
not a redesign:

- This entire `.github/skills/usage-dashboard/scripts/usage-collector/` folder (`collect.js`, `lib/`,
  `config.json`, `install-hook.js`, `install-scheduled-task.js`, this README) **is** the package
  payload — check it into the nova package as-is.
- The hook entry (`{"type":"command","command":"node .github/skills/usage-dashboard/scripts/usage-collector/collect.js --quiet"}`
  in the `Stop` array) is the same `settings.json` fragment `install-hook.js` already produces —
  the nova materialization step needs the same merge semantics (preserve existing entries,
  match-on-substring idempotence) this installer already implements and tests.
- `dataRoot` defaults to a user-profile path (`%USERPROFILE%\.copilot-usage`), so **zero
  per-repo configuration** is needed in consuming repos — every repo's copy converges on the
  same ledger automatically, which is exactly what makes "install into N repos" safe.

## Troubleshooting

- **`--status` shows a stale `lastSuccessAt`**: the hook likely isn't firing (see "Chosen event
  doesn't fire" above) or the scheduled tasks aren't installed (`schtasks /Query /TN
  CopilotUsageCollector_Logon`). Run `node collect.js --force` manually to confirm the pipeline
  itself still works; if that succeeds and updates `--status`, the trigger (not the collector)
  is the problem.
- **`--status` shows a `lastError`**: read the message — it's the real exception (e.g. a
  permission error, a moved/missing journal root). `state.json` is only saved AFTER the ledger
  append it depends on has succeeded (both still inside the same run lock), so a failed run
  leaves `state.json` exactly as it was before the attempt — nothing is marked "processed", and
  the same records are naturally re-collected and re-appended on the next successful run; fix
  the underlying cause and the next trigger (or `--force`) recovers on its own, with no lost
  data and no duplicate ledger lines (ledger.append's content-hash dedupe makes a resend safe).
- **Stale lock suspected** (a crashed process left `collector.lock` behind): no manual cleanup
  needed — `run-lock.js` takes over any lock older than 5 minutes automatically (atomic
  rename-then-create, never delete-then-create). If you must clear it immediately, deleting
  `<dataRoot>\collector.lock` by hand is safe (worst case: a concurrently-running collector
  loses its lock and its next write attempt just re-acquires).
- **Hook not firing at all**: confirm the entry actually landed —
  `type .github\hooks\settings.json` (or `--dry-run` the installer again; it's idempotent and
  will report `already present, unchanged` if it's there). Confirm you're on a VS Code build
  that supports the `Stop` event (see "Hook event verification" above); if not, switch to
  `UserPromptSubmit`.
- **Repo moved**: the hook command and the collector copy are both repo-relative
  (`.github/skills/usage-dashboard/scripts/usage-collector/collect.js`, cwd = the firing repo's root) — moving the
  repo doesn't break anything. `dataRoot`/`ledgerPath` are resolved from `config.json` via
  `__dirname`, never `cwd`, so they're unaffected too.

## Manual user verification steps

These cannot be performed by an automated agent run (interactive Copilot requests were
explicitly out of scope for the implementation session that produced this README):

1. Run `node .github/skills/usage-dashboard/scripts/usage-collector/install-hook.js C:\Users\tranh1\Desktop\TM\QUOTATRACKING`
   (and WORKSPACE, AGENTSHUB) for real.
2. Run `node .github/skills/usage-dashboard/scripts/usage-collector/install-scheduled-task.js` for real (no
   `--print`), then confirm with `schtasks /Query /TN CopilotUsageCollector_Logon` and
   `schtasks /Query /TN CopilotUsageCollector_Daily`.
3. In a hooked workspace, send a trivial Copilot agent request and let it finish a full turn.
4. Run `node .github/skills/usage-dashboard/scripts/usage-collector/collect.js --status` and confirm
   `lastSuccessAt` is recent (or wait for the next trigger/scheduled run if `Stop` doesn't fire
   immediately) and that the request appears in the ledger (`ledger lines` increments, or
   `pending requests` shows it queued if it hasn't cleared Phase 1's grace period yet).
5. If `lastSuccessAt` never updates after a real agent turn, treat `Stop` as unsupported on this
   VS Code build: switch to `UserPromptSubmit` per "Fallbacks" above and repeat step 3 (this
   time the *next* prompt after the turn should trigger it).
6. Log off/on (or reboot) once and confirm the logon task fires (`--status` age resets).
