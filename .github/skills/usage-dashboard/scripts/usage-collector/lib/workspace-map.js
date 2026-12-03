'use strict';

/**
 * workspace-map.js
 *
 * Enumerates `workspaceStorage/<hash>/chatSessions/*.jsonl` journals across the
 * configured roots and resolves each hash directory to a human-readable workspace
 * label via its `workspace.json`.
 *
 * Workspace label contract (privacy-enforced, test-covered): the label is exactly the
 * LAST TWO path segments of the decoded workspace folder, joined with `/`
 * (e.g. `TM/QUOTATRACKING`). Full absolute paths and usernames never leave this module.
 * A missing/unreadable `workspace.json` (or a non-`file://` folder URI) resolves to the
 * `unknown-workspace` sentinel.
 */

const fs = require('fs');
const path = require('path');
const { fileURLToPath } = require('url');

const UNKNOWN_WORKSPACE = 'unknown-workspace';

// Cheap-sniff read cap: kind:0 snapshot lines observed in live data run ~2-30KB even with a
// sizeable inputState; 256KB gives generous headroom while staying a bounded, fast read.
const SNIFF_MAX_BYTES = 256 * 1024;

/**
 * Resolve a `workspace.json` file to a two-segment workspace label.
 * @param {string} workspaceJsonPath - absolute path to a `workspace.json`
 * @returns {string} `"<parent>/<leaf>"` label, or `unknown-workspace` on any failure
 */
function labelFromWorkspaceJson(workspaceJsonPath) {
  try {
    const raw = fs.readFileSync(workspaceJsonPath, 'utf8');
    const parsed = JSON.parse(raw);
    const folderUri = parsed && typeof parsed.folder === 'string' ? parsed.folder : null;
    if (!folderUri || !folderUri.startsWith('file:')) return UNKNOWN_WORKSPACE;

    const nativePath = fileURLToPath(folderUri);
    const segments = nativePath.split(path.sep).filter(Boolean);
    if (segments.length === 0) return UNKNOWN_WORKSPACE;

    return segments.slice(-2).join('/');
  } catch (_err) {
    return UNKNOWN_WORKSPACE;
  }
}

/**
 * Cheaply determine whether a journal file has ANY activity — either a request already
 * embedded in its initial kind:0 snapshot, or a second line beyond it — without a full
 * replay.
 *
 * Two DIFFERENT real serialization patterns were observed in live data, so both must be
 * checked (checking only one silently drops real sessions):
 *   1. Most sessions: `kind:0` is written the instant the chat session is created, BEFORE
 *      any message is sent, so it shows `requests: []`; the actual request objects arrive
 *      later via `kind:2` appends on subsequent lines. Here the file having a second line
 *      at all is the tell.
 *   2. Some sessions: the file's FIRST flush to disk happens only after a request already
 *      exists in memory, so `kind:0` embeds that request directly — and if the session is
 *      never touched again, the file stays exactly ONE line forever with a real request
 *      inside it. Here the "second line" check alone would wrongly call it an empty shell.
 * A truly inactive shell session (observed ~2KB in live data) is a single kind:0 line with
 * `requests: []` and `pendingRequests: []` and nothing after it.
 *
 * Bounded by SNIFF_MAX_BYTES so this never becomes an unbounded read for a huge active
 * journal. Fails OPEN (returns true, meaning "process it") on any read anomaly or truncated
 * sniff window so a real session is never silently dropped.
 * @param {string} filePath
 * @returns {boolean} true if the file should be handed to the full replay pipeline
 */
function sniffHasRequests(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
  } catch (_err) {
    return true; // can't even stat/open — fail open, let the caller's normal read path handle it
  }
  try {
    const stat = fs.fstatSync(fd);
    if (stat.size === 0) return false; // genuinely empty file

    const bufSize = Math.min(stat.size, SNIFF_MAX_BYTES);
    const buf = Buffer.alloc(bufSize);
    fs.readSync(fd, buf, 0, bufSize, 0);
    const text = buf.toString('utf8');
    const truncated = bufSize < stat.size; // couldn't fit the whole file in the sniff window

    const firstNewline = text.indexOf('\n');
    const firstLine = firstNewline === -1 ? text : text.slice(0, firstNewline);

    if (firstNewline !== -1) {
      const restAfterFirstLine = text.slice(firstNewline + 1);
      if (restAfterFirstLine.trim().length > 0) return true; // real content beyond line 0
    } else if (!truncated) {
      // No newline anywhere in the (complete) file — this IS the whole file as one line;
      // fall through to the kind:0 content check below rather than returning early.
    } else {
      return true; // huge single line we couldn't fully scan — fail open
    }

    // Single-line file (or nothing meaningful beyond line 0): only a request already
    // embedded directly in the kind:0 snapshot can make this file worth processing.
    if (!firstLine.trim()) return true; // couldn't isolate a full first line — fail open
    let snapshot;
    try {
      snapshot = JSON.parse(firstLine);
    } catch (_parseErr) {
      return true; // unexpected shape — fail open
    }
    if (!snapshot || snapshot.kind !== 0 || !snapshot.v || typeof snapshot.v !== 'object') return true;
    const reqLen = Array.isArray(snapshot.v.requests) ? snapshot.v.requests.length : 0;
    const pendingLen = Array.isArray(snapshot.v.pendingRequests) ? snapshot.v.pendingRequests.length : 0;
    return reqLen > 0 || pendingLen > 0;
  } catch (_err) {
    return true; // fail open — never silently skip a file we couldn't confidently sniff
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Enumerate all non-empty journal files across the given `workspaceStorage` roots.
 *
 * The returned array also carries two non-standard-array named properties, `rootsConfigured`
 * and `rootsUnreadable` — every plain array-consuming caller (`.length`, `.map`, indexing,
 * `for...of`) is completely unaffected by this, since JS arrays are ordinary objects that can
 * carry extra named properties alongside their numeric indices. `collector-state.js`'s prune
 * pass reads these to distinguish "discovery legitimately found nothing" (e.g. a genuinely
 * fresh install with zero Copilot usage yet) from "discovery could not even read a configured
 * root this run" (misconfigured/unresolvable path, temporarily unavailable storage) — pruning
 * every previously-tracked file in the latter case would be a false, destructive signal.
 * @param {string[]} roots - absolute, already-expanded root directory paths
 * @param {{ onWarning?: (message: string) => void }} [options]
 * @returns {{ hashDir: string, workspaceLabel: string, journalFiles: string[] }[] & { rootsConfigured: number, rootsUnreadable: number }}
 */
function discoverWorkspaces(roots, options = {}) {
  const onWarning = typeof options.onWarning === 'function' ? options.onWarning : () => {};
  const out = [];
  let rootsUnreadable = 0;

  for (const root of roots) {
    let hashDirEntries;
    try {
      hashDirEntries = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory());
    } catch (_err) {
      onWarning(`journal root missing or unreadable, skipped: ${root}`);
      rootsUnreadable += 1;
      continue;
    }

    for (const dirent of hashDirEntries) {
      const hashDir = path.join(root, dirent.name);
      const chatSessionsDir = path.join(hashDir, 'chatSessions');

      let fileNames;
      try {
        fileNames = fs.readdirSync(chatSessionsDir).filter((f) => f.endsWith('.jsonl'));
      } catch (_err) {
        continue; // not a chat-enabled workspace dir — nothing to warn about
      }

      const workspaceJsonPath = path.join(hashDir, 'workspace.json');
      const workspaceLabel = fs.existsSync(workspaceJsonPath)
        ? labelFromWorkspaceJson(workspaceJsonPath)
        : UNKNOWN_WORKSPACE;

      const journalFiles = fileNames
        .map((f) => path.join(chatSessionsDir, f))
        .filter(sniffHasRequests);

      if (journalFiles.length > 0) {
        out.push({ hashDir, workspaceLabel, journalFiles });
      }
    }
  }

  out.rootsConfigured = roots.length;
  out.rootsUnreadable = rootsUnreadable;
  return out;
}

module.exports = { discoverWorkspaces, labelFromWorkspaceJson, sniffHasRequests, UNKNOWN_WORKSPACE };
