'use strict';

/**
 * ledger.js
 *
 * Append-only JSONL usage ledger at `<dataRoot>/usage-ledger.jsonl`. Multiple lines per
 * `requestId` are allowed (e.g. a partial record later superseded by a final one); the LAST
 * line for a given `requestId` wins on read. A record is appended only when its content
 * (stable-stringified, `collectedAt` excluded) differs from the last stored line for that
 * `requestId` — re-running the collector against unchanged source data appends nothing.
 *
 * Schema whitelist (privacy gate, defense in depth after Phase 1's stripping): every record
 * this module writes has EXACTLY the keys in SCHEMA_KEYS, nothing else. `buildRecord()` is
 * the intended way to construct a conforming record; `append()`/`diff()` re-validate every
 * record against the whitelist regardless of how it was built, so a caller mistake can never
 * leak an extra field into the ledger.
 *
 * Append atomicity: exactly one `fs.appendFileSync` call per run-batch (single buffer) — no
 * interleaved partial lines. Callers must hold `run-lock.js`'s exclusive lock before calling
 * any mutating function here (`append`, `compact`).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SCHEMA_KEYS = Object.freeze([
  'requestId', 'sessionId', 'workspace', 'ts', 'modelId', 'resolvedModel',
  'agent', 'skills', 'spec', 'phases', 'aic', 'promptTokens', 'completionTokens',
  'outputTokensFinalRound', 'elapsedMs', 'partial', 'aicMissing', 'abandoned',
  'sourceDeleted', 'collectedAt', 'schemaVersion',
]);
const SORTED_SCHEMA_KEYS = Object.freeze([...SCHEMA_KEYS].sort());

// v2 adds `phases` ("<spec>/<phase>" composites). v1 lines in an existing ledger stay valid:
// readAll() never schema-validates stored lines, and rollup coerces a missing `phases` to [].
const DEFAULT_SCHEMA_VERSION = 2;
const RENAME_RETRY_ATTEMPTS = 3;
const RENAME_RETRY_BASE_MS = 100;

/** Zero-dependency blocking sleep (mirrors Phase 1's journal-replay retry helper). */
function sleepSync(ms) {
  const sab = new SharedArrayBuffer(4);
  Atomics.wait(new Int32Array(sab), 0, 0, ms);
}

/**
 * Build a ledger record with exactly the SCHEMA_KEYS keys, coercing missing/undefined input
 * fields to schema-safe defaults (`null` for unknown scalars, `[]` for skills, `false` for
 * flags, `0` for aic, `1` for schemaVersion).
 * @param {object} fields
 * @returns {object}
 */
function buildRecord(fields) {
  const f = fields || {};
  return {
    requestId: f.requestId,
    sessionId: f.sessionId === undefined ? null : f.sessionId,
    workspace: f.workspace === undefined ? null : f.workspace,
    ts: typeof f.ts === 'number' ? f.ts : null,
    modelId: f.modelId === undefined ? null : f.modelId,
    resolvedModel: f.resolvedModel === undefined ? null : f.resolvedModel,
    agent: f.agent === undefined ? null : f.agent,
    skills: Array.isArray(f.skills) ? f.skills : [],
    spec: f.spec === undefined ? null : f.spec,
    phases: Array.isArray(f.phases) ? f.phases : [],
    aic: typeof f.aic === 'number' ? f.aic : 0,
    promptTokens: typeof f.promptTokens === 'number' ? f.promptTokens : null,
    completionTokens: typeof f.completionTokens === 'number' ? f.completionTokens : null,
    outputTokensFinalRound: typeof f.outputTokensFinalRound === 'number' ? f.outputTokensFinalRound : null,
    elapsedMs: typeof f.elapsedMs === 'number' ? f.elapsedMs : null,
    partial: f.partial === true,
    aicMissing: f.aicMissing === true,
    abandoned: f.abandoned === true,
    sourceDeleted: f.sourceDeleted === true,
    collectedAt: typeof f.collectedAt === 'number' ? f.collectedAt : Date.now(),
    schemaVersion: typeof f.schemaVersion === 'number' ? f.schemaVersion : DEFAULT_SCHEMA_VERSION,
  };
}

/** Throws if `record` does not have exactly the schema-whitelisted keys (plus a non-empty requestId). */
function validateSchema(record) {
  if (!record || typeof record !== 'object') {
    throw new TypeError('ledger record must be an object');
  }
  const keys = Object.keys(record).sort();
  if (keys.length !== SORTED_SCHEMA_KEYS.length || keys.some((k, i) => k !== SORTED_SCHEMA_KEYS[i])) {
    throw new TypeError(
      `ledger record schema mismatch: got [${keys.join(',')}], expected [${SORTED_SCHEMA_KEYS.join(',')}]`
    );
  }
  if (typeof record.requestId !== 'string' || record.requestId.length === 0) {
    throw new TypeError('ledger record requires a non-empty requestId');
  }
}

/** Stable JSON string of a record, keys sorted, `collectedAt` excluded — the dedupe hash input. */
function stableStringify(record) {
  const keys = Object.keys(record)
    .filter((k) => k !== 'collectedAt')
    .sort();
  const ordered = {};
  for (const k of keys) ordered[k] = record[k];
  return JSON.stringify(ordered);
}

/** Content hash of a record, excluding `collectedAt` — the append-vs-skip decision key. */
function contentHash(record) {
  return crypto.createHash('sha256').update(stableStringify(record), 'utf8').digest('hex');
}

function compareRecords(a, b) {
  const aTs = typeof a.ts === 'number' ? a.ts : 0;
  const bTs = typeof b.ts === 'number' ? b.ts : 0;
  if (aTs !== bTs) return aTs - bTs;
  const aId = String(a.requestId);
  const bId = String(b.requestId);
  return aId < bId ? -1 : aId > bId ? 1 : 0;
}

/**
 * Read the entire ledger, tolerating and counting unparseable ("torn") lines — never throws
 * on a corrupt line. Last line for a given `requestId` wins (Map insertion-order overwrite).
 * @param {string} ledgerPath
 * @returns {{ records: Map<string, object>, tornCount: number }}
 */
function readAll(ledgerPath) {
  const records = new Map();
  let tornCount = 0;

  let raw;
  try {
    raw = fs.readFileSync(ledgerPath, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return { records, tornCount };
    throw err;
  }

  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (_err) {
      tornCount += 1;
      continue;
    }
    if (!parsed || typeof parsed !== 'object' || typeof parsed.requestId !== 'string' || !parsed.requestId) {
      tornCount += 1;
      continue;
    }
    records.set(parsed.requestId, parsed); // sequential overwrite => last-wins
  }

  return { records, tornCount };
}

/**
 * Compute what `append()` would do without writing anything: which of `records` are new,
 * which changed (content hash differs from the stored last line), and which are unchanged.
 * Multiple input records sharing a `requestId` are deduped first (last one in deterministic
 * ts/requestId order wins); output lines are in that same deterministic order.
 * @param {string} ledgerPath
 * @param {object[]} records - records built via buildRecord()
 * @returns {{ lines: string[], newCount: number, updatedCount: number, unchangedCount: number, tornCount: number, sample: object[] }}
 */
function diff(ledgerPath, records) {
  for (const record of records) validateSchema(record);

  const byRequestId = new Map();
  for (const record of records) byRequestId.set(record.requestId, record); // last-in-batch wins
  const ordered = Array.from(byRequestId.values()).sort(compareRecords);

  const { records: existing, tornCount } = readAll(ledgerPath);

  const lines = [];
  let newCount = 0;
  let updatedCount = 0;
  let unchangedCount = 0;

  for (const record of ordered) {
    const prev = existing.get(record.requestId);
    if (!prev) {
      newCount += 1;
      lines.push(JSON.stringify(record));
    } else if (contentHash(prev) !== contentHash(record)) {
      updatedCount += 1;
      lines.push(JSON.stringify(record));
    } else {
      unchangedCount += 1;
    }
  }

  return { lines, newCount, updatedCount, unchangedCount, tornCount, sample: ordered.slice(0, 3) };
}

/**
 * Append `records` to the ledger. Exactly one `fs.appendFileSync` call for the whole batch
 * (single buffer) — no interleaved partial lines. Caller must hold the run-lock.
 * @param {string} ledgerPath
 * @param {object[]} records - records built via buildRecord()
 * @returns {{ newCount: number, updatedCount: number, unchangedCount: number, tornCount: number }}
 */
function append(ledgerPath, records) {
  const plan = diff(ledgerPath, records);
  if (plan.lines.length > 0) {
    fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
    fs.appendFileSync(ledgerPath, plan.lines.join('\n') + '\n', 'utf8');
  }
  return {
    newCount: plan.newCount,
    updatedCount: plan.updatedCount,
    unchangedCount: plan.unchangedCount,
    tornCount: plan.tornCount,
  };
}

/** Rename with Windows EPERM/EBUSY-tolerant retry (x3, linear backoff). Injectable for tests. */
function renameWithRetry(fromPath, toPath, { renameSyncFn = fs.renameSync, sleepFn = sleepSync } = {}) {
  let lastErr;
  for (let attempt = 0; attempt < RENAME_RETRY_ATTEMPTS; attempt++) {
    try {
      renameSyncFn(fromPath, toPath);
      return;
    } catch (err) {
      lastErr = err;
      const retryable = err && (err.code === 'EPERM' || err.code === 'EBUSY');
      if (!retryable || attempt === RENAME_RETRY_ATTEMPTS - 1) break;
      sleepFn(RENAME_RETRY_BASE_MS * (attempt + 1));
    }
  }
  try {
    fs.unlinkSync(fromPath); // clean up the temp file; original ledger is untouched either way
  } catch (_err) {
    // best-effort — a leftover temp file is harmless and never read by readAll()/diff()
  }
  throw lastErr;
}

/**
 * Compact the ledger to one line per `requestId` (last-wins), dropping torn lines. Caller
 * must hold the run-lock for the whole call (read -> write-temp -> rename) so no appender
 * can interleave. On persistent Windows rename failure, the temp file is removed and the
 * original ledger is left completely intact.
 *
 * A ledger file that does not exist at all is left untouched (no-op, nothing to compact — the
 * common case). A ledger that exists but has ZERO valid records because every line is torn
 * garbage is still rewritten to an empty file, so a compact actually cleans up that case too
 * instead of leaving the garbage behind forever.
 * @param {string} ledgerPath
 * @param {{ renameSyncFn?: Function, sleepFn?: Function }} [options] - test-only injection points
 * @returns {{ lineCount: number, tornCount: number }}
 */
function compact(ledgerPath, options = {}) {
  const { records: existing, tornCount } = readAll(ledgerPath);
  if (existing.size === 0 && tornCount === 0) return { lineCount: 0, tornCount };

  const ordered = Array.from(existing.values()).sort(compareRecords);
  const body = ordered.length > 0 ? ordered.map((r) => JSON.stringify(r)).join('\n') + '\n' : '';

  const dir = path.dirname(ledgerPath);
  const tmpPath = path.join(dir, `.usage-ledger.tmp-${process.pid}-${Date.now()}`);
  fs.writeFileSync(tmpPath, body, 'utf8');
  renameWithRetry(tmpPath, ledgerPath, options);

  return { lineCount: ordered.length, tornCount };
}

module.exports = {
  SCHEMA_KEYS,
  DEFAULT_SCHEMA_VERSION,
  buildRecord,
  validateSchema,
  stableStringify,
  contentHash,
  readAll,
  diff,
  append,
  compact,
};
