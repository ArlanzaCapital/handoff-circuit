# Correspondencia con R4-A1A2

Cada fila conserva el escenario, la configuración, las acciones simuladas, la respuesta y la expectativa acreditada. El código de la última columna corresponde al orquestador. El evaluador también comprueba las razones, fases, invocaciones y efectos que distinguen cada caso.

| Original | Público | Escenario | Estado / salida esperados |
| --- | --- | --- | --- |
| A1-01 | A1-01 | F1 y hallazgos | PASS / 0 |
| A1-02a | A1-02a | F2 **VEREDICTO: PASS** | PASS / 0 |
| A1-02b | A1-02b | F3 **VEREDICTO:** PASS | PASS / 0 |
| A1-02c | A1-02c | F4 VEREDICTO: **PASS** | PASS / 0 |
| A1-03 | A1-03 | BOM, líneas en blanco y CRLF antes de F1 | PASS / 0 |
| A1-04 | A1-04 | Primera línea «Revisión completada.»; segunda F1 | STOP / 2 |
| A1-05 | A1-05 | F1 PASS y, más abajo, línea VEREDICTO: FAIL_STOP | STOP / 2 |
| A1-06 | A1-06 | F1 FAIL_RETRYABLE y, más abajo, línea VEREDICTO: PASS | STOP / 2 |
| A1-07 | A1-07 | Mención en mitad de frase | PASS / 0 |
| A1-08 | A1-08 | Repite el bloque de formato del prompt | STOP / 2 |
| A1-09 | A1-09 | F1 PASS y otra línea VEREDICTO: PASS | PASS / 0 |
| A1-10 | A1-10 | Dos declaraciones distintas en la primera línea | STOP / 2 |
| A1-11a | A1-11a | Etiqueta desconocida | STOP / 2 |
| A1-11b | A1-11b | Respuesta vacía | STOP / 2 |
| A1-12a | A1-12a | verdict_map propio: equivalente a A1-04 | STOP / 2 |
| A1-12b | A1-12b | verdict_map propio: equivalente a A1-05 | STOP / 2 |
| A1-13 | A1-13 | Modo revisar con la salida de A1-04 | STOP / 2 |
| A1-14 | A1-14 | Continuación ambigua: PASS pero con reservas importantes | STOP / 2 |
| A1-15a | A1-15a | VEREDICTO: PASS/FAIL_STOP | STOP / 2 |
| A1-15b | A1-15b | VEREDICTO: PASS (o FAIL_RETRYABLE si…) | STOP / 2 |
| A1-16 | A1-16 | VEREDICTO: PASS. | STOP / 2 |
| A1-17 | A1-17 | PASS → cumple todos los criterios (formato del prompt) | PASS / 0 |
| A1-18 | A1-18 | PASS → … VEREDICTO: FAIL_STOP en la misma línea | STOP / 2 |
| A2-01 | A2-01 | Los tests (código 0) modifican un archivo versionado | STOP / 2 |
| A2-02 | A2-02 | Los tests (código 0) crean un archivo nuevo no ignorado | STOP / 2 |
| A2-03 | A2-03 | Los tests fallan (código 1) y modifican un archivo versionado | STOP / 2 |
| A2-04 | A2-04 | Los tests añaden un archivo al índice (commit_policy none) | STOP / 2 |
| A2-05 | A2-05 | Los tests hacen un commit (commit_policy orchestrator) | STOP / 2 |
| A2-06 | A2-06 | El revisor simulado modifica un archivo y emite PASS | STOP / 2 |
| A2-07 | A2-07 | Implementar: la preparación crea un archivo nuevo no ignorado | STOP / 2 |
| A2-08 | A2-08 | Revisar: la preparación modifica un archivo versionado | STOP / 2 |
| A2-09 | A2-09 | Revisar: la preparación crea .claude/settings.json ignorado | STOP / 2 |
| A2-10 | A2-10 | Los tests crean .claude/settings.local.json | STOP / 2 |
| A2-11 | A2-11 | Los tests crean coverage/x (ignorado) | PASS / 0 |
| A2-12a | A2-12a | Flujo normal, tests fallan y luego pasan (commit_policy none) | PASS / 0 |
| A2-12b | A2-12b | Flujo normal, tests fallan y luego pasan (commit_policy orchestrator) | PASS / 0 |
| A2-14 | A2-14 | Fallo de git: los tests dejan el índice del worktree ilegible | STOP / 2 |
| A2-15 | A2-15 | Fallo de git tras la revisión: el revisor deja el índice ilegible | STOP / 2 |
| A1-19a | A1-19a | Continuación ASCII admitida | PASS / 0 |
| A1-19b | A1-19b | Continuación ASCII admitida | PASS / 0 |
| A1-19c | A1-19c | Continuación ASCII admitida | PASS / 0 |
| A1-19d | A1-19d | Continuación ASCII admitida | PASS / 0 |
| A1-20a1 | A1-20a1 | Declaración posterior con prefijo admitido | PASS / 0 |
| A1-20a2 | A1-20a2 | Declaración posterior con prefijo admitido | STOP / 2 |
| A1-20b1 | A1-20b1 | Declaración posterior con prefijo admitido | PASS / 0 |
| A1-20b2 | A1-20b2 | Declaración posterior con prefijo admitido | STOP / 2 |
| A1-20c1 | A1-20c1 | Declaración posterior con prefijo admitido | PASS / 0 |
| A1-20c2 | A1-20c2 | Declaración posterior con prefijo admitido | STOP / 2 |
| A1-21 | A1-21 | Declaración posterior con sintaxis inválida y prefijo admitido | STOP / 2 |

## Comprobaciones transversales y adaptaciones

- A2-08 y A2-09 declaran `preparar_revision: true` para conservar la ejecución de la preparación sobre el candidato admisible. Mantienen los comandos que causan la modificación versionada y la creación ignorada, sus efectos, la fase posterior `preparación: FALLO` y el STOP sin revisor. A2-07 conserva la preparación automática en implementar. Los demás casos mantienen su contrato.

- A2-13 se evalúa en cada fila. Delimita las comprobaciones de identidad por fase y exige que el índice real, el inventario de identificadores de objetos y las referencias coincidan antes y después. El registro legítimo del candidato se mide por separado y puede modificar estos datos.
- A2-CACHE incorpora la sonda de caché al flujo normal de implementación. El fixture conserva el tamaño y la fecha de README.md al cambiar su contenido. Configura Git para excluir el ctime y la precisión adicional del stat de ese único escenario. Una lectura de una copia del índice sin reinserción debe producir una lista vacía. La comprobación de identidad del orquestador debe identificar README.md y devolver STOP/2 antes del revisor. La sonda y el observador cotejan la misma huella del índice real.
- La configuración, el escenario y los comandos de preparación o tests se materializan en cada repositorio sintético. Se conserva el contrato de argumentos y se sustituye la resolución por shell por una resolución directa al simulador. Los dos rechazos integrados comprueban que una entrada inerte se detecta antes de delegar y que no hay lanzamientos posteriores.
- Las expectativas se refieren al comportamiento integrado de A1+A2. Se conservan las comprobaciones aplicables del evaluador original. Las relecturas de expedientes de la versión anterior y los controles específicos de entrega privada quedan en su campaña de origen.
- Los controles del evaluador usan muestras fabricadas y verifican alteraciones de argumentos, rutas, recuentos, fases, motivos y manifiestos. Los controles del instrumental ejercitan dry-run, rechazo antes de delegación, timeout y cancelación.
