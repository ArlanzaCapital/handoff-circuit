<h1>
  <img src="assets/brand/handoffcircuit-dark.svg#gh-dark-mode-only" alt="HandoffCircuit" width="480">
  <img src="assets/brand/handoffcircuit-light.svg#gh-light-mode-only" alt="HandoffCircuit" width="480">
</h1>

**Let AI write the code. Keep the workflow deterministic.**

A lightweight, dependency-free Node.js orchestrator for Claude Code and Codex. Turn a structured execution packet into a workflow of implementation, testing, cross-review and verifiable evidence — without adding another AI to manage your agents.

You define the task. The agents do the work. The orchestrator applies explicit rules. You decide what gets merged.

[![License: MIT](https://img.shields.io/badge/license-MIT-334155)](LICENSE) [![Node.js](https://img.shields.io/badge/Node.js-18%2B-334155)](#requirements) [![Runtime dependencies](https://img.shields.io/badge/runtime_dependencies-0-334155)](#why-handoffcircuit)

**English** · [Español](README.es.md) · [Try the demo](#try-the-demo-no-accounts-no-ai-credits) · [Quick start](#quick-start) · [Limits](#security-and-known-limits)

Formerly **Orquestador Handoffs** (same project and history).

> **Release candidate: 3.0.0. Publication pending: no official release exists yet.** The CLI, packet keys and generated reports use Spanish. The SEC-ORQ-01 hardening is closed for this release, which does not mean the product has no risks or limits: read [Security and known limits](#security-and-known-limits). The [roadmap](https://github.com/ArlanzaCapital/handoff-circuit/issues/2) tracks what remains.

## Why HandoffCircuit?

Three pillars:

- **Human control:** nothing real runs until the owner approves the exact plan by its full `PLAN_SHA256`; a wrong digest is refused before any resource is created. `PASS` is not integration: the orchestrator never merges or pushes, and a person reads the diff, the tests and the review.
- **Cross-review between agents:** implementation and review are separate roles. Claude Code can implement and Codex can review, or vice versa, and the reviewer is read-only. A separate review is not proof of correctness.
- **Traceability through verifiable evidence:** the packet, plan, diffs, configured test output, agent responses and SHA-256 manifests are kept, so a person can check what happened. Hashes show integrity, not authenticity.

Also:

- **Deterministic workflow:** explicit rules govern when to continue, retry or stop. Model outputs themselves are not deterministic.
- **Zero external runtime dependencies:** a single Node.js script, using Git and your installed agent CLIs.

## How it works

```mermaid
flowchart TD
    P[Human-approved packet and configuration] --> W[Separate Git worktree]
    W --> S[Optional preparation]
    S --> I[Implementer: Claude Code or Codex]
    I --> T[Configured tests]
    T -->|Pass or not configured| R[Separate read-only review role]
    T -->|Failure| D{Fixed transition rules}
    R --> D
    D -->|Retry and iterations remain| I
    D -->|Finish or stop| E[Report, evidence and hashes]
    E --> H[Human inspects and decides]
```

The diagram simplifies the implementation mode; early stops and errors are omitted. It is a conceptual workflow, not a recording of an execution. Tests only run when configured. The worktree separates working copies; it is **not an operating-system sandbox**.

| Mode (packet value) | What it does |
| --- | --- |
| `implementar` | Create a candidate, run configured tests and request a review. Retry within the iteration limit when appropriate. |
| `revisar` | Review a specified candidate commit against a baseline, without an implementation loop. Configured tests run. Preparation requires `preparar_revision: true`. |
| `investigar` | Ask a read-only agent to investigate a baseline and produce a report. The orchestrator skips preparation and tests. |

## Try the demo (no accounts, no AI credits)

The simplest way to understand the product: no Claude or ChatGPT account and no AI credits.

```sh
git clone https://github.com/ArlanzaCapital/handoff-circuit.git
cd handoff-circuit
node demo/run.mjs
```

![HandoffCircuit demo, simulated: condensed rendering of a captured run](demo/demo.gif)

A guided, **simulated** run: a throw-away repository, fake `claude` and `codex` scripts, and the real orchestrator. It shows the packet, the dry run and its `PLAN_SHA256`, a rejected wrong digest, your explicit approval, a failing first attempt (no review), a fixed second attempt, the review and the evidence. It needs only Node.js 18+ and Git, uses no models or accounts, its own scripts make no network requests, and it does not modify your own repositories. It does not validate real Claude Code or Codex CLI behavior. [Details](demo/README.md) · `node demo/test.mjs` runs its automated check.

## Validation status

| Level | Status |
| --- | --- |
| Deterministic validation and CI | Accredited: the credential-free [simulated harness](pruebas/simulados/README.md) runs in CI on Windows and Ubuntu. |
| Simulated demo | Validated on Windows and on Ubuntu 26.04 LTS (WSL2), with Node.js 24.12.0. macOS not tested. See [demo/README.md](demo/README.md). |
| Full operational validation with the real Claude Code and Codex CLIs | Still pending. |

## Requirements

- Node.js 18 or later and Git for the orchestrator. The [simulated harness](pruebas/simulados/README.md) has a separate minimum of Node.js 18.14.0. Its Windows and Ubuntu CI jobs use Node.js 24.12.0.
- [Claude Code](https://code.claude.com) and/or [Codex CLI](https://developers.openai.com/codex), authenticated and available on your `PATH`. Cross-review between the two requires both.
- A trusted Git repository and explicitly reviewed preparation/test commands. Use a disposable project for your first run.

Historical real-CLI checks were performed on Windows with PowerShell, Claude Code 2.1.296 and Codex CLI 0.159.1. Compatibility with other versions, configurations and operating systems is not guaranteed. macOS and Linux are intended targets for the real CLIs, not a current full real-CLI compatibility certification (the simulated demo and harness do run on Ubuntu). Agent calls consume your own provider usage allowance; this project does not include free model access.

## Quick start

Start with a trusted, disposable checkout. **Do not run preparation, tests or agents over untrusted code or in an environment containing sensitive data you cannot expose.** Read [Security and known limits](#security-and-known-limits) first.

### 1. Get the script

Once 3.0.0 is published, obtain its full commit SHA from the official release in `ArlanzaCapital/handoff-circuit`. If the release names a tag, verify that it resolves to the same commit. **No release exists yet.** To evaluate the release candidate before then, clone the official repository, inspect the commit you intend to use, and use its full 40-character SHA (`git rev-parse HEAD`) as `$ReleaseCommit` below. Pin the official release commit instead once it is published. Use a tools directory outside the project you intend to use. Review and record the pinned commit. The orchestrator requires no `npm install`.

For example, from your tools directory in PowerShell:

```powershell
git clone --no-checkout https://github.com/ArlanzaCapital/handoff-circuit.git
$Tools = (Resolve-Path .\handoff-circuit).Path
$ReleaseCommit = '<full commit SHA from the official 3.0.0 release>'
if ($ReleaseCommit -notmatch '^[0-9a-f]{40}$') { throw 'Set the official commit SHA first.' }
git -C $Tools checkout --detach $ReleaseCommit
if ($LASTEXITCODE -ne 0) { throw 'Could not check out the pinned commit.' }
$InstalledCommit = git -C $Tools rev-parse HEAD
if ($LASTEXITCODE -ne 0 -or $InstalledCommit -ine $ReleaseCommit) { throw 'Commit mismatch.' }
$O = (Resolve-Path (Join-Path $Tools 'orquestar.mjs')).Path
```

Keep `orquestar.mjs` and its configuration under your control. Read the supplied `orquestador.config.json`: it contains example npm preparation and test commands, not safe universal defaults for every project.

### 2. Set the project configuration

Change to the root of your trusted project. Create a project-specific `orquestador.config.json`, or use an explicit `--config` file. For an existing Node project with a reviewed test suite, a small starting example is:

```json
{
  "comandoPreparacion": null,
  "comandoTests": "npm test",
  "maxIteracionesPorDefecto": 2
}
```

Only use `npm test` if the project actually has that command and you trust what it executes. Set `preparar_revision: true` in review packets that require configured preparation. Investigation skips both configured commands and records the omissions. Review the baseline's agent configuration and environment before using the investigator.

Configuration lookup: explicit `--config`, otherwise the project-root file, otherwise the file next to the script. If none exists, the built-in defaults apply. See the [example configuration](orquestador.config.json).

### 3. Define a small task

Create a unique packet from [plantilla-packet.md](plantilla-packet.md). From the root of your project:

```powershell
New-Item -ItemType Directory -Path .\handoffs\001
Copy-Item (Join-Path $Tools 'plantilla-packet.md') .\handoffs\001\packet.md
git rev-parse HEAD
```

Use the returned full 40-character commit SHA as `baseline`. Edit the packet's ID, roles, objective, allowed changes, success criteria and stop conditions for the actual project. Keep the task narrow. Use a fresh ID rather than overwriting a previous run.

A typical header (replace the placeholder with your actual SHA):

```yaml
---
id: 001
modo: implementar
baseline: PASTE_FULL_COMMIT_SHA
implementador: claude
revisor: codex
max_iteraciones: 2
commit_policy: none
---
```

The body must describe the real task, not just the header. For instance, constrain a small bug fix to a named function, preserve existing tests and require observable test results. The [full template](plantilla-packet.md) includes the required sections and examples of scope and stop conditions.

### 4. Preview, approve and run

```powershell
node $O .\handoffs\001\packet.md --config .\orquestador.config.json --dry-run
```

The dry run checks inputs, commit references, destinations and CLI availability (including version queries) without creating the run worktree or starting implementation/review/investigation tasks. It is not a security audit. It does not prove that the configured commands or agent setup are safe.

Review the plan JSON, commands, permissions, inherited configuration and external documents with authority. Record the ID and the full `PLAN_SHA256` approved by the owner. Keep that value as `$PlanAprobado`. Do not feed a freshly calculated digest into execution without human approval. Material changes require a fresh review and approval. Keep secrets out of commands because the preview and evidence include them.

A usable preview ends with a single PLAN_SHA256 line. If it reports diagnostic-only, pin the complete commit SHAs and repeat the dry run. On Windows, review the CLI argument restrictions before reusing an existing configuration. [A3 migration notes](docs/MIGRACION-A3.md).

Only after those checks, run the real task:

```powershell
node $O .\handoffs\001\packet.md --config .\orquestador.config.json --approved-sha256 $PlanAprobado
```

### 5. Inspect the result

Open `resultado.md` in the run directory printed by the orchestrator. Read the actual diff, test output and review; inspect the candidate and the original checkout before integrating anything. `PASS` is not authorization to merge.

For a guided disposable-repository check with real agent CLIs, read [pruebas/PRUEBA-WINDOWS.md](pruebas/PRUEBA-WINDOWS.md) (Spanish; review the setup commands before running). It consumes agent usage and is not the same as a credential-free synthetic demo.

## Execution packet reference

<details>
<summary>Packet keys, verdict map and exit codes</summary>

Use the literal packet keys shown below, the Spanish mode names and the `VEREDICTO:` review marker. The body may contain task instructions in the language appropriate for your project.

| Key | Meaning |
| --- | --- |
| `id` | Unique run identifier; also names `handoff/<id>` in implementation mode. |
| `modo` | `implementar`, `revisar`, `investigar`. |
| `baseline` | Full commit SHA for a real run. Mutable refs such as `HEAD` or `main` are accepted only in dry runs. |
| `candidato` | Full candidate commit SHA in review mode. |
| `preparar_revision` | Review mode only. Optional, defaults to `false`. Accepts one unquoted `true` or `false`. `true` opts in to the configured preparation command. Human approval is a separate procedure. |
| `implementador`, `revisor`, `investigador` | `claude` or `codex`, according to the mode. Different engines are a human choice; the same engine is reported as a non-cross-engine review in implementation mode. |
| `max_iteraciones` | Maximum implementation iterations (default 2 with the shipped configuration). |
| `commit_policy` | `none`: stage the candidate without a commit. `orchestrator`: the script creates commits in the handoff branch when changes are registered. Neither merges or pushes automatically. |
| `verdict_map` | Optional comma-separated `LABEL=pass`, `LABEL=retry`, `LABEL=stop` entries. A custom map must include at least one `pass` and one `stop` action. |

The usual body sections are `PROJECT`, `AUTHORITY`, `OBJECTIVE`, `SCOPE`, `OUT_OF_SCOPE`, `PROHIBITED`, `INPUTS`, `SUCCESS_CRITERIA`, `STOP_CONDITIONS` and `OUTPUT_REQUIRED`. Implementation and review require `OBJECTIVE`, `SCOPE`, `SUCCESS_CRITERIA` and `STOP_CONDITIONS`; investigation requires `OBJECTIVE` and `STOP_CONDITIONS`. Presence of a heading does not establish that its contents are correct or obeyed.

Default review map:

| Label | Action |
| --- | --- |
| `PASS` | `pass` |
| `FAIL_RETRYABLE` | `retry` |
| `FAIL_STOP` | `stop` |
| `INCONCLUSIVE` | `stop` |

The review prompt requests a first-line declaration such as `VEREDICTO: PASS`. Inspect the actual response; the reviewer judges the criteria and the script applies its transition map. A retry in review-only mode produces `FAIL`, not another implementation round. Unknown or missing recognized labels stop the flow. In implementation mode, failed configured tests return feedback to the implementer without review in that iteration; exhausting the iteration limit produces `FAIL`. A review-mode approval cannot override a failing configured test result.

| Exit code | Outcome |
| --- | --- |
| `0` | `PASS`, completed investigation (`TERMINADA`), or completed dry run. A diagnostic-only dry run has no approval digest. |
| `1` | `FAIL` |
| `2` | `STOP` during validation (including unknown or duplicate options) or the workflow |
| `3` | Internal or usage error |

</details>

## Evidence and human integration

By default, the script places the working copy and run artifacts alongside the project, in `<repo>-worktrees/<id>/` and `<repo>-orquestador-runs/<id>/`. The configured directories must be outside the main working directory. Worktree creation and candidate registration still change shared Git metadata.

<details>
<summary>Example evidence directory</summary>

Typical implementation artifacts (depending on mode and progress):

```text
packet.md                     # the input bytes used
log.md
resultado.md                  # outcome, reasons, identities, next steps
iter1-implementador.prompt.md # prompt sent to implementer
iter1-implementador.md        # implementer response
iter1-diff.patch
iter1-tests.txt               # if tests ran
iter1-revisor.prompt.md       # if review ran
iter1-revisor.md
worktree-estado-final.txt
plan.json
aprobacion.json
manifiesto.sha256
```

`resultado.md` records planned roles, CLI version checks, whether the orchestrator requested a model, initiated launches, confirmed CLI activity and whether the review used different engines. It marks effective models as unverified. On Windows, an initiated launch records the shell that invokes the CLI. The report records early STOPs once the run directory and log exist.

For test output above 20,000 UTF-16 code units, the reviewer prompt keeps the beginning and end and identifies the omitted middle. It gives the full log path and SHA-256 and directs the reviewer to read that log before deciding. The stored test log and its manifest entry contain the full recorded output. Actual access by Claude Code to a log outside its worktree has not been verified with a real CLI; the prompt tells the reviewer to return a stop verdict if required evidence is inaccessible.

Additional preparation, stderr, investigation and review-mode files may be present. Large diffs are saved but not inserted in full into the reviewer prompt above the configured limit (120,000 characters by default).

</details>

Compare the hash of a result file with its entry in the manifest:

```powershell
Get-FileHash .\resultado.md -Algorithm SHA256
```

Verify `plan.json` against the approved digest and `aprobacion.json` against the manifest. The script compares the digest before creating resources or querying engines in an effective run. Human approval remains external. CLI versions are runtime observations outside the preventive digest. The comparison does not establish the effective model, external binary identity or the entire environment. [A3 migration notes (Spanish)](docs/MIGRACION-A3.md).

The report provides suggested integration commands for an accepted implementation. Review them yourself. `commit_policy: none` still stages changes; `orchestrator` can create commits on the handoff branch. Only a human decides whether and how to integrate them. Preserve evidence before discarding a failed attempt.

## Security and known limits

**This is a workflow coordinator, not a sandbox or security boundary.** Use it only with trusted repositories, commands and an environment appropriate for the data exposed to agents and subprocesses.

- For a first run, use a trusted disposable project. For an external repository, inspect and establish trust in both baseline and candidate, agent configuration, referenced code, commands and the environment before the dry run and before authorizing a work session. The dry run invokes the selected CLIs for version diagnostics. Disabling preparation and tests reduces exposure but does not establish trust: inherited hooks and other configuration can still invoke candidate-controlled code. Potentially hostile code without effective external isolation is outside the supported profile; do not expose sensitive data or credentials to an unsanitized execution environment. This policy is procedural, not an enforced sandbox.

- Preparation and configured tests execute locally with the launching user's permissions. The agent subprocesses, preparation and tests inherit the process environment, which may contain credentials. Preparation and tests may read/write beyond the worktree or use the network. Agent-tool restrictions do not constrain these commands.
- In review, inspect configured tests and any preparation enabled in the packet before authorizing execution. Investigation removes these two command launches. The investigator still uses the CLI's read-only role restrictions. Those restrictions depend on the platform and configuration.
- The script requests role-specific permissions from the CLIs, restricts agent integrations and checks certain Git/configuration conditions. Their actual enforcement depends on the CLI, configuration and platform. Claude's Windows tool rules are not an OS sandbox. Agent reads can extend beyond the worktree; Codex can retain access to temporary directories. Do not assume filesystem, network or credential isolation.
- Instructions about scope, prohibited changes, test preservation and stop conditions require agent compliance and human scrutiny. The script does not mechanically enforce every instruction. Review changes to tests, `CLAUDE.md` and `AGENTS.md` yourself.
- The main checkout is checked at the end and discrepancies are reported; this is not prevention. The original packet changing during a run is reported in `resultado.md`; the script uses the bytes read at startup. Using the same engine is recorded in the console and in `resultado.md`. It does not trigger STOP.
- A successful verdict is not a security audit, proof of complete candidate integrity or guarantee that the model's judgment is correct. Always inspect the exact candidate and supporting evidence.
- Every working agent call starts a new session. Iterations consume provider usage. Timeouts and interruption handling attempt to stop active processes; do not assume all possible descendants are terminated or a report is always produced after an abrupt exit.

<details>
<summary>Technical controls and configuration notes</summary>

| Type | Interpretation |
| --- | --- |
| E — Structural | Script or CLI permission mechanisms, within their actual scope. |
| E (reports) — Informational | Detection/reporting, not prevention. |
| M — Model-dependent | Prompt instructions or reviewer judgment. |
| H — Human procedure | The operator performs and verifies the step. |
| P — Version workaround | A compatibility-specific measure. |

- **Claude:** `dontAsk` with an explicit allowlist; `Edit(/**)` for the implementer, extra implementer commands from configuration, no Edit/Write for review and investigation. Bash tool rules are mirrored to PowerShell. The script requests `--strict-mcp-config` and `--setting-sources project`, excluding user/local settings sources from these calls. Project configuration is still relevant. The model is selected via `claude.modelo` if specified.
- **Codex:** `workspace-write` for implementation with network access disabled and no extra writable roots requested; `read-only` for review/investigation. Plugin/app features and web search are disabled by arguments. The script queries `codex mcp list --json` and requests disabling enabled MCP servers; inability to obtain the list stops the call. Configure `codex.modelo` if necessary.
- **Git/config checks:** review mode compares the two commits for additions, removals and other changes under `.claude/` and `.codex/` before checking out the candidate. All modes check the newly created worktree before preparation, tests or a working agent. The existing later identity checks remain in place. Agent configuration roots are matched case-insensitively on every platform, including case-sensitive filesystems. Inherited hooks, skills and commands can call files the candidate can change. Trusting the baseline configuration alone is insufficient when it executes candidate-controlled code. Configured tests can also execute candidate code with preparation disabled. See the [migration note](docs/MIGRACION-A4.md).
- **Evidence and decisions:** configured tests run through the script; the recorded output is evidence of that command, not proof of a trustworthy test suite. Iteration limits, timeouts and transition rules are structural; classification of findings and compliance with scope remain model-dependent. Worktree separation is structural, while the final main-checkout check is informational. Approval and choosing independent engines are human procedures.
- **Windows:** do not change global Claude/Codex settings, permission rules, execution policy or sandbox mode merely to make a run pass. Consult the documentation for your exact installed CLI version. Respect the platform's approval prompts. Keep the allowed commands narrow and execute them separately.


**Control register (rationale and maintenance policy)**

| Control | Type | Rationale | Maintenance |
| --- | --- | --- | --- |
| Owner approval | H | Record the ID and full PLAN_SHA256 externally. | Review the plan. |
| Plan correspondence | E | Compare PLAN_SHA256 before creating resources or starting work. | Verify plan.json. |
| Separate worktree | E | Separate working copies and branches, not a security boundary. | Keep. |
| Final main-checkout check | E (reports) | Report discrepancies, not prevent them. | Keep. |
| Claude role tool permissions and `Edit(/**)` | E | Limit permitted tool actions; a broader edit rule was rejected in historical checks. | Keep. |
| Agent configuration restrictions | E | Limit inherited settings and detect specified configuration changes at the implemented phases. | Keep. |
| HEAD-change check and Git operation restrictions | E | Keep candidate registration and integration under the intended workflow. | Keep. |
| Separate read-only review role | E | Review the packet, diff and tests with role-specific restrictions. | Keep. |
| Claude ↔ Codex cross-review | H | Choosing different engines can reduce shared blind spots. | Retain; evaluate incremental value with real usage. |
| Configured tests run by script | E | Record command output independently of the implementer's account. | Keep. |
| Verdict-to-action table and iteration bound | E | Apply explicit transitions and bound loops. | Keep; tune the bound with usage data. |
| Review verdict content | M | The model assesses success criteria; the script maps the extracted label to an action. | Keep. |
| Scope, prohibitions, stop conditions and authority instructions | M | Prompts and reviewer judgment do not enforce every restriction. | Keep; structural enforcement is separate work. |
| Full commit SHAs, hashes and manifest | E | Identify inputs and check stored evidence integrity; not authenticity. | Keep. |
| Timeout and interruption handling | E | Attempt to stop hung processes. | Keep. |
| Codex workspace/network and integration flags; Claude MCP and settings flags | E | Limit role permissions and unnecessary integrations; effective scope depends on CLI. | Keep. |
| Bash → PowerShell tool-rule mirroring | P | Windows uses PowerShell tool rules. | Only after a relevant CLI change and focused check. |
| One command at a time | P/M | Avoid historically denied chained commands. | Only after checking CLI rule behavior. |
| Windows quoting for `=` and `;` | P | Historical command-line compatibility. | Keep. |

</details>

## Interrupt and inspect sessions

Press Ctrl+C once to request an orderly interruption. Inspect the terminal, surviving processes and available evidence before continuing. A second Ctrl+C requests an immediate exit; an incomplete report is possible.

`resultado.md` records reopening commands when session identifiers are available, for example:

```text
claude --resume <id>
claude --desktop --resume <id>
codex resume <id>
```

Run the relevant command from the recorded worktree, using a compatible installed CLI. Desktop resume is version-dependent (historically documented for Claude Code 2.1.285 or later). A reopened session has your normal permissions, not necessarily the restrictions of the orchestrated call. Enter an appropriate read-only/planning mode before interacting if you intend only to inspect it.

## Project status and contributing

- [Spanish guide](docs/GUIA.md) — detailed concepts and examples. Read it alongside the security and known limits above.
- [Windows real-CLI checks](pruebas/PRUEBA-WINDOWS.md) — manual checks, not continuous integration.
- [Changelog](CHANGELOG.md) — code history; consult the scope of the recorded validations.
- [Security and reliability roadmap](https://github.com/ArlanzaCapital/handoff-circuit/issues/2).
- [Simulated harness](pruebas/simulados/README.md) and its [Windows and Linux CI workflow](.github/workflows/simulated-harness.yml).
- [Open-source launch roadmap](https://github.com/ArlanzaCapital/handoff-circuit/issues/4).
- [Contributing](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md).
- [Security policy and private disclosure](SECURITY.md).

Feedback and contributions are welcome. For ordinary bugs, include the orchestrator revision, OS, Node/Git and agent CLI versions, expected vs. actual behavior and a minimal sanitized reproduction. Never attach credentials, private packets, prompts, diffs or raw execution folders. Do not post sensitive vulnerability details in a public issue; follow the [security policy](SECURITY.md).

If this approach helps you, consider starring the repository so you can find it again.

## License

[MIT](LICENSE).
