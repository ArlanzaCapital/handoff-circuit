# Migración A3 · aprobación del plan de ejecución

## Cambio para el propietario

En los tres modos, ejecuta primero el dry-run con el packet y la selección de configuración que usarás después. Revisa el JSON mostrado, el contenido del packet, los SHA Git, comandos, omisiones, roles, permisos solicitados, política de commits y destinos. Aplica la [política de confianza](../README.es.md#seguridad-y-limitaciones-conocidas) antes del dry-run, incluidas las CLI invocadas para consultar sus versiones. Revisa también los documentos externos con autoridad, la configuración heredada y el código al que esta delega. Los comandos se muestran y guardan completos. Mantén fuera de ellos contraseñas, tokens y otros secretos.

~~~powershell
node $O $Packet --config $Config --dry-run
# Tras revisar el plan, recupera los 64 caracteres del registro aprobado.
$PlanAprobado = '<PLAN_SHA256 aprobado por el propietario>'
node $O $Packet --config $Config --approved-sha256 $PlanAprobado
~~~

Con descubrimiento automático, omite la opción de configuración en ambos comandos. Seleccionar explícitamente el mismo archivo cambia la procedencia. Una referencia mutable permite diagnosticar el commit actual en dry-run. Fija el SHA completo en el packet y repite la vista previa para obtener una huella aprobable.

## Automatizaciones y compatibilidad

Conserva el ID y el PLAN_SHA256 completo en el registro externo de aprobación. Pasa el valor registrado como un único argumento. Comprueba el código de salida del dry-run y la presencia de una sola línea PLAN_SHA256 de 64 dígitos hexadecimales. Alimentar automáticamente la ejecución con una huella recién calculada elimina la intervención del propietario. Ante un desacuerdo o un cambio material, vuelve a revisar y aprobar antes de ejecutar. Esto incluye cambios en dependencias, configuración heredada o entorno que pueden quedar fuera de la huella.

El argumento pasa a ser obligatorio en una interfaz que antes ejecutaba sin él. Los lanzadores existentes dejan de funcionar hasta que transporten la huella previamente aprobada. La versión publicada 3.0.0 incluye este contrato. Antes de usar una skill o el bloque 05a con esa revisión, comprueba que enseña a revisar la procedencia y el plan efectivo, registrar el ID y la huella completa, y recuperar ese valor para el comando final. Un prefijo del hash del packet sirve para identificar ese archivo en una conversación, pero resulta insuficiente para ejecutar.

## Verificación independiente

El archivo plan.json contiene el JSON compacto del esquema handoff-circuit/plan/1, codificado en UTF-8 sin BOM, seguido de un LF. Los objetos se reconstruyen ordenando las claves por unidades UTF-16 y se serializan con JSON.stringify de ECMAScript, que enumera primero las claves que son índices de array, en orden ascendente. Los arrays conservan el orden. La serialización escapa además controles C1, caracteres de control bidireccional y U+2028/U+2029. Para verificar los bytes almacenados puedes usar directamente:

~~~powershell
(Get-FileHash -LiteralPath .\plan.json -Algorithm SHA256).Hash
~~~

Coteja la salida completa con la aprobación externa, con recibida y recalculada de aprobacion.json y con el manifiesto. El plan identifica los bytes originales del packet y del archivo de configuración, incluso cambios de fin de línea. La configuración efectiva contiene las opciones reconocidas combinadas con sus valores por defecto. El hash del archivo original cubre también sus campos no consumidos. Cuando se aplican exclusivamente valores por defecto, ruta y hash del archivo son nulos. El repositorio se identifica por su ruta local canónica. El plan también vincula el emplazamiento y los bytes del script. Mover el proyecto, la configuración o el orquestador puede exigir aprobar otro plan.

resultado.md separa correspondencia preventiva, resultado técnico, aprobación humana y límites. Las evidencias de candidato, tests, revisión, sesiones y manifiesto siguen formando parte del expediente. Un STOP de validación puede ocurrir antes de crear la carpeta de resultados. Su diagnóstico queda en la salida del proceso.

## Alcance de la comprobación

El proceso lee cada entrada una vez para calcular su huella y analizar los mismos bytes. Trabaja con el cuerpo del packet y la configuración ya analizados. La lectura final del packet original sirve para avisar de cambios. Las versiones de las CLI se consultan como diagnóstico durante el dry-run y se registran en la ejecución admitida. Son texto observado en otro proceso. Por ello quedan fuera de la huella, junto con UUID, nombres y rutas de salida por iteración, servidores MCP descubiertos, actividad y modelo efectivo. El plan muestra marcadores para las partes de los argumentos que se completan durante la ejecución.

La identidad del script corresponde a los bytes que se pudieron leer de su ruta al construir el plan. Existe una carrera con la carga previa del módulo por Node. El propietario conserva la responsabilidad sobre su instalación. El mecanismo tampoco congela el contenido leído por los comandos, las dependencias, los tests, las referencias externas, la resolución de ejecutables por el shell, las variables de entorno ni los ajustes heredados. Otro proceso con acceso de escritura puede cambiar rutas, archivos, Git o el expediente. Recrear un repositorio en la misma ruta con los mismos commits puede reproducir la identidad local. Un SHA igual demuestra correspondencia de bytes frente a una referencia de confianza. La identidad y voluntad del aprobador, la custodia del registro y la decisión de integrar siguen perteneciendo al procedimiento externo.


## Correcciones tras revisión independiente

La huella es reutilizable si se recrean las condiciones materiales del plan. El orquestador no la consume ni registra su revocación. Conserva el procedimiento externo de aprobación para cada ejecución. El plan vincula varias rutas mediante su representación registrada. Dos formas equivalentes pueden producir distintas huellas y requerir otra aprobación.

Los timeouts en minutos se convierten por suelo a milisegundos. El plan muestra en `timeoutsMs` el valor entero que se programa, entre 1 y 2147483647 ms. Los límites de iteraciones y caracteres exigen enteros positivos seguros. max_iteraciones en el packet admite dígitos decimales. Los errores de sintaxis JSON se distinguen de los errores de configuración, que indican la ruta de la clave. Los avisos identifican claves desconocidas. El hash sigue cubriendo el archivo entero y la configuración efectiva contiene las opciones consumidas.

En Windows se rechazan comillas dobles, porcentajes, signos de exclamación y controles C0/C1 y DEL en modelos, herramientas adicionales y argumentos que se pasan a cmd.exe, incluida la ruta de salida de Codex. También se rechaza una barra inversa final si el argumento necesita comillas. Los espacios y metacaracteres como ampersand, paréntesis o barra vertical se transmiten entre comillas cuando aparecen en argumentos admitidos. En Windows, si se selecciona Codex, una ruta de salida con `%` o `!` se rechaza al construir el plan, también en dry-run. Usa una ruta compatible y somete el plan resultante a aprobación. Los comandos de preparación y tests conservan la interpretación del shell. La resolución de CLI, los shims de terceros y el entorno de ejecución siguen sujetos a las limitaciones anteriores.

Un dry-run aprobable termina con una sola línea PLAN_SHA256, tras las consultas de versión. Las entradas y el texto diagnóstico se muestran con sus caracteres de control escapados. La salida 0 también cubre una vista solo diagnóstica con referencias mutables. En ese caso fija los SHA completos y repite la vista. Una discrepancia devuelve STOP y requiere revisar el plan actualizado. Los códigos 1, 2 y 3 corresponden a FAIL, STOP de validación (incluidas opciones desconocidas o duplicadas) o del flujo, y error interno o de uso no tratado como STOP.

El clon local base de A3 es independiente de las copias anteriores. Su worktree A3 comparte los objetos y las referencias Git con ese clon y tiene su propio índice y árbol de trabajo.
