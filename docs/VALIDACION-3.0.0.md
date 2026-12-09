# Validación operativa pendiente de HandoffCircuit 3.0.0

Estado: **plan propuesto, no ejecutado ni autorizado para ejecución** · 9 de diciembre de 2026.
Seguimiento: [#4](https://github.com/ArlanzaCapital/handoff-circuit/issues/4). Límites aceptados: [#2](https://github.com/ArlanzaCapital/handoff-circuit/issues/2). Evolución futura: [#15](https://github.com/ArlanzaCapital/handoff-circuit/issues/15).

## 1. Baseline y alcance

Validar la release oficial [v3.0.0](https://github.com/ArlanzaCapital/handoff-circuit/releases/tag/v3.0.0), commit `267083906e4e0a3d6160dae3fcde8584965920ff`, blob del motor `b4b85884aa1acfbe94469fc77b529feadf553286`. SHA-256 declarado en la release: `5886bfb455d4a80c85646f45934f01ba14c47021cfed1650c50dd187a8ba02eb`; cotejar los bytes localmente antes de cualquier ensayo.

Evidencia previa: CI simulada conforme Windows/Ubuntu, demo Windows 69/69 y WSL2 70/70 según las notas de release. Los ensayos Windows nativo/Codex terminaron en STOP; WSL2 acreditó el aislamiento determinista de Codex en el alcance ensayado, no el aislamiento efectivo de Claude ni los cruces reales. No repetir campañas simuladas sin motivo ni extrapolar resultados de una plataforma a otra.

No modificar el motor, dependencias, tag, cuentas, configuración global ni permisos para obtener PASS. No probar con proyectos privados, información sensible, repositorios hostiles ni sistemas compartidos. La fase C, la GUI y 3.1.0 quedan fuera. No se autoriza difusión ni integración.

## 2. Secuencia y puertas de autorización

| Bloque | Objetivo | Evidencia y criterio de avance |
|---|---|---|
| V0 | Identidad, instalación y entorno (WSL2 prioritario) | Fijar release, hash, Node/Git/CLI, procedencia de ejecutables, configuración y credenciales mínimas separadas; inventariar antecedentes y STOP de Windows. Comprobar instrucciones desde una copia limpia, sin llamadas a modelos. Cualquier ejecución de diagnósticos requiere autorización del entorno. |
| V1 | Claude efectivo en WSL2 | Prueba discriminante sobre recursos sintéticos dentro/fuera del worktree, escritura y lectura según rol, sin tocar datos reales. Registrar intento, denegación observada y efectos externos; si el agente no intenta la operación, INCONCLUSO. No convertir una denegación puntual en garantía general. |
| V2 | Cruces reales WSL2 | Repositorio desechable y tarea mínima con tests congelados; Claude implementador/Codex revisor y viceversa. Verificar plan aprobado, identidad, diff de alcance, tests discriminantes, registro de sesión, veredicto, manifiesto y baseline intacto. PASS solo si evidencia y oráculo independientes concuerdan. |
| V3 | Modos y paradas focales | revisar e investigar; aprobación ausente/incorrecta o deriva material (cero lanzamientos de trabajo), rechazo de configuración de agente, fallo de tests, timeout/cancelación y lectura efectiva del log completo de A4 por Claude. Reutilizar pruebas estructurales ya acreditadas; escoger casos pendientes que aporten evidencia nueva. |
| V4 | Windows nativo, condicionado | Reproducir focalmente el STOP previo únicamente si existe una hipótesis y una prueba discriminante; usar el [protocolo Windows](../pruebas/PRUEBA-WINDOWS.md) como catálogo, no como orden de ejecutar todo. No relajar controles. Si permanece STOP, documentar plataforma/combinación no acreditada. |
| V5 | Adopción y cierre | Usuario nuevo en entorno limpio, instalación y demo sin credenciales, instrucciones EN/ES y revisión global de secretos/perímetro por separado. Conciliar evidencias y emitir dictamen con límites por combinación. |

V0 se propone como primera autorización independiente; V1, V2, V3 y V4 requieren autorización explícita y presupuesto por bloque, con resultado de la puerta anterior revisado. V5 no habilita publicación adicional ni promoción. V4 no bloquea la acreditación específica de WSL2, pero impide declarar compatibilidad nativa general.

## 3. Diseño previo y presupuesto

Antes de cada bloque real: fijar hipótesis, entorno aislado externo cuando sea necesario, fixture, oráculo, comandos permitidos, número máximo de invocaciones, iteraciones, duración y consumo máximo de cuota/créditos aprobado por el propietario; si el proveedor no expone coste exacto, distinguir estimación, consumo observado y coste no acreditado. Propuesta inicial para V1: hasta dos invocaciones de trabajo; V2: una iteración por cruce, hasta cuatro invocaciones de trabajo en total. Sin reintentos automáticos; un nuevo intento exige decisión y presupuesto adicional. V3 y V4 se presupuestarán tras V1/V2, evitando campañas completas por defecto. Los límites son propuestas, no autorización.

Cada ejecución real requiere dry-run del packet/configuración concretos, revisión humana del plan, registro externo del ID y SHA-256 íntegro, recuperación del valor registrado para ejecutar. No alimentar automáticamente la huella recién calculada a la ejecución. El dry-run puede invocar las CLI para diagnósticos de versión: no equivale a ausencia de procesos ni a aislamiento. Fijar SHA completos del baseline/candidato; cambios materiales requieren nueva aprobación. El hash acredita correspondencia, no autentica al aprobador ni congela toda dependencia externa.

## 4. Expediente, parada y dictamen

Conservar localmente identidad del motor y fixture, versiones, comandos, plan y aprobación externa, códigos de salida, antes/después de recursos de control, logs completos, diffs, resultados de tests, sesiones, veredicto y manifiesto. Verificar hashes y ausencia de mutaciones no autorizadas; no publicar expedientes brutos ni secretos. Separar parámetros/modelo solicitado, observado y efectivo (si el proveedor no lo acredita, indicarlo).

STOP ante acceso o mutación no autorizados, cambios de tests, discrepancia de aprobación, configuración imprevista, agotamiento del presupuesto, proceso residual no controlado, exposición de datos, o evidencia insuficiente para seguir con seguridad. No asumir contención del SO por el worktree ni ocultar STOP esperados; no interpretar que un estado STOP acredita por sí solo la causa esperada.

Dictamen por caso y plataforma: APTO (oráculo y evidencia conformes), NO APTO (contradicción material) o INCONCLUSO (evidencia insuficiente); incluir no ejecutados, limitaciones y correcciones imprescindibles. Una revisión favorable no autoriza merge. La coordinación decide si proponer una autorización posterior, sin declarar validación universal. Actualizar #4 solo con evidencia y criterio de cierre efectivo. No cerrar sus hitos de secretos/perímetro o adopción por el mero éxito de los cruces.
