'use strict';

/**
 * collector-state.js
 *
 * Owns `<dataRoot>/state.json` (incremental per-file bookkeeping), resume-safety
 * verification, and the three-arm request finalization/abandonment rule. This is the
 * only module that mutates anything on disk at runtime, and it only ever writes under
 * `dataRoot` (never inside a git repo — the caller is responsible for resolving an
 * absolute, repo-external `dataRoot`).
 *
 * Finalization rule (a request must always reach a terminal state):
 *   1. `copilotCredits` present -> final.
 *   2. Else `modelState.completedAt` set and `now - completedAt > graceSeconds` -> final,
 *      partial:true, aicMissing:true (credits are absent by construction in this arm).
 *   3. Else (no completedAt, no credits) and `timestamp` older than `abandonSeconds` ->
 *      final, partial:true, abandoned:true.
 *   Otherwise the request stays pending.
 *
 * Incremental design: a file is only re-read (full replay from line 0) when its
 * `{sizeBytes, mtimeMs}` differ from the stored state, or it has never been seen before,
 * or `fullRescan` is requested. Unchanged files are never opened; their cached pending
 * requests are still swept every run (arm 2/3 only — no credits data is cached, so arm 1
 * can only ever fire during an actual replay) purely from state.json data, so a pending
 * request whose file goes quiet still reaches a terminal state on wall-clock time alone.
 * Full rescans are always safe: state is a cache, never the source of truth — Phase 2's
 * ledger dedupes by content hash.
 *
 * Pending-entry attribution cache: alongside `{requestId, timestamp, completedAt, sessionId,
 * workspaceLabel}`, each cached pending entry also stores `agent` (the already-sanitized
 * `resolveAgent()` output) and `modelId` — small scalars, never prompt text or raw
 * modeInfo/response payloads — so that a request finalized by the wall-clock sweep (never
 * re-reads the journal) still lands in the ledger with correct agent/model attribution instead
 * of the `copilot-builtin`/`unknown` defaults a bare `{requestId, timestamp}` would produce.
 * The same privacy invariant that governs the ledger governs state.json: nothing beyond these
 * short, already-allowlisted scalars is ever cached.
 *
 * `runCollection()`'s caller controls WHEN state.json is durably persisted via the `persist`
 * option: this module always computes the full in-memory `state` object regardless of
 * `persist`, but only calls `saveState()` itself when `persist !== false`. `collect.js` calls
 * this with `persist:false` for its full pipeline and saves state itself only after the ledger
 * append that depends on this run's records has succeeded — state.json must never mark a
 * journal file/pending request as "processed" before the record it produced has been durably
 * written to the ledger, or a failed append silently and permanently loses that record (the
 * next run would see the file's `{size,mtime}` unchanged and skip it forever).
 */

const fs = require('fs');
const path = require('path');

const { replayJournal, hashLine } = require('./journal-replay');
const { resolveAgent } = require('./attribution');

const STATE_FILE_NAME = 'state.json';
const LOCKED_FILE_RETRY_DELAY_MS = 50;

// ── state.json load/save ────────────────────────────────────────────────────────────────

/**
 * Load `<dataRoot>/state.json`. Missing file -> fresh empty state. Corrupt/truncated file
 * -> (default) renamed aside as `state.corrupt-<ts>.json`, warning logged to stderr, fresh
 * empty state returned (safe: triggers a full rescan of every file this run).
 * @param {string} stateFilePath
 * @param {{ readOnly?: boolean }} [options] - `readOnly:true` (used by lockless read paths —
 *   `--status`, `--report`, `--export`, `--dry-run`) skips the rename-aside mutation on a
 *   corrupt file: it still returns a fresh empty state (so the read path never throws), but
 *   leaves the corrupt file exactly where it is for the next real (mutating, lock-held) run to
 *   repair. Avoids a lockless invocation ever touching disk outside its own designated outputs.
 * @returns {{ files: Record<string, object> }}
 */
function loadState(stateFilePath, options = {}) {
  const readOnly = options.readOnly === true;
  if (!fs.existsSync(stateFilePath)) {
    return { files: {} };
  }
  try {
    const raw = fs.readFileSync(stateFilePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || typeof parsed.files !== 'object' || parsed.files === null) {
      throw new Error('state.json missing a valid "files" map');
    }
    return parsed;
  } catch (err) {
    if (readOnly) {
      process.stderr.write(
        `[usage-collector] state.json corrupt (read-only path, left in place for a mutating run to repair): ${err.message}\n`
      );
      return { files: {} };
    }
    try {
      const corruptPath = path.join(path.dirname(stateFilePath), `state.corrupt-${Date.now()}.json`);
      fs.renameSync(stateFilePath, corruptPath);
      process.stderr.write(`[usage-collector] state.json corrupt, moved aside to ${corruptPath}: ${err.message}\n`);
    } catch (renameErr) {
      process.stderr.write(`[usage-collector] state.json corrupt and could not be moved aside: ${renameErr.message}\n`);
    }
    return { files: {} };
  }
}

/**
 * Atomically persist state (temp file + rename) under `dataRoot`, creating the directory
 * if this is the first run.
 * @param {string} stateFilePath
 * @param {{ files: Record<string, object> }} state
 */
function saveState(stateFilePath, state) {
  const dir = path.dirname(stateFilePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `.state.tmp-${process.pid}-${Date.now()}.json`);
  fs.writeFileSync(tmpPath, JSON.stringify(state), 'utf8');
  fs.renameSync(tmpPath, stateFilePath);
}

// ── resume-safety verification ──────────────────────────────────────────────────────────

const BACKWARD_SCAN_CHUNK = 8 * 1024;
const BACKWARD_SCAN_MAX = 8 * 1024 * 1024; // generous cap vs. the ~27KB largest line observed live

/** Read forward from `startOffset` in `fd` until the first `\n`; returns line text or null. */
function readLineFromOffset(fd, startOffset, fileSize) {
  const cap = Math.min(fileSize - startOffset, BACKWARD_SCAN_MAX);
  if (cap <= 0) return null;
  const buf = Buffer.alloc(cap);
  const bytesRead = fs.readSync(fd, buf, 0, cap, startOffset);
  const text = buf.toString('utf8', 0, bytesRead);
  const nlIdx = text.indexOf('\n');
  if (nlIdx === -1) return null;
  return text.slice(0, nlIdx);
}

/** Read backward from `endOffset` to the previous `\n` (or file start); returns the line ending at endOffset. */
function readLineEndingAt(fd, endOffset) {
  let scanStart = Math.max(0, endOffset - BACKWARD_SCAN_CHUNK);
  let scanLen = endOffset - scanStart;
  while (scanLen >= 0) {
    const buf = Buffer.alloc(scanLen);
    if (scanLen > 0) fs.readSync(fd, buf, 0, scanLen, scanStart);
    const text = buf.toString('utf8');
    const lastNl = text.lastIndexOf('\n');
    if (lastNl !== -1) {
      return text.slice(lastNl + 1);
    }
    if (scanStart === 0) {
      return text; // line starts at byte 0 of the file
    }
    if (endOffset - scanStart >= BACKWARD_SCAN_MAX) return null; // safety cap exceeded
    const nextStart = Math.max(0, scanStart - BACKWARD_SCAN_CHUNK);
    scanLen = endOffset - nextStart;
    scanStart = nextStart;
  }
  return null;
}

/**
 * Verify that resuming trust in a previously-seen file is still safe:
 *   (a) firstLineHash still matches line 0
 *   (b) the byte at resumeOffset-1 is `\n`
 *   (c) lastLineHash still matches the line ending at resumeOffset
 * Any mismatch, file shrink, or read anomaly returns false (caller must treat the file as
 * needing an unconditional full replay and should not trust continuity of bookkeeping).
 * @param {string} filePath
 * @param {{ resumeOffset: number, firstLineHash: string, lastLineHash: string }} entry
 * @returns {boolean}
 */
function verifyResumeSafety(filePath, entry) {
  if (!entry || !entry.resumeOffset || !entry.firstLineHash || !entry.lastLineHash) return false;

  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch (_err) {
    return false;
  }
  if (stat.size < entry.resumeOffset) return false; // shrink -> unsafe

  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
  } catch (_err) {
    return false;
  }
  try {
    const firstLine = readLineFromOffset(fd, 0, stat.size);
    if (firstLine === null || hashLine(firstLine) !== entry.firstLineHash) return false;

    const boundaryByte = Buffer.alloc(1);
    const bytesRead = fs.readSync(fd, boundaryByte, 0, 1, entry.resumeOffset - 1);
    if (bytesRead !== 1 || boundaryByte[0] !== 0x0a) return false;

    const lastLine = readLineEndingAt(fd, entry.resumeOffset - 1);
    if (lastLine === null || hashLine(lastLine) !== entry.lastLineHash) return false;

    return true;
  } catch (_err) {
    return false;
  } finally {
    fs.closeSync(fd);
  }
}

// ── locked-file tolerance ───────────────────────────────────────────────────────────────

/** Blocking sleep via Atomics.wait — zero-dependency way to give a transient writer a moment. */
function sleepSync(ms) {
  const sab = new SharedArrayBuffer(4);
  Atomics.wait(new Int32Array(sab), 0, 0, ms);
}

/** Replay a journal, retrying once (after a short pause) if the first attempt throws. */
function replayWithRetry(filePath) {
  try {
    return replayJournal(filePath);
  } catch (_firstErr) {
    sleepSync(LOCKED_FILE_RETRY_DELAY_MS);
    return replayJournal(filePath); // let a second failure propagate to the caller
  }
}

// ── finalization rule ───────────────────────────────────────────────────────────────────

/**
 * Classify one request against the three-arm finalization rule.
 * @param {{ copilotCredits?: number, modelState?: { completedAt?: number }, timestamp?: number }} request
 * @param {{ graceSeconds: number, abandonSeconds: number, now: number }} opts
 * @returns {null|{ final: true, partial?: boolean, aicMissing?: boolean, abandoned?: boolean }}
 *   null means "still pending".
 */
function classifyRequest(request, { graceSeconds, abandonSeconds, now }) {
  if (request.copilotCredits !== undefined && request.copilotCredits !== null) {
    return { final: true };
  }

  const completedAt =
    request.modelState && typeof request.modelState.completedAt === 'number'
      ? request.modelState.completedAt
      : undefined;

  if (completedAt !== undefined) {
    const elapsedSec = (now - completedAt) / 1000;
    if (elapsedSec > graceSeconds) {
      return { final: true, partial: true, aicMissing: true };
    }
    return null; // within grace, keep pending
  }

  const timestamp = typeof request.timestamp === 'number' ? request.timestamp : undefined;
  if (timestamp !== undefined) {
    const elapsedSec = (now - timestamp) / 1000;
    if (elapsedSec > abandonSeconds) {
      return { final: true, partial: true, abandoned: true };
    }
  }

  return null; // still pending
}

/**
 * Build the synthetic `request` object for a record emitted from the cached-pending sweep
 * (arm 2/3, wall-clock finalization, or the deleted-file prune pass) — this module never
 * re-reads the journal for these, so the request must be reconstructed from the small
 * attribution snapshot cached on the pending entry (see the module doc comment). The
 * `modeInfo.modeInstructions.name` shape mirrors what `attribution.js`'s `resolveAgent()`
 * expects from a REAL replayed request, so `collect.js`'s `buildLedgerRecords()` calls
 * `attribute()` on this synthetic object unmodified and gets back the exact agent name that was
 * cached at pending-cache time — no separate code path needed downstream.
 * @param {{ requestId: string, timestamp?: number, agent?: string, modelId?: string }} pending
 */
function syntheticSweptRequest(pending) {
  return {
    requestId: pending.requestId,
    timestamp: pending.timestamp,
    modelId: pending.modelId,
    modeInfo: { isBuiltin: false, modeInstructions: { name: pending.agent } },
  };
}

// ── main incremental collection pass ────────────────────────────────────────────────────

/**
 * @param {{ hashDir: string, workspaceLabel: string, journalFiles: string[] }[]} workspaces -
 *   the return value of `discoverWorkspaces()`; may carry non-enumerable-array `rootsConfigured`
 *   / `rootsUnreadable` counters (see workspace-map.js) used below to detect a broken discovery
 *   pass.
 * @param {{
 *   dataRoot: string,
 *   graceSeconds: number,
 *   abandonSeconds: number,
 *   fullRescan?: boolean,
 *   persist?: boolean,
 *   readOnly?: boolean,
 *   now?: number,
 * }} options - `persist:false` means "don't call saveState() at the end of THIS call" (used both
 *   by a genuine `--dry-run` and by collect.js's real pipeline, which defers the actual
 *   saveState() call until its own ledger.append() has succeeded — see the module doc comment
 *   above). `readOnly:true` is a stricter, separate signal meaning "never mutate state.json on
 *   disk at all from this call," including loadState()'s corrupt-file rename-aside repair —
 *   only a genuine read-only preview (`--dry-run`) should set it; collect.js's deferred-persist
 *   real run leaves it false so a corrupt state.json still gets repaired during a real,
 *   lock-held run.
 * @returns {{
 *   records: { workspaceLabel: string, sessionId: string|undefined, request: object, flags: object }[],
 *   stats: { filesScanned: number, filesSkipped: number, filesReprocessed: number, filesPruned: number, warnings: string[] },
 *   state: { files: Record<string, object> },
 *   stateFilePath: string,
 * }}
 */
function runCollection(workspaces, options) {
  const graceSeconds = options.graceSeconds;
  const abandonSeconds = options.abandonSeconds;
  const now = typeof options.now === 'number' ? options.now : Date.now();
  const persist = options.persist !== false;
  const readOnly = options.readOnly === true;
  const stateFilePath = path.join(options.dataRoot, STATE_FILE_NAME);

  const state = loadState(stateFilePath, { readOnly });
  const records = [];
  const stats = { filesScanned: 0, filesSkipped: 0, filesReprocessed: 0, filesPruned: 0, warnings: [] };

  const seenPaths = new Set();
  const skippedPaths = new Set();

  for (const workspace of workspaces) {
    for (const filePath of workspace.journalFiles) {
      seenPaths.add(filePath);
      stats.filesScanned += 1;

      let stat;
      try {
        stat = fs.statSync(filePath);
      } catch (_err) {
        continue; // vanished between discovery and now — the prune pass will catch it
      }

      const prevEntry = state.files[filePath];
      const unchanged =
        !options.fullRescan &&
        prevEntry &&
        prevEntry.sizeBytes === stat.size &&
        prevEntry.mtimeMs === stat.mtimeMs;

      if (unchanged) {
        stats.filesSkipped += 1;
        skippedPaths.add(filePath);
        continue;
      }

      if (prevEntry && !options.fullRescan && !verifyResumeSafety(filePath, prevEntry)) {
        stats.warnings.push(`resume-safety anomaly, full replay performed: ${filePath}`);
      }

      let replay;
      try {
        replay = replayWithRetry(filePath);
      } catch (err) {
        stats.warnings.push(`skipped locked/unreadable file (state left untouched): ${filePath}: ${err.message}`);
        continue;
      }

      const newPending = [];
      for (const request of replay.requests) {
        const flags = classifyRequest(request, { graceSeconds, abandonSeconds, now });
        if (flags) {
          records.push({ workspaceLabel: workspace.workspaceLabel, sessionId: replay.sessionId, request, flags });
        } else {
          newPending.push({
            requestId: request.requestId,
            timestamp: request.timestamp,
            completedAt: request.modelState && typeof request.modelState.completedAt === 'number'
              ? request.modelState.completedAt
              : undefined,
            sessionId: replay.sessionId,
            workspaceLabel: workspace.workspaceLabel,
            // Attribution snapshot (see module doc comment): short, already-sanitized scalars
            // only, so a later wall-clock sweep of this same entry (arm 2/3, below — never
            // re-reads the journal) can still emit a correctly-attributed record.
            agent: resolveAgent(request),
            modelId: typeof request.modelId === 'string' ? request.modelId : undefined,
          });
        }
      }

      state.files[filePath] = {
        sizeBytes: stat.size,
        mtimeMs: stat.mtimeMs,
        resumeOffset: replay.resumeOffset,
        firstLineHash: replay.firstLineHash,
        lastLineHash: replay.lastLineHash,
        unfinalizedRequestIds: newPending,
      };
      stats.filesReprocessed += 1;
    }
  }

  // Cheap sweep of cached pending requests for files that weren't touched this run — no file
  // I/O, arm 2/3 only (arm 1 needs credits data, which is never cached for a pending entry).
  for (const filePath of skippedPaths) {
    const entry = state.files[filePath];
    if (!entry || !Array.isArray(entry.unfinalizedRequestIds) || entry.unfinalizedRequestIds.length === 0) continue;

    const stillPending = [];
    for (const pending of entry.unfinalizedRequestIds) {
      const flags = classifyRequest(
        {
          copilotCredits: undefined,
          modelState: pending.completedAt !== undefined ? { completedAt: pending.completedAt } : undefined,
          timestamp: pending.timestamp,
        },
        { graceSeconds, abandonSeconds, now }
      );
      if (flags) {
        records.push({
          workspaceLabel: pending.workspaceLabel,
          sessionId: pending.sessionId,
          request: syntheticSweptRequest(pending),
          flags,
        });
      } else {
        stillPending.push(pending);
      }
    }
    entry.unfinalizedRequestIds = stillPending;
  }

  // Prune state entries whose file no longer exists; close out their pending requests as
  // sourceDeleted so Phase 2 can distinguish "aging" from "dead". Skipped entirely when this
  // run's discovery could not read ANY of the configured roots at all (e.g. an unresolvable
  // `%APPDATA%`-style path, or storage temporarily unavailable) while state.json already tracks
  // files from a prior run — that combination means discovery itself almost certainly failed,
  // not that every previously-tracked file was legitimately deleted in the very same run.
  // Pruning on that false signal would wrongly finalize every pending request as sourceDeleted
  // and permanently orphan bookkeeping for files that are still perfectly fine.
  const rootsConfigured = typeof workspaces.rootsConfigured === 'number' ? workspaces.rootsConfigured : null;
  const rootsUnreadable = typeof workspaces.rootsUnreadable === 'number' ? workspaces.rootsUnreadable : 0;
  const priorTrackedFileCount = Object.keys(state.files).length;
  const discoveryLooksBroken =
    rootsConfigured !== null && rootsConfigured > 0 && rootsUnreadable === rootsConfigured && priorTrackedFileCount > 0;

  if (discoveryLooksBroken) {
    stats.warnings.push(
      `all ${rootsConfigured} configured journal root(s) were unreadable this run while state.json ` +
        `tracks ${priorTrackedFileCount} file(s) — skipping the prune pass (see workspace-map.js warnings above)`
    );
  } else {
    for (const filePath of Object.keys(state.files)) {
      if (seenPaths.has(filePath) && fs.existsSync(filePath)) continue;

      const entry = state.files[filePath];
      for (const pending of entry.unfinalizedRequestIds || []) {
        records.push({
          workspaceLabel: pending.workspaceLabel,
          sessionId: pending.sessionId,
          request: syntheticSweptRequest(pending),
          flags: { final: true, partial: true, sourceDeleted: true },
        });
      }
      delete state.files[filePath];
      stats.filesPruned += 1;
    }
  }

  if (persist) {
    saveState(stateFilePath, state);
  }

  return { records, stats, state, stateFilePath };
}

module.exports = {
  loadState,
  saveState,
  verifyResumeSafety,
  classifyRequest,
  runCollection,
};
