/**
 * Cartera de clientes (CRM): la lista de Clientes muestra saldo, deuda vencida y seguimiento
 * (último y próximo contacto) y se filtra por segmento con un toque.
 * Los importes salen de la misma cuenta que usa la ficha del cliente (`reunir`), así no hay dos números distintos.
 * Solo lee: las gestiones se registran desde la ficha.
 */
import { reunir } from './cliente.js';

const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const filas = (id) => { const d = window.dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
const corto = (v) => { const a = Math.abs(v); const s = a >= 1e6 ? `${(a / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 })} M` : a >= 1e3 ? `${Math.round(a / 1e3).toLocaleString('es-AR')} mil` : Math.round(a).toLocaleString('es-AR'); return `$ ${s}`; };
const dia = (v) => String(v || '').slice(0, 10);

export const SEGMENTOS = [
  ['todos', 'Todos', 'Toda la cartera', () => true],
  ['contactar', 'A contactar', 'Contacto agendado para hoy o atrasado', (r, hoy) => r._activo && !!r._proximo && r._proximo <= hoy],
  ['vencida', 'Con deuda vencida', 'Comprobantes vencidos sin cobrar', (r) => r._vencido > 0],
  ['saldo', 'Con saldo a cobrar', 'Tienen comprobantes pendientes', (r) => r._saldo > 0],
  ['quietos', 'Sin movimientos · 90 días', 'Activos sin comprobantes en los últimos 90 días', (r, hoy, hace90) => r._activo && (!r._ultimo || r._ultimo < hace90)],
  ['incompletos', 'Sin teléfono ni correo', 'No hay cómo contactarlos: completá los datos', (r) => r._activo && !String(r.telefono || '').trim() && !String(r.email || '').trim()],
];

/** Clientes con los datos calculados de cartera. Los campos calculados empiezan con «_» y nunca se guardan. */
export const cartera = (clientes) => clientes.map((t) => {
  const d = reunir('clientes', t);
  return { ...t, ultimo_contacto: dia(t.ultimo_contacto), proximo_contacto: dia(t.proximo_contacto), _saldo: Math.round(d.saldo * 100) / 100 || null, _vencido: Math.round(d.vencido * 100) / 100 || null, _ultimo: d.ultimo, _proximo: dia(t.proximo_contacto), _activo: (t.estado || 'Activo') !== 'Inactivo' };
});

export function montarCRM(datos) {
  const E = window.ERP; if (!E) return;
  E.crmSeg = E.crmSeg || 'todos';
  const fechas = () => { const hoy = window.SP_HOY(); return [hoy, window.SP_MAS_DIAS(hoy, -90)]; };
  let memo = null; // la cartera se calcula una vez por cambio de datos
  const lista = () => { if (!memo) memo = cartera(filas('clientes')); return memo; };

  /* la tabla genérica de Clientes pasa por acá: agrega los datos de cartera y aplica el segmento elegido */
  E.preparar = E.preparar || {};
  E.preparar.clientes = () => { const [hoy, hace90] = fechas(); const seg = SEGMENTOS.find((s) => s[0] === E.crmSeg) || SEGMENTOS[0]; return lista().filter((r) => seg[3](r, hoy, hace90)); };

  const elegir = (k) => { E.crmSeg = k; window.dash.draw('crm_panel'); window.dash.draw('tb_store'); };
  E.crmElegir = elegir;

  window.dash.draw('crm_panel', (box) => {
    const [hoy, hace90] = fechas();
    const rows = lista().filter((r) => !E.enUnidad || E.enUnidad(r));
    const segs = el('div', 'crm-segs'); segs.setAttribute('role', 'group'); segs.setAttribute('aria-label', 'Segmentos de la cartera');
    SEGMENTOS.forEach(([k, tit, ayuda, fn]) => {
      const de = rows.filter((r) => fn(r, hoy, hace90));
      const b = el('button', `crm-seg${E.crmSeg === k ? ' on' : ''}${(k === 'vencida' || k === 'contactar') && de.length ? ' mal' : ''}`); b.type = 'button'; b.title = ayuda; b.setAttribute('aria-pressed', String(E.crmSeg === k));
      const suma = k === 'vencida' ? de.reduce((a, r) => a + r._vencido, 0) : k === 'saldo' ? de.reduce((a, r) => a + r._saldo, 0) : null;
      b.append(el('span', 'crm-seg-t', tit), el('strong', null, suma != null ? corto(suma) : String(de.length)), el('span', 'crm-seg-s', suma != null ? `${de.length} ${de.length === 1 ? 'cliente' : 'clientes'}` : k === 'todos' ? `${rows.filter((r) => r._activo).length} activos` : ayuda));
      b.addEventListener('click', () => elegir(k));
      segs.append(b);
    });
    box.replaceChildren(segs);
  });

  let pend = false;
  datos.alCambiar(() => {
    memo = null;
    if (pend) return; pend = true;
    requestAnimationFrame(() => { pend = false; if (E.nav && E.nav.sub === 'adm-cli') { window.dash.draw('crm_panel'); window.dash.draw('tb_store'); } });
  });
}
