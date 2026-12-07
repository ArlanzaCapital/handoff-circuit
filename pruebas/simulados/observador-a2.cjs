'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { inventario, mismaRuta, rutaCanonica, sha256 } = require('./integridad.cjs');

const REGISTRO_A2 = 'observacion-a2.jsonl';
const PREFIJO = 'orq-identidad-';
const comandosIndice = ['-c', 'core.fsmonitor=false', '-c', 'core.splitIndex=false'];

const comandoComparacion = ['diff', '--no-renames', '--no-ext-diff', '--ignore-submodules=none', '--name-only', '-z'];
const compararCommits = (plan, args) => plan.commits?.length === 2 &&
  plan.commits.every((ref) => /^[a-f0-9]{40}$/.test(ref ?? '')) &&
  JSON.stringify(args) === JSON.stringify([...comandoComparacion, ...plan.commits, '--']);

function foto(plan, soloRepo = false) {
  const repoGit = rutaCanonica(path.join(plan.repo, '.git'), true);
  const admin = soloRepo ? repoGit : rutaCanonica(path.join(repoGit, 'worktrees', path.basename(plan.wt)), true);
  const leer = (p) => fs.readFileSync(rutaCanonica(p, false));
  if (!soloRepo) {
    const enlace = /^gitdir: (.+)\r?\n$/.exec(leer(path.join(plan.wt, '.git')).toString('utf8'));
    if (!enlace || !mismaRuta(path.resolve(plan.wt, enlace[1]), admin)) throw new Error('Índice sintético sin ubicación acreditada');
  }
  const indiceSha256 = sha256(leer(path.join(admin, 'index')));
  const objetos = rutaCanonica(path.join(repoGit, 'objects'), true);
  const ids = [];
  for (const dir of fs.readdirSync(objetos).sort()) {
    const carpeta = rutaCanonica(path.join(objetos, dir), true);
    for (const [nombre] of inventario(carpeta)) {
      if (!/^[0-9a-f]{2}$/.test(dir) || !/^[0-9a-f]{38}$/.test(nombre)) {
        throw new Error('El almacén sintético no contiene exclusivamente objetos sueltos');
      }
      ids.push(dir + nombre);
    }
  }
  const referencias = {
    HEAD_repo: leer(path.join(repoGit, 'HEAD')).toString('utf8').trimEnd(),
    ...(!soloRepo ? { HEAD_worktree: leer(path.join(admin, 'HEAD')).toString('utf8').trimEnd() } : {}),
  };
  for (const [rel, abs] of inventario(path.join(repoGit, 'refs'), { recursivo: true })) {
    referencias['refs/' + rel] = leer(abs).toString('utf8').trimEnd();
  }
  const refsOpcionales = [['packed-refs', repoGit]];
  if (!soloRepo) refsOpcionales.push(['refs', admin]);
  for (const [nombre, raiz] of refsOpcionales) {
    const ruta = path.join(raiz, nombre);
    if (!fs.existsSync(ruta)) continue;
    if (nombre === 'packed-refs') referencias[nombre] = leer(ruta).toString('utf8').trimEnd();
    else for (const [rel, abs] of inventario(ruta, { recursivo: true })) {
      referencias['worktree/refs/' + rel] = leer(abs).toString('utf8').trimEnd();
    }
  }
  return { indiceSha256, recuentoObjetos: ids.length, objetosSha256: sha256(ids.join('\n')), referencias };
}

function observarIdentidad(plan, siguienteLlamada, detener) {
  let activa = null;
  let registro = null;
  let id = 0;
  const destino = path.join(path.dirname(plan.repo), REGISTRO_A2);
  const escribir = (evento) => fs.appendFileSync(destino, JSON.stringify(evento) + '\n');
  const medir = (operacion) => {
    try { return foto(plan, operacion === 'comparación de commits'); }
    catch (error) {
      escribir({ evento: 'error_observacion', operacion, detalle: error.code ?? error.message });
      detener();
    }
  };
  const empezar = (operacion, fase) => {
    const marca = { id: ++id, operacion, fase, pid: process.pid };
    escribir({ ...marca, evento: 'antes', trasLlamada: siguienteLlamada(), foto: medir(operacion) });
    return { marca, inicio: process.hrtime.bigint() };
  };
  const terminar = ({ marca, inicio }) => {
    const ms = Number(process.hrtime.bigint() - inicio) / 1e6;
    escribir({ ...marca, evento: 'despues', trasLlamada: siguienteLlamada(), duracionMs: ms, foto: medir(marca.operacion) });
  };
  const mkdtemp = fs.mkdtempSync;
  const rm = fs.rmSync;
  fs.mkdtempSync = function (prefijo, opciones) {
    if (!mismaRuta(prefijo, path.join(path.dirname(plan.repo), PREFIJO))) return mkdtemp.apply(this, arguments);
    if (activa || registro) return detener();
    const log = fs.readFileSync(path.join(plan.dirRun, 'log.md'), 'utf8');
    const fases = Array.from(log.matchAll(/^- \[[^\]]+\] Verificación de identidad: ([^\r\n]+)$/gm));
    if (!fases.length) return detener();
    activa = empezar('comprobacion', fases.at(-1)[1]);
    activa.dir = mkdtemp.call(this, prefijo, opciones);
    return activa.dir;
  };
  fs.rmSync = function (ruta) {
    if (!activa?.dir || !mismaRuta(ruta, activa.dir)) return rm.apply(this, arguments);
    try { return rm.apply(this, arguments); }
    finally {
      terminar(activa);
      activa = null;
    }
  };
  return {
    temporal: () => activa?.dir,
    antes(args) {
      if (compararCommits(plan, args)) {
        if (activa || registro) return detener();
        registro = empezar('comparación de commits', null);
      }
      if (JSON.stringify(args) === '["add","-A"]') {
        if (activa || registro) return detener();
        registro = empezar('registro_candidato', null);
      }
    },
    despues(args) {
      if (registro && (compararCommits(plan, args) || JSON.stringify(args) === '["ls-files","--stage","-z"]')) {
        terminar(registro);
        registro = null;
      }
    },
  };
}

module.exports = { REGISTRO_A2, PREFIJO, comandosIndice, compararCommits, observarIdentidad };
