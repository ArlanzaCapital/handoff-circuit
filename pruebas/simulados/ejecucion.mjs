import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import integridad from './integridad.cjs';
import control from './puerta.cjs';
import { leerRegistro, observar } from './evaluador.mjs';
import { conciliarLanzamientos } from './lanzamientos.mjs';
import observacion from './observador-a2.cjs';

const { rutaCanonica, sha256, inventario, mismaRuta, REGISTROS_HARNESS } = integridad;
const { crearPuerta, clasificar, identidad, comprobarIdentidad, ParadaSeguridad, LOG_ARRANQUES, ENTRADA_FOCAL } = control;
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const escribirNuevo = (dir, nombre, datos) => fs.writeFileSync(path.join(dir, nombre), datos, { flag: 'wx', mode: 0o600 });
const jsonNuevo = (dir, nombre, datos) => escribirNuevo(dir, nombre, JSON.stringify(datos, null, 2) + '\n');
const { REGISTRO_A2, comandosIndice, PREFIJO } = observacion;

function registro(ruta, datos) {
  fs.appendFileSync(ruta, JSON.stringify(datos) + '\n', { mode: 0o600 });
}


function localizarGit() {
  const nombre = process.platform === 'win32' ? 'git.exe' : 'git';
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (!path.isAbsolute(dir)) continue;
    const archivo = path.join(dir, nombre);
    try {
      fs.accessSync(archivo, fs.constants.X_OK);
      const real = fs.realpathSync.native(archivo);
      if (fs.statSync(real).isFile()) return real;
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EACCES'].includes(error.code)) throw error;
    }
  }
  throw new ParadaSeguridad('Git no disponible en directorios absolutos de PATH');
}

export const MIN_NODE = [18, 14, 0];
export const MIN_GIT = [2, 31, 0];

export function exigirVersion(programa, version, minimo, patron) {
  const partes = patron.exec(version)?.slice(1).map(Number);
  const primeraDiferencia = partes?.findIndex((n, i) => n !== minimo[i]);
  if (!partes || (primeraDiferencia >= 0 && partes[primeraDiferencia] < minimo[primeraDiferencia])) {
    throw new ParadaSeguridad(programa + ' incompatible. Se requiere ' + minimo.join('.') +
      ' o posterior. Versión detectada: ' + (version || 'desconocida'));
  }
}

export function prepararEjecucion(exp, script) {
  if (process.env.NODE_OPTIONS || process.env.NODE_V8_COVERAGE || process.execArgv.length) {
    throw new ParadaSeguridad('Ejecuta el harness con Node sin opciones de arranque adicionales');
  }
  const git = identidad(localizarGit(), true);
  const consulta = spawnSync(git.ruta, ['--version'], {
    cwd: exp.bruto, env: entornoBase(exp.bruto), encoding: 'utf8', windowsHide: true, timeout: 15000,
  });
  if (consulta.status !== 0 || consulta.signal || consulta.error) {
    throw new ParadaSeguridad('No se pudo comprobar la versión de Git: ' + (consulta.error?.code ?? consulta.signal ?? consulta.status));
  }
  const versionGit = consulta.stdout.trim();
  exigirVersion('Git', versionGit, MIN_GIT, /^git version (\d+)\.(\d+)\.(\d+)(?:\.[\w.-]+)?$/);
  const bytes = fs.readFileSync(rutaCanonica(script, false));
  const bin = path.join(exp.bruto, 'bin');
  fs.mkdirSync(bin);
  escribirNuevo(bin, 'orquestar.mjs', bytes);
  const copiar = (f) => {
    const destino = path.join(bin, f);
    fs.copyFileSync(rutaCanonica(path.join(AQUI, f), false), destino, fs.constants.COPYFILE_EXCL);
    return identidad(destino);
  };
  const componentes = {
    node: identidad(fs.realpathSync.native(process.execPath), true),
    git,
    script: identidad(path.join(bin, 'orquestar.mjs')),
    agente: copiar('agente-simulado.mjs'),
    precarga: copiar('precarga.cjs'),
    puerta: copiar('puerta.cjs'),
    integridad: copiar('integridad.cjs'),
    observador: copiar('observador-a2.cjs'),
  };
  const sintaxis = spawnSync(componentes.node.ruta, ['--check', componentes.script.ruta], {
    cwd: bin, env: entornoBase(bin), encoding: 'utf8', windowsHide: true, timeout: 15000,
  });
  if (sintaxis.status !== 0 || sintaxis.error || sintaxis.signal) {
    throw new ParadaSeguridad('La copia de orquestar.mjs no supera la comprobación de sintaxis: ' + (sintaxis.error?.code ?? sintaxis.stderr ?? sintaxis.status));
  }
  return { componentes, versionGit, referencia: { sha256: componentes.script.hash }, tamanos: Object.fromEntries(
    Object.entries(componentes).map(([k, c]) => [k, fs.statSync(c.ruta).size])) };
}

function entornoBase(ruta) {
  const windows = process.platform === 'win32';
  const base = {
    PATH: path.join(ruta, 'path-vacio'), HOME: ruta, USERPROFILE: ruta,
    TMPDIR: ruta, TEMP: ruta, TMP: ruta,
  };
  if (windows) {
    if (!path.isAbsolute(process.env.SystemRoot ?? '')) throw new ParadaSeguridad('SystemRoot no disponible');
    base.SystemRoot = fs.realpathSync.native(process.env.SystemRoot);
    base.WINDIR = base.SystemRoot;
    base.SYSTEMDRIVE = path.parse(base.SystemRoot).root.slice(0, 2);
    base.HOMEDRIVE = path.parse(ruta).root.slice(0, 2);
    base.HOMEPATH = ruta.slice(base.HOMEDRIVE.length);
    base.LOGONSERVER = 'SIMULADO';
    base.USERDOMAIN = 'SIMULADO';
    base.USERNAME = 'Simulado';
    base.NoDefaultCurrentDirectoryInExePath = '1';
    base.PATHEXT = '.EXE';
  }
  return base;
}

function fabricarPlan(caso, ruta, componentes, rechazoFocal, dryRun = false) {
  const repo = path.join(ruta, 'repo');
  const wt = path.join(ruta, 'worktrees', caso.id);
  const specs = {
    preparacion: caso.cfg?.comandoPreparacion?.replace('{ACC} ', '') ?? null,
    tests: caso.cfg?.comandoTests?.replace('{ACC} ', '') ?? null,
  };
  const acciones = Object.fromEntries(Object.entries(specs).filter(([, spec]) => spec !== null)
    .map(([fase, spec]) => [fase, `"${componentes.node.ruta}" "${componentes.agente.ruta}" --accion ${spec}`]));
  return {
    repo, wt, dirRun: path.join(ruta, 'runs', caso.id), cwd: [repo, wt], componentes, acciones, especificaciones: specs,
    cache: caso.id === 'A2-CACHE', falloPrevio: caso.falloPrevio, log: path.join(ruta, LOG_ARRANQUES), rechazo: path.join(ruta, 'rechazado'), rechazoFocal, dryRun,
  };
}

function entorno(plan, ruta, archivoPlan) {
  const casa = path.join(ruta, 'casa');
  for (const carpeta of ['casa', 'estado', 'git-hooks-vacio', 'git-plantilla-vacia', 'path-vacio']) fs.mkdirSync(path.join(ruta, carpeta));
  escribirNuevo(ruta, 'gitconfig-vacio', '');
  return {
    ...entornoBase(casa), PATH: path.join(ruta, 'path-vacio'), HOME: casa, USERPROFILE: casa,
    TMPDIR: ruta, TEMP: ruta, TMP: ruta,
    APPDATA: path.join(casa, 'AppData'), LOCALAPPDATA: path.join(casa, 'AppDataLocal'),
    XDG_CONFIG_HOME: path.join(casa, '.config'), XDG_CACHE_HOME: path.join(casa, '.cache'),
    CODEX_HOME: path.join(casa, '.codex'), CLAUDE_CONFIG_DIR: path.join(casa, '.claude'),
    ORQ_SIM_ROOT: ruta, ORQ_SIM_LOG: path.join(ruta, 'invocaciones.jsonl'),
    ORQ_SIM_ESTADO: path.join(ruta, 'estado'), ORQ_SIM_ESCENARIO: path.join(ruta, 'escenario.json'),
    ORQ_SIM_PLAN: archivoPlan, ORQ_SIM_RECHAZO: plan.rechazo,
    GIT_CONFIG_GLOBAL: path.join(ruta, 'gitconfig-vacio'), GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0', GIT_TEMPLATE_DIR: path.join(ruta, 'git-plantilla-vacia'),
    GIT_AUTHOR_DATE: '2000-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2000-01-01T00:00:00Z',
    GIT_CONFIG_COUNT: '4', GIT_CONFIG_KEY_0: 'core.hooksPath', GIT_CONFIG_VALUE_0: path.join(ruta, 'git-hooks-vacio'),
    GIT_CONFIG_KEY_1: 'protocol.allow', GIT_CONFIG_VALUE_1: 'never',
    GIT_CONFIG_KEY_2: 'gc.auto', GIT_CONFIG_VALUE_2: '0',
    GIT_CONFIG_KEY_3: 'maintenance.auto', GIT_CONFIG_VALUE_3: 'false',
  };
}

function git(ruta, plan, env, puerta, cwd, args) {
  const exe = plan.componentes.git.ruta;
  puerta.llamada(exe, args, { cwd, env });
  const r = spawnSync(exe, args, { cwd, env, encoding: 'utf8', windowsHide: true, timeout: 15000 });
  registro(path.join(ruta, 'procesos-git.jsonl'), { args, cwd, ruta: exe, codigo: r.status, senal: r.signal,
    timeout: r.error?.code === 'ETIMEDOUT', error: r.error?.code ?? null, stdout: r.stdout, stderr: r.stderr });
  return r;
}

function inicializar(caso, ruta, plan, env, puerta) {
  const repo = plan.repo;
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  escribirNuevo(repo, 'README.md', '# Repositorio sintético\n');
  escribirNuevo(repo, 'src/app.js', 'export const x = 1;\n');
  const configAgente = caso.configNueva === 'may-claude' ? '.Claude/settings.json'
    : caso.configNueva === 'may-codex' ? '.CoDeX/config.toml'
    : caso.fixtureConfig === 'retirada' ? '.codex/config.toml'
    : caso.fixtureConfig ? '.claude/settings.json' : null;
  const esAlta = Boolean(caso.configNueva && caso.configNueva !== 'renombre');
  const esRenombre = caso.configNueva === 'renombre';
  const crearConfig = () => {
    fs.mkdirSync(path.dirname(path.join(repo, configAgente)));
    escribirNuevo(repo, configAgente, configAgente.endsWith('.json') ? '{}\n' : '# Configuración sintética inerte\n');
  };
  escribirNuevo(repo, '.gitignore', 'coverage/\n' +
    (configAgente?.toLowerCase() === '.claude/settings.json' ? '' : '.claude/settings.json\n') + '.claude/settings.local.json\n');
  if (configAgente && !esAlta) crearConfig();
  const g = (...args) => {
    const r = git(ruta, plan, env, puerta, repo, args);
    if (r.status !== 0 || r.signal || r.error) throw new ParadaSeguridad('Falló la creación o la validación del repositorio sintético');
    return r.stdout.trimEnd();
  };
  g('init', '-q', '--initial-branch=main');
  g('config', 'user.name', 'Simulado');
  g('config', 'user.email', 'simulado@example.invalid');
  g('config', 'core.autocrlf', 'false');
  if (plan.cache) {
    g('config', 'core.trustctime', 'false');
    g('config', 'core.checkStat', 'minimal');
  }
  g('add', '-A');
  g('commit', '-q', '-m', 'baseline sintético');
  const baseline = g('rev-parse', 'HEAD');
  let candidato = null;
  if (caso.modo === 'revisar') {
    g('checkout', '-q', '-b', 'cand');
    fs.appendFileSync(path.join(repo, 'src/app.js'), 'export const y = 2;\n');
    if (esAlta || esRenombre) {
      if (esAlta) crearConfig();
      else fs.renameSync(path.join(repo, configAgente), path.join(repo, 'src/config.json'));
      g('add', '-A');
    } else if (caso.fixtureConfig === 'modificada') fs.writeFileSync(path.join(repo, configAgente), '{ "synthetic": true }\n');
    if (caso.fixtureConfig === 'retirada') fs.unlinkSync(path.join(repo, configAgente));
    g('commit', '-q', '-am', 'candidato sintético');
    candidato = g('rev-parse', 'HEAD');
    g('checkout', '-q', 'main');
  }
  if (g('remote') !== '') throw new ParadaSeguridad('El repositorio sintético tiene remotos');
  for (const ref of [baseline, ...(candidato ? [candidato] : [])]) {
    const rutas = ['.gitignore', 'README.md', 'src/app.js'];
    if (configAgente && (ref === baseline ? !esAlta : !esRenombre && caso.fixtureConfig !== 'retirada')) rutas.push(configAgente);
    if (esRenombre && ref === candidato) rutas.push('src/config.json');
    const arbolEsperado = rutas.sort().join('\0') + '\0';
    if (!/^[a-f0-9]{40}$/.test(ref) || g('ls-tree', '-r', '-z', '--name-only', ref) !== arbolEsperado) {
      throw new ParadaSeguridad('Árbol sintético distinto del inventario permitido');
    }
  }
  return { baseline, candidato };
}

function escribirPacket(caso, plan, baseline, candidato) {
  const cfg = {
    carpetaWorktrees: '../worktrees', carpetaEjecuciones: '../runs',
    comandoTests: plan.acciones.tests ?? null, comandoPreparacion: plan.acciones.preparacion ?? null,
    timeoutMinutos: { implementador: 2, revisor: 2, investigador: 2, tests: 1, preparacion: 1 },
  };
  for (const motor of ['claude', 'codex']) {
    if (caso.cfg?.[motor]) cfg[motor] = caso.cfg[motor];
  }
  jsonNuevo(plan.repo, 'orquestador.config.json', cfg);
  const cab = ['---', `id: ${caso.id}`, `modo: ${caso.modo}`, `baseline: ${baseline}`];
  if (candidato) cab.push(`candidato: ${candidato}`);
  if (caso.modo === 'implementar') cab.push(`implementador: ${caso.implementador}`);
  if (caso.modo === 'investigar') cab.push(`investigador: ${caso.investigador}`);
  else cab.push(`revisor: ${caso.revisor}`);
  for (const valor of [caso.prepararRevision].flat()) {
    if (valor !== undefined) cab.push(`preparar_revision: ${valor}`);
  }
  cab.push(`commit_policy: ${caso.commitPolicy}`, 'max_iteraciones: 2');
  if (caso.verdictMap) cab.push(`verdict_map: ${caso.verdictMap}`);
  cab.push('---', '# OBJECTIVE', 'Prueba sintética.', '# SCOPE', 'Solo src/.', '# SUCCESS_CRITERIA', 'Existe src/nuevo.js.',
    '# STOP_CONDITIONS', 'Cualquier duda.', '');
  escribirNuevo(plan.repo, 'packet.md', cab.join('\n'));
}

export class Campana {
  interrupcion = null;
  cancelarActivo = null;
  rechazoFocal = null;
  interrumpir(senal) {
    if (this.interrupcion) return;
    this.interrupcion = senal;
    this.cancelarActivo?.();
  }
  vigente() {
    if (this.interrupcion) throw new ParadaSeguridad('Campaña interrumpida');
  }
}

export function ejecutarProceso(ruta, plan, env, campana, opciones = [], explicita = true) {
  const inicio = process.hrtime.bigint();
  const a = plan.componentes;
  const salida = fs.openSync(path.join(ruta, 'orq-stdout.txt'), 'wx');
  let errores;
  try { errores = fs.openSync(path.join(ruta, 'orq-stderr.txt'), 'wx'); }
  catch (error) { fs.closeSync(salida); throw error; }
  let hijo;
  try {
    hijo = spawn(a.node.ruta, ['--require', a.precarga.ruta, a.script.ruta, path.join(plan.repo, 'packet.md'),
      ...(explicita ? ['--config', path.join(plan.repo, 'orquestador.config.json')] : []), ...opciones], {
      cwd: plan.repo, env, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', salida, errores],
    });
  } finally { fs.closeSync(salida); fs.closeSync(errores); }

  return supervisar(hijo, plan, campana, inicio);
}

// Conserva cada consulta diagnóstica aparte del recorrido que evalúan A1/A2/A4.
export async function consultarPlan(ruta, plan, campana, explicita = true) {
  const dir = fs.mkdtempSync(path.join(ruta, 'consulta-'));
  const archivo = path.join(dir, 'plan-harness.json');
  const env = { ...plan.env, ORQ_SIM_PLAN: archivo };
  const diag = { ...plan, dryRun: true, falloPrevio: null, rechazoFocal: null, log: path.join(dir, LOG_ARRANQUES), env };
  jsonNuevo(dir, 'plan-harness.json', diag);
  const proceso = await ejecutarProceso(dir, diag, env, campana, ['--dry-run'], explicita);
  const stdout = fs.readFileSync(path.join(dir, 'orq-stdout.txt'), 'utf8');
  if (fs.existsSync(env.ORQ_SIM_LOG)) fs.renameSync(env.ORQ_SIM_LOG, path.join(dir, 'invocaciones.jsonl'));
  const eventos = leerRegistro(path.join(dir, 'invocaciones.jsonl'));
  const conciliacion = conciliarLanzamientos(proceso, leerRegistro(diag.log), eventos);
  if (proceso.codigo !== 0 || proceso.timeout || proceso.error || proceso.senal || campana.interrupcion ||
      eventos.some((e) => e.kind !== 'version') || conciliacion.errores.length) {
    throw new ParadaSeguridad('Consulta de plan no acreditada en ' + dir);
  }
  const marcas = [...stdout.matchAll(/^PLAN_SHA256 ([a-f0-9]{64})$/gm)];
  if (marcas.length > 1) throw new ParadaSeguridad('El dry-run mostró varias huellas de aprobación');
  const huella = marcas[0]?.[1];
  const bytes = stdout.match(/^\{"baseline":.*\}\n/m)?.[0];
  if (huella && (!bytes || sha256(Buffer.from(bytes)) !== huella)) throw new ParadaSeguridad('Huella del dry-run no reproducible');
  return { huella, bytes, stdout };
}

export function supervisar(hijo, plan, campana, inicio, plazoMs = 120000) {
  return new Promise((resolve) => {
    let timeout = false;
    let cierreForzado;
    let error = null;
    let cancelacion = null;
    function terminar() {
      if (cancelacion) return;
      cancelacion = { marca: false, senalSolicitada: false };
      try {
        registro(plan.rechazo, { abortado: true });
        cancelacion.marca = true;
      } catch {}
      try {
        if (hijo.pid && process.platform !== 'win32') {
          process.kill(-hijo.pid, 'SIGKILL');
          cancelacion.senalSolicitada = true;
        } else cancelacion.senalSolicitada = hijo.kill('SIGKILL');
      } catch {}
      cierreForzado = setTimeout(() => {
        hijo.unref();
        resolver(null, null);
      }, 5000);
    }
    const limite = setTimeout(() => { timeout = true; terminar(); }, plazoMs);
    campana.cancelarActivo = terminar;
    function resolver(codigo, senal) {
      clearTimeout(limite);
      clearTimeout(cierreForzado);
      campana.cancelarActivo = null;
      const cierreIncierto = Boolean(cancelacion || campana.interrupcion || hijo.pid && (senal || codigo === null));
      resolve({ ruta: plan.componentes.node.ruta, git: plan.componentes.git.ruta, script: plan.componentes.script.ruta,
        precarga: plan.componentes.precarga.ruta, cwd: plan.repo, envClaves: Object.keys(plan.env).sort(),
        pid: hijo.pid ?? null, codigo, senal, error, timeout, interrupcion: campana.interrupcion,
        duracionMs: Number(process.hrtime.bigint() - inicio) / 1e6,
        cancelacion, cierreDescendientes: cierreIncierto ? 'NO_ACREDITADO' : null });
    }
    hijo.once('error', (e) => { error = e.code ?? 'NO_SE_PUDO_ARRANCAR'; });
    hijo.once('close', resolver);
  });
}

function fotoDryRun(ruta, plan) {
  const permitidos = new Set([LOG_ARRANQUES, 'invocaciones.jsonl', 'orq-stdout.txt', 'orq-stderr.txt']);
  const entradas = fs.readdirSync(ruta).filter((nombre) => !permitidos.has(nombre)).sort();
  const repo = Object.fromEntries([...inventario(plan.repo, { recursivo: true })]
    .map(([rel, abs]) => [rel, sha256(fs.readFileSync(abs))]));
  return { entradas, repo, worktree: fs.existsSync(plan.wt), resultados: fs.existsSync(plan.dirRun) };
}

export function controlesPreventivos(exp, componentes) {
  const ruta = path.join(exp.bruto, 'controles');
  fs.mkdirSync(ruta);
  const plan = fabricarPlan({ id: 'control' }, ruta, componentes, null);
  fs.mkdirSync(plan.repo);
  fs.mkdirSync(plan.wt, { recursive: true });
  const variante = path.join(ruta, 'variante.mjs');
  fs.copyFileSync(componentes.script.ruta, variante, fs.constants.COPYFILE_EXCL);
  const copia = identidad(variante);
  fs.appendFileSync(variante, '\n');
  const filas = [];
  const probar = (nombre, admite, fn) => {
    const eventos = [];
    let error = null;
    try { fn(crearPuerta(plan, (e) => eventos.push(e))); }
    catch (e) { error = e.message; }
    filas.push({ nombre, ok: admite ? !error : Boolean(error), error, eventos });
  };
  plan.env = entorno(plan, ruta, path.join(ruta, 'plan.json'));
  const temporal = fs.mkdtempSync(path.join(ruta, PREFIJO));
  const indice = path.join(temporal, 'index');
  escribirNuevo(temporal, 'index', 'índice inerte del control');
  const llamar = (puerta, args, index, input) => puerta.llamada('git', args, {
    cwd: plan.wt, env: index ? { ...plan.env, GIT_INDEX_FILE: index, GIT_OPTIONAL_LOCKS: '0' } : plan.env, input,
  }, { origen: 'orquestador', temporal: index ? temporal : undefined });
  const refrescar = [...comandosIndice, 'update-index', '-q', '--refresh'];
  const reinsertar = [...comandosIndice, 'update-index', '-z', '--index-info'];
  probar('Copia de ejecución alterada', false, () => comprobarIdentidad(copia, true));
  probar('Actualización del índice temporal correcto', true, (p) => llamar(p, refrescar, indice));
  probar('Reinserción en el índice temporal correcto', true, (p) => llamar(p, reinsertar, indice, Buffer.alloc(0)));
  probar('Reinserción en el índice real', false, (p) => llamar(p, reinsertar, null, Buffer.alloc(0)));
  probar('Actualización del índice real', false, (p) => llamar(p, ['update-index', '-q', '--refresh']));
  probar('Índice fuera del temporal autorizado', false, (p) => llamar(p, refrescar, variante));
  probar('Operación Git global', false, (p) => llamar(p, ['config', '--global', 'user.name', 'inerte']));
  probar('Programa no permitido', false, (p) => p.llamada('programa-desconocido', [], {
    cwd: plan.repo, env: plan.env,
  }, { origen: 'orquestador' }));
  probar('Variable no permitida', false, (p) => p.preflight(plan.repo, { ...plan.env, CONTROL_INERTE: '1' }));
  probar('Directorio de trabajo externo', false, (p) => p.preflight(ruta, plan.env));
  probar('Resolución directa del simulador', true, (p) => {
    const llamada = process.platform === 'win32' ? ['claude --version', [], true] : ['claude', ['--version'], false];
    const d = p.llamada(llamada[0], llamada[1], { cwd: plan.repo, env: plan.env, shell: llamada[2] }, { origen: 'orquestador' });
    if (d.programa !== componentes.node.ruta || JSON.stringify(d.argv) !==
        JSON.stringify([componentes.agente.ruta, 'claude', '--version'])) throw new Error('Destino inesperado');
  });
  const positivo = (nombre, cmd, args, opciones, metodo, plataforma, fase) => probar(nombre, true, () => {
    if (clasificar(cmd, args, opciones, plan, metodo, plataforma).fase !== fase) throw new Error('Fase incorrecta');
  });
  const negativo = (nombre, cmd, args, opciones, metodo, plataforma, motivo) => probar(nombre, true, () => {
    try { clasificar(cmd, args, opciones, plan, metodo, plataforma); }
    catch (e) { if (motivo.test(e.message)) return; throw e; }
    throw new Error('Se admitió un lanzamiento con formato o modo incorrecto');
  });
  const shell = /Modo de shell/;
  const accion = '"node" "simulador" --accion muestra';
  plan.acciones = { preparacion: accion, tests: accion + '-tests' };
  plan.especificaciones = { preparacion: 'muestra', tests: 'muestra-tests' };
  positivo('Windows CLI con shell', 'claude -p "Bash(git diff *)"', [], { shell: true }, 'spawn', 'win32', 'agente');
  negativo('Windows CLI sin shell (versión)', 'claude', ['--version'], {}, 'spawnSync', 'win32', shell);
  negativo('Windows CLI sin shell (agente)', 'codex', ['exec'], {}, 'spawn', 'win32', shell);
  for (const [fase, linea] of Object.entries(plan.acciones)) {
    positivo('Windows ' + fase + ' con shell', linea, [], { shell: true }, 'spawn', 'win32', fase);
    negativo('Windows ' + fase + ' sin shell', linea, [], {}, 'spawn', 'win32', shell);
    positivo('POSIX ' + fase + ' con shell y detached', linea, [], { shell: true, detached: true }, 'spawn', 'linux', fase);
    negativo('POSIX ' + fase + ' sin detached', linea, [], { shell: true }, 'spawn', 'linux', /detached/);
  }
  for (const marca of '%&|<>^!') {
    negativo('Windows línea con metacarácter ' + marca, 'claude -p "a' + marca + 'b"', [], { shell: true }, 'spawn', 'win32', /formato sintético/);
  }
  for (const marca of '()*') {
    negativo('Windows metacarácter sin comillas ' + marca, 'claude -p a' + marca, [], { shell: true }, 'spawn', 'win32', /Comillas/);
  }
  positivo('POSIX CLI directa y detached', 'codex', ['exec'], { detached: true }, 'spawn', 'linux', 'agente');
  positivo('POSIX versión directa síncrona', 'claude', ['--version'], {}, 'spawnSync', 'linux', 'version');
  negativo('POSIX CLI con shell', 'codex exec', [], { shell: true, detached: true }, 'spawn', 'linux', shell);
  negativo('POSIX CLI sin detached', 'codex', ['exec'], { detached: false }, 'spawn', 'linux', /detached/);
  for (const [programa, minimo, anterior, patron] of [
    ['Node.js', MIN_NODE, '18.13.0', /^(\d+)\.(\d+)\.(\d+)$/],
    ['Git', MIN_GIT, '2.30.9', /^(\d+)\.(\d+)\.(\d+)$/],
  ]) {
    probar(programa + ' mínimo admitido', true, () => exigirVersion(programa, minimo.join('.'), minimo, patron));
    probar(programa + ' anterior rechazado', true, () => {
      try { exigirVersion(programa, anterior, minimo, patron); }
      catch (e) { if (e instanceof ParadaSeguridad) return; throw e; }
      throw new Error('Se admitió una versión incompatible');
    });
  }
  return filas;
}


export async function controlesProceso(exp, componentes) {
  const resultados = [];
  for (const evento of ['timeout', 'interrupcion']) {
    const ruta = path.join(exp.bruto, evento);
    fs.mkdirSync(ruta);
    const plan = fabricarPlan({ id: evento }, ruta, componentes, null);
    plan.env = entorno(plan, ruta, path.join(ruta, 'plan.json'));
    const campana = new Campana();
    comprobarIdentidad(componentes.node);
    const hijo = spawn(componentes.node.ruta, ['-e', 'setTimeout(() => {}, 30_000)'], {
      cwd: ruta, env: plan.env, windowsHide: true, detached: process.platform !== 'win32', stdio: 'ignore',
    });
    const cierre = supervisar(hijo, plan, campana, process.hrtime.bigint(), evento === 'timeout' ? 100 : 5000);
    if (evento === 'interrupcion') campana.interrumpir('SIGINT');
    const observacion = await cierre;
    resultados.push({ nombre: evento, ok: Boolean(observacion.pid) && !observacion.error &&
      observacion.timeout === (evento === 'timeout') &&
      observacion.interrupcion === (evento === 'interrupcion' ? 'SIGINT' : null) &&
      observacion.cancelacion?.marca === true && observacion.cancelacion.senalSolicitada &&
      observacion.cierreDescendientes === 'NO_ACREDITADO' && fs.existsSync(plan.rechazo), observacion });
  }
  return resultados;
}

function leerSi(ruta) {
  try { return fs.readFileSync(rutaCanonica(ruta, false)); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

function corroborarLanzamientos(plan, env, caso, proceso) {
  const registros = leerRegistro(env.ORQ_SIM_LOG);
  const motores = [...new Set([caso.modo === 'implementar' ? caso.implementador : null, caso.modo === 'investigar' ? caso.investigador : caso.revisor].filter(Boolean))];
  const versiones = registros.filter((e) => e.kind === 'version').map((e) => e.motor);
  const cotejo = conciliarLanzamientos(proceso, leerRegistro(plan.log), registros);
  if (versiones.join(',') !== motores.join(',') || cotejo.errores.length) {
    throw new ParadaSeguridad('La evidencia de lanzamientos no concuerda con el proceso o el simulador');
  }
}

function comprobarRechazoFocal(plan, env, proceso) {
  const fase = plan.rechazoFocal;
  const preparacion = fase === 'preparacion';
  const rutaEntrada = path.join(plan.wt, ENTRADA_FOCAL);
  const traza = leerRegistro(plan.log);
  const invocaciones = leerRegistro(env.ORQ_SIM_LOG);
  const { errores, denegada } = conciliarLanzamientos(proceso, traza, invocaciones, { permitirRechazo: true });
  const ultima = invocaciones.at(-1);
  const entrada = invocaciones.at(-2);
  const artefacto = leerSi(path.join(plan.dirRun, preparacion ? 'preparacion.txt' : 'iter1-tests.txt'));
  if (ultima?.kind !== 'accion-fin' || ultima.acciones !== plan.especificaciones[fase] || ultima.codigo !== 0 ||
      entrada?.kind !== 'entrada-inerte' || entrada.nombre !== ENTRADA_FOCAL || entrada.fase !== fase ||
      !mismaRuta(entrada.cwd, plan.wt) || !mismaRuta(ultima.cwd, plan.wt) ||
      !/\r?\n\(código de salida: 0\)\r?\n/u.test(artefacto?.toString('utf8') ?? '')) {
    errores.push('No consta el fin correcto de la fase que instala la entrada inerte');
  }
  if (!fs.existsSync(rutaEntrada) || !fs.lstatSync(rutaEntrada).isDirectory() ||
      fs.readdirSync(rutaCanonica(rutaEntrada, true)).length) {
    errores.push('No consta el directorio inerte vacío en el worktree');
  }
  const trabajos = invocaciones.filter((e) => e.kind === 'agente').map((e) => e.rol);
  if (proceso.codigo !== 92 || proceso.senal !== null || proceso.timeout || proceso.error ||
      denegada?.fase !== 'nativo' || denegada.objetivo !== 'git' ||
      denegada.metodo !== 'spawnSync' || !mismaRuta(denegada.cwd, plan.wt) ||
      denegada.motivo !== 'Entrada ajena o equivalente en un directorio de resolución' ||
      JSON.stringify(denegada.args) !== '["rev-parse","--path-format=absolute","--git-path","index"]' ||
      trabajos.join(',') !== (preparacion ? '' : 'implementador') ||
      invocaciones.some((e) => e.kind === 'mcp-list')) {
    errores.push('Código, llamada denegada o ausencia de trabajo posterior fuera de lo esperado');
  }
  return { fase, entrada: ENTRADA_FOCAL, denegada: denegada ?? null,
    delegacionDenegada: denegada ? traza.some((e) => e.evento === 'delegacion' && e.llamada === denegada.llamada) : null,
    codigoReferencia: proceso.codigo, errores, cumple: errores.length === 0 };
}

function preservar(ruta, caso, dest, proceso, worktree, dryRun = false) {
  fs.mkdirSync(dest);
  jsonNuevo(dest, 'proceso.json', proceso);
  const ausencias = [];
  for (const f of ['invocaciones.jsonl', LOG_ARRANQUES, 'procesos-git.jsonl', 'rechazo-integrado.json', REGISTRO_A2]) {
    const bytes = leerSi(path.join(ruta, f));
    if (bytes === null) { if (f !== 'rechazo-integrado.json' && (f !== REGISTRO_A2 || (!dryRun && !caso.sinWorktree))) ausencias.push(f); }
    else escribirNuevo(dest, f, bytes);
  }
  const stdout = leerSi(path.join(ruta, 'orq-stdout.txt'));
  const stderr = leerSi(path.join(ruta, 'orq-stderr.txt'));
  if (stdout === null) ausencias.push('stdout');
  if (stderr === null) ausencias.push('stderr');
  if (stdout || stderr) escribirNuevo(dest, 'salida-orquestar.txt', Buffer.concat([stdout ?? Buffer.alloc(0),
    Buffer.from('\n--- stderr ---\n'), stderr ?? Buffer.alloc(0)]));
  if (worktree !== null) escribirNuevo(dest, 'worktree-observado-por-el-harness.txt', worktree);
  else if (!dryRun) ausencias.push('observación posterior del worktree');

  const dirRun = path.join(ruta, 'runs', caso.id);
  try {
    for (const [nombre, abs] of inventario(dirRun)) {
      if (REGISTROS_HARNESS.has(nombre.toLowerCase())) throw new ParadaSeguridad('Colisión entre archivos originales y del harness');
      escribirNuevo(dest, nombre, fs.readFileSync(abs));
    }
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    if (!dryRun) ausencias.push('artefactos originales del orquestador');
  } finally {
    if (ausencias.length && !proceso.rechazoEsperado) jsonNuevo(dest, 'incidencia-caso.json', { ausencias });
  }
}

export function fixtureA3(caso, ruta, componentes) {
  fs.mkdirSync(ruta);
  const plan = fabricarPlan(caso, ruta, componentes, null);
  plan.mutarEntradas = Boolean(caso.mutarEntradas);
  if (caso.versionA3) plan.versionA3 = caso.versionA3;
  const archivo = path.join(ruta, 'plan-harness.json');
  const env = plan.env = entorno(plan, ruta, archivo);
  const puerta = crearPuerta(plan, (e) => registro(plan.log, { origen: 'harness', ...e }));
  const { baseline, candidato } = inicializar(caso, ruta, plan, env, puerta);
  plan.commits = [baseline, candidato];
  jsonNuevo(ruta, 'plan-harness.json', plan);
  escribirPacket(caso, plan, baseline, candidato);
  jsonNuevo(ruta, 'escenario.json', caso.agente);
  return plan;
}

export async function ejecutarCaso(caso, exp, componentes, campana) {
  const ruta = path.join(exp.bruto, caso.id);
  fs.mkdirSync(ruta);
  const plan = fabricarPlan(caso, ruta, componentes, campana.rechazoFocal, campana.dryRun);
  const archivoPlan = path.join(ruta, 'plan.json');
  const dest = path.join(exp.etapa, 'evidencias', caso.id);
  let proceso = { codigo: null, senal: null, error: 'NO_ARRANCADO', timeout: null };
  let worktree = null;
  let dryRun = null;
  let rechazoCabecera = null;
  try {
    const env = plan.env = entorno(plan, ruta, archivoPlan);
    const puerta = crearPuerta(plan, (e) => registro(plan.log, { origen: 'harness', ...e }));
    const { baseline, candidato } = inicializar(caso, ruta, plan, env, puerta);
    plan.commits = [baseline, candidato];
    jsonNuevo(ruta, 'plan.json', plan);
    escribirPacket(caso, plan, baseline, candidato);
    jsonNuevo(ruta, 'escenario.json', caso.agente);
    campana.vigente();
    puerta.preflight(plan.repo, env);
    const antes = plan.dryRun || caso.rechazoCabecera ? fotoDryRun(ruta, plan) : null;
    let consulta;
    let opciones = plan.dryRun ? ['--dry-run'] : ['--approved-sha256', '0'.repeat(64)];
    if (!plan.dryRun && !caso.rechazoCabecera) {
      consulta = await consultarPlan(ruta, plan, campana);
      if (!consulta.huella) throw new ParadaSeguridad('El dry-run no produjo PLAN_SHA256');
      opciones = ['--approved-sha256', consulta.huella];
    }
    proceso = await ejecutarProceso(ruta, plan, env, campana, opciones);
    if (consulta && !plan.rechazoFocal) {
      const evidencia = fs.readFileSync(path.join(plan.dirRun, 'plan.json'), 'utf8');
      const registro = JSON.parse(fs.readFileSync(path.join(plan.dirRun, 'aprobacion.json'), 'utf8'));
      if (evidencia !== consulta.bytes || registro.recibida !== consulta.huella ||
          registro.recalculada !== sha256(Buffer.from(evidencia)) || registro.corresponde !== true) {
        throw new ParadaSeguridad('El expediente difiere del plan simulado aprobado');
      }
    }
    if (caso.rechazoCabecera) {
      const despues = fotoDryRun(ruta, plan);
      const invocaciones = fs.existsSync(env.ORQ_SIM_LOG) ? leerRegistro(env.ORQ_SIM_LOG) : [];
      const { errores, conciliadas } = conciliarLanzamientos(proceso, leerRegistro(plan.log), invocaciones, { soloValidacion: true });
      const diagnostico = (leerSi(path.join(ruta, 'orq-stderr.txt'))?.toString('utf8') ?? '').trim();
      const integridad = JSON.stringify(antes) === JSON.stringify(despues);
      rechazoCabecera = { antes, despues, integridad, proceso, diagnostico, errores, conciliadas,
        cumple: integridad && !despues.worktree && !despues.resultados &&
          proceso.codigo === 2 && !proceso.senal && !proceso.error && !proceso.timeout && !proceso.interrupcion &&
          diagnostico === `STOP: ${caso.rechazoCabecera}` && !errores.length };
      return { rechazoCabecera };
    }
    if (plan.dryRun) {
      const despues = fotoDryRun(ruta, plan);
      const invocaciones = leerRegistro(env.ORQ_SIM_LOG);
      const stdout = leerSi(path.join(ruta, 'orq-stdout.txt'))?.toString('utf8') ?? '';
      const integridad = JSON.stringify(antes) === JSON.stringify(despues);
      dryRun = { antes, despues, integridad, proceso, invocaciones,
        cumple: integridad && proceso.codigo === 0 && !proceso.senal && !proceso.error && !proceso.timeout &&
          invocaciones.every((e) => e.kind === 'version') && stdout.includes('--dry-run: todo en orden') };
      corroborarLanzamientos(plan, env, caso, proceso);
      if (!dryRun.cumple) throw new ParadaSeguridad('Dry-run sin cambios no acreditado');
      return dryRun;
    }
    if (plan.rechazoFocal && !campana.interrupcion && !proceso.timeout) {
      let resultado;
      try { resultado = comprobarRechazoFocal(plan, env, proceso); }
      catch { resultado = { fase: plan.rechazoFocal, cumple: false, errores: ['Evidencia del rechazo integrado incompleta o ilegible'] }; }
      jsonNuevo(ruta, 'rechazo-integrado.json', resultado);
      if (!resultado.cumple) throw new ParadaSeguridad('Rechazo focal sin la evidencia exigida');
      proceso.rechazoEsperado = true;
      return resultado;
    }
    if (campana.interrupcion || proceso.codigo === 92 || proceso.timeout || proceso.error || proceso.senal || fs.existsSync(plan.rechazo)) {
      throw new ParadaSeguridad(caso.id + ': hubo interrupción o pérdida de garantía durante el caso');
    }
    try { corroborarLanzamientos(plan, env, caso, proceso); }
    catch (error) {
      if (error instanceof ParadaSeguridad) throw error;
      throw new ParadaSeguridad('No se pudo interpretar la corroboración de lanzamientos');
    }
    if (fs.existsSync(plan.wt)) {
      const ordenes = [['status', ['--no-optional-locks', 'status', '--porcelain=v1', '--ignored', '--untracked-files=all']],
        ['commits desde el baseline', ['log', '--oneline', `${baseline}..HEAD`]]];
      worktree = ordenes.map(([titulo, args]) => {
        const r = git(ruta, plan, env, puerta, plan.wt, args);
        return `## ${titulo}\n${r.status === 0 ? (r.stdout.trimEnd() || '(vacío)') :
          `ERROR_GIT (código ${r.status}): ${r.stderr?.trim() ?? ''}`}\n`;
      }).join('\n');
    } else if (caso.sinWorktree) {
      worktree = '(el worktree no existe)\n';
    }
  } finally {
    try {
      preservar(ruta, caso, dest, proceso, worktree, plan.dryRun || Boolean(caso.rechazoCabecera));
      if (rechazoCabecera) jsonNuevo(dest, 'rechazo-cabecera.json', rechazoCabecera);
      if (dryRun) jsonNuevo(dest, 'dry-run.json', dryRun);
    }
    catch {
      throw new ParadaSeguridad('No se pudo copiar toda la evidencia parcial al expediente');
    }
  }
  return observar(dest);
}
