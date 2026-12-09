#!/usr/bin/env node
// SIMULATED AGENT for the HandoffCircuit demo. It stands in for BOTH `claude` and `codex`.
// It is NOT a real agent: no model, no network, no credentials, no AI usage. It follows a fixed
// script so the demo behaves the same way every time.
//
// It only works when launched by demo/run.mjs (HC_DEMO_SIMULATOR=1 and HC_DEMO_ROOT set) and only
// writes inside the demo sandbox. Anything else exits with code 97.
//
// Script:
//   implementer, call 1 -> writes a first version of src/duration.js with a bug (tests will fail)
//   implementer, call 2 -> writes a corrected version
//   reviewer            -> answers "VEREDICTO: PASS" (scripted; nobody reads the diff)

import fs from 'node:fs';
import path from 'node:path';

const [engine, ...args] = process.argv.slice(2);
const root = process.env.HC_DEMO_ROOT;

function refuse(message) {
  console.error(`[SIMULATED AGENT] ${message}`);
  process.exit(97);
}

if (process.env.HC_DEMO_SIMULATOR !== '1' || !root) refuse('refusing to run outside demo/run.mjs.');
if (engine !== 'claude' && engine !== 'codex') refuse(`unexpected engine name: ${engine}`);
const rel = path.relative(fs.realpathSync(root), fs.realpathSync(process.cwd()));
if (rel.startsWith('..') || path.isAbsolute(rel)) refuse('working directory is outside the demo sandbox.');

const log = (entry) => fs.appendFileSync(path.join(root, 'simulator-calls.jsonl'),
  JSON.stringify({ engine, ...entry }) + '\n');

if (args.length === 1 && args[0] === '--version') {
  log({ kind: 'version' });
  console.log(`${engine} SIMULATED-DEMO 0.0.0`);
  process.exit(0);
}

// `codex mcp list --json` (the orchestrator asks Codex which MCP servers to disable).
if (engine === 'codex' && args.includes('mcp')) {
  log({ kind: 'mcp-list' });
  console.log('[]');
  process.exit(0);
}

// Work call: the orchestrator sends the prompt through stdin.
const prompt = fs.readFileSync(0, 'utf8');
const role = prompt.includes('Eres el IMPLEMENTADOR') ? 'implementador'
  : prompt.includes('Eres el REVISOR INDEPENDIENTE') ? 'revisor' : null;
if (!role) refuse('unrecognised role in the prompt.');

let answer;
if (role === 'implementador') {
  const counter = path.join(root, 'implementer-calls.txt');
  const call = (fs.existsSync(counter) ? Number(fs.readFileSync(counter, 'utf8')) : 0) + 1;
  fs.writeFileSync(counter, String(call));
  const minutes = call === 1
    ? 'minutes % 60' // bug: 5 -> "0:5" and 0 -> "0:0"
    : "String(minutes % 60).padStart(2, '0')";
  fs.writeFileSync(path.join(process.cwd(), 'src', 'duration.js'),
    '// Format a duration in minutes as H:MM (for example 450 -> "7:30").\n' +
    `export function format(minutes) {\n  return Math.floor(minutes / 60) + ':' + ${minutes};\n}\n`);
  answer = call === 1
    ? '[SIMULATED] First attempt written to src/duration.js. (Scripted: this version has a bug.)'
    : '[SIMULATED] Minutes are now zero-padded in src/duration.js. (Scripted fix.)';
  log({ kind: 'work', role, call });
} else {
  answer = 'VEREDICTO: PASS\n\nFindings: none.\n\n' +
    '[SIMULATED REVIEW] This verdict is scripted. No model read the diff.';
  log({ kind: 'work', role });
}

const out = args.indexOf('--output-last-message'); // Codex writes its answer to a file
if (out >= 0) fs.writeFileSync(args[out + 1], answer);
else process.stdout.write(answer);
process.exit(0);
