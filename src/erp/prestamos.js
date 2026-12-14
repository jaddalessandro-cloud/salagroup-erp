/* ================= Sala Group · motor de deuda bancaria (legajo de préstamos y líneas) =================
 * Cálculo puro, sin pantalla ni base de datos: se usa en el navegador (window.PMO) y en las pruebas (Node).
 *
 * Las fórmulas son las del legajo de GSala Finanzas, traídas sin cambios (ver docs/deuda-bancaria.md):
 *   - tasa del período: TNA × meses del período / 12 (base 30/360) o TNA × días reales / 365 (base Real/365)
 *   - Francés: cuota = saldo × i / (1 − (1 + i)^−n) sobre las cuotas que faltan; se recalcula si cambia la tasa,
 *     si hay un adelanto de capital o si se informa un saldo al corte
 *   - Alemán: amortización = saldo / cuotas que faltan · Americano: capital entero en la última cuota
 *   - Bullet: una sola cuota al vencimiento, interés = base × TNA × días / 365
 *   - saldo de capital = saldo inicial de la primera cuota sin pagar (menos lo pagado de más sobre el interés
 *     si esa cuota tiene un pago parcial)
 */
(function (raiz) {
  const N = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const vacio = (v) => v === '' || v == null;
  const r2 = (v) => Math.round(N(v) * 100) / 100;
  const suma = (a, f) => a.reduce((s, x) => s + N(f ? f(x) : x), 0);
  const utc = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const dias = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
  /* suma meses conservando el día; si el mes es más corto, queda en su último día */
  const masMeses = (s, k) => {
    const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
    const ultimo = new Date(Date.UTC(y, m - 1 + k + 1, 0)).getUTCDate();
    return iso(Date.UTC(y, m - 1 + k, Math.min(d, ultimo)));
  };

  const FRECUENCIAS = { Mensual: 1, Bimestral: 2, Trimestral: 3, Semestral: 6, Anual: 12 };
  const SISTEMAS = ['Francés', 'Alemán', 'Americano', 'Bullet'];
  const TIPOS_LINEA = { ACC: 'Acuerdo en cuenta corriente', VN: 'Valores negociados', PMO: 'Calificación para préstamos' };
  const VIVO = (p) => !['Cancelado', 'Refinanciado', 'Anulado'].includes(p.estado);

  /* TNA vigente en la cuota n: la del préstamo, o la última de `tasas` cuyo `desde` ya llegó */
  const tasaEn = (p, n) => {
    let t = N(p.tna);
    [...(p.tasas || [])].sort((a, b) => N(a.desde) - N(b.desde)).forEach((r) => { if (n >= N(r.desde)) t = N(r.tna); });
    return t;
  };
  const tasaPeriodo = (p, tna, d0, d1) => {
    const f = FRECUENCIAS[p.frecuencia] || 1;
    return p.base === 'Real/365' && d0 && d1 ? (tna / 100) * dias(d0, d1) / 365 : (tna / 100) * f / 12;
  };
  const cuotaFrancesa = (P, i, n) => (n <= 0 ? P : i ? (P * i) / (1 - (1 + i) ** -n) : P / n);
  const tea = (tna) => ((1 + tna / 100 / 12) ** 12 - 1) * 100;

  /* ¿tiene los datos mínimos para armar el cuadro de cuotas? */
  const completo = (p) => (p.sistema === 'Bullet'
    ? !!(p.primer_vencimiento && !vacio(p.tna))
    : !!(p.primer_vencimiento && N(p.cuotas_n) > 0 && !vacio(p.tna)));

  /**
   * Cuadro de cuotas. modo 'vigente' aplica el saldo informado al corte, los cambios de tasa y los adelantos
   * de capital; modo 'original' es el cuadro de origen (capital y TNA iniciales).
   */
  function cuadro(p, modo = 'vigente') {
    if (!completo(p)) return [];
    const sistema = p.sistema || 'Francés';
    const vig = modo === 'vigente';
    const conCorte = vig && !vacio(p.corte_saldo);
    if (sistema === 'Bullet') {
      const base = conCorte ? N(p.corte_saldo) : N(p.capital);
      const desde = conCorte ? (p.corte_fecha || p.desembolso) : p.desembolso;
      const t = tasaEn(p, 1);
      const d = desde ? Math.max(0, dias(desde, p.primer_vencimiento)) : 0;
      const interes = (base * t / 100) * d / 365;
      return [{ n: 1, fecha: p.primer_vencimiento, inicial: base, interes, amortizacion: base, cuota: base + interes, final: 0, tna: t, corte: false, estimado: !desde }];
    }
    const n = N(p.cuotas_n), f = FRECUENCIAS[p.frecuencia] || 1, gracia = N(p.gracia), k = conCorte ? N(p.corte_cuotas) : 0;
    const adelantos = (p.eventos || []).filter((e) => e.tipo === 'Cancelación parcial');
    const filas = []; let saldo = N(p.capital), pago = null, tasaAnt = null;
    for (let j = 1; j <= n; j++) {
      const fecha = masMeses(p.primer_vencimiento, (j - 1) * f);
      const previa = j === 1 ? (p.desembolso || masMeses(p.primer_vencimiento, -f)) : filas[j - 2].fecha;
      if (conCorte && j === k + 1) { saldo = N(p.corte_saldo); pago = null; }
      if (vig) adelantos.forEach((e) => { if (N(e.cuota) === j - 1) { saldo = Math.max(0, saldo - N(e.importe)); pago = null; } });
      const t = vig ? tasaEn(p, j) : N(p.tna);
      if (t !== tasaAnt) { pago = null; tasaAnt = t; }
      const i = tasaPeriodo(p, t, previa, fecha);
      const interes = saldo * i; let am = 0;
      if (j <= gracia) am = 0;
      else if (sistema === 'Francés') { if (pago == null || p.base === 'Real/365') pago = cuotaFrancesa(saldo, i, n - j + 1); am = pago - interes; }
      else if (sistema === 'Alemán') am = saldo / (n - j + 1);
      else if (sistema === 'Americano') am = j === n ? saldo : 0;
      am = Math.max(0, Math.min(am, saldo));
      filas.push({ n: j, fecha, inicial: saldo, interes, amortizacion: am, cuota: interes + am, final: saldo - am, tna: t, corte: j <= k });
      saldo -= am;
    }
    return filas;
  }

  const pagosVivos = (p) => (p.pagos || []).filter((x) => x.estado !== 'Anulado' && x.estado !== 'Programado');
  const pagosDe = (p, n) => pagosVivos(p).filter((x) => N(x.n) === N(n) && N(x.n) > 0);
  /* lo que se paga por la cuota: la cuota que informó el banco (Francés sin cambios de tasa ni adelantos) o la del cuadro */
  const aPagar = (p, fila) => {
    const cambio = (p.tasas || []).length || (p.eventos || []).length;
    return p.sistema === 'Francés' && N(p.cuota_informada) > 0 && !cambio ? N(p.cuota_informada) : fila.cuota;
  };
  function estadoCuota(p, fila, hoy) {
    if (fila.corte) return { estado: 'Pagada', por: 'corte', pagado: null };
    const ps = pagosDe(p, fila.n), pg = suma(ps, (x) => x.importe);
    const ult = ps.length ? ps[ps.length - 1].fecha : '';
    if (ps.some((x) => x.cancela)) return { estado: 'Pagada', pagado: pg, fecha_pago: ult };
    if (pg > 0 && pg >= aPagar(p, fila) - 1) return { estado: 'Pagada', pagado: pg, fecha_pago: ult };
    if (pg > 0) return { estado: 'Parcial', pagado: pg };
    if (fila.fecha < hoy) return { estado: 'Vencida', pagado: 0 };
    if (fila.fecha === hoy) return { estado: 'Vence hoy', pagado: 0 };
    if (dias(hoy, fila.fecha) <= 7) return { estado: 'Próxima', pagado: 0 };
    return { estado: 'Pendiente', pagado: 0 };
  }

  /* cotización para sumar en pesos lo cargado en otra moneda */
  const enPesos = (v, r) => (r && r.moneda && r.moneda !== 'ARS' ? N(v) * N(r.cotizacion) : N(v));

  /** Estado del préstamo a hoy: cuadro con estados, saldo de capital, cuotas pagas y pendientes, intereses, próxima cuota. */
  function metricas(p, hoy) {
    let m;
    if (!VIVO(p)) {
      m = { filas: [], saldo: 0, amortizado: N(p.capital), interes_pagado: 0, interes_futuro: 0, pagadas: N(p.cuotas_n), pendientes: 0, proxima: null, completo: true, vencidas: 0 };
    } else if (!completo(p)) {
      const s = !vacio(p.corte_saldo) ? N(p.corte_saldo) : N(p.capital);
      const pagos = suma(pagosVivos(p), (x) => x.importe);
      m = { filas: [], saldo: Math.max(0, s - pagos), amortizado: N(p.capital) - s, interes_pagado: null, interes_futuro: null, pagadas: N(p.corte_cuotas) || null, pendientes: N(p.cuotas_n) ? N(p.cuotas_n) - N(p.corte_cuotas) : null, proxima: null, completo: false, vencidas: 0 };
    } else {
      const filas = cuadro(p, 'vigente').map((f) => ({ ...f, ...estadoCuota(p, f, hoy), pagar: aPagar(p, f) }));
      const pend = filas.filter((f) => f.estado !== 'Pagada'), pagas = filas.filter((f) => f.estado === 'Pagada');
      let saldo = pend.length ? pend[0].inicial : 0;
      const parcial = pend[0] && pend[0].estado === 'Parcial' ? Math.max(0, N(pend[0].pagado) - pend[0].interes) : 0;
      saldo = Math.max(0, saldo - parcial);
      m = { filas, saldo, amortizado: N(p.capital) - saldo, interes_pagado: suma(pagas, (f) => f.interes), interes_futuro: suma(pend, (f) => f.interes), pagadas: pagas.length, pendientes: pend.length, proxima: pend[0] || null, completo: true, vencidas: pend.filter((f) => f.estado === 'Vencida').length };
    }
    m.saldo_pesos = enPesos(m.saldo, p);
    return m;
  }

  /* lo utilizado de una línea: en la calificación para préstamos es el saldo de los préstamos vivos de ese banco y unidad */
  function usoLinea(l, prestamos, hoy) {
    if (l.tipo === 'PMO') return suma((prestamos || []).filter((p) => VIVO(p) && p.estacion === l.estacion && p.banco === l.banco), (p) => metricas(p, hoy).saldo_pesos);
    return enPesos(l.utilizado, l);
  }
  function estadoLinea(l, prestamos, hoy, umbrales) {
    const a = enPesos(l.autorizado, l), u = usoLinea(l, prestamos, hoy), r = a ? (u / a) * 100 : (u > 0 ? Infinity : 0);
    const c = { a1: 80, a2: 90, ...(umbrales || {}) };
    if (l.vencimiento && l.vencimiento < hoy && l.tipo !== 'PMO') return { nivel: 'rojo', texto: 'Vencido', uso: r };
    if (u > a) return { nivel: 'rojo', texto: a ? 'Excedido' : 'Sin calificación', uso: r };
    if (a && u >= a) return { nivel: 'rojo', texto: 'Totalmente utilizado', uso: r };
    if (r >= c.a2) return { nivel: 'rojo', texto: `Uso mayor al ${c.a2}%`, uso: r };
    if (r >= c.a1) return { nivel: 'amarillo', texto: `Uso mayor al ${c.a1}%`, uso: r };
    if (l.vencimiento && dias(hoy, l.vencimiento) <= 30 && l.tipo !== 'PMO') return { nivel: 'amarillo', texto: 'Vence pronto', uso: r };
    return { nivel: 'verde', texto: 'Normal', uso: r };
  }

  /**
   * Deuda por banco a partir del legajo. Deuda = acuerdos usados + valores negociados usados + saldo de capital de
   * los préstamos vivos. La calificación para préstamos no suma deuda (su uso son los mismos préstamos).
   */
  function porBanco(prestamos, lineas, hoy) {
    const g = {};
    const o = (b) => (g[b] = g[b] || { banco: b, calificacion: 0, calificacion_prestamos: 0, saldo_acc: 0, saldo_vn: 0, saldo_lineas: 0, capital_original: 0, saldo_prestamos: 0, cuota_mensual: 0, cuotas_pagadas: 0, cuotas_pendientes: 0, cuotas_vencidas: 0, intereses_pendientes: 0, proximo_vto: '', operaciones: 0, a_confirmar: 0 });
    (lineas || []).filter((l) => l.estado !== 'Anulado' && l.estado !== 'Baja').forEach((l) => {
      const x = o(l.banco || '(sin banco)'); x.operaciones += 1;
      if (l.dato && l.dato !== 'Real') x.a_confirmar += 1;
      if (l.tipo === 'PMO') { x.calificacion_prestamos += enPesos(l.autorizado, l); return; }
      x.calificacion += enPesos(l.autorizado, l);
      const u = enPesos(l.utilizado, l);
      if (l.tipo === 'ACC') x.saldo_acc += u; else x.saldo_vn += u;
      x.saldo_lineas += u;
    });
    (prestamos || []).filter(VIVO).forEach((p) => {
      const x = o(p.banco || '(sin banco)'), m = metricas(p, hoy); x.operaciones += 1;
      if (p.dato && p.dato !== 'Real') x.a_confirmar += 1;
      x.capital_original += enPesos(p.capital, p); x.saldo_prestamos += m.saldo_pesos;
      x.cuotas_pagadas += N(m.pagadas); x.cuotas_pendientes += N(m.pendientes); x.cuotas_vencidas += m.vencidas;
      x.intereses_pendientes += enPesos(m.interes_futuro, p);
      if (m.proxima) {
        if (p.sistema !== 'Bullet') x.cuota_mensual += enPesos(m.proxima.pagar, p);
        /* próximo vencimiento: la primera cuota sin pagar que todavía no venció (las vencidas se cuentan aparte) */
        const sig = m.filas.find((f) => f.estado !== 'Pagada' && f.fecha >= hoy);
        if (sig && (!x.proximo_vto || sig.fecha < x.proximo_vto)) x.proximo_vto = sig.fecha;
      }
    });
    return Object.values(g).map((x) => ({ ...x, deuda_total: x.saldo_lineas + x.saldo_prestamos })).sort((a, b) => b.deuda_total - a.deuda_total);
  }

  /* registros vigentes del legajo; `activo` indica si ya hay algo cargado (entonces la deuda sale de acá y no de la planilla) */
  function legajo(prestamos, lineas) {
    const ps = (prestamos || []).filter((p) => p.estado !== 'Anulado');
    const ls = (lineas || []).filter((l) => l.estado !== 'Anulado');
    return { activo: ps.length + ls.length > 0, prestamos: ps, lineas: ls };
  }

  /* cuotas sin pagar de todos los préstamos vivos, para el calendario, los avisos y el flujo de fondos */
  function cuotasPendientes(prestamos, hoy) {
    const out = [];
    (prestamos || []).filter(VIVO).forEach((p) => {
      const m = metricas(p, hoy);
      m.filas.filter((f) => f.estado !== 'Pagada').forEach((f) => out.push({
        prestamo: p.id, estacion: p.estacion, banco: p.banco, descripcion: p.descripcion, n: f.n, de: m.filas.length, fecha: f.fecha,
        importe: r2(enPesos(Math.max(0, f.pagar - N(f.pagado)), p)), capital: r2(enPesos(f.amortizacion, p)), interes: r2(enPesos(f.interes, p)), estado: f.estado, bullet: p.sistema === 'Bullet', fecha_estimada: !!p.fecha_estimada,
      }));
    });
    return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
  }

  /* controles antes de guardar un préstamo: devuelve el motivo del rechazo o '' */
  function validar(p) {
    if (['capital', 'corte_saldo', 'cuota_informada'].some((k) => !vacio(p[k]) && N(p[k]) < 0)) return 'Los importes no pueden ser negativos.';
    if (!(N(p.capital) > 0)) return 'Indicá el capital del préstamo.';
    if (p.sistema !== 'Bullet' && N(p.cuotas_n) && N(p.gracia) >= N(p.cuotas_n)) return 'Las cuotas de gracia deben ser menos que el total de cuotas.';
    if (N(p.corte_cuotas) && N(p.cuotas_n) && N(p.corte_cuotas) > N(p.cuotas_n)) return 'Las cuotas pagadas al corte superan el total.';
    if (!vacio(p.corte_saldo) && N(p.corte_saldo) > N(p.capital) * 3) return 'El saldo al corte parece demasiado alto respecto del capital: revisalo.';
    if (p.moneda && p.moneda !== 'ARS' && !(N(p.cotizacion) > 0)) return 'Para una moneda distinta del peso indicá la cotización.';
    return '';
  }

  const PMO = { N, r2, dias, masMeses, FRECUENCIAS, SISTEMAS, TIPOS_LINEA, VIVO, tasaEn, tasaPeriodo, cuotaFrancesa, tea, completo, cuadro, pagosVivos, pagosDe, aPagar, estadoCuota, enPesos, metricas, usoLinea, estadoLinea, porBanco, legajo, cuotasPendientes, validar };
  if (typeof module !== 'undefined' && module.exports) module.exports = PMO;
  else raiz.PMO = PMO;
}(typeof window !== 'undefined' ? window : globalThis));
