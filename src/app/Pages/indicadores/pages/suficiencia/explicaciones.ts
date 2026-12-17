// Explicaciones de SUFICIENCIA DE CAMILLEROS: una por tarjeta, supuesto, panel y fila
// de la tabla. Cada una dice qué es el número, su fórmula y, cuando hay datos, la
// cuenta hecha con los números que están en pantalla (franja de ejemplo = la del pico).
//
// Las fórmulas son las del backend: welcomeMSG/controllers/Services/Dashboard.js
// (suficiencia, tiempoSuficiencia, observadoSuficiencia, percentil) y
// welcomeMSG/Utilities/turnosSuficiencia.js.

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
  const app = p ? p.app : c.app;
  const minHora = p ? p.minutosHora : c.minutosHora;

  // Franja de ejemplo: la del pico de requeridos (la que más pesa).
  const h = r && horas.length
    ? (horas.find((x) => x.label === r.picoRequeridos.hora) || horas[0])
    : null;
  const fr = h ? 'franja ' + h.label : '';
  const conTitulo = h ? 'Con tus números (' + fr + ', la del pico)' : '';
  const actualesTxt = c.fuenteActual === 'plan' ? 'plan de turnos' : 'observados';

  const turnosDe = (hora: number) => (c.turnos || []).filter((t: any) => {
    const i = t.Inicio, f = t.Fin;
    if (i === f) return true;
    return i < f ? (hora >= i && hora < f) : (hora >= i || hora < f);
  });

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
        cuenta: r ? (p && p.tiempoModo === 'manual'
          ? ['Valor manual: ' + fmt(r.tiempoPromedio, 1) + ' min' + (r.tiempoMedido != null ? ' (el medido sería ' + fmt(r.tiempoMedido, 1) + ' min)' : '')]
          : [
            'Servicios medidos: ' + fmt(r.tiempoMuestras, 0),
            (c.extremosInfo && c.extremosInfo.excluidos ? 'Extremos que no se usaron: ' + fmt(c.extremosInfo.excluidos, 0) : 'Sin extremos descartados'),
            'Promedio: ' + fmt(r.tiempoPromedio, 1) + ' min'
          ]) : null,
        notas: [
          'Solo entran servicios con llegada a destino marcada y con tiempo de 0 minutos o más.',
          'Con PUNTOS EXTREMOS en “excluir”, primero se sacan los servicios con |z| > 3 (ver esa tarjeta en SUPUESTOS).',
          'Esta tarjeta muestra el tiempo general. Si TIEMPO DE EJECUCIÓN está “por hora”, cada franja de la tabla usa el suyo.'
        ]
      };

    case 'kpi-pico':
      return {
        titulo: 'Pico de requeridos', icono: 'trending-up-outline',
        que: 'La franja del día que más camilleros necesita. Es el momento que hay que cubrir sí o sí.',
        formula: 'pico = la franja con el mayor “# camilleros requeridos”',
        cuentaTitulo: conTitulo,
        cuenta: h ? [
          fr + ': ' + fmt(h.demanda, 2) + ' solicitudes × ' + fmt(h.tiempo, 1) + ' min ÷ APP ' + fmt(app, 1) + ' = ' + fmt(h.minutosRequeridos, 0) + ' min',
          fmt(h.minutosRequeridos, 0) + ' min ÷ ' + fmt(minHora, 0) + ' min por hora = ' + fmt(h.requeridos, 2) + ' camilleros'
        ] : null,
        notas: ['Son camilleros trabajando a la vez durante esa hora, no camilleros del día.']
      };

    case 'kpi-horas':
      return {
        titulo: 'Horas-camillero / día', icono: 'hourglass-outline',
        que: 'Un camillero trabajando una hora es una hora-camillero. Así se suma el día completo: compara todo el trabajo que hay (requeridas) con todas las horas de personal que se tienen (disponibles).',
        formula: 'disponibles = Σ actuales de las 24 franjas · requeridas = Σ requeridos de las 24 franjas · faltan = Σ (requeridos − actuales) solo de las franjas con déficit',
        cuentaTitulo: 'Con tus números',
        cuenta: r ? [
          'Disponibles (' + actualesTxt + '): ' + fmt(r.horasCamilleroDisponibles, 1),
          'Requeridas: ' + fmt(r.horasCamilleroRequeridas, 1),
          'Faltan (sumando solo las franjas en rojo): ' + fmt(r.horasCamilleroFaltantes, 1),
          'Sobran (sumando solo las franjas en verde): ' + fmt(r.horasCamilleroSobrantes, 1)
        ] : null,
        notas: [
          'Lo que sobra en una franja NO compensa lo que falta en otra: una persona libre a las 3 a. m. no atiende a las 10 a. m. Por eso “faltan” puede ser mayor que requeridas − disponibles.',
          'Un turno de 12 horas con 1 camillero aporta 12 horas-camillero.',
          'El número sale en rojo cuando falta algo en al menos una franja.'
        ]
      };

    case 'kpi-deficit':
      return {
        titulo: 'Franjas con déficit', icono: 'warning-outline',
        que: 'En cuántas de las 24 horas del día hay menos camilleros de los que se necesitan.',
        formula: 'franjas con déficit = número de franjas con diferencia (actuales − requeridos) menor a 0',
        cuentaTitulo: 'Con tus números',
        cuenta: r ? [
          fmt(r.franjasConDeficit, 0) + ' de 24 franjas en rojo',
          'La que más necesita: hay que sumar ' + fmt(r.maxFaltan, 0) + ' camillero(s) en una sola franja'
        ] : null,
        notas: ['Una franja cuenta aunque le falte muy poco (por ejemplo 0,1 camilleros). Mira la fila DIFERENCIA para ver cuánto.']
      };

    // ======================= SUPUESTOS =======================

    case 'sup-demanda':
      return {
        titulo: 'Solicitudes por hora (demanda usada)', icono: 'people-outline',
        que: 'Qué número de solicitudes por franja se usa para dimensionar. Para cada franja hay una lista de valores: uno por día analizado.',
        formula: 'PROMEDIO = suma ÷ días · PERCENTIL 75/90 = valor en la posición (días − 1) × 0,75 o 0,90 de la lista ordenada, interpolando · DÍA MÁS PESADO = el máximo',
        cuentaTitulo: conTitulo,
        cuenta: h ? [
          'Promedio: ' + fmt(h.solicitudes.total, 0) + ' ÷ ' + fmt(N, 0) + ' días = ' + fmt(h.solicitudes.promedio, 2),
          'Percentil 75: ' + fmt(h.solicitudes.p75, 2) + ' · Percentil 90: ' + fmt(h.solicitudes.p90, 2),
          'Día más pesado: ' + fmt(h.solicitudes.maximo, 0),
          'En uso: ' + c.demandaLabel + ' = ' + fmt(h.demanda, 2)
        ] : null,
        notas: [
          'Con el PROMEDIO (como el Excel) la mitad de los días la demanda queda por encima: el personal se queda corto esos días.',
          'El PERCENTIL 90 dimensiona para que 9 de cada 10 días alcance. Es la función PERCENTIL.INC de Excel.',
          'El DÍA MÁS PESADO cubre el peor día visto; suele sobredimensionar.'
        ]
      };

    case 'sup-tiempo':
      return {
        titulo: 'Tiempo de ejecución', icono: 'time-outline',
        que: 'Qué tiempo por servicio se usa en la fórmula.',
        formula: 'MEDIDO = promedio general de solicitud → destino · POR HORA = promedio de la franja si tiene 5 o más servicios medidos (si no, el general) · MANUAL = el valor escrito',
        cuentaTitulo: conTitulo,
        cuenta: h ? [
          fr + ': ' + fmt(h.tiempo, 1) + ' min, con ' + fmt(h.tiempoMuestras, 0) + ' servicios medidos en la franja',
          'Tiempo general: ' + fmt(r.tiempoPromedio, 1) + ' min'
        ] : null,
        notas: ['El Excel original usaba 25 minutos fijos: con MANUAL en 25 se puede comparar contra él.']
      };

    case 'sup-extremos':
      return {
        titulo: 'Puntos extremos del tiempo', icono: 'funnel-outline',
        que: 'Un servicio cuyo destino se marcó horas después (o que quedó abierto) dispara el promedio sin representar la operación. Esta regla lo deja por fuera del tiempo.',
        formula: 'z = (tiempo del servicio − promedio) ÷ desviación estándar → si z < −3 o z > 3, no se usa',
        cuentaTitulo: 'Con tus números',
        cuenta: c.extremosInfo && c.extremosInfo.desviacion != null ? [
          'Promedio antes de descartar: ' + fmt(c.extremosInfo.promedio, 1) + ' min · desviación: ' + fmt(c.extremosInfo.desviacion, 1) + ' min',
          'Se aceptan hasta ' + fmt(c.extremosInfo.promedio, 1) + ' + 3 × ' + fmt(c.extremosInfo.desviacion, 1) + ' = ' + fmt(c.extremosInfo.limiteSup, 1) + ' min',
          'Servicios descartados: ' + fmt(c.extremosInfo.excluidos || 0, 0)
        ] : ['La regla está apagada (INCLUIR TODOS) o no hay datos suficientes.'],
        notas: [
          'Aquí el promedio y la desviación se calculan con todos los servicios medidos juntos, no por motivo.',
          'Solo afecta el tiempo. Las solicitudes se cuentan todas.'
        ]
      };

    case 'sup-minutos':
      return {
        titulo: 'Minutos efectivos por hora', icono: 'stopwatch-outline',
        que: 'Cuántos minutos de cada hora puede trabajar de verdad un camillero. Es el divisor que convierte minutos de trabajo en personas.',
        formula: 'camilleros requeridos = minutos requeridos ÷ minutos efectivos por hora',
        cuentaTitulo: conTitulo,
        cuenta: h ? [
          'Con ' + fmt(minHora, 0) + ' min: ' + fmt(h.minutosRequeridos, 0) + ' ÷ ' + fmt(minHora, 0) + ' = ' + fmt(h.requeridos, 2) + ' camilleros',
          'Con 50 min sería: ' + fmt(h.minutosRequeridos, 0) + ' ÷ 50 = ' + fmt(h.minutosRequeridos / 50, 2) + ' camilleros'
        ] : null,
        notas: ['60 supone que el camillero no para nunca. Si descuentas descansos, alimentación o tiempos muertos, baja el número y suben los requeridos.']
      };

    case 'sup-app':
      return {
        titulo: 'APP', icono: 'options-outline',
        que: 'Factor de la fila APP del Excel de suficiencia: divide los minutos requeridos. Con 1 (por defecto) no cambia nada.',
        formula: 'minutos requeridos = solicitudes × tiempo ÷ APP',
        cuentaTitulo: conTitulo,
        cuenta: h ? [fmt(h.demanda, 2) + ' × ' + fmt(h.tiempo, 1) + ' ÷ ' + fmt(app, 1) + ' = ' + fmt(h.minutosRequeridos, 0) + ' min'] : null,
        notas: ['Un APP de 2 parte a la mitad el trabajo requerido; úsalo solo si sabes qué representa en el Excel original.']
      };

    case 'sup-fuente':
      return {
        titulo: 'Camilleros actuales', icono: 'person-outline',
        que: 'Contra qué se comparan los requeridos.',
        formula: 'PLAN DE TURNOS = suma de los camilleros de cada turno que cubre la franja · OBSERVADO = promedio por día de camilleros distintos con asignaciones en la franja',
        cuentaTitulo: conTitulo,
        cuenta: h ? [
          'Plan de turnos: ' + fmt(h.plan, 0) + ' · Observados: ' + fmt(h.observado, 1),
          'En uso: ' + actualesTxt
        ] : null,
        notas: [
          'El plan dice cuántos deberían estar; lo observado dice cuántos trabajaron (con asignaciones), no cuántos estaban conectados.',
          'Sin turnos guardados se usa lo observado.'
        ]
      };

    // ======================= PANELES =======================

    case 'panel-grafica':
      return {
        titulo: 'Camilleros actuales vs requeridos por hora', icono: 'analytics-outline',
        que: 'Las filas “# camilleros requeridos” (roja) y la de actuales (azul) de la tabla, dibujadas franja por franja.',
        formula: 'donde la línea roja va por encima de la azul, faltan camilleros en esa hora',
        notas: ['La distancia vertical entre las dos líneas es la fila DIFERENCIA de la tabla.']
      };

    case 'panel-tabla':
      return {
        titulo: 'Suficiencia por franja horaria', icono: 'grid-outline',
        que: 'Una franja es una hora del día: de la hora en punto hasta el minuto 59. El día tiene 24 (00-01, 01-02 … 23-00). Cada columna es una franja y todo se calcula franja por franja, porque la demanda de las 7 a. m. no es la de las 3 a. m.',
        formula: 'requeridos = solicitudes × tiempo ÷ APP ÷ minutos efectivos por hora · diferencia = actuales − requeridos',
        cuentaTitulo: conTitulo,
        cuenta: h ? [
          fmt(h.demanda, 2) + ' × ' + fmt(h.tiempo, 1) + ' ÷ ' + fmt(app, 1) + ' ÷ ' + fmt(minHora, 0) + ' = ' + fmt(h.requeridos, 2) + ' requeridos',
          fmt(h.actuales, 1) + ' actuales − ' + fmt(h.requeridos, 2) + ' = ' + fmt(h.diferencia, 2)
        ] : null,
        notas: [
          'Una solicitud de las 7:42 cuenta en la franja 07-08 (por la hora en que se pidió).',
          'Cada fila tiene su propio ícono de ayuda.'
        ]
      };

    case 'panel-turnos':
      return {
        titulo: 'Plan de turnos', icono: 'people-circle-outline',
        que: 'Los turnos de la clínica: cuántos camilleros trabajan entre una hora y otra. Es la fila “# camilleros plan de turnos”.',
        formula: 'plan de la franja = suma de los camilleros de los turnos que la cubren · un turno cubre desde su hora de inicio hasta antes de su hora de fin',
        cuentaTitulo: conTitulo,
        cuenta: h ? (turnosDe(h.hora).length
          ? turnosDe(h.hora).map((t: any) => (t.Nombre || 'Turno') + ' ' + t.Inicio + '-' + t.Fin + ': ' + t.Cantidad).concat(['Total ' + fr + ': ' + fmt(h.plan, 0)])
          : ['Ningún turno cubre la ' + fr]) : null,
        notas: [
          '7-19 cubre de las 7:00 a las 18:59 (12 franjas). Si el fin es menor o igual al inicio, pasa la medianoche: 19-7 cubre de 19:00 a 6:59.',
          'Puedes editar los turnos para simular y oprimir Aplicar; “Guardar plan” lo deja como plan de la clínica.'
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

    case 'fila-demanda':
      return explicar('sup-demanda', c);

    case 'fila-tiempo':
      return {
        titulo: 'Tiempo solicitud → destino (min)', icono: 'time-outline',
        que: 'Los minutos por servicio que se usan en esa franja.',
        formula: 'MEDIDO: el promedio general en todas las franjas · POR HORA: el promedio de la franja (si tiene 5 o más servicios medidos) · MANUAL: el valor escrito',
        cuentaTitulo: conTitulo,
        cuenta: h ? [fr + ': ' + fmt(h.tiempo, 1) + ' min (' + fmt(h.tiempoMuestras, 0) + ' servicios medidos en la franja)'] : null,
        notas: ['Pasa el mouse por una celda para ver cuántos servicios se midieron en esa franja.', 'No tiene total: los minutos por servicio no se suman.']
      };

    case 'fila-minreq':
      return {
        titulo: 'Minutos requeridos', icono: 'calculator-outline',
        que: 'Los minutos de trabajo de camillero que pide la franja.',
        formula: 'solicitudes usadas × tiempo ÷ APP',
        cuentaTitulo: conTitulo,
        cuenta: h ? [fmt(h.demanda, 2) + ' × ' + fmt(h.tiempo, 1) + ' ÷ ' + fmt(app, 1) + ' = ' + fmt(h.minutosRequeridos, 0) + ' min'] : null,
        notas: [NOTA_TOTAL]
      };

    case 'fila-minpos':
      return explicar('sup-minutos', c);

    case 'fila-requeridos':
      return {
        titulo: '# Camilleros requeridos', icono: 'person-add-outline',
        que: 'Cuántas personas tendrían que estar trabajando toda esa hora para atender lo que llega. Puede tener decimales: 1,25 es una persona la hora completa y un cuarto de hora de otra.',
        formula: 'minutos requeridos ÷ minutos efectivos por hora',
        cuentaTitulo: conTitulo,
        cuenta: h ? [fmt(h.minutosRequeridos, 0) + ' ÷ ' + fmt(minHora, 0) + ' = ' + fmt(h.requeridos, 2) + ' camilleros'] : null,
        notas: ['El TOTAL DÍA son horas-camillero requeridas (tarjeta HORAS-CAMILLERO / DÍA), no personas.']
      };

    case 'fila-plan':
      return explicar('panel-turnos', c);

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
        titulo: 'Diferencia (actuales − requeridos)', icono: 'swap-vertical-outline',
        que: 'Si alcanza o no el personal en esa hora. En rojo: faltan. En verde: sobran.',
        formula: 'camilleros actuales (' + actualesTxt + ') − camilleros requeridos',
        cuentaTitulo: conTitulo,
        cuenta: h ? [fmt(h.actuales, 1) + ' − ' + fmt(h.requeridos, 2) + ' = ' + fmt(h.diferencia, 2)] : null,
        notas: ['El TOTAL DÍA es la suma con signo: lo que sobra en unas franjas se resta de lo que falta en otras. Para lo que de verdad falta mira “faltan” en HORAS-CAMILLERO / DÍA.']
      };

    case 'fila-faltan':
      return {
        titulo: 'Camilleros a sumar', icono: 'add-circle-outline',
        que: 'Personas enteras que habría que agregar en esa franja para cubrirla.',
        formula: 'redondeo hacia arriba de (requeridos − actuales); vacío si no falta nadie',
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
