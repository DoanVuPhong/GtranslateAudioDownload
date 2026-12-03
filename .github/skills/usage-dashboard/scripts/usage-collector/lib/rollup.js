'use strict';

/**
 * rollup.js
 *
 * Pure aggregation of ledger records into the summary shape consumed by `--report`, the
 * persisted `usage-summary.json`/`.js`, and the dashboard's client-side re-aggregation.
 * Reuses `ledger.js`'s `readAll()` last-wins dedupe; never writes anything.
 *
 * Dimensions: agent, skill (multi-count — a request is counted once per skill it touched, so
 * `bySkill` sums can exceed the request-unique grand total; this is documented behavior, not a
 * bug), model (`resolvedModel` preferred, `modelId` fallback), workspace, spec (`null` ->
 * `"unattributed"`), day (Asia/Saigon local calendar day). Asia/Saigon has a fixed UTC+7 offset
 * with no DST, so day bucketing is exact fixed-offset arithmetic — no IANA tz-database lookup
 * needed (keeps this zero-dependency and correct even on a minimal-ICU Node build).
 *
 * `parseDateBoundary` / `filterEmbeddedRecords` / `aggregateEmbeddedRecords` are pure functions
 * with no Node-specific dependencies (no `fs`, no `require`) so they can run unmodified in a
 * browser — `usage-dashboard.html` embeds a byte-identical copy for client-side `file://`
 * filtering (no bundler available there). `__tests__/rollup.test.js` proves fixture parity
 * between the two copies so they can never silently drift.
 *
 * `partialCounts.aging` (currently-pending, not-yet-finalized request count) is NOT derivable
 * from ledger records alone — a pending request has no ledger line yet, by definition. Callers
 * that want an honest `aging` figure must pass `pendingCount` (sourced from
 * `collector-state.js`'s `state.json`, the same source `collect.js --status` already reads) into
 * `buildSummary()`; the pure `aggregateEmbeddedRecords()` always reports `aging: 0` on its own,
 * since it only ever sees already-finalized ledger records.
 */

const ledger = require('./ledger');

const ASIA_SAIGON_OFFSET_MS = 7 * 60 * 60 * 1000;
const UNATTRIBUTED_SPEC = 'unattributed';
const BUILTIN_AGENT = 'copilot-builtin';
const UNKNOWN_MODEL = 'unknown';
const UNKNOWN_WORKSPACE = 'unknown';
const DEFAULT_STALE_AFTER_HOURS = 24;

/** `resolvedModel` preferred, `modelId` fallback, `"unknown"` if neither is a usable string. */
function resolveModel(record) {
  const r = record || {};
  if (typeof r.resolvedModel === 'string' && r.resolvedModel) return r.resolvedModel;
  if (typeof r.modelId === 'string' && r.modelId) return r.modelId;
  return UNKNOWN_MODEL;
}

/** Asia/Saigon (UTC+7, no DST) local calendar date for a ms-epoch timestamp, as `YYYY-MM-DD`. */
function dayKeyAsiaSaigon(ts) {
  if (typeof ts !== 'number' || !Number.isFinite(ts)) return 'unknown';
  return new Date(ts + ASIA_SAIGON_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Resolve a `--since`/`--until`/preset filter input to a ms-epoch UTC boundary.
 * - A `YYYY-MM-DD` string is interpreted as an Asia/Saigon *local* calendar date; `endOfDay`
 *   picks the last ms of that local day instead of its first.
 * - Any other parseable date string (e.g. an ISO timestamp) is passed through `Date.parse`.
 * - A number is assumed to already be a ms-epoch UTC boundary and returned unchanged.
 * @param {string|number} input
 * @param {boolean} endOfDay
 * @returns {number|null} null if `input` is missing/unparseable
 */
function parseDateBoundary(input, endOfDay) {
  if (typeof input === 'number' && Number.isFinite(input)) return input;
  if (typeof input !== 'string' || !input.trim()) return null;

  const trimmed = input.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!m) {
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }

  const localMidnightUtcMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - ASIA_SAIGON_OFFSET_MS;
  return endOfDay ? localMidnightUtcMs + 24 * 60 * 60 * 1000 - 1 : localMidnightUtcMs;
}

/**
 * Ledger record (full schema, see `ledger.js`) -> whitelisted embedded-record shape used by
 * the dashboard, CSV/MD export, and `--report`. Coerces missing/malformed fields to safe
 * defaults rather than throwing — a rollup must never crash on a record the ledger already
 * accepted.
 * @param {object} record
 */
function toEmbeddedRecord(record) {
  const r = record || {};
  return {
    requestId: typeof r.requestId === 'string' ? r.requestId : '',
    ts: typeof r.ts === 'number' && Number.isFinite(r.ts) ? r.ts : null,
    day: dayKeyAsiaSaigon(r.ts),
    workspace: typeof r.workspace === 'string' && r.workspace ? r.workspace : UNKNOWN_WORKSPACE,
    agent: typeof r.agent === 'string' && r.agent ? r.agent : BUILTIN_AGENT,
    skills: Array.isArray(r.skills) ? r.skills.filter((s) => typeof s === 'string' && s) : [],
    model: resolveModel(r),
    spec: typeof r.spec === 'string' && r.spec ? r.spec : UNATTRIBUTED_SPEC,
    phases: Array.isArray(r.phases) ? r.phases.filter((p) => typeof p === 'string' && p) : [],
    aic: typeof r.aic === 'number' && Number.isFinite(r.aic) ? r.aic : 0,
    promptTokens: typeof r.promptTokens === 'number' && Number.isFinite(r.promptTokens) ? r.promptTokens : 0,
    completionTokens:
      typeof r.completionTokens === 'number' && Number.isFinite(r.completionTokens) ? r.completionTokens : 0,
    partial: r.partial === true,
    aicMissing: r.aicMissing === true,
    abandoned: r.abandoned === true,
    sourceDeleted: r.sourceDeleted === true,
  };
}

/**
 * Filter embedded records by `since`/`until` (inclusive, Asia/Saigon-local-date-aware via
 * `parseDateBoundary`) and exact `agent` match. Pure — no I/O.
 * @param {object[]} records - `toEmbeddedRecord()` output
 * @param {{ since?: string|number, until?: string|number, agent?: string }} [filters]
 */
function filterEmbeddedRecords(records, filters) {
  const f = filters || {};
  const sinceMs = f.since !== undefined && f.since !== null ? parseDateBoundary(f.since, false) : null;
  const untilMs = f.until !== undefined && f.until !== null ? parseDateBoundary(f.until, true) : null;
  const agentFilter = typeof f.agent === 'string' && f.agent ? f.agent : null;

  return records.filter((record) => {
    if (sinceMs !== null && (record.ts === null || record.ts < sinceMs)) return false;
    if (untilMs !== null && (record.ts === null || record.ts > untilMs)) return false;
    if (agentFilter && record.agent !== agentFilter) return false;
    return true;
  });
}

function emptyBucketEntry() {
  return { aic: 0, promptTokens: 0, completionTokens: 0, requestCount: 0 };
}

function bumpBucket(bucket, key, record) {
  if (!bucket[key]) bucket[key] = emptyBucketEntry();
  bucket[key].aic += record.aic;
  bucket[key].promptTokens += record.promptTokens;
  bucket[key].completionTokens += record.completionTokens;
  bucket[key].requestCount += 1;
}

/**
 * Filter (see `filterEmbeddedRecords`) then aggregate embedded records into the summary shape.
 * Pure — no I/O, no Node-specific globals — mirrored byte-for-byte in `usage-dashboard.html`
 * for client-side filtering; `__tests__/rollup.test.js` proves fixture parity between the two.
 * `partialCounts.aging` is always `0` here (see module doc comment) — `buildSummary()` fills
 * it in from an externally-supplied pending count.
 * @param {object[]} records - `toEmbeddedRecord()` output
 * @param {{ since?: string|number, until?: string|number, agent?: string }} [filters]
 */
function aggregateEmbeddedRecords(records, filters) {
  const filtered = filterEmbeddedRecords(records, filters || {});

  const totals = emptyBucketEntry();
  const byAgent = {};
  const bySkill = {};
  const byModel = {};
  const byWorkspace = {};
  const bySpec = {};
  const byDay = {};
  const partialCounts = { aging: 0, abandoned: 0, sourceDeleted: 0, aicMissing: 0 };

  for (const record of filtered) {
    totals.aic += record.aic;
    totals.promptTokens += record.promptTokens;
    totals.completionTokens += record.completionTokens;
    totals.requestCount += 1;

    bumpBucket(byAgent, record.agent, record);
    bumpBucket(byModel, record.model, record);
    bumpBucket(byWorkspace, record.workspace, record);
    bumpBucket(bySpec, record.spec, record);
    bumpBucket(byDay, record.day, record);
    for (const skill of record.skills) bumpBucket(bySkill, skill, record);

    if (record.abandoned) partialCounts.abandoned += 1;
    if (record.sourceDeleted) partialCounts.sourceDeleted += 1;
    if (record.aicMissing) partialCounts.aicMissing += 1;
  }

  return { totals, byAgent, bySkill, byModel, byWorkspace, bySpec, byDay, partialCounts };
}

/**
 * Read the ledger (last-wins, torn-line-tolerant) and build the full summary object emitted as
 * `usage-summary.json`/`.js` and consumed by `--report`/`--export`. Read-only — never mutates
 * the ledger, never needs the write lock itself (though `collect.js` currently only calls it
 * while already holding the lock, to keep summary emission atomic with the ledger write it
 * follows).
 * @param {string} ledgerPath
 * @param {{ pendingCount?: number, generatedAt?: number, staleAfterHours?: number, filters?: object }} [options]
 * @returns {{
 *   generatedAt: number, staleAfterHours: number, totals: object, byAgent: object,
 *   bySkill: object, byModel: object, byWorkspace: object, bySpec: object, byDay: object,
 *   partialCounts: object, tornLines: number, records: object[],
 * }}
 */
function buildSummary(ledgerPath, options) {
  const opts = options || {};
  const { records: ledgerMap, tornCount } = ledger.readAll(ledgerPath);
  const embedded = Array.from(ledgerMap.values()).map(toEmbeddedRecord);
  const agg = aggregateEmbeddedRecords(embedded, opts.filters);

  agg.partialCounts.aging = typeof opts.pendingCount === 'number' ? opts.pendingCount : 0;

  return {
    generatedAt: typeof opts.generatedAt === 'number' ? opts.generatedAt : Date.now(),
    // Embedded so the static dashboard (no server, no config.json access) can render the
    // staleness banner using the same threshold `collect.js` was configured with at emission
    // time.
    staleAfterHours: typeof opts.staleAfterHours === 'number' ? opts.staleAfterHours : DEFAULT_STALE_AFTER_HOURS,
    totals: agg.totals,
    byAgent: agg.byAgent,
    bySkill: agg.bySkill,
    byModel: agg.byModel,
    byWorkspace: agg.byWorkspace,
    bySpec: agg.bySpec,
    byDay: agg.byDay,
    partialCounts: agg.partialCounts,
    tornLines: tornCount,
    records: embedded,
  };
}

module.exports = {
  ASIA_SAIGON_OFFSET_MS,
  UNATTRIBUTED_SPEC,
  BUILTIN_AGENT,
  UNKNOWN_MODEL,
  UNKNOWN_WORKSPACE,
  DEFAULT_STALE_AFTER_HOURS,
  resolveModel,
  dayKeyAsiaSaigon,
  parseDateBoundary,
  toEmbeddedRecord,
  filterEmbeddedRecords,
  aggregateEmbeddedRecords,
  buildSummary,
};
