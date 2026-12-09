# Pruebas simuladas de HandoffCircuit

Las pruebas ejecutan el orquestador sobre repositorios temporales con Git local y respuestas deterministas. Para el harness se requiere Node.js 18.14.0 o posterior por `os.availableParallelism()` y `util.parseArgs()`, y Git 2.31.0 o posterior por `--path-format` y `GIT_CONFIG_COUNT`. La ejecución comprueba ambas versiones antes de los casos y controles y devuelve 2 ante incompatibilidad. Usa instalaciones locales de confianza. [API de Node.js](https://nodejs.org/download/release/v18.14.0/docs/api/os.html#osavailableparallelism) · [Notas de Git 2.31](https://github.com/git/git/blob/v2.31.0/Documentation/RelNotes/2.31.0.txt).

La campaña se verificó en Windows x64 con Node.js 24.12.0 y Git 2.46.2.windows.1. Los mínimos anteriores se deducen de las funciones utilizadas. El producto documenta Node.js 18 o posterior y Git, con requisitos propios para las CLI de agentes. El workflow `.github/workflows/simulated-harness.yml` ejecuta la campaña en Windows y Ubuntu; macOS queda sin verificar. [Requisitos del producto](../../README.es.md#requisitos).

Ejecuta estas órdenes desde la raíz del proyecto.

~~~sh
node pruebas/simulados/ejecutar-pruebas.mjs
node pruebas/simulados/ejecutar-pruebas.mjs --listar
node pruebas/simulados/ejecutar-pruebas.mjs --casos A1-06,A2-CACHE
node pruebas/simulados/ejecutar-pruebas.mjs --controles
node pruebas/simulados/ejecutar-pruebas.mjs --orquestador RUTA_LOCAL
~~~

La ejecución predeterminada incluye los controles del harness y los 73 escenarios (50 de A1+A2 y 23 de A4), además de las sondas preventivas A3. La opción `--casos` admite identificadores completos separados por comas. Ejecuta una selección parcial y omite los controles generales, incluidos dry-run y los rechazos integrados. Usa `--orquestador` para probar una copia local de confianza de una versión posterior. El harness registra la huella de los bytes copiados y comprueba su identidad durante la campaña. Una versión que cambie el contrato de lanzamiento o informe puede requerir adaptar el harness y volver a revisar sus expectativas.

| Salida del harness | Significado |
| --- | --- |
| 0 | Los casos y controles seleccionados se ajustan a sus expectativas. Un STOP previsto del orquestador cuenta como caso conforme. |
| 1 | Resultado discrepante o evidencia incompleta por un error de ejecución. |
| 2 | Una comprobación preventiva o de integridad detuvo la campaña. |
| 3 | Uso inválido o error al inicializar o escribir el resumen. |
| 130 / 143 | SIGINT / SIGTERM recibida por el harness. |

La consola imprime el directorio temporal de cada campaña. En `evidencias/resultados.json` quedan los resultados, los controles y los recursos medidos. Los registros por caso permiten reconstruir el resultado, comprobar las huellas y conciliar lo que admitió la precarga con lo que recibió el simulador. Los fixtures y las evidencias parciales se conservan para diagnóstico. Cuando termines la revisión y los procesos hayan cesado, puedes borrar el directorio temporal de esa campaña.

## Organización y procedencia

| Archivo | Responsabilidad |
| --- | --- |
| `escenarios.mjs` | Entradas sintéticas y expectativas de comportamiento. |
| `agente-simulado.mjs` | Respuestas de Claude y Codex y acciones de preparación y tests. |
| `ejecutar-pruebas.mjs` y `ejecucion.mjs` | Selección, ciclo de ejecución, supervisión y conservación de evidencias. |
| `precarga.cjs` y `puerta.cjs` | Control de lanzamientos y resolución directa a Node o Git con rutas absolutas. |
| `observador-a2.cjs` y `acreditar-a2.mjs` | Medición y evaluación de las comprobaciones sin mutación. |
| `evaluador.mjs` y `lanzamientos.mjs` | Resultado, artefactos, contexto, secuencia de llamadas y causas de rechazo. |
| `integridad.cjs` y `autopruebas.mjs` | Inventario, huellas y controles del instrumental y del evaluador. |

El catálogo, los simuladores, el evaluador y el observador proceden de la campaña sintética R4-A1A2 que respaldó la integración de A1+A2. Los ejemplos del evaluador se generan a partir de datos sintéticos. La matriz conserva los identificadores y describe la sonda añadida. [PR #7](https://github.com/ArlanzaCapital/handoff-circuit/pull/7) · [Correspondencia](CORRESPONDENCIA.md)

## Controles y alcance

- Cada caso crea un repositorio sin remotos, hooks vacíos, transportes Git desactivados y directorios de usuario y configuración temporales. Las variables de los hijos se construyen por lista permitida. Los valores que Windows completa al crear procesos se fijan en la lista, con una identidad ficticia para las variables de usuario.
- La precarga valida el directorio de trabajo, el entorno, las operaciones y las identidades de los componentes copiados. Valida la forma de las líneas que Windows entregaría a su intérprete y ejecuta el destino admitido con argumentos directos. Los nombres de las CLI se resuelven al simulador con el Node verificado, con un `PATH` vacío para los hijos. Las operaciones Git aceptadas se ejecutan a través de la ruta absoluta de la instalación detectada al inicio. En Windows la puerta exige `shell: true` para las CLI y para preparación y tests. Aplica las restricciones de formato de R4 a esas líneas. En POSIX exige CLI sin shell y `detached: true` para sus spawn asíncronos y los de preparación y tests, que conservan `shell: true`. Git síncrono sigue su propio contrato. Los controles comprueban las opciones solicitadas antes de delegar y el rechazo de entradas inertes.
- Las operaciones de identidad usan un índice temporal identificado por el observador. El evaluador exige pares antes y después y verifica índice, referencias e inventario de identificadores de objetos. La sonda de caché comprueba el rechazo por contenido en la fase de tests y verifica la huella del índice real durante la comprobación.
- Los comandos Git tienen un plazo de 15 segundos y la supervisión de cada caso tiene un plazo de 120 segundos. Ante un cierre anómalo se marca el caso como detenido y se conservan los datos parciales. La señal se solicita al grupo del orquestador en POSIX y al hijo directo en Windows. El cierre de descendientes se registra como sin acreditar.
- La campaña se apoya en Node, Git, el checkout y el usuario del sistema anfitrión. La precarga controla la interfaz de subprocesos empleada por el orquestador. Sus límites incluyen código local hostil, modificaciones concurrentes con capacidad de escribir en el temporal y otros mecanismos de acceso al sistema. Úsala con versiones de confianza. La delegación simulada usa Node directamente. Quedan fuera de la acreditación `cmd.exe`, la búsqueda nativa por `PATHEXT`, los shims `.cmd` y la creación nativa de grupos separados para las CLI. El harness supervisa sus propios procesos. La ruta `matar` del orquestador, `taskkill` y la terminación nativa del grupo del agente en POSIX quedan sin acreditar. La observación de objetos comprueba su inventario, y los controles documentan las mutaciones que se intentaron dentro de fixtures sintéticos.
- Las identidades de máquina fijadas en R4 se sustituyen por huellas y metadatos de la ejecución local. Las ACL y la entrega en dos etapas se sustituyen por un temporal nuevo, escritura exclusiva de evidencias y un manifiesto local. El sello sirve para comprobar integridad de archivos. El aislamiento del sistema operativo y la custodia frente a otros usuarios requieren controles externos.

Los casos de A4 verifican el orden del cotejo de commits, las fases antes y después de la preparación, la omisión de comandos, el registro de motores y el recorte de tests. La comparación Git se limita a los dos SHA del fixture, con argumentos exactos y desde el repositorio principal sintético. Se mide el estado de ese repositorio antes y después. Para comprobar la rama del worktree, la puerta solo admite `symbolic-ref --short -q HEAD`. Los fallos simulados se inyectan tras la lectura del índice temporal o tras la comparación exacta de commits. Los casos de cabecera inválida concilian únicamente la detección del repositorio y acreditan ausencia de cambios e invocaciones CLI. La sonda de configuración heredada verifica presencia y argumentos del simulador. La carga efectiva de configuraciones por las CLI reales queda fuera de su alcance.

## Propuesta de CI

Esta propuesta ya está implementada en `.github/workflows/simulated-harness.yml`; se conserva el texto original.

Crear una matriz con `windows-latest` y `ubuntu-latest`. Hacer checkout sin persistir credenciales, fijar un Node LTS en ambos jobs y registrar `node --version` y `git --version`. Comprobar la sintaxis de los módulos del harness, ejecutar la campaña completa con la orden predeterminada y usar su código como resultado del job. Establecer un límite inicial de 30 minutos por job y registrar la duración. Usar `pull_request`, permisos `contents: read` y un entorno sin secretos. Conservar como artefacto de CI el resumen y las evidencias del directorio temporal de esa ejecución cuando el origen del código sea de confianza. La primera CI debe verificar en ambos sistemas todos los escenarios y controles, incluidos los modos de lanzamiento. En Ubuntu hay que corroborar la sonda de caché, los rechazos integrados, el dry-run y la supervisión de plazo y cancelación del harness. En Windows hay que verificar Git y el tratamiento de las rutas temporales y sus alias 8.3. La acreditación del lanzamiento y la terminación nativos requeriría comprobaciones específicas.


## Sondas de aprobación A3

Ejecuta `node pruebas/simulados/ejecutar-pruebas.mjs --a3` para la selección focal. La ejecución predeterminada incluye esas sondas después de los 73 escenarios y los controles históricos. Para comparar con la base autorizada usa `--a3-anterior --orquestador RUTA_AL_SCRIPT_A4`. Esta selección espera observar trabajo simulado pese a una huella inválida o ajena. Sus resultados y los del candidato se identifican por el hash del script en resultados.json.

Cada caso admitido obtiene su aprobación sintética de un dry-run vigilado en el mismo repositorio. Sus diagnósticos y registros de lanzamiento se conservan aparte, bajo consulta-* en el fixture. El evaluador histórico recibe las invocaciones del intento efectivo. Las cabeceras inválidas alcanzan la validación original con un argumento hexadecimal completo. En las sondas negativas se compara el inventario del repositorio, incluidos refs e índice, y se comprueba la ausencia de consultas a motores, comandos, rama, worktree y resultados. La prueba de referencias mutables simula en memoria la respuesta Git para HEAD en dry-run. La lista de operaciones nativas permitidas permanece intacta. El simulador de versión sustituye las entradas exclusivamente en el fixture de carrera. El ensayo que cambia los bytes del orquestador usa una copia privada y mide su nueva identidad antes del siguiente lanzamiento.

Los 49 controles anteriores y sus evaluadores sustantivos se conservan. En el expediente de entrega, el inventario de archivos y el diff permiten revisar los cambios del lanzador, el simulador y la precarga. Los resultados incluyen duración de pared, CPU y pico de memoria del proceso padre. Los hijos no están incluidos en estas dos últimas métricas.


La selección permanente de A3 cubre límites numéricos, marcadores de aprobación imitados, diagnósticos de configuración y rechazos antes de iniciar implementar e investigar. En Windows se incluyen entradas incompatibles con cmd.exe y una ejecución con herramientas legítimas. La puerta del harness valida y concilia los argumentos solicitados. El resumen saneado de CI publica el recuento y el resultado de A3 junto con las acreditaciones históricas.
