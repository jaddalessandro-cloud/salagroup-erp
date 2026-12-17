/**
 * Control de datos (inconsistencias que conviene corregir) y tablas legibles en el celular.
 */
import { clave, buscarTercero, vincularExistentes, DONDE } from './vinculos.js';

const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const filas = (id) => { const d = window.dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
const fecha = (s) => { const t = String(s || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(t) ? `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)}` : ''; };
const masDias = (iso, n) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

/** CUIT/CUIL argentino: 11 dígitos con dígito verificador. */
export const cuitValido = (s) => {
  const d = String(s || '').replace(/\D/g, '');
  if (d.length !== 11) return false;
  const p = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = p.reduce((a, x, i) => a + x * Number(d[i]), 0);
  let v = 11 - (suma % 11); if (v === 11) v = 0; if (v === 10) v = 9;
  return v === Number(d[10]);
};

/** Lista de problemas: [{ grupo, texto, abrir? }] */
export const revisar = () => {
  const hoy = new Date().toISOString().slice(0, 10);
  const out = [];
  ['clientes', 'proveedores'].forEach((p) => {
    const vistos = {};
    filas(p).forEach((r) => {
      if (r.cuit && !cuitValido(r.cuit)) out.push({ grupo: 'CUIT inválido', texto: `${r.razon_social} (${r.cuit})`, abrir: [p, r.id] });
      const k = clave(r.razon_social); if (!k) return;
      if (vistos[k]) out.push({ grupo: `${p === 'clientes' ? 'Clientes' : 'Proveedores'} repetidos`, texto: `${r.razon_social} (${r.id}) parece el mismo que ${vistos[k].razon_social} (${vistos[k].id})`, abrir: [p, r.id] });
      else vistos[k] = r;
    });
  });
  const fac = filas('facturas').filter((r) => !/anulad/i.test(r.estado || ''));
  const vistasF = {};
  fac.forEach((r) => {
    if (r.numero) { const k = `${r.tipo}|${r.comprobante}|${String(r.numero).replace(/\D/g, '')}|${clave(r.tercero)}`; if (vistasF[k]) out.push({ grupo: 'Facturas repetidas', texto: `${r.comprobante || 'Factura'} ${r.numero} de ${r.tercero}: ${vistasF[k]} y ${r.id}` }); else vistasF[k] = r.id; }
    if (!['Pagada', 'Cobrada'].includes(r.estado) && !r.vence) out.push({ grupo: 'Facturas pendientes sin vencimiento', texto: `${r.id} · ${r.tercero || ''} · ${fecha(r.fecha)}` });
  });
  filas('cheques_todos').forEach((r) => {
    if (['Emitido', 'Entregado'].includes(r.estado) && r.fecha_debito && r.fecha_debito < masDias(hoy, -2)) out.push({ grupo: 'Cheques emitidos vencidos sin confirmar el débito', texto: `${r.id} · ${r.beneficiario || ''} · ${fecha(r.fecha_debito)}` });
    if (['Pendiente de cobro', 'Depositado'].includes(r.estado) && r.fecha_debito && r.fecha_debito < masDias(hoy, -3)) out.push({ grupo: 'Cheques recibidos vencidos sin confirmar la acreditación', texto: `${r.id} · ${r.beneficiario || ''} · ${fecha(r.fecha_debito)}` });
  });
  const repite = window.SP_CTA_REPITE ? window.SP_CTA_REPITE(filas('facturas')) : () => null;
  filas('cuentas').filter((r) => !['Saldado'].includes(r.estado) && !/anulad/i.test(r.estado || '')).forEach((r) => { const f = repite(r); if (f) out.push({ grupo: 'Cuentas corrientes que repiten una factura (no se suman)', texto: `${r.id} · ${r.tercero || ''} · ${r.comprobante || ''} repite ${f}. Conviene anularla: el saldo ya está en la factura.` }); });
  /* cargas a mano que podrían ser el mismo movimiento: no tienen vínculo entre sí y el flujo de fondos las contaría dos veces */
  const vivo = (r) => !/anulad/i.test(r.estado || '');
  const mismo = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.01 && (Number(a) || 0) > 0;
  const egr = filas('egresos').filter(vivo), chq = filas('cheques_reg').filter(vivo), caja = filas('caja').filter(vivo);
  egr.filter((e) => !e.origen_id && /cheq/i.test(e.medio || '')).forEach((e) => {
    const c = chq.find((x) => x.direccion !== 'Recibido' && !x.factura_id && mismo(x.importe, e.importe));
    if (c) out.push({ grupo: 'Egresos pagados con cheque que coinciden con un cheque emitido', texto: `${e.id} · ${e.concepto || ''} y el cheque ${c.id}${c.numero ? ` n.º ${c.numero}` : ''} tienen el mismo importe. Si son el mismo pago, el flujo de fondos lo cuenta dos veces.` });
  });
  egr.filter((e) => e.estado === 'Pagado' && /efectivo/i.test(e.medio || '')).forEach((e) => {
    const c = caja.find((x) => ['Egreso', 'Retiro'].includes(x.tipo) && x.fecha === e.fecha && mismo(x.importe, e.importe));
    if (c) out.push({ grupo: 'Egresos en efectivo que coinciden con un movimiento de caja', texto: `${e.id} · ${e.concepto || ''} y el movimiento de caja ${c.id} son del ${fecha(e.fecha)} y del mismo importe. Si son el mismo pago, el flujo de fondos lo cuenta dos veces.` });
  });
  let sueltos = 0;
  // solo los que se pueden vincular: el nombre coincide con un cliente o proveedor cargado (un nombre libre, como el banco de una cuota, no es un error)
  Object.entries(DONDE).forEach(([ds, donde]) => filas(ds).forEach((r) => { const [campo, padron] = donde(r); if (r[campo] && !r.tercero_id && r.origen !== 'Archivo' && vivo(r) && buscarTercero(filas(padron), r[campo])) sueltos += 1; }));
  if (sueltos) out.push({ grupo: 'Comprobantes sin vincular a un cliente o proveedor', texto: `${sueltos} comprobantes tienen el nombre pero no el código. Tocá «Vincular comprobantes existentes».`, vincular: true });
  return out;
};

export function montarControl(role) {
  const editor = role === 'admin' || role === 'gerencia';
  const sec = document.getElementById('adm-config');
  if (sec && editor) {
    const card = el('div', 'sp-card sp-gap ct-card'); card.dataset.draw = 'ct_control';
    const h2 = el('h2', null, 'Control de datos');
    sec.prepend(h2, card);
    let ocupado = false;
    window.dash.draw('ct_control', (box) => {
      if (ocupado) return;
      const lista = revisar();
      box.replaceChildren();
      if (!lista.length) { box.append(el('p', 'ct-ok', 'Sin inconsistencias: los datos cargados pasan todos los controles.')); }
      else {
        box.append(el('p', 'sp-take gs-take-s', `${lista.length} ${lista.length === 1 ? 'punto para revisar' : 'puntos para revisar'}. Corregirlos evita saldos y alertas equivocados.`));
        const grupos = {}; lista.forEach((x) => { (grupos[x.grupo] ??= []).push(x); });
        Object.entries(grupos).forEach(([g, items]) => {
          const d = el('details', 'ct-grupo'); const s = el('summary', null, `${g} (${items.length})`); d.append(s);
          const ul = el('ul', 'ct-lista');
          items.slice(0, 50).forEach((x) => {
            const li = el('li', null, x.texto);
            if (x.abrir && window.ERP.abrirTercero) { const b = el('button', 'gs-act', 'Abrir'); b.type = 'button'; b.onclick = () => window.ERP.abrirTercero(...x.abrir); li.append(' ', b); }
            if (x.vincular) {
              const b = el('button', 'gs-btn', 'Vincular comprobantes existentes'); b.type = 'button';
              b.onclick = async () => {
                if (!(await window.ERP_CONFIRMAR({ tipo: 'modificar', titulo: 'Vincular comprobantes', accion: 'Vas a **vincular** los comprobantes ya cargados con su cliente o proveedor.', consecuencias: ['A cada comprobante se le anota el código del cliente o proveedor que coincide por nombre.', 'No cambia ningún importe, fecha ni estado.', 'Los que no coincidan con nadie quedan como están, y se listan.'], boton: 'Vincular comprobantes' }))) return;
                ocupado = true; b.disabled = true; b.textContent = 'Vinculando…';
                try { const r = await vincularExistentes(); window.ERP_AVISAR && window.ERP_AVISAR(`${r.hechos} comprobantes vinculados${r.sueltos.length ? `; ${r.sueltos.length} sin cliente o proveedor con ese nombre` : ''}.`); }
                catch (e) { window.ERP_AVISAR && window.ERP_AVISAR(window.ERP.motivo(e), true); }
                ocupado = false; window.dash.draw('ct_control');
              };
              li.append(el('br'), b);
            }
            ul.append(li);
          });
          d.append(ul); box.append(d);
        });
      }
      box.append(el('p', 'sp-note', 'Revisa CUIT (dígito verificador), clientes y proveedores repetidos, facturas repetidas o sin vencimiento, cheques vencidos sin confirmar y comprobantes sin vincular. Se actualiza solo.'));
    });
  }

  /* tablas en el celular: cada celda lleva el título de su columna para mostrarse como tarjeta */
  const etiquetar = () => document.querySelectorAll('table.sp-table').forEach((t) => {
    const ths = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    if (ths.length < 5) return;
    t.classList.add('r-tarjetas');
    t.querySelectorAll('tbody tr').forEach((tr) => {
      if (tr.dataset.etq === String(tr.children.length)) return;
      [...tr.children].forEach((td, i) => { if (td.tagName === 'TD' && ths[i] && !td.hasAttribute('colspan')) td.dataset.label = ths[i]; });
      tr.dataset.etq = String(tr.children.length);
    });
  });
  /* columnas sin ningún dato (todas las filas vacías): se ocultan para que la tabla entre en pantalla */
  const vacias = () => document.querySelectorAll('table.sp-table').forEach((t) => {
    const filas = [...t.querySelectorAll('tbody tr')].filter((tr) => !tr.querySelector('td[colspan]'));
    const ths = [...t.querySelectorAll('thead tr:last-child th')];
    if (ths.length < 6 || filas.length === 0 || t.querySelector('thead th[colspan]')) { t.querySelectorAll('.r-vacia').forEach((x) => x.classList.remove('r-vacia')); return; }
    ths.forEach((th, i) => {
      const celdas = filas.map((tr) => tr.children[i]).filter(Boolean);
      const vacia = celdas.length === filas.length && celdas.every((td) => !td.children.length && /^\s*$/.test(td.textContent));
      [th, ...celdas].forEach((x) => x.classList.toggle('r-vacia', vacia));
    });
  });
  let pend = false;
  new MutationObserver(() => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; etiquetar(); vacias(); }); }).observe(document.body, { childList: true, subtree: true });
  etiquetar(); vacias();
}
