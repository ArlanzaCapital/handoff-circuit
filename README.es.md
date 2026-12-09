<h1>
  <img src="assets/brand/handoffcircuit-dark.svg#gh-dark-mode-only" alt="HandoffCircuit" width="480">
  <img src="assets/brand/handoffcircuit-light.svg#gh-light-mode-only" alt="HandoffCircuit" width="480">
</h1>

**Deja que la IA escriba el código. Mantén el flujo determinista.**

Un orquestador ligero para Claude Code y Codex, escrito en Node.js y sin dependencias externas de ejecución. Convierte un encargo estructurado (*execution packet*) en un flujo de implementación, pruebas, revisión cruzada y evidencias verificables, sin añadir otra IA que coordine a los agentes.

Tú defines la tarea. Los agentes trabajan. El orquestador aplica reglas explícitas. Tú decides qué se integra.

[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-334155)](LICENSE) [![Node.js](https://img.shields.io/badge/Node.js-18%2B-334155)](#requisitos) [![Dependencias de ejecución](https://img.shields.io/badge/dependencias_de_ejecucion-0-334155)](#por-qué-handoffcircuit)

[English](README.md) · **Español** · [Prueba la demo](#prueba-la-demo-sin-cuentas-ni-créditos-de-ia) · [Inicio rápido](#inicio-rápido) · [Limitaciones](#seguridad-y-limitaciones-conocidas)

Anteriormente **Orquestador Handoffs** (mismo proyecto e historial).

> **Candidato a publicación: 3.0.0. Publicación pendiente: todavía no existe ninguna publicación oficial.** La CLI, las claves del packet y los informes generados utilizan el español. El endurecimiento SEC-ORQ-01 está cerrado para esta versión, lo que no significa que el producto carezca de riesgos o límites: lee [Seguridad y limitaciones conocidas](#seguridad-y-limitaciones-conocidas). La [hoja de ruta](https://github.com/ArlanzaCapital/handoff-circuit/issues/2) recoge lo que queda.

## Por qué HandoffCircuit

Tres pilares:

- **Control humano:** nada real se ejecuta hasta que el propietario aprueba el plan exacto mediante su `PLAN_SHA256` completo; una huella incorrecta se rechaza antes de crear ningún recurso. `PASS` no es integración: el orquestador nunca hace merge ni push, y una persona lee el diff, los tests y la revisión.
- **Revisión cruzada entre agentes:** implementación y revisión son roles separados. Claude Code puede implementar y Codex revisar, o al revés, y el revisor es de solo lectura. Una revisión separada no demuestra por sí sola la corrección.
- **Trazabilidad mediante evidencias verificables:** se conservan el packet, el plan, los diffs, la salida de las pruebas configuradas, las respuestas de los agentes y los manifiestos SHA-256, para que una persona pueda comprobar lo ocurrido. Las huellas acreditan integridad, no autenticidad.

Además:

- **Flujo determinista:** reglas explícitas deciden cuándo continuar, reintentar o parar. Las respuestas de los modelos no son necesariamente deterministas.
- **Sin dependencias externas de ejecución:** un único script de Node.js que utiliza Git y las CLI instaladas.

## Cómo funciona

```mermaid
flowchart TD
    P[Packet y configuración aprobados por el humano] --> W[Worktree Git separado]
    W --> S[Preparación opcional]
    S --> I[Implementador: Claude Code o Codex]
    I --> T[Pruebas configuradas]
    T -->|Correctas o no configuradas| R[Rol de revisión separado y de solo lectura]
    T -->|Fallo| D{Reglas fijas de transición}
    R --> D
    D -->|Reintento e iteraciones disponibles| I
    D -->|Terminar o parar| E[Informe, evidencias y hashes]
    E --> H[El humano examina y decide]
```

El diagrama simplifica el modo implementar; omite paradas anticipadas y errores. Es un esquema conceptual, no la grabación de una ejecución. Los tests solo se ejecutan si están configurados. El worktree separa copias de trabajo; **no es un sandbox del sistema operativo**.

| Modo (valor del packet) | Función |
| --- | --- |
| `implementar` | Crear un candidato, ejecutar los tests configurados y solicitar revisión. Reintentar cuando proceda, dentro del límite de iteraciones. |
| `revisar` | Revisar un commit candidato frente a un baseline, sin bucle de implementación. Ejecuta los tests configurados. La preparación requiere `preparar_revision: true`. |
| `investigar` | Pedir a un agente de solo lectura que investigue un baseline y emita un informe. El orquestador omite la preparación y los tests. |

## Prueba la demo (sin cuentas ni créditos de IA)

La forma más sencilla de entender el producto: sin cuenta de Claude ni de ChatGPT y sin créditos de IA.

```sh
git clone https://github.com/ArlanzaCapital/handoff-circuit.git
cd handoff-circuit
node demo/run.mjs
```

![Demo de HandoffCircuit, simulada: reproducción condensada de una ejecución capturada](demo/demo.gif)

Una ejecución guiada y **simulada**: un repositorio desechable, scripts falsos de `claude` y `codex` y el orquestador real. Muestra el packet, el dry-run y su `PLAN_SHA256`, el rechazo de una huella incorrecta, tu aprobación explícita, un primer intento con tests fallidos (sin revisión), un segundo intento corregido, la revisión y las evidencias. Solo necesita Node.js 18+ y Git, no usa modelos ni cuentas, sus propios scripts no hacen peticiones de red y no modifica tus repositorios. No valida el comportamiento de Claude Code ni de Codex CLI reales. [Detalles](demo/README.es.md) · `node demo/test.mjs` ejecuta su comprobación automática.

## Estado de la validación

| Nivel | Estado |
| --- | --- |
| Validación determinista y CI | Acreditadas: el [harness simulado](pruebas/simulados/README.md), sin credenciales, se ejecuta en CI en Windows y Ubuntu. |
| Demo simulada | Validada en Windows y en Ubuntu 26.04 LTS (WSL2), con Node.js 24.12.0. macOS no probado. Consulta [demo/README.es.md](demo/README.es.md). |
| Validación operativa integral con las CLI reales de Claude Code y Codex | Todavía pendiente. |

## Requisitos

- Node.js 18 o posterior y Git para el orquestador. El [harness simulado](pruebas/simulados/README.md) requiere Node.js 18.14.0 como mínimo. Sus trabajos de CI en Windows y Ubuntu usan Node.js 24.12.0.
- [Claude Code](https://code.claude.com) y/o [Codex CLI](https://developers.openai.com/codex), con sesión iniciada y disponibles en el `PATH`. La revisión cruzada entre ambos requiere los dos.
- Un repositorio Git de confianza y comandos de preparación/tests revisados expresamente. Utiliza un proyecto desechable para la primera ejecución.

Las comprobaciones históricas con CLI reales se realizaron en Windows con PowerShell, Claude Code 2.1.296 y Codex CLI 0.159.1. No se garantiza la compatibilidad con otras versiones, configuraciones o sistemas operativos. macOS y Linux son plataformas previstas para las CLI reales, no una certificación completa vigente con CLI reales (la demo simulada y el harness sí se ejecutan en Ubuntu). Las llamadas a agentes consumen tu propio cupo del proveedor; el proyecto no proporciona acceso gratuito a los modelos.

## Inicio rápido

Empieza en una copia de confianza y desechable. **No ejecutes preparación, tests ni agentes sobre código que no sea de confianza o en un entorno con datos sensibles que no puedas exponer.** Lee primero [Seguridad y limitaciones conocidas](#seguridad-y-limitaciones-conocidas).

### 1. Obtén el script

Cuando se publique 3.0.0, obtén el SHA completo del commit en la publicación oficial de `ArlanzaCapital/handoff-circuit`. Si la publicación indica una etiqueta, verifica que resuelva al mismo commit. **Todavía no existe ninguna publicación.** Para evaluar el candidato antes, clona el repositorio oficial, inspecciona el commit que vayas a usar y emplea su SHA completo de 40 caracteres (`git rev-parse HEAD`) como `$ReleaseCommit` en el ejemplo. Fija el commit de la publicación oficial cuando exista. Usa una carpeta de herramientas externa al proyecto donde quieras usarlo. Revisa y registra el commit fijado. El orquestador no necesita `npm install`.

Por ejemplo, desde tu carpeta de herramientas en PowerShell:

```powershell
git clone --no-checkout https://github.com/ArlanzaCapital/handoff-circuit.git
$Tools = (Resolve-Path .\handoff-circuit).Path
$ReleaseCommit = '<SHA completo del commit de la publicación oficial 3.0.0>'
if ($ReleaseCommit -notmatch '^[0-9a-f]{40}$') { throw 'Indica primero el SHA oficial.' }
git -C $Tools checkout --detach $ReleaseCommit
if ($LASTEXITCODE -ne 0) { throw 'No se pudo materializar el commit fijado.' }
$InstalledCommit = git -C $Tools rev-parse HEAD
if ($LASTEXITCODE -ne 0 -or $InstalledCommit -ine $ReleaseCommit) { throw 'El commit no coincide.' }
$O = (Resolve-Path (Join-Path $Tools 'orquestar.mjs')).Path
```

Mantén `orquestar.mjs` y su configuración bajo tu control. Lee el `orquestador.config.json` incluido: contiene comandos npm de ejemplo, no valores universales seguros para cualquier proyecto.

### 2. Configura el proyecto

Sitúate en la raíz de tu proyecto de confianza. Crea su `orquestador.config.json` o utiliza un archivo explícito con `--config`. Para un proyecto Node que ya tenga una batería de tests revisada, este es un punto de partida:

```json
{
  "comandoPreparacion": null,
  "comandoTests": "npm test",
  "maxIteracionesPorDefecto": 2
}
```

Usa `npm test` únicamente si el proyecto dispone del comando y confías en lo que ejecuta. Si un packet de revisión necesita la preparación configurada, declara `preparar_revision: true`. Investigar omite ambos comandos configurados y registra su omisión. Revisa la configuración de agentes del baseline y el entorno antes de usar el investigador.

Prioridad de configuración: `--config` explícito; en su ausencia, archivo en la raíz del proyecto; después, archivo junto al script. Si ninguno existe, se usan los valores internos por defecto. Consulta la [configuración de ejemplo](orquestador.config.json).

### 3. Define una tarea pequeña

Crea un packet único a partir de [plantilla-packet.md](plantilla-packet.md). Desde la raíz de tu proyecto:

```powershell
New-Item -ItemType Directory -Path .\handoffs\001
Copy-Item (Join-Path $Tools 'plantilla-packet.md') .\handoffs\001\packet.md
git rev-parse HEAD
```

Utiliza el SHA completo de 40 caracteres obtenido como `baseline`. Edita el ID, los roles, el objetivo, los cambios autorizados, los criterios de éxito y las condiciones de parada para el proyecto real. Delimita bien el trabajo. Utiliza un ID nuevo en lugar de sobrescribir una ejecución anterior.

Cabecera típica (sustituye el marcador por tu SHA real):

```yaml
---
id: 001
modo: implementar
baseline: PEGAR_SHA_COMPLETO
implementador: claude
revisor: codex
max_iteraciones: 2
commit_policy: none
---
```

El cuerpo debe describir la tarea real, no basta la cabecera. Por ejemplo, limita la corrección de un pequeño defecto a una función identificada, conserva los tests existentes y exige resultados observables. La [plantilla completa](plantilla-packet.md) recoge las secciones obligatorias y ejemplos de alcance y condiciones de parada.

### 4. Previsualiza, aprueba y ejecuta

```powershell
node $O .\handoffs\001\packet.md --config .\orquestador.config.json --dry-run
```

El dry-run comprueba entradas, referencias a commits, destinos y disponibilidad de las CLI (incluidas consultas de versión), sin crear el worktree de la ejecución ni iniciar tareas de implementación/revisión/investigación. No es una auditoría de seguridad ni demuestra que los comandos o la configuración de agentes sean seguros.

Revisa el JSON del plan, los comandos, permisos, configuración heredada y documentos externos con autoridad. Registra el ID y el valor completo de `PLAN_SHA256` que aprueba el propietario. Conserva ese valor como `$PlanAprobado`. No alimentes la ejecución con una huella recién calculada sin aprobación humana. Cada cambio material requiere otra revisión y aprobación. Evita secretos en los comandos, que aparecen en la vista previa y el expediente.

La vista aprobable termina con una sola línea PLAN_SHA256. Si indica solo diagnóstico, fija los SHA completos y repite el dry-run. En Windows, revisa las restricciones de argumentos de CLI antes de reutilizar configuraciones. [Migración A3](docs/MIGRACION-A3.md).

Solo después de esas comprobaciones, ejecuta el encargo real:

```powershell
node $O .\handoffs\001\packet.md --config .\orquestador.config.json --approved-sha256 $PlanAprobado
```

### 5. Examina el resultado

Abre `resultado.md` en la carpeta de ejecución indicada por el orquestador. Lee el diff real, los resultados de tests y la revisión; inspecciona el candidato y la copia principal antes de integrar nada. `PASS` no equivale a autorización de merge.

Para una comprobación guiada en un repositorio desechable con CLI reales, consulta [pruebas/PRUEBA-WINDOWS.md](pruebas/PRUEBA-WINDOWS.md) (revisa los comandos de preparación antes de ejecutarlos). Consume cupo de agentes y no equivale a una demo sintética sin credenciales.

## Referencia del packet

<details>
<summary>Claves, mapa de veredictos y códigos de salida</summary>

Utiliza las claves literales del packet que aparecen abajo, los nombres de modos en español y el marcador de revisión `VEREDICTO:`. Las instrucciones del cuerpo pueden estar en el idioma apropiado para tu proyecto.

| Clave | Significado |
| --- | --- |
| `id` | Identificador único; también da nombre a `handoff/<id>` en implementar. |
| `modo` | `implementar`, `revisar`, `investigar`. |
| `baseline` | SHA completo en ejecución real. Las referencias mutables como `HEAD` o `main` solo se admiten en dry-run. |
| `candidato` | SHA completo del commit candidato en revisar. |
| `preparar_revision` | Solo en `revisar`. Opcional, por defecto `false`. Admite una sola aparición de `true` o `false` sin comillas. `true` habilita el comando de preparación configurado. La aprobación humana sigue su propio procedimiento. |
| `implementador`, `revisor`, `investigador` | `claude` o `codex`, según el modo. Usar motores distintos es una decisión humana; en implementar se registra el uso del mismo motor como revisión no cruzada. |
| `max_iteraciones` | Máximo de iteraciones de implementación (2 por defecto en la configuración incluida). |
| `commit_policy` | `none`: prepara el candidato en el índice sin commit. `orchestrator`: el script crea commits en la rama del handoff al registrar cambios. Ninguna política integra ni hace push automáticamente. |
| `verdict_map` | Entradas opcionales separadas por comas: `ETIQUETA=pass`, `ETIQUETA=retry`, `ETIQUETA=stop`. El mapa propio debe incluir al menos una acción `pass` y una `stop`. |

Las secciones habituales del cuerpo son `PROJECT`, `AUTHORITY`, `OBJECTIVE`, `SCOPE`, `OUT_OF_SCOPE`, `PROHIBITED`, `INPUTS`, `SUCCESS_CRITERIA`, `STOP_CONDITIONS` y `OUTPUT_REQUIRED`. Implementar y revisar exigen `OBJECTIVE`, `SCOPE`, `SUCCESS_CRITERIA` y `STOP_CONDITIONS`; investigar exige `OBJECTIVE` y `STOP_CONDITIONS`. La presencia de una sección no demuestra que su contenido sea correcto o se respete.

Mapa de veredictos por defecto:

| Etiqueta | Acción |
| --- | --- |
| `PASS` | `pass` |
| `FAIL_RETRYABLE` | `retry` |
| `FAIL_STOP` | `stop` |
| `INCONCLUSIVE` | `stop` |

El prompt de revisión pide una declaración en primera línea como `VEREDICTO: PASS`. Examina la respuesta real; el revisor juzga los criterios y el script aplica su mapa de transiciones. Un reintento en modo revisar produce `FAIL`, no otra ronda de implementación. Una etiqueta no reconocida o ausente detiene el flujo. En implementar, los tests configurados que fallen devuelven feedback al implementador sin revisión en esa iteración; agotar el límite produce `FAIL`. En revisar, la aprobación no puede prevalecer sobre unos tests configurados fallidos.

| Código de salida | Resultado |
| --- | --- |
| `0` | `PASS`, investigación completada (`TERMINADA`) o dry-run completado. Un dry-run solo diagnóstico carece de huella aprobable. |
| `1` | `FAIL` |
| `2` | `STOP` de validación (incluidas opciones desconocidas o duplicadas) o del flujo |
| `3` | Error interno o de uso |

</details>

## Evidencias e integración humana

Por defecto, el script sitúa la copia de trabajo y los resultados junto al proyecto, en `<repo>-worktrees/<id>/` y `<repo>-orquestador-runs/<id>/`. Las carpetas configuradas deben estar fuera del directorio de trabajo principal. Crear worktrees y registrar candidatos sí modifica metadatos Git compartidos.

<details>
<summary>Ejemplo de carpeta de evidencias</summary>

Artefactos habituales de implementar (según el modo y el progreso):

```text
packet.md                     # bytes de entrada utilizados
log.md
resultado.md                  # resultado, motivos, identidades, siguiente paso
iter1-implementador.prompt.md # prompt enviado al implementador
iter1-implementador.md        # respuesta del implementador
iter1-diff.patch
iter1-tests.txt               # si se ejecutaron tests
iter1-revisor.prompt.md       # si hubo revisión
iter1-revisor.md
worktree-estado-final.txt
plan.json
aprobacion.json
manifiesto.sha256
```

`resultado.md` registra roles previstos, consultas de versión de las CLI, si el orquestador solicitó un modelo, lanzamientos iniciados, actividad confirmada de la CLI y si la revisión fue cruzada. El modelo efectivo figura sin evidencia. En Windows, un lanzamiento iniciado registra el arranque del intérprete que invoca la CLI. El informe cubre los STOP anticipados desde que existen la carpeta de ejecución y el log.

Con más de 20.000 unidades UTF-16 de salida de tests, el prompt conserva el principio y el final e indica el tramo central omitido. Incluye la ruta y el SHA-256 del log completo y pide al revisor que lo lea antes de decidir. El log y su entrada en el manifiesto se conservan íntegros. El acceso efectivo de Claude Code a un log fuera de su worktree no se ha verificado con una CLI real; el prompt indica al revisor que emita un veredicto de parada si no puede leer evidencia necesaria.

Pueden existir otros archivos de preparación, stderr, investigación y revisión. Los diffs grandes se conservan, pero no se insertan íntegros en el prompt del revisor por encima del límite configurado (120.000 caracteres por defecto).

</details>

Compara la huella de un resultado con su entrada en el manifiesto:

```powershell
Get-FileHash .\resultado.md -Algorithm SHA256
```

Verifica `plan.json` contra la huella aprobada y `aprobacion.json` contra el manifiesto. El script compara la huella antes de crear recursos o consultar motores en ejecución efectiva. La aprobación humana sigue siendo externa. Las versiones CLI se observan al consultar los motores y quedan fuera de la huella preventiva. La comparación tampoco identifica el modelo efectivo, los binarios externos ni el entorno completo. [Migración A3](docs/MIGRACION-A3.md).

El informe propone comandos de integración cuando se acepta una implementación. Revísalos tú. `commit_policy: none` prepara cambios en el índice; `orchestrator` puede crear commits en la rama del handoff. Solo una persona decide si y cómo integrarlos. Conserva evidencias antes de descartar un intento fallido.

## Seguridad y limitaciones conocidas

**Es un coordinador de flujo de trabajo, no un sandbox ni una frontera de seguridad.** Utilízalo únicamente con repositorios, comandos y un entorno de confianza, adecuados para los datos expuestos a agentes y subprocesos.

- Para una primera ejecución, utiliza un proyecto desechable de confianza. Para un repositorio externo, inspecciona y establece la confianza del baseline y el candidato, la configuración de agentes, el código que esta invoca, los comandos y el entorno antes del dry-run y antes de autorizar una sesión de trabajo. El dry-run invoca las CLI seleccionadas para consultar sus versiones. Desactivar preparación y tests reduce la exposición, pero no establece confianza: los hooks y demás configuración heredada pueden seguir invocando código controlado por el candidato. El código potencialmente hostil sin aislamiento externo efectivo queda fuera del perfil soportado; no expongas credenciales ni datos sensibles a un entorno de ejecución no saneado. Esta política es procedimental, no un sandbox impuesto por el script.

- La preparación y los tests configurados se ejecutan localmente con los permisos de quien lanza el script. Los subprocesos de agentes, la preparación y los tests heredan el entorno del proceso, que puede contener credenciales. La preparación y los tests pueden leer/escribir fuera del worktree o utilizar la red. Los permisos de las herramientas del agente no limitan estos comandos.
- En revisar, inspecciona los tests configurados y cualquier preparación habilitada en el packet antes de autorizar la ejecución. Investigar omite ambos comandos y aplica las restricciones de solo lectura de la CLI. Su aplicación depende de la plataforma y de la configuración.
- El script solicita permisos por rol a las CLI, restringe integraciones de agentes y comprueba ciertas condiciones Git y de configuración. Su aplicación efectiva depende de la CLI, la configuración y la plataforma. Las reglas de herramientas de Claude en Windows no son un sandbox del sistema operativo. Las lecturas de los agentes pueden exceder el worktree; Codex puede conservar acceso a directorios temporales. No presupongas aislamiento del sistema de archivos, red o credenciales.
- Las instrucciones de alcance, prohibiciones, conservación de tests y condiciones de parada requieren obediencia de los agentes y examen humano. El script no impone mecánicamente todas las instrucciones. Revisa tú los cambios en tests, `CLAUDE.md` y `AGENTS.md`.
- La copia principal se comprueba al final y las discrepancias se informan; no es prevención. Los cambios del packet original durante la ejecución se informan en `resultado.md`; el script utiliza los bytes leídos al arrancar. Usar el mismo motor queda registrado en consola y en `resultado.md` y no provoca STOP.
- Un veredicto favorable no constituye una auditoría de seguridad, una prueba de integridad completa del candidato ni una garantía de que el juicio del modelo sea correcto. Examina siempre el candidato exacto y sus evidencias.
- Cada llamada de trabajo a un agente inicia una sesión nueva. Las iteraciones consumen cupo del proveedor. Los timeouts y el mecanismo de interrupción intentan detener los procesos activos; no presupongas el cierre de todos los posibles descendientes ni que un cierre abrupto siempre deje informe.

<details>
<summary>Controles técnicos y notas de configuración</summary>

| Tipo | Interpretación |
| --- | --- |
| E — Estructural | Mecanismos del script o de permisos de las CLI, dentro de su alcance efectivo. |
| E (informa) — Informativo | Detección y registro, no prevención. |
| M — Dependiente del modelo | Instrucciones del prompt o juicio del revisor. |
| H — Procedimiento humano | La persona realiza y verifica el paso. |
| P — Parche de versión | Medida específica de compatibilidad. |

- **Claude:** `dontAsk` con lista explícita de herramientas; `Edit(/**)` para el implementador, comandos adicionales del implementador desde configuración, sin Edit/Write para revisar e investigar. Las reglas Bash se replican a PowerShell. El script solicita `--strict-mcp-config` y `--setting-sources project`, excluyendo las fuentes de configuración user/local de esas llamadas. La configuración de proyecto sigue siendo relevante. El modelo se selecciona mediante `claude.modelo` si se especifica.
- **Codex:** `workspace-write` en implementar, solicitando desactivar red y no añadir raíces con escritura; `read-only` en revisar/investigar. Plugins, apps y búsqueda web se desactivan por argumentos. El script consulta `codex mcp list --json` y solicita desactivar los servidores MCP habilitados; si no puede obtener la lista, detiene la llamada. Configura `codex.modelo` si es necesario.
- **Comprobaciones Git/configuración.** Revisar coteja los dos commits y detiene la ejecución ante altas, bajas u otros cambios en `.claude/` o `.codex/` antes de materializar el candidato. Los tres modos comprueban el worktree nuevo antes de la preparación, los tests o la llamada de trabajo al agente. Se conservan las comprobaciones posteriores de identidad. Las raíces de configuración se comparan sin distinguir mayúsculas en todas las plataformas, incluso en sistemas de archivos sensibles a mayúsculas. Los hooks, skills y comandos heredados pueden invocar archivos que el candidato puede modificar. Confiar en la configuración del baseline resulta insuficiente cuando ejecuta código bajo control del candidato. Los tests configurados también pueden ejecutar código del candidato con la preparación desactivada. Consulta la [nota de migración](docs/MIGRACION-A4.md).
- **Evidencia y decisiones:** los tests configurados los ejecuta el script; su salida es evidencia de ese comando, no prueba de una batería de confianza. Límites de iteración, timeouts y reglas de transición son estructurales; clasificación de hallazgos y cumplimiento del alcance dependen del modelo. La separación del worktree es estructural; la comprobación final de la copia principal es informativa. Aprobar y elegir motores independientes son procedimientos humanos.
- **Windows:** no modifiques ajustes globales de Claude/Codex, reglas de permisos, política de ejecución ni modo de sandbox solo para conseguir que una ejecución pase. Consulta la documentación de tu versión exacta de CLI. Respeta las solicitudes de aprobación de la plataforma. Mantén acotados los comandos permitidos y ejecútalos por separado.


**Registro de controles (justificación y política de mantenimiento)**

| Control | Tipo | Motivo | Mantenimiento |
| --- | --- | --- | --- |
| Aprobación por el propietario | H | Conservar el ID y PLAN_SHA256 completos en el registro externo. | Revisar el plan. |
| Correspondencia del plan | E | Cotejar PLAN_SHA256 antes de crear recursos o iniciar trabajo. | Comprobar plan.json. |
| Worktree separado | E | Separar copias y ramas, no una frontera de seguridad. | Conservar. |
| Comprobación final de la copia principal | E (informa) | Informa de discrepancias, no las previene. | Conservar. |
| Permisos por rol de Claude y `Edit(/**)` | E | Limitar acciones de herramientas; las comprobaciones históricas descartaron permisos de edición más amplios. | Conservar. |
| Restricciones de configuración de agentes | E | Limitar configuración cargada y detectar cambios especificados en las fases implementadas. | Conservar. |
| Comprobación de HEAD y restricciones de operaciones Git | E | Mantener el registro e integración en el flujo previsto. | Conservar. |
| Rol de revisión separado y de solo lectura | E | Revisar el packet, diff y tests con restricciones por rol. | Conservar. |
| Revisión cruzada Claude ↔ Codex | H | Elegir motores distintos puede reducir puntos ciegos compartidos. | Conservar; medir valor incremental en uso real. |
| Tests configurados ejecutados por el script | E | Registrar salida del comando con independencia del relato del implementador. | Conservar. |
| Tabla veredicto → acción y límite de iteraciones | E | Aplicar transiciones explícitas y acotar bucles. | Conservar; ajustar el límite con datos de uso. |
| Contenido del veredicto del revisor | M | El modelo juzga criterios de éxito; el script aplica la acción de la etiqueta extraída. | Conservar. |
| Alcance, prohibiciones, condiciones de parada e instrucciones de autoridad | M | Los prompts y el juicio del revisor no imponen todas las restricciones. | Conservar; la imposición estructural es trabajo separado. |
| SHA completos, huellas y manifiesto | E | Identificar entradas y comprobar integridad de evidencias guardadas; no autenticidad. | Conservar. |
| Timeout e interrupción | E | Intentar detener procesos bloqueados. | Conservar. |
| Flags de workspace/red e integraciones de Codex; flags MCP y settings de Claude | E | Limitar permisos por rol e integraciones innecesarias; el alcance efectivo depende de la CLI. | Conservar. |
| Duplicación Bash → PowerShell | P | Windows utiliza reglas de herramientas PowerShell. | Solo tras cambio relevante de CLI y comprobación focal. |
| Comandos de uno en uno | P/M | Evitar los comandos encadenados denegados históricamente. | Solo tras comprobar las reglas de la CLI. |
| Entrecomillado de `=` y `;` en Windows | P | Compatibilidad histórica de la línea de comandos. | Conservar. |

</details>

## Interrumpir e inspeccionar sesiones

Pulsa Ctrl+C una vez para solicitar una interrupción ordenada. Inspecciona la terminal, los procesos restantes y las evidencias disponibles antes de continuar. Una segunda pulsación solicita una salida inmediata; el informe puede quedar incompleto.

`resultado.md` registra los comandos de reapertura cuando se dispone de los identificadores, por ejemplo:

```text
claude --resume <id>
claude --desktop --resume <id>
codex resume <id>
```

Ejecuta el comando correspondiente desde el worktree registrado, con una CLI instalada compatible. La reapertura en escritorio depende de la versión (documentada históricamente para Claude Code 2.1.285 o posterior). Una sesión reabierta utiliza tus permisos normales, no necesariamente las restricciones de la llamada orquestada. Activa un modo apropiado de solo lectura/planificación antes de interactuar si solo deseas inspeccionar.

## Estado del proyecto y contribuciones

- [Guía en español](docs/GUIA.md) — conceptos detallados y ejemplos. Léela junto con la sección de seguridad y limitaciones conocidas anterior.
- [Comprobaciones Windows con CLI reales](pruebas/PRUEBA-WINDOWS.md) — comprobaciones manuales, no integración continua.
- [Historial de cambios](CHANGELOG.md) — historial del código; consulta el alcance de las validaciones registradas.
- [Hoja de ruta de seguridad y robustez](https://github.com/ArlanzaCapital/handoff-circuit/issues/2).
- [Harness simulado](pruebas/simulados/README.md) y su [flujo de CI para Windows y Linux](.github/workflows/simulated-harness.yml).
- [Hoja de ruta de lanzamiento abierto](https://github.com/ArlanzaCapital/handoff-circuit/issues/4).
- [Cómo contribuir](CONTRIBUTING.md) y [código de conducta](CODE_OF_CONDUCT.md).
- [Política de seguridad y comunicación privada](SECURITY.md).

Las aportaciones y comentarios son bienvenidos. Para errores ordinarios, indica la revisión del orquestador, el sistema operativo, las versiones de Node/Git y de las CLI de agentes, comportamiento esperado frente al observado y una reproducción mínima saneada. Nunca adjuntes credenciales, packets privados, prompts, diffs ni carpetas brutas de ejecución. No publiques detalles sensibles de vulnerabilidades en issues públicas; sigue la [política de seguridad](SECURITY.md).

Si te resulta útil este enfoque, puedes marcar el repositorio con una estrella para encontrarlo de nuevo.

## Licencia

[MIT](LICENSE).
