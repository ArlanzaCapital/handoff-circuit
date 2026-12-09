# Guía de HandoffCircuit

Esta guía corresponde a la versión 3.0.0, publicada el 9 de diciembre de 2026 con limitaciones operativas explícitas. Para fijar la revisión oficial, sigue la [instalación del README](../README.es.md#1-obtén-el-script). Consulta el [historial de versiones](../CHANGELOG.md) y las notas de migración de [A3](MIGRACION-A3.md) y [A4](MIGRACION-A4.md). · Repositorio: [ArlanzaCapital/handoff-circuit](https://github.com/ArlanzaCapital/handoff-circuit)

Esta guía explica, en lenguaje sencillo, qué es el orquestador, cómo trabaja por dentro y cómo sacarle el máximo partido. Consulta también el [`README.es.md`](../README.es.md) ([English](../README.md)); el comportamiento efectivo lo determina `orquestar.mjs` y la configuración utilizada.

---

## 1. Qué es, en una frase

Un script (`orquestar.mjs`) que **pone a un agente a hacer un trabajo y a otro rol de revisión a examinarlo**, siguiendo reglas fijas, guardando evidencia de la ejecución. El flujo no realiza la integración. La última palabra siempre la tienes tú.

## 2. Qué problema resuelve

Sin el orquestador, trabajar con dos IAs suele ser así:

1. Le escribes la tarea a Claude Code.
2. Copias lo que ha hecho y se lo pegas a Codex para que lo revise.
3. Copias la revisión y se la devuelves a Claude para que corrija.
4. Repites… y al final no sabes bien qué se pidió, qué se cambió ni quién aprobó qué.

Haces de **mensajero**. Compartir el razonamiento del implementador puede condicionar la revisión.

El orquestador hace ese ir y venir por ti, con tres ventajas:

- **No pierdes el control.** La aprobación es un paso tuyo, previo a cada ejecución (el script no la pide), y la decisión de integrar corresponde al propietario.
- **La revisión es separada.** El prompt de revisión aporta la orden, los cambios y los tests, no el razonamiento del implementador. Elegir motores distintos es decisión humana y no garantiza un juicio correcto.
- **Queda todo registrado.** Qué se pidió, qué se hizo, qué dijeron los tests y qué opinó el revisor, con una "huella digital" (hash SHA-256) de cada pieza.

## 3. Las cinco ideas que lo guían

1. **Una IA no coordina a otras IAs.** Enviar, esperar, reenviar y decidir si se sigue son tareas mecánicas. Las hace un script con una tabla fija, no otra IA que pueda equivocarse o dejarse convencer.
2. **Los permisos y las instrucciones cumplen funciones distintas.** El orquestador solicita permisos por rol y comprueba algunas condiciones estructurales. Las reglas del packet y el juicio del revisor dependen de los modelos; los comandos y subprocesos pueden tener un alcance mayor (sección 8).
3. **Ante la duda, parar.** Los controles estructurales y las etiquetas de parada producen STOP; los agentes reciben la instrucción de parar ante incertidumbre. No todas las dudas se detectan automáticamente.
4. **Evidencia, no promesas.** El orquestador ejecuta los tests configurados y registra su salida. Eso no garantiza que la batería sea suficiente ni de confianza.
5. **PASS no significa "intégralo".** Significa que el flujo terminó con aprobación según sus reglas y el juicio del revisor. Mirarlo e integrarlo sigue siendo trabajo tuyo.

## 4. Las piezas

| Pieza | Qué es | Dónde vive |
|---|---|---|
| **Packet** | La orden de trabajo escrita: qué hay que hacer, qué se puede tocar, qué está prohibido, cómo se sabe que está bien y cuándo parar. | `handoffs\<id>\packet.md`, dentro de tu proyecto |
| **Configuración** | Cómo se prepara y se prueba tu proyecto (`npm ci`, `npm test`…), tiempos máximos y modelo. | `orquestador.config.json` (o la que pases con `--config`) |
| **Worktree** | Una copia de trabajo separada, no una frontera de seguridad. Comparte metadatos Git con el repositorio principal. | `..\<repo>-worktrees\<id>\` |
| **Implementador** | La IA que hace el trabajo (Claude o Codex), con permisos de edición solicitados para el worktree, sujetos a las limitaciones de la sección 8. | — |
| **Revisor** | El agente con permisos de revisión solicitados en **solo lectura**, que juzga si el trabajo cumple el packet. | — |
| **Investigador** | Un agente con permisos de solo lectura solicitados que responde a una pregunta sobre el código. | — |
| **Informe** | `resultado.md`, con el estado final, las huellas y qué hacer después; y `manifiesto.sha256`, con la huella de todos los archivos. | `..\<repo>-orquestador-runs\<id>\` |

Si desarrollas el orquestador, tendrás **dos copias del script**: el clon donde desarrollas y la copia que usas (por ejemplo, `C:\herramientas\orquestador\orquestar.mjs`).

## 5. Los tres modos

| Modo | Para qué | Quién trabaja | ¿Escribe algo? |
|---|---|---|---|
| **implementar** | Hacer un cambio pequeño y bien definido. | Implementador → tests configurados → revisor | Cambios previstos en el worktree y registro en rama `handoff/<id>`; ver límites. |
| **revisar** | Opinar sobre un cambio que ya existe (por ejemplo, una PR). | Revisor y tests configurados. Preparación con `preparar_revision: true` | Rol de revisión de solo lectura; pueden ejecutarse comandos locales. |
| **investigar** | Responder una pregunta sobre el código ("¿qué cubren estos tests?"). | Investigador | Rol de investigación de solo lectura. Se omiten ambos comandos configurados de preparación y tests. |

## 6. Cómo trabaja, paso a paso (modo implementar)

```
packet y configuración aprobados por la persona (procedimiento previo)
   │
   ▼
1. Valida entradas y coteja PLAN_SHA256 ── algo mal ──► STOP (no se crea nada)
   │
   ▼
2. Crea el worktree separado (rama handoff/<id>), comprueba su identidad y ejecuta la preparación configurada, si existe
   │
   ▼
3. IMPLEMENTADOR hace el trabajo ─────────────────────────┐
   │                                                       │
   ▼                                                       │
4. Controles automáticos:                                  │
   - ¿tocó .claude/ o .codex/?        → STOP               │
   - ¿dijo "STOP: …"?                 → STOP               │
   - ¿hizo commit por su cuenta?      → STOP               │
   - ¿no cambió nada?                 → STOP               │
   │                                                       │
   ▼                                                       │
5. El orquestador ejecuta los TESTS configurados, si existen                        │
   - fallan y quedan intentos ──► vuelve al paso 3 ────────┤
   - fallan y no quedan ────────► FAIL                     │
   │                                                       │
   ▼                                                       │
6. REVISOR (solo lectura) emite un veredicto               │
   - PASS             ──► PASS                             │
   - FAIL_RETRYABLE   ──► vuelve al paso 3 si quedan ──────┘
   - FAIL_STOP        ──► STOP
   - INCONCLUSIVE     ──► STOP
   │
   ▼
7. Escribe resultado.md y manifiesto.sha256. Fin.
```

Detalles importantes:

- **Paso 1:** el baseline debe ser un SHA completo (40 caracteres); el id no puede estar usado; las carpetas de trabajo deben estar fuera del repositorio.
- **Paso 5:** si los tests fallan, el revisor ni siquiera se llama: no tiene sentido revisar algo que no funciona.
- **Intentos:** `max_iteraciones` (por defecto, 2) limita cuántas veces vuelve el trabajo al implementador.
- **Tabla de veredictos:** la tabla fija aplica la acción a la etiqueta emitida por el revisor; el juicio sobre los criterios sigue siendo del modelo. Puedes usar tu propio vocabulario con `verdict_map` (por ejemplo `SATISFIED=pass, NOT_SATISFIED=retry, AUTHORITY_GAP=stop, INCONCLUSIVE=stop`).
- **Ctrl+C:** una pulsación solicita una interrupción ordenada; comprueba el informe y los procesos restantes. Dos pulsaciones solicitan una salida inmediata y pueden dejar el informe incompleto.

En **modo revisar**, se comprueban los cambios entre commits en `.claude/` y `.codex/` antes de crear el worktree del candidato. Tras comprobar el worktree, la preparación configurada se ejecuta solo con `preparar_revision: true` en la cabecera. Los tests configurados conservan su flujo normal y pueden ejecutar código del candidato aunque se omita la preparación. El campo admite `true` o `false` sin comillas, una sola vez y solo en este modo. Por defecto es `false`. El procedimiento humano de aprobación es independiente.

En **modo investigar**, tras comprobar el worktree del baseline, se lanza al investigador en solo lectura. La omisión de la preparación y de los tests se registra si están configurados. El control previo de identidad puede detener la investigación antes de lanzar al agente. La configuración de agentes del baseline sigue disponible para la CLI.

## 7. Los cuatro resultados posibles

| Estado | Qué significa | Qué haces tú |
|---|---|---|
| **PASS** | El flujo terminó con aprobación según el juicio del revisor y las reglas aplicadas. | Revisas el diff y, si te convence, integras tú (el informe trae los comandos). |
| **FAIL** | Se agotaron los intentos (tests en rojo o defectos sin corregir). | Lees por qué, ajustas el packet o lo haces de otra forma. |
| **STOP** | Hace falta una decisión humana: algo prohibido, una duda, un control de seguridad, un error… | Lees el motivo y decides. Nunca lo "fuerces". |
| **TERMINADA** | (Solo investigar.) La investigación está hecha. | Lees `inv-investigador.md`. |

Código de salida del script: `0` PASS, TERMINADA o dry-run completado · `1` FAIL · `2` STOP de validación o del flujo · `3` error interno o de uso.

## 8. Qué protege y qué no

**Controles estructurales y avisos:**

- Las IAs trabajan en un worktree separado (no es una frontera de seguridad); al final se comprueba si la copia principal quedó intacta y se indica en el informe. Esta comprobación informa, no impide ni detiene la ejecución.
- Claude recibe reglas de herramientas por rol, incluido `Edit(/**)` para el implementador y restricciones de operaciones Git y herramientas web. Para revisar e investigar se solicitan permisos de solo lectura. Codex recibe `workspace-write` con restricciones de red y raíces adicionales para implementar, o `read-only` para revisar/investigar. Su aplicación efectiva depende de la CLI, la configuración y la plataforma.
- Se solicitan restricciones de fuentes de configuración e integraciones de agentes. En revisar, el cotejo entre commits se hace antes de crear el worktree y ejecutar cualquier preparación o test. Las raíces `.claude/` y `.codex/` se comparan sin distinguir mayúsculas en todas las plataformas.
- Hay límites de tiempo y mecanismos de interrupción que intentan detener los procesos activos.

**Lo que depende de ti (procedimiento humano):**

- Revisar el plan del dry-run y registrar el ID junto con su PLAN_SHA256 completo en el procedimiento del propietario.
- Pasar esa misma huella con `--approved-sha256` al lanzar. Un desacuerdo detiene el flujo antes de crear recursos y consultar motores.
- Revisar los comandos previstos, los permisos, la configuración heredada y los documentos externos con autoridad. Mantener los secretos fuera de los comandos.
- Elegir motores distintos cuando se desea revisión cruzada. El script solo avisa en consola si coinciden.
- Integrar tú. Un hash identifica bytes, no demuestra quién autorizó la ejecución. El manifiesto no está firmado; verifica su integridad contra una referencia de confianza.

**Lo que depende del criterio de los agentes:** respetar el SCOPE, las prohibiciones y las condiciones de parada, y juzgar correctamente el candidato. El orquestador aplica mecanismos de permisos y reglas de transición, no comprueba mecánicamente todo el alcance ni garantiza el juicio.

**Lo que NO protege (consulta [Seguridad y limitaciones conocidas](../README.es.md#seguridad-y-limitaciones-conocidas)):**

- **La preparación y los tests del proyecto se ejecutan en tu máquina sin un sandbox impuesto por el orquestador.** La preparación (`npm ci`) y los tests (`npm test`) los lanza el orquestador con tus permisos. Si el código es malicioso, puede hacer daño. **No ejecutes comandos sobre código que no sea de confianza.** Los procesos heredan el entorno completo del lanzador, incluidas posibles variables con credenciales.
- **Las lecturas de los agentes pueden exceder el worktree.** La preparación y los tests pueden usar red y acceder a otros recursos; no presupongas aislamiento del entorno ni de credenciales.
- **En Windows, el orquestador solicita reglas de herramientas para Claude.** Esas reglas no acreditan aislamiento del sistema operativo.
- El implementador puede tocar tests o `CLAUDE.md`/`AGENTS.md`; aunque el packet lo prohíba, su cumplimiento requiere revisión.
- Una IA puede equivocarse al revisar. Por eso PASS no es "integra".

## 9. Cómo usarlo bien

### 9.1. Cuándo sí y cuándo no

**Úsalo** cuando el trabajo necesite una **puerta**: revisión independiente, evidencia guardada o una aprobación antes de integrar. Por ejemplo, un paso concreto del plan de tu proyecto o revisar una PR.

**No lo uses** para:

- Preguntas rápidas o conversación: habla directamente con Claude o Codex.
- Tareas grandes, difusas o de diseño: primero hay que decidir qué se quiere.
- Muchas tareas en paralelo o investigación con muchas fuentes: mejor los workflows de Claude Code (`/deep-research`).

### 9.2. Cómo escribir un buen packet

El packet es lo más importante: **la IA solo puede hacerlo tan bien como esté escrito.** Ningún revisor detecta un error si nunca se dijo qué se quería.

- **OBJECTIVE:** una o dos frases. Una sola cosa.
- **SCOPE:** lista concreta de archivos o carpetas que se pueden tocar. Cuanto más estrecho, mejor.
- **OUT_OF_SCOPE / PROHIBITED:** lo que no se toca aunque parezca relacionado (dependencias, migraciones, tests, documentos canónicos…).
- **SUCCESS_CRITERIA:** criterios **comprobables uno a uno**. "npm test pasa", "1500 minutos devuelve 25:00". Evita "que quede bien".
- **STOP_CONDITIONS:** cuándo debe parar en vez de improvisar.
- **Sé honesto con lo que la IA no puede hacer.** Las herramientas de búsqueda web se restringen en las llamadas orquestadas: no le pidas que compruebe notas de versión; pídele que liste qué debes comprobar tú.

### 9.3. Buenas costumbres

1. **Tareas pequeñas.** Un packet, un paso. Si el packet crece mucho, divídelo.
2. **Cruza los motores.** Si Codex implementa, que revise Claude, o al revés. Un modelo comparte puntos ciegos consigo mismo.
3. **Pocas iteraciones.** Deja `max_iteraciones: 2`. Si a la segunda no está, el packet probablemente está mal planteado.
4. **Siempre `--dry-run` primero.** Comprueba entradas, referencias y destinos e invoca las CLI seleccionadas para consultar sus versiones. Usa un entorno de confianza desde este paso. El dry-run no crea el worktree de ejecución ni audita la seguridad. Te dice el SHA si pusiste `main`.
5. **Aprueba el plan mostrado** y conserva los 64 caracteres de PLAN_SHA256 en el registro externo.
6. **Elige bien la configuración.** En la primera ejecución, usa un proyecto desechable de confianza. Usa la configuración normal para código propio de confianza. Para inspeccionar un repositorio externo, establece primero la confianza del baseline, el candidato, la configuración de agentes, los archivos que esta puede invocar, los comandos y el entorno. Desactivar preparación y tests reduce la exposición, pero no establece confianza. No uses el orquestador sobre código potencialmente hostil sin aislamiento externo efectivo ni expongas datos sensibles o credenciales a un entorno no saneado.
7. **Nunca cambies de rama en tu repositorio principal** para preparar un packet. Para obtener SHA: `git fetch` y `git rev-parse`.
8. **Lee el informe entero**, también con PASS: los hallazgos MENOR suelen traer las comprobaciones pendientes.
9. **Limpia** el worktree cuando acabes; guarda la carpeta de resultados como registro.

## 10. Ejemplos

### Ejemplo 1 (real): revisar una PR de Dependabot

**Situación:** en un proyecto con CI en GitHub, Dependabot propone una PR para actualizar `actions/setup-node` de 6.4.0 a 7.0.0. ¿Es segura?

**Por qué el orquestador:** queremos registrar la revisión y omitir la preparación y los tests configurados. Los hooks, skills y comandos heredados pueden delegar en archivos modificables por el candidato. Confiar en el baseline resulta insuficiente si esa configuración ejecuta código del candidato. Comprueba esos destinos y el entorno antes de iniciar la revisión. Solo inicia este ejemplo si el candidato y su contexto han sido inspeccionados y son de confianza. Si no puedes establecerlo, no ejecutes el orquestador sin aislamiento externo efectivo. La política es procedimental: no acredita que el script imponga aislamiento.

1. Obtener los SHA sin cambiar de rama (`<n>` es el número de la PR):

   ```powershell
   cd C:\proyectos\mi-proyecto
   git fetch origin
   git fetch origin pull/<n>/head
   $cand = (git rev-parse FETCH_HEAD).Trim()
   $base = (git merge-base origin/main $cand).Trim()
   git diff --stat $base $cand        # solo debe salir .github/workflows/ci.yml
   ```

   El baseline es el punto de partida de la PR (`merge-base`), no el `main` actual: así el diff solo contiene lo de la PR.

2. Configuración sin preparación ni tests (`revisar.config.json`):

   ```json
   { "comandoPreparacion": null, "comandoTests": null, "timeoutMinutos": { "revisor": 20 } }
   ```

3. Packet (cabecera y lo esencial):

   ```markdown
   ---
   id: "R001-revisar-setup-node"
   modo: revisar
   baseline: <SHA de $base>
   candidato: <SHA de $cand>
   revisor: claude
   ---
   # OBJECTIVE
   Evaluar si la PR de Dependabot (setup-node 6.4.0 → 7.0.0) es segura de integrar.
   # SCOPE
   - Revisar únicamente el diff entre baseline y candidato.
   # SUCCESS_CRITERIA
   - Solo cambia setup-node, con pin por SHA completo y comentario de versión.
   - No hay permisos nuevos ni cambios en otros jobs.
   - No tienes web: enumera qué debe comprobar el humano en las notas de la versión.
   # STOP_CONDITIONS
   - El diff toca algo más que la versión de setup-node.
   ```

4. Validar, aprobar y lanzar:

   ```powershell
   $O = "C:\herramientas\orquestador\orquestar.mjs"
   $C = "C:\herramientas\orquestador\revisar.config.json"
   node $O handoffs\R001\packet.md --config $C --dry-run
   # → revisas entradas, configuración y entorno; apruebas antes de lanzar
   # $PlanAprobado contiene el PLAN_SHA256 del registro aprobado.
   node $O handoffs\R001\packet.md --config $C --approved-sha256 $PlanAprobado
   ```

5. **Resultado histórico, anterior a A3:** PASS en unos 40 segundos. El revisor comprobó las 5 líneas cambiadas, los pines y los permisos, y listó tres comprobaciones externas: que el SHA corresponde a la etiqueta v7.0.0, los cambios incompatibles de la versión y la CI de la PR. Se hicieron las tres y la PR se integró desde GitHub.

### Ejemplo 2: implementar un cambio pequeño en tu propio código

**Situación:** quieres añadir una validación a una función de tu proyecto.

```markdown
---
id: "R-20261030-validar-duracion"
modo: implementar
baseline: <git rev-parse origin/main, SHA completo>
implementador: codex
revisor: claude
max_iteraciones: 2
commit_policy: none
---
# PROJECT
Tu proyecto (C:\proyectos\mi-proyecto)

# AUTHORITY
- Decisión del responsable del proyecto del 30-10-2026. Este packet es la conformidad previa para los cambios del SCOPE.

# OBJECTIVE
Hacer que calcularDuracion() lance RangeError cuando la salida es anterior a la entrada.

# SCOPE
- src/lib/duracion.ts
- src/lib/duracion.test.ts (solo añadir tests nuevos)

# OUT_OF_SCOPE
- Cualquier otro archivo, y el canon documental (docs/plan.md, docs/DECISIONS.md, AGENTS.md).

# PROHIBITED
- Cambiar dependencias.
- Modificar o borrar tests existentes.

# INPUTS
- AGENTS.md
- src/lib/duracion.ts

# SUCCESS_CRITERIA
- npm run lint, npm run typecheck y npm test en verde (los ejecuta el orquestador).
- Salida anterior a entrada → RangeError, con un test nuevo que lo demuestra.
- El comportamiento con datos válidos no cambia.

# STOP_CONDITIONS
- Hace falta tocar otro archivo o decidir algo que el packet no resuelve.
- Un test existente deja de pasar.

# OUTPUT_REQUIRED
- Archivos tocados, comprobaciones hechas, dudas abiertas.
```

Se lanza con la configuración normal del proyecto (`orquestador.config.json`, con `npm ci` y los tests). Revisa el código, los comandos, la configuración y el entorno antes del dry-run y sigue el procedimiento de aprobación de la sección 11. Con PASS y política de commits desactivada, el cambio queda sin commit en el worktree. Examina la evidencia antes de decidir si sigues los comandos de `resultado.md`.

### Ejemplo 3: investigar antes de decidir

**Situación:** antes de escribir el packet del ejemplo 2, quieres saber qué cubren los tests actuales.

```markdown
---
id: "R-20261029-inv-tests-duracion"
modo: investigar
baseline: <SHA completo>
investigador: claude
---
# OBJECTIVE
Describir qué casos cubren los tests de src/lib/duracion.test.ts y qué casos relevantes no están cubiertos.

# STOP_CONDITIONS
- Responder exige modificar archivos.

# OUTPUT_REQUIRED
- Lista de casos cubiertos y no cubiertos, con archivo y línea.
```

El rol de investigación solicita solo lectura y omite ambos comandos aunque se encuentren en la configuración efectiva. Revisa la configuración del baseline y el entorno. La respuesta (en `inv-investigador.md`) te sirve para escribir mejores SUCCESS_CRITERIA en el packet siguiente.

## 11. Una ejecución completa, de principio a fin

1. **Prepara** el packet en `handoffs\<id>\packet.md` dentro del proyecto. Comprueba que `handoffs/` está en `.git\info\exclude`.
2. **Valida** con `--dry-run`: comprueba que acaba en una línea PLAN_SHA256. Si indica solo diagnóstico, fija los SHA completos y repite el dry-run.
3. **Aprueba** el contenido del plan y conserva su ID y su PLAN_SHA256 completo en el registro externo. Ante cambios materiales, vuelve a revisar y aprobar. Usa el valor registrado y evita encadenar la huella recién calculada con el lanzamiento.
4. **Lanza** con el mismo packet y selección de configuración, sustituyendo `--dry-run` por `--approved-sha256 $PlanAprobado`.
5. **Lee** `resultado.md` y la respuesta del revisor (`iterN-revisor.md` o `rev-revisor.md`).
6. **Decide.** Con PASS, revisa el resultado técnico y la evidencia antes de decidir si integras. Con FAIL o STOP, examina el motivo antes de decidir si procede otro intento. TERMINADA indica que concluyó la investigación.
7. **Si quieres preguntar** a un agente por lo que hizo, `resultado.md` trae el comando para reabrir su sesión. Antes de escribir, pulsa Shift+Tab hasta ver **plan mode**.
8. **Limpia** el worktree; guarda la carpeta de resultados.

## 12. Qué deja en la carpeta de resultados

| Archivo | Contenido |
|---|---|
| `packet.md` | Copia exacta del packet usado |
| `log.md` | Qué pasó y cuándo, con los comandos lanzados |
| `iterN-*.prompt.md` | Lo que se envió a cada agente |
| `iterN-implementador.md`, `iterN-revisor.md` | Sus respuestas |
| `iterN-diff.patch`, `iterN-tests.txt` | Evidencia generada por el orquestador |
| `plan.json` y `aprobacion.json` | Plan determinista y resultado de la comparación preventiva. [Procedimiento de migración A3](MIGRACION-A3.md) |
| `worktree-estado-final.txt` | Cómo quedó la copia de trabajo |
| `resultado.md` | Estado, motivo, recursos Git previstos y acreditados, huellas, motores, lanzamientos, actividad confirmada, sesiones y siguiente paso |
| `manifiesto.sha256` | Huella de todos los archivos anteriores |

## 13. Si algo falla

Mira primero [Seguridad y limitaciones conocidas](../README.es.md#seguridad-y-limitaciones-conocidas) en el README y, para validar tu instalación, [`pruebas/PRUEBA-WINDOWS.md`](../pruebas/PRUEBA-WINDOWS.md). Los casos más habituales:

- **"La rama handoff/<id> ya existe":** el id ya se usó. Pon otro id (por ejemplo, añade `-r`).
- **El revisor Codex para sin revisar:** comprueba el motivo, incluida la disponibilidad de cuota. Cualquier cambio de motor requiere decisión humana y debe preservar la independencia exigida; no sustituyas automáticamente un revisor por el mismo motor que implementó.
- **`git push` rechazado con GH007:** el email del commit no es tu dirección noreply de GitHub.
- **Claude Code se niega a lanzar un script con `-ExecutionPolicy Bypass`:** lánzalo tú en tu terminal. No añadas permisos para saltarlo.

## 14. Glosario

- **Baseline:** el commit desde el que se parte. Siempre su SHA completo.
- **Candidato:** el resultado que se revisa (un commit o los cambios del worktree).
- **SHA:** el identificador único de un commit (40 caracteres).
- **Hash SHA-256:** huella digital de bytes, útil para verificar integridad contra una referencia de confianza; no autentica al aprobador.
- **Worktree:** una segunda copia de trabajo del mismo repositorio, en otra carpeta.
- **Diff:** la lista de diferencias entre dos versiones.
- **CI:** las comprobaciones automáticas que GitHub ejecuta en cada PR.
- **Sandbox:** un entorno que limita lo que un programa puede hacer.
- **MCP:** conectores que dan herramientas extra a una IA (navegador, búsqueda…). El orquestador solicita desactivar integraciones MCP en sus llamadas a agentes, dentro de los mecanismos de cada CLI.
