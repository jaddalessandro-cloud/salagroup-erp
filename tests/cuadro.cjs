/**
 * Ayudante de las pruebas de pantalla para el cuadro único de confirmación (src/shell/cimientos.js).
 * Cada cuadro que aparece queda anotado en window.__cf.vistos (título, texto, botón, foco, si pide motivo) y,
 * según window.__cf.modo, se confirma solo ('aceptar'), se cancela ('cancelar') o se deja abierto ('manual').
 * Si el cuadro pide marcar una casilla (confirmación reforzada), se marca salvo que window.__cf.tilde sea false.
 * Un cuadro nativo del navegador (alert, confirm, prompt) es una falla: no tiene que quedar ninguno.
 */
const instalar = async (ctx) => ctx.addInitScript(() => {
  window.__cf = { modo: 'aceptar', motivo: 'Motivo de la prueba integral', vistos: [] };
  new MutationObserver(() => {
    const d = document.querySelector('dialog.cf-dlg[open]:not([data-visto])'); if (!d) return;
    d.dataset.visto = '1';
    const a = document.activeElement;
    window.__cf.vistos.push({ titulo: (d.querySelector('#cf-tit') || {}).textContent || '', quitar: d.classList.contains('cf-quitar'), texto: d.innerText || d.textContent || '', boton: (d.querySelector('.cf-si') || {}).textContent || '', cancelar: (d.querySelector('.cf-no') || {}).textContent || '', foco: a ? a.className : '', motivo: !!d.querySelector('textarea[name="motivo"]'), tilde: (d.querySelector('.cf-tilde') || {}).textContent || '', rojo: !!d.querySelector('.cf-si.cf-rojo') });
    if (window.__cf.modo === 'manual') return;
    setTimeout(() => {
      if (!d.isConnected) return;
      if (window.__cf.modo === 'cancelar') { d.querySelector('.cf-no').click(); return; }
      const m = d.querySelector('textarea[name="motivo"]'); if (m) m.value = window.__cf.motivo;
      const t = d.querySelector('.cf-tilde input'); if (t && window.__cf.tilde !== false) t.checked = true; // la confirmación reforzada (cambio de CBU) pide marcar una casilla
      d.querySelector('.cf-si').click();
    }, 30);
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
});
/** los cuadros nativos del navegador se rechazan y quedan anotados como error */
const sinNativos = (p, errores) => p.on('dialog', (d) => { errores.push(`cuadro del navegador (${d.type()}): ${d.message()}`); d.dismiss().catch(() => {}); });
const vistos = (p) => p.evaluate(() => window.__cf.vistos);
const ultimo = async (p) => { const v = await vistos(p); return v[v.length - 1] || null; };
const modo = (p, m) => p.evaluate((m) => { window.__cf.modo = m; }, m);
/** escrituras que no pasaron por el cuadro (la guardia del sistema): tiene que venir vacía */
const sinConfirmar = (p) => p.evaluate(() => (window.ERP_SIN_CONFIRMAR || []).map((x) => `${x.op} ${x.ruta}`));
module.exports = { instalar, sinNativos, vistos, ultimo, modo, sinConfirmar };
