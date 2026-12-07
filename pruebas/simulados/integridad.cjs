'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const MANIFIESTO = 'manifiesto.sha256';
const SELLO = 'manifiesto-expediente.sha256';
const REGISTROS_HARNESS = new Set([
  'invocaciones.jsonl', 'salida-orquestar.txt', 'worktree-observado-por-el-harness.txt',
  'proceso.json', 'lanzamientos.jsonl', 'sonda.jsonl', 'sonda-procesos.json', 'incidencia-caso.json',
  'procesos-git.jsonl', 'rechazo-integrado.json', 'observacion-a2.jsonl', 'rechazo-cabecera.json',
]);
const REQUERIDOS = ['log.md', 'packet.md', 'resultado.md'];

function nombreSeguro(nombre) {
  return typeof nombre === 'string' && nombre !== '.' && nombre !== '..' && /^[A-Za-z0-9_.-]+$/.test(nombre) && !nombre.endsWith('.') &&
    !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(nombre);
}

function mismaRuta(a, b) {
  const normalizar = process.platform === 'win32' ? (p) => p.toLowerCase() : (p) => p;
  return typeof a === 'string' && typeof b === 'string' &&
    normalizar(path.resolve(a)) === normalizar(path.resolve(b));
}

function rutaCanonica(ruta, directorio, enlaces = 1) {
  const abs = path.resolve(ruta);
  const stat = fs.lstatSync(abs);
  if ((directorio ? !stat.isDirectory() : !stat.isFile() || (enlaces !== null && stat.nlink !== enlaces)) ||
      !mismaRuta(abs, fs.realpathSync.native(abs))) {
    throw new Error('Ruta con alias o tipo de entrada no permitido');
  }
  // Comprueba los padres: una unión que termina en la misma ubicación sigue siendo un alias.
  for (let padre = path.dirname(abs); padre !== path.dirname(padre); padre = path.dirname(padre)) {
    if (!fs.lstatSync(padre).isDirectory()) throw new Error('Un padre de la ruta no es un directorio regular');
  }
  return abs;
}

function inventario(dir, { recursivo = false, omitir = new Set() } = {}) {
  rutaCanonica(dir, true);
  const archivos = new Map();
  function recorrer(carpeta, prefijo) {
    const nombres = new Set();
    for (const nombre of fs.readdirSync(carpeta).sort()) {
      const clave = nombre.toLowerCase();
      if (!nombreSeguro(nombre) || nombres.has(clave)) throw new Error('Nombre inseguro o equivalente en el inventario');
      nombres.add(clave);
      const abs = path.join(carpeta, nombre);
      const rel = prefijo + nombre;
      const stat = fs.lstatSync(abs);
      if (recursivo && stat.isDirectory()) {
        rutaCanonica(abs, true);
        recorrer(abs, rel + '/');
      } else {
        rutaCanonica(abs, false);
        if (!omitir.has(rel)) archivos.set(rel, abs);
      }
    }
  }
  recorrer(dir, '');
  return archivos;
}

// La pertenencia y la completitud se determinan antes de leer el contenido listado.
function cotejar(archivos, contenido, requeridos, { recursivo = false } = {}) {
  const estructura = [];
  const huellas = [];
  const lineas = contenido.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  const vistos = new Set();
  const listados = new Set();
  if (lineas.length === 1 && !lineas[0]) estructura.push('manifiesto vacío');
  for (const linea of lineas) {
    const partes = /^([a-f0-9]{64}) {2}([^\r\n]+)$/.exec(linea);
    if (!partes) { estructura.push('línea de manifiesto mal formada'); continue; }
    const [, hash, nombre] = partes;
    if (!(recursivo ? nombre.split('/') : [nombre]).every(nombreSeguro)) {
      estructura.push('nombre no canónico en el manifiesto');
      continue;
    }
    const clave = nombre.toLowerCase();
    if (vistos.has(clave)) { estructura.push(`entrada duplicada o equivalente: ${nombre}`); continue; }
    vistos.add(clave);
    if (!archivos.has(nombre)) { estructura.push(`entrada ajena, ausente o alias: ${nombre}`); continue; }
    listados.add(nombre);
    if (sha256(fs.readFileSync(archivos.get(nombre))) !== hash) huellas.push(`huella distinta: ${nombre}`);
  }
  for (const nombre of archivos.keys()) if (!listados.has(nombre)) estructura.push(`archivo sin listar: ${nombre}`);
  for (const nombre of requeridos) if (!listados.has(nombre)) estructura.push(`falta entrada requerida: ${nombre}`);
  return { estructura, huellas };
}

function comprobarOriginal(dir, copiaDelHarness = false) {
  try {
    const omitir = new Set([MANIFIESTO, ...(copiaDelHarness ? REGISTROS_HARNESS : [])]);
    const archivos = inventario(dir, { omitir });
    const manifiesto = fs.readFileSync(rutaCanonica(path.join(dir, MANIFIESTO), false), 'utf8');
    const resultado = cotejar(archivos, manifiesto, REQUERIDOS);
    for (const nombre of archivos.keys()) {
      if (REGISTROS_HARNESS.has(nombre.toLowerCase())) resultado.estructura.push(`registro del harness en el original: ${nombre}`);
    }
    return resultado;
  } catch (error) {
    return { estructura: [`inventario original no válido (${error.code ?? 'tipo/ruta'})`], huellas: [] };
  }
}

function formarSello(archivos) {
  return [...archivos].map(([rel, abs]) => `${sha256(fs.readFileSync(abs))}  ${rel}\n`).join('');
}

function expedienteInventario(dir) {
  return inventario(dir, { recursivo: true, omitir: new Set([SELLO]) });
}

function verificarSello(dir) {
  const manifiesto = fs.readFileSync(rutaCanonica(path.join(dir, SELLO), false));
  const resultado = cotejar(expedienteInventario(dir), manifiesto.toString('utf8'), [], { recursivo: true });
  if (resultado.estructura.length || resultado.huellas.length) throw new Error('El inventario o las huellas del expediente no coinciden');
  return sha256(manifiesto);
}

module.exports = {
  sha256, nombreSeguro, mismaRuta, rutaCanonica, inventario, cotejar, comprobarOriginal,
  formarSello, expedienteInventario, verificarSello, REGISTROS_HARNESS, SELLO,
};
