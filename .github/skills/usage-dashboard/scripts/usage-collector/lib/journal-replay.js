'use strict';

/**
 * journal-replay.js
 *
 * Replays a single VS Code chat session journal (`chatSessions/<sessionId>.jsonl`)
 * into a final session object with a `requests[]` array.
 *
 * Journal format (verified against live data, see
 * plans/reports/researcher-260812-1707-chat-journal-schema-verification-report.md):
 *   - Each line is `{ kind, k?, v }`.
 *   - kind 0: full snapshot — `v` REPLACES the whole session object.
 *   - kind 1: set — assign `v` at key-path array `k`.
 *   - kind 2: append — CONCAT the elements of array `v` onto the array at key-path `k`
 *     (NOT a single push; a naive "set at path" replay silently drops requests).
 *   - Unknown `kind`s, malformed key-paths, and unparseable lines are skipped, never thrown.
 *   - The trailing line is dropped whenever the file does not end in `\n` (VS Code may be
 *     mid-write); a caller re-reading the file later will see the completed line.
 *
 * Privacy invariant (applies to every later phase, and to every in-memory request object this
 * module ever returns — not just what later gets persisted): this module strips, BEFORE
 * returning to callers —
 *   - `message` (the raw typed user prompt: `message.text` + `message.parts[].text`),
 *   - `outputBuffer`,
 *   - `result.metadata.renderedUserMessage`,
 *   - `result.metadata.toolCallRounds` (per-round model/tool transcript text),
 *   - `result.metadata.toolCallResults` (full tool output bodies — file contents, command
 *     output, etc.; observed multi-MB per request in live data),
 *   - `result.metadata.renderedGlobalContext`,
 *   - `modeInfo.modeInstructions.content` (the full custom-agent prompt body), and
 *   - the prose `value` of every `response[]` element.
 * Tool-invocation metadata (`toolId`, `invocationMessage`, file URIs, etc. on
 * `kind: "toolInvocationSerialized"` elements) is retained verbatim — Phase 2 needs it for
 * attribution. Nothing else on a request carries prompt/response prose text, so this is the
 * complete enforcement point: no later module (attribution, ledger, rollup, dashboard) ever
 * needs its own redaction pass, and an accidental `console.log`/debug-dump of a collected
 * request downstream can't leak prompt or tool-output text either.
 */

const fs = require('fs');
const crypto = require('crypto');

// Key-path segments that must never be used to index into an object — guards against
// prototype pollution via a corrupt/malicious journal line (`k: ["__proto__", "x"]`).
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// response[] element kinds whose fields are tool-invocation metadata, not prose — retained
// verbatim by the privacy stripper (toolId / invocationMessage / file URIs feed Phase 2 attribution).
const RETAINED_RESPONSE_KINDS = new Set(['toolInvocationSerialized']);

/**
 * SHA-256 hash of a single raw journal line (used by collector-state.js for resume-safety
 * verification — firstLineHash / lastLineHash comparisons).
 * @param {string} line - raw line text, without trailing newline
 * @returns {string} hex digest
 */
function hashLine(line) {
  return crypto.createHash('sha256').update(line, 'utf8').digest('hex');
}

function isSafeKey(key) {
  if (typeof key !== 'string' && typeof key !== 'number') return false;
  if (typeof key === 'string' && DANGEROUS_KEYS.has(key)) return false;
  return true;
}

/**
 * Guard against an out-of-bounds numeric index that would create sparse array holes
 * (e.g. a corrupt line referencing `requests[5]` when only one request exists). Holes are
 * visited as `undefined` by `for...of`, which would crash every downstream consumer —
 * rejecting the op here is what keeps the "never throw" tolerance promise end to end.
 * Existing indices and exactly-next-append indices are fine; anything further is rejected.
 */
function isSafeArrayIndex(container, key) {
  if (!Array.isArray(container) || typeof key !== 'number') return true; // not an array index
  return Number.isInteger(key) && key >= 0 && key <= container.length;
}

/**
 * Walk `root` along all but the last segment of `kPath`, creating missing intermediate
 * containers (array vs object inferred from the next segment's type). Returns the parent
 * container to apply the final segment to, or null if the path is malformed/unsafe.
 */
function navigateToParent(root, kPath) {
  let cur = root;
  for (let i = 0; i < kPath.length - 1; i++) {
    const key = kPath[i];
    if (!isSafeKey(key) || !isSafeArrayIndex(cur, key)) return null;
    const nextKey = kPath[i + 1];
    if (cur[key] === undefined || cur[key] === null) {
      cur[key] = typeof nextKey === 'number' ? [] : {};
    }
    cur = cur[key];
    if (typeof cur !== 'object') return null; // path collides with a scalar — malformed op
  }
  return cur;
}

/** kind:1 — set `value` at key-path `kPath`. Tolerant: malformed paths are silently skipped. */
function setAtPath(root, kPath, value) {
  if (!Array.isArray(kPath) || kPath.length === 0) return;
  const parent = navigateToParent(root, kPath);
  if (!parent) return;
  const lastKey = kPath[kPath.length - 1];
  if (!isSafeKey(lastKey) || !isSafeArrayIndex(parent, lastKey)) return;
  parent[lastKey] = value;
}

/** kind:2 — concat the elements of `values` onto the array at key-path `kPath`. */
function concatAtPath(root, kPath, values) {
  if (!Array.isArray(kPath) || kPath.length === 0 || !Array.isArray(values)) return;
  const parent = navigateToParent(root, kPath);
  if (!parent) return;
  const lastKey = kPath[kPath.length - 1];
  if (!isSafeKey(lastKey)) return;
  if (!Array.isArray(parent[lastKey])) parent[lastKey] = [];
  parent[lastKey].push(...values);
}

/**
 * Apply one parsed journal op to the in-progress session object. Never throws — any
 * malformed/unexpected shape is treated as a no-op so one bad line can't abort a replay.
 */
function applyOp(session, op) {
  if (!op || typeof op !== 'object' || typeof op.kind !== 'number') return session;
  try {
    if (op.kind === 0) {
      return op.v && typeof op.v === 'object' ? op.v : session;
    }
    if (op.kind === 1) {
      setAtPath(session, op.k, op.v);
      return session;
    }
    if (op.kind === 2) {
      concatAtPath(session, op.k, op.v);
      return session;
    }
    return session; // unknown kind — skip, never throw
  } catch (_err) {
    return session; // defensive: any unexpected shape is tolerated, not fatal
  }
}

/** Strip privacy-sensitive fields from one request, per the module-level invariant. */
function stripRequestPrivacy(request) {
  const clone = { ...request };

  // Raw typed prompt (message.text / message.parts[].text). Nothing downstream reads
  // request.message — attribution.js reads only modeInfo/response, collect.js reads only
  // scalar usage fields — so it is dropped in full rather than field-by-field.
  delete clone.message;

  // Captured output buffer — not needed by any later phase, dropped defensively.
  delete clone.outputBuffer;

  if (clone.result && typeof clone.result === 'object') {
    const result = { ...clone.result };
    if (result.metadata && typeof result.metadata === 'object') {
      const metadata = { ...result.metadata };
      delete metadata.renderedUserMessage;
      delete metadata.toolCallRounds;
      delete metadata.toolCallResults;
      delete metadata.renderedGlobalContext;
      result.metadata = metadata;
    }
    clone.result = result;
  }

  if (clone.modeInfo && typeof clone.modeInfo === 'object') {
    const modeInfo = { ...clone.modeInfo };
    if (modeInfo.modeInstructions && typeof modeInfo.modeInstructions === 'object') {
      const modeInstructions = { ...modeInfo.modeInstructions };
      delete modeInstructions.content;
      modeInfo.modeInstructions = modeInstructions;
    }
    clone.modeInfo = modeInfo;
  }

  if (Array.isArray(clone.response)) {
    clone.response = clone.response.map((el) => {
      if (!el || typeof el !== 'object') return el;
      if (RETAINED_RESPONSE_KINDS.has(el.kind)) return el; // tool metadata retained verbatim
      const { value, ...rest } = el; // strip prose text body (markdown/thinking content)
      return rest;
    });
  }

  return clone;
}

/**
 * Replay a journal file to its final session state.
 * @param {string} filePath - absolute path to a `chatSessions/<sessionId>.jsonl` file
 * @returns {{
 *   sessionId: string|undefined,
 *   requests: object[],
 *   pendingRequests: object[],
 *   resumeOffset: number,
 *   firstLineHash: string|null,
 *   lastLineHash: string|null,
 * }}
 */
function replayJournal(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const hasTrailingNewline = raw.endsWith('\n');
  const allLines = raw.split('\n');
  if (hasTrailingNewline) allLines.pop(); // drop the empty segment produced by the trailing \n

  // If the file doesn't end in \n, the final segment is an in-progress write — ignore it
  // entirely (never counted toward resumeOffset, never applied), regardless of whether it
  // happens to parse; a later run will see it complete.
  const eligibleCount = hasTrailingNewline ? allLines.length : Math.max(0, allLines.length - 1);

  let session = { sessionId: undefined, requests: [], pendingRequests: [] };
  let firstLineHash = null;
  let lastLineHash = null;
  let offsetCursor = 0;
  let resumeOffset = 0;

  for (let i = 0; i < eligibleCount; i++) {
    const line = allLines[i];
    const lineBytes = Buffer.byteLength(line, 'utf8') + 1; // +1 for the \n this line owns

    if (line.length === 0) {
      offsetCursor += lineBytes;
      continue;
    }

    let op;
    try {
      op = JSON.parse(line);
    } catch (_err) {
      // Non-trailing malformed line: skip defensively, keep the byte offset consistent with
      // the actual file content so later resume-hash comparisons stay meaningful.
      offsetCursor += lineBytes;
      continue;
    }

    if (i === 0) firstLineHash = hashLine(line);
    session = applyOp(session, op);
    offsetCursor += lineBytes;
    resumeOffset = offsetCursor;
    lastLineHash = hashLine(line);
  }

  return {
    sessionId: session.sessionId,
    requests: stripPrivacy(Array.isArray(session.requests) ? session.requests : []),
    pendingRequests: Array.isArray(session.pendingRequests) ? session.pendingRequests : [],
    resumeOffset,
    firstLineHash,
    lastLineHash,
  };
}

function stripPrivacy(requests) {
  // Defensive filter: drop array holes / non-object garbage so downstream consumers
  // (for...of loops etc.) never dereference undefined, however malformed the source line was.
  return requests.filter((r) => r && typeof r === 'object').map(stripRequestPrivacy);
}

module.exports = { replayJournal, hashLine };
