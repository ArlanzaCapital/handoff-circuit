# Contributing to HandoffCircuit

Thank you for helping make AI-assisted engineering easier to inspect and reproduce. Contributions in English or Spanish are welcome. Maintainer roadmap issues are normally written in Spanish; PR titles and commit messages preferably use English. Core adoption documentation is maintained in English and Spanish. Historical records and contractual packet/report keys are preserved. HandoffCircuit is a lightweight Node.js tool for coordinating coding agents; it is not an autonomous security boundary.

## Start with the problem

- Read the [README](README.md), [known limits](README.md#security-and-known-limits) and the [security and reliability roadmap](https://github.com/ArlanzaCapital/handoff-circuit/issues/2).
- Search [open issues](https://github.com/ArlanzaCapital/handoff-circuit/issues) before opening a new one. Documentation corrections, narrowly scoped defects and reproducible observations are good starting points.
- Discuss architectural changes, new dependencies, permissions, model integrations or release changes before implementing them. The [launch roadmap](https://github.com/ArlanzaCapital/handoff-circuit/issues/4) is not automatic approval to build everything on it.
- Report suspected vulnerabilities through the [security policy](SECURITY.md), not public bug reports.

## Prepare a focused change

1. Fork the repository or use an authorized feature branch; record the base commit and keep the change small.
2. Describe the objective, scope, exclusions and observable acceptance criteria. Separate documentation, functional changes and versioning where their validation differs.
3. Match the existing style. Avoid unnecessary runtime dependencies and broad refactors. Keep the Spanish packet keys and report formats compatible unless an explicitly agreed change requires otherwise.
4. Review the diff, including configuration, ignored files and any generated artifacts. Do not include private evidence, credentials, personal paths, full agent logs or proprietary code.
5. For a change to the script, run `node --check orquestar.mjs` and focused checks on trusted disposable fixtures. Record the actual commands and outcomes. The [Windows protocol](pruebas/PRUEBA-WINDOWS.md) uses real CLI calls and provider credits; read it before running anything. Do not execute untrusted code or relax permissions to get a passing result. A credential-free [simulated harness](pruebas/simulados/README.md) exists and runs in CI on Windows and Ubuntu; for changes to the [demo](demo/README.md), run `node demo/test.mjs`. Say what was not tested.
6. Open a PR using the template. Link the relevant issue, show evidence for each material claim and state residual limitations. If code or analysis was AI-assisted, disclose the relevant use and take responsibility for the result.

## Review and maintenance

The maintainers review scope, correctness, evidence, compatibility, security impact and ongoing maintenance cost. A favorable model verdict does not replace human judgment. Reviews can request corrections or decline changes with a reason; no merge or release is automatic.

For ordinary issues, the aim is a timely initial acknowledgement when maintainers are available, followed by triage and an agreed next step. This is a best-effort process, not a response-time guarantee. We prefer a small number of genuinely useful starter tasks to artificial contribution or star campaigns.

Contribute only material you have the right to share under the [MIT license](LICENSE). Follow the [code of conduct](CODE_OF_CONDUCT.md).

**En español:** puedes informar de errores o proponer mejoras en español. Delimita el cambio, conserva las evidencias necesarias y aporta una reproducción mínima saneada. No publiques expedientes privados ni credenciales. Si detectas una vulnerabilidad, sigue la [política de seguridad](SECURITY.md).
