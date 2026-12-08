import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { consultarPlan, ejecutarProceso, fixtureA3 } from './ejecucion.mjs';
import { CASOS, CASOS_A4 } from './escenarios.mjs';
import { conciliarLanzamientos } from './lanzamientos.mjs';
import { leerRegistro } from './evaluador.mjs';
import integridad from './integridad.cjs';
import puerta from './puerta.cjs';

const { inventario, sha256 } = integridad;
const leer = (p) => fs.readFileSync(p, 'utf8');
const objeto = (p) => JSON.parse(leer(p));
const foto = (dir) => [...inventario(dir, { recursivo: true })].map(([rel, abs]) => [rel, sha256(fs.readFileSync(abs))]);

export async function sondasA3(exp, componentes, campana, anterior = false, resultados = []) {
  const caso = { ...CASOS.find((c) => c.id === 'A1-13'), id: 'A3', mutarEntradas: true, prepararRevision: 'true',
    cfg: { comandoPreparacion: '{ACC} ninguna', comandoTests: '{ACC} salir:0', claude: { modelo: 'alias-sintetico' } },
    agente: { revisor: [{ respuesta: 'VEREDICTO: PASS\n' }] } };
  const crear = (nombre, escenario = caso) => {
    const grupo = path.join(exp.bruto, nombre);
    fs.mkdirSync(grupo);
    return fixtureA3(escenario, path.join(grupo, escenario.id), componentes);
  };
  const plan = crear('principal');
  const ruta = path.dirname(plan.repo);
  const packet = path.join(plan.repo, 'packet.md');
  const cfg = path.join(plan.repo, 'orquestador.config.json');
  const original = leer(packet);
  const cfgOriginal = leer(cfg);

  async function lanzar(p, args, explicita = true) {
    const dir = fs.mkdtempSync(path.join(path.dirname(p.repo), 'intento-'));
    const offset = fs.statSync(p.log).size;
    const proceso = await ejecutarProceso(dir, p, p.env, campana, args, explicita);
    assert.equal(proceso.senal, null);
    assert.equal(proceso.error, null);
    assert.equal(proceso.timeout, false);
    assert.ok(!campana.interrupcion);
    const traza = fs.readFileSync(p.log).subarray(offset).toString().trim().split('\n').map(JSON.parse);
    assert.equal(traza[0].evento, 'precarga-activa');
    assert.ok(traza.every((e) => e.pid === proceso.pid && e.decision !== 'rechazo'));
    return { proceso, traza, stdout: leer(path.join(dir, 'orq-stdout.txt')), diagnostico: leer(path.join(dir, 'orq-stderr.txt')).trim() };
  }
  if (anterior) {
    const huella = ['--approved-sha256', 'f'.repeat(64)];
    // Misma interfaz y puerta. Cada intento usa un fixture nuevo para no chocar con recursos previos.
    const variantes = [
      ['incorrecta', huella], ['parcial', ['--approved-sha256', 'abcd']],
      ['no hexadecimal', ['--approved-sha256', 'z'.repeat(64)]], ['duplicada', [...huella, ...huella]],
      ['configuración descubierta', huella], ['packet cambiado', huella], ['baseline cambiado', huella],
      ['candidato cambiado', huella], ['configuración cambiada', huella], ['modelo cambiado', huella],
      ['timeout cambiado', huella], ['otros permisos', huella], ['otra preparación', huella], ['otros tests', huella],
    ];
    for (const [i, [nombre, args]] of variantes.entries()) {
      const fixture = i === 0 ? plan : crear('anterior-' + i);
      const archivo = path.join(fixture.repo, 'packet.md');
      const rutaConfig = path.join(fixture.repo, 'orquestador.config.json');
      const config = objeto(rutaConfig);
      if (nombre === 'packet cambiado') fs.appendFileSync(archivo, '\n');
      if (nombre === 'baseline cambiado') fs.writeFileSync(archivo, leer(archivo).replace(fixture.commits[0], fixture.commits[1]));
      if (nombre === 'candidato cambiado') fs.writeFileSync(archivo, leer(archivo).replace(fixture.commits[1], fixture.commits[0]));
      if (nombre === 'baseline cambiado' || nombre === 'candidato cambiado') {
        // La puerta debe esperar exactamente la pareja de commits preparada para este ensayo A4.
        const cabecera = leer(archivo);
        fixture.commits = ['baseline', 'candidato'].map((k) => cabecera.match(new RegExp('^' + k + ': ([a-f0-9]{40})$', 'm'))[1]);
        fs.writeFileSync(fixture.env.ORQ_SIM_PLAN, JSON.stringify(fixture));
      }
      if (nombre === 'configuración cambiada') fs.appendFileSync(rutaConfig, '\n');
      if (nombre === 'modelo cambiado') config.claude.modelo = null;
      if (nombre === 'timeout cambiado') config.timeoutMinutos.revisor = 1;
      if (nombre === 'otros permisos') config.claude.herramientasExtraImplementador = ['Read'];
      if (nombre === 'otra preparación') config.comandoPreparacion = null;
      if (nombre === 'otros tests') config.comandoTests = null;
      if (i >= 9) fs.writeFileSync(rutaConfig, JSON.stringify(config));
      const { proceso, traza } = await lanzar(fixture, args, nombre !== 'configuración descubierta');
      const eventos = leerRegistro(fixture.env.ORQ_SIM_LOG);
      assert.deepEqual(conciliarLanzamientos(proceso, traza, eventos).errores, []);
      const sinDiff = nombre === 'baseline cambiado' || nombre === 'candidato cambiado';
      assert.equal(proceso.codigo, sinDiff ? 2 : 0);
      if (sinDiff) assert.match(leer(path.join(fixture.dirRun, 'resultado.md')), /No hay diferencias entre baseline y candidato/);
      assert.ok(eventos.some((e) => e.kind === (sinDiff ? 'accion' : 'agente')) && fs.existsSync(fixture.wt));
      resultados.push({ nombre, codigo: proceso.codigo, huellaSuministrada: args[1],
        agentes: eventos.filter((e) => e.kind === 'agente').length, worktree: fixture.wt, ok: true });
    }
    return resultados;
  }

  const consulta = await consultarPlan(ruta, plan, campana);
  assert.match(consulta.huella, /^[a-f0-9]{64}$/);
  const aprobado = ['--approved-sha256', consulta.huella];
  const previsto = JSON.parse(consulta.bytes);
  const repetir = await consultarPlan(ruta, plan, campana);
  assert.deepEqual(repetir, consulta);
  assert.equal(previsto.packet.sha256, sha256(Buffer.from(original)));
  assert.equal(previsto.configuracion.fuente.sha256, sha256(Buffer.from(cfgOriginal)));
  assert.equal(previsto.orquestador.sha256, componentes.script.hash);
  assert.deepEqual([previsto.baseline, previsto.candidato], plan.commits);
  resultados.push({ nombre: 'serialización reproducible e identidades independientes', huella: consulta.huella, ok: true });

  async function rechazo(nombre, args = aprobado, patron = /PLAN_SHA256 no coincide/, p = plan, explicita = true) {
    const antes = foto(p.repo);
    const { proceso, traza, diagnostico, stdout } = await lanzar(p, args, explicita);
    assert.doesNotMatch(stdout, /^PLAN_SHA256 /m);
    assert.equal(proceso.codigo, 2, nombre + ': ' + diagnostico);
    assert.match(diagnostico, patron);
    assert.doesNotMatch(diagnostico, /descartar|worktree remove|branch -D/);
    assert.deepEqual(foto(p.repo), antes);
    assert.ok(!fs.existsSync(p.dirRun) && !fs.existsSync(p.wt) && !fs.existsSync(p.env.ORQ_SIM_LOG));
    const llamadas = traza.filter((e) => e.decision === 'admitido');
    assert.ok(llamadas.every((e) => e.objetivo === 'git' && e.args[0] === 'rev-parse'));
    resultados.push({ nombre, diagnostico, codigo: proceso.codigo, lecturasGit: llamadas.length, ok: true });
  }
  for (const [nombre, args, patron] of [
    ['ausente', [], /requiere --approved/], ['sin valor', ['--approved-sha256'], /Falta el valor/],
    ['parcial', ['--approved-sha256', consulta.huella.slice(0, 8)], /64 caracteres/],
    ['no hexadecimal', ['--approved-sha256', 'g'.repeat(64)], /64 caracteres/],
    ['duplicada', [...aprobado, ...aprobado], /duplicada/], ['incorrecta', ['--approved-sha256', 'f'.repeat(64)], /no coincide/],
  ]) await rechazo(nombre, args, patron);

  for (const [nombre, nuevo] of [
    ['bytes del packet', original + '\n'], ['baseline', original.replace(plan.commits[0], plan.commits[1])],
    ['candidato', original.replace(plan.commits[1], plan.commits[0])],
    ['motor', original.replace('revisor: claude', 'revisor: codex')],
    ['iteraciones', original.replace('max_iteraciones: 2', 'max_iteraciones: 1')],
  ]) {
    assert.notEqual(nuevo, original);
    fs.writeFileSync(packet, nuevo);
    await rechazo(nombre);
  }
  fs.writeFileSync(packet, original);
  for (const [nombre, cambios] of [
    ['bytes de configuración', null], ['preparación', { comandoPreparacion: 'echo PREVISTO' }],
    ['tests', { comandoTests: 'echo TEST' }], ['modelo', { claude: { modelo: 'simulado' } }],
    ['permisos', { claude: { herramientasExtraImplementador: ['Read'] } }],
    ['timeouts', { timeoutMinutos: { revisor: 1 } }],
  ]) {
    fs.writeFileSync(cfg, cambios ? JSON.stringify({ ...JSON.parse(cfgOriginal), ...cambios }) : cfgOriginal + '\n');
    await rechazo(nombre);
  }
  fs.writeFileSync(cfg, cfgOriginal);
  const descubierta = await consultarPlan(ruta, plan, campana, false);
  assert.equal(JSON.parse(descubierta.bytes).configuracion.fuente.procedencia, 'repositorio');
  await rechazo('explícita a descubierta, mismo archivo', aprobado, /no coincide/, plan, false);
  fs.renameSync(cfg, cfg + '.original');
  const defecto = await consultarPlan(ruta, plan, campana, false);
  assert.deepEqual(JSON.parse(defecto.bytes).configuracion.fuente, { procedencia: 'por defecto', ruta: null, sha256: null });
  await rechazo('descubierta a valores por defecto', ['--approved-sha256', descubierta.huella], /no coincide/, plan, false);
  const juntoAlScript = path.join(path.dirname(componentes.script.ruta), 'orquestador.config.json');
  fs.writeFileSync(juntoAlScript, cfgOriginal, { flag: 'wx' });
  const heredada = await consultarPlan(ruta, plan, campana, false);
  assert.equal(JSON.parse(heredada.bytes).configuracion.fuente.procedencia, 'script');
  await rechazo('configuración adyacente al script sustituye a la del repositorio',
    ['--approved-sha256', descubierta.huella], /no coincide/, plan, false);
  fs.renameSync(juntoAlScript, juntoAlScript + '.sonda');
  fs.renameSync(cfg + '.original', cfg);

  for (const [indice, clave] of ['baseline', 'candidato'].entries()) {
    fs.writeFileSync(packet, original.replace(plan.commits[indice], 'HEAD'));
    const diag = await consultarPlan(ruta, { ...plan, referenciaMutable: true }, campana);
    assert.ok(diag.bytes && !diag.huella);
    assert.match(diag.stdout, /solo diagnóstico.*repite el dry-run/);
    assert.doesNotMatch(diag.stdout, /todo en orden|Plan aprobable/);
    assert.equal(JSON.parse(diag.bytes)[clave], plan.commits[0]);
    await rechazo('referencia mutable en ' + clave, aprobado, /exige un SHA completo/);
  }
  fs.writeFileSync(packet, original);
  const otro = crear('segundo');
  assert.equal(leer(path.join(otro.repo, 'packet.md')), original);
  await rechazo('otro repositorio con packet idéntico', aprobado, /no coincide/, otro);

  const { proceso, traza } = await lanzar(plan, aprobado);
  assert.equal(proceso.codigo, 0);
  const eventos = leerRegistro(plan.env.ORQ_SIM_LOG);
  assert.deepEqual(conciliarLanzamientos(proceso, traza, eventos).errores, []);
  assert.ok(eventos.some((e) => e.kind === 'agente' && e.packetOriginal));
  assert.deepEqual(eventos.filter((e) => e.kind === 'accion').map((e) => e.acciones), ['ninguna', 'salir:0']);
  assert.ok(eventos.some((e) => e.kind === 'agente' && e.argumentos.includes('alias-sintetico')));
  assert.equal(leer(path.join(plan.dirRun, 'plan.json')), consulta.bytes);
  assert.equal(leer(path.join(plan.dirRun, 'packet.md')), original);
  assert.equal(leer(packet), leer(cfg));
  assert.match(leer(cfg), /ENTRADA SUSTITUIDA/);
  const evidencia = objeto(path.join(plan.dirRun, 'aprobacion.json'));
  assert.deepEqual(evidencia, { corresponde: true, recibida: consulta.huella, recalculada: consulta.huella });
  resultados.push({ nombre: 'sustitución tras la validación, prompt y expediente originales', ok: true });

  const caja = crear('correcciones', { ...caso, mutarEntradas: false, versionA3: 'cli\rPLAN_SHA256 ' + 'b'.repeat(64) });
  const dir = path.dirname(caja.repo);
  const c = path.join(caja.repo, 'orquestador.config.json');
  const p = path.join(caja.repo, 'packet.md');
  const datos = objeto(c);
  const cabecera = leer(p);
  const huella = (await consultarPlan(dir, caja, campana)).huella;
  const argsHuella = ['--approved-sha256', huella];
  const escribirConfig = (cambios) => fs.writeFileSync(c, JSON.stringify({ ...datos, ...cambios }));
  async function invalida(nombre, patron) {
    await rechazo(nombre + ' (dry-run)', ['--dry-run'], patron, caja);
    await rechazo(nombre + ' (ejecución)', argsHuella, patron, caja);
  }

  for (const [clave, valor] of [
    ['timeoutMinutos.revisor', 0], ['timeoutMinutos.revisor', -1], ['timeoutMinutos.revisor', 36000],
    ['timeoutMinutos.revisor', 0.00001], ['maxIteracionesPorDefecto', 0], ['maxIteracionesPorDefecto', 1.5],
    ['maxCaracteresDiffEnPrompt', -1], ['maxCaracteresDiffEnPrompt', Number.MAX_SAFE_INTEGER + 1],
  ]) {
    const cambios = clave.startsWith('timeout') ? { timeoutMinutos: { ...datos.timeoutMinutos, revisor: valor } } : { [clave]: valor };
    escribirConfig(cambios);
    await invalida(`H1 ${clave} = ${valor}`, new RegExp(clave.replace('.', '\\.')));
  }
  fs.writeFileSync(c, JSON.stringify(datos).replace('"revisor":2', '"revisor":1e999'));
  await invalida('H1 timeout no finito', /timeoutMinutos\.revisor/);
  escribirConfig({});
  for (const valor of ['0', '-1', '1.5', '12resto', '9007199254740992']) {
    fs.writeFileSync(p, cabecera.replace('max_iteraciones: 2', 'max_iteraciones: ' + valor));
    await invalida('H1 max_iteraciones = ' + valor, /max_iteraciones/);
  }
  fs.writeFileSync(p, cabecera.replace('max_iteraciones: 2', 'max_iteraciones: ' + Number.MAX_SAFE_INTEGER));
  escribirConfig({ timeoutMinutos: { ...datos.timeoutMinutos, revisor: 2147483647 / 60000, tests: 1 / 60000 },
    maxCaracteresDiffEnPrompt: Number.MAX_SAFE_INTEGER, maxIteracionesPorDefecto: 1 });
  const limite = JSON.parse((await consultarPlan(dir, caja, campana)).bytes);
  assert.equal(limite.maxIteraciones, Number.MAX_SAFE_INTEGER);
  assert.equal(limite.timeoutsMs.revisor, 2147483647);
  assert.equal(limite.timeoutsMs.tests, 1);
  resultados.push({ nombre: 'H1 límites válidos de Node y de enteros', ok: true });
  fs.writeFileSync(p, cabecera);

  fs.writeFileSync(c, '{');
  await invalida('H6 sintaxis JSON', /JSON mal formado/);
  escribirConfig({ timeoutMinutos: { revisor: '2' } });
  await invalida('H6 clave inválida', /Configuración inválida en timeoutMinutos\.revisor/);
  const falsa = 'a'.repeat(64);
  escribirConfig({ comandoPreparacion: 'simulado\r\nPLAN_SHA256 ' + falsa + '\u2028fin',
    claude: { modelo: 'alias-sintetico', ignorada: 'valor-no-volcado' } });
  const vista = await consultarPlan(dir, caja, campana);
  assert.notEqual(vista.huella, falsa);
  assert.match(vista.stdout, /Clave de configuración desconocida \(ignorada\): claude\.ignorada/);
  assert.doesNotMatch(vista.stdout, /valor-no-volcado|\u2028/);
  assert.match(vista.stdout, /cli\\u000dPLAN_SHA256 b{64}/);
  assert.equal(vista.stdout.trimEnd().split('\n').at(-1), 'PLAN_SHA256 ' + vista.huella);
  resultados.push({ nombre: 'H3 y H6 marcador imitado y clave desconocida', ok: true });

  if (process.platform === 'win32') {
    for (const [nombre, cambios, patron] of [
      ['porcentaje en modelo', { claude: { modelo: '%ORQ_SIM_ROOT%' } }, /claude\.modelo/],
      ['exclamación en modelo', { codex: { modelo: '!ORQ_SIM_ROOT!' } }, /codex\.modelo/],
      ['comillas y operador en herramienta', { claude: { herramientasExtraImplementador: ['Read("x") & echo MARCADOR'] } }, /claude\.herramientasExtraImplementador/],
      ['control en modelo', { claude: { modelo: 'alias\r\nMARCADOR' } }, /claude\.modelo/],
    ]) {
      escribirConfig(cambios);
      await invalida('H2 ' + nombre, patron);
    }
    fs.writeFileSync(p, cabecera.replace('revisor: claude', 'revisor: codex'));
    escribirConfig({ carpetaEjecuciones: '../runs-%ORQ_SIM_ROOT%' });
    await invalida('H2 ruta de salida con porcentaje', /destino de respuesta de Codex/);
  }

  for (const base of [CASOS.find((e) => e.id === 'A1-01'), CASOS_A4.find((e) => e.id === 'A4-INVESTIGAR')]) {
    const modo = crear(base.modo, base);
    const carpeta = path.dirname(modo.repo);
    const consultaModo = await consultarPlan(carpeta, modo, campana);
    if (base.modo === 'implementar') {
      const archivo = path.join(modo.repo, 'orquestador.config.json');
      fs.writeFileSync(archivo, JSON.stringify({ ...objeto(archivo), claude: { herramientasExtraImplementador: ['Read(src/**)'] } }));
      const cambiado = await consultarPlan(carpeta, modo, campana);
      assert.ok(JSON.parse(cambiado.bytes).invocaciones.implementador.args.some((v) => v.includes('Read(src/**)')));
      await rechazo('H9 implementar: permisos cambiados', ['--approved-sha256', consultaModo.huella], /no coincide/, modo);
      const real = await lanzar(modo, ['--approved-sha256', cambiado.huella]);
      const eventosModo = leerRegistro(modo.env.ORQ_SIM_LOG);
      assert.equal(real.proceso.codigo, 0);
      assert.deepEqual(conciliarLanzamientos(real.proceso, real.traza, eventosModo).errores, []);
      assert.ok(eventosModo.some((e) => e.rol === 'implementador' && e.argumentos.some((v) => v.includes('Read(src/**)'))));
      resultados.push({ nombre: 'H2 argumentos legítimos del implementador', ok: true });
    } else {
      fs.appendFileSync(path.join(modo.repo, 'packet.md'), '\n');
      await rechazo('H9 investigar: packet cambiado', ['--approved-sha256', consultaModo.huella], /no coincide/, modo);
    }
  }

  // Copia privada del harness, en la misma ruta. Registrar la identidad nueva para
  // que la puerta siga comprobando todos sus bytes en el siguiente lanzamiento.
  const antes = await consultarPlan(path.dirname(otro.repo), otro, campana);
  fs.appendFileSync(componentes.script.ruta, '\n// sonda A3\n');
  otro.componentes = { ...componentes, script: puerta.identidad(componentes.script.ruta) };
  fs.writeFileSync(otro.env.ORQ_SIM_PLAN, JSON.stringify(otro));
  const despues = await consultarPlan(path.dirname(otro.repo), otro, campana);
  const a = JSON.parse(antes.bytes);
  const b = JSON.parse(despues.bytes);
  assert.notEqual(a.orquestador.sha256, b.orquestador.sha256);
  a.orquestador.sha256 = b.orquestador.sha256;
  assert.deepEqual(a, b);
  await rechazo('otros bytes del orquestador en la misma ruta', ['--approved-sha256', antes.huella], /no coincide/, otro);
  return resultados;
}
