# Demo de HandoffCircuit (simulada)

```sh
node demo/run.mjs
```

Un recorrido guiado de todo el flujo de HandoffCircuit en aproximadamente un minuto, **sin cuenta de Claude ni de ChatGPT y sin créditos de IA**; los scripts de la demo no hacen peticiones de red. Requisitos: Node.js 18+ y Git. Sin `npm install`.

![Demo de HandoffCircuit, simulada: reproducción condensada de una ejecución capturada](demo.gif)

*El GIF es una reproducción condensada, con aspecto de terminal, de una ejecución capturada de la demo; no es una grabación en vivo. El script de captura aportó la huella de aprobación en el paso 6; en la demo real la pegas tú.*

[English](README.md)

## Es simulada

- Los dos «agentes» son el script [`fake-agent.mjs`](fake-agent.mjs), lanzado como `claude` y `codex`. No se llama a ningún modelo. Cada respuesta dice `[SIMULATED]` y el veredicto del revisor está guionizado: nadie lee el diff.
- El orquestador es el `orquestar.mjs` real de esta copia, sin modificar.
- Todo ocurre en un repositorio Git temporal. No se usan tus repositorios, configuración ni credenciales. Los procesos hijos reciben un entorno de lista permitida (sin tokens) y un `PATH` mínimo.
- Antes de ejecutar el motor, la demo comprueba que `claude` y `codex` se resuelven **solo** a los simuladores del sandbox, que sus bytes coinciden con `fake-agent.mjs` y que ambos informan `SIMULATED-DEMO` como versión. Si pudiera iniciarse otra cosa, se detiene. Es una comprobación previa a la ejecución, no un sandbox del sistema operativo: nada bloquea el acceso a la red ni a archivos a ese nivel.

## Qué verás

1. Declaración de que es simulada y SHA-256 del motor.
2. Un problema pequeño: `format(minutos)` debe devolver `H:MM` (450 → `7:30`, 5 → `0:05`).
3. El packet: objetivo, alcance, criterios de aceptación y condiciones de parada.
4. Dry-run: resumen del plan y `PLAN_SHA256` completo.
5. Una huella incorrecta se rechaza: STOP y no se crea nada.
6. **Tú** introduces la huella completa. La demo nunca lo hace por ti, y solo cuenta como aprobación si el orquestador la acepta como igual a la huella del plan.
7. y 8. El intento 1 tiene un error; el orquestador ejecuta los tests, fallan y **no se pide revisión**.
9. y 10. El intento 2 lo corrige y los tests pasan.
11. La revisión (guionizada) responde `VEREDICTO: PASS`.
12. Evidencias: carpeta de resultados, manifiesto SHA-256 recomprobado, diff, checkout intacto y las comprobaciones propias de la demo.

`PASS` significa que el flujo terminó con aprobación según sus reglas. **No autoriza la integración.** Una persona revisa el diff, los tests y la revisión y decide si hace commit y merge. En la demo no se integra nada.

Opciones: `--slow` (pausas, para grabar), `--show-plan` (imprime el plan JSON completo), `--cleanup` (borra el sandbox al terminar, y solo la carpeta creada por esta ejecución, también si falla). Sin `--cleanup` se conserva el sandbox y se imprime su ubicación, para leer `resultado.md` y `log.md`; bórralo tú después.

### Veredicto del motor frente a las comprobaciones de la demo

El `PASS` del orquestador es su propio veredicto. Después, el paso 12 ejecuta comprobaciones distintas hechas por el script de la demo: el manifiesto coincide con cada archivo, no hubo revisión tras los tests fallidos, existe la revisión de la iteración 2, los tests fallaron y luego pasaron, solo hubo las llamadas simuladas esperadas, el checkout del sandbox no cambió, el candidato solo modifica `src/duration.js`, no se creó nada inesperado y el motor no cambió. Si alguna falla, la demo indica cuál y termina con código 4, aunque el orquestador haya dicho PASS.

Códigos de salida: `0` todo se cumplió · `1` no se dio aprobación · `2` el orquestador rechazó la huella · `3` fallo de preparación, del orquestador o inesperado · `4` el orquestador dijo PASS pero fallaron las comprobaciones de la demo.

El registro de aprobación (`approval-record.txt` en el sandbox) dice `APPROVED` solo cuando hay evidencia positiva de que el orquestador aceptó la huella (su propio `aprobacion.json`, que escribe solo tras coincidir la huella). Una entrada vacía, mal formada o incorrecta es `NOT APPROVED`. Si el orquestador no puede arrancar, supera su límite de tiempo o falla antes de aceptar, el registro dice `ACCEPTANCE NOT ESTABLISHED` y la demo termina con código 3.

El orquestador y todo lo que lanza se ejecutan como un árbol de procesos (grupo de procesos en Linux/macOS, `taskkill /T` en Windows). Ante un límite de tiempo o Ctrl+C la demo termina el árbol antes de que `--cleanup` borre nada. En Linux/macOS señaliza todo el grupo de procesos y confirma que ya no existe. En Windows, `taskkill /T` solicita la terminación del árbol, pero después la demo solo verifica que el proceso principal ha terminado: eso no acredita individualmente que todos los descendientes hayan terminado. Si no puede confirmarse el final, no se borra nada y se informa de la carpeta.

## Qué no demuestra

- **Modelos reales.** No hubo revisión real; el veredicto está guionizado.
- **Identificadores de sesión.** `resultado.md` lista comandos `claude --resume <id>`; esos identificadores los genera el orquestador y no existe ninguna sesión real.
- **Compatibilidad con las CLI reales.** Ejecutar la demo no valida Claude Code ni Codex CLI. El informe incluso llama «cruzada» a la revisión porque el orquestador no puede saber que las CLI son falsas.
- **Huellas idénticas.** El comportamiento es determinista (mismos pasos, mismas decisiones). El `PLAN_SHA256`, las marcas de tiempo, los identificadores de sesión y el manifiesto cambian en cada ejecución porque incluyen rutas y horas. Solo el commit baseline se construye con identidad y fecha fijas.
- **Una frontera de seguridad.** La comprobación previa de los nombres de las CLI y el worktree no son un sandbox del sistema operativo. La demo no afirma bloquear el acceso a la red ni a archivos.

La salida está en español donde la genera el orquestador. La demo añade explicaciones en inglés.

## Prueba

```sh
node demo/test.mjs
```

Ejecuta la demo completa varias veces en carpetas temporales cuyo nombre contiene espacios: una ejecución completa, una copia del checkout en una carpeta con espacios, aprobaciones vacía, mal formada e incorrecta, ejecuciones con evidencias dañadas a propósito (cada una debe terminar con código 4) fallos de preparación con y sin `--cleanup`, fallos de arranque, de tiempo y previos a la aceptación del orquestador (no debe registrarse aprobación) y procesos descendientes que no deben sobrevivir a un límite de tiempo. También comprueba que un `claude`/`codex` «real» señuelo colocado en el `PATH` no se inició en ninguna ejecución y que `orquestar.mjs` conserva el SHA-256 acreditado. Cada proceso hijo tiene un límite de tiempo. **La prueba inyecta la huella en la petición de aprobación para poder ejecutarse sin supervisión. Eso no es aprobación humana**, y la demo interactiva nunca lo hace.

### Dónde se ha validado

- **Windows:** `node demo/test.mjs` pasa 69/69, y el propietario del proyecto ejecutó `node demo/run.mjs` de forma interactiva, pegando la huella completa, con resultado PASS y todas las comprobaciones de la demo superadas.
- **Ubuntu 26.04 LTS bajo WSL2:** `node demo/test.mjs` pasa 70/70 (una comprobación solo aplica a POSIX), y una comprobación negativa sobre una copia desechable (sustituyendo la terminación del grupo de procesos por la de un solo hijo) hace fallar las pruebas de procesos descendientes, como debe.
- **Node.js:** el requisito declarado es 18+, pero todas las ejecuciones anteriores usaron Node.js 24.12.0. No se ha probado con Node.js 18.
- **macOS:** no probado.
- **CLI reales:** esta demo no las ejercita. La validación operativa integral con Claude Code y Codex CLI sigue pendiente.

Para comprobarlo en otro equipo: `node demo/test.mjs` y `node demo/run.mjs` desde la raíz del repositorio (Node.js 18+, Git; ambos deben terminar con código 0).
