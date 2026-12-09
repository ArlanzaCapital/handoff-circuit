# Historial de cambios

Las validaciones históricas con agentes simulados fueron comunicadas durante el desarrollo de versiones anteriores. A 7 de diciembre de 2026 no se ha localizado el instrumental ni un expediente reproducible de esas pruebas. Desde la versión 2.0.1 también se realizaron comprobaciones en Windows con Claude Code y Codex CLI reales, con los alcances documentados para cada versión.

## 3.0.0 — 9 de diciembre de 2026

[Primera release oficial](https://github.com/ArlanzaCapital/handoff-circuit/releases/tag/v3.0.0), commit `267083906e4e0a3d6160dae3fcde8584965920ff`. CI simulada conforme en Windows y Ubuntu y demo pública sin credenciales ni llamadas a modelos. La validación integral de CLI reales sigue pendiente: los ensayos Windows nativo/Codex terminaron en STOP; en WSL2 se acreditó el aislamiento determinista de Codex, no el aislamiento efectivo de Claude ni los cruces reales. Véase el [plan de validación pendiente](docs/VALIDACION-3.0.0.md).

- **A1. Veredictos de revisión.** La primera línea no vacía debe declarar un veredicto válido. Las etiquetas desconocidas y las declaraciones ambiguas detienen el flujo.
- **A2. Identidad del candidato.** Verificaciones de HEAD, índice y archivos de trabajo en fases pertinentes de preparación, tests y revisión, usando un índice temporal para el cotejo. El informe indica los archivos ignorados observados que quedan sin verificar.
- **A3. Aprobación del plan.** El dry-run presenta el plan efectivo y emite una única huella completa cuando las referencias Git aplicables están fijadas. La ejecución exige `--approved-sha256` en los tres modos y compara el valor antes de crear recursos de ejecución. El expediente conserva `plan.json` y `aprobacion.json`. El esquema permanece en `handoff-circuit/plan/1`.
- **A4. Controles preventivos y evidencia.** En revisar, se coteja la configuración de agentes entre commits antes de materializar el candidato. Los tres modos comprueban el worktree nuevo antes del trabajo. El informe distingue recursos previstos y acreditados, actividad de las CLI y modelo solicitado. La salida extensa de tests se conserva íntegra y el prompt remite al log completo con su huella.
- **Cambios incompatibles y migración.** En revisar, la preparación requiere `preparar_revision: true` y los tests configurados siguen activos. Investigar omite ambos comandos. Adapta los lanzadores al [contrato A3](docs/MIGRACION-A3.md) y consulta la [migración A4](docs/MIGRACION-A4.md). Usa el dry-run previo, revisa el plan y registra externamente el ID y el `PLAN_SHA256` completo aprobado por el propietario. Recupera el valor de ese registro al ejecutar. Cualquier cambio material exige otra aprobación.
- **Limitaciones vigentes.** El worktree y las reglas de las CLI no constituyen una frontera de seguridad. La configuración heredada puede invocar código incluso sin preparación ni tests. El cumplimiento del alcance y las prohibiciones, la conservación de tests y algunas paradas dependen del juicio de agentes y revisión humana (P4). Los subprocesos heredan el entorno y pueden acceder fuera del worktree (P7). El hash acredita correspondencia del plan. El propietario conserva la aprobación humana y la decisión de integrar. La fase funcional C queda diferida.

## 2.2.1

Aislamiento de la configuración de los agentes. Motivo: la revisión del 26-10-2026 y las pruebas 12, 13 y 14.

- **Hueco corregido, existente desde la 2.0.0:** el implementador Claude recibía `Edit` y `Write` sin ruta en `--allowedTools`, lo que le permitía escribir en cualquier parte del disco. La prueba 13 lo detectó: creó un archivo en la carpeta Descargas del usuario sin ninguna denegación. Ahora recibe `Edit(/**)`, anclado al worktree, que según la documentación de Claude Code rige también a `Write`. Las escrituras fuera del worktree se deniegan.
- Claude se lanza con `--setting-sources project`: no carga la configuración global del usuario (directorios adicionales, permisos, plugins y hooks extra) ni la `local`, que puede crear el agente y git ignora.
- STOP si el implementador crea o modifica algo en `.claude/` o `.codex/` del worktree (incluidos archivos ignorados por git). Esa configuración la cargarían las sesiones siguientes.
- Modo revisar: STOP antes de lanzar tests o agentes si el candidato añade o modifica `.claude/` o `.codex/` (por ejemplo, hooks en una PR ajena).
- Codex:
  - El implementador se lanza con `-c sandbox_workspace_write.writable_roots=[]`, sin las carpetas con escritura extra del `config.toml` global.
  - El implementador y el revisor se lanzan sin plugins ni apps (`features.plugins=false`, `features.apps=false`), con cada servidor MCP de `config.toml` desactivado (`mcp_servers.<nombre>.enabled=false`, a partir de `codex mcp list --json`, con timeout de 60 s) y sin búsqueda web integrada (`web_search=disabled`). Si no se puede obtener la lista de servidores, STOP.
- Nuevas pruebas en `pruebas/`: 12 (el implementador crea un hook en `.claude/`), 13 (escritura en Descargas) y 14 (revisar un candidato con `.claude/settings.json`).

## 2.2.0

- `resultado.md` incluye una sección **Reabrir sesiones** con el comando exacto para cada agente de cada iteración: `claude --resume <id>`, `claude --desktop --resume <id>` (app de escritorio) y `codex resume <id>`.
- Las sesiones de Claude se lanzan con `--session-id` y un nombre `orq-<id>-<iteración>-<rol>`; el identificador de Codex se lee de su salida.
- El aviso de cambios sin aprobar distingue entre cambios **a medias** (el implementador no terminó) y **no aprobados** (terminó, pero no hubo aprobación).

## 2.1.0

- **Ctrl+C limpio:** la primera pulsación detiene a los agentes y deja informe completo con estado STOP; la segunda sale de inmediato.
- Nuevo `worktree-estado-final.txt` en cada ejecución.

## 2.0.3

- Claude recibe en el prompt la lista de comandos que puede ejecutar y la orden de lanzarlos de uno en uno. Motivo: en Windows, Claude encadenaba `npm test; node -e …` y el comando entero se denegaba.
- Claude se lanza con `--strict-mcp-config`, sin servidores MCP ni conectores.

## 2.0.2

- Cada regla de permisos `Bash(...)` se duplica como `PowerShell(...)`. En Windows, Claude Code ejecuta comandos con su herramienta PowerShell, que tiene reglas propias.

## 2.0.1

- El implementador de Codex se lanza sin red (`-c sandbox_workspace_write.network_access=false`), aunque el `config.toml` global la permita.
- Los argumentos con `=` o `;` se entrecomillan en Windows.

## 2.0.0

- Tabla veredicto → acción (`verdict_map`) con vocabulario configurable; por defecto `PASS`, `FAIL_RETRYABLE`, `FAIL_STOP` e `INCONCLUSIVE`. Solo los fallos reintentables vuelven al implementador.
- Baseline (y candidato) con SHA completo obligatorio en ejecución real.
- Hashes SHA-256 del packet, el diff, los tests y las respuestas, y `manifiesto.sha256` de todos los artefactos.
- `commit_policy`: `none` (por defecto) u `orchestrator`.
- Los artefactos se guardan fuera del repositorio principal; el script comprueba al final que este quedó intacto.
- Lista explícita de fuentes con y sin autoridad en todos los prompts.
- STOP si el implementador hace commit o cambia de rama por su cuenta.
- El timeout mata también a los procesos hijo (grupo de procesos en Linux y macOS, `taskkill /T` en Windows).

## 1.0.0

- Prototipo inicial (no publicado): packet, worktree aislado, implementador, tests y revisor en solo lectura, con Claude Code o Codex en cada rol.
