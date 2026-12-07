'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { sha256, mismaRuta, rutaCanonica } = require('./integridad.cjs');
const { comandosIndice, compararCommits, PREFIJO } = require('./observador-a2.cjs');

function esIgual(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

function gitPermitido(args, cwd, env, plan, temporal, entrada) {
  const sha = (v) => /^[0-9a-f]{40}$/.test(v ?? '');
  const exacta = (...patron) => esIgual(args, patron);
  const repo = mismaRuta(cwd, plan.repo);
  const indexInfo = exacta(...comandosIndice, 'update-index', '-z', '--index-info');
  if (indexInfo ? !Buffer.isBuffer(entrada) : entrada !== undefined) return false;
  if (env.GIT_INDEX_FILE !== undefined) {
    if (repo || !temporal || !mismaRuta(path.dirname(temporal), path.dirname(plan.repo)) ||
        !new RegExp('^' + PREFIJO + '[A-Za-z0-9]{6}$').test(path.basename(temporal)) ||
        !mismaRuta(env.GIT_INDEX_FILE, path.join(temporal, 'index')) || env.GIT_OPTIONAL_LOCKS !== '0') return false;
    rutaCanonica(temporal, true);
    rutaCanonica(env.GIT_INDEX_FILE, false);
    const opciones = args.slice(0, comandosIndice.length);
    const orden = args.slice(comandosIndice.length);
    if (!esIgual(opciones, comandosIndice)) return false;
    return indexInfo || [
      ['rev-parse', 'HEAD'],
      ['ls-files', '--stage', '-z'],
      ['ls-files', '-v', '-z'],
      ['update-index', '-q', '--refresh'],
      ['diff-files', '--name-only', '-z', '--ignore-submodules=none', '--'],
      ['ls-files', '--others', '--exclude-standard', '-z'],
      ['ls-files', '--others', '--ignored', '--exclude-standard', '-z'],
    ].some((permitida) => esIgual(orden, permitida)) ||
      (sha(orden[4]) && esIgual(orden, ['diff-index', '--cached', '--name-only', '-z', orden[4], '--']));
  }
  if (temporal) return !repo && exacta('rev-parse', '--path-format=absolute', '--git-path', 'index');
  if (args[0] === 'rev-parse') {
    if (repo && exacta('rev-parse', '--show-toplevel')) return true;
    if (repo && args.length === 4 && args[1] === '--verify' && args[2] === '--quiet') {
      return args[3] === 'refs/heads/handoff/' + path.basename(plan.wt) ||
        /^[0-9a-f]{40}\^\{commit\}$/.test(args[3]);
    }
    return !plan.dryRun && (exacta('rev-parse', 'HEAD') || (!repo && exacta('rev-parse', 'HEAD^{tree}')));
  }
  if (plan.dryRun) return false;
  if (exacta('status', '--porcelain=v1', '--untracked-files=all')) return true;
  if (repo) {
    return exacta('symbolic-ref', '--short', '-q', 'HEAD') || compararCommits(plan, args) ||
      (sha(args[5]) && exacta('worktree', 'add', '--quiet', '--detach', plan.wt, args[5])) ||
      (sha(args[6]) && exacta('worktree', 'add', '--quiet', '-b', 'handoff/' + path.basename(plan.wt), plan.wt, args[6])) ||
      (sha(args[2]) && sha(args[3]) && exacta('diff', '--name-only', args[2], args[3], '--', '.claude', '.codex'));
  }
  if (exacta('symbolic-ref', '--short', '-q', 'HEAD')) return true;
  if (exacta('add', '-A') || exacta('write-tree') || exacta('ls-files', '--stage', '-z') ||
      exacta('config', 'user.email')) return true;
  if (args[0] === 'diff') {
    const refs = args[1] === '--stat' ? args.slice(2) : args.slice(1);
    return refs.length === 2 && ((refs[0] === '--cached' && sha(refs[1])) ||
      (sha(refs[0]) && (refs[1] === 'HEAD' || sha(refs[1]))));
  }
  const msg = args.at(-1);
  return typeof msg === 'string' && ['claude', 'codex'].some((motor) => [1, 2].some((iter) =>
    msg === `handoff ${path.basename(plan.wt)}: iteración ${iter} (${motor})`)) &&
    (exacta('commit', '--quiet', '-m', msg) ||
      exacta('-c', 'user.name=Orquestador', '-c', 'user.email=orquestador@local', 'commit', '--quiet', '-m', msg));
}


const CLIS = ['claude', 'codex'];
const LOG_ARRANQUES = 'lanzamientos.jsonl';
const ENTRADA_FOCAL = process.platform === 'win32' ? 'codex.exe' : 'codex';
const MCP_ARGS = ['-c', 'features.plugins=false', '-c', 'features.apps=false', 'mcp', 'list', '--json'];
const MCP_RESPUESTA = [{ name: 'servidor-simulado', enabled: true }, { name: 'otro-simulado', enabled: false }];

class ParadaSeguridad extends Error {}

function statClave(ruta) {
  const { dev, ino, size, mtimeNs, ctimeNs, mode, nlink } = fs.lstatSync(ruta, { bigint: true });
  return [dev, ino, size, mtimeNs, ctimeNs, mode, nlink].join('/');
}

function identidad(ruta, ejecutable = false) {
  rutaCanonica(ruta, false, ejecutable ? null : 1);
  return { ruta, ejecutable, clave: statClave(ruta), hash: sha256(fs.readFileSync(ruta)) };
}

function comprobarIdentidad(componente, huella = false) {
  const { ruta, clave, hash, ejecutable } = componente;
  rutaCanonica(ruta, false, ejecutable ? null : 1);
  if (statClave(ruta) !== clave || (huella && sha256(fs.readFileSync(ruta)) !== hash)) {
    throw new ParadaSeguridad('Cambió un componente autorizado');
  }
}

function tokenizar(linea) {
  if (typeof linea !== 'string' || /[\r\n\t%&|<>^!]/.test(linea)) {
    throw new ParadaSeguridad('Línea de shell fuera del formato sintético');
  }
  const partes = linea.match(/"[^"]*"|[^ "\t]+/g) ?? [];
  if (!partes.length || partes.join(' ') !== linea || partes.some((p) => p[0] !== '"' && /[()*]/.test(p))) {
    throw new ParadaSeguridad('Comillas o argumentos de shell fuera del formato sintético');
  }
  return partes.map((p) => p.startsWith('"') ? p.slice(1, -1) : p);
}

function clasificar(comando, args, opciones, plan, metodo, plataforma = process.platform) {
  const windows = plataforma === 'win32';
  const fase = Object.keys(plan.acciones).find((f) => plan.acciones[f] === comando);
  const conShell = windows || fase !== undefined;
  if (conShell ? opciones.shell !== true || args.length !== 0 :
      opciones.shell !== undefined && opciones.shell !== false) {
    throw new ParadaSeguridad('Modo de shell incompatible con el contrato de lanzamiento');
  }
  if (!windows && metodo === 'spawn' && opciones.detached !== true) {
    throw new ParadaSeguridad('spawn POSIX requiere detached: true');
  }
  if (fase) {
    if (windows) tokenizar(comando);
    return { objetivo: 'node', fase, args: [plan.componentes.agente.ruta, '--accion', plan.especificaciones[fase]] };
  }
  if (windows) [comando, ...args] = tokenizar(comando);
  if (CLIS.includes(comando)) {
    if (esIgual(args, ['--version'])) return { objetivo: comando, fase: 'version', args };
    if (comando === 'codex' && esIgual(args, MCP_ARGS)) return { objetivo: comando, fase: 'mcp', args };
    if ((comando === 'codex' && args[0] === 'exec') || (comando === 'claude' && args[0] === '-p')) {
      // Los argumentos se entregan sin shell a código local. El simulador valida el contrato del rol.
      return { objetivo: comando, fase: 'agente', args };
    }
  }
  throw new ParadaSeguridad('Invocación de CLI fuera del contrato');
}

function gitFixture(args, cwd, plan, origen) {
  const exacta = (...patron) => esIgual(args, patron);
  const sha = (v) => /^[0-9a-f]{40}$/.test(v ?? '');
  if (origen === 'simulador') {
    return mismaRuta(cwd, plan.wt) && (exacta('add', '-A') || exacta('commit', '-q', '-m', 'commit simulado') ||
      exacta('rev-parse', '--git-path', 'index') ||
      (args.length === 3 && args[0] === 'add' && args[1] === '--' && args[2] === 'extra.txt'));
  }
  if (origen !== 'harness') return false;
  if (mismaRuta(cwd, plan.repo)) {
    return exacta('init', '-q', '--initial-branch=main') || exacta('config', 'user.name', 'Simulado') ||
      exacta('config', 'user.email', 'simulado@example.invalid') || exacta('config', 'core.autocrlf', 'false') ||
      (plan.cache && (exacta('config', 'core.trustctime', 'false') || exacta('config', 'core.checkStat', 'minimal'))) ||
      exacta('add', '-A') || exacta('commit', '-q', '-m', 'baseline sintético') ||
      exacta('commit', '-q', '-am', 'candidato sintético') || exacta('rev-parse', 'HEAD') ||
      exacta('checkout', '-q', '-b', 'cand') || exacta('checkout', '-q', 'main') || exacta('remote') ||
      (sha(args[4]) && exacta('ls-tree', '-r', '-z', '--name-only', args[4]));
  }
  return exacta('--no-optional-locks', 'status', '--porcelain=v1', '--ignored', '--untracked-files=all') ||
    (/^[a-f0-9]{40}\.\.HEAD$/.test(args[2] ?? '') && exacta('log', '--oneline', args[2]));
}

function crearPuerta(plan, registrar) {
  let detenida = false;
  const { componentes } = plan;
  if (!mismaRuta(process.execPath, componentes.node.ruta)) throw new ParadaSeguridad('Node fuera del plan');
  for (const c of Object.values(componentes)) comprobarIdentidad(c, !c.ejecutable);

  function revisar(cwd, env, temporal) {
    if (detenida || fs.existsSync(plan.rechazo)) throw new ParadaSeguridad('Caso detenido');
    if (!plan.cwd.some((dir) => mismaRuta(dir, cwd))) throw new ParadaSeguridad('Directorio fuera del fixture');
    rutaCanonica(cwd, true);
    for (const nombre of fs.readdirSync(cwd)) {
      if (/^(?:codex|claude|node|git)(?:\.|$)/i.test(nombre.replace(/[. ]+$/, ''))) {
        throw new ParadaSeguridad('Entrada ajena o equivalente en un directorio de resolución');
      }
    }
    const esperadas = { ...plan.env };
    if (temporal && env.GIT_INDEX_FILE !== undefined) {
      esperadas.GIT_INDEX_FILE = path.join(temporal, 'index');
      esperadas.GIT_OPTIONAL_LOCKS = '0';
    }
    if (Object.keys(env).length !== Object.keys(esperadas).length ||
        Object.entries(esperadas).some(([k, v]) => env[k] !== v)) {
      const claves = [...new Set([...Object.keys(env), ...Object.keys(esperadas)])];
      const diferencias = claves.filter((k) => env[k] !== esperadas[k]);
      throw new ParadaSeguridad('Entorno distinto de la lista permitida (' + diferencias.join(', ') + ')');
    }
    if (fs.readdirSync(rutaCanonica(plan.env.PATH, true)).length) {
      throw new ParadaSeguridad('El PATH del fixture debe estar vacío');
    }
    for (const c of Object.values(componentes)) comprobarIdentidad(c);
  }

  function verificar(fn, contexto) {
    try { return fn(); }
    catch (error) {
      detenida = true;
      registrar({ ...contexto, decision: 'rechazo', motivo: error.message });
      throw new ParadaSeguridad(error.message);
    }
  }

  return {
    preflight(cwd, env) { verificar(() => revisar(cwd, env), { cwd, fase: 'preflight' }); },
    llamada(comando, args, opciones, { origen = 'harness', traza = {}, temporal } = {}) {
      const cwd = opciones.cwd ?? process.cwd();
      const env = opciones.env ?? process.env;
      const contexto = { ...traza, cwd, fase: 'sin-clasificar' };
      return verificar(() => {
        if (!Array.isArray(args) || args.some((a) => typeof a !== 'string')) throw new ParadaSeguridad('Argumentos no válidos');
        const orquestador = origen === 'orquestador';
        const nativo = !opciones.shell && (orquestador ? comando === 'git' : comando === componentes.git.ruta);
        let datos;
        let programa;
        let argv;
        if (nativo) {
          datos = { objetivo: 'git', fase: 'nativo', args };
          Object.assign(contexto, datos);
          if (!(orquestador ? gitPermitido(args, cwd, env, plan, temporal, opciones.input) : (origen === 'simulador' && temporal ? plan.cache &&
              esIgual(args, [...comandosIndice, 'diff-files', '--name-only', '-z', '--ignore-submodules=none', '--']) &&
              gitPermitido(args, cwd, env, plan, temporal, opciones.input) : gitFixture(args, cwd, plan, origen)))) {
            throw new ParadaSeguridad('Operación Git fuera del perímetro sintético autorizado');
          }
          programa = componentes.git.ruta;
          argv = args;
        } else {
          if (!orquestador) throw new ParadaSeguridad('Llamada no reconocida por la puerta');
          Object.assign(contexto, { shell: opciones.shell ?? null, detached: opciones.detached ?? null });
          datos = clasificar(comando, args, opciones, plan, traza.metodo);
          if ((plan.dryRun && datos.fase !== 'version') || (datos.fase === 'version') !== mismaRuta(cwd, plan.repo)) {
            throw new ParadaSeguridad('Contexto de lanzamiento distinto de la fase');
          }
          programa = componentes.node.ruta;
          argv = datos.objetivo === 'node' ? datos.args : [componentes.agente.ruta, datos.objetivo, ...datos.args];
        }
        Object.assign(contexto, datos, { ruta: programa, argv });
        revisar(cwd, env, temporal);
        registrar({ ...contexto, decision: 'admitido' });
        return { programa, argv, cwd, env };
      }, contexto);
    },
  };
}

module.exports = {
  crearPuerta, clasificar, ParadaSeguridad, MCP_ARGS, MCP_RESPUESTA, LOG_ARRANQUES, ENTRADA_FOCAL, identidad, comprobarIdentidad,
};
