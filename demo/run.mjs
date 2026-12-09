#!/usr/bin/env node
// HandoffCircuit public demo. Run: node demo/run.mjs   (options: --slow --show-plan --cleanup --help)
//
// EVERYTHING HERE IS SIMULATED. No real Claude Code or Codex is meant to start, no model is called, no
// account or credit is used. The demo builds a throw-away Git repository in your temp folder, puts
// two fake CLIs named `claude` and `codex` first on a minimal PATH, checks that those names resolve
// only to the fakes, and runs the real, unmodified orquestar.mjs against them. This is a safety check
// and not an operating-system security boundary.
//
// Exit codes: 0 engine PASS and every demo check passed | 1 no approval given | 2 digest refused by
// the engine | 3 setup, engine or unexpected failure | 4 engine said PASS but the demo's own
// evidence checks failed.

import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENGINE = path.resolve(HERE, '..', 'orquestar.mjs');
const AGENT_SOURCE = path.join(HERE, 'fake-agent.mjs');
const WINDOWS = process.platform === 'win32';
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Internal test seam. Only demo/test.mjs sets HC_DEMO_TEST_FAULT, to prove that the demo fails when
// its guarantees are broken. It can only make the demo fail; it never turns a failure into a PASS.
const FAULT = process.env.HC_DEMO_TEST_FAULT || '';

const options = new Set(process.argv.slice(2));
if (options.has('--help') || options.has('-h')) {
  console.log('Usage: node demo/run.mjs [--slow] [--show-plan] [--cleanup]\n' +
    '  --slow       pause between steps (useful for recording)\n' +
    '  --show-plan  print the complete plan JSON during the dry run\n' +
    '  --cleanup    delete the temporary sandbox when the demo ends');
  process.exit(0);
}

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (text) => (color ? `\x1b[${code}m${text}\x1b[0m` : text);
const bold = paint('1'); const dim = paint('2'); const green = paint('32');
const yellow = paint('33'); const red = paint('31'); const cyan = paint('36');
const say = (text = '') => console.log(text);
const SIM = yellow('[SIMULATED]');
const pause = (ms = 1200) => (options.has('--slow') ? sleep(ms) : Promise.resolve());
const step = async (n, title) => { say(`\n${cyan(bold(`== Step ${n}/12 - ${title}`))}`); await pause(); };
const indent = (text, prefix = '   | ') => text.split(/\r?\n/).map((l) => prefix + l).join('\n');

class DemoError extends Error {}
const abort = (message, code = 1) => { throw Object.assign(new DemoError(message), { code }); };

// ───────────────────────── sandbox ─────────────────────────

const ALLOWED_ENV = ['SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'PATHEXT', 'TEMP', 'TMP', 'TMPDIR',
  'LANG', 'LC_ALL', 'OS', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS', 'NO_COLOR'];

// Everything the demo creates lives under one folder. It is registered the moment it exists, so a
// failure at any later point can still report it or (with --cleanup) remove exactly that folder.
const MARKER = '.hc-demo-sandbox';
let sandboxBase = null;
let finalized = false;
let processesUnconfirmed = false; // set when a demo process tree could not be confirmed as ended

function removeSandbox(base) {
  const tmp = fs.realpathSync.native(os.tmpdir());
  const mine = path.basename(base).startsWith('hc-demo-') && path.dirname(base) === tmp &&
    fs.existsSync(path.join(base, MARKER)) && !fs.lstatSync(base).isSymbolicLink();
  if (!mine) return `Not deleted: ${base} does not look like a sandbox created by this demo.`;
  try {
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
    return null;
  } catch (error) {
    return `Could not delete ${base}: ${error.message}`;
  }
}

function finalize() {
  if (finalized) return;
  finalized = true;
  if (!sandboxBase) return;
  if (options.has('--cleanup') && processesUnconfirmed) {
    // A demo process might still be writing there: deleting could race with it, so do not start.
    console.error(`  NOT deleted: it could not be confirmed that every process started by the demo has ended.`);
    console.error(`  Sandbox kept at ${sandboxBase}. Stop any leftover "node" processes, then delete that folder.`);
  } else if (options.has('--cleanup')) {
    const problem = removeSandbox(sandboxBase);
    console.error(problem ? `  ${problem}` : '  Sandbox deleted (only the folder this run created).');
  } else {
    console.error(`  Sandbox kept at ${sandboxBase}`);
    console.error('  Delete that folder when you are done, or rerun the demo with --cleanup.');
  }
}

function findOnPath(name, dirs, extensions) {
  return dirs.flatMap((dir) => extensions.map((ext) => path.join(dir, name + ext))).filter((f) => fs.existsSync(f));
}

function buildSandbox() {
  const base = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'hc-demo-'));
  sandboxBase = base;
  fs.writeFileSync(path.join(base, MARKER), 'created by HandoffCircuit demo/run.mjs; safe to delete\n');
  if (FAULT === 'build') abort('Injected test fault while preparing the sandbox.', 3);
  const dirs = { base, bin: path.join(base, 'bin'), home: path.join(base, 'home'), repo: path.join(base, 'demo-repo') };
  for (const dir of [dirs.bin, dirs.home, dirs.repo]) fs.mkdirSync(dir, { recursive: true });
  const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

  // The simulated agent plus one launcher per CLI name.
  fs.copyFileSync(AGENT_SOURCE, path.join(dirs.bin, 'agent.mjs'));
  const shims = {};
  for (const name of ['claude', 'codex']) {
    const file = path.join(dirs.bin, WINDOWS ? `${name}.cmd` : name);
    const text = WINDOWS
      ? `@"${process.execPath}" "%~dp0agent.mjs" ${name} %*\r\n`
      : `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/agent.mjs" ${name} "$@"\n`;
    write(file, text);
    if (!WINDOWS) fs.chmodSync(file, 0o755);
    shims[name] = { file, text };
  }

  // Minimal PATH: the simulators first, then only Node, Git and (on Windows) System32.
  const gitFile = findOnPath('git', process.env.PATH.split(path.delimiter).filter(Boolean),
    WINDOWS ? ['.exe', '.cmd'] : [''])[0];
  if (!gitFile) abort('Git was not found on your PATH.', 3);
  const pathDirs = [dirs.bin, path.dirname(process.execPath), path.dirname(gitFile)];
  if (WINDOWS && process.env.SystemRoot) pathDirs.push(path.join(process.env.SystemRoot, 'System32'));

  // Environment built from an allowlist: no tokens, no keys, no user configuration.
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (ALLOWED_ENV.includes(key.toUpperCase())) env[key] = value;
  Object.assign(env, {
    PATH: [...new Set(pathDirs)].join(path.delimiter),
    HOME: dirs.home, USERPROFILE: dirs.home, XDG_CONFIG_HOME: path.join(dirs.home, '.config'),
    GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0',
    GIT_AUTHOR_NAME: 'HandoffCircuit Demo', GIT_AUTHOR_EMAIL: 'demo@example.invalid',
    GIT_COMMITTER_NAME: 'HandoffCircuit Demo', GIT_COMMITTER_EMAIL: 'demo@example.invalid',
    GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z',
    HC_DEMO_SIMULATOR: '1', HC_DEMO_ROOT: base,
  });
  write(path.join(dirs.home, '.gitconfig'), '[core]\n\tautocrlf = false\n');

  // The synthetic project: one stub function, one test, one config for the orchestrator.
  write(path.join(dirs.repo, 'src', 'duration.js'),
    "// Format a duration in minutes as H:MM (for example 450 -> \"7:30\").\n" +
    "export function format(minutes) {\n  throw new Error('not implemented');\n}\n");
  write(path.join(dirs.repo, 'test.mjs'), [
    "import { format } from './src/duration.js';",
    'let failed = 0;',
    'for (const [minutes, expected] of [[450, "7:30"], [5, "0:05"], [0, "0:00"]]) {',
    '  let got;',
    '  try { got = format(minutes); } catch (error) { got = `error: ${error.message}`; }',
    '  const ok = got === expected;',
    '  if (!ok) failed++;',
    '  console.log(`${ok ? "ok    " : "FAILED"} format(${minutes}) -> ${JSON.stringify(got)} (expected ${JSON.stringify(expected)})`);',
    '}',
    'process.exit(failed ? 1 : 0);', ''].join('\n'));
  write(path.join(dirs.repo, 'package.json'), '{ "type": "module", "private": true }\n');
  write(path.join(dirs.repo, '.gitignore'), 'handoffs/\n');
  write(path.join(dirs.repo, 'orquestador.config.json'),
    '{\n  "comandoPreparacion": null,\n  "comandoTests": "node test.mjs",\n  "maxIteracionesPorDefecto": 2\n}\n');

  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: dirs.repo, env, encoding: 'utf8', timeout: 30000, windowsHide: true });
    if (r.error || r.status !== 0) abort(`git ${args[0]} failed in the sandbox: ${r.error?.message ?? (r.stderr || '').trim()}`, 3);
    return r.stdout.trim();
  };
  git('init', '-q');
  git('symbolic-ref', 'HEAD', 'refs/heads/main');
  git('add', '-A');
  git('commit', '-q', '-m', 'demo baseline');
  return { ...dirs, env, shims, git, baseline: git('rev-parse', 'HEAD'),
    packet: path.join(dirs.repo, 'handoffs', 'demo-001', 'packet.md'),
    config: path.join(dirs.repo, 'orquestador.config.json'),
    runDir: path.join(base, 'demo-repo-orquestador-runs', 'demo-001'),
    worktree: path.join(base, 'demo-repo-worktrees', 'demo-001') };
}

// Before the engine runs: the CLI names must resolve ONLY to the simulators, with the exact bytes of
// demo/fake-agent.mjs and the launchers written above.
function verifySimulators(sb) {
  if (FAULT === 'verify') abort('Injected test fault while verifying the simulators.', 3);
  const dirs = sb.env.PATH.split(path.delimiter);
  const extensions = WINDOWS ? (sb.env.PATHEXT || process.env.PATHEXT || '.EXE;.CMD').split(';').filter(Boolean) : [''];
  const rows = [];
  if (sha256(fs.readFileSync(path.join(sb.bin, 'agent.mjs'))) !== sha256(fs.readFileSync(AGENT_SOURCE))) {
    abort('The simulated agent in the sandbox differs from demo/fake-agent.mjs.', 3);
  }
  for (const [name, shim] of Object.entries(sb.shims)) {
    const same = (a, b) => (WINDOWS ? a.toLowerCase() === b.toLowerCase() : a === b); // Windows paths ignore case
    const hits = findOnPath(name, dirs, extensions).filter((f, i, all) => all.findIndex((g) => same(g, f)) === i);
    if (hits.length !== 1 || !same(path.resolve(hits[0]), path.resolve(shim.file))) {
      abort(`"${name}" resolves to ${hits.length ? hits.join(', ') : 'nothing'} instead of only the simulator.\n` +
        'Refusing to continue: a real CLI could be started. Remove it from the Node/Git folders and retry.', 3);
    }
    if (fs.readFileSync(shim.file, 'utf8') !== shim.text) abort(`The launcher for ${name} was modified.`, 3);
    const r = WINDOWS
      ? spawnSync(`${name} --version`, { shell: true, env: sb.env, encoding: 'utf8', cwd: sb.repo, timeout: 15000, windowsHide: true })
      : spawnSync(name, ['--version'], { env: sb.env, encoding: 'utf8', cwd: sb.repo, timeout: 15000 });
    if (r.error) abort(`"${name} --version" could not run: ${r.error.message}`, 3);
    const version = (r.stdout || '').trim();
    if (r.status !== 0 || !/SIMULATED-DEMO/.test(version)) abort(`"${name} --version" did not identify as the simulator: ${version}`, 3);
    rows.push({ name, file: hits[0], version });
  }
  return rows;
}

// ───────────────────────── engine ─────────────────────────

// Process trees. On POSIX the engine is started as the leader of its own process group, so the whole
// group (the engine, the simulated agents, the tests they run and anything those started) can be
// signalled at once. On Windows `taskkill /T` ends the tree. Either way we then WAIT until the tree is
// confirmed gone, because the sandbox must not be deleted while a process may still write into it.
const liveChildren = new Set();
const sleep2 = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function treeAlive(child) {
  try { process.kill(WINDOWS ? child.pid : -child.pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}

// Resolves true when the tree is confirmed ended, false when that could not be confirmed in time.
async function terminate(child) {
  if (!child.pid) return true;
  try {
    if (WINDOWS) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { timeout: 10000, windowsHide: true });
    else process.kill(-child.pid, 'SIGKILL');
  } catch { /* the tree may already be gone; confirmed below */ }
  for (let waited = 0; waited < 5000; waited += 50) {
    if (!treeAlive(child)) return true;
    await sleep2(50);
  }
  return !treeAlive(child);
}

async function terminateAll() {
  const results = await Promise.all([...liveChildren].map(terminate));
  if (results.includes(false)) processesUnconfirmed = true;
}

// Resolves {code, out}. code -1: the engine could not start; code -2: it exceeded the time limit.
// The result always arrives after the engine's process tree has been confirmed ended (or marked unconfirmed).
function engine(sb, extra, { onLine, timeoutMs = 180000, fault = '' } = {}) {
  return new Promise((resolve) => {
    let out = '';
    let settled = false;
    let timer = null;
    let timedOut = false;
    const done = (code, note = '') => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, out: out + note });
    };
    // Test-only faults (see FAULT), applied only to the approved run: they stand in for an engine that
    // cannot start, exceeds the time limit, fails before accepting the digest, or leaves descendants.
    const packet = fault === 'engine-early-error' ? sb.packet + '.missing' : sb.packet;
    let program = process.execPath;
    let args = [ENGINE, packet, '--config', sb.config, ...extra];
    if (fault === 'engine-start') program = path.join(sb.base, 'no-such-program');
    if (fault === 'engine-timeout') timeoutMs = 1;
    if (fault === 'engine-descendant') {
      timeoutMs = 2500;
      args = ['-e', "const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');" +
        "cp.spawn(process.execPath,['-e',\"const fs=require('node:fs'),path=require('node:path');setInterval(()=>{fs.mkdirSync(path.dirname(process.argv[1]),{recursive:true});fs.appendFileSync(process.argv[1],'x')},100)\", process.argv[1]],{stdio:'ignore'});" +
        'setInterval(()=>{},1000)', path.join(sb.base, 'heartbeat.txt')];
    }
    let child;
    try {
      child = spawn(program, args, { cwd: sb.repo, env: sb.env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: !WINDOWS });
    } catch (error) {
      return done(-1, `Could not start the engine: ${error.message}\n`);
    }
    liveChildren.add(child);
    child.on('error', (error) => { liveChildren.delete(child); done(-1, `Could not start the engine: ${error.message}\n`); });
    timer = setTimeout(async () => {
      timedOut = true;
      const ended = await terminate(child);
      liveChildren.delete(child);
      if (!ended) processesUnconfirmed = true;
      done(-2, `The engine exceeded ${timeoutMs / 1000}s and was stopped${ended ? '' : ' (its processes could not be confirmed as ended)'}.\n`);
    }, timeoutMs);
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8');
      readline.createInterface({ input: stream }).on('line', (line) => { out += line + '\n'; onLine?.(line); });
    }
    child.on('close', async (code) => {
      if (timedOut) return; // the timeout handler reports it once the tree has ended
      if (!WINDOWS && treeAlive(child) && !(await terminate(child))) processesUnconfirmed = true; // leftovers of the group
      liveChildren.delete(child);
      done(code);
    });
  });
}

const short = (line, max = 150) => (line.length > max ? line.slice(0, max) + ' ... [full line: log.md]' : line);

function readTests(sb, iteration) {
  const file = path.join(sb.runDir, `iter${iteration}-tests.txt`);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '(no test output)';
}

async function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    let answered = false;
    rl.on('close', () => { if (!answered) resolve(''); });
    rl.question(question, (answer) => { answered = true; rl.close(); resolve(answer.trim()); });
  });
}

// ───────────────────────── demo ─────────────────────────

async function main() {
  if (Number(process.versions.node.split('.')[0]) < 18) abort('Node.js 18 or later is required.', 3);
  if (!fs.existsSync(ENGINE)) abort(`Cannot find ${ENGINE}. Run the demo from a checkout of the repository.`, 3);
  const engineShaAtStart = sha256(fs.readFileSync(ENGINE));

  await step(1, 'This demo is SIMULATED');
  say(`  ${SIM} The agents are scripts. No Claude, no Codex, no model, no account and no credits are used, and the demo's own scripts make no network requests.`);
  say('  - A throw-away Git repository is created in your temp folder. Your own repositories are not modified.');
  say('  - Fake CLIs named `claude` and `codex` are placed first on a minimal PATH. Before the orchestrator runs, the demo checks');
  say('    that those names resolve only to the fakes and stops otherwise. That is a safety check, not an operating-system sandbox.');
  say('  - The REAL, unmodified orchestrator (orquestar.mjs) runs against them.');
  say('  - Every simulated answer says so, and the reviewer verdict is scripted: nobody reads the diff.');
  say(`  - Engine: ${path.basename(ENGINE)}  SHA-256 ${engineShaAtStart}`);

  const sb = buildSandbox();
  say(`\n  Sandbox: ${sb.base}`);
  say('  Checking that "claude" and "codex" can only be the simulators ...');
  for (const row of verifySimulators(sb)) say(`    ${row.name.padEnd(6)} -> ${row.file}  (${row.version})`);

  await step(2, 'The problem: minutes -> "H:MM"');
  say(indent(fs.readFileSync(path.join(sb.repo, 'src', 'duration.js'), 'utf8').trimEnd()));
  say(`  Baseline commit: ${sb.baseline}`);
  say('  (Built with a fixed identity and date, so it is designed to be the same on every machine.)');
  say('  The repository has a test that fails today because format() is not implemented.');

  await step(3, 'The packet: objective, scope, acceptance criteria');
  const packet = [
    '---', 'id: demo-001', 'modo: implementar', `baseline: ${sb.baseline}`, 'implementador: claude',
    'revisor: codex', 'max_iteraciones: 2', 'commit_policy: none', '---', '',
    '# PROJECT', 'HandoffCircuit demo sandbox (synthetic repository).', '',
    '# OBJECTIVE', 'Implement format(minutes) in src/duration.js so it returns H:MM (450 -> "7:30", 5 -> "0:05", 0 -> "0:00").', '',
    '# SCOPE', '- src/duration.js only.', '',
    '# OUT_OF_SCOPE', '- The tests, the configuration and every other file.', '',
    '# PROHIBITED', '- Editing or deleting tests.', '',
    '# SUCCESS_CRITERIA', '- `node test.mjs` passes (three checks).', '- Only src/duration.js changes.', '',
    '# STOP_CONDITIONS', '- Meeting the objective would require touching any other file.', ''].join('\n');
  fs.mkdirSync(path.dirname(sb.packet), { recursive: true });
  fs.writeFileSync(sb.packet, packet);
  say(indent(packet.trimEnd()));
  say('  (Header keys are Spanish today: modo = mode, implementador = implementer, revisor = reviewer.)');
  say('  The packet says WHO may do WHAT, what counts as done, and when to stop. The orchestrator turns it into a fixed workflow.');

  await step(4, 'Dry run: preview the plan, get the PLAN_SHA256');
  say(`  $ node orquestar.mjs <packet> --config <config> --dry-run     ${dim('(creates nothing, starts no agent)')}`);
  const dry = await engine(sb, ['--dry-run']);
  const hash = dry.out.match(/^PLAN_SHA256 ([a-f0-9]{64})$/m)?.[1];
  if (dry.code !== 0 || !hash) abort(`The dry run failed (exit ${dry.code}):\n${dry.out}`, 3);
  const clis = dry.out.match(/^\s*CLIs\s*:.*$/m)?.[0] ?? '';
  if (!/claude: claude SIMULATED-DEMO/.test(clis) || !/codex: codex SIMULATED-DEMO/.test(clis)) {
    abort(`The dry run did not report both CLIs as simulated:\n${clis}`, 3);
  }
  const planLine = dry.out.split('\n').find((l) => l.startsWith('{') && l.includes('handoff-circuit/plan/1'));
  const plan = planLine ? JSON.parse(planLine) : null;
  if (options.has('--show-plan')) say(indent(planLine ?? '(plan not found)'));
  if (plan) {
    if (plan.orquestador.sha256 !== engineShaAtStart) abort('The plan names a different engine than this checkout.', 3);
    say('  Plan summary (the digest covers the whole plan JSON; add --show-plan to print it):');
    say(`    mode ${plan.modo} | baseline ${plan.baseline.slice(0, 12)}... | commit_policy ${plan.commitPolicy} | max iterations ${plan.maxIteraciones}`);
    say(`    implementer ${plan.invocaciones.implementador.motor} (write access in its own worktree)  |  reviewer ${plan.invocaciones.revisor.motor} (read-only)`);
    say(`    tests run by the orchestrator: ${plan.tests}`);
    say(`    verdict map: ${Object.entries(plan.mapa).map(([k, v]) => `${k}=${v}`).join(', ')}`);
  }
  say(`  ${clis.trim()}   <- both are the simulators`);
  say(`\n  ${bold('PLAN_SHA256')} ${bold(hash)}`);
  say('  Real use: you read the plan and approve THIS exact digest. It depends on paths and the engine, so it differs on every run and machine.');

  await step(5, 'Rejection: a wrong digest is refused');
  const wrong = hash.slice(0, -1) + (hash.endsWith('0') ? '1' : '0');
  say(`  $ node orquestar.mjs <packet> --config <config> --approved-sha256 ${wrong}`);
  say(`    ${dim('(the real digest with its last character changed)')}`);
  const rejected = await engine(sb, ['--approved-sha256', wrong]);
  say(indent(rejected.out.split('\n').filter((l) => l.startsWith('STOP:')).join('\n') || rejected.out.trim()));
  const created = fs.existsSync(sb.runDir) || fs.existsSync(sb.worktree);
  say(`  exit code ${rejected.code} (2 = STOP) | worktree or results folder created: ${created ? red('YES (unexpected)') : green('no')}`);
  if (rejected.code !== 2 || created) abort('The wrong digest was not rejected as expected.', 3);

  await step(6, 'Human approval: you confirm the full digest');
  say('  The demo never approves for you. Copy the PLAN_SHA256 printed in step 4 and paste it below.');
  say('  Press Enter on an empty line to stop here instead.');
  say('  What you type is only an entry. The approval is valid only if the orchestrator accepts it as equal to the plan\'s digest.');
  const record = path.join(sb.base, 'approval-record.txt');
  const writeRecord = (status, entered, outcome = '') => fs.writeFileSync(record,
    `handoff demo-001\nstatus: ${status}\nentered digest: ${entered || '(none)'}\nplan digest shown in step 4: ${hash}\n` +
    (outcome ? `engine outcome: ${outcome}\n` : '') +
    'approval is valid only when the orchestrator accepts the entered digest; written by demo/run.mjs\n');
  const answer = await ask('\n  Paste the full PLAN_SHA256 to approve (or Enter to abort): ');
  if (!answer) { writeRecord('NOT APPROVED - nothing was entered', ''); abort('No approval given. Nothing was executed.', 1); }
  if (!/^[a-f0-9]{64}$/i.test(answer)) {
    writeRecord('NOT APPROVED - the entry is not a 64-character hexadecimal digest', answer);
    abort('That is not a 64-character hexadecimal digest. NOT approved. Nothing was executed.', 1);
  }
  writeRecord('ENTERED - not approved yet; waiting for the orchestrator to check it against the plan', answer);
  say(`  Digest entered for handoff demo-001. The orchestrator now checks it against the plan (record: ${record}).`);
  say(`  $ node orquestar.mjs <packet> --config <config> --approved-sha256 ${answer}`);

  say(`\n${dim('  Orchestrator output follows (long lines shortened; the complete log is log.md in the results folder).')}`);
  let iteration = 0;
  const events = async (line) => {
    say(`   | ${short(line)}`);
    if (/── Iteración 1\//.test(line)) { iteration = 1; await step(7, 'Iteration 1: the simulated implementer writes a first (buggy) version'); say(`  ${SIM} "claude" writes src/duration.js. The script makes this first version wrong on purpose.`); }
    if (/Tests fallidos/.test(line)) {
      await step(8, 'Tests failed: the reviewer is NOT called');
      say(indent(readTests(sb, iteration), '   > '));
      say('  The orchestrator ran the tests itself, saw the failure and sent it back to the implementer without asking for a review.');
    }
    if (/── Iteración 2\//.test(line)) { iteration = 2; await step(9, 'Iteration 2: the simulated implementer fixes it'); say(`  ${SIM} "claude" writes a corrected src/duration.js (scripted).`); }
    if (/revisor \(codex, solo lectura\)/.test(line)) {
      await step(10, 'Tests pass');
      say(indent(readTests(sb, 2), '   > '));
      await step(11, 'Simulated review and PASS');
      say(`  ${SIM} "codex" (read-only role) answers with a scripted verdict. No model reads the diff.`);
    }
  };
  const lines = [];
  const run = await engine(sb, ['--approved-sha256', answer], { onLine: (l) => lines.push(l), fault: FAULT });
  for (const line of lines) await events(line);
  if (run.code === 2 && /no coincide/.test(run.out)) {
    writeRecord('NOT APPROVED - the orchestrator refused the entered digest (it does not match the plan)', answer);
    abort('The orchestrator refused the digest you typed (it does not match the plan). NOT approved. Nothing was executed.', 2);
  }
  // APPROVED needs positive evidence that the engine accepted the digest: its own record of the
  // comparison (aprobacion.json, written only after the digest matched). An exit code alone is not enough.
  const outcome = run.code === -1 ? 'the orchestrator could not be started' : run.code === -2 ? 'the orchestrator was stopped at the time limit' : `the orchestrator exited with code ${run.code}`;
  let accepted = false;
  try {
    const proof = JSON.parse(fs.readFileSync(path.join(sb.runDir, 'aprobacion.json'), 'utf8'));
    accepted = proof.corresponde === true && String(proof.recibida).toLowerCase() === answer.toLowerCase() &&
      String(proof.recalculada).toLowerCase() === hash.toLowerCase();
  } catch { /* no readable proof: acceptance is not established */ }
  if (accepted) {
    writeRecord('APPROVED - the orchestrator accepted the entered digest as equal to the plan digest', answer, outcome);
  } else {
    writeRecord('ACCEPTANCE NOT ESTABLISHED - there is no evidence that the orchestrator accepted the digest; treat the plan as NOT approved', answer, outcome);
    abort(`The orchestrator did not show that it accepted the digest (${outcome}). Approval is NOT established. ` +
      `${run.code < 0 ? run.out.trim().split('\n').pop() : 'See the output above.'}`, 3);
  }
  if (run.code < 0) abort(`The orchestrator did not complete: ${run.out.trim().split('\n').pop()}`, 3);
  say(`\n  exit code ${run.code} (0 = PASS). That is the orchestrator's own verdict; the demo now checks the evidence independently.`);
  if (run.code !== 0) abort('The orchestrator did not end in PASS. See the output above.', 3);

  await step(12, 'Evidence');
  const problems = await evidence(sb, engineShaAtStart);
  if (!problems.length) {
    say(`\n${green(bold('  PASS'))} means: the flow ended with approval under its rules. ${bold('It is NOT permission to integrate.')}`);
    say('  A person still reads the diff, the test output and the review, and decides whether to commit and merge.');
    say('  Nothing is integrated anywhere in this demo; the branch lives only in the throw-away sandbox.');
    say('  Real runs print suggested integration commands in resultado.md ("Siguiente paso (humano)"). You run them, or not.');
  }
  limitations();
  if (problems.length) {
    abort(`DEMO RESULT: FAILED. The orchestrator reported PASS, but ${problems.length} of the demo's own evidence checks did not hold:\n` +
      problems.map((p) => `    - ${p}`).join('\n') + '\n  Do not treat this run as evidence of a correct flow.', 4);
  }
  say(`\n  Next: read ${path.join(sb.runDir, 'resultado.md')} and ${path.join(sb.runDir, 'log.md')}.`);
}

// Test-only seam (see FAULT): damage the evidence after the engine's PASS, to prove the checks notice.
function tamper(sb) {
  const run = (name) => path.join(sb.runDir, name);
  const faults = {
    'tamper-manifest': () => fs.appendFileSync(run('iter2-tests.txt'), 'tampered\n'),
    'tamper-file-missing': () => fs.rmSync(run('iter1-diff.patch')),
    'tamper-review-iter1': () => fs.writeFileSync(run('iter1-revisor.prompt.md'), 'review after failed tests\n'),
    'tamper-no-review': () => fs.rmSync(run('iter2-revisor.md')),
    'tamper-checkout': () => fs.appendFileSync(path.join(sb.repo, 'test.mjs'), '// tampered\n'),
    'tamper-stray': () => fs.writeFileSync(path.join(sb.base, 'STRAY.txt'), 'unexpected\n'),
    'tamper-worktree': () => fs.writeFileSync(path.join(sb.worktree, 'extra.txt'), 'unexpected\n'),
    'tamper-calls': () => fs.appendFileSync(path.join(sb.base, 'simulator-calls.jsonl'), '{"kind":"work","engine":"codex","role":"revisor"}\n'),
  };
  faults[FAULT]?.();
}

// The demo's own checks, independent of the verdict printed by the engine. Returns the failed ones.
async function evidence(sb, engineShaAtStart) {
  if (FAULT.startsWith('tamper-')) tamper(sb);
  const files = fs.readdirSync(sb.runDir).sort();
  say(`  Results folder: ${sb.runDir}`);
  say(indent(files.join('\n')));

  const report = fs.readFileSync(path.join(sb.runDir, 'resultado.md'), 'utf8');
  const wanted = report.split('\n').filter((l) => /^- \*\*(Estado|Motivo|Veredicto del revisor|Iteraciones usadas|Worktree principal intacto|Revisión cruzada)/.test(l));
  say('\n  resultado.md (excerpt, Spanish as generated):');
  say(indent(wanted.join('\n')));
  const engines = report.split('\n').filter((l) => /^\| (implementador|revisor) \|/.test(l));
  say(indent(engines.join('\n')));
  say(`  ${yellow('Note:')} the report calls the reviewer "independent" and the review "cruzada" because the orchestrator cannot tell`);
  say('  the CLIs are fake. Only the engine versions above ("SIMULATED-DEMO") and this demo say so.');

  say('\n  Final diff of the candidate (iter2-diff.patch):');
  say(indent(fs.readFileSync(path.join(sb.runDir, 'iter2-diff.patch'), 'utf8').trimEnd()));

  const calls = fs.readFileSync(path.join(sb.base, 'simulator-calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const workCalls = calls.filter((c) => c.kind === 'work').map((c) => `${c.engine}/${c.role}`);
  say(`\n  Simulator call log: ${calls.length} calls in total (version and MCP probes included); work calls: ${workCalls.join(', ')}`);

  // ── the checks ──
  const checks = [];
  const check = (name, fn) => {
    let detail = '';
    try { detail = fn(); } catch (error) { detail = `could not be checked: ${error.message}`; }
    checks.push({ name, problem: detail || null });
  };
  const gitAt = (cwd, ...args) => {
    const r = spawnSync('git', args, { cwd, env: sb.env, encoding: 'utf8', timeout: 30000, windowsHide: true });
    if (r.error || r.status !== 0) throw new Error(`git ${args[0]} failed: ${r.error?.message ?? r.stderr}`);
    return r.stdout.trim();
  };

  check('resultado.md records the state PASS', () => (/^- \*\*Estado:\*\* PASS\s*$/m.test(report) ? '' : 'resultado.md does not say "Estado: PASS"'));
  check('manifiesto.sha256 matches every file, and every file is listed', () => {
    const lines = fs.readFileSync(path.join(sb.runDir, 'manifiesto.sha256'), 'utf8').trim().split('\n').filter(Boolean);
    const listed = [];
    const bad = [];
    for (const line of lines) {
      const m = /^([a-f0-9]{64}) {2}(.+)$/.exec(line);
      const target = m && path.resolve(sb.runDir, m[2]);
      if (!m || !target.startsWith(sb.runDir + path.sep)) { bad.push(`malformed or out-of-folder line: ${line.slice(0, 80)}`); continue; }
      listed.push(m[2]);
      if (!fs.existsSync(target)) bad.push(`${m[2]} is listed but missing`);
      else if (sha256(fs.readFileSync(target)) !== m[1]) bad.push(`${m[2]} does not match its recorded hash`);
    }
    const unlisted = fs.readdirSync(sb.runDir).filter((f) => f !== 'manifiesto.sha256' && !listed.includes(f));
    if (unlisted.length) bad.push(`not in the manifest: ${unlisted.join(', ')}`);
    if (!lines.length) bad.push('the manifest is empty');
    say(`  manifiesto.sha256: ${lines.length} files re-hashed now, ${bad.length ? red(`${bad.length} problem(s)`) : green('all match')}`);
    return bad.join('; ');
  });
  check('no review was requested after the failed tests of iteration 1', () => {
    const found = fs.readdirSync(sb.runDir).filter((f) => f.startsWith('iter1-revisor'));
    return found.length ? `found ${found.join(', ')}` : '';
  });
  check('the review of iteration 2 exists', () => (fs.existsSync(path.join(sb.runDir, 'iter2-revisor.md')) ? '' : 'iter2-revisor.md is missing'));
  check('tests failed in iteration 1 and passed in iteration 2', () => {
    const code = (n) => /código de salida: (\d+)\)/.exec(fs.readFileSync(path.join(sb.runDir, `iter${n}-tests.txt`), 'utf8'))?.[1];
    return code(1) === '1' && code(2) === '0' ? '' : `exit codes were ${code(1)} and ${code(2)}, expected 1 and 0`;
  });
  check('exactly the expected simulated work calls (claude x2 implementing, codex x1 reviewing)', () =>
    (workCalls.join(',') === 'claude/implementador,claude/implementador,codex/revisor' ? '' : `got ${workCalls.join(',') || 'none'}`));
  check('the sandbox main checkout is unchanged', () => {
    const status = gitAt(sb.repo, 'status', '--porcelain', '--ignored');
    const extra = status.split('\n').filter((l) => l && l.trim() !== '!! handoffs/');
    if (extra.length) return `unexpected changes: ${extra.join(' | ')}`;
    if (gitAt(sb.repo, 'rev-parse', 'HEAD') !== sb.baseline) return 'HEAD moved away from the baseline';
    return gitAt(sb.repo, 'rev-parse', '--abbrev-ref', 'HEAD') === 'main' ? '' : 'the checked-out branch changed';
  });
  check('the candidate worktree changes only src/duration.js', () => {
    const changed = gitAt(sb.worktree, 'status', '--porcelain').split('\n').filter(Boolean).map((l) => l.slice(3));
    return changed.length === 1 && changed[0] === 'src/duration.js' ? '' : `changed: ${changed.join(', ') || 'nothing'}`;
  });
  check('nothing else was created inside the demo sandbox folder', () => {
    const allowed = new Set([MARKER, 'bin', 'home', 'demo-repo', 'demo-repo-orquestador-runs', 'demo-repo-worktrees',
      'approval-record.txt', 'simulator-calls.jsonl', 'implementer-calls.txt']);
    const extra = fs.readdirSync(sb.base).filter((f) => !allowed.has(f));
    return extra.length ? `unexpected entries: ${extra.join(', ')}` : '';
  });
  check('the engine and the simulated agent are byte-identical to what the demo started with', () => {
    if (sha256(fs.readFileSync(ENGINE)) !== engineShaAtStart) return 'orquestar.mjs changed during the run';
    return sha256(fs.readFileSync(path.join(sb.bin, 'agent.mjs'))) === sha256(fs.readFileSync(AGENT_SOURCE)) ? '' : 'the simulated agent changed';
  });

  say(`\n  ${bold('Demo checks')} (made by this script, separate from the engine's verdict):`);
  for (const c of checks) say(`   ${c.problem ? red('FAILED') : green('ok    ')} ${c.name}${c.problem ? `  <- ${c.problem}` : ''}`);
  const failed = checks.filter((c) => c.problem);
  say(`  ${checks.length - failed.length}/${checks.length} demo checks passed.`);
  return failed.map((c) => `${c.name}: ${c.problem}`);
}

function limitations() {
  say(`\n${bold('  What this demo does NOT show')}`);
  say('  - Anything about real models: no real review happened, and the verdict was scripted.');
  say('  - Session identifiers: the "claude --resume <id>" lines in resultado.md carry ids generated by the orchestrator; no real session exists.');
  say('  - Real CLI compatibility: running this demo does not validate Claude Code or Codex CLI.');
  say('  - Identical hashes: behaviour is deterministic (same steps, same decisions); PLAN_SHA256, timestamps, session ids and the manifest differ on every run.');
  say('  - Isolation: the demo checks which programs the CLI names resolve to, and the worktree separates working copies. Neither is an');
  say('    operating-system security boundary: nothing here blocks network access or file access at the operating-system level.');
}

process.on('SIGINT', async () => { await terminateAll(); finalize(); process.exit(130); });
let exitCode = 0;
try {
  await main();
} catch (error) {
  if (error instanceof DemoError) {
    console.error(`\n${red('STOP')}: ${error.message}`);
    exitCode = error.code;
  } else {
    console.error(`\n${red('STOP')}: unexpected error: ${error?.stack ?? error}`);
    exitCode = 3;
  }
}
await terminateAll(); // no demo process may outlive the run, and none may write while the sandbox is deleted
finalize();
process.exitCode = exitCode;
