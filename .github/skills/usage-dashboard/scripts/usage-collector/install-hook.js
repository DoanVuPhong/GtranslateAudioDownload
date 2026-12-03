#!/usr/bin/env node
'use strict';

/**
 * install-hook.js
 *
 * POC installer: wires the usage-collector into a target repo's Copilot/VS Code agent hook
 * config. Two things happen, in this order:
 *
 *   (a) The whole usage-dashboard SKILL folder (SKILL.md + scripts/usage-collector/ — the
 *       collector is skill-internal tooling, distributed as one unit via ccb-hu-nova-packages)
 *       is copied into `<target>/.github/skills/usage-dashboard/`. Re-running this against an
 *       already-installed target is a version refresh: files are overwritten, nothing under
 *       the folder holds runtime state (dataRoot is always external — see collect.js's doc
 *       comment), so a plain overwrite is safe — EXCEPT a pre-existing
 *       `scripts/usage-collector/config.json`, which is preserved: it may carry per-repo
 *       settings (specRepoMarker, roots) that a version refresh must never clobber.
 *       `__tests__/` and known runtime-data filenames are never copied (belt-and-suspenders;
 *       none should ever exist inside the source tree anyway).
 *
 *   (b) `<target>/.github/hooks/settings.json` is read (or created if missing) and the hook
 *       entry is merged into the chosen lifecycle event's array — see `HOOK_EVENT_NAME`'s doc
 *       comment for the on-machine + live-docs verification behind that choice — iff an entry
 *       with a matching command substring isn't already present. A timestamped backup is written
 *       first whenever a settings.json already existed. Every other key in the file, and every
 *       other entry in every other event array, is left byte-for-byte untouched: the merge
 *       re-serializes using the SAME indentation style detected from the original file (these
 *       repos are consistently tab-indented; JSON.stringify(obj, null, '\t') round-trips a
 *       tab-indented `{hooks:{Event:[{type,command}]}}` shape byte-identically for every
 *       pre-existing entry, since object/array key insertion order from JSON.parse mirrors
 *       source order).
 *
 * Validation gate: the target must resolve under the allowed install root — by default the
 * parent directory of the repo this installer ships in (derived from `__dirname` at runtime,
 * so the script is portable across machines with zero edits), overridable per-invocation with
 * `--root <path>` for unusual layouts. The target must also contain `.git` and a `.github/`
 * directory. `.github/workflows/` is never read or written.
 *
 * `--dry-run`: computes and prints the exact same plan (would-copy file list, would-write
 * settings.json text) without touching the filesystem at all — no copy, no backup, no write.
 *
 * Self-install (target === this repo, i.e. QUOTATRACKING installing onto itself) is detected
 * and the folder-copy step becomes a no-op (source and destination are the same path); the
 * settings.json merge still runs normally.
 */

const fs = require('fs');
const path = require('path');

// ── Step-1 hook-event verification (see README.md "Hook event verification") ───────────────
//
// On-machine evidence (read-only, this run): QUOTATRACKING/WORKSPACE/AGENTSHUB's
// `.github/hooks/settings.json` files only ever contain `UserPromptSubmit` and, in
// WORKSPACE/AGENTSHUB, `SessionStart` — both PascalCase, both fired via `dev-rules-reminder.cjs`
// / `feature-context-injector.cjs`. Neither a post-tool nor a session-end event has been
// observed live on this machine.
//
// Live docs (fetched this run): code.visualstudio.com/docs/agent-customization/hooks lists
// eight PascalCase events including `Stop` ("Agent session ends" — fires once per agent turn
// completing, not once per tool call); docs.github.com/en/copilot/reference/hooks-reference
// confirms the same set under an `agentStop`/`Stop` alias ("Main agent finishes a turn").
//
// Per the phase's decision rule ("verify whether a session-stop/end event exists — preferred
// if it fires reliably, since it aligns with 'when an agent run finishes'"): `Stop` is
// documented, fires once per agent turn (cheap enough to throttle, semantically closer to "a
// request just happened" than `PostToolUse` which fires once per tool call inside a turn), and
// uses the same PascalCase casing already live in all three repos' settings.json (this is the
// VS Code hook surface, not the standalone Copilot CLI's camelCase naming) — so `Stop` is
// chosen over `PostToolUse` and over the `UserPromptSubmit` fallback.
//
// NOT verified by an actual firing in this run (scope-restricted: no interactive Copilot
// request may be triggered by this installer/tests). This is a documented manual verification
// step — see README.md "Manual user verification steps". If `Stop` turns out not to fire
// reliably on this VS Code build, change HOOK_EVENT_NAME below to `'UserPromptSubmit'`
// (proven live in all three repos) and re-run the installer; the scheduled task and `--status`
// staleness detection are independent of which event is chosen.
const HOOK_EVENT_NAME = 'Stop';

const HOOK_COMMAND = 'node .github/skills/usage-dashboard/scripts/usage-collector/collect.js --quiet';
// Idempotence match key: a substring of HOOK_COMMAND stable across future flag changes, so a
// re-run with e.g. an added flag still recognizes "the collector is already hooked in" rather
// than installing a second, near-duplicate entry.
const HOOK_COMMAND_MATCH = 'usage-collector/collect.js';

// Allowed-install root: the parent directory of the repo this installer ships in
// (…/<repos-root>/<repo>/.github/skills/usage-dashboard/scripts/usage-collector ->
// <repos-root>). Derived at runtime so no per-machine script edit is ever needed;
// `--root <path>` overrides it.
const DEFAULT_INSTALL_ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..', '..');

// The copy unit is the whole skill folder (SKILL.md + scripts/usage-collector), two levels up.
const SKILL_DIR = path.resolve(__dirname, '..', '..');
const SKILL_REL_DEST = ['.github', 'skills', 'usage-dashboard'];
// Repo-local config lives inside the skill's scripts folder — preserved on version refresh.
const CONFIG_REL_PATH = path.join('scripts', 'usage-collector', 'config.json');

const EXCLUDED_DIR_NAMES = new Set(['__tests__', 'node_modules', '.git']);
// Defense-in-depth: none of these should ever exist inside the source tree (dataRoot is always
// external — see collect.js), but a copy must never carry another repo's runtime data if one
// somehow did.
const EXCLUDED_FILE_PATTERNS = [
  /^state\.json$/,
  /^usage-ledger\.jsonl$/,
  /^collector\.lock$/,
  /^collector-run-meta\.json$/,
  /^state\.corrupt-.*\.json$/,
  /^\.state\.tmp-.*\.json$/,
  /^\.collector-run-meta\.tmp-.*\.json$/,
  /^\.usage-ledger\.tmp-.*$/,
];

function isExcluded(name, isDir) {
  return isDir ? EXCLUDED_DIR_NAMES.has(name) : EXCLUDED_FILE_PATTERNS.some((re) => re.test(name));
}

/** Recursively list every file under `sourceDir` (relative paths), skipping excluded names. */
function walkSourceFiles(sourceDir, relDir = '') {
  const absDir = path.join(sourceDir, relDir);
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  let files = [];
  for (const entry of entries) {
    if (isExcluded(entry.name, entry.isDirectory())) continue;
    const relPath = relDir ? path.join(relDir, entry.name) : entry.name;
    if (entry.isDirectory()) {
      files = files.concat(walkSourceFiles(sourceDir, relPath));
    } else if (entry.isFile()) {
      files.push(relPath);
    }
  }
  return files;
}

/**
 * Validate `targetPath` is a git repo with `.github/`, resolved under `allowedRoot` (the
 * derived DEFAULT_INSTALL_ROOT unless `--root` overrode it). Throws a descriptive `Error` on
 * any failure; never partially validates.
 * @param {string} targetPath
 * @param {string} [allowedRoot]
 * @returns {string} the resolved absolute target path
 */
function validateTargetRepo(targetPath, allowedRoot = DEFAULT_INSTALL_ROOT) {
  if (typeof targetPath !== 'string' || targetPath.trim().length === 0) {
    throw new Error('a target repo path argument is required');
  }
  const resolved = path.resolve(targetPath);
  const normalizedRoot = path.resolve(allowedRoot);
  const withinRoot =
    resolved.toLowerCase() === normalizedRoot.toLowerCase() ||
    resolved.toLowerCase().startsWith(normalizedRoot.toLowerCase() + path.sep);
  if (!withinRoot) {
    throw new Error(`refusing to install outside ${normalizedRoot}: ${resolved} (pass --root <path> to allow a different repos root)`);
  }
  if (!fs.existsSync(path.join(resolved, '.git'))) {
    throw new Error(`not a git repository (no .git found): ${resolved}`);
  }
  const githubDir = path.join(resolved, '.github');
  if (!fs.existsSync(githubDir) || !fs.statSync(githubDir).isDirectory()) {
    throw new Error(`target has no .github/ directory: ${resolved}`);
  }
  return resolved;
}

/**
 * Copy the skill folder from `sourceDir` to `destDir`. Self-install (same resolved path,
 * case-insensitive) is a no-op — nothing to copy onto itself. A collector `config.json`
 * already present at the destination (CONFIG_REL_PATH) is preserved (per-repo settings
 * survive version refreshes); a first install still ships the default one. `dryRun:true`
 * computes and returns the same plan without touching the filesystem.
 * @param {string} sourceDir
 * @param {string} destDir
 * @param {{ dryRun?: boolean }} [options]
 * @returns {{ copiedFiles: string[], skipped: boolean, preservedConfig: boolean }}
 */
function copyCollectorFolder(sourceDir, destDir, options = {}) {
  const dryRun = options.dryRun === true;
  const relFiles = walkSourceFiles(sourceDir);

  const samePath = path.resolve(sourceDir).toLowerCase() === path.resolve(destDir).toLowerCase();
  if (samePath) {
    return { copiedFiles: relFiles, skipped: true, preservedConfig: false };
  }

  const preservedConfig = fs.existsSync(path.join(destDir, CONFIG_REL_PATH));
  const toCopy = preservedConfig ? relFiles.filter((rel) => rel !== CONFIG_REL_PATH) : relFiles;

  if (!dryRun) {
    for (const rel of toCopy) {
      const srcPath = path.join(sourceDir, rel);
      const destPath = path.join(destDir, rel);
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.copyFileSync(srcPath, destPath);
    }
  }
  return { copiedFiles: toCopy, skipped: false, preservedConfig };
}

/**
 * Sniff the indentation unit used by an existing settings.json so the merged file re-serializes
 * with the same style (tabs in all three repos observed live). Falls back to `'\t'` — the
 * convention shared by every settings.json seen on this machine — for anything undetectable.
 * @param {string} rawText
 * @returns {string} indent unit, e.g. `'\t'` or `'  '`
 */
function detectIndent(rawText) {
  const lines = rawText.split(/\r?\n/).slice(1); // skip the opening "{"
  for (const line of lines) {
    const match = line.match(/^(\t+| +)\S/);
    if (match) return match[1][0] === '\t' ? '\t' : ' '.repeat(match[1].length);
  }
  return '\t';
}

/**
 * Sniff the line-ending style. Live evidence on this machine is inconsistent (QUOTATRACKING is
 * LF, WORKSPACE/AGENTSHUB are CRLF) — this is exactly why detection-and-preserve, not a fixed
 * choice, is required for byte-level fidelity of pre-existing entries.
 * @param {string} rawText
 * @returns {string} `'\r\n'` or `'\n'`
 */
function detectLineEnding(rawText) {
  return rawText.includes('\r\n') ? '\r\n' : '\n';
}

/** All three live settings.json files end with `}` and no trailing newline — sniff, don't assume. */
function detectTrailingNewline(rawText) {
  return /\r?\n$/.test(rawText);
}

/**
 * Merge the collector's hook entry into `parsedSettings.hooks[HOOK_EVENT_NAME]`, mutating and
 * returning the same object graph (so pre-existing keys/arrays keep their original identity —
 * relevant only for clarity, JSON.stringify doesn't care, but it keeps this function obviously
 * non-destructive). Idempotent: a second call with the same input is a no-op (`added: false`).
 * @param {object} parsedSettings - `{}` for a brand-new file
 * @returns {{ settings: object, added: boolean }}
 */
function mergeHookEntry(parsedSettings) {
  const settings = parsedSettings && typeof parsedSettings === 'object' ? parsedSettings : {};
  if (!settings.hooks || typeof settings.hooks !== 'object') settings.hooks = {};
  if (!Array.isArray(settings.hooks[HOOK_EVENT_NAME])) settings.hooks[HOOK_EVENT_NAME] = [];

  const eventArray = settings.hooks[HOOK_EVENT_NAME];
  const alreadyPresent = eventArray.some(
    (entry) => entry && typeof entry.command === 'string' && entry.command.includes(HOOK_COMMAND_MATCH)
  );
  if (!alreadyPresent) {
    eventArray.push({ type: 'command', command: HOOK_COMMAND });
  }
  return { settings, added: !alreadyPresent };
}

/**
 * Serialize `settings` reproducing the detected formatting exactly: JSON.stringify always
 * emits `\n`, so a `\r\n`-style source gets that swapped back in; trailing newline presence is
 * reproduced (or omitted) to match `format.trailingNewline`.
 * @param {object} settings
 * @param {{ indent: string, lineEnding?: string, trailingNewline?: boolean }} format
 * @returns {string}
 */
function serializeSettings(settings, format) {
  const lineEnding = format.lineEnding || '\n';
  const trailingNewline = format.trailingNewline !== false;
  let text = JSON.stringify(settings, null, format.indent);
  if (lineEnding !== '\n') text = text.replace(/\n/g, lineEnding);
  if (trailingNewline) text += lineEnding;
  return text;
}

/** Default formatting for a brand-new settings.json (no prior convention to preserve). */
const DEFAULT_NEW_FILE_FORMAT = Object.freeze({ indent: '\t', lineEnding: '\n', trailingNewline: true });

/** Atomic write: temp file in the same directory, then rename — matches the rest of the tool. */
function writeSettingsAtomic(settingsPath, text) {
  const dir = path.dirname(settingsPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `.settings.tmp-${process.pid}-${Date.now()}.json`);
  fs.writeFileSync(tmpPath, text, 'utf8');
  fs.renameSync(tmpPath, settingsPath);
}

/** Copies the existing settings.json aside before any merge write. Returns null if none existed. */
function backupSettings(settingsPath) {
  if (!fs.existsSync(settingsPath)) return null;
  const backupPath = `${settingsPath}.bak-${Date.now()}`;
  fs.copyFileSync(settingsPath, backupPath);
  return backupPath;
}

/**
 * Run the full install: validate the target, compute the settings.json merge plan, THEN
 * perform the actual writes (collector folder copy, settings.json backup+write) — a corrupt
 * existing settings.json throws and aborts before anything on disk is touched, including the
 * folder copy (parse-validate-backup-write sequence, in that order). Pure orchestration
 * otherwise; safe to call directly from tests against temp fixture repos.
 * @param {string} targetPath
 * @param {{ dryRun?: boolean, root?: string }} [options]
 * @returns {{
 *   targetPath: string, sourceDir: string, destDir: string, settingsPath: string,
 *   settingsExisted: boolean, backupPath: string|null, hookAdded: boolean,
 *   alreadyPresent: boolean, copiedFileCount: number, copiedFiles: string[],
 *   selfInstall: boolean, preservedConfig: boolean, resultingSettingsText: string,
 *   dryRun: boolean,
 * }}
 */
function installHook(targetPath, options = {}) {
  const dryRun = options.dryRun === true;
  const resolvedTarget = validateTargetRepo(targetPath, options.root || DEFAULT_INSTALL_ROOT);

  const sourceDir = SKILL_DIR;
  const destDir = path.join(resolvedTarget, ...SKILL_REL_DEST);
  const settingsPath = path.join(resolvedTarget, '.github', 'hooks', 'settings.json');

  // Parse + plan the settings.json merge FIRST, before any write (including the folder copy) —
  // a corrupt existing file must abort the whole install with zero filesystem side effects.
  const settingsExisted = fs.existsSync(settingsPath);
  let parsedExisting = {};
  let format = DEFAULT_NEW_FILE_FORMAT;
  if (settingsExisted) {
    const rawExisting = fs.readFileSync(settingsPath, 'utf8');
    try {
      parsedExisting = JSON.parse(rawExisting);
    } catch (err) {
      throw new Error(`existing settings.json is not valid JSON, aborting to avoid data loss: ${settingsPath}: ${err.message}`);
    }
    format = {
      indent: detectIndent(rawExisting),
      lineEnding: detectLineEnding(rawExisting),
      trailingNewline: detectTrailingNewline(rawExisting),
    };
  }
  const { settings: mergedSettings, added } = mergeHookEntry(parsedExisting);
  const resultingSettingsText = serializeSettings(mergedSettings, format);

  // Now perform the actual writes: collector folder copy (version refresh) first, settings.json
  // second. Truly idempotent: skip the backup+write entirely when the merge was a no-op (entry
  // already present in an existing file) — a re-run with nothing to change leaves zero new
  // bytes on disk anywhere, not even a spurious backup.
  const copyResult = copyCollectorFolder(sourceDir, destDir, { dryRun });

  const needsWrite = !dryRun && (!settingsExisted || added);
  let backupPath = null;
  if (needsWrite) {
    backupPath = backupSettings(settingsPath);
    writeSettingsAtomic(settingsPath, resultingSettingsText);
  }

  return {
    targetPath: resolvedTarget,
    sourceDir,
    destDir,
    settingsPath,
    settingsExisted,
    backupPath,
    hookAdded: added,
    alreadyPresent: !added,
    copiedFileCount: copyResult.copiedFiles.length,
    copiedFiles: copyResult.copiedFiles,
    selfInstall: copyResult.skipped === true,
    preservedConfig: copyResult.preservedConfig === true,
    resultingSettingsText,
    dryRun,
  };
}

function parseCliArgs(argv) {
  const dryRun = argv.includes('--dry-run');
  let root;
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry-run') continue;
    if (argv[i] === '--root') {
      root = argv[i + 1];
      i += 1;
      continue;
    }
    positional.push(argv[i]);
  }
  return { targetPath: positional[0], dryRun, root };
}

function main(argv) {
  const { targetPath, dryRun, root } = parseCliArgs(argv);
  if (!targetPath) {
    process.stderr.write('usage: node install-hook.js <target-repo-path> [--dry-run] [--root <allowed-repos-root>]\n');
    process.exitCode = 1;
    return;
  }

  let result;
  try {
    result = installHook(targetPath, { dryRun, root });
  } catch (err) {
    process.stderr.write(`[install-hook] ${err.message}\n`);
    process.exitCode = 1;
    return;
  }

  const copyLine = result.selfInstall
    ? 'collector folder: source === target, copy skipped (self-install)'
    : `collector folder: ${result.copiedFileCount} file(s) ${dryRun ? 'would be ' : ''}copied to ${result.destDir}${result.preservedConfig ? ' (existing config.json preserved)' : ''}`;
  const settingsLine = `settings.json: ${result.settingsExisted ? 'merged into existing' : dryRun ? 'would be created' : 'created new'} at ${result.settingsPath}${result.backupPath ? ` (backup: ${result.backupPath})` : ''}`;
  const hookLine = `hook entry: ${result.hookAdded ? `${dryRun ? 'would be added' : 'added'} to "${HOOK_EVENT_NAME}"` : 'already present, unchanged'}`;

  process.stdout.write(
    `install-hook: target=${result.targetPath}${dryRun ? ' (dry-run, nothing written)' : ''}\n` +
      `  ${copyLine}\n` +
      `  ${settingsLine}\n` +
      `  ${hookLine}\n` +
      `resulting settings.json:\n${result.resultingSettingsText}`
  );
}

if (require.main === module) {
  main(process.argv.slice(2));
  process.exit(process.exitCode || 0);
}

module.exports = {
  HOOK_EVENT_NAME,
  HOOK_COMMAND,
  HOOK_COMMAND_MATCH,
  DEFAULT_INSTALL_ROOT,
  SKILL_DIR,
  CONFIG_REL_PATH,
  validateTargetRepo,
  walkSourceFiles,
  copyCollectorFolder,
  detectIndent,
  detectLineEnding,
  detectTrailingNewline,
  mergeHookEntry,
  serializeSettings,
  DEFAULT_NEW_FILE_FORMAT,
  installHook,
  main,
};
