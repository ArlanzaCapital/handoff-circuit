import path from 'node:path';
import puerta from './puerta.cjs';
import integridad from './integridad.cjs';

const { mismaRuta } = integridad;
const { MCP_ARGS } = puerta;
const fases = { version: 'version', 'mcp-list': 'mcp', agente: 'agente' };
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const absoluta = (ruta) => typeof ruta === 'string' && path.isAbsolute(ruta);

export function conciliarLanzamientos(proceso, traza, invocaciones, { permitirRechazo = false, soloValidacion = false } = {}) {
  const errores = [];
  if (!proceso || !Number.isInteger(proceso.pid) || proceso.pid <= 0 ||
      ![proceso.ruta, proceso.git, proceso.script, proceso.precarga, proceso.cwd].every(absoluta)) {
    return { errores: ['Metadatos de proceso insuficientes para conciliar los lanzamientos'] };
  }
  if (!Array.isArray(traza) || !traza.length || traza.some((e) => !e || !['harness', 'orquestador'].includes(e.origen))) {
    return { errores: ['Registro de lanzamientos ausente, vacío o inválido'] };
  }
  if (!Array.isArray(invocaciones) || (!soloValidacion && !invocaciones.length) || invocaciones.some((e) => !e || e.inesperada)) {
    return { errores: ['Invocaciones insuficientes o inválidas para conciliar los lanzamientos'] };
  }
  const bin = path.dirname(proceso.script);
  const wt = path.join(proceso.cwd, '..', 'worktrees', path.basename(path.dirname(proceso.cwd)));
  const simulador = path.join(bin, 'agente-simulado.mjs');
  if (path.basename(proceso.cwd) !== 'repo' || path.basename(proceso.script) !== 'orquestar.mjs' ||
      !mismaRuta(proceso.precarga, path.join(bin, 'precarga.cjs'))) {
    errores.push('Rutas de proceso, script o precarga incoherentes');
  }
  const eventos = traza.filter((e) => e.origen === 'orquestador');
  const activa = eventos[0];
  if (activa?.evento !== 'precarga-activa' || activa.pid !== proceso.pid || !mismaRuta(activa.cwd, proceso.cwd) ||
      !mismaRuta(activa.script, proceso.script) || !mismaRuta(activa.precarga, proceso.precarga) ||
      !mismaRuta(activa.node, proceso.ruta)) {
    errores.push('Precarga activa ausente o incompatible con el proceso observado');
  }
  const admitidas = [];
  let denegada = null;
  let numero = 0;
  for (let i = 1; i < eventos.length; i++) {
    const e = eventos[i];
    if (e.pid !== proceso.pid || e.llamada !== ++numero || !['spawn', 'spawnSync'].includes(e.metodo)) {
      errores.push('Identidad o secuencia de llamada incoherente en la precarga');
      break;
    }
    if (e.decision === 'rechazo') {
      denegada = e;
      if (i !== eventos.length - 1) errores.push('Hay eventos de lanzamiento o delegación después del rechazo');
      break;
    }
    const d = eventos[++i];
    if (e.decision !== 'admitido' || d?.evento !== 'delegacion' || d.llamada !== e.llamada ||
        d.metodo !== e.metodo || d.pid !== proceso.pid) {
      errores.push('Admisión y delegación no emparejadas en la precarga');
      break;
    }
    admitidas.push(e);
  }
  if (Boolean(denegada) !== permitirRechazo) errores.push('La denegación observada no corresponde al recorrido');
  if (!admitidas.length) errores.push('No constan lanzamientos admitidos por la precarga');
  if (admitidas.filter((e) => e.fase === 'nativo').some((e) =>
    e.objetivo !== 'git' || !mismaRuta(e.ruta, proceso.git) || !Array.isArray(e.args) || !igual(e.argv, e.args) ||
    !(mismaRuta(e.cwd, proceso.cwd) || mismaRuta(e.cwd, wt)))) {
    errores.push('Lanzamiento nativo con ruta, cwd o identidad contradictorios');
  }

  const lanzamientos = admitidas.filter((e) => e.fase !== 'nativo');
  const cli = invocaciones.filter((e) => e.kind === 'accion' || Object.hasOwn(fases, e.kind));
  if (soloValidacion && (invocaciones.length || admitidas.length !== 1 || admitidas[0]?.metodo !== 'spawnSync' ||
      admitidas[0]?.fase !== 'nativo' || !igual(admitidas[0]?.args, ['rev-parse', '--show-toplevel']) ||
      !mismaRuta(admitidas[0]?.cwd, proceso.cwd))) errores.push('Actividad posterior a la validación de cabecera');
  if ((!soloValidacion && !cli.length) || lanzamientos.length !== cli.length) errores.push('Cantidad de lanzamientos e invocaciones no concordante');
  for (const [i, d] of lanzamientos.entries()) {
    const e = cli[i];
    if (!e) break;
    const cwdEsperado = e.kind === 'version' ? proceso.cwd : wt;
    const accion = e.kind === 'accion';
    const argumentosValidos = accion ?
      ['preparacion', 'tests'].includes(d.fase) && d.objetivo === 'node' && typeof e.acciones === 'string' &&
      igual(d.args, [simulador, '--accion', e.acciones]) && igual(d.argv, d.args) :
      ['claude', 'codex'].includes(e.motor) && d.fase === fases[e.kind] && e.motor === d.objetivo &&
      Array.isArray(e.argumentos) && igual(e.argumentos, d.args) && igual(d.argv, [simulador, e.motor, ...e.argumentos]) &&
      (e.kind !== 'mcp-list' || (e.motor === 'codex' && igual(e.argumentos, MCP_ARGS))) &&
      (e.kind !== 'version' || igual(e.argumentos, ['--version']));
    if (!argumentosValidos || !mismaRuta(d.cwd, cwdEsperado) || !mismaRuta(e.cwd, cwdEsperado) ||
        !mismaRuta(d.ruta, proceso.ruta) || !mismaRuta(e.node, proceso.ruta) || !mismaRuta(e.simulador, simulador) ||
        !Array.isArray(e.envClaves) || !igual(e.envClaves, proceso.envClaves) ||
        e.envClaves.some((k) => typeof k !== 'string' || /API_KEY|TOKEN|PASSWORD|SECRET|ANTHROPIC|OPENAI|GITHUB/i.test(k))) {
      errores.push('Invocación ' + (i + 1) + ' contradictoria en fase, ruta, cwd, argumentos o entorno');
    }
  }
  return { errores, denegada, conciliadas: cli.length };
}
