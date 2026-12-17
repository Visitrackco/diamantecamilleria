import { Component, ElementRef, Input, ViewChild } from '@angular/core';

// Un paso del cálculo del indicador
interface Paso { titulo: string; desc: string; }

// Un filtro de la pantalla y qué hace realmente contra los datos
interface Filtro { nombre: string; campo: string; desc: string; }

// Una fórmula de la pantalla: qué número calcula, la expresión, cómo leerla y un ejemplo
interface Formula { nombre: string; expr: string; desc?: string; ej?: string; }

// Fórmulas agrupadas por la parte de la pantalla donde aparecen
interface GrupoFormulas { grupo: string; icono: string; items: Formula[]; }

// Ficha de ayuda de una pantalla del dashboard
interface Ficha {
  titulo: string;
  resumen: string;
  // Fracción a mostrar cuando el indicador es un porcentaje
  formula?: { num: string; den: string; res: string };
  // Expresión simple cuando el indicador es un conteo
  metrica?: { expr: string; desc: string };
  // Hito/tramo de la línea de tiempo que se resalta en el diagrama
  resalta: 'respuesta' | 'asignacion' | 'solicitud' | 'marcajes' | 'total';
  pasos: Paso[];
  // Cada número de la pantalla con su fórmula (solo las pantallas que lo necesitan)
  formulas?: GrupoFormulas[];
  formulasIntro?: string;
  filtros: Filtro[];
  notas: string[];
}

// Ayuda gráfica de cada pantalla del dashboard: qué mide el indicador, cómo se calcula
// paso a paso, qué hace cada filtro y con qué hay que tener cuidado al leerlo.
// Reemplaza el alert de texto que había antes.
@Component({
  selector: 'app-bi-ayuda',
  templateUrl: './ayuda.component.html',
  styleUrls: ['./ayuda.component.scss'],
})
export class AyudaComponent {

  // Clave de la pantalla: camilleria | camilleria2 | mapacalor | mapacumplimiento |
  //                       ayudas | nfc | cantidad
  @Input() pagina = 'camilleria';

  // Cifras de la regla de puntos extremos de la consulta que esta en pantalla
  // (lo que devuelve el backend en response.atipicos). Solo lo manda CAMILLERIA:
  // con esto la ayuda explica la regla con los numeros reales y no en abstracto.
  @Input() extremos: any = null;

  @ViewChild('secExtremos') secExtremos: ElementRef<HTMLElement>;

  abierto = false;

  // Filtros que comparten todas las pantallas (se reusan en las fichas)
  private static readonly F_FECHA: Filtro = {
    nombre: 'FECHA',
    campo: 'dateVisible',
    desc: 'Rango de días sobre la fecha de la solicitud. Se toma el día completo en hora de Bogotá.'
  };
  private static readonly F_PRIORIDAD: Filtro = {
    nombre: 'PRIORIDAD',
    campo: 'Motivo.Critico',
    desc: 'Crítico o no crítico. No es un campo de la solicitud: filtra por la marca del motivo.'
  };
  private static readonly F_UNIDAD: Filtro = {
    nombre: 'UNIDAD DEFINITIVA',
    campo: 'Destino.Grupo',
    desc: 'Adultos, Infantil, Alta complejidad o Medicina privada. Se decide por el grupo de la ubicación de DESTINO, no del origen.'
  };
  private static readonly F_ORIGEN: Filtro = {
    nombre: 'ORIGEN',
    campo: 'Origen',
    desc: 'Selección múltiple de ubicaciones de origen, con buscador. Sin selección entran todas.'
  };
  private static readonly F_DESTINO: Filtro = {
    nombre: 'DESTINO',
    campo: 'Destino',
    desc: 'Selección múltiple de ubicaciones de destino, con buscador. Si ya hay unidad definitiva seleccionada, se cruzan las dos condiciones.'
  };
  private static readonly F_MOTIVO: Filtro = {
    nombre: 'MOTIVO',
    campo: 'Motivo',
    desc: 'Un motivo puntual. Si además hay prioridad seleccionada, el motivo tiene que pertenecer a esa prioridad.'
  };
  private static readonly F_EXTREMOS: Filtro = {
    nombre: 'PUNTOS EXTREMOS',
    campo: 'respuestaMins',
    desc: 'Excluir aplica la regla |z| > 3 sobre el tiempo de respuesta (por defecto). Incluir todos muestra el resultado sin la fórmula, para comparar.'
  };
  private static readonly F_TIPO: Filtro = {
    nombre: 'TIPO',
    campo: 'isAdmin',
    desc: 'Camillería (isAdmin = 0), Administrativas (isAdmin = 1) o todas. Por defecto camillería.'
  };

  private static readonly N_DESNORM =
    'Los datos salen de la colección desnormalizada: lo que aún no haya pasado por ese proceso no aparece.';
  private static readonly N_ELIMINADAS =
    'Entran todos los estados menos las ELIMINADAS, así que hay solicitudes abiertas dentro del conteo.';
  private static readonly N_SIN_ORIGEN =
    'Una solicitud sin llegada a origen no se puede medir: cuenta en la cantidad, pero no entra en el porcentaje.';
  private static readonly N_ANS_CERO =
    'Los motivos con ANS en 0 no se miden, porque no hay tiempo contra el cual comparar.';
  private static readonly N_ATIPICOS =
    'Los servicios excluidos por tiempo atípico salen de la cantidad, de la tabla y de la tendencia; '
    + 'debajo de CANTIDAD DE SERVICIOS se indica cuántos fueron. El promedio y la desviación se calculan por motivo '
    + '(cada motivo con sus propios servicios), así que la fila de un motivo no cambia por filtrar PRIORIDAD u otros motivos; '
    + 'sí puede cambiar al mover el rango de fechas, la unidad o las ubicaciones.';

  private get fichas(): { [k: string]: Ficha } {
    const A = AyudaComponent;
    return {

      camilleria: {
        titulo: 'CAMILLERÍA',
        resumen: 'Qué porcentaje de las solicitudes se atendió dentro del tiempo prometido (el ANS del motivo).',
        formula: { num: 'Solicitudes a tiempo', den: 'Solicitudes medibles', res: '% cumplimiento' },
        resalta: 'respuesta',
        pasos: [
          {
            titulo: 'Se toman las solicitudes del rango',
            desc: 'Las de la zona, en el rango de fechas y con los filtros aplicados.'
          },
          {
            titulo: 'Se mide el tiempo de respuesta',
            desc: 'Minutos entre la fecha de la solicitud y la llegada del camillero al origen.'
          },
          {
            titulo: 'Se descartan los puntos extremos',
            desc: 'Con los tiempos de respuesta del rango se saca el promedio y la desviación estándar de CADA MOTIVO. '
              + 'Cada servicio se compara con los de su motivo: (tiempo de respuesta − promedio del motivo) ÷ desviación del motivo. '
              + 'Si el resultado es menor a −3 o mayor a 3, el servicio no se tiene en cuenta en ninguna cifra de esta pantalla.'
          },
          {
            titulo: 'Se compara contra el ANS del motivo',
            desc: 'Si la respuesta es menor o igual al ANS cuenta como a tiempo; si se pasa, cuenta como fuera de tiempo.'
          },
          {
            titulo: 'Se saca el porcentaje',
            desc: 'A tiempo sobre el total de medibles. La meta (90% por defecto) viene de la configuración de la zona.'
          },
          {
            titulo: 'Tiempos promedio por motivo (tablas de abajo)',
            desc: 'Promedio en minutos desde la llegada al origen hasta la llegada al destino, y desde la solicitud hasta la llegada al destino. '
              + 'No tienen meta, así que no hay % de cumplimiento. Usan los mismos servicios de la tabla de cumplimiento '
              + '(sus cantidades suman igual que A tiempo + Fuera de tiempo); uno que todavía no llega al destino no entra al promedio.'
          }
        ],
        filtros: [A.F_FECHA, A.F_PRIORIDAD, A.F_UNIDAD, A.F_ORIGEN, A.F_DESTINO, A.F_TIPO, A.F_EXTREMOS],
        notas: [A.N_ATIPICOS, A.N_SIN_ORIGEN, A.N_ANS_CERO, A.N_ELIMINADAS, A.N_DESNORM]
      },

      camilleria2: {
        titulo: 'CAMILLERÍA 2 · TURNOS',
        resumen: 'El mismo cumplimiento, pero partido en turno día y turno noche, más el tiempo que se demora en asignarse una solicitud.',
        formula: { num: 'A tiempo del turno', den: 'Medibles del turno', res: '% del turno' },
        resalta: 'asignacion',
        pasos: [
          {
            titulo: 'Cada solicitud se clasifica en un turno',
            desc: 'Por la hora de la solicitud, contra el horario de turno día configurado en la zona (6:00 a 18:00 por defecto). Lo que queda por fuera es noche.'
          },
          {
            titulo: 'Se calcula el cumplimiento de cada turno',
            desc: 'Igual que en la pantalla de camillería: respuesta contra ANS, dentro de cada turno por separado.'
          },
          {
            titulo: 'Se promedia el tiempo de asignación',
            desc: 'Segundos entre la solicitud y el momento en que se le asignó un camillero. Es lo que tarda la central en despachar, no lo que tarda el traslado.'
          }
        ],
        filtros: [
          A.F_FECHA,
          { nombre: 'TURNO', campo: 'hora de la solicitud', desc: 'Deja solo día o solo noche. Con "todos" se muestran los dos bloques.' },
          A.F_PRIORIDAD, A.F_UNIDAD, A.F_ORIGEN, A.F_DESTINO, A.F_MOTIVO, A.F_TIPO
        ],
        notas: [
          'El turno se decide por la hora de la SOLICITUD, no por la hora en que se asignó ni por el turno del camillero.',
          A.N_SIN_ORIGEN, A.N_DESNORM
        ]
      },

      mapacalor: {
        titulo: 'MAPA DE CALOR · CANTIDAD DE SERVICIOS',
        resumen: 'Cuántas solicitudes se pidieron en cada hora de cada día, para ver a qué horas se concentra la demanda.',
        metrica: { expr: 'celda = cantidad de solicitudes de esa hora en ese día', desc: 'Es un conteo simple de solicitudes.' },
        resalta: 'solicitud',
        pasos: [
          {
            titulo: 'Se agrupa por día y hora de la solicitud',
            desc: 'Las filas son las 24 horas y las columnas los días del rango.'
          },
          {
            titulo: 'Se cuenta cuántas solicitudes cayeron en cada celda',
            desc: 'La celda vacía significa que a esa hora no hubo solicitudes.'
          },
          {
            titulo: 'El color se escala contra la celda más alta',
            desc: 'La celda con más solicitudes queda al 100% de intensidad y el resto en proporción, por eso el color es relativo al rango que estés viendo.'
          }
        ],
        filtros: [A.F_FECHA, A.F_PRIORIDAD, A.F_UNIDAD, A.F_ORIGEN, A.F_DESTINO, A.F_MOTIVO, A.F_TIPO],
        notas: [
          'Acá el Total de la columna sí es la suma de las horas, porque son servicios. En CANTIDAD DE CAMILLEROS no lo es.',
          'Cambiar el rango cambia los colores aunque los números sean los mismos: la escala se recalcula.',
          A.N_ELIMINADAS, A.N_DESNORM
        ]
      },

      mapacumplimiento: {
        titulo: 'MAPA DE CUMPLIMIENTO',
        resumen: 'El porcentaje de cumplimiento hora por hora, para encontrar las franjas donde se incumple el ANS.',
        formula: { num: 'A tiempo de la celda', den: 'Medibles de la celda', res: '% de la celda' },
        resalta: 'respuesta',
        pasos: [
          {
            titulo: 'Se agrupa por día y hora de la solicitud',
            desc: 'Misma rejilla del mapa de calor: 24 horas por los días del rango.'
          },
          {
            titulo: 'En cada celda se cuenta a tiempo y fuera de tiempo',
            desc: 'Con la misma regla de siempre: respuesta contra el ANS del motivo.'
          },
          {
            titulo: 'La celda muestra el porcentaje, no la cantidad',
            desc: 'El Total de la columna es el cumplimiento del día completo, no el promedio de las celdas.'
          }
        ],
        filtros: [A.F_FECHA, A.F_PRIORIDAD, A.F_UNIDAD, A.F_ORIGEN, A.F_DESTINO, A.F_MOTIVO, A.F_TIPO],
        notas: [
          'Una celda con 100% puede tener una sola solicitud medida. Conviene leerla junto al mapa de calor para saber el volumen.',
          'Las celdas sin solicitudes medibles quedan vacías, que no es lo mismo que 0%.',
          A.N_SIN_ORIGEN, A.N_DESNORM
        ]
      },

      ayudas: {
        titulo: 'COMBINACIÓN DE UBICACIONES · CUMPLIMIENTO POR UBICACIÓN',
        resumen: 'Dónde se está incumpliendo: el mismo cumplimiento pero abierto por ubicación, en dos tablas, una por origen y otra por destino.',
        formula: { num: 'A tiempo de la ubicación', den: 'Medibles de la ubicación', res: '% de la ubicación' },
        resalta: 'respuesta',
        pasos: [
          {
            titulo: 'Se agrupan las solicitudes por ubicación',
            desc: 'Dos cortes independientes: uno por la ubicación de origen y otro por la de destino. La misma solicitud aparece en las dos tablas.'
          },
          {
            titulo: 'En cada ubicación se cuenta a tiempo y fuera de tiempo',
            desc: 'Con la regla del ANS del motivo, igual que las demás pantallas de cumplimiento.'
          },
          {
            titulo: 'Solo se listan las ubicaciones con algo que medir',
            desc: 'Si una ubicación no tiene ni una solicitud medible, no sale en la tabla.'
          }
        ],
        filtros: [
          A.F_FECHA,
          A.F_ORIGEN,
          A.F_DESTINO,
          A.F_UNIDAD, A.F_MOTIVO, A.F_TIPO
        ],
        notas: [
          'Las dos tablas no suman entre ellas: son la misma solicitud vista por su origen y por su destino.',
          A.N_SIN_ORIGEN, A.N_DESNORM
        ]
      },

      nfc: {
        titulo: 'USO DE NFC',
        resumen: 'Con qué tecnología se marcó la apertura y el cierre de cada solicitud, para ver cuánto se está usando el NFC frente a los demás medios.',
        formula: { num: 'Marcajes con esa tecnología', den: 'Total de solicitudes del filtro', res: '% de uso' },
        resalta: 'marcajes',
        pasos: [
          {
            titulo: 'Se lee la tecnología de cada marcaje',
            desc: 'Dos tablas separadas: la del marcaje de origen (apertura) y la del marcaje de destino (cierre).'
          },
          {
            titulo: 'Lo que no trae tecnología se agrupa aparte',
            desc: 'Cuando se marca desde los botones del tablero web el campo llega vacío, y esas solicitudes caen en SIN TECNOLOGÍA.'
          },
          {
            titulo: 'Se saca el porcentaje sobre el total del filtro',
            desc: 'Cada fila es qué tajada del total representa esa tecnología.'
          }
        ],
        filtros: [A.F_FECHA, A.F_PRIORIDAD, A.F_UNIDAD, A.F_ORIGEN, A.F_DESTINO, A.F_MOTIVO, A.F_TIPO],
        notas: [
          'SIN TECNOLOGÍA no es un error: son los marcajes hechos desde la web en lugar del móvil.',
          'Una solicitud sin marcar todavía también cae en SIN TECNOLOGÍA, así que en rangos con solicitudes abiertas esa fila se infla.',
          A.N_DESNORM
        ]
      },

      cantidad: {
        titulo: 'CANTIDAD DE CAMILLEROS',
        resumen: 'Cuántos camilleros distintos estuvieron recibiendo trabajo en cada hora, para comparar la operación real contra la demanda del mapa de calor.',
        metrica: {
          expr: 'celda = camilleros distintos (por id) con al menos una asignación en esa hora',
          desc: 'Es un conteo de personas, no de solicitudes: un camillero con ocho traslados en la hora suma uno.'
        },
        resalta: 'asignacion',
        pasos: [
          {
            titulo: 'Se toman las solicitudes que tuvieron camillero',
            desc: 'Las que nunca se asignaron no entran, porque no hay camillero que contar.'
          },
          {
            titulo: 'Cada asignación se ubica en su hora',
            desc: 'Por la fecha y hora en que se asignó el camillero, no por la fecha de la solicitud.'
          },
          {
            titulo: 'Se cuentan camilleros sin repetir',
            desc: 'En cada celda se junta el id de los camilleros y se cuenta el conjunto, así nadie se cuenta dos veces.'
          },
          {
            titulo: 'El total del día se vuelve a contar desde cero',
            desc: 'No se suman las horas: se juntan otra vez los ids de todo el día y se cuenta el conjunto.'
          }
        ],
        filtros: [
          { nombre: 'FECHA', campo: 'AssignedOn', desc: 'Rango sobre la fecha de ASIGNACIÓN, no sobre la de la solicitud, para que las columnas coincidan con lo que ves.' },
          { nombre: 'HORA', campo: 'hora de la asignación', desc: 'Selección múltiple. Recorta las filas y recalcula los totales por día solo con esas horas.' },
          A.F_PRIORIDAD, A.F_UNIDAD, A.F_ORIGEN, A.F_DESTINO, A.F_MOTIVO, A.F_TIPO
        ],
        notas: [
          'El Total de la columna NO es la suma de las horas: son personas, y la misma persona trabaja varias horas.',
          'El KPI de solicitudes asignadas sí cuenta solicitudes, no camilleros. Es el único número de la pantalla que se puede sumar.',
          'Un camillero conectado pero sin asignaciones en la hora no aparece: se cuenta trabajo asignado, no presencia.',
          A.N_DESNORM
        ]
      },

      suficiencia: {
        titulo: 'SUFICIENCIA DE CAMILLEROS',
        resumen: 'Cuántos camilleros hacen falta en cada hora del día para atender la demanda, comparado con los que hay. Es el Excel de suficiencia (hoja CENTRAL 1) calculado con la data real.',
        metrica: {
          expr: 'requeridos = solicitudes de la hora × tiempo solicitud→destino ÷ APP ÷ minutos posibles de la hora',
          desc: 'Ejemplo del Excel: 10 solicitudes × 25 min ÷ 1 ÷ 60 = 4,17 camilleros. La diferencia es actuales − requeridos: negativa = faltan.'
        },
        resalta: 'total',
        pasos: [
          {
            titulo: 'Se arman los días a analizar',
            desc: 'Los días del rango que pasan el filtro de días de la semana y de festivos de Colombia (Ley Emiliani: se calculan, incluidos los que dependen de la Semana Santa).'
          },
          {
            titulo: 'Se cuentan las solicitudes por hora',
            desc: 'En cada día analizado se cuentan las solicitudes por hora de la solicitud. El promedio se divide por TODOS los días analizados, también los que no tuvieron solicitudes en esa hora.'
          },
          {
            titulo: 'Se elige la demanda a cubrir',
            desc: 'Promedio (como el Excel), percentil 75, percentil 90 o el día más pesado. Con el promedio, la mitad de los días la demanda queda por encima; el P90 dimensiona para 9 de cada 10 días.'
          },
          {
            titulo: 'Se mide el tiempo de ejecución',
            desc: 'Minutos desde la solicitud hasta la llegada al destino, de los servicios que marcaron destino. Se descartan los extremos (|z| > 3) para que un destino marcado horas después no infle el promedio. Puede ser uno general, uno por hora o un valor manual.'
          },
          {
            titulo: 'Se calculan los camilleros requeridos',
            desc: 'Minutos requeridos (solicitudes × tiempo ÷ APP) divididos por los minutos que un camillero tiene en la hora (60, o menos si se descuentan descansos).'
          },
          {
            titulo: 'Se comparan con los actuales',
            desc: 'Los actuales salen del plan de turnos (cada turno suma sus camilleros en las horas que cubre) o de lo observado: el promedio por día de camilleros distintos con asignaciones en esa hora.'
          }
        ],
        formulasIntro: 'Cada número de la pantalla, con su fórmula. Los ejemplos siguen un mismo caso: 10 días analizados, una franja de 3 solicitudes promedio, 25 minutos por servicio, APP 1 y 60 minutos por hora.',
        formulas: [
          {
            grupo: 'Primero, las palabras',
            icono: 'book-outline',
            items: [
              {
                nombre: 'Franja',
                expr: 'una hora del día: de la hora en punto hasta el minuto 59 → 24 franjas (00-01 … 23-00)',
                desc: 'Cada columna de la tabla es una franja. La franja 07-08 reúne todo lo que pasa entre las 7:00 y las 7:59. Todo el cálculo se hace franja por franja, porque la demanda de las 7 de la mañana no es la de las 3 de la madrugada.',
                ej: 'Una solicitud hecha a las 7:42 cuenta en la franja 07-08.'
              },
              {
                nombre: 'Camilleros requeridos de una franja',
                expr: 'cuántas personas tendrían que estar trabajando toda esa hora para atender lo que llega',
                desc: 'Puede dar decimales: 1,25 quiere decir una persona la hora completa y una cuarta parte de la hora de otra.'
              },
              {
                nombre: 'Hora-camillero',
                expr: '1 camillero trabajando 1 hora = 1 hora-camillero',
                desc: 'Sirve para sumar el día completo: 2 camilleros en 07-08 y 3 en 08-09 son 5 horas-camillero. No son 5 personas.',
                ej: 'Un turno de 12 horas con 1 camillero aporta 12 horas-camillero al día.'
              },
              {
                nombre: 'Demanda usada',
                expr: 'el número de solicitudes por franja con el que se dimensiona (promedio, P75, P90 o día más pesado)',
                desc: 'Se elige en SUPUESTOS → SOLICITUDES POR HORA. Con el promedio, la mitad de los días se queda corto; con el P90, solo 1 de cada 10.'
              }
            ]
          },
          {
            grupo: 'Demanda: solicitudes por hora',
            icono: 'people-outline',
            items: [
              {
                nombre: 'Días analizados',
                expr: 'días del rango que pasan DÍAS DE LA SEMANA y FESTIVOS',
                desc: 'Es el divisor de todos los promedios (N). Un día analizado sin solicitudes en una franja cuenta como 0 en esa franja.',
                ej: 'Rango de 14 días sin domingos ni festivos → 10 días analizados.'
              },
              {
                nombre: '# Solicitudes x hora (promedio)',
                expr: 'solicitudes de la franja en los días analizados ÷ días analizados',
                desc: 'La franja sale de la hora de la solicitud (hora de Bogotá).',
                ej: '30 solicitudes entre las 07:00 y las 07:59 en 10 días → 30 ÷ 10 = 3,0.'
              },
              {
                nombre: 'Percentil 75 y percentil 90',
                expr: 'posición = (días analizados − 1) × 0,75 (o 0,90) → se interpola entre los dos valores vecinos',
                desc: 'Se ordenan de menor a mayor las solicitudes de la franja en cada día (con los ceros) y se toma el valor en esa posición. Es la función PERCENTIL.INC de Excel.',
                ej: '10 días, P90: posición (10 − 1) × 0,9 = 8,1 → valor 9.º + 0,1 × (valor 10.º − valor 9.º).'
              },
              {
                nombre: 'Día más pesado',
                expr: 'máximo de solicitudes que tuvo la franja en un solo día',
                ej: 'Si el día con más solicitudes de 07-08 tuvo 7, la demanda usada es 7.'
              }
            ]
          },
          {
            grupo: 'Tiempo de ejecución',
            icono: 'time-outline',
            items: [
              {
                nombre: 'Tiempo solicitud → destino',
                expr: 'promedio de (llegada a destino − hora de la solicitud), en minutos',
                desc: 'Solo entran los servicios que marcaron llegada a destino y con tiempo de 0 minutos o más. “General”: un único promedio para todas las franjas. “Por hora”: el promedio de cada franja, si tiene 5 o más servicios medidos; si tiene menos, usa el general. “Manual”: el valor escrito.',
                ej: 'Tres servicios de 20, 25 y 30 min → (20 + 25 + 30) ÷ 3 = 25 min.'
              },
              {
                nombre: 'Puntos extremos del tiempo',
                expr: 'z = (tiempo − promedio) ÷ desviación estándar  →  si z < −3 o z > 3, el servicio no se usa',
                desc: 'Los límites aceptados van de promedio − 3 × desviación a promedio + 3 × desviación. Aquí se calculan con todos los servicios medidos juntos (no por motivo). Solo afectan el tiempo: las solicitudes se cuentan todas.',
                ej: 'Promedio 25 min y desviación 10 → límite superior 25 + 3 × 10 = 55 min; un servicio de 180 min (z = 15,5) queda fuera.'
              }
            ]
          },
          {
            grupo: 'Camilleros requeridos',
            icono: 'calculator-outline',
            items: [
              {
                nombre: 'Minutos requeridos',
                expr: 'solicitudes usadas × tiempo ÷ APP',
                desc: 'Minutos de trabajo que pide la franja. APP divide ese trabajo (1 por defecto, como en el Excel).',
                ej: '3 × 25 ÷ 1 = 75 minutos.'
              },
              {
                nombre: '# Camilleros requeridos',
                expr: 'minutos requeridos ÷ minutos posibles por hora',
                desc: 'Minutos posibles = MINUTOS EFECTIVOS POR HORA (60, o menos si se descuentan descansos y tiempos muertos).',
                ej: '75 ÷ 60 = 1,25 camilleros. Con 50 minutos efectivos: 75 ÷ 50 = 1,5.'
              }
            ]
          },
          {
            grupo: 'Camilleros actuales',
            icono: 'person-outline',
            items: [
              {
                nombre: '# Camilleros plan de turnos',
                expr: 'suma de los camilleros de cada turno que cubre la franja',
                desc: 'Un turno cubre desde su hora de inicio hasta antes de su hora de fin: 7-19 cubre las franjas 07-08 a 18-19. Si el fin es menor o igual al inicio, pasa la medianoche (19-7 cubre 19-20 a 06-07).',
                ej: 'Turno 7-19 con 1 camillero y turno 7-13 con 1 → la franja 07-08 tiene 2; la 14-15 tiene 1.'
              },
              {
                nombre: '# Camilleros observados',
                expr: 'Σ (camilleros distintos con asignaciones en la franja, cada día) ÷ días analizados',
                desc: 'La franja sale de la hora en que se asignó la solicitud. Cuenta trabajo asignado, no presencia.',
                ej: '10 días con 2, 1, 2, 2, 1, 2, 2, 1, 2, 2 camilleros → 17 ÷ 10 = 1,7.'
              }
            ]
          },
          {
            grupo: 'Resultado por franja',
            icono: 'swap-vertical-outline',
            items: [
              {
                nombre: 'Diferencia (actuales − requeridos)',
                expr: 'camilleros actuales − camilleros requeridos',
                desc: 'Negativa (en rojo) = faltan camilleros; positiva = sobran. Actuales es el plan o lo observado, según CAMILLEROS ACTUALES.',
                ej: 'Plan de 1 camillero: 1 − 1,25 = −0,25.'
              },
              {
                nombre: 'Camilleros a sumar',
                expr: 'redondeo hacia arriba de (requeridos − actuales); 0 si no falta nadie',
                desc: 'Personas enteras que habría que agregar en la franja para cubrirla.',
                ej: 'Faltan 0,25 → hay que sumar 1. Faltan 1,2 → hay que sumar 2.'
              }
            ]
          },
          {
            grupo: 'Indicadores de arriba (KPI)',
            icono: 'stats-chart-outline',
            items: [
              {
                nombre: 'Días analizados',
                expr: 'días del rango que pasan los filtros DÍAS DE LA SEMANA y FESTIVOS',
                desc: 'Debajo: cuántos días tiene el rango completo y cuántos de sus festivos quedaron dentro.',
                ej: 'Del 1 al 31 de marzo sin domingos → 26 de 31 días; si un festivo cae lunes y se excluyen festivos → 25.'
              },
              {
                nombre: 'Solicitudes promedio / día',
                expr: 'suma de las 24 franjas de # solicitudes x hora (promedio)',
                desc: 'Debajo: el total de solicitudes del rango y la proyección mensual = solicitudes promedio / día × 30.',
                ej: '40 solicitudes promedio al día → 40 × 30 = 1.200 al mes.'
              },
              {
                nombre: 'Tiempo solicitud → destino',
                expr: 'el tiempo general (sin puntos extremos), o el manual',
                desc: 'Debajo: cuántos servicios se midieron y cuántos extremos se dejaron fuera.'
              },
              {
                nombre: 'Pico de requeridos',
                expr: 'la franja con el mayor # camilleros requeridos',
                ej: 'Si 09-10 pide 3,4 y ninguna otra pide más, el pico es 3,4 en la franja 09-10.'
              },
              {
                nombre: 'Horas-camillero / día',
                expr: 'disponibles = Σ actuales de las 24 franjas  ·  requeridas = Σ requeridos de las 24 franjas',
                desc: 'Un camillero durante una hora es una hora-camillero. “Faltan” suma solo lo que falta en cada franja con déficit: lo que sobra en otra franja no lo compensa, porque la misma persona no puede estar a las 9 y a las 3 a la vez.',
                ej: 'Franja A faltan 0,5 y franja B sobran 2 → faltan 0,5 (no −1,5).'
              },
              {
                nombre: 'Franjas con déficit',
                expr: 'número de franjas con diferencia menor a 0 (de 24)',
                desc: 'Debajo: el mayor número de camilleros a sumar en una sola franja.'
              }
            ]
          },
          {
            grupo: 'Servicios por mes',
            icono: 'calendar-outline',
            items: [
              {
                nombre: 'Promedio / día del mes',
                expr: 'servicios del mes ÷ días analizados de ese mes',
                ej: '620 servicios en 20 días analizados → 31,0 por día.'
              },
              {
                nombre: 'Promedio mensual',
                expr: 'suma de los servicios de cada mes ÷ número de meses',
                desc: 'Un mes con pocos días analizados (o incompleto) baja este promedio.'
              }
            ]
          }
        ],
        filtros: [
          { nombre: 'FECHA', campo: 'dateVisible', desc: 'Rango de días completos (hora de Bogotá) sobre la fecha de la solicitud.' },
          { nombre: 'DÍAS DE LA SEMANA', campo: 'día de la solicitud', desc: 'Solo entran los días marcados. Ej.: todo el mes menos domingos y lunes, o solo domingos.' },
          { nombre: 'FESTIVOS', campo: 'calendario de Colombia', desc: 'Incluir (se tratan como cualquier día), excluir, o solo festivos. Se combina con los días de la semana: "solo festivos" con lunes marcado = solo los lunes festivos.' },
          { nombre: 'MOTIVOS', campo: 'Motivo', desc: 'Selección múltiple, para analizar un equipo que atiende solo ciertos motivos. Sin selección entran todos.' },
          A.F_ORIGEN, A.F_DESTINO, A.F_TIPO
        ],
        notas: [
          'El Excel original usa el promedio de solicitudes y un tiempo fijo de 25 minutos; aquí los dos salen de la data, y se pueden volver a fijar a mano en SUPUESTOS para comparar.',
          'Si el rango incluye hoy, sus horas que aún no pasan cuentan como cero y bajan los promedios.',
          'Lo observado cuenta camilleros con trabajo asignado en la hora, no presencia: un camillero conectado sin asignaciones no aparece.',
          'El plan de turnos se puede editar sin guardar para simular; "Guardar plan" lo deja como plan de la clínica.',
          'Los totales del día de requeridos y actuales son horas-camillero: la suma de camilleros de cada franja.',
          A.N_DESNORM
        ]
      }

    };
  }

  get doc(): Ficha {
    const f = this.fichas;
    return f[this.pagina] || f['camilleria'];
  }

  // ¿Este tramo/hito de la línea de tiempo es el que mide la pantalla?
  resalta(clave: string): boolean {
    return this.doc.resalta === clave;
  }

  // Hitos encendidos en el diagrama según lo que mida la pantalla
  private en(claves: string[]): boolean {
    return claves.indexOf(this.doc.resalta) >= 0;
  }
  get onSolicitud(): boolean { return this.en(['respuesta', 'asignacion', 'solicitud', 'total']); }
  get onAsignado(): boolean { return this.en(['asignacion']); }
  get onOrigen(): boolean { return this.en(['respuesta', 'marcajes', 'total']); }
  get onDestino(): boolean { return this.en(['marcajes', 'total']); }

  abrir() { this.abierto = true; }
  cerrar() { this.abierto = false; }

  // Abre la ayuda directamente en la explicacion de los puntos extremos (lo llama
  // el interrogante que esta al lado del slicer).
  abrirExtremos() {
    this.abierto = true;
    setTimeout(() => {
      if (this.secExtremos) this.secExtremos.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  // ---- Explicacion de los puntos extremos con los numeros de la consulta ----

  // Solo la pantalla de camilleria descarta puntos extremos.
  get tieneExtremos(): boolean {
    return this.pagina === 'camilleria';
  }

  // Hay cifras reales que mostrar (la regla esta encendida y hubo datos suficientes).
  get hayCifras(): boolean {
    return !!(this.extremos && this.extremos.activo !== false && this.extremos.desviacion != null);
  }

  // Un servicio corriente (promedio + 1 desviacion): z = 1, se tiene en cuenta.
  get ejemploOk(): { mins: number; z: number } {
    if (!this.hayCifras) return null;
    const mins = Math.round(this.extremos.promedio + this.extremos.desviacion);
    return { mins, z: this.z(mins) };
  }

  // Un servicio extremo (justo por encima del limite): z > 3, se descarta.
  get ejemploFuera(): { mins: number; z: number } {
    if (!this.hayCifras) return null;
    const mins = Math.round(this.extremos.limiteSup + this.extremos.desviacion);
    return { mins, z: this.z(mins) };
  }

  private z(mins: number): number {
    return Math.round(((mins - this.extremos.promedio) / this.extremos.desviacion) * 10) / 10;
  }
}
