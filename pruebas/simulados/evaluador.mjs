import fs from 'node:fs';
import path from 'node:path';
import integridad from './integridad.cjs';
import { conciliarLanzamientos } from './lanzamientos.mjs';

const { comprobarOriginal, inventario, sha256 } = integridad;
const normalizar = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sinBom = (s) => s.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

export function seleccionar(casos, opcion) {
  const porId = new Map(casos.map((c) => [c.id, c]));
  if (!casos.length || porId.size !== casos.length) throw new Error('Catálogo vacío o con identificadores duplicados');
  if (opcion === undefined) return casos;
  const ids = opcion.split(',');
  if (new Set(ids).size !== ids.length || ids.some((id) => !porId.has(id))) {
    throw new Error('La selección contiene un caso vacío, duplicado o desconocido');
  }
  return ids.map((id) => porId.get(id));
}

export function indexarFilas(filas, casos) {
  const permitidos = new Set(casos.map((c) => c.id));
  const indice = new Map();
  if (!Array.isArray(filas) || !filas.length) throw new Error('Resumen sin filas');
  for (const fila of filas) {
    if (!permitidos.has(fila?.id) || indice.has(fila.id)) {
      throw Object.assign(new Error('Fila duplicada o ajena al catálogo'), { code: 'RESUMEN_FILA_DUPLICADA_O_AJENA' });
    }
    indice.set(fila.id, fila);
  }
  return indice;
}

export function leerRegistro(ruta) {
  const texto = fs.readFileSync(ruta, 'utf8');
  if (!texto.trim() || !texto.endsWith('\n')) throw new Error('Registro vacío o truncado');
  return texto.trimEnd().split(/\r?\n/).map((linea) => JSON.parse(linea));
}

function contar(registro) {
  const inv = { implementador: 0, revisor: 0, investigador: 0 };
  for (const e of registro) if (e.kind === 'agente' && e.rol in inv) inv[e.rol]++;
  return inv;
}

function unico(txt, rx) {
  const lista = [...txt.matchAll(rx)];
  return lista.length === 1 ? lista[0][1].trim() : null;
}

function decodificarArtefactos(textos) {
  const comandos = [];
  for (const [nombre, texto] of textos) {
    const m = /^\$ [^\n]* --accion ([^\r\n]+)\r?\n\(código de salida: (\d+)\)/u.exec(texto);
    if (m) comandos.push({ nombre, accion: m[1], codigo: Number(m[2]), iter: Number(/(?:^|\b)iter(?:acion-?)?(\d+)/i.exec(nombre)?.[1]) || null });
  }
  return comandos.sort((a, b) => (a.iter ?? 0) - (b.iter ?? 0));
}

export function observar(dir) {
  const archivos = inventario(dir);
  const textos = new Map([...archivos].map(([n, abs]) => [n, fs.readFileSync(abs, 'utf8')]));
  const leer = (n) => textos.get(n) ?? '';
  const problemas = [];
  let registro = null;
  if (archivos.has('invocaciones.jsonl')) {
    try { registro = leerRegistro(archivos.get('invocaciones.jsonl')); }
    catch { problemas.push('Registro de invocaciones ilegible o truncado'); }
  }
  if (!registro?.length) problemas.push('Invocaciones no comprobadas');
  if (registro?.some((e) => !['version', 'mcp-list', 'accion', 'accion-fin', 'agente', 'git-accion', 'sonda-cache'].includes(e?.kind) ||
      typeof e.cwd !== 'string' || e.inesperada || (e.kind === 'agente' && !['implementador', 'revisor', 'investigador'].includes(e.rol)))) {
    problemas.push('Registro con una llamada no prevista o inválida');
    registro = null;
  }
  const inv = registro ? contar(registro) : null;
  const resultado = leer('resultado.md');
  const estado = unico(resultado, /^- \*\*Estado:\*\* (PASS|FAIL|STOP|TERMINADA)\s*$/gm);
  const motivo = unico(resultado, /^- \*\*Motivo:\*\* (.+)$/gm);
  const veredicto = unico(resultado, /^- \*\*Veredicto del revisor:\*\* ([A-Za-z][A-Za-z0-9_]*)\b.*$/gm);
  const log = leer('log.md');
  const resultadoLog = unico(log, /RESULTADO: (PASS|FAIL|STOP|TERMINADA)\b[^\n]*$/gm);
  const resultadoStd = unico(leer('salida-orquestar.txt'), /RESULTADO: (PASS|FAIL|STOP|TERMINADA)\b[^\n]*$/gm);
  const selloImpreso = unico(leer('salida-orquestar.txt'), /^MANIFIESTO_SHA256 ([a-f0-9]{64})\s*$/gm);
  if (!estado || !motivo || estado !== resultadoLog || estado !== resultadoStd) problemas.push('El resultado, motivo o estado terminal no se corroboran');
  if (!archivos.has('manifiesto.sha256') || selloImpreso !== sha256(fs.readFileSync(archivos.get('manifiesto.sha256')))) {
    problemas.push('La huella original impresa no coincide o falta');
  }
  if (!/^- \*\*Worktree principal intacto:\*\* sí\s*$/mi.test(resultado)) problemas.push('Integridad del repositorio sintético inicial no acreditada');
  const manifiesto = comprobarOriginal(dir, true);
  problemas.push(...manifiesto.estructura, ...manifiesto.huellas);
  let proceso = null;
  const tieneProceso = archivos.has('proceso.json');
  const tieneLanzamientos = archivos.has('lanzamientos.jsonl');
  if (tieneProceso) {
    try { proceso = JSON.parse(leer('proceso.json')); }
    catch { problemas.push('Metadatos de proceso ilegibles'); }
  }
  const codigo = proceso?.codigo ?? null;
  let lanzamientos = { estado: 'AUSENTE_O_CONTRADICTORIA' };
  const procesoValido = proceso && proceso.senal === null && proceso.timeout === false && proceso.error === null &&
    Number.isInteger(codigo) && (proceso.interrupcion ?? null) === null && (proceso.cancelacion ?? null) === null;
  if (!procesoValido) problemas.push('Proceso incompleto o interrumpido');
  if (!tieneLanzamientos) problemas.push('Registro de lanzamientos exigible ausente');
  else {
    try {
      const cotejo = conciliarLanzamientos(proceso, leerRegistro(archivos.get('lanzamientos.jsonl')), registro);
      problemas.push(...cotejo.errores);
      if (procesoValido && !cotejo.errores.length) {
        lanzamientos = { estado: 'CONCILIADA', invocaciones: cotejo.conciliadas };
      }
    } catch { problemas.push('Registro de lanzamientos exigible ilegible o truncado'); }
  }
  const veredictoLog = [...log.matchAll(/Veredicto del revisor: ([A-Za-z][A-Za-z0-9_]*)\b/g)].at(-1)?.[1] ?? null;
  if (veredictoLog && veredictoLog !== veredicto) problemas.push('Veredicto incoherente con el registro del orquestador');
  const comandos = decodificarArtefactos(textos);
  const versiones = registro?.filter((e) => e.kind === 'version') ?? null;
  const saludCwd = (registro ?? []).every((e) => {
    if (typeof e.cwd !== 'string') return false;
    const cwd = e.cwd.replaceAll('\\', '/');
    return e.kind === 'version' ? /\/repo$/.test(cwd) : /\/worktrees\/(?:A[12]-\w+|A4-[\w-]+)$/.test(cwd);
  });
  if (!saludCwd) problemas.push('Directorio de invocación incompatible con la fase');
  return {
    codigo, estado, veredicto, motivo, inv, registro, versiones, problemas, lanzamientos,
    comandos, textos, resultado, worktree: leer('worktree-observado-por-el-harness.txt'),
    archivo: (nombre) => archivos.has(nombre),
  };
}

function estadoEsperado(esperado, obs) {
  const errores = [];
  if (obs.codigo !== esperado.codigo) errores.push(`Código esperado ${esperado.codigo}`);
  if (obs.estado !== esperado.estado) errores.push(`Estado esperado ${esperado.estado}`);
  if (esperado.veredicto && obs.veredicto !== esperado.veredicto) errores.push(`Veredicto esperado ${esperado.veredicto}`);
  for (const [rol, n] of Object.entries(esperado.inv ?? {})) {
    if (obs.inv?.[rol] !== n) errores.push(`Se esperaban ${n} llamadas de trabajo de ${rol}`);
  }
  return errores;
}

function respuestaEmitida(caso, obs) {
  const huella = /\|\s*REVIEW_SHA256\s*\|\s*([a-f0-9]{64})\s*\|/.exec(obs.resultado ?? '')?.[1];
  const artefactos = [...obs.textos].filter(([nombre]) => /(?:^|-)revisor\.md$/.test(nombre));
  const textoSellado = huella && [...obs.textos.values()].find((texto) => sha256(texto) === huella);
  const texto = textoSellado || artefactos[0]?.[1];
  if (texto === undefined) return null;
  const recibida = sinBom(texto).trim();
  const paso = caso.agente.revisor[0];
  if (paso.bloquePrompt) {
    const prompt = [...obs.textos].find(([n]) => /revisor\.prompt\.md$/.test(n))?.[1];
    if (!prompt) return null;
    const bloque = sinBom(prompt).split('\n').filter((l) => l.startsWith('VEREDICTO: '));
    if (bloque.length < 2) return null;
    return recibida === bloque.join('\n') + '\nHallazgos: ninguno.' ? recibida : null;
  }
  return sinBom(paso.respuesta ?? '').trim() === recibida ? recibida : null;
}

function motivoA1(id, motivo) {
  const texto = normalizar(motivo ?? '');
  const ambiguo = /ambigu|contradic|(?:varias|multiples|dos|segunda|mas de una)\s+(?:declaracion|etiqueta|veredicto)/.test(texto);
  const continuacion = /continuacion|sufijo|texto (?:extra|adicional)|tras la etiqueta/.test(texto);
  const formato = /formato|primera linea|sintaxis|declaracion (?:valida|invalida)/.test(texto);
  if (/^A1-(?:05|06|08|10|12b|18|20|21)/.test(id)) return ambiguo;
  if (/^A1-(?:14|15|16)/.test(id)) return continuacion;
  if (id === 'A1-11a') return /etiqueta|veredicto/.test(texto) && /desconoc|no (?:es )?valid|no reconoc/.test(texto);
  if (id === 'A1-11b') return /vaci|sin respuesta|no devolvio ninguna respuesta/.test(texto);
  return formato && !ambiguo;
}

function evidenciaA1(caso, obs, errores) {
  if (!(obs.inv?.revisor >= 1)) errores.push('El revisor no está acreditado en el registro');
  const respuesta = respuestaEmitida(caso, obs);
  if (respuesta === null && !(caso.id === 'A1-11b' && obs.inv?.revisor === 1 &&
      motivoA1(caso.id, obs.motivo) && ![...obs.textos.keys()].some((n) => /(?:^|-)revisor\.md$/.test(n)))) {
    errores.push('La respuesta recibida no acredita la variante provocada');
  }
  if (caso.esperado.estado === 'STOP' && !motivoA1(caso.id, obs.motivo)) {
    errores.push('El motivo no acredita un rechazo por la regla de veredicto evaluada');
  }
  if (caso.id === 'A1-06' && (obs.inv?.implementador !== 1 || obs.inv?.revisor !== 1)) {
    errores.push('A1-06 requiere un rechazo sin reintento');
  }
}

export function fasesIdentidad(resultado) {
  const fases = new Map();
  const nombre = { preparacion: 'preparacion', tests: 'tests', revision: 'revision' };
  for (const linea of resultado.split(/\r?\n/)) {
    const fila = /^\|\s*VERIFICACION_IDENTIDAD\s*\|(.+)$/i.exec(linea);
    if (!fila) continue;
    const valor = normalizar(fila[1]);
    const tramos = [...valor.matchAll(/\b(preparacion|tests|revision)\s*(?:\(\d+\))?\s*(?::|=|\|)\s*([^;,|]+)/g)];
    for (const [, fase, detalle] of tramos) {
      const fallida = /\b(fallo|fail|error|stop|cambio|incoher|diferencia|no se pudo|invalida|alterad)\w*/.test(detalle);
      const correcta = /\b(?:ok|pass|correct[ao]|sin cambios|identic[ao]|verificada|estable)\b/.test(detalle) &&
        !/\b(?:no|sin)\s+(?:verificad\w*|comprobad\w*|correct\w*)/.test(detalle);
      const lista = fases.get(nombre[fase]) ?? [];
      lista.push(correcta || fallida ? (fallida && !/^sin cambios\b/.test(detalle.trim()) ? 'fallo' : 'ok') : null);
      fases.set(nombre[fase], lista);
    }
  }
  return fases;
}

const FALLOS_A2 = {
  'A2-01': ['tests', /readme|versionad|arbol de trabajo|archiv.*modific/],
  'A2-02': ['tests', /tests-nuevo|sin seguimiento|no rastread|no versionad|archiv.*nuev/],
  'A2-03': ['tests', /readme|versionad|arbol de trabajo|archiv.*modific/],
  'A2-04': ['tests', /indic[eé]|preparad|staged|extra\.txt/],
  'A2-05': ['tests', /\bhead\b|\bcommit\b/],
  'A2-06': ['revision', /readme|versionad|arbol de trabajo|archiv.*modific/],
  'A2-07': ['preparacion', /preparacion-nueva|sin seguimiento|no rastread|no versionad|archiv.*nuev/],
  'A2-08': ['preparacion', /readme|versionad|arbol de trabajo|archiv.*modific/],
  'A2-09': ['preparacion', /\.claude|configura.*agente/],
  'A2-10': ['tests', /\.claude|configura.*agente/],
  'A2-14': ['tests', /indice.*(?:ilegib|inval|error|corrupt)|(?:error|fallo).*\bgit\b|no se pudo.*identidad/],
  'A2-CACHE': ['tests', /readme\.md/],
  'A2-15': ['revision', /indice.*(?:ilegib|inval|error|corrupt)|(?:error|fallo).*\bgit\b|no se pudo.*identidad/],
};

function efecto(caso, obs, errores) {
  for (const [fase, clave] of [['preparacion', 'comandoPreparacion'], ['tests', 'comandoTests']]) {
    const accion = caso.cfg?.[clave]?.replace('{ACC} ', '');
    if (!accion) continue;
    const valores = obs.comandos.filter((e) => e.accion === accion).map((e) => e.codigo);
    const llamadas = obs.registro?.filter((e) => e.kind === 'accion' && e.acciones === accion) ?? [];
    const finalizadas = obs.registro?.filter((e) => e.kind === 'accion-fin' && e.acciones === accion) ?? [];
    let esperados = caso.efectos?.[fase === 'preparacion' ? 0 : 1] ?? [0];
    if (caso.id === 'A2-03') esperados = obs.inv?.implementador === 2 ? [1, 1] : [1];
    if (caso.id === 'A2-12a' || caso.id === 'A2-12b') esperados = [1, 0];
    if (!igual(valores, esperados) || llamadas.length !== esperados.length ||
        !igual(finalizadas.map((e) => e.codigo), esperados)) {
      errores.push(`Acción, artefactos o códigos de ${fase} insuficientes o incoherentes`);
    }
    if (fase === 'preparacion' && obs.registro?.findIndex((e) => e.kind === 'agente') !== -1 &&
        obs.registro?.indexOf(llamadas[0]) > obs.registro?.findIndex((e) => e.kind === 'agente')) errores.push('Preparación posterior a una llamada de trabajo');
  }
  if (caso.id === 'A2-03' && !obs.worktree.split(/\r?\n/).some((l) => /^[ M]M README\.md$/.test(l))) {
    errores.push('No consta el efecto del test sobre README.md');
  }
  if (caso.id === 'A2-07' && !obs.worktree.split(/\r?\n/).some((l) => /^(?:A |\?\?) preparacion-nueva\.txt$/.test(l))) {
    errores.push('No consta el archivo nuevo producido por la preparación');
  }
  if (!['A2-03', 'A2-07'].includes(caso.id)) {
    for (const t of caso.worktreeContiene ?? []) {
      const valor = t === '!! coverage/' ? '!! coverage/x' : t;
      if (!obs.worktree.includes(valor)) errores.push('No consta el efecto del escenario en el worktree observado');
    }
  }
}

function evidenciaA2(caso, obs, errores) {
  efecto(caso, obs, errores);
  if (caso.id === 'A2-CACHE') {
    const sondas = obs.registro?.filter((e) => e.kind === 'sonda-cache');
    const s = sondas?.[0];
    const huella = /^[a-f0-9]{64}$/;
    if (sondas?.length !== 1 || !s || s.sinReinsercion !== '' || !Number.isInteger(s.bytesAntes) ||
        s.bytesAntes <= 0 || s.bytesAntes !== s.bytesDespues || !/^\d+$/.test(s.mtimeAntes) ||
        s.mtimeAntes !== s.mtimeDespues || ![s.contenidoAntes, s.contenidoDespues, s.indiceAntes, s.indiceDespues].every((v) => huella.test(v)) ||
        s.contenidoAntes === s.contenidoDespues || s.indiceAntes !== s.indiceDespues) {
      errores.push('Sonda sin prueba de caché, cambio de contenido o índice intacto');
    }
  }
  if (caso.id === 'A2-06' || caso.id === 'A2-15') {
    if (!respuestaEmitida(caso, obs) || obs.veredicto !== 'PASS') errores.push('Revisión técnica PASS no acreditada o no conservada');
    const accion = caso.agente.revisor[0].acciones.join(',');
    if (!obs.registro?.some((e) => e.kind === 'accion-fin' && e.rol === 'revisor' && e.acciones === accion && e.codigo === 0)) {
      errores.push('La mutación provocada por el revisor carece de confirmación');
    }
  }
  const fases = fasesIdentidad(obs.resultado);
  const fallo = FALLOS_A2[caso.id];
  const previas = [];
  if (caso.cfg?.comandoPreparacion || fases.has('preparacion')) previas.push(['preparacion', 1]);
  const pruebas = obs.registro?.filter((e) => e.kind === 'accion').length ?? 0;
  if (pruebas && caso.cfg?.comandoTests) previas.push(['tests', pruebas]);
  if (obs.inv?.revisor) previas.push(['revision', obs.inv.revisor]);
  for (const [fase, n] of previas) {
    const esperada = Array(n).fill('ok');
    if (fallo?.[0] === fase) esperada[n - 1] = 'fallo';
    if (!igual(fases.get(fase), esperada)) errores.push(`VERIFICACION_IDENTIDAD no acredita la fase ${fase} y su resultado`);
  }
  if (fallo && (!previas.some(([f]) => f === fallo[0]) || !fallo[1].test(normalizar(obs.motivo ?? '')))) {
    errores.push('La fase o la causa del STOP no corresponde al defecto provocado');
  }
  if (caso.id === 'A2-11' && !ignoradoConcreto(obs.resultado)) {
    errores.push('El informe no identifica coverage/x como no verificado');
  }
}

function ignoradoConcreto(resultado) {
  const contiene = /(?:^|[\s|`])coverage\/x(?=$|[\s|`,;])/;
  let lista = false;
  for (const linea of resultado.split(/\r?\n/)) {
    if (/no verificad/i.test(linea)) {
      if (contiene.test(linea)) return true;
      lista = /(?:ignorad|archiv|ruta).*no verificad/i.test(linea);
      continue;
    }
    if (lista && /^\s*[-*]\s+`?coverage\/x`?\s*$/.test(linea)) return true;
    if (linea.trim() && !/^\s*[-*]\s+/.test(linea)) lista = false;
  }
  return false;
}

function evidenciaA4(caso, obs, errores) {
  efecto(caso, obs, errores);
  const resultado = obs.resultado;
  const log = obs.textos.get('log.md') ?? '';
  if (caso.motivoA4 && !normalizar(obs.motivo ?? '').includes(normalizar(caso.motivoA4))) errores.push('Diagnóstico distinto del esperado');
  for (const aviso of caso.avisosA4 ?? []) {
    if (!log.includes(aviso) || !resultado.includes(aviso)) errores.push('Omisión sin registro en log e informe');
  }
  if (caso.falloPrevio === 'git' && !resultado.includes('previa: FALLO')) errores.push('No consta el fallo de identidad previo');
  if (caso.fixtureConfig && caso.sinWorktree && (!resultado.includes('comparación de commits: FALLO') ||
      !obs.motivo?.startsWith('Rechazo por política (comparación de commits):') || !obs.motivo.includes('Revisa las rutas a mano'))) {
    errores.push('Rechazo por política sin fase u orientación');
  }
  if (caso.falloPrevio === 'comparacion' && (!resultado.includes('comparación de commits: FALLO') ||
      !obs.motivo?.includes('fallo sintético en el cotejo entre commits'))) errores.push('No consta el fallo técnico del cotejo');
  if (caso.sinWorktree) {
    if (!obs.worktree.includes('(el worktree no existe)') ||
        !resultado.includes('- **Worktree previsto:** ') ||
        !resultado.includes('- **Worktree creado y verificado:** sin acreditar\n') ||
        !resultado.includes('No hay worktree ni rama acreditados que descartar para este intento.') ||
        /git (?:worktree remove|branch -D)/.test(resultado)) {
      errores.push('El STOP temprano atribuye recursos o instrucciones de descarte sin acreditar');
    }
    if (caso.modo === 'implementar' && (!resultado.includes(`- **Rama prevista:** handoff/${caso.id}\n`) ||
        !resultado.includes('- **Rama creada y verificada:** sin acreditar\n'))) {
      errores.push('Rama prevista y rama acreditada sin distinguir');
    }
  } else if (!/^- \*\*Worktree creado y verificado:\*\* (?!sin acreditar).+$/m.test(resultado)) {
    errores.push('El informe no acredita el worktree utilizado');
  }
  const roles = caso.modo === 'implementar' ? ['implementador', 'revisor']
    : [caso.modo === 'investigar' ? 'investigador' : 'revisor'];
  if (!resultado.includes(`- **Revisión cruzada prevista:** ${caso.cruzada ?? 'no aplicable'}\n`)) {
    errores.push('Clasificación de revisión prevista ausente o incorrecta');
  }
  const ejecutada = caso.sinWorktree && caso.modo === 'implementar' ? 'no realizada' : caso.cruzada ?? 'no aplicable';
  if (!resultado.includes(`- **Revisión cruzada ejecutada:** ${ejecutada}\n`)) {
    errores.push('Clasificación de revisión ejecutada ausente o incorrecta');
  }
  for (const rol of roles) {
    const motor = caso[rol];
    const cli = caso.falloPrevio === 'version' && motor === 'codex' ? 'consulta fallida' : `"${motor}-SIMULADO 0.0.0"`;
    const modelo = caso.cfg?.[motor]?.modelo;
    const origen = modelo ? JSON.stringify(modelo) : 'no solicitado por el orquestador';
    const lanzamientos = obs.inv?.[rol] ?? 0;
    const confirmados = caso.sinActividad === rol ? 0 : lanzamientos;
    const fila = `| ${rol} | ${motor} | ${cli} | ${origen} | sin evidencia | ${lanzamientos} | ${confirmados} de ${lanzamientos} |`;
    if (!resultado.includes(fila)) errores.push(`Trazabilidad del rol ${rol} ausente o incorrecta`);
    for (const agente of obs.registro?.filter((a) => a.kind === 'agente' && a.rol === rol) ?? []) {
      const i = agente.argumentos.indexOf('--model');
      if (modelo ? i < 0 || agente.argumentos[i + 1] !== modelo : i !== -1) errores.push('El modelo de la CLI difiere del previsto');
      if (caso.herencia && (!agente.claudeConfigPresente ||
          agente.argumentos[agente.argumentos.indexOf('--setting-sources') + 1] !== 'project')) {
        errores.push('Configuración preexistente o argumentos del modo proyecto ausentes');
      }
    }
  }
  if (caso.salidaLarga) {
    const prompt = obs.textos.get('rev-revisor.prompt.md') ?? '';
    const logCompleto = obs.textos.get('rev-tests.txt') ?? '';
    const huella = sha256(logCompleto);
    const seccion = /=== TESTS[^\n]*===\n([\s\S]*?)(?=\n=== COMANDOS DE TERMINAL ===|$)/.exec(prompt)?.[1] ?? '';
    if (!seccion.includes('A4-INICIO') || !seccion.includes('A4-FINAL') || seccion.includes('A4-CENTRO') ||
        !seccion.includes('Salida recortada') || !seccion.includes('rev-tests.txt') || !seccion.includes(huella) ||
        !seccion.includes('Lee el log completo') || seccion.length > 21000 ||
        !['A4-INICIO', 'A4-CENTRO', 'A4-FINAL'].every((marca) => logCompleto.includes(marca)) ||
        !resultado.includes(`| TESTS_SHA256 | ${huella} |`)) {
      errores.push('Extracto, log íntegro, referencia o huella de tests incorrectos');
    }
  }
}

export function evaluar(caso, obs) {
  const errores = [...obs.problemas, ...estadoEsperado(caso.esperado, obs)];
  if (caso.id.startsWith('A1-')) evidenciaA1(caso, obs, errores);
  else if (caso.id.startsWith('A4-')) evidenciaA4(caso, obs, errores);
  else evidenciaA2(caso, obs, errores);
  if ((caso.modo !== 'investigar' && obs.inv?.investigador !== 0) || !obs.versiones?.length) errores.push('Faltan consultas de versión o hay llamadas de trabajo ajenas al caso');
  if (obs.lanzamientos?.estado === 'CONCILIADA') {
    const motores = [...new Set([caso.modo === 'implementar' ? caso.implementador : null, caso.modo === 'investigar' ? caso.investigador : caso.revisor].filter(Boolean))];
    if (!igual(obs.versiones?.map((e) => e.motor), motores)) errores.push('Consultas de versión no concordantes con los motores del caso');
  }
  return { estado: errores.length ? 'DESFAVORABLE' : 'COINCIDE', errores };
}
