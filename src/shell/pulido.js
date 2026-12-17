/**
 * Ajustes de uso: los formularios de carga empiezan plegados (se ve primero la información)
 * y se abren al tocar su título, al editar un registro o cuando el sistema lleva a ellos.
 */
const ABIERTOS = new Set(['form-avisos']); // formularios que se muestran siempre abiertos

export function montarPulido() {
  const abrir = (f) => { if (!f.classList.contains('gs-plegado')) return; f.classList.remove('gs-plegado'); const h = f.querySelector(':scope > h3'); if (h) h.setAttribute('aria-expanded', 'true'); };
  const cerrar = (f) => { f.classList.add('gs-plegado'); const h = f.querySelector(':scope > h3'); if (h) h.setAttribute('aria-expanded', 'false'); };
  document.querySelectorAll('form.gs-form[data-ds]').forEach((f) => {
    if (ABIERTOS.has(f.id)) return;
    const h = f.querySelector(':scope > h3'); if (!h) return;
    h.classList.add('gs-form-tit'); h.tabIndex = 0; h.setAttribute('role', 'button');
    h.title = 'Mostrar u ocultar el formulario';
    const alternar = () => (f.classList.contains('gs-plegado') ? abrir(f) : cerrar(f));
    h.addEventListener('click', alternar);
    h.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(); } });
    f.addEventListener('gs-cargado', () => abrir(f));
    f.addEventListener('focusin', (e) => { if (e.target !== h && !e.target.closest('.gs-ocr')) abrir(f); });
    new MutationObserver(() => { if (f.classList.contains('gs-form-edit')) abrir(f); }).observe(f, { attributes: true, attributeFilter: ['class'] });
    cerrar(f);
  });
  /* avisos flotantes: al guardar, al no poder guardar y al cambiar un estado */
  const caja = document.createElement('div'); caja.className = 'r-avisos'; caja.setAttribute('role', 'status'); caja.setAttribute('aria-live', 'polite');
  document.body.appendChild(caja);
  const avisar = (texto, error) => {
    const a = document.createElement('div'); a.className = `r-aviso${error ? ' err' : ''}`; a.textContent = texto;
    caja.appendChild(a);
    while (caja.children.length > 3) caja.firstChild.remove();
    setTimeout(() => { a.classList.add('sale'); setTimeout(() => a.remove(), 260); }, error ? 6000 : 3200);
  };
  window.ERP_AVISAR = avisar;
  new MutationObserver((ms) => ms.forEach((m) => {
    const t = m.target;
    if (m.oldValue === null || t.hidden || !t.classList) return;
    if (t.classList.contains('gs-saved')) avisar(t.textContent.trim() || 'Guardado.', /sin el adjunto/.test(t.textContent));
    else if (t.classList.contains('gs-unsaved')) avisar(t.textContent.trim() || 'No se guardó.', true);
  })).observe(document.body, { attributes: true, attributeFilter: ['hidden'], attributeOldValue: true, subtree: true });
  if (window.ERP && typeof window.ERP.cambiarEstado === 'function') {
    const cambiar = window.ERP.cambiarEstado;
    window.ERP.cambiarEstado = async (ds, fila, estado, extra) => { const r = await cambiar(ds, fila, estado, extra); avisar(`Estado actualizado: ${estado} · ${(fila && fila.id) || ''}`); return r; };
  }

  /* botón para volver arriba en páginas largas */
  const arriba = document.createElement('button'); arriba.type = 'button'; arriba.className = 'r-arriba'; arriba.title = 'Volver arriba'; arriba.setAttribute('aria-label', 'Volver arriba');
  arriba.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  arriba.addEventListener('click', () => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  document.body.appendChild(arriba);
  let pend = false;
  window.addEventListener('scroll', () => { if (pend) return; pend = true; requestAnimationFrame(() => { arriba.classList.toggle('ver', window.scrollY > 700); pend = false; }); }, { passive: true });

  // cuando el sistema lleva a un formulario (por ejemplo «Registrar pago» o «Planificar un cheque»), se abre
  const original = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (...a) { if (this.matches && this.matches('form.gs-form')) abrir(this); return original.apply(this, a); };
}
