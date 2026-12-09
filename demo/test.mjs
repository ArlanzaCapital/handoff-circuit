#!/usr/bin/env node
// Focused automated test of the public demo. Run: node demo/test.mjs
//
// TEST ONLY: this test injects the approval digest into the demo's prompt through stdin so it can run
// unattended. That is NOT human approval and must never be used as a model for real runs. The
// interactive demo (node demo/run.mjs) never approves by itself.
//
// Needs only Node.js and Git. Uses no real agent and no network. Every run gets its own temporary
// folder whose name contains a space, and all of them are deleted at the end. Every child process has
// a time limit, so the test cannot hang.
//
// The negative tests set HC_DEMO_TEST_FAULT, an internal seam of demo/run.mjs that damages the
// evidence (or breaks the preparation) on purpose, to prove that the demo then fails with a non-zero
// exit code instead of printing a clean PASS.

import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUN = path.join(HERE, 'run.mjs');
const ENGINE = path.resolve(HERE, '..', 'orquestar.mjs');
// Accredited engine for release 3.0.0. Change this only on purpose, when the engine itself changes.
const ENGINE_SHA256 = '5886bfb455d4a80c85646f45934f01ba14c47021cfed1650c50dd187a8ba02eb';
const WINDOWS = process.platform === 'win32';
const RUN_TIMEOUT_MS = 240000;     // one full demo run
const TOTAL_TIMEOUT_MS = 1500000;  // the whole test
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');

const results = [];
const check = (name, condition, detail = '') => {
  results.push({ name, ok: Boolean(condition) });
  console.log(`${condition ? 'ok    ' : 'NOT OK'} ${name}${condition || !detail ? '' : `\n         ${String(detail).replace(/\n/g, '\n         ')}`}`);
};
const tail = (text, n = 900) => (text.length > n ? '...' + text.slice(-n) : text);

const temp = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'hc-demo-test-'));
const cleanTemp = () => { try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch { /* reported by the OS */ } };
const watchdog = setTimeout(async () => {
  console.error(`\nNOT OK the whole test exceeded ${TOTAL_TIMEOUT_MS / 1000}s and was stopped`);
  await terminateAll();
  if (!unconfirmed) cleanTemp();
  process.exit(1);
}, TOTAL_TIMEOUT_MS);
watchdog.unref();

// ───────────────────────── process helpers ─────────────────────────

// Process trees: on POSIX each child leads its own process group and the whole group is signalled; on
// Windows `taskkill /T` ends the tree. After terminating we WAIT until the tree is confirmed gone, so
// that nothing can still be writing when a temporary folder is deleted.
const live = new Set();
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function treeAlive(child) {
  try { process.kill(WINDOWS ? child.pid : -child.pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}
async function terminate(child) {
  if (!child.pid) return true;
  try {
    if (WINDOWS) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { timeout: 10000, windowsHide: true });
    else process.kill(-child.pid, 'SIGKILL');
  } catch { /* maybe already gone; confirmed below */ }
  for (let waited = 0; waited < 5000; waited += 50) {
    if (!treeAlive(child)) return true;
    await pause(50);
  }
  return !treeAlive(child);
}
let unconfirmed = false;
async function terminateAll() {
  if ((await Promise.all([...live].map(terminate))).includes(false)) unconfirmed = true;
}

// Runs a program with a time limit. Resolves {code, out, timedOut, startError}; never rejects or hangs,
// and resolves only after the program's process tree has ended (or was marked unconfirmed).
function execute(command, args, { env, cwd, stdin = 'pipe', timeoutMs = RUN_TIMEOUT_MS, onData } = {}) {
  return new Promise((resolve) => {
    let out = '';
    let settled = false;
    let timedOut = false;
    let timer = null;
    const finish = (extra) => { if (settled) return; settled = true; clearTimeout(timer); resolve({ out, timedOut, ...extra }); };
    let child;
    try {
      child = spawn(command, args, { env, cwd, stdio: [stdin, 'pipe', 'pipe'], windowsHide: true, detached: !WINDOWS });
    } catch (error) {
      return finish({ code: null, startError: error });
    }
    live.add(child);
    child.on('error', (error) => { live.delete(child); finish({ code: null, startError: error }); });
    const data = (chunk) => { out += chunk; onData?.(child, out); };
    child.stdout.on('data', data);
    child.stderr.on('data', data);
    timer = setTimeout(async () => {
      timedOut = true;
      const ended = await terminate(child);
      live.delete(child);
      if (!ended) unconfirmed = true;
      finish({ code: null });
    }, timeoutMs);
    child.on('close', async (code) => {
      if (timedOut) return;
      if (!WINDOWS && treeAlive(child) && !(await terminate(child))) unconfirmed = true; // leftovers of the group
      live.delete(child);
      finish({ code });
    });
  });
}

// A decoy "real" CLI: if the demo ever started it, it would leave a marker file.
const decoy = path.join(temp, 'decoy');
const marker = path.join(temp, 'REAL-CLI-WAS-STARTED');
fs.mkdirSync(decoy);
for (const name of ['claude', 'codex']) {
  const file = path.join(decoy, WINDOWS ? `${name}.cmd` : name);
  fs.writeFileSync(file, WINDOWS ? `@echo started> "${marker}"\r\n` : `#!/bin/sh\necho started > "${marker}"\n`);
  if (!WINDOWS) fs.chmodSync(file, 0o755);
}

function makeEnv(tmpDir, { pathValue, extra = {} } = {}) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(path|temp|tmp|tmpdir|hc_demo_test_fault)$/i.test(key)) env[key] = value;
  Object.assign(env, { PATH: pathValue ?? decoy + path.delimiter + process.env.PATH, TEMP: tmpDir, TMP: tmpDir, TMPDIR: tmpDir, NO_COLOR: '1' }, extra);
  return env;
}

let runCounter = 0;
// Runs the demo in its own temporary folder (the name has a space). approve(digest) returns the text to
// type at the approval prompt (TEST ONLY: not human approval); null leaves the prompt unanswered; undefined
// means no input at all (the run must stop before asking).
async function runDemo(approve, { args = [], fault = '', script = RUN, pathValue, timeoutMs = RUN_TIMEOUT_MS } = {}) {
  const tmpDir = path.join(temp, `tmp dir ${++runCounter}`);
  fs.mkdirSync(tmpDir);
  let digest = null;
  let sent = false;
  const result = await execute(process.execPath, [script, ...args], {
    env: makeEnv(tmpDir, { pathValue, extra: fault ? { HC_DEMO_TEST_FAULT: fault } : {} }),
    stdin: approve === undefined ? 'ignore' : 'pipe',
    timeoutMs,
    onData: (child, out) => {
      digest ??= out.match(/^\s*PLAN_SHA256 ([a-f0-9]{64})$/m)?.[1] ?? null;
      if (approve !== undefined && !sent && /Paste the full PLAN_SHA256/.test(out)) {
        sent = true;
        const text = approve(digest);
        if (text !== null) child.stdin.end(text + '\n'); // TEST ONLY: injected, not human approval
      }
    },
  });
  const sandbox = result.out.match(/Sandbox(?: kept at|:) (.+)$/m)?.[1].trim() ?? null;
  const leftovers = fs.readdirSync(tmpDir).filter((f) => f.startsWith('hc-demo-'));
  return { ...result, digest, sandbox, tmpDir, leftovers };
}

const why = (r) => `exit ${r.code}${r.timedOut ? ' (TIMED OUT)' : ''}${r.startError ? ` (start error: ${r.startError.message})` : ''}\n${tail(r.out)}`;
const checksLine = (out) => out.match(/(\d+)\/(\d+) demo checks passed/);

try {
  console.log('TEST: approvals below are injected by this test; they are not human approval.\n');

  check('engine orquestar.mjs is byte-identical to the accredited 3.0.0 engine', sha256(fs.readFileSync(ENGINE)) === ENGINE_SHA256);

  // ── the test instrument itself (D02) ──
  const missing = await execute('hc-demo-no-such-program', [], { timeoutMs: 5000 });
  check('instrument: a program that cannot start is reported, not thrown', Boolean(missing.startError));
  const hung = await execute(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { timeoutMs: 1500 });
  check('instrument: a hung process is stopped by the time limit', hung.timedOut === true);
  const outside = spawnSync(process.execPath, [path.join(HERE, 'fake-agent.mjs'), 'claude', '--version'],
    { env: { ...process.env }, encoding: 'utf8', timeout: 15000 });
  check('simulated agent refuses to run outside the demo', outside.status === 97, `status ${outside.status} ${outside.error?.message ?? ''}`);

  // ── 1. Full run with the correct digest (temp folder with a space in its name) ──
  const full = await runDemo((digest) => digest);
  check('demo exits 0', full.code === 0, why(full));
  check('demo opens by declaring it is simulated', /This demo is SIMULATED/.test(full.out));
  check('both CLIs reported as SIMULATED-DEMO in the dry run',
    /claude: claude SIMULATED-DEMO/.test(full.out) && /codex: codex SIMULATED-DEMO/.test(full.out));
  check('dry run prints a full 64-hex PLAN_SHA256', Boolean(full.digest));
  check('wrong digest is rejected (exit 2, nothing created)',
    /exit code 2 \(2 = STOP\) \| worktree or results folder created: no/.test(full.out));
  check('iteration 1 tests fail and the reviewer is not called', /Tests failed: the reviewer is NOT called/.test(full.out));
  check('iteration 2 tests pass and the review ends in PASS',
    /Step 10\/12 - Tests pass/.test(full.out) && /exit code 0 \(0 = PASS\)/.test(full.out));
  check('the engine verdict and the demo checks are reported separately',
    /orchestrator's own verdict/.test(full.out) && /Demo checks/.test(full.out));
  const counts = checksLine(full.out);
  check('every demo check passed (and there are several)', counts && counts[1] === counts[2] && Number(counts[2]) >= 10, counts?.[0]);
  check('PASS is explained as not being permission to integrate', /It is NOT permission to integrate/.test(full.out));
  check('limitations are stated (no real models, session ids, real CLIs, hashes, no OS boundary)',
    /no real review happened/i.test(full.out) && /session identifiers/i.test(full.out) &&
    /does not validate Claude Code or Codex CLI/.test(full.out) && /PLAN_SHA256, timestamps, session ids/.test(full.out) &&
    /Neither is an\s+operating-system security boundary/.test(full.out));
  check('no absolute claim of "no network" or "never started"', !/no network\b(?! requests)/.test(full.out) && !/never started/.test(full.out));
  check('the sandbox lived under a folder with a space in its name', Boolean(full.sandbox) && /tmp dir/.test(full.sandbox));
  check('no real CLI was started (decoy marker absent)', !fs.existsSync(marker));

  const sb = full.sandbox;
  const run = sb && path.join(sb, 'demo-repo-orquestador-runs', 'demo-001');
  check('results folder exists', Boolean(run) && fs.existsSync(path.join(run, 'resultado.md')));
  if (run && fs.existsSync(run)) {
    const report = fs.readFileSync(path.join(run, 'resultado.md'), 'utf8');
    check('resultado.md says PASS and main checkout intact',
      /\*\*Estado:\*\* PASS/.test(report) && /Worktree principal intacto:\*\* sí/.test(report));
    check('iteration 1 tests exited 1 and iteration 2 tests exited 0',
      /código de salida: 1\)/.test(fs.readFileSync(path.join(run, 'iter1-tests.txt'), 'utf8')) &&
      /código de salida: 0\)/.test(fs.readFileSync(path.join(run, 'iter2-tests.txt'), 'utf8')));
    check('no reviewer prompt exists for iteration 1; iteration 2 has a review',
      !fs.existsSync(path.join(run, 'iter1-revisor.prompt.md')) && fs.existsSync(path.join(run, 'iter2-revisor.md')));
    const manifest = fs.readFileSync(path.join(run, 'manifiesto.sha256'), 'utf8').trim().split('\n');
    check('manifest matches every file', manifest.every((l) => sha256(fs.readFileSync(path.join(run, l.slice(66)))) === l.slice(0, 64)));
    const calls = fs.readFileSync(path.join(sb, 'simulator-calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    const work = calls.filter((c) => c.kind === 'work').map((c) => `${c.engine}/${c.role}`);
    check('exactly three simulated work calls: claude x2 implementing, codex x1 reviewing',
      work.join(',') === 'claude/implementador,claude/implementador,codex/revisor', work.join(','));
    const git = (...a) => spawnSync('git', a, { cwd: path.join(sb, 'demo-repo'), encoding: 'utf8', timeout: 30000 }).stdout.trim();
    check('sandbox main checkout is clean and still at the baseline',
      git('status', '--porcelain') === '' && git('rev-parse', 'HEAD') === full.out.match(/Baseline commit: ([0-9a-f]{40})/)?.[1]);
    const record = fs.readFileSync(path.join(sb, 'approval-record.txt'), 'utf8');
    check('approval record: APPROVED only after the orchestrator accepted the digest',
      /status: APPROVED - the orchestrator accepted/.test(record) && record.includes(full.digest));
  }

  // ── 2. Spaces everywhere: a copy of the demo and the engine in a folder with spaces ──
  const copy = path.join(temp, 'copy of handoff circuit');
  fs.mkdirSync(path.join(copy, 'demo'), { recursive: true });
  fs.copyFileSync(ENGINE, path.join(copy, 'orquestar.mjs'));
  for (const f of ['run.mjs', 'fake-agent.mjs']) fs.copyFileSync(path.join(HERE, f), path.join(copy, 'demo', f));
  const spaced = await runDemo((digest) => digest, { script: path.join(copy, 'demo', 'run.mjs') });
  check('demo works when the checkout and the temp folder both have spaces in their paths',
    spaced.code === 0 && /tmp dir/.test(spaced.sandbox ?? ''), why(spaced));

  // ── 3. Approval gate (D04) ──
  const none = await runDemo(() => '');
  check('empty approval aborts with a non-zero exit', none.code === 1 && /No approval given/.test(none.out), why(none));
  check('after an empty approval no worktree, results or work calls exist',
    Boolean(none.sandbox) && !fs.existsSync(path.join(none.sandbox, 'demo-repo-worktrees')) &&
    !fs.existsSync(path.join(none.sandbox, 'demo-repo-orquestador-runs')) &&
    !fs.existsSync(path.join(none.sandbox, 'implementer-calls.txt')));
  check('empty approval is recorded as NOT APPROVED',
    Boolean(none.sandbox) && /status: NOT APPROVED/.test(fs.readFileSync(path.join(none.sandbox, 'approval-record.txt'), 'utf8')));

  const malformed = await runDemo(() => 'not-a-digest');
  check('a malformed entry is not approved and nothing runs',
    malformed.code === 1 && /NOT approved/.test(malformed.out) && Boolean(malformed.sandbox) &&
    /status: NOT APPROVED/.test(fs.readFileSync(path.join(malformed.sandbox, 'approval-record.txt'), 'utf8')) &&
    !fs.existsSync(path.join(malformed.sandbox, 'demo-repo-worktrees')), why(malformed));

  const bad = await runDemo(() => '0'.repeat(64));
  check('well-formed but wrong digest is refused by the engine', bad.code === 2 && /does not match the plan/.test(bad.out), why(bad));
  const badRecord = bad.sandbox ? fs.readFileSync(path.join(bad.sandbox, 'approval-record.txt'), 'utf8') : '';
  check('a wrong digest is recorded as NOT APPROVED and never as approved',
    /status: NOT APPROVED - the orchestrator refused/.test(badRecord) && !/status: APPROVED/.test(badRecord) && /NOT approved/.test(bad.out));
  check('after the refusal nothing was created or run',
    Boolean(bad.sandbox) && !fs.existsSync(path.join(bad.sandbox, 'demo-repo-worktrees')) &&
    !fs.existsSync(path.join(bad.sandbox, 'demo-repo-orquestador-runs')) && !fs.existsSync(path.join(bad.sandbox, 'implementer-calls.txt')));

  // ── 4. D01: damaged evidence must make the demo fail ──
  const tampers = [
    ['tamper-manifest', /manifiesto\.sha256 matches every file.*does not match its recorded hash/],
    ['tamper-file-missing', /manifiesto\.sha256 matches every file.*is listed but missing/],
    ['tamper-review-iter1', /no review was requested after the failed tests.*iter1-revisor\.prompt\.md/],
    ['tamper-no-review', /the review of iteration 2 exists.*iter2-revisor\.md is missing/],
    ['tamper-checkout', /sandbox main checkout is unchanged.*unexpected changes/],
    ['tamper-worktree', /candidate worktree changes only src\/duration\.js.*extra\.txt/],
    ['tamper-stray', /nothing else was created inside the demo sandbox folder.*STRAY\.txt/],
    ['tamper-calls', /exactly the expected simulated work calls.*codex\/revisor,codex\/revisor/],
  ];
  const tampered = await Promise.all(tampers.map(([fault]) => runDemo((digest) => digest, { fault })));
  tampers.forEach(([fault, expected], i) => {
    const r = tampered[i];
    check(`${fault}: exit code 4 and a clear diagnosis, even though the engine said PASS`,
      r.code === 4 && /exit code 0 \(0 = PASS\)/.test(r.out) && /DEMO RESULT: FAILED/.test(r.out) && expected.test(r.out), why(r));
    check(`${fault}: the success message is not printed`, !/It is NOT permission to integrate/.test(r.out), tail(r.out));
  });

  // ── 5. D03: temporary resources when preparation fails ──
  const noGitDir = path.join(temp, 'empty path');
  fs.mkdirSync(noGitDir);
  const prep = [
    ['a failure while building the sandbox', { fault: 'build' }, /Injected test fault while preparing/],
    ['a failure while verifying the simulators', { fault: 'verify' }, /Injected test fault while verifying/],
    ['Git missing from PATH (a real preparation failure)', { pathValue: noGitDir }, /Git was not found/],
  ];
  for (const [label, opts, expected] of prep) {
    const kept = await runDemo(undefined, opts);
    check(`without --cleanup, ${label}: exit 3 and the kept sandbox is reported`,
      kept.code === 3 && expected.test(kept.out) && /Sandbox kept at /.test(kept.out) && kept.leftovers.length === 1, why(kept));
    const cleaned = await runDemo(undefined, { ...opts, args: ['--cleanup'] });
    check(`with --cleanup, ${label}: exit 3 and the sandbox is removed`,
      cleaned.code === 3 && expected.test(cleaned.out) && /Sandbox deleted/.test(cleaned.out) && cleaned.leftovers.length === 0, why(cleaned));
  }
  // --cleanup removes only what this run created.
  {
    const tmpDir = path.join(temp, 'tmp dir only-mine');
    fs.mkdirSync(path.join(tmpDir, 'hc-demo-someone-else'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'hc-demo-someone-else', 'keep.txt'), 'not created by the demo\n');
    fs.writeFileSync(path.join(tmpDir, 'unrelated.txt'), 'keep\n');
    const r = await execute(process.execPath, [RUN, '--cleanup'], { env: makeEnv(tmpDir, { extra: { HC_DEMO_TEST_FAULT: 'verify' } }), stdin: 'ignore', timeoutMs: 60000 });
    check('--cleanup does not touch other folders or files in the temp directory',
      r.code === 3 && fs.existsSync(path.join(tmpDir, 'hc-demo-someone-else', 'keep.txt')) && fs.existsSync(path.join(tmpDir, 'unrelated.txt')) &&
      fs.readdirSync(tmpDir).filter((f) => f.startsWith('hc-demo-')).length === 1, why(r));
  }
  const ok = await runDemo((digest) => digest, { args: ['--cleanup'] });
  check('a successful run with --cleanup exits 0 and removes its sandbox',
    ok.code === 0 && /Sandbox deleted/.test(ok.out) && ok.leftovers.length === 0, why(ok));
  const failedCleanup = await runDemo((digest) => digest, { args: ['--cleanup'], fault: 'tamper-manifest' });
  check('a failed evidence run with --cleanup also removes its sandbox',
    failedCleanup.code === 4 && /Sandbox deleted/.test(failedCleanup.out) && failedCleanup.leftovers.length === 0, why(failedCleanup));

  // ── 6. The prompt left unanswered must not hang the test ──
  const stalled = await runDemo(() => null, { timeoutMs: 20000 });
  check('an unanswered prompt is stopped by the time limit and its output is kept', stalled.timedOut === true && /Paste the full PLAN_SHA256/.test(stalled.out));

  // ── 7. D04-R1: APPROVED needs positive evidence that the engine accepted the digest ──
  const notEstablished = [
    ['engine-start', 'the orchestrator cannot be started', /could not be started/],
    ['engine-timeout', 'the orchestrator exceeds the time limit before accepting', /stopped at the time limit/],
    ['engine-early-error', 'the orchestrator fails before accepting the digest', /exited with code/],
  ];
  for (const [fault, label, outcomeRe] of notEstablished) {
    const r = await runDemo((digest) => digest, { fault });
    const record = r.sandbox ? fs.readFileSync(path.join(r.sandbox, 'approval-record.txt'), 'utf8') : '';
    check(`${label}: exit 3, approval NOT established, and the record never says APPROVED`,
      r.code === 3 && /Approval is NOT established/.test(r.out) && /status: ACCEPTANCE NOT ESTABLISHED/.test(record) &&
      !/status: APPROVED/.test(record) && outcomeRe.test(record), `${why(r)}\n${record}`);
  }
  if (run && fs.existsSync(run)) {
    check('a normal run records APPROVED together with the engine outcome',
      /engine outcome: the orchestrator exited with code 0/.test(fs.readFileSync(path.join(sb, 'approval-record.txt'), 'utf8')));
  }

  // ── 8. D02-R1: descendant processes ──
  const heartbeat = path.join(temp, 'heartbeat instrument.txt');
  const spawnDescendant = "const cp=require('node:child_process');cp.spawn(process.execPath,['-e'," +
    "\"const fs=require('node:fs');setInterval(()=>fs.appendFileSync(process.argv[1],'x'),100)\",process.argv[1]],{stdio:'ignore'});";
  const growing = (file) => (fs.existsSync(file) ? fs.statSync(file).size : 0);
  const hungTree = await execute(process.execPath, ['-e', spawnDescendant + 'setInterval(()=>{},1000)', heartbeat], { timeoutMs: 2000 });
  const size1 = growing(heartbeat);
  await pause(800);
  check('instrument: after a time limit, the descendants of the process are also ended',
    hungTree.timedOut === true && size1 > 0 && growing(heartbeat) === size1, `size ${size1} -> ${growing(heartbeat)}`);
  if (!WINDOWS) {
    const leftoverFile = path.join(temp, 'heartbeat leftover.txt');
    await execute(process.execPath, ['-e', spawnDescendant, leftoverFile], { timeoutMs: 20000 });
    const s1 = growing(leftoverFile);
    await pause(800);
    check('instrument (POSIX): descendants left behind by a process that exits normally are ended too', growing(leftoverFile) === s1, `size ${s1} -> ${growing(leftoverFile)}`);
  }
  const desc = await runDemo((digest) => digest, { fault: 'engine-descendant' });
  const hb = desc.sandbox && path.join(desc.sandbox, 'heartbeat.txt');
  const d1 = hb ? growing(hb) : 0;
  await pause(1000);
  check('demo: the descendants of a timed-out orchestrator are ended before the demo finishes',
    desc.code === 3 && /stopped at the time limit|exceeded/.test(desc.out) && d1 > 0 && growing(hb) === d1, `${why(desc)}\nheartbeat ${d1} -> ${hb ? growing(hb) : '-'}`);
  const descClean = await runDemo((digest) => digest, { fault: 'engine-descendant', args: ['--cleanup'] });
  await pause(1500);
  check('demo --cleanup: nothing is deleted before the tree ended, and nothing writes into the sandbox afterwards',
    descClean.code === 3 && /Sandbox deleted/.test(descClean.out) && descClean.leftovers.length === 0 &&
    Boolean(descClean.sandbox) && !fs.existsSync(descClean.sandbox), why(descClean));

  check('no real CLI was started in any run (decoy marker absent)', !fs.existsSync(marker));
} catch (error) {
  check('the test itself ran without an unexpected error', false, error?.stack ?? error);
} finally {
  await terminateAll();
  check('every process started by this test ended before its temporary folder was deleted', !unconfirmed);
  if (unconfirmed) console.error(`Temporary folder kept because processes may still use it: ${temp}`);
  else cleanTemp();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed${failed ? `, ${failed} FAILED` : ''}.`);
process.exit(failed ? 1 : 0);
