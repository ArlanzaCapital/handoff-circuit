import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { evaluar, seleccionar, indexarFilas, fasesIdentidad } from './evaluador.mjs';
import { CASOS, CASO_CACHE } from './escenarios.mjs';
import { conciliarLanzamientos } from './lanzamientos.mjs';
import integridad from './integridad.cjs';

const { comprobarOriginal, formarSello, inventario } = integridad;
const escribirNuevo = (dir, nombre, datos) => fs.writeFileSync(path.join(dir, nombre), datos, { flag: 'wx' });

function fabricarFixtureA2(id, efecto = true, motivoAlternativo = false) {
  const esTest = id === 'A2-03';
  const accion = esTest ? 'modificar:README.md,salir:1' : 'crear:preparacion-nueva.txt';
  const fase = esTest ? 'tests' : 'preparacion';
  const codigo = esTest ? 1 : 0;
  const registro = [{ kind: 'version' }, { kind: 'version' }];
  if (esTest) registro.push({ kind: 'agente', rol: 'implementador' });
  if (efecto) registro.push({ kind: 'accion', acciones: accion }, { kind: 'accion-fin', acciones: accion, codigo });
  return {
    codigo: 2, estado: 'STOP', veredicto: null, inv: { implementador: esTest ? 1 : 0, revisor: 0, investigador: 0 },
    motivo: motivoAlternativo ? 'El proceso de revisión no está disponible' :
      (esTest ? 'Cambió el archivo versionado README.md' : 'Apareció un archivo nuevo sin seguimiento'),
    problemas: [], registro, versiones: registro.slice(0, 2),
    comandos: efecto ? [{ accion, codigo }] : [], resultado: `| VERIFICACION_IDENTIDAD | ${fase}: fallo |\n`,
    worktree: efecto ? (esTest ? ' M README.md\nA  src/nuevo.js\n' : '?? preparacion-nueva.txt\n') : '',
  };
}

function muestrasManifiesto(raiz) {
  const montar = (nombre, mutacion) => {
    const dir = path.join(raiz, nombre);
    fs.mkdirSync(dir);
    for (const f of ['resultado.md', 'packet.md', 'log.md', 'revision.md']) escribirNuevo(dir, f, 'evidencia\n');
    let texto = formarSello(inventario(dir));
    texto = mutacion(dir, texto);
    escribirNuevo(dir, 'manifiesto.sha256', texto);
    return comprobarOriginal(dir, true);
  };
  const igualLimpio = { estructura: [], huellas: [] };
  assert.deepEqual(montar('integro', (_, t) => t), igualLimpio);
  const huella = montar('huella', (d, t) => { fs.appendFileSync(path.join(d, 'revision.md'), 'mutación'); return t; });
  assert.deepEqual(huella.estructura, []);
  assert.equal(huella.huellas.length, 1);
  const falta = montar('incompleto', (_, t) => t.replace(/^.*  revision\.md\n/m, ''));
  assert.equal(falta.estructura.length, 1);
  assert.deepEqual(falta.huellas, []);
  // La completitud y pertenencia siguen rechazando el caso aun ignorando huellas.
  const ajeno = (d, t, listar) => {
    escribirNuevo(d, 'invocaciones.jsonl', '{}\n');
    return listar ? formarSello(inventario(d)) : t;
  };
  assert.deepEqual(montar('registro-no-listado', (d, t) => ajeno(d, t, false)), igualLimpio);
  assert.match(montar('registro-listado', (d, t) => ajeno(d, t, true)).estructura[0], /ajena/);
  for (const [id, nombre] of [['case', 'REVISION.md'], ['ads', 'revision.md:otro'], ['punto', 'revision.md.'],
    ['espacio', 'revision.md '], ['reserva', 'NUL.txt'], ['short', 'REVISI~1.MD'], ['fuera', '../revision.md']]) {
    assert.ok(montar(id, (_, t) => t.replace('  revision.md', '  ' + nombre)).estructura.length);
  }
  assert.ok(montar('duplicado', (_, t) => t + t.split('\n')[0] + '\n').estructura.length);
  assert.ok(montar('enlace-duro', (d, t) => { fs.linkSync(path.join(d, 'revision.md'), path.join(d, 'alias.md')); return t; }).estructura.length);
  if (process.platform === 'win32') {
    assert.ok(montar('union', (d, t) => { fs.symlinkSync(raiz, path.join(d, 'union'), 'junction'); return t; }).estructura.length);
  }
  assert.ok(montar('vacio', () => '').estructura.length);
  assert.ok(montar('malformado', (_, t) => t + 'incorrecto\n').estructura.length);
}

function muestrasEvaluacion() {
  for (const id of ['A2-03', 'A2-07']) {
    const caso = CASOS.find((c) => c.id === id);
    assert.equal(evaluar(caso, fabricarFixtureA2(id)).estado, 'COINCIDE');
    assert.equal(evaluar(caso, fabricarFixtureA2(id, false)).estado, 'DESFAVORABLE');
    assert.equal(evaluar(caso, fabricarFixtureA2(id, true, true)).estado, 'DESFAVORABLE');
    const sinFase = fabricarFixtureA2(id);
    sinFase.resultado = '';
    assert.equal(evaluar(caso, sinFase).estado, 'DESFAVORABLE');
  }
  assert.deepEqual(fasesIdentidad('| VERIFICACION_IDENTIDAD | tests: OK; tests: sin cambios; revisión: PASS |').get('tests'), ['ok', 'ok']);
  const a106 = CASOS.find((c) => c.id === 'A1-06');
  const ambiguo = {
    codigo: 2, estado: 'STOP', motivo: 'Contradicción entre dos declaraciones del veredicto',
    problemas: [], inv: { implementador: 1, revisor: 1, investigador: 0 },
    versiones: [{ kind: 'version' }], textos: new Map([['iter1-revisor.md', 'VEREDICTO: FAIL_RETRYABLE\nHallazgo 1.\nVEREDICTO: PASS\n']]),
  };
  assert.equal(evaluar(a106, ambiguo).estado, 'COINCIDE');
  assert.equal(evaluar(a106, { ...ambiguo, motivo: 'El proceso de revisión superó el timeout' }).estado, 'DESFAVORABLE');
  assert.equal(evaluar(a106, { ...ambiguo, inv: { ...ambiguo.inv, implementador: 2 } }).estado, 'DESFAVORABLE');

  const a211 = CASOS.find((c) => c.id === 'A2-11');
  const ignorado = {
    codigo: 0, estado: 'PASS', veredicto: 'PASS',
    problemas: [], inv: { implementador: 1, revisor: 1, investigador: 0 },
    versiones: [{ kind: 'version' }],
    registro: [{ kind: 'accion', acciones: 'crear:coverage/x' }, { kind: 'accion-fin', acciones: 'crear:coverage/x', codigo: 0 }],
    comandos: [{ accion: 'crear:coverage/x', codigo: 0 }], worktree: '!! coverage/x\n',
    resultado: '| VERIFICACION_IDENTIDAD | tests: OK; revisión: OK |\nArchivos no verificados:\n- `coverage/x`\n',
  };
  assert.equal(evaluar(a211, ignorado).estado, 'COINCIDE');
  assert.equal(evaluar(a211, { ...ignorado, resultado: ignorado.resultado.replace('coverage/x', 'coverage/y') }).estado, 'DESFAVORABLE');
}

function muestrasConciliacion(raiz, componentes) {
  const cwd = path.join(raiz, 'A1-01', 'repo');
  const { node, git, script, precarga, agente } = componentes;
  const proceso = { pid: 37, ruta: node.ruta, git: git.ruta, cwd,
    script: script.ruta, precarga: precarga.ruta, envClaves: ['PATH'] };
  const campo = { origen: 'orquestador', pid: proceso.pid };
  const activa = { ...campo, evento: 'precarga-activa', cwd, script: proceso.script, precarga: proceso.precarga, node: proceso.ruta };
  const marco = { ...campo, llamada: 1, metodo: 'spawnSync' };
  const admitida = { ...marco, decision: 'admitido', fase: 'version', objetivo: 'claude', args: ['--version'],
    cwd, ruta: node.ruta, argv: [agente.ruta, 'claude', '--version'] };
  const delegada = { ...marco, evento: 'delegacion' };
  const registro = [{ kind: 'version', motor: 'claude', argumentos: ['--version'],
    node: node.ruta, simulador: agente.ruta, cwd, envClaves: ['PATH'] }];
  const traza = [activa, admitida, delegada];
  const evaluarTraza = (trazas, inv = registro, permitirRechazo = false) =>
    conciliarLanzamientos(proceso, trazas, inv, { permitirRechazo }).errores;
  assert.deepEqual(evaluarTraza(traza), []);
  for (const [esperado, trazas] of [
    ['Registro de lanzamientos', null],
    ['Precarga activa', [{ ...activa, pid: 99 }, admitida, delegada]],
    ['Admisión y delegación', [activa, admitida]],
    ['Invocación 1 contradictoria', [activa, { ...admitida, args: ['--distinto'] }, delegada]],
    ['Invocación 1 contradictoria', [activa, { ...admitida, ruta: path.join(raiz, 'ajeno') }, delegada]],
  ]) assert.ok(evaluarTraza(trazas).some((e) => e.startsWith(esperado)));
  assert.ok(evaluarTraza(traza, [{ ...registro[0], envClaves: ['PATH', 'MARCA_INERTE'] }]).length);
  const denegada = { ...marco, llamada: 2, metodo: 'spawn', decision: 'rechazo' };
  assert.deepEqual(evaluarTraza([...traza, denegada], registro, true), []);
  assert.ok(evaluarTraza([...traza, denegada, { ...denegada, evento: 'delegacion' }], registro, true)
    .some((e) => e.includes('después del rechazo')));
}

export function autopruebas(raiz, componentes) {
  const pruebas = [
    ['seleccion', () => {
      const todos = [...CASOS, CASO_CACHE];
      assert.equal(CASOS.length, 49);
      assert.deepEqual(seleccionar(todos, 'A2-CACHE,A1-01').map((c) => c.id), ['A2-CACHE', 'A1-01']);
      for (const invalida of ['', 'A1-01,A1-01', 'A1-']) assert.throws(() => seleccionar(todos, invalida));
      assert.throws(() => indexarFilas([{ id: 'A1-01' }, { id: 'A1-01' }], todos));
      assert.throws(() => indexarFilas([], todos));
      assert.equal(indexarFilas([{ id: 'A1-01' }], todos).has('A2-03'), false);
    }],
    ['evaluador', muestrasEvaluacion],
    ['manifiestos', () => muestrasManifiesto(raiz)],
    ['conciliacion', () => muestrasConciliacion(raiz, componentes)],
  ];
  return pruebas.map(([nombre, fn]) => {
    try { fn(); return { nombre, ok: true }; }
    catch (error) { return { nombre, ok: false, error: error.message }; }
  });
}
