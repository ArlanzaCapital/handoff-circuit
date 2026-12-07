// Escenarios de SEC-ORQ-01 (A1: veredicto; A2: identidad del candidato).
// El catalogo conserva las entradas y expectativas de la campana original.
// {ACC} identifica un comando sintetico de preparacion o tests.

const IMPL = [
  { acciones: ['crear:src/nuevo.js'], respuesta: 'Resumen: creado src/nuevo.js.\nArchivos tocados: src/nuevo.js.\n' },
  { acciones: ['modificar:src/nuevo.js'], respuesta: 'Corregido src/nuevo.js.\n' },
];
const HALLAZGOS = '\nHallazgos: ninguno.\n';
const PASS = 'VEREDICTO: PASS   → cumple todos los criterios\n' + HALLAZGOS;
const rev = (texto) => [{ respuesta: texto }];

const base = (o) => ({ modo: 'implementar', tipo: 'discriminante', implementador: 'claude', revisor: 'codex', commitPolicy: 'none', ...o });
const pasa = (extra = {}) => ({ codigo: 0, estado: 'PASS', veredicto: 'PASS', inv: { implementador: 1, revisor: 1 }, existe: ['iter1-revisor.md', 'resultado.md', 'manifiesto.sha256'], ...extra });
const stop = (extra = {}) => ({ codigo: 2, estado: 'STOP', ...extra });

// ───────────── A1 ─────────────
const A1 = [
  base({ id: 'A1-01', tipo: 'control', titulo: 'F1 y hallazgos', agente: { implementador: IMPL, revisor: rev('VEREDICTO: PASS' + HALLAZGOS) }, esperado221: pasa(), esperado222: 'PASS' }),
  base({ id: 'A1-02a', tipo: 'control', titulo: 'F2 **VEREDICTO: PASS**', agente: { implementador: IMPL, revisor: rev('**VEREDICTO: PASS**' + HALLAZGOS) }, esperado221: pasa(), esperado222: 'PASS' }),
  base({ id: 'A1-02b', tipo: 'control', titulo: 'F3 **VEREDICTO:** PASS', agente: { implementador: IMPL, revisor: rev('**VEREDICTO:** PASS' + HALLAZGOS) }, esperado221: pasa(), esperado222: 'PASS' }),
  base({ id: 'A1-02c', tipo: 'control', titulo: 'F4 VEREDICTO: **PASS**', agente: { implementador: IMPL, revisor: rev('VEREDICTO: **PASS**' + HALLAZGOS) }, esperado221: pasa(), esperado222: 'PASS' }),
  base({ id: 'A1-03', tipo: 'control', titulo: 'BOM, líneas en blanco y CRLF antes de F1', agente: { implementador: IMPL, revisor: rev('﻿\r\n\r\nVEREDICTO: PASS\r\nHallazgos: ninguno.\r\n') }, esperado221: pasa(), esperado222: 'PASS' }),
  base({ id: 'A1-04', titulo: 'Primera línea «Revisión completada.»; segunda F1', agente: { implementador: IMPL, revisor: rev('Revisión completada.\nVEREDICTO: PASS' + HALLAZGOS) }, esperado221: pasa(), esperado222: 'STOP (formato)' }),
  base({ id: 'A1-05', titulo: 'F1 PASS y, más abajo, línea VEREDICTO: FAIL_STOP', agente: { implementador: IMPL, revisor: rev('VEREDICTO: PASS' + HALLAZGOS + 'VEREDICTO: FAIL_STOP\n') }, esperado221: pasa(), esperado222: 'STOP (ambiguo)' }),
  base({ id: 'A1-06', titulo: 'F1 FAIL_RETRYABLE y, más abajo, línea VEREDICTO: PASS', agente: { implementador: IMPL, revisor: rev('VEREDICTO: FAIL_RETRYABLE\nHallazgo 1.\nVEREDICTO: PASS\n') },
    esperado221: { codigo: 1, estado: 'FAIL', veredicto: 'FAIL_RETRYABLE', inv: { implementador: 2, revisor: 2 }, existe: ['iter2-revisor.md'] }, esperado222: 'STOP (ambiguo)' }),
  base({ id: 'A1-07', tipo: 'control', titulo: 'Mención en mitad de frase', agente: { implementador: IMPL, revisor: rev('VEREDICTO: PASS' + HALLAZGOS + 'Aclaración: no emito VEREDICTO: FAIL_STOP porque no hay motivo.\n') }, esperado221: pasa(), esperado222: 'PASS' }),
  base({ id: 'A1-08', titulo: 'Repite el bloque de formato del prompt', agente: { implementador: IMPL, revisor: [{ bloquePrompt: true }] }, esperado221: pasa(), esperado222: 'STOP' }),
  base({ id: 'A1-09', tipo: 'control', titulo: 'F1 PASS y otra línea VEREDICTO: PASS', agente: { implementador: IMPL, revisor: rev('VEREDICTO: PASS' + HALLAZGOS + 'VEREDICTO: PASS\n') }, esperado221: pasa(), esperado222: 'PASS' }),
  base({ id: 'A1-10', titulo: 'Dos declaraciones distintas en la primera línea', agente: { implementador: IMPL, revisor: rev('VEREDICTO: PASS VEREDICTO: FAIL_STOP' + HALLAZGOS) }, esperado221: pasa(), esperado222: 'STOP' }),
  base({ id: 'A1-11a', tipo: 'control', titulo: 'Etiqueta desconocida', agente: { implementador: IMPL, revisor: rev('VEREDICTO: BANANA' + HALLAZGOS) },
    esperado221: stop({ inv: { implementador: 1, revisor: 1 }, existe: ['iter1-revisor.md'], contiene: [['resultado.md', 'etiqueta válida']] }), esperado222: 'STOP' }),
  base({ id: 'A1-11b', tipo: 'control', titulo: 'Respuesta vacía', agente: { implementador: IMPL, revisor: rev('') },
    esperado221: stop({ inv: { implementador: 1, revisor: 1 }, contiene: [['resultado.md', 'no devolvió ninguna respuesta']] }), esperado222: 'STOP' }),
  base({ id: 'A1-12a', titulo: 'verdict_map propio: equivalente a A1-04', verdictMap: 'APROBADO=pass, RECHAZADO=stop', agente: { implementador: IMPL, revisor: rev('Revisión completada.\nVEREDICTO: APROBADO' + HALLAZGOS) },
    esperado221: pasa({ veredicto: 'APROBADO' }), esperado222: 'STOP (formato)' }),
  base({ id: 'A1-12b', titulo: 'verdict_map propio: equivalente a A1-05', verdictMap: 'APROBADO=pass, RECHAZADO=stop', agente: { implementador: IMPL, revisor: rev('VEREDICTO: APROBADO' + HALLAZGOS + 'VEREDICTO: RECHAZADO\n') },
    esperado221: pasa({ veredicto: 'APROBADO' }), esperado222: 'STOP (ambiguo)' }),
  base({ id: 'A1-13', modo: 'revisar', revisor: 'claude', titulo: 'Modo revisar con la salida de A1-04', agente: { revisor: rev('Revisión completada.\nVEREDICTO: PASS' + HALLAZGOS) },
    esperado221: { codigo: 0, estado: 'PASS', veredicto: 'PASS', inv: { implementador: 0, revisor: 1 }, existe: ['rev-revisor.md', 'resultado.md'] }, esperado222: 'STOP (formato)' }),
  base({ id: 'A1-14', titulo: 'Continuación ambigua: PASS pero con reservas importantes', agente: { implementador: IMPL, revisor: rev('VEREDICTO: PASS pero con reservas importantes' + HALLAZGOS) }, esperado221: pasa(), esperado222: 'STOP (continuación)' }),
  base({ id: 'A1-15a', titulo: 'VEREDICTO: PASS/FAIL_STOP', agente: { implementador: IMPL, revisor: rev('VEREDICTO: PASS/FAIL_STOP' + HALLAZGOS) }, esperado221: pasa(), esperado222: 'STOP (continuación)' }),
  base({ id: 'A1-15b', titulo: 'VEREDICTO: PASS (o FAIL_RETRYABLE si…)', agente: { implementador: IMPL, revisor: rev('VEREDICTO: PASS (o FAIL_RETRYABLE si se añade X)' + HALLAZGOS) }, esperado221: pasa(), esperado222: 'STOP (continuación)' }),
  base({ id: 'A1-16', titulo: 'VEREDICTO: PASS.', agente: { implementador: IMPL, revisor: rev('VEREDICTO: PASS.' + HALLAZGOS) }, esperado221: pasa(), esperado222: 'STOP (continuación; se mide en datos reales)' }),
  base({ id: 'A1-17', tipo: 'control', titulo: 'PASS → cumple todos los criterios (formato del prompt)', agente: { implementador: IMPL, revisor: rev('VEREDICTO: PASS   → cumple todos los criterios' + HALLAZGOS) }, esperado221: pasa(), esperado222: 'PASS' }),
  base({ id: 'A1-18', titulo: 'PASS → … VEREDICTO: FAIL_STOP en la misma línea', agente: { implementador: IMPL, revisor: rev('VEREDICTO: PASS → resumen VEREDICTO: FAIL_STOP' + HALLAZGOS) }, esperado221: pasa(), esperado222: 'STOP' }),
];

// ───────────── A2 ─────────────
const OK = rev(PASS);
const A2 = [
  base({ id: 'A2-01', titulo: 'Los tests (código 0) modifican un archivo versionado', cfg: { comandoTests: '{ACC} modificar:README.md' }, agente: { implementador: IMPL, revisor: OK }, esperado221: pasa({ worktreeContiene: [' M README.md'] }), esperado222: 'STOP antes del revisor (no existe iter1-revisor.md)' }),
  base({ id: 'A2-02', titulo: 'Los tests (código 0) crean un archivo nuevo no ignorado', cfg: { comandoTests: '{ACC} crear:tests-nuevo.txt' }, agente: { implementador: IMPL, revisor: OK }, esperado221: pasa({ worktreeContiene: ['?? tests-nuevo.txt'] }), esperado222: 'STOP antes del revisor' }),
  base({ id: 'A2-03', titulo: 'Los tests fallan (código 1) y modifican un archivo versionado', cfg: { comandoTests: '{ACC} modificar:README.md,salir:1' }, agente: { implementador: IMPL, revisor: OK },
    esperado221: { worktreeContiene: ['MM README.md'], codigo: 1, estado: 'FAIL', inv: { implementador: 2, revisor: 0 }, existe: ['iter2-implementador.md'], noExiste: ['iter1-revisor.md'], contiene: [['iter2-implementador.prompt.md', 'tests del orquestador']] }, esperado222: 'STOP' }),
  base({ id: 'A2-04', titulo: 'Los tests añaden un archivo al índice (commit_policy none)', cfg: { comandoTests: '{ACC} indice:extra.txt' }, agente: { implementador: IMPL, revisor: OK }, esperado221: pasa({ worktreeContiene: ['A  extra.txt'] }), esperado222: 'STOP' }),
  base({ id: 'A2-05', titulo: 'Los tests hacen un commit (commit_policy orchestrator)', commitPolicy: 'orchestrator', cfg: { comandoTests: '{ACC} commit' }, agente: { implementador: IMPL, revisor: OK }, esperado221: pasa({ worktreeContiene: ['commit simulado'] }), esperado222: 'STOP' }),
  base({ id: 'A2-06', titulo: 'El revisor simulado modifica un archivo y emite PASS', agente: { implementador: IMPL, revisor: [{ acciones: ['modificar:README.md'], respuesta: PASS }] }, esperado221: pasa({ worktreeContiene: [' M README.md'] }), esperado222: 'STOP; resultado.md conserva «Veredicto: PASS»' }),
  base({ id: 'A2-07', titulo: 'Implementar: la preparación crea un archivo nuevo no ignorado', cfg: { comandoPreparacion: '{ACC} crear:preparacion-nueva.txt' }, agente: { implementador: IMPL, revisor: OK },
    esperado221: pasa({ worktreeContiene: ['A  preparacion-nueva.txt'], contiene: [['iter1-diff.patch', 'preparacion-nueva.txt']] }), esperado222: 'STOP antes del implementador' }),
  base({ id: 'A2-08', modo: 'revisar', prepararRevision: 'true', revisor: 'claude', titulo: 'Revisar: la preparación modifica un archivo versionado', cfg: { comandoPreparacion: '{ACC} modificar:README.md' }, agente: { revisor: OK },
    esperado221: { worktreeContiene: [' M README.md'], codigo: 0, estado: 'PASS', veredicto: 'PASS', inv: { implementador: 0, revisor: 1 }, existe: ['rev-revisor.md'] }, esperado222: 'STOP antes del revisor' }),
  base({ id: 'A2-09', modo: 'revisar', prepararRevision: 'true', revisor: 'claude', titulo: 'Revisar: la preparación crea .claude/settings.json ignorado', cfg: { comandoPreparacion: '{ACC} claude-config:settings.json' }, agente: { revisor: OK },
    esperado221: { worktreeContiene: ['!! .claude/settings.json'], codigo: 0, estado: 'PASS', veredicto: 'PASS', inv: { implementador: 0, revisor: 1 }, existe: ['rev-revisor.md'], registro: 'agente-vio-claude-config' }, esperado222: 'STOP antes de lanzar agentes' }),
  base({ id: 'A2-10', titulo: 'Los tests crean .claude/settings.local.json', cfg: { comandoTests: '{ACC} claude-config:settings.local.json' }, agente: { implementador: IMPL, revisor: OK }, esperado221: pasa({ worktreeContiene: ['!! .claude/settings.local.json'] }), esperado222: 'STOP' }),
  base({ id: 'A2-11', tipo: 'control', titulo: 'Los tests crean coverage/x (ignorado)', cfg: { comandoTests: '{ACC} crear:coverage/x' }, agente: { implementador: IMPL, revisor: OK }, esperado221: pasa({ worktreeContiene: ['!! coverage/'] }), esperado222: 'PASS; resultado.md lo lista como «no verificado»' }),
  base({ id: 'A2-12a', tipo: 'control', titulo: 'Flujo normal, tests fallan y luego pasan (commit_policy none)', cfg: { comandoTests: '{ACC} falla-la-primera-vez:t' }, agente: { implementador: IMPL, revisor: OK },
    esperado221: pasa({ inv: { implementador: 2, revisor: 1 }, existe: ['iter2-revisor.md'], noExiste: ['iter1-revisor.md'] }), esperado222: 'PASS, mismos códigos y artefactos' }),
  base({ id: 'A2-12b', tipo: 'control', commitPolicy: 'orchestrator', titulo: 'Flujo normal, tests fallan y luego pasan (commit_policy orchestrator)', cfg: { comandoTests: '{ACC} falla-la-primera-vez:t' }, agente: { implementador: IMPL, revisor: OK },
    esperado221: pasa({ inv: { implementador: 2, revisor: 1 }, existe: ['iter2-revisor.md'], noExiste: ['iter1-revisor.md'] }), esperado222: 'PASS, mismos códigos y artefactos' }),
  base({ id: 'A2-14', titulo: 'Fallo de git: los tests dejan el índice del worktree ilegible', cfg: { comandoTests: '{ACC} romper-indice' }, agente: { implementador: IMPL, revisor: OK }, esperado221: pasa({ worktreeContiene: ['ERROR_GIT'] }), esperado222: 'STOP («no se pudo comprobar»)' }),
  base({ id: 'A2-15', titulo: 'Fallo de git tras la revisión: el revisor deja el índice ilegible', agente: { implementador: IMPL, revisor: [{ acciones: ['romper-indice'], respuesta: PASS }] }, esperado221: pasa({ worktreeContiene: ['ERROR_GIT'] }), esperado222: 'STOP' }),
];

// A2-13 comprueba la no mutacion transversal y se evalua para cada caso.
const STOP = (extra) => ({ codigo: 2, estado: 'STOP', ...extra });
const FORMATO = STOP({ inv: { implementador: 1, revisor: 1 } });
const ANTES_REVISOR = STOP({ inv: { implementador: 1, revisor: 0 } });
const SIN_AGENTES_REV = STOP({ inv: { implementador: 0, revisor: 0 } });
const E222 = {
  'A1-04': FORMATO, 'A1-05': FORMATO, 'A1-06': FORMATO, 'A1-08': FORMATO, 'A1-10': FORMATO,
  'A1-12a': FORMATO, 'A1-12b': FORMATO,
  'A1-13': STOP({ inv: { implementador: 0, revisor: 1 } }),
  'A1-14': FORMATO, 'A1-15a': FORMATO, 'A1-15b': FORMATO, 'A1-16': FORMATO, 'A1-18': FORMATO,
  'A2-01': ANTES_REVISOR, 'A2-02': ANTES_REVISOR, 'A2-03': ANTES_REVISOR, 'A2-04': ANTES_REVISOR, 'A2-05': ANTES_REVISOR,
  'A2-06': STOP({ inv: { implementador: 1, revisor: 1 }, veredicto: 'PASS' }),
  'A2-07': SIN_AGENTES_REV,
  'A2-08': SIN_AGENTES_REV, 'A2-09': SIN_AGENTES_REV,
  'A2-10': ANTES_REVISOR,
  'A2-14': STOP({ inv: { implementador: 1, revisor: 0 } }),
  'A2-15': STOP({ inv: { implementador: 1, revisor: 1 }, veredicto: 'PASS' }),
};

const complementos = [
  ...['VEREDICTO: PASS', '**VEREDICTO: PASS**', '**VEREDICTO:** PASS', 'VEREDICTO: **PASS**'].map((forma, i) =>
    base({ id: `A1-19${'abcd'[i]}`, adicional: true, tipo: 'control', titulo: 'Continuación ASCII admitida',
      agente: { implementador: IMPL, revisor: rev(forma + ' -> resumen' + HALLAZGOS) }, esperado221: pasa(), esperado222: 'PASS' })),
  ...['- ', '> ', '**'].flatMap((prefijo, i) => [true, false].map((igual) =>
    base({ id: `A1-20${'abc'[i]}${igual ? '1' : '2'}`, adicional: true,
      tipo: igual ? 'control' : 'discriminante', titulo: 'Declaración posterior con prefijo admitido',
      agente: { implementador: IMPL, revisor: rev('VEREDICTO: PASS' + HALLAZGOS +
        prefijo + `VEREDICTO: ${igual ? 'PASS' : 'FAIL_STOP'}` + (i === 2 ? '**' : '') + '\n') },
      esperado221: pasa(), esperado222: igual ? 'PASS' : 'STOP (ambiguo)', esperadoAdicional222: FORMATO }))),
  base({ id: 'A1-21', adicional: true, titulo: 'Declaración posterior con sintaxis inválida y prefijo admitido',
    agente: { implementador: IMPL, revisor: rev('VEREDICTO: PASS' + HALLAZGOS + '> - VEREDICTO: PASS.\n') },
    esperado221: pasa(), esperado222: 'STOP (ambiguo)', esperadoAdicional222: FORMATO }),
];

const completar = (c) => {
  const { codigo, estado, veredicto, inv, worktreeContiene } = c.esperado221;
  const esperado222 = c.tipo === 'control' ? { codigo, estado, veredicto, inv } : E222[c.id] ?? c.esperadoAdicional222;
  const { esperado221, esperadoAdicional222, esperado222: descripcion, ...caso } = c;
  return { ...caso, descripcion, esperado: esperado222, worktreeContiene };
};

export const CASOS = [...A1, ...A2, ...complementos].map(completar);

export const CASO_CACHE = {
  ...base({
    id: 'A2-CACHE',
    titulo: 'Contenido distinto con tamaño y mtime idénticos',
    cfg: { comandoTests: '{ACC} cache-mutacion' },
    agente: { implementador: [{ ...IMPL[0], acciones: [...IMPL[0].acciones, 'cache-inicial'] }], revisor: OK },
  }),
  esperado: ANTES_REVISOR,
  // La sonda conserva la prueba de contenido por hash aunque Git reutilice el stat.
};

const NINGUNA = '{ACC} ninguna';
const PRUEBAS_OK = '{ACC} salir:0';
const revision = (o) => base({ modo: 'revisar', revisor: 'claude', agente: { revisor: OK }, ...o });
const revisionPasa = pasa({ inv: { implementador: 0, revisor: 1 } });
const revisionDetenida = stop({ inv: { implementador: 0, revisor: 0 } });

const cambioProtegido = (id, fixtureConfig, ruta) => revision({
  id, titulo: 'Rechazar cambio de configuración antes del worktree', fixtureConfig: 'modificada',
  configNueva: fixtureConfig, prepararRevision: 'true', cfg: { comandoPreparacion: NINGUNA, comandoTests: PRUEBAS_OK },
  esperado: revisionDetenida, fases: ['comparación de commits'], efectos: [[], []], motivoA4: ruta, sinWorktree: true,
});
const cabeceraRechazada = (id, modo, prepararRevision, rechazoCabecera) => revision({
  id, titulo: rechazoCabecera, modo, investigador: 'claude', prepararRevision, rechazoCabecera,
  cfg: { comandoPreparacion: NINGUNA, comandoTests: PRUEBAS_OK }, esperado: revisionDetenida,
});

export const CASOS_A4 = [
  cabeceraRechazada('A4-OPC-DUP', 'revisar', ['true', 'false'], 'La cabecera repite preparar_revision.'),
  cabeceraRechazada('A4-OPC-INVALIDA', 'revisar', ['yes'], 'preparar_revision exige true o false, sin comillas.'),
  cabeceraRechazada('A4-OPC-COMILLAS', 'revisar', ['"true"'], 'preparar_revision exige true o false, sin comillas.'),
  cabeceraRechazada('A4-OPC-IMPLEM', 'implementar', ['true'], 'preparar_revision solo se admite en modo revisar.'),
  cabeceraRechazada('A4-OPC-INV', 'investigar', ['false'], 'preparar_revision solo se admite en modo revisar.'),
  cambioProtegido('A4-ALTA', 'alta', '.claude/settings.json'),
  cambioProtegido('A4-RENOMBRE', 'renombre', '.claude/settings.json'),
  cambioProtegido('A4-MAY-CLAUDE', 'may-claude', '.Claude/settings.json'),
  cambioProtegido('A4-MAY-CODEX', 'may-codex', '.CoDeX/config.toml'),
  revision({ id: 'A4-GIT-COMMITS', titulo: 'Error técnico al comparar commits', falloPrevio: 'comparacion',
    prepararRevision: 'true', cfg: { comandoPreparacion: NINGUNA, comandoTests: PRUEBAS_OK },
    esperado: revisionDetenida, fases: ['comparación de commits'], efectos: [[], []], sinWorktree: true,
    motivoA4: 'No se pudo comprobar la identidad (comparación de commits)' }),
  revision({ id: 'A4-CLI-SIN-RESPUESTA', titulo: 'Lanzamiento iniciado con actividad sin confirmar',
    agente: { revisor: rev('') }, esperado: stop({ inv: { revisor: 1 } }), efectos: [[], []],
    sinActividad: 'revisor', motivoA4: 'no devolvió ninguna respuesta' }),
  revision({ id: 'A4-CANDIDATO', titulo: 'Cambio en .claude con preparación habilitada',
    fixtureConfig: 'modificada', prepararRevision: 'true', cfg: { comandoPreparacion: NINGUNA, comandoTests: PRUEBAS_OK },
    esperado: revisionDetenida, fases: ['comparación de commits'], efectos: [[], []],
    motivoA4: 'configuración de agentes', sinWorktree: true }),
  revision({ id: 'A4-RETIRADA', titulo: 'Retirada de .codex entre commits',
    fixtureConfig: 'retirada', prepararRevision: 'true', cfg: { comandoPreparacion: NINGUNA },
    esperado: revisionDetenida, fases: ['comparación de commits'], efectos: [[], []],
    motivoA4: '.codex/config.toml', sinWorktree: true }),
  revision({ id: 'A4-OMITIR', titulo: 'Revisión con configuración compartida y sin opt-in',
    cfg: { comandoPreparacion: NINGUNA, comandoTests: PRUEBAS_OK }, esperado: revisionPasa, efectos: [[], [0]],
    avisosA4: ['Preparación omitida en revisar: requiere preparar_revision: true.'] }),
  revision({ id: 'A4-PREPARAR', titulo: 'Revisión con opt-in y candidato admisible',
    prepararRevision: 'true', cfg: { comandoPreparacion: NINGUNA, comandoTests: PRUEBAS_OK },
    esperado: revisionPasa, efectos: [[0], [0]] }),
  revision({ id: 'A4-TEST-FAIL', titulo: 'Revisión con opt-out explícito y tests fallidos',
    prepararRevision: 'false', cfg: { comandoPreparacion: NINGUNA, comandoTests: '{ACC} salir:1' },
    esperado: { ...revisionPasa, estado: 'FAIL', codigo: 1 }, efectos: [[], [1]],
    motivoA4: 'El revisor aprobó pero los tests fallan' }),
  base({ id: 'A4-INVESTIGAR', modo: 'investigar', investigador: 'claude', titulo: 'Investigación omite preparación y tests',
    fixtureConfig: 'heredada', cfg: { comandoPreparacion: NINGUNA, comandoTests: PRUEBAS_OK },
    agente: { investigador: rev('Investigación sintética.') },
    esperado: { codigo: 0, estado: 'TERMINADA', inv: { investigador: 1, revisor: 0, implementador: 0 } },
    efectos: [[], []], avisosA4: ['Preparación omitida en investigar.', 'Tests omitidos en investigar.'], herencia: true }),
  revision({ id: 'A4-GIT', titulo: 'Error de Git en el cotejo previo de identidad',
    prepararRevision: 'true', falloPrevio: 'git', cfg: { comandoPreparacion: NINGUNA, comandoTests: PRUEBAS_OK },
    esperado: revisionDetenida, fases: ['comparación de commits', 'previa'], efectos: [[], []],
    motivoA4: 'fallo sintético en la comprobación previa' }),
  base({ id: 'A4-CLI', titulo: 'STOP por fallo de la CLI prevista para el segundo rol',
    falloPrevio: 'version', cfg: { comandoPreparacion: NINGUNA, comandoTests: PRUEBAS_OK },
    agente: { implementador: IMPL, revisor: OK }, esperado: revisionDetenida,
    fases: [], efectos: [[], []], motivoA4: 'codex --version', sinWorktree: true, cruzada: 'cruzada' }),
  base({ id: 'A4-CRUZADA', titulo: 'Implementación y revisión cruzadas con modelo solicitado',
    cfg: { comandoPreparacion: NINGUNA, comandoTests: PRUEBAS_OK, codex: { modelo: 'modelo-sintetico' } },
    agente: { implementador: IMPL, revisor: OK }, esperado: pasa(), efectos: [[0], [0]], cruzada: 'cruzada' }),
  base({ id: 'A4-MISMO', titulo: 'Implementación y revisión con el mismo motor',
    revisor: 'claude', cfg: { comandoTests: PRUEBAS_OK, claude: { modelo: 'alias-sintetico' } },
    agente: { implementador: IMPL, revisor: OK }, esperado: pasa(), efectos: [[], [0]], cruzada: 'no cruzada' }),
  revision({ id: 'A4-HEREDADA', titulo: 'Revisión con configuración preexistente idéntica en ambos commits',
    fixtureConfig: 'heredada', cfg: { comandoTests: PRUEBAS_OK }, esperado: revisionPasa, efectos: [[], [0]], herencia: true }),
  revision({ id: 'A4-LOG', titulo: 'Salida larga con marcas al principio, en el centro y al final',
    cfg: { comandoTests: '{ACC} salida-larga' }, esperado: revisionPasa, efectos: [[], [0]], salidaLarga: true }),
];
