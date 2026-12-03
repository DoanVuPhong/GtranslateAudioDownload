#!/usr/bin/env node
'use strict';

/**
 * install-scheduled-task.js
 *
 * Default-install catch-up mechanism (Requirements: "Scheduled task (default install)"). A
 * Copilot lifecycle hook only fires while an agent session is active; the scheduled task closes
 * the gap for "the last request of the day" and for machine restarts where no hook ever fires
 * again. Two Windows Task Scheduler tasks, both running THIS repo's `collect.js --quiet` with
 * absolute `node` + script paths (never relative — a scheduled task has no meaningful "cwd"
 * tied to any repo):
 *
 *   - ONLOGON:  runs once whenever this user logs on.
 *   - DAILY:    runs once a day at a fixed time, independent of logon timing (catches long
 *               always-on sessions that never log off/on).
 *
 * `--print` builds and prints the exact `schtasks` command lines WITHOUT executing them — the
 * only mode ever exercised by this tool's own tests (spawning `schtasks` for real is out of
 * scope for an automated test run; command construction is what's verified). Real execution
 * (`schtasks /Create` / `/Delete`) only happens when `--print` is absent, via `child_process.
 * spawnSync('schtasks', ...)` with the arg array built by the same functions `--print` prints —
 * so "what gets printed" and "what gets run" can never drift apart.
 *
 * `--remove` uninstalls both tasks (`schtasks /Delete /TN <name> /F`); combine with `--print`
 * to preview the delete commands.
 */

const path = require('path');
const { spawnSync } = require('child_process');

const TASK_NAME_LOGON = 'CopilotUsageCollector_Logon';
const TASK_NAME_DAILY = 'CopilotUsageCollector_Daily';
const DAILY_START_TIME = '09:00';

const COLLECT_SCRIPT_PATH = path.join(__dirname, 'collect.js');

/**
 * The exact `/TR` (task run) value: both the node executable and the script path are
 * individually double-quoted (schtasks splits `/TR` on its own, quoted-token rules — an
 * unquoted `node.exe --quiet script.js` would let schtasks misparse a `node.exe` path containing
 * spaces, e.g. `C:\Program Files\nodejs\node.exe`), then the whole value is passed as one
 * `/TR` argument.
 * @returns {string}
 */
function buildTaskRunValue() {
  return `\"${process.execPath}\" \"${COLLECT_SCRIPT_PATH}\" --quiet`;
}

/** @returns {{ exe: string, args: string[] }} `schtasks /Create ... /SC ONLOGON ...` */
function buildLogonCreateCommand() {
  return {
    exe: 'schtasks',
    args: [
      '/Create',
      '/SC', 'ONLOGON',
      '/TN', TASK_NAME_LOGON,
      '/TR', buildTaskRunValue(),
      '/RL', 'LIMITED',
      '/F',
    ],
  };
}

/** @returns {{ exe: string, args: string[] }} `schtasks /Create ... /SC DAILY ...` */
function buildDailyCreateCommand() {
  return {
    exe: 'schtasks',
    args: [
      '/Create',
      '/SC', 'DAILY',
      '/ST', DAILY_START_TIME,
      '/TN', TASK_NAME_DAILY,
      '/TR', buildTaskRunValue(),
      '/RL', 'LIMITED',
      '/F',
    ],
  };
}

function buildDeleteCommand(taskName) {
  return { exe: 'schtasks', args: ['/Delete', '/TN', taskName, '/F'] };
}

/** @returns {{exe:string, args:string[]}[]} the two create commands, in the order they'd run. */
function buildCreateCommands() {
  return [buildLogonCreateCommand(), buildDailyCreateCommand()];
}

/** @returns {{exe:string, args:string[]}[]} the two delete commands, in the order they'd run. */
function buildRemoveCommands() {
  return [buildDeleteCommand(TASK_NAME_LOGON), buildDeleteCommand(TASK_NAME_DAILY)];
}

/** Render a `{exe,args}` command as a single copy-pasteable command-line string for `--print`. */
function formatCommand({ exe, args }) {
  const rendered = args.map((a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a));
  return `${exe} ${rendered.join(' ')}`;
}

/** Actually run one `{exe,args}` command via schtasks. Never called by this file's own tests. */
function runCommand({ exe, args }) {
  const result = spawnSync(exe, args, { stdio: 'inherit', windowsHide: true });
  return { exe, args, status: result.status, error: result.error || null };
}

function parseCliArgs(argv) {
  return { remove: argv.includes('--remove'), print: argv.includes('--print') };
}

function main(argv) {
  const { remove, print } = parseCliArgs(argv);
  const commands = remove ? buildRemoveCommands() : buildCreateCommands();

  if (print) {
    for (const command of commands) process.stdout.write(formatCommand(command) + '\n');
    return { printed: true, commands };
  }

  const results = commands.map(runCommand);
  for (const result of results) {
    const label = result.args[result.args.indexOf('/TN') + 1];
    if (result.error) {
      process.stderr.write(`[install-scheduled-task] ${label}: failed to spawn schtasks: ${result.error.message}\n`);
    } else if (result.status !== 0) {
      process.stderr.write(`[install-scheduled-task] ${label}: schtasks exited with code ${result.status}\n`);
    } else {
      process.stdout.write(`[install-scheduled-task] ${label}: ${remove ? 'removed' : 'installed'}\n`);
    }
  }
  const allOk = results.every((r) => !r.error && r.status === 0);
  process.exitCode = allOk ? 0 : 1;
  return { printed: false, results };
}

if (require.main === module) {
  main(process.argv.slice(2));
  process.exit(process.exitCode || 0);
}

module.exports = {
  TASK_NAME_LOGON,
  TASK_NAME_DAILY,
  DAILY_START_TIME,
  COLLECT_SCRIPT_PATH,
  buildTaskRunValue,
  buildLogonCreateCommand,
  buildDailyCreateCommand,
  buildDeleteCommand,
  buildCreateCommands,
  buildRemoveCommands,
  formatCommand,
  main,
};
