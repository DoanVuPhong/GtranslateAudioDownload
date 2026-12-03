#!/usr/bin/env node
'use strict';

/**
 * setup.js — the usage-dashboard skill's single switch.
 *
 * One command takes a machine/repo from "just received the skill from ccb-hu-nova-packages"
 * to fully working: hook registered, scheduled tasks present, data collected, dashboard ready
 * to open. Every step is idempotent, so the skill runs this on EVERY activation — steps that
 * are already done are cheap no-ops and report as such.
 *
 *   node setup.js [--open] [--dry-run] [--skip-tasks]
 *
 * Steps, in order (each reports one status line):
 *   1. hook       — merge the collector's `Stop` entry into THIS repo's
 *                   `.github/hooks/settings.json` via install-hook.js (self-install: the files
 *                   are already here, so only the settings merge runs; no-op when present).
 *   2. tasks      — ensure both Windows scheduled tasks exist (`schtasks /Query`, create the
 *                   missing ones with `/F`). Failure is a WARNING, not fatal — the hook still
 *                   collects; `--skip-tasks` opts out entirely.
 *   3. config     — sanity-check the spec sources (config.json `specSources`, or the built-in
 *                   defaults derived from `specRepoMarker`): warn when none of their folders
 *                   exist in the repo or beside it (spec/phase attribution would stay
 *                   unattributed; the fix is editing config.json, which version refreshes
 *                   preserve).
 *   4. collect    — run `collect.js --force` (first run replays full history; later runs are
 *                   incremental). A failure here IS fatal (exit 1) — diagnose via `--status`.
 *   5. dashboard  — print the dashboard path; with `--open`, launch it in the default browser.
 *
 * `--dry-run` prints what steps 1–2 WOULD do (hook merge plan, schtasks command lines) and
 * skips steps 4–5 — zero writes anywhere.
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const installHookLib = require('./install-hook');
const taskLib = require('./install-scheduled-task');
const collectLib = require('./collect');
const attributionLib = require('./lib/attribution');

// …/<repo>/.github/skills/usage-dashboard/scripts/usage-collector -> <repo>
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');
const COLLECT_SCRIPT_PATH = path.join(__dirname, 'collect.js');

/** `schtasks /Query /TN <name>` exit 0 means the task exists. */
function taskExists(taskName, spawnFn = spawnSync) {
  const result = spawnFn('schtasks', ['/Query', '/TN', taskName], { windowsHide: true, stdio: 'ignore' });
  return !result.error && result.status === 0;
}

/**
 * Step 1: ensure the hook entry exists in this repo's settings.json. Pure delegation to
 * install-hook.js's self-install path (idempotent, formatting-preserving, backup-on-change).
 */
function ensureHook({ dryRun = false } = {}) {
  const result = installHookLib.installHook(REPO_ROOT, { dryRun });
  return { added: result.hookAdded, settingsPath: result.settingsPath, dryRun };
}

/**
 * Step 2: ensure both scheduled tasks exist. Creates only the missing ones (`/F` makes a
 * re-create harmless anyway). Never throws — returns per-task outcomes for reporting.
 */
function ensureScheduledTasks({ dryRun = false, spawnFn = spawnSync } = {}) {
  const wanted = [
    { name: taskLib.TASK_NAME_LOGON, command: taskLib.buildLogonCreateCommand() },
    { name: taskLib.TASK_NAME_DAILY, command: taskLib.buildDailyCreateCommand() },
  ];
  return wanted.map(({ name, command }) => {
    if (taskExists(name, spawnFn)) return { name, state: 'present' };
    if (dryRun) return { name, state: 'would-create', commandLine: taskLib.formatCommand(command) };
    const run = spawnFn(command.exe, command.args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    if (run.error) return { name, state: 'failed', detail: run.error.message };
    if (run.status !== 0) {
      const stderr = run.stderr ? run.stderr.toString().trim() : '';
      return { name, state: 'failed', detail: stderr ? `schtasks exited ${run.status}: ${stderr}` : `schtasks exited ${run.status}` };
    }
    return { name, state: 'created' };
  });
}

/**
 * Step 3: for each effective spec source (config.json's `specSources`, or attribution's
 * built-in defaults derived from `specRepoMarker`), does its folder exist where attribution
 * could ever see it — inside this repo, or as a sibling of it? Purely advisory (spec paths
 * appear in journals as absolute URIs, so any location works at collection time — but when
 * NONE of the sources exist anywhere near the repo, the config was never adapted to this
 * team). `found` is the any-source aggregate; per-source outcomes are in `sources`.
 */
function checkSpecMarker() {
  const config = collectLib.loadConfig();
  const rawSources =
    Array.isArray(config.specSources) && config.specSources.length > 0
      ? config.specSources
      : attributionLib.defaultSpecSources(config.specRepoMarker);

  const sources = rawSources
    .filter((s) => s && typeof s.match === 'string' && s.match.trim() !== '')
    .map((s) => {
      const rel = s.match.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
      const candidates = [path.join(REPO_ROOT, rel), path.join(path.dirname(REPO_ROOT), rel)];
      const found = candidates.some((p) => {
        try {
          return fs.statSync(p).isDirectory();
        } catch (_err) {
          return false;
        }
      });
      return { match: s.match, found };
    });

  return { marker: config.specRepoMarker, sources, found: sources.some((s) => s.found) };
}

/** Step 4: full collection run, output passed through so first-run progress is visible. */
function runCollect({ spawnFn = spawnSync } = {}) {
  const result = spawnFn(process.execPath, [COLLECT_SCRIPT_PATH, '--force'], { stdio: 'inherit', windowsHide: true });
  return { ok: !result.error && result.status === 0, status: result.status, error: result.error || null };
}

function dashboardPath() {
  return path.join(collectLib.loadConfig().dataRoot, 'usage-dashboard.html');
}

/** Step 5 (--open): `cmd /c start "" <path>` — the Windows default-browser launcher. */
function openDashboard({ spawnFn = spawnSync } = {}) {
  const target = dashboardPath();
  const result = spawnFn('cmd', ['/c', 'start', '', target], { windowsHide: true, stdio: 'ignore' });
  return { target, ok: !result.error && result.status === 0 };
}

function parseCliArgs(argv) {
  return {
    open: argv.includes('--open'),
    dryRun: argv.includes('--dry-run'),
    skipTasks: argv.includes('--skip-tasks'),
  };
}

function main(argv) {
  const { open, dryRun, skipTasks } = parseCliArgs(argv);
  const out = (line) => process.stdout.write(line + '\n');

  const hook = ensureHook({ dryRun });
  out(`setup: hook — ${hook.added ? (dryRun ? 'would be added' : 'added') : 'already present'} (${hook.settingsPath})`);

  if (skipTasks) {
    out('setup: tasks — skipped (--skip-tasks)');
  } else {
    for (const task of ensureScheduledTasks({ dryRun })) {
      const detail = task.state === 'failed' ? ` — ${task.detail} (WARNING: hook still collects; re-run later or use --skip-tasks)` : '';
      out(`setup: task ${task.name} — ${task.state}${detail}${task.commandLine ? `: ${task.commandLine}` : ''}`);
    }
  }

  const specCheck = checkSpecMarker();
  if (specCheck.found) {
    const missing = specCheck.sources.filter((s) => !s.found).map((s) => s.match);
    out(
      `setup: config — spec sources found` +
        (missing.length ? ` (not found here, fine if they live elsewhere: ${missing.join(', ')})` : '')
    );
  } else {
    out(
      'setup: config — WARNING: none of the spec source folders exist in or beside this repo; spec/phase ' +
        "attribution will stay unattributed until config.json's specSources/specRepoMarker match your team's layout"
    );
  }

  if (dryRun) {
    out('setup: dry-run — collect + dashboard skipped, nothing written');
    return;
  }

  const collect = runCollect();
  if (!collect.ok) {
    process.stderr.write(
      `setup: collect FAILED (${collect.error ? collect.error.message : `exit ${collect.status}`}) — run ` +
        '"node collect.js --status" for diagnosis\n'
    );
    process.exitCode = 1;
    return;
  }

  const target = dashboardPath();
  if (open) {
    openDashboard();
    out(`setup: dashboard opened — ${target}`);
  } else {
    out(`setup: done — dashboard at ${target}`);
  }
}

if (require.main === module) {
  main(process.argv.slice(2));
  process.exit(process.exitCode || 0);
}

module.exports = {
  REPO_ROOT,
  taskExists,
  ensureHook,
  ensureScheduledTasks,
  checkSpecMarker,
  runCollect,
  dashboardPath,
  openDashboard,
  main,
};
