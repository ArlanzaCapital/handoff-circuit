'use strict';
const fs = require('node:fs');
const cp = require('node:child_process');
const { syncBuiltinESMExports } = require('node:module');
const { crearPuerta } = require('./puerta.cjs');
const { mismaRuta } = require('./integridad.cjs');
const { compararCommits, observarIdentidad } = require('./observador-a2.cjs');

function detener() {
  process.stderr.write('Se detuvo el proceso por pérdida de una garantía de lanzamiento.\n');
  process.exit(92);
}

try {
  const plan = JSON.parse(fs.readFileSync(process.env.ORQ_SIM_PLAN, 'utf8'));
  if (!mismaRuta(process.argv[1], plan.componentes.script.ruta) || !mismaRuta(__filename, plan.componentes.precarga.ruta)) detener();
  const registrar = (e) => fs.appendFileSync(plan.log, JSON.stringify({ origen: 'orquestador', pid: process.pid, ...e }) + '\n');
  const puerta = crearPuerta(plan, registrar);
  puerta.preflight(process.cwd(), process.env);
  let llamada = 0;
  const observador = observarIdentidad(plan, () => llamada, detener);
  for (const metodo of ['spawn', 'spawnSync']) {
    const original = cp[metodo];
    cp[metodo] = function (comando, args, opciones) {
      // Doble sin delegación: la puerta de procesos conserva exactamente sus órdenes Git.
      if (plan.referenciaMutable && plan.dryRun && metodo === 'spawnSync' && comando === 'git' &&
          mismaRuta(opciones?.cwd, plan.repo) && JSON.stringify(args) === '["rev-parse","--verify","--quiet","HEAD^{commit}"]') {
        return { status: 0, stdout: plan.commits[0] + '\n', stderr: '' };
      }
      const traza = { llamada: ++llamada, metodo };
      if (!Array.isArray(args)) {
        opciones = args;
        args = [];
      }
      opciones ??= {};
      let destino;
      try {
        destino = puerta.llamada(comando, args, opciones, { origen: 'orquestador', traza, temporal: observador.temporal() });
        if (metodo === 'spawnSync' && comando === 'git') observador.antes(args);
        registrar({ ...traza, evento: 'delegacion' });
      } catch {
        detener();
      }
      const { cwd, env, programa, argv } = destino;
      const resultado = original(programa, argv, {
        cwd, env, windowsHide: true,
        ...(metodo === 'spawnSync' ? { timeout: 15000, encoding: opciones.encoding, input: opciones.input,
          maxBuffer: 8 * 1024 * 1024 } : {}),
      });
      if (metodo === 'spawnSync' && comando === 'git') {
        observador.despues(args);
        // Fallo de lectura acotado, sin cambiar el índice ni las opciones delegadas.
        if (plan.falloPrevio === 'comparacion' && compararCommits(plan, args)) {
          return { ...resultado, status: 1, stdout: '', stderr: 'fallo sintético en el cotejo entre commits' };
        }
        if (plan.falloPrevio === 'git' && observador.temporal() &&
            JSON.stringify(args.slice(-3)) === '["ls-files","-v","-z"]') {
          return { ...resultado, status: 1, stdout: '', stderr: 'fallo sintético en la comprobación previa' };
        }
      }
      return resultado;
    };
  }
  for (const metodo of ['exec', 'execSync', 'execFile', 'execFileSync', 'fork']) cp[metodo] = detener;
  syncBuiltinESMExports();
  registrar({ evento: 'precarga-activa', cwd: process.cwd(), script: process.argv[1],
    precarga: __filename, node: process.execPath });
} catch {
  detener();
}
