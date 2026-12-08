#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import util from 'node:util';
import { CASOS, CASO_CACHE, CASOS_A4 } from './escenarios.mjs';
import { seleccionar, indexarFilas, evaluar } from './evaluador.mjs';
import { Campana, ejecutarCaso, prepararEjecucion, controlesPreventivos, controlesProceso, exigirVersion, MIN_NODE } from './ejecucion.mjs';
import { sondasA3 } from './aprobacion.mjs';
import { autopruebas } from './autopruebas.mjs';
import { acreditarA2 } from './acreditar-a2.mjs';
import integridad from './integridad.cjs';
import puerta from './puerta.cjs';

const catalogo = [...CASOS, CASO_CACHE, ...CASOS_A4];
const { ParadaSeguridad } = puerta;
const { expedienteInventario, formarSello, SELLO, verificarSello } = integridad;
const ayuda = 'node pruebas/simulados/ejecutar-pruebas.mjs [--casos A1-01,A2-CACHE | --controles | --listar | --a3 | --a3-anterior] [--orquestador RUTA]';

function opciones() {
  const { values } = util.parseArgs({ options: {
    casos: { type: 'string' }, controles: { type: 'boolean' }, listar: { type: 'boolean' },
    a3: { type: 'boolean' }, 'a3-anterior': { type: 'boolean' }, ayuda: { type: 'boolean', short: 'h' }, orquestador: { type: 'string' },
  } });
  if ([values.casos !== undefined, values.controles, values.a3, values['a3-anterior'], values.listar, values.ayuda].filter(Boolean).length > 1) {
    throw new Error('Selecciona un modo de ejecución');
  }
  return { ...values, seleccion: seleccionar(catalogo, values.casos) };
}

async function principal(op) {
  if (op.ayuda) { console.log(ayuda); return 0; }
  if (op.listar) {
    for (const c of catalogo) console.log(c.id + '  ' + c.titulo);
    return 0;
  }
  if (op.casos !== undefined) console.warn('Ejecución parcial (--casos). Se omiten los controles generales del harness.');
  const inicio = process.hrtime.bigint();
  const cpu = process.cpuUsage();
  const raiz = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'hc-simulados-'));
  const exp = { bruto: path.join(raiz, 'fixtures'), etapa: path.join(raiz, 'evidencias') };
  for (const dir of [exp.bruto, exp.etapa, path.join(exp.etapa, 'evidencias')]) fs.mkdirSync(dir);
  const filas = [];
  const controles = [];
  const aprobacion = [];
  let aprobacionCompleta = false;
  let aprobacionIniciada = false;
  let parada = null;
  let identidad = null;
  let codigo = 0;
  const campana = new Campana();
  const int = () => campana.interrumpir('SIGINT');
  const term = () => campana.interrumpir('SIGTERM');
  process.on('SIGINT', int);
  process.on('SIGTERM', term);
  console.log('Evidencias locales en ' + raiz);

  try {
    const script = op.orquestador ? path.resolve(op.orquestador) :
      fileURLToPath(new URL('../../orquestar.mjs', import.meta.url));
    identidad = prepararEjecucion(exp, script);

    if (op.casos === undefined && !op.a3 && !op['a3-anterior']) {
      const muestras = path.join(exp.bruto, 'autopruebas');
      fs.mkdirSync(muestras);
      controles.push(...autopruebas(muestras, identidad.componentes), ...controlesPreventivos(exp, identidad.componentes));
      controles.push(...await controlesProceso(exp, identidad.componentes));
      if (controles.some((c) => !c.ok)) throw new ParadaSeguridad('Falló un control preventivo');
      const casosControl = [
        { id: 'dry-run', caso: CASOS.find((c) => c.id === 'A1-01'), dryRun: true },
        { id: 'rechazo-preparacion', caso: CASOS.find((c) => c.id === 'A2-07'), rechazoFocal: 'preparacion' },
        { id: 'rechazo-tests', caso: CASOS.find((c) => c.id === 'A2-01'), rechazoFocal: 'tests' },
      ];
      for (const { id, caso, dryRun = false, rechazoFocal = null } of casosControl) {
        const control = { bruto: path.join(exp.bruto, id), etapa: path.join(exp.etapa, id) };
        fs.mkdirSync(control.bruto);
        fs.mkdirSync(path.join(control.etapa, 'evidencias'), { recursive: true });
        campana.dryRun = dryRun;
        campana.rechazoFocal = rechazoFocal;
        const resultado = await ejecutarCaso(caso, control, identidad.componentes, campana);
        controles.push({ nombre: id, ok: resultado.cumple });
      }
      campana.dryRun = false;
      campana.rechazoFocal = null;
    }
    if (!op.controles && !op.a3 && !op['a3-anterior']) {
      for (const caso of op.seleccion) {
        campana.vigente();
        const obs = await ejecutarCaso(caso, exp, identidad.componentes, campana);
        const cabecera = obs.rechazoCabecera;
        const evaluacion = cabecera ? { estado: cabecera.cumple ? 'COINCIDE' : 'DESFAVORABLE',
          errores: cabecera.cumple ? [] : ['Validación de cabecera sin el STOP esperado', ...cabecera.errores] } : evaluar(caso, obs);
        const noMutacion = cabecera ? { estado: cabecera.integridad ? 'ACREDITADA' : 'NO_ACREDITADA',
          pares: [], errores: cabecera.integridad ? [] : ['Cambios durante la validación de cabecera'] } : acreditarA2(caso, obs);
        const ok = evaluacion.estado === 'COINCIDE' && noMutacion.estado === 'ACREDITADA';
        filas.push({ id: caso.id, esperado: caso.esperado, estado: cabecera ? (cabecera.proceso.codigo === 2 ? 'STOP' : null) : obs.estado,
          codigo: cabecera?.proceso.codigo ?? obs.codigo, inv: cabecera ? { implementador: 0, revisor: 0, investigador: 0 } : obs.inv,
          veredicto: obs.veredicto, lanzamientos: obs.lanzamientos, evaluacion, noMutacion, ok });
        const fila = filas.at(-1);
        console.log(caso.id + '  ' + (ok ? 'COINCIDE' : 'DISCREPA') + '  ' + (fila.estado ?? 'SIN ESTADO') + '/' + fila.codigo);
        if (!ok) {
          codigo = 1;
          console.error([...evaluacion.errores, ...noMutacion.errores].join('\n'));
        }
      }
      if (indexarFilas(filas, op.seleccion).size !== op.seleccion.length) throw new Error('Resultados incompletos');
    }
    if (op.casos === undefined && !op.controles) {
      // La sonda que varía los bytes del script trabaja en una copia exclusiva.
      const dir = path.join(exp.bruto, 'aprobacion');
      fs.mkdirSync(dir);
      const sub = { bruto: dir, etapa: exp.etapa };
      const propia = prepararEjecucion(sub, script);
      aprobacionIniciada = true;
      await sondasA3(sub, propia.componentes, campana, op['a3-anterior'], aprobacion);
      aprobacionCompleta = true;
      console.log(aprobacion.length + ' pruebas de aprobación conformes');
    }
  } catch (error) {
    codigo = error instanceof ParadaSeguridad ? 2 : 1;
    parada = error.message;
    console.error(parada);
  } finally {
    await new Promise((resolve) => setImmediate(resolve));
    process.removeListener('SIGINT', int);
    process.removeListener('SIGTERM', term);
  }
  if (campana.interrupcion) codigo = campana.interrupcion === 'SIGINT' ? 130 : 143;
  const recursos = { duracionMs: Number(process.hrtime.bigint() - inicio) / 1e6,
    cpuPadreUs: process.cpuUsage(cpu), picoRssPadreKiB: process.resourceUsage().maxRSS,
    procesadoresDisponibles: os.availableParallelism(), memoriaTotalBytes: os.totalmem(), memoriaLibreAlCerrarBytes: os.freemem() };
  const git = identidad?.componentes.git;
  const resumen = { codigo, parada, interrupcion: campana.interrupcion, plataforma: process.platform, arquitectura: process.arch,
    node: process.version, gitVersion: identidad?.versionGit, gitSha256: git?.hash, orquestador: identidad?.referencia, seleccion: op.controles || op.a3 || op['a3-anterior'] ? [] : op.seleccion.map((c) => c.id),
    recursos, controles, aprobacion, aprobacionCompleta,
    aprobacionEjecutadas: aprobacion.length + Number(aprobacionIniciada && !aprobacionCompleta), casos: filas };
  fs.writeFileSync(path.join(exp.etapa, 'resultados.json'), JSON.stringify(resumen, null, 2) + '\n', { flag: 'wx' });
  if (codigo === 0 || (codigo === 1 && !parada)) {
    fs.writeFileSync(path.join(exp.etapa, SELLO), formarSello(expedienteInventario(exp.etapa)), { flag: 'wx' });
    console.log('SHA-256 del manifiesto de evidencias ' + verificarSello(exp.etapa));
  }
  console.log(filas.filter((f) => f.ok).length + '/' + filas.length + ' casos y ' +
    controles.filter((c) => c.ok).length + '/' + controles.length + ' controles conformes');
  return codigo;
}

try {
  exigirVersion('Node.js', process.versions.node, MIN_NODE, /^(\d+)\.(\d+)\.(\d+)$/);
  process.exitCode = await principal(opciones());
} catch (error) {
  console.error(error.message + '\n' + ayuda);
  process.exitCode = error instanceof ParadaSeguridad ? 2 : 3;
}
