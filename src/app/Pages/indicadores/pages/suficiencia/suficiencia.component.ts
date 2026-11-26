import { Component, OnInit, Input, OnChanges, SimpleChanges } from '@angular/core';
import { ApiService } from 'src/app/Services/api.service';
import { StorageWebService } from 'src/app/Services/storage.service';
import { ToastService } from 'src/app/Services/toast.service';
import * as moment from 'moment-timezone';
import * as XLSX from 'xlsx';
import { DashboardFiltrosService } from '../../dashboard-filtros.service';
import { CompartirService } from '../../compartir.service';

// Un turno del plan (las filas "CAMILLERO 7-19 (12)" del Excel de suficiencia).
// Inicio/Fin son horas enteras; Fin <= Inicio = turno que pasa la medianoche.
interface Turno { Nombre: string; Inicio: number; Fin: number; Cantidad: number; }

// SUFICIENCIA DE CAMILLEROS: recrea la hoja CENTRAL 1 del Excel "Suficiencia
// Camilleria" con la data real. Por franja horaria: solicitudes promedio, tiempo de
// ejecución (solicitud → destino), minutos requeridos, camilleros requeridos, los que
// hay (plan de turnos u observados) y la diferencia.
//
// El filtro es por DÍAS: rango + días de la semana + festivos de Colombia, y los
// promedios se dividen por los días que pasan el filtro.
@Component({
  selector: 'app-bi-suficiencia',
  templateUrl: './suficiencia.component.html',
  styleUrls: ['../cantidad/cantidad.component.scss', './suficiencia.component.scss'],
})
export class SuficienciaComponent implements OnInit, OnChanges {

  loading = false;

  @Input() modoPublico = false;
  @Input() datosPublicos: any = null;

  // ---- Filtros de días ----
  desde: Date = null;
  hasta: Date = null;
  diasSemana: number[] = [0, 1, 2, 3, 4, 5, 6];
  festivos = 'incluir';       // incluir | excluir | solo
  tipo = 'camilleria';
  motivosSel: string[] = [];
  motivoSearch = '';
  origenes: string[] = [];
  destinos: string[] = [];

  // Lunes primero, como se lee una semana de turnos.
  diasOpts = [
    { v: 1, l: 'LUN' }, { v: 2, l: 'MAR' }, { v: 3, l: 'MIÉ' }, { v: 4, l: 'JUE' },
    { v: 5, l: 'VIE' }, { v: 6, l: 'SÁB' }, { v: 0, l: 'DOM' }
  ];
  festivosOpts = [
    { v: 'incluir', l: 'INCLUIR FESTIVOS' },
    { v: 'excluir', l: 'EXCLUIR FESTIVOS' },
    { v: 'solo', l: 'SOLO FESTIVOS' }
  ];
  tipoOpts = [
    { v: 'camilleria', l: 'CAMILLERÍA' },
    { v: 'admin', l: 'ADMINISTRATIVAS' },
    { v: 'todos', l: 'TODOS' }
  ];
  motivos: any[] = [];

  // ---- Supuestos del cálculo (las celdas fijas del Excel) ----
  demanda = 'promedio';       // promedio | p75 | p90 | maximo
  tiempoModo = 'global';      // global | hora | manual
  tiempoManual = 25;          // B10 del Excel
  minutosHora = 60;           // fila 8 del Excel
  app = 1;                    // fila 11 del Excel
  fuente = '';                // '' = automático (plan si hay turnos) | plan | observado
  extremos = 'excluir';

  demandaOpts = [
    { v: 'promedio', l: 'PROMEDIO (como el Excel)' },
    { v: 'p75', l: 'PERCENTIL 75' },
    { v: 'p90', l: 'PERCENTIL 90' },
    { v: 'maximo', l: 'DÍA MÁS PESADO' }
  ];
  tiempoOpts = [
    { v: 'global', l: 'MEDIDO (promedio general)' },
    { v: 'hora', l: 'MEDIDO POR HORA' },
    { v: 'manual', l: 'MANUAL' }
  ];
  fuenteOpts = [
    { v: 'plan', l: 'PLAN DE TURNOS' },
    { v: 'observado', l: 'OBSERVADO EN LA DATA' }
  ];
  extremosOpts = [
    { v: 'excluir', l: 'EXCLUIR (|z| > 3)' },
    { v: 'incluir', l: 'INCLUIR TODOS' }
  ];

  // ---- Plan de turnos ----
  turnos: Turno[] = [];
  private turnosGuardados = '[]';
  turnosListos = false;
  guardandoTurnos = false;
  horas24 = Array.from({ length: 24 }, (_, i) => i);

  // ---- Datos ----
  horas: any[] = [];
  resumen: any = null;
  extremosInfo: any = null;
  meses: any[] = [];
  promedioMensual = 0;
  dias: any[] = [];
  parametros: any = null;
  chart: any = null;

  private tRecarga: any = null;

  constructor(
    private api: ApiService,
    private stg: StorageWebService,
    private toast: ToastService,
    private filtros: DashboardFiltrosService,
    private compartirSvc: CompartirService
  ) { }

  async ngOnInit() {
    if (this.modoPublico) {
      if (this.datosPublicos) this.aplicarDatos(this.datosPublicos);
      return;
    }

    this.desde = this.filtros.desde;
    this.hasta = this.filtros.hasta;
    // Un solo día no alcanza para promediar: si el rango compartido sigue en el
    // default (hoy), la pantalla arranca con el mes en curso.
    if (moment(this.desde).isSame(this.hasta, 'day') && moment(this.desde).isSame(moment(), 'day')) {
      this.desde = moment().startOf('month').toDate();
    }
    this.diasSemana = [...this.filtros.diasSemana];
    this.festivos = this.filtros.festivos;
    this.tipo = this.filtros.tipo;
    this.origenes = this.filtros.origenes;
    this.destinos = this.filtros.destinos;
    this.extremos = this.filtros.extremos;

    this.cargarMotivos();
    await this.cargarTurnos();
    this.cargar();
  }

  ngOnChanges(ch: SimpleChanges) {
    if (this.modoPublico && ch['datosPublicos'] && !ch['datosPublicos'].firstChange && this.datosPublicos) {
      this.aplicarDatos(this.datosPublicos);
    }
  }

  aplicarDatos(r: any) {
    this.horas = r.horas || [];
    this.resumen = r.resumen || null;
    this.extremosInfo = r.extremos || null;
    this.meses = r.meses || [];
    this.promedioMensual = r.promedioMensual || 0;
    this.dias = r.dias || [];
    this.parametros = r.parametros || null;
    if (this.modoPublico) this.turnos = r.turnos || [];
    this.buildChart();
  }

  // ---------------- Filtros ----------------

  diaOn(v: number): boolean {
    return this.diasSemana.indexOf(v) >= 0;
  }

  toggleDia(v: number) {
    const i = this.diasSemana.indexOf(v);
    if (i >= 0) this.diasSemana.splice(i, 1);
    else this.diasSemana.push(v);
    this.recargarPronto();
  }

  // Atajos de la semana
  setSemana(dias: number[]) {
    this.diasSemana = [...dias];
    this.recargarPronto();
  }

  setFestivos(v: string) { this.festivos = v; this.cargar(); }
  setTipo(v: string) { this.tipo = v; this.cargar(); }
  setOrigenes(v: string[]) { this.origenes = v; this.cargar(); }
  setDestinos(v: string[]) { this.destinos = v; this.cargar(); }
  setMotivos(v: string[]) { this.motivosSel = v || []; this.cargar(); }

  motivosFiltrados(): any[] {
    const t = (this.motivoSearch || '').trim().toLowerCase();
    if (!t) return this.motivos;
    return this.motivos.filter((m) => (m.Name || '').toLowerCase().includes(t) || this.motivosSel.includes(m._id));
  }

  get diasLabel(): string {
    const n = this.diasSemana.length;
    if (n === 7) return 'Todos los días';
    if (!n) return 'Ningún día';
    return this.diasOpts.filter((d) => this.diaOn(d.v)).map((d) => d.l).join(' · ');
  }

  // Hoy todavía no termina: si entra en el rango, sus horas futuras bajan los promedios.
  get incluyeHoy(): boolean {
    return !!this.hasta && moment(this.hasta).isSameOrAfter(moment(), 'day');
  }

  // ---------------- Supuestos ----------------

  setDemanda(v: string) { this.demanda = v; this.cargar(); }
  setTiempoModo(v: string) { this.tiempoModo = v; this.cargar(); }
  setFuente(v: string) { this.fuente = v; this.cargar(); }
  setExtremos(v: string) { this.extremos = v; this.cargar(); }
  cambioNumero() { this.recargarPronto(); }

  // Fuente efectiva (la que usó el backend)
  get fuenteActual(): string {
    return this.parametros ? this.parametros.fuente : (this.fuente || (this.turnos.length ? 'plan' : 'observado'));
  }

  // ---------------- Plan de turnos ----------------

  async cargarTurnos() {
    const login = await this.stg.getLogin();
    if (!login) return;
    const rs: any = await this.api.apiGet('configuracion?WorkZoneID=' + login[0].WorkZone, login[0].token);
    const lista = rs && rs.status && rs.response && Array.isArray(rs.response.TurnosSuficiencia)
      ? rs.response.TurnosSuficiencia : [];
    this.turnos = lista.map((t: any) => ({ Nombre: t.Nombre || '', Inicio: t.Inicio, Fin: t.Fin, Cantidad: t.Cantidad }));
    this.turnosGuardados = JSON.stringify(this.turnos);
    this.turnosListos = true;
  }

  get turnosCambiados(): boolean {
    return JSON.stringify(this.turnos) !== this.turnosGuardados;
  }

  duracion(t: Turno): number {
    if (t.Inicio === t.Fin) return 24;
    return t.Fin > t.Inicio ? t.Fin - t.Inicio : 24 - t.Inicio + t.Fin;
  }

  agregarTurno() {
    this.turnos.push({ Nombre: '', Inicio: 7, Fin: 19, Cantidad: 1 });
    this.recargarPronto();
  }

  quitarTurno(i: number) {
    this.turnos.splice(i, 1);
    this.recargarPronto();
  }

  cambioTurno() {
    this.recargarPronto();
  }

  descartarTurnos() {
    this.turnos = JSON.parse(this.turnosGuardados);
    this.cargar();
  }

  async guardarTurnos() {
    const login = await this.stg.getLogin();
    if (!login) return;
    this.guardandoTurnos = true;
    const rs: any = await this.api.apiPost('configuracion', {
      token: login[0].token,
      WorkZoneID: login[0].WorkZone,
      TurnosSuficiencia: this.turnos
    });
    this.guardandoTurnos = false;
    if (!rs || !rs.status) {
      this.toast.MsgError(rs && rs.err ? rs.err : 'No se pudo guardar el plan de turnos');
      return;
    }
    this.turnosGuardados = JSON.stringify(this.turnos);
    this.toast.MsgOK('Plan de turnos guardado');
  }

  // ---------------- Consulta ----------------

  private fmtFecha(d: Date, fin: boolean): string {
    if (!d) return '';
    const dia = moment(d).format('YYYY-MM-DD');
    return moment.tz(dia + (fin ? ' 23:59:59' : ' 00:00:00'), 'America/Bogota').utc().format('YYYY-MM-DD HH:mm:ss');
  }

  private guardarFiltros() {
    this.filtros.desde = this.desde;
    this.filtros.hasta = this.hasta;
    this.filtros.diasSemana = [...this.diasSemana];
    this.filtros.festivos = this.festivos;
    this.filtros.tipo = this.tipo;
    this.filtros.origenes = this.origenes;
    this.filtros.destinos = this.destinos;
    this.filtros.extremos = this.extremos;
  }

  filtrosActuales(): any {
    const f: any = {
      Desde: this.fmtFecha(this.desde, false),
      Hasta: this.fmtFecha(this.hasta, true),
      Tipo: this.tipo,
      Dias: [...this.diasSemana],
      Festivos: this.festivos,
      Demanda: this.demanda,
      TiempoModo: this.tiempoModo,
      TiempoManual: this.tiempoManual,
      MinutosHora: this.minutosHora,
      App: this.app,
      Extremos: this.extremos,
      // El plan que está en pantalla, guardado o no: así se puede simular.
      Turnos: this.turnos
    };
    if (this.fuente) f.Fuente = this.fuente;
    if (this.motivosSel.length) f.Motivos = [...this.motivosSel];
    if (this.origenes.length) f.Origenes = this.origenes;
    if (this.destinos.length) f.Destinos = this.destinos;
    return f;
  }

  // Agrupa cambios seguidos (casillas de días, números, turnos) en una sola consulta.
  private recargarPronto() {
    if (this.tRecarga) clearTimeout(this.tRecarga);
    this.tRecarga = setTimeout(() => this.cargar(), 600);
  }

  async cargar() {
    if (this.tRecarga) { clearTimeout(this.tRecarga); this.tRecarga = null; }
    this.guardarFiltros();
    const login = await this.stg.getLogin();
    if (!login) return;

    if (!this.diasSemana.length) {
      this.toast.MsgError('Selecciona al menos un día de la semana');
      return;
    }

    this.loading = true;
    try {
      const rs: any = await this.api.apiPost('dashboard/suficiencia', {
        token: login[0].token,
        WorkZoneID: login[0].WorkZone,
        Format: 'America/Bogota',
        ...this.filtrosActuales()
      });
      this.loading = false;

      if (!rs || !rs.status) {
        this.toast.MsgError(rs && rs.err ? rs.err : 'No se pudo cargar el reporte');
        return;
      }
      this.aplicarDatos(rs.response);
    } catch (e) {
      this.loading = false;
      this.toast.MsgError('Error al cargar el reporte');
    }
  }

  async cargarMotivos() {
    const login = await this.stg.getLogin();
    if (!login) return;
    const rs: any = await this.api.apiGet('motivos?WorkZoneID=' + login[0].WorkZone, login[0].token);
    if (rs && rs.status) this.motivos = rs.response || [];
  }

  aplicar() { this.cargar(); }
  recargar() { this.cargar(); }

  limpiar() {
    this.filtros.reset();
    this.desde = moment().startOf('month').toDate();
    this.hasta = moment().startOf('day').toDate();
    this.diasSemana = [...this.filtros.diasSemana];
    this.festivos = this.filtros.festivos;
    this.tipo = this.filtros.tipo;
    this.origenes = this.filtros.origenes;
    this.destinos = this.filtros.destinos;
    this.extremos = this.filtros.extremos;
    this.motivosSel = [];
    this.demanda = 'promedio';
    this.tiempoModo = 'global';
    this.tiempoManual = 25;
    this.minutosHora = 60;
    this.app = 1;
    this.fuente = '';
    this.cargar();
  }

  compartir() {
    this.compartirSvc.compartir('suficiencia', this.filtrosActuales());
  }

  // ---------------- Lectura de la tabla ----------------

  get demandaLabel(): string {
    const d = this.parametros ? this.parametros.demanda : this.demanda;
    return ({ promedio: 'PROMEDIO', p75: 'PERCENTIL 75', p90: 'PERCENTIL 90', maximo: 'DÍA MÁS PESADO' } as any)[d] || 'PROMEDIO';
  }

  get usaPromedio(): boolean {
    return !this.parametros || this.parametros.demanda === 'promedio';
  }

  // Suma de una fila de la tabla. `campo` es la ruta dentro de cada franja
  // ('requeridos', 'solicitudes.promedio', ...).
  total(campo: string): number {
    const ruta = campo.split('.');
    const valor = (x: any) => ruta.reduce((o, k) => (o == null ? null : o[k]), x);
    return Math.round(this.horas.reduce((a, x) => a + (Number(valor(x)) || 0), 0) * 100) / 100;
  }

  // Diferencia: rojo si faltan camilleros, verde si sobran.
  claseDif(v: number): string {
    if (v == null) return '';
    if (v < -0.005) return 'neg';
    if (v > 0.005) return 'pos';
    return '';
  }

  diasDelMes(mes: string): any[] {
    return this.dias.filter((d) => d.fecha.substring(0, 7) === mes);
  }

  get mesesDias(): string[] {
    return Array.from(new Set(this.dias.map((d) => d.fecha.substring(0, 7))));
  }

  nombreMes(mes: string): string {
    return moment(mes + '-01').locale('es').format('MMMM YYYY');
  }

  diaNum(fecha: string): string {
    return String(parseInt(fecha.substring(8, 10), 10));
  }

  tituloDia(d: any): string {
    return d.diaSemana + ' ' + d.fecha + (d.festivo ? ' · Festivo: ' + d.festivo : '') + (d.incluido ? '' : ' · excluido');
  }

  // ---------------- Gráfica (la del Excel: actuales vs requeridos) ----------------

  buildChart() {
    const cats = this.horas.map((h) => h.label);
    const fuente = this.fuenteActual;
    const series: any[] = [
      { name: 'Requeridos', type: 'line', data: this.horas.map((h) => h.requeridos) },
      { name: fuente === 'plan' ? 'Actuales (plan de turnos)' : 'Actuales (observados)', type: 'line', data: this.horas.map((h) => h.actuales) }
    ];
    // Con el plan como fuente, lo observado queda como referencia punteada.
    if (fuente === 'plan') {
      series.push({ name: 'Observados en la data', type: 'line', data: this.horas.map((h) => h.observado) });
    }

    this.chart = {
      series,
      chart: { type: 'line', height: 340, width: '100%', toolbar: { show: false }, zoom: { enabled: false } },
      colors: ['#dc2626', '#2563eb', '#94a3b8'],
      stroke: { curve: 'smooth', width: [3, 3, 2], dashArray: [0, 0, 6] },
      markers: { size: 3 },
      dataLabels: { enabled: false },
      xaxis: { categories: cats, labels: { rotate: -45, style: { fontSize: '11px' } } },
      yaxis: {
        min: 0,
        labels: { style: { fontSize: '12px' }, formatter: (v: number) => (v == null ? '' : (Math.round(v * 10) / 10).toString()) },
        title: { text: 'Camilleros' }
      },
      tooltip: { shared: true, y: { formatter: (v: number) => (v == null ? '—' : (Math.round(v * 100) / 100) + ' camilleros') } },
      legend: { position: 'top' },
      grid: { borderColor: '#eef0f3' }
    };
  }

  // ---------------- Excel ----------------

  descargar() {
    if (!this.horas.length) {
      this.toast.MsgError('No hay datos para exportar');
      return;
    }
    const wb = XLSX.utils.book_new();

    const filas = this.horas.map((h) => ({
      'Franja': h.label,
      'Solicitudes (total en el rango)': h.solicitudes.total,
      'Solicitudes promedio': h.solicitudes.promedio,
      'Solicitudes P75': h.solicitudes.p75,
      'Solicitudes P90': h.solicitudes.p90,
      'Solicitudes máximo': h.solicitudes.maximo,
      ['Demanda usada (' + this.demandaLabel + ')']: h.demanda,
      'Tiempo solicitud→destino (min)': h.tiempo,
      'Servicios medidos en la hora': h.tiempoMuestras,
      'Minutos requeridos': h.minutosRequeridos,
      'Minutos posibles': h.minutosPosibles,
      'Camilleros requeridos': h.requeridos,
      'Camilleros plan de turnos': h.plan,
      'Camilleros observados': h.observado,
      'Camilleros actuales (usados)': h.actuales,
      'Diferencia (actuales - requeridos)': h.diferencia,
      'Camilleros a sumar': h.faltan
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Suficiencia');

    const r = this.resumen || {};
    const p = this.parametros || {};
    const supuestos = [
      { Concepto: 'Desde', Valor: moment(this.desde).format('YYYY-MM-DD') },
      { Concepto: 'Hasta', Valor: moment(this.hasta).format('YYYY-MM-DD') },
      { Concepto: 'Días de la semana', Valor: this.diasLabel },
      { Concepto: 'Festivos', Valor: this.festivos },
      { Concepto: 'Días del rango', Valor: r.diasRango },
      { Concepto: 'Días analizados', Valor: r.diasIncluidos },
      { Concepto: 'Servicios en los días analizados', Valor: r.totalServicios },
      { Concepto: 'Solicitudes promedio por día', Valor: r.solicitudesDia },
      { Concepto: 'Proyección mensual (x30)', Valor: r.proyeccionMensual },
      { Concepto: 'Demanda usada', Valor: this.demandaLabel },
      { Concepto: 'Tiempo', Valor: p.tiempoModo },
      { Concepto: 'Tiempo promedio usado (min)', Valor: r.tiempoPromedio },
      { Concepto: 'Minutos efectivos por hora', Valor: p.minutosHora },
      { Concepto: 'APP', Valor: p.app },
      { Concepto: 'Camilleros actuales', Valor: p.fuente },
      { Concepto: 'Horas-camillero requeridas / día', Valor: r.horasCamilleroRequeridas },
      { Concepto: 'Horas-camillero disponibles / día', Valor: r.horasCamilleroDisponibles },
      { Concepto: 'Horas-camillero faltantes / día', Valor: r.horasCamilleroFaltantes }
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(supuestos), 'Supuestos');

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(this.turnos.map((t) => ({
      Turno: t.Nombre, Inicio: t.Inicio, Fin: t.Fin, Horas: this.duracion(t), Camilleros: t.Cantidad
    }))), 'Plan de turnos');

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(this.dias.map((d) => ({
      Fecha: d.fecha, Día: d.diaSemana, Festivo: d.festivo || '', Incluido: d.incluido ? 'Sí' : 'No'
    }))), 'Días');

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(this.meses.map((m) => ({
      Mes: m.label, 'Días analizados': m.dias, Servicios: m.servicios, 'Promedio por día': m.promedioDia
    }))), 'Meses');

    XLSX.writeFile(wb, 'suficiencia_camilleros_' + moment(this.desde).format('YYYYMMDD') + '_' + moment(this.hasta).format('YYYYMMDD') + '.xlsx');
  }
}
