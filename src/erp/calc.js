/* ---------- cálculos ---------- */
/* El ERP no calcula resultados: el estado de resultados se ve en GSala Finanzas. Acá hay ventas, cantidades y gastos,
   cada uno con su total. Ningún cálculo resta gastos de ventas ni arma márgenes (ver docs/modificaciones.md, «Fase 2»). */
const SP_MESES_VENTAS = (() => {
  const meses = [];
  for (let y = 2025; y <= 2026; y++) for (let m = 1; m <= 12; m++) { if (y === 2026 && m > 10) break; meses.push(`${y}-${String(m).padStart(2, '0')}`); }
  return meses;
})();
/* reparto Tolosa / Olmos según las cajas diarias de los días que tienen ambas */
const SP_PARTE_TOLOSA = (cajas) => {
  const dias = {}; cajas.forEach((c) => { (dias[c.fecha] ??= {})[c.unidad] = Number(c.total); });
  let tt = 0, to = 0; Object.values(dias).forEach((d) => { if (d.Tolosa && d.Olmos) { tt += d.Tolosa; to += d.Olmos; } });
  return tt / (tt + to);
};
dash.calc('ventas_shell_mes', {
  title: 'Ventas y volúmenes de la Shell por mes',
  description: 'Ventas netas facturadas y litros vendidos de cada mes. Un mes de 2026 que todavía no tiene facturación se estima con los litros vendidos por el precio de venta.',
  inputs: ['ventas_netas', 'volumenes', 'costos_litro', 'supuestos'],
  fn: (ventas, volumenes, precios, supuestos) => {
    const S = Object.fromEntries(supuestos.map((r) => [r.clave, Number(r.valor)]));
    const PROD = ['Nafta Súper', 'V-Power Nafta', 'Evolux Diesel', 'V-Power Diesel'];
    const vol = {}; volumenes.forEach((r) => { (vol[r.mes] ??= {})[r.producto] = Number(r.volumen); });
    const vta = {}; ventas.filter((r) => r.estacion === 'Shell').forEach((r) => { vta[r.mes] = Number(r.ventas_netas); });
    // planilla de precios que rige cada mes (la última actualización del mes)
    const hoja = {}; precios.forEach((r) => { const h = (hoja[r.mes] ??= {}); if (!h[r.producto] || r.actualizado > h[r.producto].actualizado) h[r.producto] = r; });
    const ago = hoja['2026-08'];
    // venta en playa sin IVA: litros × precio de venta; antes de agosto 2026 se lleva el precio de agosto hacia atrás con el deflactor mensual
    const playa = (mes) => {
      const m = Number(mes.slice(5));
      const f = m < 8 ? Math.pow(1 - S.deflactor_mensual, 8 - m) : 1;
      const h = m < 8 ? ago : hoja[mes];
      let vl = 0;
      PROD.forEach((p) => { const l = vol[mes]?.[p] || 0; const hp = (h && h[p]) || {}; vl += l * (hp.precio_shell || 0) * f; });
      const vg = (vol[mes]?.GNC || 0) * S.precio_gnc_m3 * f;
      return { liq: vl / 1.21, gnc: vg / 1.21 };
    };
    // relación entre lo facturado y la venta en playa (meses de 2026 con facturación), para estimar el mes que todavía no la tiene
    let sf = 0, sp = 0;
    SP_MESES_VENTAS.filter((k) => k >= '2026-01' && vta[k]).forEach((k) => { const p = playa(k); sf += vta[k]; sp += p.liq + p.gnc; });
    const ratioFact = sf / sp;
    return SP_MESES_VENTAS.map((mes) => {
      const y = Number(mes.slice(0, 4));
      const r = { mes, anio: y, litros_liquidos: PROD.reduce((a, p) => a + (vol[mes]?.[p] || 0), 0) || null, gnc_m3: vol[mes]?.GNC || null };
      if (y === 2025) return { ...r, base: 'Facturación', estimado: false, ventas_netas: vta[mes], ventas_playa: null, ventas_otros: null };
      const p = playa(mes), est = !vta[mes];
      const v = est ? (p.liq + p.gnc) * ratioFact : vta[mes];
      return { ...r, base: est ? 'Estimado (volumen × precio)' : 'Facturación', estimado: est, ventas_netas: v, ventas_playa: p.liq + p.gnc, ventas_otros: v - p.liq - p.gnc };
    });
  },
});
dash.calc('ventas_shell_rangos', {
  title: 'Ventas y volúmenes de la Shell por período',
  description: 'Totales de ventas netas, litros y m³ de GNC para cada combinación de mes desde / mes hasta.',
  inputs: ['ventas_shell_mes'],
  fn: (vm) => {
    const campos = ['ventas_netas', 'ventas_playa', 'ventas_otros', 'litros_liquidos', 'gnc_m3'];
    const out = [];
    for (let i = 0; i < vm.length; i++) {
      const acc = Object.fromEntries(campos.map((c) => [c, 0]));
      let est = 0;
      for (let j = i; j < vm.length; j++) {
        campos.forEach((c) => { acc[c] += Number(vm[j][c]) || 0; });
        if (vm[j].estimado) est++;
        out.push({ desde: vm[i].mes, hasta: vm[j].mes, meses: j - i + 1, meses_estimados: est, ...acc });
      }
    }
    return out;
  },
});
dash.calc('ventas_unidades_mes', {
  title: 'Ventas netas por mes y unidad',
  description: 'Ventas netas de cada mes de Shell, YPF, Alvemem Tolosa y Olmos (la facturación de Alvemem se reparte según las cajas diarias), más Alvemem total y el grupo.',
  inputs: ['ventas_shell_mes', 'ventas_netas', 'cajas_alvemem'],
  fn: (shell, ventas, cajas) => {
    const shareT = SP_PARTE_TOLOSA(cajas);
    const vta = {}; ventas.forEach((r) => { (vta[r.mes] ??= {})[r.estacion] = Number(r.ventas_netas); });
    const rows = shell.map((p) => ({ empresa: 'shell', mes: p.mes, estimado: p.estimado, ventas_netas: p.ventas_netas }));
    Object.keys(vta).sort().filter((m) => m >= '2026-01').forEach((mes) => {
      if (vta[mes].YPF) rows.push({ empresa: 'ypf', mes, estimado: false, ventas_netas: vta[mes].YPF });
      if (vta[mes].Alvemem) {
        rows.push({ empresa: 'tolosa', mes, estimado: false, ventas_netas: vta[mes].Alvemem * shareT });
        rows.push({ empresa: 'olmos', mes, estimado: false, ventas_netas: vta[mes].Alvemem * (1 - shareT) });
      }
    });
    const agregar = (nombre, emps) => {
      const meses = [...new Set(rows.filter((r) => emps.includes(r.empresa)).map((r) => r.mes))].sort();
      meses.forEach((mes) => {
        const rs = rows.filter((r) => emps.includes(r.empresa) && r.mes === mes);
        rows.push({ empresa: nombre, mes, estimado: rs.some((r) => r.estimado), empresas_con_datos: rs.length, ventas_netas: rs.reduce((a, r) => a + (Number(r.ventas_netas) || 0), 0) });
      });
    };
    agregar('alvemem', ['tolosa', 'olmos']);
    agregar('grupo', ['shell', 'ypf', 'tolosa', 'olmos']);
    rows.forEach((r) => { r.participacion_tolosa = shareT; r.empresas_con_datos ??= 1; });
    return rows;
  },
});
/* totales por unidad para cada combinación de mes desde / mes hasta */
const SP_RANGOS_UNIDAD = (filas, campos) => {
  const by = {}; filas.forEach((r) => { (by[r.empresa] ??= {})[r.mes] = r; });
  const out = [];
  Object.keys(by).forEach((emp) => {
    for (let i = 0; i < SP_MESES_VENTAS.length; i++) {
      const acc = Object.fromEntries(campos.map((c) => [c, 0]));
      let n = 0, est = 0, desdeDatos = null, hastaDatos = null;
      for (let j = i; j < SP_MESES_VENTAS.length; j++) {
        const r = by[emp][SP_MESES_VENTAS[j]];
        if (r) { n++; if (r.estimado) est++; campos.forEach((c) => { acc[c] += Number(r[c]) || 0; }); desdeDatos ??= SP_MESES_VENTAS[j]; hastaDatos = SP_MESES_VENTAS[j]; }
        out.push({ empresa: emp, desde: SP_MESES_VENTAS[i], hasta: SP_MESES_VENTAS[j], meses_con_datos: n, meses_estimados: est, primer_mes_con_datos: desdeDatos, ultimo_mes_con_datos: hastaDatos, ...acc });
      }
    }
  });
  return out;
};
dash.calc('ventas_unidades_rangos', {
  title: 'Ventas netas por unidad y período',
  description: 'Total de ventas netas de cada unidad para cada combinación de mes desde / mes hasta.',
  inputs: ['ventas_unidades_mes'],
  fn: (vm) => SP_RANGOS_UNIDAD(vm, ['ventas_netas']),
});
dash.calc('costo_laboral_rangos', {
  title: 'Costo laboral por unidad y período',
  description: 'Cargas sociales pagadas según las planillas de gastos de 2026 y sueldos estimados (cargas × factor del cierre de agosto de la Shell). Como hasta ahora, de cada unidad se toman los meses que tienen ventas cargadas. No se compara con las ventas. Las cargas comunes de Alvemem se reparten entre Tolosa y Olmos según las cajas diarias.',
  inputs: ['gastos_fijos', 'gastos_empresas', 'cajas_alvemem', 'supuestos', 'ventas_unidades_mes'],
  fn: (gastosShell, gastos, cajas, supuestos, ventasMes) => {
    const S = Object.fromEntries(supuestos.map((r) => [r.clave, Number(r.valor)]));
    const shareT = SP_PARTE_TOLOSA(cajas);
    // cargas pagadas por planilla y mes; las comunes de Alvemem figuran en la planilla de Tolosa y se reparten
    const pag = { Shell: {}, YPF: {}, Tolosa: {}, Olmos: {} };
    const sumar = (u, r) => { if (pag[u] && r.categoria === 'cargas_sociales' && r.mes >= '2026-01') pag[u][r.mes] = (pag[u][r.mes] || 0) + Number(r.monto); };
    gastosShell.forEach((r) => sumar('Shell', r));
    gastos.forEach((r) => sumar(r.unidad, r));
    const cargas = { shell: pag.Shell, ypf: pag.YPF, tolosa: {}, olmos: {} };
    [...new Set([...Object.keys(pag.Tolosa), ...Object.keys(pag.Olmos)])].forEach((mes) => {
      const comun = pag.Tolosa[mes] || 0;
      if (comun) cargas.tolosa[mes] = comun * shareT;
      cargas.olmos[mes] = (pag.Olmos[mes] || 0) + comun * (1 - shareT);
    });
    const rows = [];
    // mismo criterio que tenía el cuadro: de cada unidad, solo los meses con ventas cargadas
    const conVentas = new Set(ventasMes.map((r) => `${r.empresa}|${r.mes}`));
    Object.entries(cargas).forEach(([empresa, porMes]) => Object.entries(porMes).forEach(([mes, c]) => { if (conVentas.has(`${empresa}|${mes}`)) rows.push({ empresa, mes, cargas_sociales: c, sueldos: c * S.factor_sueldos }); }));
    const agregar = (nombre, emps) => {
      [...new Set(rows.filter((r) => emps.includes(r.empresa)).map((r) => r.mes))].sort().forEach((mes) => {
        const rs = rows.filter((r) => emps.includes(r.empresa) && r.mes === mes);
        rows.push({ empresa: nombre, mes, cargas_sociales: rs.reduce((a, r) => a + r.cargas_sociales, 0), sueldos: rs.reduce((a, r) => a + r.sueldos, 0) });
      });
    };
    agregar('alvemem', ['tolosa', 'olmos']);
    agregar('grupo', ['shell', 'ypf', 'tolosa', 'olmos']);
    return SP_RANGOS_UNIDAD(rows, ['sueldos', 'cargas_sociales']).map((o) => ({ ...o, personal: o.sueldos + o.cargas_sociales }));
  },
});
dash.calc('diario_alv', {
  title: 'Cajas diarias Alvemem por estación',
  description: 'Venta de cada día de Tolosa, Olmos y Alvemem total (días con ambas), con comparación contra el promedio.',
  inputs: ['diario_alvemem'],
  fn: (dias) => {
    const campos = ['ventas_playa', 'gnc', 'tienda', 'cigarrillos', 'lubricantes', 'total', 'nafta_litros', 'nafta_pesos', 'gasoil_litros', 'gasoil_pesos', 'euro_litros', 'euro_pesos', 'gnc_m3', 'gnc_pesos'];
    const rows = dias.map((d) => ({ ...d }));
    const fechas = [...new Set(dias.map((d) => d.fecha))].sort();
    fechas.forEach((f) => {
      const t = dias.find((d) => d.unidad === 'Tolosa' && d.fecha === f), o = dias.find((d) => d.unidad === 'Olmos' && d.fecha === f);
      if (t && o) { const r = { unidad: 'Alvemem', fecha: f }; campos.forEach((c) => { r[c] = Number(t[c]) + Number(o[c]); }); rows.push(r); }
    });
    ['Tolosa', 'Olmos', 'Alvemem'].forEach((u) => {
      const rs = rows.filter((r) => r.unidad === u);
      const pt = rs.reduce((a, r) => a + Number(r.total), 0) / rs.length, pp = rs.reduce((a, r) => a + Number(r.ventas_playa), 0) / rs.length;
      rs.forEach((r) => { r.total_vs_prom = r.total / pt - 1; r.playa_vs_prom = r.ventas_playa / pp - 1; r.tienda_cig = Number(r.tienda) + Number(r.cigarrillos); });
    });
    return rows;
  },
});
dash.calc('alv_resumen', {
  title: 'Composición de la caja Alvemem',
  description: 'Suma por rubro (playa, GNC, tienda, cigarrillos, lubricantes) de las cajas diarias de cada estación.',
  inputs: ['diario_alvemem'],
  fn: (dias) => {
    const rubros = [['ventas_playa', 'Playa'], ['gnc', 'GNC'], ['tienda', 'Tienda'], ['cigarrillos', 'Cigarrillos'], ['lubricantes', 'Lubricantes']];
    const out = [];
    ['Tolosa', 'Olmos'].forEach((u) => {
      const rs = dias.filter((d) => d.unidad === u);
      rubros.forEach(([c, n]) => out.push({ unidad: u, rubro: n, monto: rs.reduce((a, r) => a + Number(r[c]), 0), dias: rs.length }));
    });
    return out;
  },
});
dash.calc('alv_litros', {
  title: 'Litros vendidos Alvemem en octubre',
  description: 'Litros (y m³ de GNC) vendidos y precio promedio por estación y producto, 1 al 15 de octubre 2026.',
  inputs: ['diario_alvemem'],
  fn: (dias) => {
    const prods = [['nafta', 'Nafta', 'L'], ['gasoil', 'Gas oil', 'L'], ['euro', 'Euro', 'L'], ['gnc', 'GNC', 'm³']];
    const out = [];
    ['Tolosa', 'Olmos'].forEach((u) => {
      const rs = dias.filter((d) => d.unidad === u && d.fecha >= '2026-10-01');
      prods.forEach(([k, n, un]) => {
        const v = rs.reduce((a, r) => a + Number(r[k === 'gnc' ? 'gnc_m3' : k + '_litros']), 0), p = rs.reduce((a, r) => a + Number(r[k + '_pesos']), 0);
        if (v > 0) out.push({ unidad: u, producto: n, unidad_medida: un, volumen: v, pesos: p, precio_promedio: p / v });
      });
    });
    return out;
  },
});
dash.calc('grupo_rangos', {
  title: 'Ventas del grupo por período',
  description: 'Ventas netas de Shell, YPF y Alvemem sumadas para cada período.',
  inputs: ['ventas_netas'],
  fn: (ventas) => {
  const meses = [...new Set(ventas.map((r) => r.mes))].sort();
  meses.push('2026-10');
  const by = {}; ventas.forEach((r) => { (by[r.mes] ??= {})[r.estacion] = Number(r.ventas_netas); });
  const out = [];
  for (let i = 0; i < meses.length; i++) {
    let s = 0, y = 0, a = 0;
    for (let j = i; j < meses.length; j++) {
      s += by[meses[j]]?.Shell || 0; y += by[meses[j]]?.YPF || 0; a += by[meses[j]]?.Alvemem || 0;
      const t = s + y + a;
      out.push({ desde: meses[i], hasta: meses[j], shell: s, ypf: y, alvemem: a, total: t, shell_pct: t ? s / t : null });
    }
  }
  return out;
},
});
dash.calc('diario', {
  title: 'Ventas diarias septiembre 2026',
  description: 'Venta de cada día por producto y comparación con el promedio diario del mes.',
  inputs: ['ventas_diarias'],
  fn: (dias) => {
    const prom = (c) => dias.reduce((a, d) => a + Number(d[c]), 0) / dias.length;
    const pt = prom('total_pesos'), pl = prom('liquidos_litros'), pg = prom('gnc_m3');
    return dias.map((d) => ({ ...d,
      super_pesos: d.super_litros * d.precio_super, vpn_pesos: d.vpn_litros * d.precio_vpn,
      evolux_pesos: d.evolux_litros * d.precio_evolux, vpd_pesos: d.vpd_litros * d.precio_vpd,
      precio_gnc: d.gnc_m3 ? d.gnc_pesos / d.gnc_m3 : null,
      total_vs_prom: d.total_pesos / pt - 1, liquidos_vs_prom: d.liquidos_litros / pl - 1, gnc_vs_prom: d.gnc_m3 / pg - 1 }));
  },
});

/* ---------- utilidades compartidas ---------- */
(() => {
  const root = document.querySelector('.sp');
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const nf = (d) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: d, minimumFractionDigits: d });
  const U = {
    mes: (k) => `${MESES[Number(k.slice(5)) - 1]}-${k.slice(2, 4)}`,
    mesLargo: (k) => `${MESES[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`,
    m: (v) => v == null || isNaN(v) ? '—' : `${v < 0 ? '−' : ''}$ ${Math.abs(v) >= 1e9 ? `${nf(2).format(Math.abs(v) / 1e9)} mil M` : `${nf(1).format(Math.abs(v) / 1e6)} M`}`,
    p: (v) => v == null || isNaN(v) ? '—' : `${nf(1).format(v * 100)}%`,
    n: (v) => v == null || isNaN(v) ? '—' : nf(0).format(v),
    $: (v) => v == null || isNaN(v) ? '—' : `$ ${nf(0).format(v)}`,
    x: (v) => v == null || isNaN(v) ? '—' : `${nf(2).format(v)}×`,
    a: (v) => v == null || isNaN(v) ? '—' : `${nf(1).format(v)} años`,
    d: (v) => v == null || isNaN(v) ? '—' : `${v >= 0 ? '+' : ''}${nf(1).format(v * 100)}%`,
    'p+': (v) => v == null || isNaN(v) ? '—' : `+${nf(1).format(v * 100)}%`,
    rango: () => {
      const p = dash.params();
      let a = (p.fecha_desde || '').slice(0, 7) || p.desde || '2026-01', b = (p.fecha_hasta || '').slice(0, 7) || p.hasta || '2026-12';
      if (a > b) [a, b] = [b, a];
      const MIN = '2025-01', MAX = '2026-10';
      const c = (m) => (m < MIN ? MIN : m > MAX ? MAX : m);
      return [c(a), c(b)];
    },
    where: (o) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&'),
    tip: (box) => {
      let t = box.querySelector('.sp-tip');
      if (!t) { t = document.createElement('div'); t.className = 'sp-tip'; t.hidden = true; box.appendChild(t); }
      return {
        show: (ev, lines) => {
          t.replaceChildren(...lines.map((l, i) => { const d = document.createElement('div'); d.textContent = l; if (i === 0) d.style.fontWeight = '500'; return d; }));
          t.hidden = false;
          const r = box.getBoundingClientRect();
          const x = ev.clientX - r.left, y = ev.clientY - r.top;
          const w = t.offsetWidth, h = t.offsetHeight;
          t.style.left = `${Math.max(0, Math.min(x + 12, r.width - w))}px`;
          t.style.top = `${Math.max(0, y - h - 10)}px`;
        },
        hide: () => { t.hidden = true; },
      };
    },
    status: (el, ...ids) => {
      const st = ids.map((id) => dash.data(id).status);
      if (st.every((s) => s === 'ok')) return true;
      if (st.some((s) => s === 'error')) { el.replaceChildren(Object.assign(document.createElement('p'), { className: 'sp-note', textContent: 'No se pudo cargar.' })); }
      else el.replaceChildren();
      return false;
    },
    axisStyle: (g) => { g.selectAll('path,line').style('stroke', 'var(--cds-chart-axis)'); g.selectAll('text').style('fill', 'var(--cds-text-secondary)').style('font-size', '11px').style('font-family', 'var(--sp-font)'); },
    ejeM: (v) => Math.abs(v) >= 1e9 ? `${nf(1).format(v / 1e9)} mil M` : `${nf(0).format(v / 1e6)} M`,
  };
  window.SP = U;
})();


/* ---------- registros cargados en el tablero ---------- */
/* Fecha y hora de un registro en la hora local de quien mira: los registros se guardan en hora universal y,
   mostrados tal cual, quedaban tres horas adelantados (después de las 21 hs. figuraban con fecha del día siguiente).
   Devuelve «AAAA-MM-DD HH:MM»; lo que no trae hora se devuelve como está. */
window.SP_FH = (iso) => {
  const s = String(iso || '');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return s.slice(0, 16).replace('T', ' ');
  const d = new Date(s); if (isNaN(d)) return s.slice(0, 16).replace('T', ' ');
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
window.SP_HOY = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/**
 * Una cuenta corriente que repite una factura cargada no se suma dos veces (la factura es el documento de cobrar y pagar).
 * Devuelve una función: cuenta → id de la factura que repite, o null. Coincide por factura_id o por el número
 * del comprobante (punto de venta y número) del mismo lado y el mismo cliente o proveedor.
 */
window.SP_CTA_REPITE = (facturas) => {
  const k = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
  /* número de comprobante: punto de venta (si está) y número, sin ceros a la izquierda */
  const nro = (s) => { const g = String(s || '').match(/\d+/g) || []; if (!g.length) return null; const z = (x) => x.replace(/^0+/, '') || '0'; return g.length >= 2 ? { pv: z(g[g.length - 2]), n: z(g[g.length - 1]) } : { pv: '', n: z(g[0]) }; };
  const vivas = (facturas || []).filter((f) => !/anulad/i.test(f.estado || ''));
  const ids = new Set(vivas.map((f) => f.id));
  const idx = new Map();
  vivas.forEach((f) => { const x = nro(f.numero); if (!x) return; const c = `${f.tipo === 'Emitida' ? 'Cobrar' : 'Pagar'}|${x.n}`; idx.set(c, [...(idx.get(c) || []), { f, pv: x.pv }]); });
  return (c) => {
    if (c.factura_id && ids.has(c.factura_id)) return c.factura_id;
    const x = nro(c.comprobante); if (!x) return null;
    const hit = (idx.get(`${c.tipo}|${x.n}`) || []).find((o) => (!o.pv || !x.pv || o.pv === x.pv) && (c.tercero_id && o.f.tercero_id ? c.tercero_id === o.f.tercero_id : k(o.f.tercero) === k(c.tercero)));
    const f = hit && hit.f;
    return f ? f.id : null;
  };
};
window.SP_MAS_DIAS = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return t.toISOString().slice(0, 10); };


dash.calc('ctas_resumen', {
  title: 'Pendientes de cobro y de pago',
  description: 'Saldo de los comprobantes emitidos y recibidos de la estación elegida que todavía no se cobraron o pagaron (más lo que quedó de las cuentas cargadas a mano); vencido = con vencimiento anterior a hoy. Es la misma cuenta de Pendientes de cobro y Pendientes de pago.',
  inputs: ['cuentas', 'facturas'],
  fn: (cuentas, facturas) => {
    const hoy = window.SP_HOY(), L = window.ERP_LIBRO, en = (r) => !window.ERP || window.ERP.enUnidad(r);
    const datos = { comprobantes: (Array.isArray(facturas) ? facturas : []).filter(en), cuentas: (Array.isArray(cuentas) ? cuentas : []).filter(en) };
    return [['Cobrar', 'Emitida'], ['Pagar', 'Recibida']].map(([tipo, lado]) => {
      const v = L.pendientes(lado, datos, hoy);
      return { tipo, pendiente: d3.sum(v, (r) => r.saldo), vencido: d3.sum(v.filter((r) => r.tramo === 'vencido'), (r) => r.saldo), n: v.length };
    });
  },
});

dash.calc('alertas', {
  title: 'Alertas',
  description: 'Planes de pago caducos, cuotas de planes de los próximos 30 días, comprobantes por cobrar y por pagar, contactos agendados, y las dos agendas calculadas: vencimientos legales (documentos, trámites, contratos, pólizas y habilitaciones) y de la flota (VTV, póliza, trámites y servicio).',
  inputs: ['vencimientos', 'cuentas', 'flota', 'planes_pago', 'facturas', 'clientes', 'plan_cuotas', 'proveedores', 'societaria', 'tramites', 'contratos', 'seguros', 'habilitaciones', 'ordenes_trabajo'],
  fn: (venc, cuentas, flota, planes, facturas, clientes, pcuotas, proveedores, soc, tra, con, seg, hab, ot) => {
    const hoy = window.SP_HOY(), lim = window.SP_MAS_DIAS(hoy, 30);
    const f = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
    const out = [];
    // unidad de negocio de cada alerta, para mostrar solo las de la estación elegida
    const uni = (s) => { const t = String(s || ''); return /shell|dsb/i.test(t) ? 'shell' : /ypf|magdalena/i.test(t) ? 'ypf' : /tolosa/i.test(t) ? 'tolosa' : /olmos/i.test(t) ? 'olmos' : /alvemem/i.test(t) ? 'alvemem' : 'grupo'; };
    const fecha = (modulo, iso, texto, extra, u) => {
      if (!iso || iso > lim) return;
      out.push({ nivel: iso < hoy ? 'alta' : 'media', modulo, fecha: iso, u: u || uni(texto), texto: `${texto} · ${iso < hoy ? 'venció el' : 'vence el'} ${f(iso)}${extra || ''}` });
    };
    // seguimiento comercial: contactos agendados con clientes activos
    (Array.isArray(clientes) ? clientes : []).filter((r) => r.proximo_contacto && (r.estado || 'Activo') !== 'Inactivo').forEach((r) => fecha('Clientes', String(r.proximo_contacto).slice(0, 10), `Contactar a ${r.razon_social}${r.proximo_motivo ? `: ${r.proximo_motivo}` : ''}`, '', uni(r.estacion)));
    (Array.isArray(proveedores) ? proveedores : []).filter((r) => r.proximo_contacto && (r.estado || 'Activo') !== 'Inactivo').forEach((r) => fecha('Proveedores', String(r.proximo_contacto).slice(0, 10), `Seguimiento de ${r.razon_social}${r.proximo_motivo ? `: ${r.proximo_motivo}` : ''}`, '', uni(r.estacion)));
    const O = window.ERP_OPE;
    // (fase 7) vencimientos: la agenda calculada de Administración; los cargados a mano antes siguen avisando hasta que se revisan
    (venc || []).filter((r) => r.estado !== 'Cumplido' && !/^anulad/i.test(String(r.estado || '')) && !O.manualRevisado(r)).forEach((r) => fecha('Vencimientos', r.fecha, `${r.titulo || r.concepto || r.tipo || 'Vencimiento'} (cargado a mano, sin revisar) (${r.estacion || 'Grupo'})`, '', uni(r.estacion)));
    O.agendaLegal({ societaria: soc || [], tramites: tra || [], contratos: con || [], seguros: seg || [], habilitaciones: hab || [] }, hoy).forEach((x) => fecha('Vencimientos', x.fecha, `${x.tipo}: ${x.que}${x.estacion ? ` (${x.estacion})` : ''}`, '', uni(x.estacion)));
    // pendientes de cobro y de pago: los mismos renglones del libro de comprobantes, solo los que tienen vencimiento cargado
    [['Por cobrar', 'Emitida'], ['Por pagar', 'Recibida']].forEach(([modulo, lado]) => window.ERP_LIBRO.pendientes(lado, { comprobantes: Array.isArray(facturas) ? facturas : [], cuentas: Array.isArray(cuentas) ? cuentas : [] }, hoy)
      .forEach((p) => fecha(modulo, p.r.vence || p.r.vencimiento || '', `${p.tercero || 'Sin nombre'} · ${p.texto}`.trim(), ` · saldo ${window.SP.m(p.saldo)}`, uni(p.r.estacion))));
    const af = O.agendaFlota({ flota: flota || [], seguros: seg || [], ordenes: ot || [] }, hoy);
    af.items.forEach((x) => { if (x.fecha) fecha('Flota', x.fecha, `${x.que} · ${x.dominio}`, '', uni(x.estacion)); else if (x.nivel === 'rojo') out.push({ nivel: 'alta', modulo: 'Flota', fecha: '', u: uni(x.estacion), texto: `${x.que} · ${x.dominio}` }); });
    // (fase 7) una orden de trabajo abierta que afecta las ventas se avisa en Inicio mientras siga abierta
    (ot || []).filter((o) => O.abierta({ estado: O.estadoOT(o) }) && o.afecta_ventas).forEach((o) => out.push({ nivel: 'alta', modulo: 'Órdenes de Trabajo', fecha: '', u: uni(o.estacion), texto: `${o.estacion || 'Estación'}: ${o.numero || ''} «${o.titulo || ''}» afecta las ventas (${O.estadoOT(o).toLowerCase()})` }));
    af.sinPoliza.forEach((x) => out.push({ nivel: 'alta', modulo: 'Flota', fecha: '', u: 'grupo', texto: `${x.dominio}: sin póliza vigente${x.escrita ? ` (en la ficha decía ${f(x.escrita)})` : ''}` }));
    const m = (v) => window.SP.m(v);
    const pl = Array.isArray(planes) ? planes : [];
    pl.filter((r) => r.tipo === 'Plan' && r.estado === 'Caduco').forEach((r) => out.push({ nivel: 'alta', modulo: 'Planes', fecha: '', u: uni(r.empresa), texto: `${r.empresa}: plan ${r.organismo} ${r.plan} caduco${r.nota.replace(/caduco/i, '').trim() ? ': ' + r.nota.replace(/caduco/i, '').trim().toLowerCase() : ''}` }));
    pl.filter((r) => r.tipo !== 'Plan').forEach((r) => fecha('Planes', r.fecha_debito, `${r.empresa}: pago "sí o sí" plan ${r.plan} por ${m(r.importe_cuota)}`));
    const prox = {};
    const pagadas = window.SP_PLAN_PAGADAS(pcuotas);
    pl.filter((r) => r.tipo === 'Plan' && r.estado !== 'Caduco' && r.cuotas_pendientes > 0 && r.fecha_debito).forEach((r) => {
      const sig = window.SP_CUOTAS_A_PAGAR(r, hoy, pagadas)[0]; // la próxima cuota sin pagar
      if (!sig) return;
      const n = sig.fecha;
      if (n > lim) return;
      const o = (prox[r.empresa] ??= { total: 0, n: 0, fecha: n });
      o.total += r.importe_cuota; o.n += 1; if (n < o.fecha) o.fecha = n;
    });
    Object.entries(prox).forEach(([e, o]) => out.push({ nivel: 'media', modulo: 'Planes', fecha: o.fecha, u: uni(e), texto: `${e}: ${o.n} cuotas de planes por ${m(o.total)} en los próximos 30 días (primera el ${f(o.fecha)})` }));
    const orden = { alta: 0, media: 1 };
    return out.sort((p, q) => (orden[p.nivel] - orden[q.nivel]) || (p.fecha || '9').localeCompare(q.fecha || '9'));
  },
});

window.SP_PROX_DEBITO = (iso, hoy) => {
  let [y, mo, d] = iso.split('-').map(Number);
  let s = iso;
  while (s < hoy) { mo += 1; if (mo > 12) { mo = 1; y += 1; } const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate(); s = `${y}-${String(mo).padStart(2, '0')}-${String(Math.min(d, dim)).padStart(2, '0')}`; }
  return s;
};
/* Cuotas que faltan pagar de un plan de la planilla, desde el próximo débito. La planilla informa cuántas quedan; las que ya
   figuran pagadas en el sistema (plan_cuotas) no se proyectan otra vez: una ya vencida acorta el plan en una cuota y una
   adelantada deja libre su mes. Sin pagos registrados da lo mismo que contar las cuotas pendientes de la planilla. */
window.SP_PLAN_PAGADAS = (pagos) => {
  const o = {};
  (Array.isArray(pagos) ? pagos : []).forEach((q) => { const imp = Number(q.importe) || 0; if (imp > 0 && (Number(q.pagado) || 0) >= imp - 0.005) (o[q.plan_id] ??= []).push(q); });
  return o;
};
window.SP_CUOTAS_A_PAGAR = (r, hoy, pagadas) => {
  const pend = Number(r.cuotas_pendientes) || 0;
  if (pend <= 0) return [];
  let s = window.SP_PROX_DEBITO(r.fecha_debito || hoy, hoy);
  const desde = (Number(r.cuotas_total) || 0) - pend + 1;
  const mias = ((pagadas && pagadas[r.plan]) || []).filter((q) => Number(q.n) >= desde);
  const meses = new Set(mias.filter((q) => String(q.vence || '') >= s).map((q) => String(q.vence).slice(0, 7)));
  const quedan = pend - mias.filter((q) => String(q.vence || '') < s).length;
  const out = [];
  for (let k = 0; k < quedan; k++) {
    if (!meses.has(s.slice(0, 7))) out.push({ fecha: s, importe: r.importe_cuota });
    const [y, m, d] = s.split('-').map(Number); s = new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
  }
  return out;
};
const SP_EMP_CH = { shell: ['Shell (DSB)'], ypf: ['YPF (Comb. Magdalena)'], alvemem: ['Alvemem'], tolosa: ['Alvemem'], olmos: ['Alvemem'] };
window.SP_EMP_CH = SP_EMP_CH;



dash.calc('planes_resumen', {
  title: 'Planes de pago ARCA y ARBA por empresa',
  description: 'Cuota mensual = suma de la cuota de los planes vigentes con cuotas pendientes; saldo nominal = cuotas pendientes × cuota, sin intereses futuros. Las cuotas que ya figuran pagadas en el sistema no se cuentan como pendientes. Los pagos "sí o sí" se cuentan aparte.',
  inputs: ['planes_pago', 'plan_cuotas'],
  fn: (planes, pcuotas) => {
    const g = {};
    const hoy = window.SP_HOY(), pagadas = window.SP_PLAN_PAGADAS(pcuotas);
    const add = (e, r) => {
      const o = (g[e] ??= { empresa: e, planes: 0, caducos: 0, cuota_mensual: 0, saldo_nominal: 0, pagos_puntuales: 0 });
      if (r.tipo !== 'Plan') { o.pagos_puntuales += r.importe_cuota; return; }
      o.planes += 1;
      if (r.estado === 'Caduco') o.caducos += 1;
      const faltan = r.cuotas_pendientes > 0 ? window.SP_CUOTAS_A_PAGAR(r, hoy, pagadas).length : 0;
      if (faltan > 0) { o.saldo_nominal += faltan * r.importe_cuota; if (r.estado !== 'Caduco') o.cuota_mensual += r.importe_cuota; }
    };
    planes.forEach((r) => { add(r.empresa, r); add('Total', r); });
    return Object.values(g);
  },
});


/* ================= ampliación: sistema de gestión ================= */
window.ERP_CFG_DEF = {
  amarillo_dias: 7, alta_dias: 2, cumple_dias: [7, 3, 1, 0],
  eventos: {
    cumple: { activo: true, prioridad: 'Automática', destinatarios: ['Administración', 'Recursos Humanos', 'Gerencia'], obligatoria: false },
    venc: { activo: true, prioridad: 'Automática', destinatarios: ['Administración', 'Gerencia'], obligatoria: true },
    cuentas: { activo: true, prioridad: 'Automática', destinatarios: ['Finanzas', 'Administración'], obligatoria: false },
    planes: { activo: true, prioridad: 'Automática', destinatarios: ['Finanzas', 'Gerencia'], obligatoria: true },
    flota: { activo: true, prioridad: 'Automática', destinatarios: ['Operaciones', 'Administración'], obligatoria: false },
    mant: { activo: true, prioridad: 'Automática', destinatarios: ['Operaciones'], obligatoria: false },
    ordenes: { activo: true, prioridad: 'Automática', destinatarios: ['Operaciones', 'Gerencia'], obligatoria: false },
    compras: { activo: true, prioridad: 'Automática', destinatarios: ['Administración', 'Finanzas'], obligatoria: false },
    recibos: { activo: true, prioridad: 'Automática', destinatarios: ['Recursos Humanos', 'Contador', 'Gerencia'], obligatoria: false },
    turnos: { activo: true, prioridad: 'Automática', destinatarios: ['Tesorería', 'Operaciones', 'Gerencia'], obligatoria: true },
  },
};
window.ERP_CFG = (config) => {
  const d = window.ERP_CFG_DEF;
  const doc = (Array.isArray(config) ? config : []).find((r) => r.id === 'avisos') || {};
  const ev = {};
  Object.keys(d.eventos).forEach((k) => { ev[k] = { ...d.eventos[k], ...((doc.eventos || {})[k] || {}) }; });
  const num = (v, def) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : def);
  const lista = (v, def) => (Array.isArray(v) ? v.map(Number).filter((x) => Number.isFinite(x)) : def);
  return { amarillo_dias: num(doc.amarillo_dias, d.amarillo_dias), alta_dias: num(doc.alta_dias, d.alta_dias), cumple_dias: lista(doc.cumple_dias, d.cumple_dias), eventos: ev };
};
window.ERP_DIAS = (desde, hasta) => {
  const p = (s) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((p(hasta) - p(desde)) / 86400000);
};
/* estado visual unificado: verde pagado, amarillo por vencer, rojo vencido, azul programado, naranja pendiente, gris anulado */
window.ERP_OK = { venc: ['Cumplido'], cuenta: ['Saldado'], orden: ['Finalizada', 'Cerrada'], compra: ['Pagada'], mant: ['Realizado'] };
window.ERP_SIT = (fecha, estado, tipo, cfg, extra) => {
  const C = cfg || window.ERP_CFG_DEF;
  if (['Anulado', 'Anulada', 'Cancelado', 'Cancelada', 'Perdida'].includes(estado)) return { c: 'gris', t: 'ANULADO' };
  if ((window.ERP_OK[tipo] || []).includes(estado)) return { c: 'verde', t: tipo === 'venc' || tipo === 'orden' ? 'CUMPLIDO' : tipo === 'mant' ? 'REALIZADO' : (extra === 'Cobrar' || extra === 'Recibido') ? 'COBRADO' : 'PAGADO' };
  if (estado === 'Rechazado') return { c: 'rojo', t: 'RECHAZADO' };
  if (estado === 'Pendiente de gestión' || estado === 'En revisión') return { c: 'naranja', t: 'PENDIENTE' };
  if (!fecha) return { c: 'naranja', t: 'PENDIENTE' };
  const dias = window.ERP_DIAS(window.SP_HOY(), fecha);
  if (dias < 0) return { c: 'rojo', t: 'VENCIDO', dias };
  if (dias <= C.alta_dias) return { c: 'amarillo', t: dias === 0 ? 'VENCE HOY' : 'POR VENCER', alta: true, dias };
  if (dias <= C.amarillo_dias) return { c: 'amarillo', t: 'POR VENCER', dias };
  return { c: 'azul', t: 'PROGRAMADO', dias };
};


dash.calc('cumpleanos', {
  title: 'Cumpleaños del personal',
  description: 'Próximo cumpleaños, días que faltan y edad que cumple cada empleado activo o de licencia, según la fecha de nacimiento del legajo.',
  inputs: ['legajos'],
  fn: (legajos) => {
    const hoy = window.SP_HOY(), y = Number(hoy.slice(0, 4));
    return (legajos || []).filter((r) => r.fecha_nac && r.estado !== 'Baja').map((r) => {
      const md = r.fecha_nac.slice(5, 10);
      const ajusta = (yy) => (md === '02-29' && !((yy % 4 === 0 && yy % 100 !== 0) || yy % 400 === 0) ? `${yy}-02-28` : `${yy}-${md}`);
      let prox = ajusta(y);
      if (prox < hoy) prox = ajusta(y + 1);
      return { id: r.id, nombre: `${r.nombre || ''} ${r.apellido || ''}`.trim(), sector: r.sector || '', estacion: r.estacion || '', fecha_nac: r.fecha_nac, mes: Number(md.slice(0, 2)), dia: Number(md.slice(3, 5)), proximo: prox, dias: window.ERP_DIAS(hoy, prox), edad: Number(prox.slice(0, 4)) - Number(r.fecha_nac.slice(0, 4)) };
    }).sort((a, b) => a.dias - b.dias);
  },
});

const ERP_HASH = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return 'n' + (h >>> 0).toString(36); };
dash.calc('notificaciones', {
  title: 'Centro de notificaciones',
  description: 'Avisos de todos los módulos (planes de pago, vencimientos, cuentas, flota, órdenes, compras, carga diaria de ventas por turno y cumpleaños) con su prioridad, fecha límite y estado de gestión. Los anticipos y eventos activos salen de la configuración de avisos.',
  inputs: ['alertas', 'cumpleanos', 'config', 'notif_estado', 'ordenes_trabajo', 'ordenes_compra', 'ventas_fisicas', 'legajos', 'recibos', 'haberes_periodos'],
  fn: (alertas, cumple, config, estados, ot, oc, vf, legajos, recibos, perHab) => {
    const C = window.ERP_CFG(config), hoy = window.SP_HOY();
    const est = Object.fromEntries((estados || []).map((r) => [r.id, r]));
    const f = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
    const out = [];
    const push = (ev, n) => {
      const cfg = C.eventos[ev] || { activo: true, prioridad: 'Automática' };
      if (cfg.activo === false && !cfg.obligatoria) return;
      const id = ERP_HASH(`${ev}|${n.clave || n.titulo + n.descripcion}`);
      const e = est[id] || {};
      let estado = e.estado || 'Pendiente';
      if (estado !== 'Resuelta' && n.limite && n.limite < hoy) estado = estado === 'Pendiente' ? 'Vencida' : estado;
      out.push({ id, evento: ev, destinatarios: cfg.destinatarios || [], obligatoria: !!cfg.obligatoria, ...n, prioridad: cfg.prioridad && cfg.prioridad !== 'Automática' ? cfg.prioridad : n.prioridad, estado, gestion_fecha: e.fecha || '', gestion_usuario: e.usuario || '' });
    };
    const mapa = { Vencimientos: ['venc', 'adm-venc'], 'Por cobrar': ['cuentas', 'fac-pend'], 'Por pagar': ['cuentas', 'compras-pend'], Flota: ['flota', 'flota-venc'], Planes: ['planes', 'fin-planes'], Clientes: ['venc', 'adm-cli'], Proveedores: ['venc', 'adm-prov'], 'Órdenes de Trabajo': ['ordenes', 'ot-ordenes'] };
    (Array.isArray(alertas) ? alertas : []).forEach((a) => {
      const [ev, ir] = mapa[a.modulo] || ['venc', 'adm-venc'];
      const pasado = a.fecha && a.fecha < hoy;
      push(ev, { titulo: a.modulo === 'Clientes' || a.modulo === 'Proveedores' ? (pasado ? `Seguimiento ${a.modulo === 'Clientes' ? 'de cliente' : 'de proveedor'} atrasado` : `Seguimiento ${a.modulo === 'Clientes' ? 'de cliente' : 'de proveedor'} agendado`) : `${a.modulo}: ${pasado ? 'vencido' : 'próximo vencimiento'}`, descripcion: a.texto, modulo: a.modulo, ir, fecha: a.fecha || hoy, limite: a.fecha || '', prioridad: pasado ? 'Crítica' : a.nivel === 'alta' ? 'Alta' : (a.fecha && window.ERP_DIAS(hoy, a.fecha) <= C.alta_dias ? 'Alta' : 'Media'), clave: a.texto });
    });
    const maxCu = Math.max(0, ...C.cumple_dias);
    (cumple || []).forEach((r) => {
      if (r.dias > maxCu) return;
      const etapa = Math.min(...C.cumple_dias.filter((x) => x >= r.dias));
      push('cumple', { titulo: r.dias === 0 ? `Hoy cumple años ${r.nombre}` : r.dias === 1 ? `Mañana cumple años ${r.nombre}` : `${r.nombre} cumple años en ${r.dias} días`, descripcion: `${r.sector || 'Sin sector'}${r.estacion ? ' · ' + r.estacion : ''} · ${f(r.proximo)} · cumple ${r.edad}`, modulo: 'RRHH', ir: 'rrhh-cumple', fecha: r.proximo, limite: r.proximo, prioridad: r.dias === 0 ? 'Media' : 'Informativa', clave: `${r.id}|${r.proximo}|${etapa}` });
    });
    const venceDoc = (rows, ev, ok, campo, mod, ir, titulo, desc) => (rows || []).forEach((r) => {
      if (ok.includes(r.estado) || ['Anulado', 'Anulada', 'Cancelada'].includes(r.estado) || !r[campo]) return;
      const d = window.ERP_DIAS(hoy, r[campo]);
      if (d > C.amarillo_dias) return;
      push(ev, { titulo: `${titulo}${d < 0 ? ' vencida' : d === 0 ? ' vence hoy' : ` vence en ${d} día(s)`}`, descripcion: desc(r), modulo: mod, ir, fecha: r[campo], limite: r[campo], prioridad: d < 0 ? 'Crítica' : d <= C.alta_dias ? 'Alta' : 'Media', clave: `${r.id}|${r[campo]}` });
    });
    venceDoc(ot, 'ordenes', ['Finalizada', 'Cerrada'], 'limite', 'Órdenes de Trabajo', 'ot-ordenes', 'Orden de trabajo', (r) => `${r.numero ? `${r.numero} · ` : ''}${r.titulo || ''} · ${r.estacion || ''}${r.responsable ? ' · ' + r.responsable : ''}`);
    venceDoc(oc, 'compras', ['Pagada'], 'fecha_pago', 'Compras', 'compras-oc', 'Pago de orden de compra', (r) => `${r.proveedor || ''} · ${window.SP.m(Number(r.monto) || 0)}`);
    /* carga diaria de ventas por turno: un aviso por estación mientras tenga turnos vencidos sin cargar (solo para quien la carga o la controla) */
    const PT = window.ERP_PERMISOS, TU = window.TURNOS;
    if (TU && PT && PT.lee('ventas_fisicas') && (PT.general || PT.edita('ventas_fisicas'))) {
      const d = new Date(), ahora = `${hoy}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const pend = TU.pendientes(vf, (Array.isArray(config) ? config : []).find((r) => r.id === 'turnos'), ahora);
      TU.ESTACIONES.forEach((e) => {
        const mios = pend.filter((p) => p.estacion === e); if (!mios.length) return;
        const dias = TU.porDia(mios), viejo = mios[0].fecha, ultimo = mios[mios.length - 1];
        push('turnos', { titulo: `Falta cargar ventas por turno: ${e}`, descripcion: `${mios.length} turno(s) sin cargar${viejo < hoy ? ` desde el ${f(viejo)}` : ' de hoy'} · ${dias.slice(-3).map((x) => `${f(x.fecha).slice(0, 5)}: ${x.turnos.join(', ')}`).join(' · ')}`, modulo: 'Ventas', ir: 'caja-ventas', fecha: viejo, limite: viejo, prioridad: viejo < hoy ? 'Crítica' : 'Alta', clave: `${e}|${ultimo.fecha}|${ultimo.turno}` });
      });
    }
    /* recibos de haberes (fase 8): desde el día configurado de cada mes, si faltan recibos del mes anterior (para quien los carga o los controla) */
    const HB = window.HABERES;
    if (HB && PT && PT.lee('recibos') && PT.lee('legajos')) {
      const aj = (perHab || []).find((r) => r.id === 'ajustes') || {};
      const a = HB.aviso(legajos || [], recibos || [], hoy, Number(aj.dia_aviso) || HB.DIA_AVISO);
      if (a) push('recibos', { titulo: `Faltan ${a.cantidad} recibo${a.cantidad === 1 ? '' : 's'} de haberes de ${HB.periodoTexto(a.periodo)}`, descripcion: `${a.personas.slice(0, 6).join(' · ')}${a.personas.length > 6 ? ' …' : ''}`, modulo: 'RRHH', ir: 'rrhh-costo', fecha: hoy, limite: '', prioridad: 'Alta', clave: `${a.periodo}|${a.cantidad}` });
    }
    const pr = { 'Crítica': 0, Alta: 1, Media: 2, Baja: 3, Informativa: 4 };
    return out.sort((a, b) => (pr[a.prioridad] - pr[b.prioridad]) || String(a.limite || '9').localeCompare(String(b.limite || '9')));
  },
});
