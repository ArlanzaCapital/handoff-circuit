# Security policy

## Scope and supported code

HandoffCircuit coordinates coding agents and records evidence. It is not an operating-system sandbox, an assurance of model correctness, or an authentication mechanism for human approval. Read the [known limits](README.md#security-and-known-limits) before use.

Use only trusted repositories (including both baseline and candidate), commands, inherited agent configuration and execution environments. A disposable trusted project is recommended for learning. Establish trust before the dry run, which invokes the selected CLIs for version diagnostics, and before authorizing work. Disabling preparation and tests does not prevent inherited hooks or other configuration from invoking candidate-controlled code. Potentially hostile code without effective external isolation is outside the supported profile. Do not expose sensitive data or credentials to an unsanitized environment. These are usage conditions, not an enforced isolation boundary. Agent instructions and human review govern scope, prohibitions, test preservation and some stop conditions. The script does not enforce them all mechanically. Agent and command subprocesses inherit the launcher environment and can have access beyond the worktree.

The project is under active development. Please identify the exact affected commit, the script version and relevant CLI versions. Version [3.0.0](https://github.com/ArlanzaCapital/handoff-circuit/releases/tag/v3.0.0) was released on 9 December 2026 with explicit operational limitations; real CLI end-to-end testing remains incomplete. The completed security and reliability work and accepted limitations are recorded in [#2](https://github.com/ArlanzaCapital/handoff-circuit/issues/2); deferred research is tracked in [#9](https://github.com/ArlanzaCapital/handoff-circuit/issues/9). No maintenance commitment for older revisions, security certification or fixed remediation SLA is asserted.

## Report a suspected vulnerability privately

Do not put sensitive vulnerability details, proof-of-concept payloads, private logs, credentials or exploitable instructions in a public issue or pull request.

Use [GitHub private vulnerability reporting](https://github.com/ArlanzaCapital/handoff-circuit/security/advisories) and choose **Report a vulnerability** if available. If this option is unavailable, request a private contact channel in a public issue without disclosing technical details, affected users or personal information. Wait for a private channel before sending the report.

A useful private report identifies:

- Affected revision and environment.
- Expected and observed behavior, including the actual impact.
- Minimal, sanitized reproduction on a disposable repository using data you are authorized to test.
- Relevant evidence and any known mitigation; distinguish observations from hypotheses.

Do not access other people's data, run destructive tests on shared systems, use real customer credentials or exceed your authorization. Do not send secrets even in a private report.

## Handling reports

The maintainers will assess reports as resources permit, coordinate validation and remediation, and agree on appropriate disclosure. We distinguish confirmed findings, unresolved hypotheses and known design limitations. We do not guarantee a response or resolution deadline or a paid bounty. Please allow reasonable time for coordinated disclosure.

**En español:** utiliza el canal privado de GitHub si está disponible. Si no lo está, solicita un canal privado sin publicar detalles. Identifica el commit, el entorno y el impacto; limita las pruebas a sistemas y datos autorizados.
