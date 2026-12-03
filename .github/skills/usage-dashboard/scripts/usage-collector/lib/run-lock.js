'use strict';

/**
 * run-lock.js
 *
 * Exclusive, cross-process write lock for the whole usage-collector tool. Every mutating
 * operation across every phase (ledger append, state.json save, `--compact`, Phase 4's
 * summary emission) must run only while holding this lock — it guards the data, so it lives
 * next to the data layer rather than the CLI trigger.
 *
 * Acquisition is atomic at the OS level: `fs.openSync(path, 'wx')` either creates the file
 * (success = lock held) or fails with EEXIST (someone else holds it) — no separate
 * exists-check-then-create race window.
 *
 * Stale takeover (lock older than `staleMs`, default 5 minutes): the stale lock file is
 * atomically RENAMED to a unique takeover name first, then a fresh lock is created with
 * `wx`. Never delete-then-create — that would open a window where two processes could both
 * observe "no lock file" and both succeed. Only one process can win the rename of a given
 * path; every other contender gets ENOENT and backs off (returns false, does not throw).
 *
 * Release ownership: every successful `tryCreateLock` writes a unique `token` (pid + timestamp
 * + random bytes) into the lock file, alongside `{pid, startedAt}`, and remembers that token
 * (keyed by lock path) in this module's own process-local `ownedTokens` map. `releaseLock`
 * re-reads the lock file and only unlinks it if its current `token` still matches what THIS
 * acquisition wrote. Without this check, a holder that stalls past `staleMs` and only resumes
 * its `finally`-block release AFTER another process has already taken the lock over would
 * unlink the NEW holder's lock file out from under it — breaking mutual exclusion for whoever
 * acquires next. A caller that releases a `lockPath` this process never itself acquired (no
 * entry in `ownedTokens`) falls back to the prior unconditional-unlink behavior, so ad hoc
 * lock-file manipulation in tests keeps working.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LOCK_FILE_NAME = 'collector.lock';
const STALE_MS = 5 * 60 * 1000;

// Process-local record of the token THIS process wrote the last time it successfully acquired
// a given lock path — never persisted, never shared across processes (a stale takeover by
// another process always writes its own fresh token via its own tryCreateLock call, in its own
// process). Populated in tryCreateLock, consulted+cleared in releaseLock.
const ownedTokens = new Map();

/** Attempt a single atomic lock creation. Returns true on success, false if already held. */
function tryCreateLock(lockPath) {
  let fd;
  try {
    fd = fs.openSync(lockPath, 'wx');
  } catch (err) {
    if (err && err.code === 'EEXIST') return false;
    throw err;
  }
  const startedAt = Date.now();
  const token = `${process.pid}-${startedAt}-${crypto.randomBytes(4).toString('hex')}`;
  try {
    fs.writeSync(fd, JSON.stringify({ pid: process.pid, startedAt, token }));
  } finally {
    fs.closeSync(fd);
  }
  ownedTokens.set(lockPath, token);
  return true;
}

/** Age (ms) of an existing lock file, preferring its own `startedAt` payload over file mtime. */
function lockAgeMs(lockPath) {
  const stat = fs.statSync(lockPath); // throws if vanished — caller falls back to a normal acquire
  let startedAt = stat.mtimeMs;
  try {
    const parsed = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    if (parsed && typeof parsed.startedAt === 'number') startedAt = parsed.startedAt;
  } catch (_err) {
    // corrupt/partial lock content (e.g. read mid-write) — mtime is still a valid staleness signal
  }
  return Date.now() - startedAt;
}

/**
 * If the current lock is older than `staleMs`, atomically rename it away and create a fresh
 * one. Returns true if this call ends up holding the lock, false otherwise (not stale yet,
 * lost the takeover race to another contender, or the lock changed hands mid-check).
 */
function attemptStaleTakeover(lockPath, staleMs) {
  let age;
  try {
    age = lockAgeMs(lockPath);
  } catch (_err) {
    return tryCreateLock(lockPath); // lock vanished since our failed create — try a normal acquire
  }
  if (age <= staleMs) return false;

  const takeoverPath = `${lockPath}.stale-${process.pid}-${Date.now()}`;
  try {
    fs.renameSync(lockPath, takeoverPath); // atomic; only one contender can ever win this
  } catch (_err) {
    return false; // someone else already took it over (or released it) — do not double-steal
  }
  try {
    fs.unlinkSync(takeoverPath); // best-effort cleanup of the renamed-aside stale file
  } catch (_err) {
    // irrelevant to correctness — the takeover file is orphaned garbage at worst
  }
  return tryCreateLock(lockPath);
}

/**
 * Acquire the exclusive collector lock under `dataRoot`. Returns the lock file path on
 * success, or `null` if another process currently holds a non-stale lock.
 * @param {string} dataRoot
 * @param {{ staleMs?: number }} [options]
 * @returns {string|null}
 */
function acquireLock(dataRoot, options = {}) {
  const staleMs = typeof options.staleMs === 'number' ? options.staleMs : STALE_MS;
  fs.mkdirSync(dataRoot, { recursive: true });
  const lockPath = path.join(dataRoot, LOCK_FILE_NAME);

  if (tryCreateLock(lockPath)) return lockPath;
  if (attemptStaleTakeover(lockPath, staleMs)) return lockPath;
  return null;
}

/**
 * Release a held lock. Ownership-checked (see the module doc comment's "Release ownership"
 * section): if this process recorded a token for `lockPath` from its own `acquireLock`/
 * `tryCreateLock` call, the on-disk lock's current `token` must still match before it is
 * unlinked — a mismatch means someone else has already taken the lock over, and unlinking it
 * would steal mutual exclusion out from under them. A missing file (already cleaned up) is not
 * an error; neither is a token mismatch (logged to stderr, not thrown — releasing a lock we no
 * longer own is a safe no-op).
 * @param {string} lockPath
 */
function releaseLock(lockPath) {
  const ownToken = ownedTokens.get(lockPath);
  ownedTokens.delete(lockPath);

  if (ownToken !== undefined) {
    let currentToken;
    let fileExists = true;
    try {
      const parsed = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
      currentToken = parsed && parsed.token;
    } catch (err) {
      fileExists = err && err.code !== 'ENOENT';
      currentToken = undefined; // missing (nothing to protect) or corrupt (can't verify ownership)
    }
    // Only the "file exists but belongs to someone else (or its token is unreadable)" case is
    // worth protecting — a genuinely missing file just means the unlink below is a harmless
    // no-op (ENOENT, caught).
    if (fileExists && currentToken !== ownToken) {
      process.stderr.write(
        `[usage-collector] releaseLock: lock at ${lockPath} was already taken over by another holder — not unlinking\n`
      );
      return;
    }
  }

  try {
    fs.unlinkSync(lockPath);
  } catch (err) {
    if (err && err.code !== 'ENOENT') throw err;
  }
}

/**
 * Run `fn` while holding the exclusive lock. Non-holders never invoke `fn` and return
 * `{ acquired: false }` cleanly — callers must treat this as "exit 0", not an error. The lock
 * is always released, even if `fn` throws.
 * @template T
 * @param {string} dataRoot
 * @param {() => T} fn
 * @param {{ staleMs?: number }} [options]
 * @returns {{ acquired: boolean, result?: T }}
 */
function withLock(dataRoot, fn, options = {}) {
  const lockPath = acquireLock(dataRoot, options);
  if (!lockPath) return { acquired: false };
  try {
    return { acquired: true, result: fn() };
  } finally {
    releaseLock(lockPath);
  }
}

module.exports = { acquireLock, releaseLock, withLock, LOCK_FILE_NAME, STALE_MS };
