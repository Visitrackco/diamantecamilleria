// Explicaciones de SUFICIENCIA DE CAMILLEROS: una por tarjeta, panel y fila
// de la tabla. Cada una dice qué es el número, su fórmula y, cuando hay datos, la
// cuenta hecha con los números que están en pantalla (franja de ejemplo = la del pico).
//
// Las fórmulas son las del backend: welcomeMSG/controllers/Services/Dashboard.js
// (suficiencia, tiempoSuficiencia, observadoSuficiencia). La pantalla manda valores
// fijos: demanda promedio, tiempo medido sin extremos, 60 min por hora y observados.

export interface Explicacion {
  titulo: string;
  icono: string;
  que: string;                       // qué es, en palabras
  formula: string;                   // la expresión
  cuenta?: string[];                 // la cuenta con los números de pantalla
  cuentaTitulo?: string;
  notas?: string[];                  // cómo leerlo / ojo
}

const fmt = (v: any, dec = 1): string => {
  const n = Number(v);
  if (v == null || isNaN(n)) return '—';
  return n.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: dec });
};

const NOTA_TOTAL = 'La columna TOTAL DÍA de esta fila es la suma de las 24 franjas.';

// `c` es el SuficienciaComponent (se usa lo que tiene en pantalla).
export function explicar(clave: string, c: any): Explicacion {
  const r = c.resumen || null;
  const p = c.parametros || null;
  const horas: any[] = c.horas || [];
  const N = r ? r.diasIncluidos : null;
  const minHora = p && p.minutosHora ? p.minutosHora : 60;

  // Franja de ejemplo: la del pico de requeridos (la que más pesa).
  const h = r && horas.length
    ? (horas.find((x) => x.label === r.picoRequeridos.hora) || horas[0])
    : null;
  const fr = h ? 'franja ' + h.label : '';
  const conTitulo = h ? 'Con tus números (' + fr + ', la del pico)' : '';

  switch (clave) {

    // ======================= TARJETAS (KPI) =======================

    case 'kpi-dias':
      return {
        titulo: 'Días analizados', icono: 'calendar-outline',
        que: 'Los días del rango de FECHA que pasan los filtros DÍAS DE LA SEMANA y FESTIVOS. Es el número por el que se dividen todos los promedios de la pantalla.',
        formula: 'días analizados = días del rango − días de la semana no marcados − festivos excluidos',
        cuentaTitulo: 'Con tus números',
        cuenta: r ? [
          'Días del rango: ' + fmt(r.diasRango, 0),
          'Días que pasan el filtro: ' + fmt(r.diasIncluidos, 0),
          'Festivos en el rango: ' + fmt(r.festivosRango, 0) + ' · quedaron dentro: ' + fmt(r.festivosIncluidos, 0)
        ] : null,
        notas: [
          'Un día analizado que no tuvo solicitudes en una franja cuenta como 0 en esa franja: también divide.',
          'Si el rango incluye hoy, hoy cuenta como día completo aunque no haya terminado, y baja los promedios.',
          'El calendario DÍAS ANALIZADOS (abajo) muestra cuáles entraron y cuáles no.'
        ]
      };

    case 'kpi-solicitudes':
      return {
        titulo: 'Solicitudes promedio / día', icono: 'people-outline',
        que: 'Cuántas solicitudes llegan en un día típico de los analizados.',
        formula: 'solicitudes promedio / día = suma de las 24 franjas de “# solicitudes x hora (promedio)” = solicitudes del rango ÷ días analizados',
        cuentaTitulo: 'Con tus números',
        cuenta: r ? [
          fmt(r.totalServicios, 0) + ' solicitudes en los días analizados ÷ ' + fmt(N, 0) + ' días = ' + fmt(r.solicitudesDia, 1) + ' por día',
          'Proyección mensual: ' + fmt(r.solicitudesDia, 1) + ' × 30 = ' + fmt(r.proyeccionMensual, 0)
        ] : null,
        notas: [
          'La proyección × 30 es la celda AA3 del Excel de suficiencia: supone que todos los días del mes se parecen a los analizados.',
          'Cuentan todas las solicitudes del filtro, también las que no tienen tiempo medido.'
        ]
      };

    case 'kpi-tiempo':
      return {
        titulo: 'Tiempo solicitud → destino', icono: 'time-outline',
        que: 'Cuántos minutos ocupa en promedio un servicio, desde que se pide hasta que el camillero marca la llegada al destino. Es el tiempo que el camillero queda comprometido con esa solicitud.',
        formula: 'tiempo = promedio de (llegada a destino − hora de la solicitud), en minutos',
        cuentaTitulo: 'Con tus números',
        cuenta: r ? [
          'Servicios medidos: ' + fmt(r.tiempoMuestras, 0),
          (c.extremosInfo && c.extremosInfo.desviacion != null
            ? 'Se aceptan hasta ' + fmt(c.extremosInfo.promedio, 1) + ' + 3 × ' + fmt(c.extremosInfo.desviacion, 1) + ' = ' + fmt(c.extremosInfo.limiteSup, 1) + ' min'
            : 'Sin datos suficientes para descartar extremos'),
          (c.extremosInfo && c.extremosInfo.excluidos ? 'Extremos que no se usaron: ' + fmt(c.extremosInfo.excluidos, 0) : 'Sin extremos descartados'),
          'Promedio: ' + fmt(r.tiempoPromedio, 1) + ' min'
        ] : null,
        notas: [
          'Solo entran servicios con llegada a destino marcada y con tiempo de 0 minutos o más.',
          'Antes de promediar se sacan los puntos extremos: z = (tiempo − promedio) ÷ desviación; si z < −3 o z > 3 el servicio no se usa (un destino marcado horas después no infla el promedio).',
          'Es un solo tiempo para todas las franjas. Si no hay ningún servicio medido se usa 25 min de referencia.'
        ]
      };

    case 'kpi-pico':
      return {
        titulo: 'Pico de requeridos', icono: 'trending-up-outline',
        que: 'La franja del día que más camilleros necesita. Es el momento que hay que cubrir sí o sí.',
        formula: 'pico = la franja con el mayor “# camilleros requeridos”',
        cuentaTitulo: conTitulo,
        cuenta: h ? [
          fr + ': ' + fmt(h.demanda, 2) + ' solicitudes × ' + fmt(h.tiempo, 1) + ' min = ' + fmt(h.minutosRequeridos, 0) + ' min',
          fmt(h.minutosRequeridos, 0) + ' min ÷ ' + fmt(minHora, 0) + ' min por hora = ' + fmt(h.requeridos, 2) + ' camilleros'
        ] : null,
        notas: ['Son camilleros trabajando a la vez durante esa hora, no camilleros del día.']
      };

    case 'kpi-horas':
      return {
        titulo: 'Horas-camillero / día', icono: 'hourglass-outline',
        que: 'Un camillero trabajando una hora es una hora-camillero. Así se suma el día completo: compara todo el trabajo que hay (requeridas) con todas las horas de personal que se tienen (disponibles).',
        formula: 'disponibles = Σ observados de las 24 franjas · requeridas = Σ requeridos de las 24 franjas · faltan = Σ (requeridos − actuales) solo de las franjas con déficit',
        cuentaTitulo: 'Con tus números',
        cuenta: r ? [
          'Disponibles (observados): ' + fmt(r.horasCamilleroDisponibles, 1),
          'Requeridas: ' + fmt(r.horasCamilleroRequeridas, 1),
          'Faltan (sumando solo las franjas en rojo): ' + fmt(r.horasCamilleroFaltantes, 1),
          'Sobran (sumando solo las franjas en verde): ' + fmt(r.horasCamilleroSobrantes, 1)
        ] : null,
        notas: [
          'Lo que sobra en una franja NO compensa lo que falta en otra: una persona libre a las 3 a. m. no atiende a las 10 a. m. Por eso “faltan” puede ser mayor que requeridas − disponibles.',
          'Un camillero que trabajó 12 horas aporta 12 horas-camillero.',
          'El número sale en rojo cuando falta algo en al menos una franja.'
        ]
      };

    case 'kpi-deficit':
      return {
        titulo: 'Franjas con déficit', icono: 'warning-outline',
        que: 'En cuántas de las 24 horas del día hay menos camilleros de los que se necesitan.',
        formula: 'franjas con déficit = número de franjas con diferencia (observados − requeridos) menor a 0',
        cuentaTitulo: 'Con tus números',
        cuenta: r ? [
          fmt(r.franjasConDeficit, 0) + ' de 24 franjas en rojo',
          'La que más necesita: hay que sumar ' + fmt(r.maxFaltan, 0) + ' camillero(s) en una sola franja'
        ] : null,
        notas: ['Una franja cuenta aunque le falte muy poco (por ejemplo 0,1 camilleros). Mira la fila DIFERENCIA para ver cuánto.']
      };

    // ======================= PANELES =======================

    case 'panel-grafica':
      return {
        titulo: 'Camilleros actuales vs requeridos por hora', icono: 'analytics-outline',
        que: 'Las filas “# camilleros requeridos” (roja) y “# camilleros observados” (azul) de la tabla, dibujadas franja por franja.',
        formula: 'donde la línea roja va por encima de la azul, faltan camilleros en esa hora',
        notas: ['La distancia vertical entre las dos líneas es la fila DIFERENCIA de la tabla.']
      };

    case 'panel-tabla':
      return {
        titulo: 'Suficiencia por franja horaria', icono: 'grid-outline',
        que: 'Una franja es una hora del día: de la hora en punto hasta el minuto 59. El día tiene 24 (00-01, 01-02 … 23-00). Cada columna es una franja y todo se calcula franja por franja, porque la demanda de las 7 a. m. no es la de las 3 a. m.',
        formula: 'requeridos = solicitudes × tiempo ÷ 60 · diferencia = observados − requeridos',
        cuentaTitulo: conTitulo,
        cuenta: h ? [
          fmt(h.demanda, 2) + ' × ' + fmt(h.tiempo, 1) + ' ÷ ' + fmt(minHora, 0) + ' = ' + fmt(h.requeridos, 2) + ' requeridos',
          fmt(h.actuales, 1) + ' observados − ' + fmt(h.requeridos, 2) + ' = ' + fmt(h.diferencia, 2)
        ] : null,
        notas: [
          'Una solicitud de las 7:42 cuenta en la franja 07-08 (por la hora en que se pidió).',
          'Cada fila tiene su propio ícono de ayuda.'
        ]
      };

    case 'panel-dias':
      return {
        titulo: 'Días analizados (calendario)', icono: 'calendar-outline',
        que: 'Cada día del rango, marcado según si entra o no en el cálculo.',
        formula: 'entra = el día de la semana está marcado y pasa el filtro de festivos',
        notas: ['Los festivos se marcan aparte. El botón “Ver festivos” de los filtros dice cuáles son y por qué.']
      };

    case 'panel-meses':
      return {
        titulo: 'Servicios por mes', icono: 'bar-chart-outline',
        que: 'Las solicitudes de cada mes del rango, solo de los días analizados.',
        formula: 'promedio / día del mes = servicios del mes ÷ días analizados del mes · promedio mensual = suma de servicios de los meses ÷ número de meses',
        notas: ['Un mes incompleto (pocos días analizados) baja el promedio mensual.']
      };

    // ======================= FILAS DE LA TABLA =======================

    case 'fila-solicitudes':
      return {
        titulo: '# Solicitudes x hora (promedio)', icono: 'people-outline',
        que: 'Cuántas solicitudes llegan en esa hora en un día típico.',
        formula: 'solicitudes de la franja en los días analizados ÷ días analizados',
        cuentaTitulo: conTitulo,
        cuenta: h ? [fmt(h.solicitudes.total, 0) + ' solicitudes ÷ ' + fmt(N, 0) + ' días = ' + fmt(h.solicitudes.promedio, 2)] : null,
        notas: ['La franja sale de la hora en que se pidió la solicitud (hora de Bogotá).', NOTA_TOTAL + ' Es igual a la tarjeta SOLICITUDES PROMEDIO / DÍA.']
      };

    case 'fila-tiempo':
      return {
        titulo: 'Tiempo solicitud → destino (min)', icono: 'time-outline',
        que: 'Los minutos por servicio que se usan en esa franja.',
        formula: 'el tiempo general medido (sin puntos extremos), el mismo en todas las franjas',
        cuentaTitulo: conTitulo,
        cuenta: h ? [fr + ': ' + fmt(h.tiempo, 1) + ' min (' + fmt(h.tiempoMuestras, 0) + ' servicios medidos en la franja)'] : null,
        notas: ['Pasa el mouse por una celda para ver cuántos servicios se midieron en esa franja.', 'No tiene total: los minutos por servicio no se suman.']
      };

    case 'fila-minreq':
      return {
        titulo: 'Minutos requeridos', icono: 'calculator-outline',
        que: 'Los minutos de trabajo de camillero que pide la franja.',
        formula: 'solicitudes promedio × tiempo',
        cuentaTitulo: conTitulo,
        cuenta: h ? [fmt(h.demanda, 2) + ' × ' + fmt(h.tiempo, 1) + ' = ' + fmt(h.minutosRequeridos, 0) + ' min'] : null,
        notas: [NOTA_TOTAL]
      };

    case 'fila-minpos':
      return {
        titulo: 'Minutos posibles / hora', icono: 'stopwatch-outline',
        que: 'Cuántos minutos de cada hora trabaja un camillero. Es el divisor que convierte minutos de trabajo en personas.',
        formula: 'camilleros requeridos = minutos requeridos ÷ 60',
        cuentaTitulo: conTitulo,
        cuenta: h ? [fmt(h.minutosRequeridos, 0) + ' ÷ ' + fmt(minHora, 0) + ' = ' + fmt(h.requeridos, 2) + ' camilleros'] : null,
        notas: ['Se usa la hora completa (60 minutos), como en el Excel.']
      };

    case 'fila-requeridos':
      return {
        titulo: '# Camilleros requeridos', icono: 'person-add-outline',
        que: 'Cuántas personas tendrían que estar trabajando toda esa hora para atender lo que llega. Puede tener decimales: 1,25 es una persona la hora completa y un cuarto de hora de otra.',
        formula: 'minutos requeridos ÷ 60',
        cuentaTitulo: conTitulo,
        cuenta: h ? [fmt(h.minutosRequeridos, 0) + ' ÷ ' + fmt(minHora, 0) + ' = ' + fmt(h.requeridos, 2) + ' camilleros'] : null,
        notas: ['El TOTAL DÍA son horas-camillero requeridas (tarjeta HORAS-CAMILLERO / DÍA), no personas.']
      };

    case 'fila-observado':
      return {
        titulo: '# Camilleros observados', icono: 'eye-outline',
        que: 'Cuántos camilleros distintos trabajaron (tuvieron al menos una asignación) en esa hora, en promedio por día.',
        formula: 'Σ (camilleros distintos con asignaciones en la franja, cada día analizado) ÷ días analizados',
        cuentaTitulo: conTitulo,
        cuenta: h ? [fr + ': ' + fmt(h.observado, 1) + ' camilleros en promedio'] : null,
        notas: [
          'La franja sale de la hora en que se asignó la solicitud, no de la hora en que se pidió.',
          'Un camillero conectado sin asignaciones en la hora no cuenta: se mide trabajo, no presencia.',
          'El TOTAL DÍA son horas-camillero, no personas: la misma persona cuenta en cada hora que trabajó.'
        ]
      };

    case 'fila-diferencia':
      return {
        titulo: 'Diferencia (observados − requeridos)', icono: 'swap-vertical-outline',
        que: 'Si alcanza o no el personal en esa hora. En rojo: faltan. En verde: sobran.',
        formula: 'camilleros observados − camilleros requeridos',
        cuentaTitulo: conTitulo,
        cuenta: h ? [fmt(h.actuales, 1) + ' − ' + fmt(h.requeridos, 2) + ' = ' + fmt(h.diferencia, 2)] : null,
        notas: ['El TOTAL DÍA es la suma con signo: lo que sobra en unas franjas se resta de lo que falta en otras. Para lo que de verdad falta mira “faltan” en HORAS-CAMILLERO / DÍA.']
      };

    case 'fila-faltan':
      return {
        titulo: 'Camilleros a sumar', icono: 'add-circle-outline',
        que: 'Personas enteras que habría que agregar en esa franja para cubrirla.',
        formula: 'redondeo hacia arriba de (requeridos − observados); vacío si no falta nadie',
        cuentaTitulo: conTitulo,
        cuenta: h ? [
          h.faltan > 0
            ? 'Faltan ' + fmt(h.requeridos - h.actuales, 2) + ' → hay que sumar ' + fmt(h.faltan, 0)
            : 'En la ' + fr + ' no falta nadie'
        ] : null,
        notas: ['Faltan 0,25 → se suma 1 persona; faltan 1,2 → se suman 2. La tarjeta FRANJAS CON DÉFICIT muestra el mayor de estos números.']
      };
  }

  return { titulo: 'Ayuda', icono: 'help-circle-outline', que: '', formula: '' };
}
