#!/usr/bin/env node
'use strict';

/**
 * collect.js
 *
 * CLI entry point for the Copilot AIC usage journal collector. Thin by design: it loads
 * config.json, resolves every path to an absolute value (never `process.cwd()` — hooks run
 * with cwd set to whatever repo fired them), and wires workspace-map -> collector-state ->
 * attribution -> ledger, all mutating steps run under run-lock's exclusive lock.
 *
 * Path resolution rule: config.json is always read via `__dirname`; `dataRoot`, `ledgerPath`,
 * and every journal root are expanded from config.json's absolute (env-var) values via
 * `os.homedir()` / `process.env`. Nothing is ever written inside a git repo at runtime — all
 * mutable output lives under `dataRoot` (default `%USERPROFILE%\.copilot-usage`).
 *
 * Pipeline (normal run): acquire lock -> discover workspaces -> Phase 1 collection (replay +
 * finalize; state.json held in memory only, NOT yet saved) -> attribute each finalized request
 * -> build schema-whitelisted ledger records -> ledger.append -> ONLY THEN persist state.json
 * (saveState) -> emit summary artifacts -> release lock. state.json must never mark a journal
 * file/pending request as "processed" before the ledger append it feeds has durably succeeded:
 * if the append throws (locked/unwritable ledger path, disk error), state.json must stay
 * exactly as it was before the run, so the same records are naturally reprocessed and
 * re-appended next time — ledger.append's content-hash dedupe makes a resend always safe, never
 * producing a duplicate line. `--dry-run` runs discovery/collection with `persist:false` and a
 * read-only ledger diff — no lock needed, nothing is written anywhere.
 * `--compact` skips discovery entirely and just compacts the ledger under the lock.
 *
 * `--quiet` (the Copilot lifecycle hook entry point): throttled, silent, exit-0-always. See
 * the "quiet mode" section below for the full contract — this is a correctness requirement
 * (hook stdout is parsed as JSON by the VS Code/Copilot hook runner; exit code 2 blocks the
 * session), not hardening. `--status` is the read-only companion: it never runs a collection
 * pass, so it is always safe/fast to invoke, including while a `--quiet` run holds the lock.
 *
 * Flags:
 *   --dry-run      run discovery + replay + attribution and report counts/sample, write nothing
 *   --full-rescan  ignore stored size/mtime, force a full replay of every discovered file
 *   --compact      compact the ledger to one line per requestId (under the lock), skip collection
 *   --json         print a machine-readable summary (counts only — no prompt/response text)
 *   --status       read-only: print dataRoot/ledger/last-run/error/pending diagnostics, run nothing
 *   --quiet        hook mode: throttled, silent stdout, exits 0 on every path (see below)
 *   --force        (with --quiet) bypass the throttle window; still honors the lock
 *   --report       read-only: print rollup totals/breakdowns + last-7-days trend, run nothing
 *   --since <d>    (with --report/--export) only records at/after this date (YYYY-MM-DD, Asia/Saigon)
 *   --until <d>    (with --report/--export) only records at/before this date (YYYY-MM-DD, Asia/Saigon)
 *   --agent <name> (with --report/--export) only records attributed to this agent
 *   --export <fmt> read-only: write csv|md to <dataRoot>/exports/ (honors --since/--until/--agent)
 *   (default)      print a short human-readable summary line
 *
 * Rollup/dashboard emission (Phase 4): every successful, non-throttled full-pipeline run (the
 * default CLI invocation, and every non-throttled `--quiet`/`--force` run) regenerates
 * `<dataRoot>/usage-summary.json`, `<dataRoot>/usage-summary.js`, and copies
 * `usage-dashboard.html` into `<dataRoot>`, all inside the same run-lock as the ledger append,
 * each via atomic temp+rename. `--report`/`--export`/`--status`/`--dry-run` are read-only and
 * never trigger this emission or take the lock.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const { discoverWorkspaces } = require('./lib/workspace-map');
const { runCollection, loadState, saveState } = require('./lib/collector-state');
const { attribute } = require('./lib/attribution');
const ledger = require('./lib/ledger');
const { withLock } = require('./lib/run-lock');
const rollup = require('./lib/rollup');

const CONFIG_PATH = path.join(__dirname, 'config.json');
const DEFAULT_GRACE_SECONDS = 120;
const DEFAULT_ABANDON_SECONDS = 24 * 60 * 60;
const DEFAULT_THROTTLE_SECONDS = 60;
const DEFAULT_DATA_ROOT = '%USERPROFILE%\\.copilot-usage';
const DEFAULT_LEDGER_PATH = '%USERPROFILE%\\.copilot-usage\\usage-ledger.jsonl';
const DEFAULT_SPEC_REPO_MARKER = 'ccb-hu-tm-specs';
const DEFAULT_STALE_AFTER_HOURS = rollup.DEFAULT_STALE_AFTER_HOURS;

// Phase 4 (rollups/dashboard) output — all written under dataRoot, never inside a git repo.
const SUMMARY_JSON_FILE_NAME = 'usage-summary.json';
const SUMMARY_JS_FILE_NAME = 'usage-summary.js';
const DASHBOARD_FILE_NAME = 'usage-dashboard.html';
const DASHBOARD_SOURCE_PATH = path.join(__dirname, DASHBOARD_FILE_NAME);
const EXPORTS_DIR_NAME = 'exports';

// Bump when collect.js or any lib/ module changes in a way worth surfacing via `--status` —
// e.g. after install-hook.js refreshes a stale copy in a consuming repo.
const COLLECTOR_VERSION = '1.1.0';

const RUN_META_FILE_NAME = 'collector-run-meta.json';
const STATE_FILE_NAME = 'state.json';

/**
 * Expand `%NAME%`-style environment variable references. `%USERPROFILE%` always resolves
 * via `os.homedir()` (robust even if the env var itself is unset); everything else falls
 * back to `process.env`, leaving the token untouched if the variable isn't set.
 * @param {string} input
 * @returns {string}
 */
function expandEnvVars(input) {
  return input.replace(/%([^%]+)%/g, (match, name) => {
    if (name.toUpperCase() === 'USERPROFILE') return os.homedir();
    const value = process.env[name];
    return value !== undefined ? value : match;
  });
}

/**
 * Load and resolve config.json into absolute paths + settings ready for the lib modules to
 * consume directly (no further env-var/relative-path handling downstream).
 *
 * Test-only override seam: `USAGE_COLLECTOR_DATA_ROOT` / `USAGE_COLLECTOR_LEDGER_PATH` /
 * `USAGE_COLLECTOR_ROOTS_JSON` env vars, when set, override the corresponding config.json
 * value. This lets process-spawn tests (the `--quiet` exit-0/silent-stdout contract can only
 * be verified via a real child process) point the collector at an isolated temp dataRoot
 * without ever touching config.json or real data under `%USERPROFILE%\.copilot-usage`. Unset
 * in every normal invocation (hook, scheduled task, manual run) — this is not a supported
 * runtime configuration surface.
 * @returns {{
 *   roots: string[], dataRoot: string, ledgerPath: string, graceSeconds: number,
 *   abandonSeconds: number, throttleSeconds: number, includeBuiltinSkills: boolean,
 *   specRepoMarker: string, specSources: object[]|undefined, staleAfterHours: number,
 * }}
 */
function loadConfig() {
  const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  const config = JSON.parse(raw);

  const roots = Array.isArray(config.roots)
    ? config.roots
        .filter((r) => r && typeof r.path === 'string' && r.enabled !== false)
        .map((r) => path.resolve(expandEnvVars(r.path)))
    : [];

  const dataRoot = path.resolve(expandEnvVars(typeof config.dataRoot === 'string' ? config.dataRoot : DEFAULT_DATA_ROOT));
  const ledgerPath = path.resolve(
    expandEnvVars(typeof config.ledgerPath === 'string' ? config.ledgerPath : DEFAULT_LEDGER_PATH)
  );

  const graceSeconds = Number.isFinite(config.graceSeconds) ? config.graceSeconds : DEFAULT_GRACE_SECONDS;
  const abandonSeconds = Number.isFinite(config.abandonSeconds) ? config.abandonSeconds : DEFAULT_ABANDON_SECONDS;
  const throttleSeconds = Number.isFinite(config.throttleSeconds) ? config.throttleSeconds : DEFAULT_THROTTLE_SECONDS;
  const includeBuiltinSkills = config.includeBuiltinSkills === true;
  const specRepoMarker =
    typeof config.specRepoMarker === 'string' && config.specRepoMarker
      ? config.specRepoMarker
      : DEFAULT_SPEC_REPO_MARKER;
  // Optional override of attribution's built-in spec source list; entry validation lives in
  // attribution.compileSpecSources (defensive — a malformed entry must never break a run).
  const specSources = Array.isArray(config.specSources) ? config.specSources : undefined;
  const staleAfterHours = Number.isFinite(config.staleAfterHours) ? config.staleAfterHours : DEFAULT_STALE_AFTER_HOURS;

  const rootsOverride = process.env.USAGE_COLLECTOR_ROOTS_JSON;
  const dataRootOverride = process.env.USAGE_COLLECTOR_DATA_ROOT;
  const ledgerPathOverride = process.env.USAGE_COLLECTOR_LEDGER_PATH;

  return {
    roots: rootsOverride ? JSON.parse(rootsOverride).map((r) => path.resolve(r)) : roots,
    dataRoot: dataRootOverride ? path.resolve(dataRootOverride) : dataRoot,
    ledgerPath: ledgerPathOverride ? path.resolve(ledgerPathOverride) : ledgerPath,
    graceSeconds,
    abandonSeconds,
    throttleSeconds,
    includeBuiltinSkills,
    specRepoMarker,
    specSources,
    staleAfterHours,
  };
}

/** `--flag value` extraction — returns undefined if the flag is absent or has no following value. */
function argValue(argv, flag) {
  const idx = argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= argv.length) return undefined;
  return argv[idx + 1];
}

function parseArgs(argv) {
  return {
    dryRun: argv.includes('--dry-run'),
    fullRescan: argv.includes('--full-rescan'),
    json: argv.includes('--json'),
    status: argv.includes('--status'),
    compact: argv.includes('--compact'),
    quiet: argv.includes('--quiet'),
    force: argv.includes('--force'),
    report: argv.includes('--report'),
    since: argValue(argv, '--since'),
    until: argValue(argv, '--until'),
    agent: argValue(argv, '--agent'),
    exportFormat: argValue(argv, '--export'),
  };
}

/**
 * Attribute + build schema-whitelisted ledger records for every finalized request Phase 1
 * collected this run. Records with no usable `requestId` are dropped defensively (should
 * never happen — every finalization arm preserves it — but a ledger record without a dedupe
 * key is meaningless, so this is a hard filter rather than a schema-throw for the whole batch).
 * @param {{ workspaceLabel: string, sessionId: string|undefined, request: object, flags: object }[]} collected
 * @param {{ includeBuiltinSkills: boolean, specRepoMarker: string, specSources: object[]|undefined }} config
 * @param {number} collectedAt
 * @returns {object[]}
 */
function buildLedgerRecords(collected, config, collectedAt) {
  const records = [];
  for (const item of collected) {
    const request = item.request || {};
    if (typeof request.requestId !== 'string' || request.requestId.length === 0) continue;

    const flags = item.flags || {};
    const attribution = attribute(request, {
      includeBuiltinSkills: config.includeBuiltinSkills,
      specRepoMarker: config.specRepoMarker,
      specSources: config.specSources,
    });
    const resultMeta = request.result && typeof request.result === 'object' ? request.result.metadata : undefined;

    records.push(
      ledger.buildRecord({
        requestId: request.requestId,
        sessionId: item.sessionId,
        workspace: item.workspaceLabel,
        ts: request.timestamp,
        modelId: request.modelId,
        resolvedModel: resultMeta && typeof resultMeta === 'object' ? resultMeta.resolvedModel : undefined,
        agent: attribution.agent,
        skills: attribution.skills,
        spec: attribution.spec,
        phases: attribution.phases,
        aic: flags.aicMissing ? 0 : request.copilotCredits,
        promptTokens: request.promptTokens,
        completionTokens: request.completionTokens,
        outputTokensFinalRound: resultMeta && typeof resultMeta === 'object' ? resultMeta.outputTokens : undefined,
        elapsedMs: request.elapsedMs,
        partial: flags.partial === true,
        aicMissing: flags.aicMissing === true,
        abandoned: flags.abandoned === true,
        sourceDeleted: flags.sourceDeleted === true,
        collectedAt,
        schemaVersion: ledger.DEFAULT_SCHEMA_VERSION,
      })
    );
  }
  return records;
}

/**
 * Discover + run Phase 1 collection. Deliberately does NOT persist state.json (`persist:false`)
 * — the caller (`runFullPipeline`) is responsible for saving it, and only after `ledger.append`
 * has durably succeeded (see H1 in the module doc comment above / collector-state.js's module
 * doc comment). `readOnly` is left false (the default): this is a real, lock-held run, so a
 * corrupt state.json still gets repaired via the normal rename-aside path, unlike a genuine
 * `--dry-run`. Caller must hold the lock.
 */
function collectAndAttribute(config, flags) {
  const workspaces = discoverWorkspaces(config.roots, {
    onWarning: (message) => process.stderr.write(`[usage-collector] ${message}\n`),
  });

  const { records: collected, stats, state, stateFilePath } = runCollection(workspaces, {
    dataRoot: config.dataRoot,
    graceSeconds: config.graceSeconds,
    abandonSeconds: config.abandonSeconds,
    fullRescan: flags.fullRescan,
    persist: false,
  });

  const collectedAt = Date.now();
  const ledgerRecords = buildLedgerRecords(collected, config, collectedAt);
  return { collected, stats, ledgerRecords, state, stateFilePath };
}

// ── Phase 4: rollup summary + dashboard emission ────────────────────────────────────────────
//
// Runs at the tail of every successful, non-throttled full-pipeline run, still inside the
// caller's run-lock (same lock ledger.append() just used) — so a concurrent reader (the
// dashboard, or a `--report`/`--status` invocation) can never observe a half-written summary,
// and two collector processes can never interleave writes to it. Best-effort: a failure here
// is logged and reported in the returned stats but never thrown — the ledger append already
// durably succeeded by the time this runs, and that must not be undone or reported as a failed
// run just because, say, a permission error blocked the summary file.

/** Escape `<`, `>`, U+2028, U+2029 so a `</script>`-bearing string can never break out of the shim's <script> tag. */
function escapeForScriptShim(jsonText) {
  return jsonText
    .replace(/</g, '\\u003C')
    .replace(/>/g, '\\u003E')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Write `content` to `finalPath` via temp-file-then-rename — readers never see a torn file. If
 * the rename itself fails (e.g. a transient Windows EPERM/EBUSY from an AV scanner/indexer),
 * the temp file is cleaned up rather than left behind under `dataRoot` before the error
 * propagates to the caller (every caller here already treats a summary-emission failure as
 * best-effort/self-healing next run — see `emitSummaryArtifacts`'s doc comment).
 */
function atomicWriteFile(finalPath, content) {
  const dir = path.dirname(finalPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `.${path.basename(finalPath)}.tmp-${process.pid}-${Date.now()}`);
  fs.writeFileSync(tmpPath, content, 'utf8');
  try {
    fs.renameSync(tmpPath, finalPath);
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch (_cleanupErr) {
      // best-effort — a leftover temp file here is a rare double-failure, not worth escalating
    }
    throw err;
  }
}

/**
 * Regenerate `<dataRoot>/usage-summary.json`, `<dataRoot>/usage-summary.js`, and copy
 * `usage-dashboard.html` into `<dataRoot>`. Caller must already hold the run-lock. Never
 * throws — see the section doc comment above.
 * @param {ReturnType<typeof loadConfig>} config
 * @returns {{ ok: true, recordCount: number, generatedAt: number } | { ok: false, error: string }}
 */
function emitSummaryArtifacts(config) {
  try {
    const pendingCount = readPendingCount(config.dataRoot);
    const summary = rollup.buildSummary(config.ledgerPath, {
      pendingCount,
      generatedAt: Date.now(),
      staleAfterHours: config.staleAfterHours,
    });

    const jsonText = JSON.stringify(summary);
    atomicWriteFile(path.join(config.dataRoot, SUMMARY_JSON_FILE_NAME), jsonText);

    const shimText = `window.USAGE_SUMMARY = ${escapeForScriptShim(jsonText)};\n`;
    atomicWriteFile(path.join(config.dataRoot, SUMMARY_JS_FILE_NAME), shimText);

    const dashboardHtml = fs.readFileSync(DASHBOARD_SOURCE_PATH, 'utf8');
    atomicWriteFile(path.join(config.dataRoot, DASHBOARD_FILE_NAME), dashboardHtml);

    return { ok: true, recordCount: summary.records.length, generatedAt: summary.generatedAt };
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    process.stderr.write(`[usage-collector] summary emission failed (ledger write already succeeded): ${message}\n`);
    return { ok: false, error: message };
  }
}

/**
 * Full mutating pipeline: collection + ledger append + state.json save + summary emission. Runs
 * under the lock. Ordering is deliberate and load-bearing: `ledger.append` runs BEFORE
 * `saveState` — if the append throws, this function throws too (propagating to
 * `runFullPipelineWithMeta`'s catch), state.json is never touched, and the exact same records
 * are naturally reprocessed and re-appended on the next run.
 */
function runFullPipeline(config, flags) {
  const { collected, stats, ledgerRecords, state, stateFilePath } = collectAndAttribute(config, flags);
  const ledgerStats = ledger.append(config.ledgerPath, ledgerRecords);
  saveState(stateFilePath, state);
  const summaryStats = emitSummaryArtifacts(config);
  return { collected, stats, ledgerStats, summaryStats };
}

/** Read-only preview: collection with persist:false + a ledger diff (no write). No lock needed. */
function runDryRunPreview(config, flags) {
  const workspaces = discoverWorkspaces(config.roots, {
    onWarning: (message) => process.stderr.write(`[usage-collector] ${message}\n`),
  });

  const { records: collected, stats } = runCollection(workspaces, {
    dataRoot: config.dataRoot,
    graceSeconds: config.graceSeconds,
    abandonSeconds: config.abandonSeconds,
    fullRescan: flags.fullRescan,
    persist: false,
    readOnly: true, // genuine read-only preview — never touch state.json, not even to repair it
  });

  const collectedAt = Date.now();
  const ledgerRecords = buildLedgerRecords(collected, config, collectedAt);
  const plan = ledger.diff(config.ledgerPath, ledgerRecords);

  return {
    collected,
    stats,
    ledgerStats: {
      newCount: plan.newCount,
      updatedCount: plan.updatedCount,
      unchangedCount: plan.unchangedCount,
      tornCount: plan.tornCount,
    },
    sample: plan.sample,
  };
}

function formatLedgerLine(ledgerStats) {
  return `${ledgerStats.newCount} new, ${ledgerStats.updatedCount} updated, ${ledgerStats.unchangedCount} unchanged, ${ledgerStats.tornCount} torn`;
}

function printCollectionSummary(outcome, flags, { dryRun }) {
  const { collected, stats, ledgerStats, sample, summaryStats } = outcome;
  const finalCount = collected.filter((r) => r.flags && r.flags.final).length;
  const partialCount = collected.filter((r) => r.flags && r.flags.partial).length;

  if (flags.json) {
    const payload = { requestCount: collected.length, finalCount, partialCount, stats, ledger: ledgerStats, dryRun };
    if (summaryStats) payload.summary = summaryStats;
    if (dryRun) payload.sample = sample;
    process.stdout.write(JSON.stringify(payload) + '\n');
    return;
  }

  const summarySuffix = summaryStats
    ? summaryStats.ok
      ? `; summary: ${summaryStats.recordCount} record(s) emitted`
      : `; summary: FAILED (${summaryStats.error})`
    : '';

  process.stdout.write(
    `usage-collector: ${collected.length} request(s) (${finalCount} final, ${partialCount} partial) — ` +
      `${stats.filesReprocessed} reprocessed / ${stats.filesSkipped} skipped / ${stats.filesScanned} scanned, ` +
      `${stats.filesPruned} pruned, ${stats.warnings.length} warning(s); ledger: ${formatLedgerLine(ledgerStats)}` +
      `${summarySuffix}${dryRun ? ' (dry-run, nothing written)' : ''}\n`
  );

  if (dryRun && Array.isArray(sample) && sample.length > 0) {
    process.stdout.write('sample record(s):\n');
    for (const record of sample) process.stdout.write(JSON.stringify(record) + '\n');
  }
}

function printCompactSummary(lockResult, flags) {
  if (!lockResult.acquired) {
    process.stdout.write('usage-collector: another run holds the lock, exiting\n');
    return;
  }
  const { lineCount, tornCount } = lockResult.result;
  if (flags.json) {
    process.stdout.write(JSON.stringify({ compact: { lineCount, tornCount } }) + '\n');
  } else {
    process.stdout.write(`usage-collector: compact — ${lineCount} line(s) written, ${tornCount} torn line(s) dropped\n`);
  }
}

// ── run-meta bookkeeping (lastRunAt / lastSuccessAt / lastError / lastSuccessStats) ────────
//
// A tiny sibling file next to state.json/usage-ledger.jsonl under dataRoot, deliberately kept
// separate from collector-state.js's `state.json` (Phase 1 owns that file's shape end to end;
// this phase only needs to read it, never write it — see `readPendingCount`). Same
// temp-file-then-rename atomicity pattern as collector-state.js's `saveState` / ledger.js's
// `compact`, so a reader (e.g. `--status` running concurrently, without the lock) never sees a
// torn/partial JSON file.

function runMetaPath(dataRoot) {
  return path.join(dataRoot, RUN_META_FILE_NAME);
}

/** Missing or corrupt meta -> fresh `{}` (never throws: a blank `--status` is always safe). */
function loadRunMeta(dataRoot) {
  try {
    const raw = fs.readFileSync(runMetaPath(dataRoot), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch (_err) {
    // missing (first run ever) or corrupt (e.g. read mid-write) — a fresh empty meta is safe.
  }
  return {};
}

function saveRunMeta(dataRoot, meta) {
  fs.mkdirSync(dataRoot, { recursive: true });
  const finalPath = runMetaPath(dataRoot);
  const tmpPath = path.join(dataRoot, `.collector-run-meta.tmp-${process.pid}-${Date.now()}.json`);
  fs.writeFileSync(tmpPath, JSON.stringify(meta), 'utf8');
  fs.renameSync(tmpPath, finalPath);
}

/** Best-effort save: a meta-write failure must never mask or replace the real run outcome. */
function safeSaveRunMeta(dataRoot, meta) {
  try {
    saveRunMeta(dataRoot, meta);
  } catch (_err) {
    // intentionally swallowed — see doc comment above.
  }
}

function summarizeStats(outcome) {
  return {
    requestCount: outcome.collected.length,
    filesScanned: outcome.stats.filesScanned,
    filesSkipped: outcome.stats.filesSkipped,
    filesReprocessed: outcome.stats.filesReprocessed,
    filesPruned: outcome.stats.filesPruned,
    warningCount: outcome.stats.warnings.length,
    ledger: outcome.ledgerStats,
    summary: outcome.summaryStats,
  };
}

/**
 * Run the full mutating pipeline with lastRunAt/lastSuccessAt/lastError bookkeeping. The
 * "attempt started" write happens before the pipeline runs ("as early as possible") so a hard
 * crash mid-run still leaves a record that a run was attempted; the outcome write happens
 * immediately after success or failure. Never throws — callers get `{ ok, outcome }` or
 * `{ ok: false, error }` instead, so both the `--quiet` path (which must never throw) and the
 * interactive path (which re-throws `error` itself, see `main()`) share one implementation.
 * Caller must already hold the run-lock.
 * @param {ReturnType<typeof loadConfig>} config
 * @param {ReturnType<typeof parseArgs>} flags
 * @returns {{ ok: true, outcome: object } | { ok: false, error: Error }}
 */
function runFullPipelineWithMeta(config, flags) {
  const meta = loadRunMeta(config.dataRoot);
  meta.lastRunAt = Date.now();
  safeSaveRunMeta(config.dataRoot, meta);

  try {
    const outcome = runFullPipeline(config, flags);
    meta.lastSuccessAt = Date.now();
    meta.lastError = null;
    meta.lastErrorAt = null;
    meta.lastSuccessStats = summarizeStats(outcome);
    safeSaveRunMeta(config.dataRoot, meta);
    return { ok: true, outcome };
  } catch (err) {
    meta.lastError = err && err.message ? err.message : String(err);
    meta.lastErrorAt = Date.now();
    safeSaveRunMeta(config.dataRoot, meta);
    return { ok: false, error: err };
  }
}

// ── --status (read-only diagnostics; never runs a collection pass) ─────────────────────────

/** Total non-empty raw lines + unique-requestId count + torn-line count, without a full parse pass. */
function readLedgerLineStats(ledgerPath) {
  let totalLines = 0;
  try {
    const raw = fs.readFileSync(ledgerPath, 'utf8');
    totalLines = raw.split('\n').filter((line) => line.trim().length > 0).length;
  } catch (err) {
    if (err && err.code !== 'ENOENT') throw err;
  }
  const { records, tornCount } = ledger.readAll(ledgerPath);
  return { totalLines, uniqueRequestIds: records.size, tornCount };
}

/**
 * Sum of still-pending (not yet finalized) requests cached across every tracked file in
 * state.json. Always a pure read (`readOnly:true`): called from both lock-held (summary
 * emission) and lockless (`--status`, `--report`, `--export`) contexts, and this function itself
 * has no business repairing a corrupt state.json — that is `runCollection`'s job during a real
 * mutating run.
 */
function readPendingCount(dataRoot) {
  const state = loadState(path.join(dataRoot, STATE_FILE_NAME), { readOnly: true });
  let pending = 0;
  for (const entry of Object.values(state.files || {})) {
    if (Array.isArray(entry.unfinalizedRequestIds)) pending += entry.unfinalizedRequestIds.length;
  }
  return pending;
}

function formatTimestamp(ms) {
  return typeof ms === 'number' ? new Date(ms).toISOString() : null;
}

function formatAge(ms) {
  if (typeof ms !== 'number') return 'n/a';
  if (ms < 1000) return `${ms}ms ago`;
  return `${Math.round(ms / 1000)}s ago`;
}

/**
 * Build the `--status` payload. Pure read: state.json (via collector-state's own tolerant
 * loader), the ledger file, and run-meta.json. No lock is taken — safe to run concurrently
 * with a `--quiet`/manual run (worst case: a snapshot that's a few ms stale).
 * @param {ReturnType<typeof loadConfig>} config
 */
function buildStatus(config) {
  const now = Date.now();
  const meta = loadRunMeta(config.dataRoot);
  const ledgerStats = readLedgerLineStats(config.ledgerPath);

  return {
    version: COLLECTOR_VERSION,
    dataRoot: config.dataRoot,
    ledgerPath: config.ledgerPath,
    now,
    lastRunAt: typeof meta.lastRunAt === 'number' ? meta.lastRunAt : null,
    lastRunAgeMs: typeof meta.lastRunAt === 'number' ? now - meta.lastRunAt : null,
    lastSuccessAt: typeof meta.lastSuccessAt === 'number' ? meta.lastSuccessAt : null,
    lastSuccessAgeMs: typeof meta.lastSuccessAt === 'number' ? now - meta.lastSuccessAt : null,
    lastError: typeof meta.lastError === 'string' ? meta.lastError : null,
    lastErrorAt: typeof meta.lastErrorAt === 'number' ? meta.lastErrorAt : null,
    ledgerLineCount: ledgerStats.totalLines,
    ledgerUniqueRequestIds: ledgerStats.uniqueRequestIds,
    ledgerTornCount: ledgerStats.tornCount,
    pendingCount: readPendingCount(config.dataRoot),
    lastRunStats: meta.lastSuccessStats && typeof meta.lastSuccessStats === 'object' ? meta.lastSuccessStats : null,
  };
}

function printStatus(config, flags) {
  const status = buildStatus(config);

  if (flags.json) {
    process.stdout.write(JSON.stringify(status) + '\n');
    return status;
  }

  const prunedFiles = status.lastRunStats ? status.lastRunStats.filesPruned : null;
  const lines = [
    `usage-collector --status (v${status.version})`,
    `  dataRoot:                 ${status.dataRoot}`,
    `  ledgerPath:               ${status.ledgerPath}`,
    `  lastRunAt:                ${formatTimestamp(status.lastRunAt) || '(never)'} (${formatAge(status.lastRunAgeMs)})`,
    `  lastSuccessAt:            ${formatTimestamp(status.lastSuccessAt) || '(never)'} (${formatAge(status.lastSuccessAgeMs)})`,
    `  lastError:                ${status.lastError || '(none)'}`,
    `  lastErrorAt:              ${formatTimestamp(status.lastErrorAt) || '(n/a)'}`,
    `  ledger lines:             ${status.ledgerLineCount} (${status.ledgerUniqueRequestIds} unique requestId(s), ${status.ledgerTornCount} torn)`,
    `  pending requests:         ${status.pendingCount}`,
    `  pruned files (last run):  ${prunedFiles === null ? '(no successful run yet)' : prunedFiles}`,
  ];
  process.stdout.write(lines.join('\n') + '\n');
  return status;
}

// ── --report / --export (read-only rollups; torn-tolerant read, no lock) ───────────────────

/** AIC rounded to 2dp for display only — the ledger/summary always keep the raw float. */
function formatAicDisplay(n) {
  return (Math.round(n * 100) / 100).toFixed(2);
}

/** Read the ledger + build the filtered rollup shared by `--report` and `--export`. Read-only. */
function buildFilteredRollup(config, flags) {
  const { records: ledgerMap, tornCount } = ledger.readAll(config.ledgerPath);
  const embedded = Array.from(ledgerMap.values()).map(rollup.toEmbeddedRecord);
  const filters = { since: flags.since, until: flags.until, agent: flags.agent };
  const filteredRecords = rollup.filterEmbeddedRecords(embedded, filters);
  const agg = rollup.aggregateEmbeddedRecords(embedded, filters);
  // `aging` (currently-pending, not-yet-finalized requests) isn't derivable from ledger records
  // alone — see rollup.js's module doc comment — so it's filled in from state.json here, the
  // same source `--status`'s pendingCount already reads.
  agg.partialCounts.aging = readPendingCount(config.dataRoot);
  return { agg, filteredRecords, tornCount, filters };
}

function renderBucketLines(title, bucket) {
  const rows = Object.entries(bucket).sort((a, b) => b[1].aic - a[1].aic);
  const lines = [`  ${title}:`];
  if (rows.length === 0) {
    lines.push('    (none)');
  } else {
    for (const [key, v] of rows) {
      lines.push(
        `    ${key}: AIC ${formatAicDisplay(v.aic)}, prompt ${v.promptTokens}, completion ${v.completionTokens}, requests ${v.requestCount}`
      );
    }
  }
  return lines;
}

function renderTrendLines(agg) {
  const lines = ['  last 7 days:'];
  for (let i = 6; i >= 0; i--) {
    const day = rollup.dayKeyAsiaSaigon(Date.now() - i * 24 * 60 * 60 * 1000);
    const v = agg.byDay[day] || { aic: 0, promptTokens: 0, completionTokens: 0, requestCount: 0 };
    lines.push(
      `    ${day}: AIC ${formatAicDisplay(v.aic)}, tokens ${v.promptTokens + v.completionTokens}, requests ${v.requestCount}`
    );
  }
  return lines;
}

/**
 * `--report`: read-only rollup print — totals, breakdowns by agent/skill/model/workspace/spec,
 * partial/incomplete counts, and a last-7-days daily trend. No lock (torn-tolerant read only).
 * Filters: `--since`/`--until` (`YYYY-MM-DD`, interpreted as Asia/Saigon local dates) and
 * `--agent` (exact match).
 * @param {ReturnType<typeof loadConfig>} config
 * @param {ReturnType<typeof parseArgs>} flags
 */
function printReport(config, flags) {
  const { agg, tornCount, filters } = buildFilteredRollup(config, flags);

  if (flags.json) {
    process.stdout.write(JSON.stringify({ ...agg, tornLines: tornCount, filters }) + '\n');
    return agg;
  }

  const filterSuffix = [
    filters.since ? `since=${filters.since}` : null,
    filters.until ? `until=${filters.until}` : null,
    filters.agent ? `agent=${filters.agent}` : null,
  ]
    .filter(Boolean)
    .join(' ');

  const lines = [
    `usage-collector --report${filterSuffix ? ` (${filterSuffix})` : ''}`,
    `  totals: AIC ${formatAicDisplay(agg.totals.aic)}, prompt ${agg.totals.promptTokens}, completion ${agg.totals.completionTokens}, requests ${agg.totals.requestCount}`,
    ...renderBucketLines('by agent', agg.byAgent),
    ...renderBucketLines('by skill (multi-count — a request counts once per skill it touched)', agg.bySkill),
    ...renderBucketLines('by model', agg.byModel),
    ...renderBucketLines('by workspace', agg.byWorkspace),
    ...renderBucketLines('by spec', agg.bySpec),
    `  partial/incomplete: ${agg.partialCounts.aging} aging, ${agg.partialCounts.abandoned} abandoned, ${agg.partialCounts.sourceDeleted} source deleted, ${agg.partialCounts.aicMissing} AIC missing`,
    `  torn ledger lines: ${tornCount}`,
    ...renderTrendLines(agg),
  ];
  process.stdout.write(lines.join('\n') + '\n');
  return agg;
}

// ── --export csv|md (read-only; writes under <dataRoot>/exports/) ──────────────────────────

const CSV_HEADER = [
  'requestId', 'day', 'ts', 'workspace', 'agent', 'skills', 'model', 'spec', 'phases',
  'aic', 'promptTokens', 'completionTokens', 'partial', 'aicMissing', 'abandoned', 'sourceDeleted',
];
const CSV_FORMULA_LEADERS = new Set(['=', '+', '-', '@']);

/** Formula-injection guard: a cell value starting with =/+/-/@ gets a `'` prefix (both CLI and dashboard). */
function csvGuard(value) {
  const s = String(value);
  return CSV_FORMULA_LEADERS.has(s.charAt(0)) ? `'${s}` : s;
}

function csvCell(value) {
  const guarded = csvGuard(value);
  return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

/** CSV of the currently-filtered per-request embedded records (see rollup.js's toEmbeddedRecord). */
function buildCsv(records) {
  const lines = [CSV_HEADER.join(',')];
  for (const r of records) {
    const row = [
      r.requestId, r.day, r.ts === null ? '' : r.ts, r.workspace, r.agent, r.skills.join('|'), r.model, r.spec,
      r.phases.join('|'),
      r.aic, r.promptTokens, r.completionTokens, r.partial, r.aicMissing, r.abandoned, r.sourceDeleted,
    ];
    lines.push(row.map(csvCell).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

function mdEscape(value) {
  return String(value).replace(/\|/g, '\\|');
}

function renderMdTable(title, bucket) {
  const rows = Object.entries(bucket).sort((a, b) => b[1].aic - a[1].aic);
  const lines = [`## ${title}`, '', '| Key | AIC | Prompt Tokens | Completion Tokens | Requests |', '|---|---|---|---|---|'];
  if (rows.length === 0) {
    lines.push('| (none) | | | | |');
  } else {
    for (const [key, v] of rows) {
      lines.push(`| ${mdEscape(key)} | ${formatAicDisplay(v.aic)} | ${v.promptTokens} | ${v.completionTokens} | ${v.requestCount} |`);
    }
  }
  return lines;
}

/** Markdown summary report — same content as the dashboard's "Export report" button, CLI-side. */
function buildMarkdownReport(agg, tornCount, filters) {
  const lines = ['# Usage Report', '', `Generated: ${new Date().toISOString()}`];
  if (filters.since) lines.push(`Since: ${filters.since}`);
  if (filters.until) lines.push(`Until: ${filters.until}`);
  if (filters.agent) lines.push(`Agent: ${filters.agent}`);
  lines.push(
    '',
    '## Totals',
    '',
    `- AIC: ${formatAicDisplay(agg.totals.aic)}`,
    `- Prompt tokens: ${agg.totals.promptTokens}`,
    `- Completion tokens: ${agg.totals.completionTokens}`,
    `- Requests: ${agg.totals.requestCount}`,
    `- Torn ledger lines: ${tornCount}`,
    ''
  );
  lines.push(...renderMdTable('By Agent', agg.byAgent), '');
  lines.push(...renderMdTable('By Skill (multi-count)', agg.bySkill), '');
  lines.push(...renderMdTable('By Model', agg.byModel), '');
  lines.push(...renderMdTable('By Workspace', agg.byWorkspace), '');
  lines.push(...renderMdTable('By Spec', agg.bySpec), '');
  lines.push(
    '## Partial / Incomplete Data',
    '',
    `- Aging (pending, not yet finalized): ${agg.partialCounts.aging}`,
    `- Abandoned: ${agg.partialCounts.abandoned}`,
    `- Source deleted: ${agg.partialCounts.sourceDeleted}`,
    `- AIC missing: ${agg.partialCounts.aicMissing}`,
    ''
  );
  return lines.join('\n');
}

/**
 * `--export csv|md`: read-only, writes one timestamped file to `<dataRoot>/exports/` (created if
 * missing). Honors `--since`/`--until`/`--agent` identically to `--report`.
 * @param {ReturnType<typeof loadConfig>} config
 * @param {ReturnType<typeof parseArgs>} flags
 * @returns {{ path: string, format: string, rowCount?: number }}
 */
function runExport(config, flags) {
  const format = flags.exportFormat;
  if (format !== 'csv' && format !== 'md') {
    throw new Error(`unknown --export format "${format}" (expected csv or md)`);
  }

  const { agg, filteredRecords, tornCount, filters } = buildFilteredRollup(config, flags);
  const exportsDir = path.join(config.dataRoot, EXPORTS_DIR_NAME);
  fs.mkdirSync(exportsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');

  if (format === 'csv') {
    const outPath = path.join(exportsDir, `usage-export-${stamp}.csv`);
    atomicWriteFile(outPath, buildCsv(filteredRecords));
    return { path: outPath, format, rowCount: filteredRecords.length };
  }

  const outPath = path.join(exportsDir, `usage-export-${stamp}.md`);
  atomicWriteFile(outPath, buildMarkdownReport(agg, tornCount, filters));
  return { path: outPath, format };
}

// ── --quiet (Copilot lifecycle hook entry point) ────────────────────────────────────────────
//
// Contract (test-enforced in __tests__/quiet-contract.test.js via real spawned child
// processes): ALWAYS exit 0, NEVER write to stdout, on every path — success, throttled,
// lock-held, or any thrown error (corrupt state, bad config, ledger write failure, etc).
// Diagnostics go to run-meta.json's `lastError` (always) and optionally stderr (hook runners
// do not treat stderr specially, but a human running the hook command by hand can see it).

/**
 * Throttled, lock-respecting single collection attempt. Never throws (delegates the actual
 * try/catch to `runFullPipelineWithMeta`, which already never throws) and never writes
 * anything to stdout. `--force` bypasses the throttle window but still goes through the lock —
 * a concurrent run still wins if it already holds it.
 * @param {ReturnType<typeof loadConfig>} config
 * @param {ReturnType<typeof parseArgs>} flags
 */
function runQuietOnce(config, flags) {
  const throttleMs = Math.max(0, config.throttleSeconds) * 1000;
  const now = Date.now();
  const meta = loadRunMeta(config.dataRoot);

  if (!flags.force && typeof meta.lastSuccessAt === 'number' && now - meta.lastSuccessAt < throttleMs) {
    return; // throttled — exits immediately, no lock attempted, no work done
  }

  withLock(config.dataRoot, () => runFullPipelineWithMeta(config, flags));
  // Result (ok/error) intentionally ignored here: it was already persisted into run-meta.json
  // by runFullPipelineWithMeta. --quiet never surfaces success/failure via stdout or a throw —
  // `--status` is the surface for that, by design.
}

/**
 * Top-level `--quiet` entry point. Wrapped in its own try/catch so that even a corrupt/missing
 * config.json (the one failure mode outside `runFullPipelineWithMeta`'s own try/catch, since
 * `loadConfig()` runs before a dataRoot is known) cannot escape as a thrown error. Intentionally
 * silent on that path — there is no dataRoot to persist `lastError` into yet, and `--quiet`'s
 * contract forbids stdout on every path; a human invoking the hook command manually can still
 * see the stderr line.
 * @param {string[]} argv
 */
function runQuietCli(argv) {
  try {
    const flags = parseArgs(argv);
    const config = loadConfig();
    runQuietOnce(config, flags);
  } catch (err) {
    try {
      process.stderr.write(
        `[usage-collector] --quiet run failed before dataRoot was resolved: ${err && err.message ? err.message : String(err)}\n`
      );
    } catch (_writeErr) {
      // even the stderr write must never throw past this point
    }
  }
}

/**
 * Run one collection pass and print the requested summary format. Never invoked for `--quiet`
 * (see the `require.main` block below) — this is the interactive/manual/hook-adjacent CLI
 * surface, where a thrown error is allowed to propagate and exit non-zero.
 * @param {string[]} argv - process.argv.slice(2)
 * @returns {object} - shape varies by mode (status/compact/dry-run/full pipeline)
 */
function main(argv) {
  const flags = parseArgs(argv);
  const config = loadConfig();

  if (flags.status) {
    printStatus(config, flags);
    return { status: true };
  }

  if (flags.report) {
    printReport(config, flags);
    return { report: true };
  }

  if (flags.exportFormat) {
    const result = runExport(config, flags);
    if (flags.json) {
      process.stdout.write(JSON.stringify(result) + '\n');
    } else {
      const rowSuffix = typeof result.rowCount === 'number' ? ` (${result.rowCount} row(s))` : '';
      process.stdout.write(`usage-collector: wrote ${result.path}${rowSuffix}\n`);
    }
    return result;
  }

  if (flags.compact) {
    const lockResult = withLock(config.dataRoot, () => ledger.compact(config.ledgerPath));
    printCompactSummary(lockResult, flags);
    return lockResult.acquired ? lockResult.result : { locked: false };
  }

  if (flags.dryRun) {
    const outcome = runDryRunPreview(config, flags);
    printCollectionSummary(outcome, flags, { dryRun: true });
    return outcome;
  }

  const lockResult = withLock(config.dataRoot, () => runFullPipelineWithMeta(config, flags));
  if (!lockResult.acquired) {
    process.stdout.write('usage-collector: another run holds the lock, exiting\n');
    return { locked: false };
  }
  const { ok, outcome, error } = lockResult.result;
  if (!ok) throw error; // interactive/manual run: surface the failure loudly (unlike --quiet)
  printCollectionSummary(outcome, flags, { dryRun: false });
  return outcome;
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  if (argv.includes('--quiet')) {
    // Two layers of "always exit 0": runQuietCli never throws by construction, and this
    // try/finally is a second, literal top-level safety net regardless.
    try {
      runQuietCli(argv);
    } catch (_err) {
      // unreachable by design — final safety net for the exit-0 contract.
    } finally {
      process.exit(0);
    }
  } else {
    try {
      main(argv);
      process.exit(0);
    } catch (err) {
      process.stderr.write(`[usage-collector] fatal: ${err && err.stack ? err.stack : String(err)}\n`);
      process.exit(1);
    }
  }
}

module.exports = {
  main,
  loadConfig,
  expandEnvVars,
  COLLECTOR_VERSION,
  buildStatus,
  runQuietOnce,
  runQuietCli,
  loadRunMeta,
  saveRunMeta,
  // Phase 4: rollups/dashboard — exported for direct unit testing.
  emitSummaryArtifacts,
  escapeForScriptShim,
  atomicWriteFile,
  readPendingCount,
  printReport,
  runExport,
  buildCsv,
  csvCell,
  csvGuard,
  buildMarkdownReport,
};
