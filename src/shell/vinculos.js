/**
 * Vínculo de los comprobantes con su cliente o proveedor por código (tercero_id), además del nombre,
 * y antigüedad de la deuda de clientes.
 */
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const filas = (id) => { const d = window.dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
const num = (v) => { const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const plata = (v) => (window.SP && window.SP.$ ? window.SP.$(v) : `$ ${Math.round(v).toLocaleString('es-AR')}`);
/* «S.A.», «S. A.» y «SA» son la misma sigla: se juntan antes de comparar (igual que en la carga desde Excel del servidor) */
const sinPuntosSocietarios = (t) => t.replace(/\bS\.\s?(A\.\s?S|R\.\s?L|A|H|C)\.?(?=\s|$)/g, (m) => m.replace(/[.\s]/g, ''));
export const clave = (s) => sinPuntosSocietarios(String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()).replace(/[^A-Z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');

/** Qué campo tiene el nombre y en qué padrón buscarlo, según el comprobante. */
export const DONDE = {
  facturas: (r) => ['tercero', r.tipo === 'Emitida' ? 'clientes' : 'proveedores'],
  cuentas: (r) => ['tercero', r.tipo === 'Cobrar' ? 'clientes' : 'proveedores'],
  egresos: () => ['beneficiario', 'proveedores'],
};
const COL_REAL = {};

/** Busca el código del tercero por nombre (sin importar orden de palabras, tildes ni mayúsculas). */
export const buscarTercero = (padron, nombre) => {
  const k = clave(nombre); if (!k) return null;
  const r = padron.find((x) => clave(x.razon_social) === k);
  return r ? r.id : null;
};

let servidor = null; // función del servidor que vincula gastos y comprobantes (no se escriben desde la pantalla)

export function montarVinculos(role, ctx) {
  const ERP = window.ERP;
  if (ctx && ctx.llamar) servidor = ctx.llamar('vincularTercero');
  ERP.antes = ERP.antes || {};
  Object.entries(DONDE).forEach(([ds, donde]) => {
    const previo = ERP.antes[ds];
    ERP.antes[ds] = (fila, prev, edicion) => {
      if (previo) previo(fila, prev, edicion);
      const r = { ...prev, ...fila }; const [campo, padron] = donde(r);
      if (!(campo in fila)) return;
      const id = buscarTercero(filas(padron), fila[campo]);
      fila.tercero_id = id || '';
    };
  });

  /* antigüedad de la deuda de clientes, en Clientes */
  const tabla = document.getElementById('tabla-cli');
  if (!tabla) return;
  if (window.ERP_PERMISOS && !window.ERP_PERMISOS.leeArea('pagos')) return; // se arma con facturas y cuentas: solo para quien las lee
  const card = el('div', 'sp-card sp-tw sp-gap vl-aging'); card.dataset.draw = 'vl_aging';
  tabla.after(card);
  const TRAMOS = [['por_vencer', 'Por vencer'], ['d30', '1 a 30 días'], ['d60', '31 a 60'], ['d90', '61 a 90'], ['mas', 'Más de 90']];
  window.dash.draw('vl_aging', (box) => {
    const hoy = new Date().toISOString().slice(0, 10);
    const cli = filas('clientes').filter((r) => !ERP.operaEn || ERP.operaEn(r));
    const porId = Object.fromEntries(cli.map((c) => [c.id, c]));
    const porClave = Object.fromEntries(cli.map((c) => [clave(c.razon_social), c]));
    // los mismos renglones y saldos de Facturación › Pendientes de cobro
    const pend = window.ERP_LIBRO.pendientes('Emitida', { comprobantes: filas('facturas'), cuentas: filas('cuentas') }, hoy).map((p) => ({ r: p.r, imp: p.saldo, vence: p.vence, nombre: p.tercero }));
    const acc = {};
    pend.forEach((x) => {
      const c = porId[x.r.tercero_id] || porClave[clave(x.nombre)]; if (!c) return;
      const o = (acc[c.id] ??= { c, total: 0, por_vencer: 0, d30: 0, d60: 0, d90: 0, mas: 0 });
      const dias = x.vence ? Math.floor((new Date(hoy) - new Date(String(x.vence).slice(0, 10))) / 864e5) : 0;
      const k = dias <= 0 ? 'por_vencer' : dias <= 30 ? 'd30' : dias <= 60 ? 'd60' : dias <= 90 ? 'd90' : 'mas';
      o[k] += x.imp; o.total += x.imp;
    });
    const lista = Object.values(acc).sort((a, b) => b.total - a.total);
    box.replaceChildren(el('h3', null, 'Antigüedad de la deuda de clientes'));
    if (!lista.length) { box.append(el('p', 'gs-vacio', 'Ningún cliente tiene comprobantes pendientes de cobro.')); return; }
    const t = el('table', 'sp-table gs-left'); const th = el('thead'); const trh = el('tr');
    ['Cliente', 'Estación', ...TRAMOS.map(([, n]) => n), 'Total'].forEach((x, i) => trh.append(el('th', i > 1 ? 'gs-num' : null, x))); th.append(trh);
    const tb = el('tbody');
    const tot = { total: 0 }; TRAMOS.forEach(([k]) => { tot[k] = 0; });
    lista.forEach((o) => {
      const tr = el('tr', 'cf-fila'); tr.title = 'Tocá para abrir la ficha';
      tr.onclick = () => ERP.abrirTercero && ERP.abrirTercero('clientes', o.c.id);
      tr.append(el('td', null, o.c.razon_social), el('td', null, o.c.estacion || ''));
      TRAMOS.forEach(([k]) => { tot[k] += o[k]; tr.append(el('td', `gs-num${o[k] && k !== 'por_vencer' ? ' vl-mal' : ''}`, o[k] ? plata(o[k]) : '—')); });
      tot.total += o.total; tr.append(el('td', 'gs-num', plata(o.total)));
      tb.append(tr);
    });
    const tf = el('tr', 'vl-total'); tf.append(el('td', null, 'Total'), el('td'));
    TRAMOS.forEach(([k]) => tf.append(el('td', 'gs-num', tot[k] ? plata(tot[k]) : '—'))); tf.append(el('td', 'gs-num', plata(tot.total)));
    tb.append(tf); t.append(th, tb); box.append(t);
    box.append(el('p', 'sp-note', 'Días contados desde el vencimiento de cada comprobante pendiente, por su saldo (lo ya cobrado no cuenta). Es la misma cuenta de Facturación › Pendientes de cobro.'));
  });
  void role; void COL_REAL;
}

/** Completa tercero_id en los comprobantes cargados antes de este cambio. Devuelve cuántos actualizó y cuáles quedaron sin vincular. */
export async function vincularExistentes() {
  const db = await window.ERP.db();
  let hechos = 0; const sueltos = [];
  for (const [ds, donde] of Object.entries(DONDE)) {
    for (const r of filas(ds)) {
      const [campo, padron] = donde(r);
      if (!r[campo] || r.origen === 'Archivo') continue;
      const id = buscarTercero(filas(padron), r[campo]);
      if (!id) { sueltos.push(`${r.id} (${r[campo]})`); continue; }
      if (r.tercero_id === id) continue;
      // gastos y comprobantes se guardan solo por el servidor (fase 5); las cuentas cargadas a mano siguen por acá
      if (ds === 'cuentas') await db.doc(`data/erp/${COL_REAL[ds] || ds}/${r.id}`).update({ tercero_id: id });
      else if (ds === 'facturas' && r.clave) continue; // un comprobante de la fase 5 ya nace con su ficha
      else if (servidor) await servidor({ col: ds, id: r.id, tercero_id: id });
      else continue;
      hechos += 1;
    }
  }
  return { hechos, sueltos };
}
