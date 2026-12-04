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
  // cuando el sistema lleva a un formulario (por ejemplo «Registrar pago» o «Planificar un cheque»), se abre
  const original = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (...a) { if (this.matches && this.matches('form.gs-form')) abrir(this); return original.apply(this, a); };
}
