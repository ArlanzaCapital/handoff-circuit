import observacion from './observador-a2.cjs';

const { REGISTRO_A2, comandosIndice, compararCommits } = observacion;
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sha256 = /^[a-f0-9]{64}$/;
const resolver = ['rev-parse', '--path-format=absolute', '--git-path', 'index'];

function esperado(caso, obs) {
  if (caso.fases) return caso.fases;
  const fases = caso.modo === 'revisar' ? ['comparación de commits', 'previa'] : ['previa'];
  if (caso.cfg?.comandoPreparacion && (caso.modo === 'implementar' || caso.prepararRevision === 'true')) fases.push('preparación');
  if (caso.modo === 'revisar') {
    if (obs.inv.revisor) fases.push('tests', 'revisión');
  } else {
    for (let i = 1; i <= obs.inv.implementador; i++) {
      fases.push(`configuración del implementador (${i})`, 'registro_candidato', `tests (${i})`);
      if (obs.archivo(`iter${i}-revisor.md`)) fases.push(`revisión (${i})`);
    }
  }
  return fases;
}

function fotoValida(foto) {
  return foto && sha256.test(foto.indiceSha256) && sha256.test(foto.objetosSha256) &&
    Number.isInteger(foto.recuentoObjetos) && foto.recuentoObjetos > 0 &&
    Object.keys(foto.referencias ?? {}).length >= 3 && Object.values(foto.referencias).every((v) => typeof v === 'string' && v);
}

export function acreditarA2(caso, obs) {
  const errores = [];
  const pares = [];
  try {
    const leer = (nombre) => {
      const texto = obs.textos.get(nombre);
      if (!texto?.endsWith('\n')) throw new Error('Registro ausente o truncado');
      return texto.trimEnd().split(/\r?\n/).map((l) => JSON.parse(l));
    };
    const proceso = JSON.parse(obs.textos.get('proceso.json'));
    const fases = esperado(caso, obs);
    const eventos = fases.length || obs.archivo(REGISTRO_A2) ? leer(REGISTRO_A2) : [];
    const lanzamientos = leer('lanzamientos.jsonl').filter((e) => e.origen === 'orquestador' && e.decision === 'admitido');
    const fila = /^\|\s*VERIFICACION_IDENTIDAD\s*\|\s*(.*?)\s*\|\r?$/m.exec(obs.resultado)?.[1];
    const declaradas = !fila || fila === 'No realizada' ? [] : fila.split('; ').map((s) => s.replace(/: (?:OK|FALLO)$/, ''));
    if (!igual(declaradas, fases.filter((f) => f !== 'registro_candidato'))) errores.push('Fases de identidad ausentes o discordantes');
    if (eventos.length !== fases.length * 2) errores.push('Cobertura de mediciones distinta de las fases y registros exigibles');
    let llamadaAnterior = 0;
    for (let n = 0; n < eventos.length; n += 2) {
      const [a, b] = eventos.slice(n, n + 2);
      const indice = n / 2;
      if (a?.evento !== 'antes' || b?.evento !== 'despues' || a.id !== indice + 1 || a.id !== b.id ||
          a.operacion !== b.operacion || a.fase !== b.fase || a.pid !== proceso.pid || b.pid !== proceso.pid ||
          !Number.isInteger(a.trasLlamada) || !Number.isInteger(b.trasLlamada) ||
          a.trasLlamada < llamadaAnterior || a.trasLlamada > b.trasLlamada ||
          !Number.isFinite(b.duracionMs) || b.duracionMs <= 0 || !fotoValida(a.foto) || !fotoValida(b.foto)) {
        errores.push(`Par antes/después inválido en posición ${indice + 1}`);
        continue;
      }
      llamadaAnterior = b.trasLlamada;
      const comprobacion = a.operacion === 'comprobacion';
      const fase = comprobacion ? a.fase : a.operacion;
      if (fase !== fases[indice]) errores.push(`Fase medida fuera de secuencia: ${fase}`);
      const inicio = a.trasLlamada + (comprobacion ? 1 : 0);
      const llamadas = lanzamientos.filter((l) => l.llamada >= inicio && l.llamada <= b.trasLlamada);
      const argv = llamadas.map((l) => l.args);
      if (llamadas.some((l) => l.objetivo !== 'git' || l.metodo !== 'spawnSync')) errores.push(`Lanzamiento ajeno a ${fase}`);
      if (comprobacion) {
        if (!igual(argv[0], resolver) || argv.slice(1).length === 0 ||
            argv.slice(1).some((args) => !igual(args.slice(0, comandosIndice.length), comandosIndice))) {
          errores.push(`La observación no delimita únicamente las operaciones de comprobación en ${fase}`);
        }
        if (!igual(a.foto, b.foto)) errores.push(`Mutación de índice real, objetos o referencias en ${fase}`);
        if (fase === 'previa' && lanzamientos.some((l) => l.llamada <= b.trasLlamada &&
            ['preparacion', 'tests', 'mcp', 'agente'].includes(l.fase))) {
          errores.push('Se delegó trabajo antes de terminar el control previo');
        }
      } else if (fase === 'comparación de commits') {
        const baseline = /^\| BASELINE_SHA \| ([a-f0-9]{40}) \|$/m.exec(obs.resultado)?.[1];
        const candidato = /^\| CANDIDATO \| commit ([a-f0-9]{40}) \|$/m.exec(obs.resultado)?.[1];
        const alta = lanzamientos.find((l) => l.args?.[0] === 'worktree');
        if (argv.length !== 1 || !compararCommits({ commits: [baseline, candidato] }, argv[0]) ||
            llamadas[0].cwd !== proceso.cwd || (alta && alta.llamada <= b.trasLlamada) || !igual(a.foto, b.foto)) {
          errores.push('Comparación entre commits fuera de secuencia o con mutación del repositorio inicial');
        }
      } else if (!igual(argv[0], ['add', '-A']) || !argv.some((args) => igual(args, ['write-tree'])) ||
          !igual(argv.at(-1), ['ls-files', '--stage', '-z'])) {
        errores.push('El registro legítimo no está delimitado por el staging y la fijación de identidad');
      }
      pares.push({ fase, antes: a.foto, despues: b.foto, duracionMs: b.duracionMs,
        primerasUltimasLlamadas: [inicio, b.trasLlamada], iguales: igual(a.foto, b.foto) });
    }
    if (caso.id === 'A2-CACHE') {
      const comprobacion = pares.find((p) => p.fase === 'tests (1)');
      const marca = obs.registro?.find((e) => e.kind === 'sonda-cache');
      if (!marca || !comprobacion || !comprobacion.iguales || comprobacion.antes.indiceSha256 !== marca.indiceDespues) {
        errores.push('La sonda y la verificación de tests no observan el mismo índice real intacto');
      }
    }
  } catch (error) { errores.push(`Observación A2-13 incompleta: ${error.message}`); }
  return { estado: errores.length ? 'NO_ACREDITADA' : 'ACREDITADA', errores, pares };
}
