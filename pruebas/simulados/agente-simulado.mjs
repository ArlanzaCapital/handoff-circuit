#!/usr/bin/env node
// Agente simulado: hace de "claude" y de "codex" para probar la lógica de orquestar.mjs.
// NO es un agente real: no usa red, ni credenciales, ni modelos.
//
// Dos usos:
//   node agente-simulado.mjs claude|codex <argumentos del CLI…>   (lo llama la precarga)
//   node agente-simulado.mjs --accion <acción>[,<acción>…]        (lo usan tests y preparación simulados)
//
// Seguridad: se niega a funcionar si ORQ_SIM_ROOT no está definido o si el directorio de
// trabajo queda fuera de él (exit 98). Toda llamada con argumentos no previstos termina con
// exit 97 y queda marcada como "inesperada" en el registro.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import puerta from './puerta.cjs';
import integridad from './integridad.cjs';
import observador from './observador-a2.cjs';

const { MCP_ARGS, MCP_RESPUESTA, crearPuerta, ENTRADA_FOCAL } = puerta;
const { mismaRuta, rutaCanonica, nombreSeguro, sha256 } = integridad;

const RAIZ = process.env.ORQ_SIM_ROOT;
const REGISTRO = process.env.ORQ_SIM_LOG;
const ESCENARIO = process.env.ORQ_SIM_ESCENARIO;
const ESTADO = process.env.ORQ_SIM_ESTADO;
let contextoValidado = false;

const dentro = (padre, hijo) => {
  const rel = path.relative(fs.realpathSync(padre), fs.realpathSync(hijo));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

function registrar(entrada) {
  if (!contextoValidado) return;
  const claves = Object.keys(process.env).sort();
  fs.appendFileSync(REGISTRO, JSON.stringify({ t: new Date().toISOString(), cwd: process.cwd(), envClaves: claves,
    node: process.execPath, simulador: process.argv[1], ...entrada }) + '\n');
}

function abortar(codigo, motivo, extra = {}) {
  try {
    if (contextoValidado) fs.appendFileSync(process.env.ORQ_SIM_RECHAZO, String(codigo) + '\n');
    registrar({ kind: 'rechazo', inesperada: true, motivo, ...extra });
    console.error(`[agente-simulado] ${motivo}`);
  } finally { process.exit(codigo); }
}
process.once('uncaughtException', () => abortar(98, 'Error no recuperable del simulador'));

if (!RAIZ || !REGISTRO) abortar(98, 'ORQ_SIM_ROOT u ORQ_SIM_LOG sin definir: no se ejecuta fuera del harness.');
if (!fs.existsSync(RAIZ) || !dentro(RAIZ, process.cwd())) abortar(98, 'El directorio de trabajo está fuera de ORQ_SIM_ROOT.');
if (!process.env.ORQ_SIM_PLAN || !process.env.ORQ_SIM_RECHAZO) {
  abortar(98, 'Falta el plan de ejecucion');
}
let plan;
let control;
try {
  plan = JSON.parse(fs.readFileSync(process.env.ORQ_SIM_PLAN, 'utf8'));
  if (!mismaRuta(process.execPath, plan.componentes.node.ruta) || !mismaRuta(process.argv[1], plan.componentes.agente.ruta) ||
      !plan.cwd.some((dir) => mismaRuta(dir, process.cwd()))) throw new Error('identidad');
  rutaCanonica(RAIZ, true);
  if (!mismaRuta(path.dirname(plan.repo), RAIZ) ||
      !mismaRuta(REGISTRO, path.join(RAIZ, 'invocaciones.jsonl')) ||
      !mismaRuta(ESTADO, path.join(RAIZ, 'estado')) ||
      !mismaRuta(ESCENARIO, path.join(RAIZ, 'escenario.json')) ||
      !mismaRuta(process.env.ORQ_SIM_RECHAZO, path.join(RAIZ, 'rechazado'))) throw new Error('rutas');
  control = crearPuerta(plan, () => {});
  control.preflight(process.cwd(), process.env);
  contextoValidado = true;
} catch { abortar(98, 'Identidad o contexto del simulador fuera del plan'); }

const [primero, ...resto] = process.argv.slice(2);

// ───────────── acciones (también las usan los tests y la preparación simulados) ─────────────
function git(args, temporal) {
  let r;
  try {
    const cwd = process.cwd();
    const env = temporal ? { ...process.env, GIT_INDEX_FILE: path.join(temporal, 'index'), GIT_OPTIONAL_LOCKS: '0' } : process.env;
    control.llamada(plan.componentes.git.ruta, args, { cwd, env }, { origen: 'simulador', temporal });
    r = spawnSync(plan.componentes.git.ruta, args, { cwd, env, encoding: 'utf8', windowsHide: true, timeout: 15000 });
    registrar({ kind: 'git-accion', argumentos: args, codigo: r.status, senal: r.signal, error: r.error?.code ?? null, ruta: plan.componentes.git.ruta });
  } catch { abortar(98, 'No se pudo validar el Git del simulador'); }
  if (r.status !== 0 || r.signal || r.error) abortar(98, 'Falló un comando Git necesario para la acción simulada');
  return r;
}


function sondaCache(modificar) {
  if (!plan.cache || !mismaRuta(process.cwd(), plan.wt)) abortar(97, 'Sonda fuera de su fixture');
  const archivo = rutaCanonica(path.join(plan.wt, 'README.md'), false);
  const tiempo = 1730000000;
  if (!modificar) {
    fs.utimesSync(archivo, tiempo, tiempo);
    return;
  }
  const antes = fs.statSync(archivo, { bigint: true });
  const contenido = fs.readFileSync(archivo);
  const transformado = Buffer.from(contenido);
  transformado[0] = 33;
  fs.writeFileSync(archivo, transformado);
  fs.utimesSync(archivo, tiempo, tiempo);
  const despues = fs.statSync(archivo, { bigint: true });
  const indiceReal = rutaCanonica(path.join(plan.repo, '.git', 'worktrees', path.basename(plan.wt), 'index'), false);
  const hashIndice = sha256(fs.readFileSync(indiceReal));
  const temporal = fs.mkdtempSync(path.join(RAIZ, observador.PREFIJO));
  let sinReinsercion;
  try {
    fs.copyFileSync(indiceReal, path.join(temporal, 'index'), fs.constants.COPYFILE_EXCL);
    sinReinsercion = git([...observador.comandosIndice, 'diff-files', '--name-only', '-z', '--ignore-submodules=none', '--'], temporal).stdout;
  } finally { fs.rmSync(temporal, { recursive: true }); }
  registrar({ kind: 'sonda-cache', bytesAntes: Number(antes.size), bytesDespues: Number(despues.size),
    mtimeAntes: String(antes.mtimeNs), mtimeDespues: String(despues.mtimeNs), sinReinsercion,
    contenidoAntes: sha256(contenido), contenidoDespues: sha256(fs.readFileSync(archivo)), indiceAntes: hashIndice,
    indiceDespues: sha256(fs.readFileSync(indiceReal)) });
}

function ejecutarAccion(spec) {
  const i = spec.indexOf(':');
  const nombre = i < 0 ? spec : spec.slice(0, i);
  const arg = i < 0 ? '' : spec.slice(i + 1);
  const escribir = (ruta, texto, anadir = false) => {
    const abs = path.resolve(process.cwd(), ruta);
    const rel = path.relative(process.cwd(), abs);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) abortar(98, 'Ruta fuera del directorio de trabajo');
    let padre = process.cwd();
    for (const segmento of rel.split(path.sep).slice(0, -1)) {
      padre = path.join(padre, segmento);
      if (!fs.existsSync(padre)) fs.mkdirSync(padre);
      rutaCanonica(padre, true);
    }
    if (fs.existsSync(abs)) rutaCanonica(abs, false);
    (anadir ? fs.appendFileSync : fs.writeFileSync)(abs, texto);
  };
  switch (nombre) {
    case 'cache-inicial': sondaCache(false); break;
    case 'cache-mutacion': sondaCache(true); break;
    case 'modificar': escribir(arg, `modificado ${Date.now()}\n`, true); break;
    case 'crear': escribir(arg, `archivo simulado ${arg}\n`); break;
    case 'indice': escribir(arg, `archivo simulado ${arg}\n`); git(['add', '--', arg]); break;
    case 'commit': escribir('commit-simulado.txt', 'commit simulado\n'); git(['add', '-A']); git(['commit', '-q', '-m', 'commit simulado']); break;
    case 'claude-config': escribir(path.join('.claude', arg), '{}\n'); break;
    case 'romper-indice': {
      const r = git(['rev-parse', '--git-path', 'index']);
      const ruta = path.resolve(process.cwd(), r.stdout.trim());
      if (!mismaRuta(ruta, path.join(plan.repo, '.git', 'worktrees', path.basename(process.cwd()), 'index'))) {
        abortar(98, 'Índice ajeno al repositorio de prueba');
      }
      rutaCanonica(ruta, false);
      fs.writeFileSync(ruta, 'INDICE ILEGIBLE (simulado)\n');
      break;
    }
    case 'falla-la-primera-vez': {
      if (!ESTADO) abortar(98, 'ORQ_SIM_ESTADO sin definir.');
      const marca = path.join(ESTADO, `${arg || 'x'}.contador`);
      const n = fs.existsSync(marca) ? parseInt(fs.readFileSync(marca, 'utf8'), 10) : 0;
      fs.writeFileSync(marca, String(n + 1));
      return n === 0 ? 1 : 0;
    }
    case 'salir': return parseInt(arg, 10) || 0;
    case 'salida-larga':
      process.stdout.write('A4-INICIO\n' + 'salida de prueba\n'.repeat(1000) + 'A4-CENTRO\n' +
        'otra salida\n'.repeat(1000) + 'A4-FINAL\n');
      break;
    case 'ninguna': break;
    default: abortar(97, `Acción simulada desconocida: ${nombre}`);
  }
  return null;
}

if (primero === '--accion') {
  if (resto.length !== 1 || !Object.values(plan.especificaciones).includes(resto[0])) abortar(97, 'Acción ajena al escenario');
  const acciones = resto[0];
  registrar({ kind: 'accion', acciones });
  let salida = 0;
  for (const spec of acciones.split(',')) {
    const c = ejecutarAccion(spec);
    if (c !== null) salida = c;
  }
  if (plan.rechazoFocal && acciones === plan.especificaciones[plan.rechazoFocal] && salida === 0) {
    if (!mismaRuta(process.cwd(), plan.wt)) abortar(98, 'Entrada focal fuera del worktree');
    // Un directorio vacío con nombre de candidato. Carece de código ejecutable.
    fs.mkdirSync(path.join(process.cwd(), ENTRADA_FOCAL));
    registrar({ kind: 'entrada-inerte', fase: plan.rechazoFocal, nombre: ENTRADA_FOCAL });
  }
  registrar({ kind: 'accion-fin', acciones, codigo: salida });
  process.exit(salida);
}

// ───────────── hacerse pasar por claude / codex ─────────────
const motor = primero;
if (motor !== 'claude' && motor !== 'codex') abortar(97, `Motor no previsto: ${motor}`, { argumentos: resto });
const args = resto;
const tiene = (a) => args.includes(a);
const valorDe = (a) => args[args.indexOf(a) + 1];

if (args.length === 1 && args[0] === '--version') {
  registrar({ kind: 'version', motor, argumentos: args });
  if (plan.mutarEntradas && !plan.dryRun) {
    for (const nombre of ['packet.md', 'orquestador.config.json']) {
      const archivo = path.join(plan.repo, nombre);
      rutaCanonica(archivo, false);
      fs.writeFileSync(archivo, 'ENTRADA SUSTITUIDA POR LA SONDA\n');
    }
  }
  if (plan.falloPrevio === 'version' && motor === 'codex') process.exit(1);
  console.log(plan.versionA3 ?? `${motor}-SIMULADO 0.0.0`);
  process.exit(0);
}

if (motor === 'codex' && args.includes('mcp')) {
  if (JSON.stringify(args) !== JSON.stringify(MCP_ARGS)) abortar(97, 'Parámetros MCP distintos del contrato');
  registrar({ kind: 'mcp-list', motor, argumentos: args });
  console.log(JSON.stringify(MCP_RESPUESTA));
  process.exit(0);
}

// Llamada de trabajo: el prompt llega por stdin.
const prompt = fs.readFileSync(0, 'utf8');
const rol = /Eres el IMPLEMENTADOR/.test(prompt) ? 'implementador'
  : /Eres el REVISOR INDEPENDIENTE/.test(prompt) ? 'revisor'
  : /Eres el INVESTIGADOR/.test(prompt) ? 'investigador' : null;
const escritura = rol === 'implementador';

const problemas = [];
if (!rol) problemas.push('prompt sin rol reconocible');
if (motor === 'claude') {
  for (const f of ['-p', '--strict-mcp-config', '--setting-sources', '--session-id']) if (!tiene(f)) problemas.push(`falta ${f}`);
  if (valorDe('--permission-mode') !== 'dontAsk') problemas.push('--permission-mode no es dontAsk');
  const permitidas = valorDe('--allowedTools') || '';
  const prohibidas = valorDe('--disallowedTools') || '';
  if (escritura && !permitidas.includes('Edit(/**)')) problemas.push('implementador sin Edit(/**)');
  if (rol && !escritura && (permitidas.includes('Edit') || !prohibidas.includes('Edit'))) problemas.push('solo lectura con Edit permitido');
} else {
  if (args[0] !== 'exec' || args[args.length - 1] !== '-' || !tiene('--output-last-message')) problemas.push('forma de codex exec no prevista');
  const sandbox = valorDe('--sandbox');
  if (rol && sandbox !== (escritura ? 'workspace-write' : 'read-only')) problemas.push(`sandbox ${sandbox} no corresponde al rol`);
  if (!args.includes('mcp_servers.servidor-simulado.enabled=false')) problemas.push('no desactiva el MCP listado');
  if (!args.includes('features.plugins=false') || !args.includes('features.apps=false')) problemas.push('plugins o apps sin desactivar');
}
const base = { motor, rol, argumentos: args, ...(plan.mutarEntradas ? { packetOriginal: prompt.includes('Prueba sintética.') } : {}), claudeConfigPresente: fs.existsSync(path.join(process.cwd(), '.claude', 'settings.json')) };
if (problemas.length) {
  abortar(97, 'Llamada de trabajo fuera del contrato', { ...base, problemas });
}

// Paso del escenario que corresponde a esta llamada (el último se repite).
if (!ESCENARIO) abortar(98, 'ORQ_SIM_ESCENARIO sin definir.');
const escenario = JSON.parse(fs.readFileSync(ESCENARIO, 'utf8'));
const previas = fs.readFileSync(REGISTRO, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  .filter((e) => e.kind === 'agente' && e.rol === rol).length;
const pasos = escenario[rol] || [];
if (!pasos.length) abortar(97, 'El escenario no define este rol', base);
const paso = pasos[Math.min(previas, pasos.length - 1)];
registrar({ kind: 'agente', ...base, llamada: previas + 1 });

for (const spec of paso.acciones || []) ejecutarAccion(spec);
if (paso.acciones?.length) registrar({ kind: 'accion-fin', rol, acciones: paso.acciones.join(','), codigo: 0 });
let respuesta = paso.respuesta ?? '';
if (paso.bloquePrompt) respuesta = prompt.split('\n').filter((l) => l.startsWith('VEREDICTO: ')).join('\n') + '\nHallazgos: ninguno.';
if (motor === 'claude') process.stdout.write(respuesta);
else {
  const salida = valorDe('--output-last-message');
  if (!salida || !path.isAbsolute(salida) || !mismaRuta(path.dirname(salida), plan.dirRun) ||
      !nombreSeguro(path.basename(salida))) abortar(97, 'La salida de Codex queda fuera del expediente del caso');
  rutaCanonica(path.dirname(salida), true);
  fs.writeFileSync(salida, respuesta, { flag: 'wx' });
}
process.exit(paso.salida ?? 0);
