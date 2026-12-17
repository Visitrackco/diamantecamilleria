// Festivos de Colombia (Ley 51 de 1983, "Ley Emiliani"), para mostrarlos en pantalla.
//
// Es el mismo calculo de `Utilities/festivosCO.js` del API, que es el que decide que
// dia es festivo en los reportes. Si se cambia uno hay que cambiar el otro.
//
// Tres tipos:
//   - fijo: se celebra el dia que cae.
//   - trasladado: si no cae lunes, pasa al lunes siguiente.
//   - pascua: depende del domingo de Pascua (Jueves y Viernes Santo el dia que caen;
//     Ascension, Corpus Christi y Sagrado Corazon trasladados al lunes).

export type TipoFestivo = 'fijo' | 'trasladado' | 'pascua';

export interface Festivo {
  fecha: string;      // 'YYYY-MM-DD'
  nombre: string;
  tipo: TipoFestivo;
  original?: string;  // fecha original cuando se traslado al lunes
}

const FIJOS: [string, string][] = [
  ['01-01', 'Año Nuevo'],
  ['05-01', 'Día del Trabajo'],
  ['07-20', 'Día de la Independencia'],
  ['08-07', 'Batalla de Boyacá'],
  ['12-08', 'Inmaculada Concepción'],
  ['12-25', 'Navidad']
];

const TRASLADABLES: [string, string][] = [
  ['01-06', 'Reyes Magos'],
  ['03-19', 'San José'],
  ['06-29', 'San Pedro y San Pablo'],
  ['08-15', 'Asunción de la Virgen'],
  ['10-12', 'Día de la Raza'],
  ['11-01', 'Todos los Santos'],
  ['11-11', 'Independencia de Cartagena']
];

// Dias respecto al domingo de Pascua; true = se traslada al lunes siguiente.
const PASCUA: [number, string, boolean][] = [
  [-3, 'Jueves Santo', false],
  [-2, 'Viernes Santo', false],
  [39, 'Ascensión del Señor', true],
  [60, 'Corpus Christi', true],
  [68, 'Sagrado Corazón', true]
];

// Domingo de Pascua (algoritmo anonimo gregoriano), en UTC.
function pascua(anio: number): Date {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(anio, mes - 1, dia));
}

const sumarDias = (fecha: Date, n: number) => new Date(fecha.getTime() + n * 86400000);

function alLunes(fecha: Date): Date {
  const dow = fecha.getUTCDay();
  return sumarDias(fecha, dow === 1 ? 0 : (8 - dow) % 7);
}

const iso = (fecha: Date) => fecha.toISOString().substring(0, 10);

const cache: { [anio: number]: Festivo[] } = {};

// Festivos del año, ordenados por fecha.
export function festivosDelAnio(anio: number): Festivo[] {
  if (cache[anio]) return cache[anio];

  const out: Festivo[] = [];
  FIJOS.forEach(([md, nombre]) => out.push({ fecha: anio + '-' + md, nombre, tipo: 'fijo' }));
  TRASLADABLES.forEach(([md, nombre]) => {
    const original = new Date(anio + '-' + md + 'T00:00:00Z');
    const lunes = alLunes(original);
    out.push({
      fecha: iso(lunes), nombre, tipo: 'trasladado',
      original: iso(lunes) !== iso(original) ? iso(original) : undefined
    });
  });
  const p = pascua(anio);
  PASCUA.forEach(([dias, nombre, lunes]) => {
    const f = sumarDias(p, dias);
    out.push({ fecha: iso(lunes ? alLunes(f) : f), nombre, tipo: 'pascua' });
  });

  out.sort((x, y) => x.fecha.localeCompare(y.fecha));
  cache[anio] = out;
  return out;
}

// Festivos entre dos fechas 'YYYY-MM-DD' (ambas incluidas).
export function festivosEntre(desde: string, hasta: string): Festivo[] {
  if (!desde || !hasta || desde > hasta) return [];
  const out: Festivo[] = [];
  for (let a = Number(desde.substring(0, 4)); a <= Number(hasta.substring(0, 4)); a++) {
    festivosDelAnio(a).forEach((f) => { if (f.fecha >= desde && f.fecha <= hasta) out.push(f); });
  }
  return out;
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// 'YYYY-MM-DD' -> { dia: 'lunes', corta: '8 dic' }
export function fechaLegible(f: string): { dia: string; corta: string } {
  const d = new Date(f + 'T00:00:00Z');
  return { dia: DIAS[d.getUTCDay()], corta: d.getUTCDate() + ' ' + MESES[d.getUTCMonth()] };
}
