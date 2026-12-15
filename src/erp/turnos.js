/* ================= Sala Group · ventas por turno (carga diaria obligatoria) =================
 * Cálculo puro, sin pantalla ni base de datos: se usa en el navegador (window.TURNOS) y en las pruebas (Node).
 *
 * Qué se guarda: una fila por producto y turno en data/erp/ventas_fisicas, la misma colección de las
 * cantidades de Operativo (así Operativo y Comercial leen una sola fuente y nada se cuenta dos veces).
 * Cada fila lleva fecha, estación, turno, producto, cantidad, unidad, precio por unidad e importe.
 *
 * Reglas (ver docs/modificaciones.md, «Ventas por turno»):
 *   - importe = cantidad × precio por unidad, redondeado a centavos. El total del turno es la suma de sus filas.
 *   - un turno queda cargado cuando tiene al menos una fila con cantidad mayor que cero, o la marca «sin ventas».
 *   - un turno vence a su hora de cierre (Mañana 14:00, Tarde 22:00, Noche 06:00 del día siguiente, salvo que
 *     la configuración diga otra cosa). Vencido y sin cargar, queda pendiente hasta que se cargue.
 *   - la carga se exige desde la fecha configurada; sin configuración, desde el primer día con un turno cargado
 *     (antes de la primera carga solo se exige el día de hoy).
 */
(function (raiz) {
  const N = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  /* a centavos, sin que el punto flotante tuerza los medios (3502,775 → 3502,78) */
  const r2 = (v) => Math.round(Number((N(v) * 100).toPrecision(15))) / 100;
  const utc = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const masDias = (s, k) => iso(utc(s) + k * 864e5);
  const esFecha = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(utc(s)) === s;
  const esHora = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

  const LISTA = ['Mañana', 'Tarde', 'Noche'];
  const ESTACIONES = ['Shell', 'YPF', 'Tolosa', 'Olmos'];
  /* los mismos productos que ya usaban Operativo y Precios, en el mismo orden */
  const PRODUCTOS = [
    { nombre: 'Nafta Súper', unidad: 'Litros' }, { nombre: 'Nafta V-Power', unidad: 'Litros' }, { nombre: 'Nafta Infinia', unidad: 'Litros' },
    { nombre: 'Nafta (bandera blanca)', unidad: 'Litros' }, { nombre: 'Gasoil Evolux / Diesel 500', unidad: 'Litros' },
    { nombre: 'Gasoil V-Power / Infinia Diesel', unidad: 'Litros' }, { nombre: 'Gasoil Euro', unidad: 'Litros' },
    { nombre: 'Gas oil (bandera blanca)', unidad: 'Litros' }, { nombre: 'GNC', unidad: 'm³' }, { nombre: 'Lubricantes', unidad: 'Unidades' },
  ];
  const unidadDe = (producto) => (PRODUCTOS.find((p) => p.nombre === producto) || { unidad: 'Litros' }).unidad;
  const porUnidad = (producto) => ({ Litros: 'litro', 'm³': 'm³' }[unidadDe(producto)] || 'unidad');
  const CIERRES = { Mañana: '14:00', Tarde: '22:00', Noche: '06:00' };
  /** Horarios de cierre de fábrica de cada estación (la YPF cierra una hora antes). */
  const CIERRES_ESTACION = { Shell: CIERRES, YPF: { Mañana: '13:00', Tarde: '21:00', Noche: '05:00' }, Tolosa: CIERRES, Olmos: CIERRES };
  const TOPE_DIAS = 400; // no se revisa más atrás que esto

  const importe = (cantidad, precio) => r2(N(cantidad) * N(precio));

  /** Configuración efectiva: la del documento config/turnos sobre los valores de fábrica. */
  const config = (doc) => {
    const d = doc || {};
    // horario de cada estación: el guardado para esa estación; si no, el general guardado antes; si no, el de fábrica
    const horarios = {};
    ESTACIONES.forEach((e) => { horarios[e] = {}; LISTA.forEach((t) => { const v = ((d.horarios || {})[e] || {})[t], g = (d.cierres || {})[t]; horarios[e][t] = esHora(v) ? v : esHora(g) ? g : (CIERRES_ESTACION[e] || CIERRES)[t]; }); });
    const estaciones = {};
    ESTACIONES.forEach((e) => { const v = (d.estaciones || {})[e]; estaciones[e] = Array.isArray(v) ? LISTA.filter((t) => v.includes(t)) : [...LISTA]; });
    return { desde: esFecha(d.desde) ? d.desde : '', horarios, estaciones, activa: d.activa !== false };
  };

  /** Momento (hora local, «aaaa-mm-ddThh:mm») desde el que un turno sin cargar cuenta como pendiente. */
  const vence = (fecha, turno, cierres) => {
    const h = (cierres && cierres[turno]) || CIERRES[turno] || '23:59';
    // el turno Noche arranca un día y cierra a la madrugada del siguiente
    const dia = turno === 'Noche' && h < '12:00' ? masDias(fecha, 1) : fecha;
    return `${dia}T${h}`;
  };

  const clave = (fecha, estacion, turno) => `${fecha}|${estacion}|${turno}`;
  const esDeTurno = (r) => !!r && LISTA.includes(r.turno);
  const vale = (r) => !!r && !/^anulad/i.test(r.estado || '');

  /** Turnos cargados: clave → { filas, cantidad en litros y en m³, importe, sin_ventas, responsable }. */
  const cargados = (filas) => {
    const m = new Map();
    (filas || []).filter((r) => esDeTurno(r) && vale(r) && esFecha(r.fecha) && r.estacion).forEach((r) => {
      if (!(r.sin_ventas || N(r.cantidad) > 0)) return;
      const k = clave(r.fecha, r.estacion, r.turno);
      const o = m.get(k) || { fecha: r.fecha, estacion: r.estacion, turno: r.turno, filas: [], litros: 0, m3: 0, importe: 0, sin_ventas: false, responsable: '', modificado: '', modificado_por: '' };
      o.filas.push(r);
      if (r.sin_ventas) o.sin_ventas = true;
      else { const u = r.unidad || unidadDe(r.producto); if (u === 'Litros') o.litros += N(r.cantidad); else if (u === 'm³') o.m3 += N(r.cantidad); o.importe = r2(o.importe + (r.importe != null && r.importe !== '' ? N(r.importe) : importe(r.cantidad, r.precio))); }
      if (r.responsable) o.responsable = r.responsable;
      if ((r.modificado || r.creado || '') > o.modificado) { o.modificado = r.modificado || r.creado || ''; o.modificado_por = r.modificado_por || r.creado_por || ''; }
      m.set(k, o);
    });
    return m;
  };

  /** Primer día exigido: el configurado; si no hay, el primer día con un turno cargado; si tampoco, hoy. */
  const desdeEfectivo = (filas, cfg, hoy) => {
    if (cfg.desde) return cfg.desde;
    let min = '';
    cargados(filas).forEach((o) => { if (!min || o.fecha < min) min = o.fecha; });
    return min && min < hoy ? min : hoy;
  };

  /**
   * Estado de cada turno exigido en un día: 'cargado', 'vencido' (cerró y no se cargó) o 'abierto' (todavía no cerró).
   * `ahora` es la hora local «aaaa-mm-ddThh:mm».
   */
  const estadoDia = (filas, cfg, fecha, ahora, mapa) => {
    const m = mapa || cargados(filas); const out = [];
    ESTACIONES.forEach((e) => (cfg.estaciones[e] || []).forEach((t) => {
      const c = m.get(clave(fecha, e, t)); const v = vence(fecha, t, cfg.horarios[e]);
      out.push({ fecha, estacion: e, turno: t, vence: v, estado: c ? 'cargado' : ahora >= v ? 'vencido' : 'abierto', carga: c || null });
    }));
    return out;
  };

  /** Turnos vencidos sin cargar, del más viejo al más nuevo. */
  const pendientes = (filas, doc, ahora) => {
    const cfg = doc && doc.horarios && doc.estaciones && 'activa' in doc ? doc : config(doc);
    if (!cfg.activa) return [];
    const hoy = String(ahora).slice(0, 10); const m = cargados(filas);
    let d = desdeEfectivo(filas, cfg, hoy);
    if (utc(hoy) - utc(d) > TOPE_DIAS * 864e5) d = masDias(hoy, -TOPE_DIAS);
    const out = [];
    for (; d <= hoy; d = masDias(d, 1)) estadoDia(filas, cfg, d, ahora, m).forEach((x) => { if (x.estado === 'vencido') out.push({ fecha: x.fecha, estacion: x.estacion, turno: x.turno, vence: x.vence, dias: Math.round((utc(hoy) - utc(x.fecha)) / 864e5) }); });
    return out;
  };

  /** Pendientes agrupados por estación y día: [{ fecha, estacion, turnos: [...] }]. */
  const porDia = (lista) => {
    const g = new Map();
    lista.forEach((p) => { const k = `${p.fecha}|${p.estacion}`; const o = g.get(k) || { fecha: p.fecha, estacion: p.estacion, turnos: [] }; o.turnos.push(p.turno); g.set(k, o); });
    return [...g.values()];
  };

  /**
   * Precio sugerido para un producto: el más reciente entre el último turno cargado de esa estación y el
   * historial de precios (vigencia igual o anterior a la fecha). A igual fecha manda el turno.
   */
  const precioSugerido = (filas, precios, estacion, producto, fecha) => {
    let t = null;
    (filas || []).forEach((r) => {
      if (!vale(r) || r.estacion !== estacion || r.producto !== producto || !(N(r.precio) > 0) || !(r.fecha <= fecha)) return;
      const orden = `${r.fecha}|${LISTA.indexOf(r.turno)}`;
      if (!t || orden > t.orden) t = { orden, fecha: r.fecha, precio: N(r.precio) };
    });
    let p = null;
    (precios || []).forEach((r) => {
      if (!vale(r) || r.estacion !== estacion || r.producto !== producto || !(N(r.precio) > 0) || !(r.fecha_vigencia <= fecha)) return;
      if (!p || r.fecha_vigencia > p.fecha) p = { fecha: r.fecha_vigencia, precio: N(r.precio) };
    });
    if (t && p) return p.fecha > t.fecha ? p.precio : t.precio;
    return t ? t.precio : p ? p.precio : null;
  };

  /** Productos con movimiento o precio en la estación (en el orden de la lista); si no hay ninguno, todos. */
  const productosDe = (filas, precios, estacion) => {
    const con = new Set();
    (filas || []).forEach((r) => { if (vale(r) && r.estacion === estacion && !r.sin_ventas && r.producto) con.add(r.producto); });
    (precios || []).forEach((r) => { if (vale(r) && r.estacion === estacion && r.producto) con.add(r.producto); });
    const l = PRODUCTOS.map((p) => p.nombre).filter((p) => con.has(p));
    return l.length ? l : PRODUCTOS.map((p) => p.nombre);
  };

  const sinAcentos = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
  /** Código fijo de la fila: el mismo turno y producto siempre va al mismo registro (no se duplica). */
  const idFila = (fecha, estacion, turno, producto) => {
    const e = sinAcentos(estacion).replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'EST';
    const t = turno ? sinAcentos(turno).slice(0, 1).toUpperCase() : 'D';
    const i = producto === '' ? 0 : PRODUCTOS.findIndex((p) => p.nombre === producto) + 1;
    const pp = i > 0 || producto === '' ? String(i).padStart(2, '0') : sinAcentos(producto).replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() || 'XX';
    return `VF-${String(fecha).replace(/-/g, '')}-${e}-${t}-${pp}`;
  };

  /**
   * Revisa una carga antes de guardarla. `c` = { fecha, estacion, turno, sin_ventas, lineas: [{ producto, cantidad, precio }] }.
   * Devuelve el texto del error o ''.
   */
  const validar = (c, hoy) => {
    if (!esFecha(c.fecha)) return 'Indicá la fecha del turno.';
    if (hoy && c.fecha > hoy) return 'La fecha del turno no puede ser futura.';
    if (!ESTACIONES.includes(c.estacion)) return 'Elegí la estación.';
    if (c.turno !== '' && !LISTA.includes(c.turno)) return 'Elegí el turno.';
    for (const l of c.lineas || []) {
      if (N(l.cantidad) < 0 || N(l.precio) < 0) return `${l.producto}: la cantidad y el precio no pueden ser negativos.`;
      // una fila con el precio sugerido y sin cantidad es un producto que no se vendió en el turno: no se guarda
      if (N(l.cantidad) > 0 && !(N(l.precio) > 0)) return `${l.producto}: falta el precio por ${porUnidad(l.producto)}.`;
    }
    const vendidas = (c.lineas || []).filter((l) => N(l.cantidad) > 0);
    if (c.sin_ventas && vendidas.length) return 'Marcaste «turno sin ventas» y también cargaste cantidades: dejá una sola de las dos.';
    if (!c.sin_ventas && !vendidas.length) return 'Cargá la cantidad de al menos un producto, o marcá «turno sin ventas».';
    return '';
  };

  /** Filas a guardar de una carga válida (sin los datos de auditoría). */
  const filasDe = (c) => {
    const base = { fecha: c.fecha, estacion: c.estacion, turno: c.turno, responsable: c.responsable || '', observaciones: c.observaciones || '', estado: 'Registrado' };
    if (c.sin_ventas) return [{ id: idFila(c.fecha, c.estacion, c.turno, ''), ...base, producto: 'Sin ventas', cantidad: 0, unidad: '', precio: 0, importe: 0, sin_ventas: true }];
    return (c.lineas || []).filter((l) => N(l.cantidad) > 0).map((l) => ({
      id: idFila(c.fecha, c.estacion, c.turno, l.producto), ...base, producto: l.producto, cantidad: N(l.cantidad), unidad: unidadDe(l.producto), precio: N(l.precio), importe: importe(l.cantidad, l.precio),
    }));
  };

  const TURNOS = { N, r2, LISTA, ESTACIONES, PRODUCTOS, CIERRES, CIERRES_ESTACION, unidadDe, porUnidad, importe, config, vence, clave, cargados, desdeEfectivo, estadoDia, pendientes, porDia, precioSugerido, productosDe, idFila, validar, filasDe, masDias, esFecha, esHora };
  if (typeof module !== 'undefined' && module.exports) module.exports = TURNOS;
  else raiz.TURNOS = TURNOS;
}(typeof window !== 'undefined' ? window : globalThis));
