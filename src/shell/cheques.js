/**
 * Cheques: separación visual entre emitidos y recibidos y datos obligatorios según el tipo.
 * - Selector arriba (Todos / Emitidos / Recibidos) con cantidad e importe pendiente de cada lado.
 * - En la tabla, el tipo se muestra como etiqueta de color y la fila lleva un borde del mismo color.
 * - En el formulario, los campos obligatorios, las etiquetas y los estados cambian según sea emitido o recibido.
 */
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const plata = (v) => (window.SP && window.SP.$ ? window.SP.$(v) : `$ ${Math.round(v).toLocaleString('es-AR')}`);
const sumar = (a) => a.reduce((s, r) => s + (Number(r.importe) || 0), 0);

const ESTADOS = {
  Emitido: ['Planificado', 'Emitido', 'Entregado', 'Debitado / Pagado', 'Rechazado', 'Anulado'],
  Recibido: ['Pendiente de cobro', 'Depositado', 'Acreditado', 'Entregado', 'Rechazado', 'Anulado'],
};
const PEND = { Emitido: ['Emitido', 'Entregado'], Recibido: ['Pendiente de cobro', 'Depositado'] };

/** Reglas de carga. Devuelve [campo, mensaje] del primer problema, o null. */
export const validarCheque = (v) => {
  const dir = v.direccion === 'Recibido' ? 'Recibido' : 'Emitido';
  const quien = dir === 'Recibido' ? 'el librador (quién firmó el cheque)' : 'el beneficiario';
  if (!v.empresa) return ['empresa', 'Elegí la empresa.'];
  if (!String(v.banco || '').trim()) return ['banco', dir === 'Recibido' ? 'Indicá el banco del cheque recibido.' : 'Indicá el banco de la cuenta emisora.'];
  if (!String(v.beneficiario || '').trim()) return ['beneficiario', `Indicá ${quien}.`];
  if (!(Number(v.importe) > 0)) return ['importe', 'El importe tiene que ser mayor a cero.'];
  if (!v.fecha_pago) return ['fecha_pago', 'Indicá la fecha de pago (vencimiento) del cheque.'];
  const planificado = dir === 'Emitido' && v.estado === 'Planificado';
  if (!planificado) {
    if (!String(v.numero || '').trim()) return ['numero', 'Indicá el número de cheque.'];
    if (!v.fecha_emision) return ['fecha_emision', 'Indicá la fecha de emisión.'];
  }
  if (dir === 'Emitido' && !planificado && !String(v.cuenta || '').trim()) return ['cuenta', 'Indicá la cuenta (Nº o CBU) de la que sale el cheque.'];
  const cuit = String(v.cuit || '').replace(/\D/g, '');
  if (dir === 'Recibido' && !cuit) return ['cuit', 'Indicá el CUIT del librador.'];
  if (cuit && cuit.length !== 11) return ['cuit', 'El CUIT tiene que tener 11 números (por ejemplo 30-12345678-9).'];
  if (v.fecha_emision && v.fecha_pago && v.fecha_pago < v.fecha_emision) return ['fecha_pago', 'La fecha de pago no puede ser anterior a la de emisión.'];
  if (v.fecha_emision && v.fecha_pago) {
    const dias = (new Date(v.fecha_pago) - new Date(v.fecha_emision)) / 864e5;
    if (dias > 360) return ['fecha_pago', 'Un cheque de pago diferido no puede vencer a más de 360 días de la emisión.'];
  }
  return null;
};

export function montarCheques() {
  /* ---------- selector Emitidos / Recibidos ---------- */
  const kpis = document.getElementById('kpis-cheques');
  if (kpis) {
    const tit = kpis.previousElementSibling && kpis.previousElementSibling.previousElementSibling;
    const vista = el('div', 'chq-vista sp-gap'); vista.dataset.draw = 'chq_vista';
    kpis.parentNode.insertBefore(vista, tit && tit.tagName === 'H2' ? tit : kpis);
    const h2Listado = [...document.querySelectorAll('h2')].find((h) => h.textContent.trim() === 'Listado de cheques');
    if (h2Listado) h2Listado.remove();
    window.dash.draw('chq_vista', {
      mount: (box) => {
        box.setAttribute('role', 'tablist'); box.setAttribute('aria-label', 'Ver cheques emitidos o recibidos');
        [['', 'Todos', 'Emitidos y recibidos'], ['Emitido', 'Emitidos', 'que pagamos'], ['Recibido', 'Recibidos', 'que cobramos']].forEach(([v, t, s]) => {
          const b = el('button', `chq-op ${v ? (v === 'Emitido' ? 'emit' : 'rec') : 'todos'}`); b.type = 'button'; b.dataset.v = v; b.setAttribute('role', 'tab');
          const cab = el('span', 'chq-op-t'); cab.append(el('i', 'chq-flecha', v === 'Emitido' ? '↑' : v === 'Recibido' ? '↓' : '⇅'), el('strong', null, t), el('small', null, s));
          b.append(cab, el('span', 'chq-op-v', '—'), el('span', 'chq-op-s', ''));
          b.onclick = () => window.dash.setParams({ chq_dir: v || null });
          box.append(b);
        });
        return true;
      },
      update: (box) => {
        const d = window.dash.data('cheques_todos');
        const p = window.dash.params(); const dir = p.chq_dir || '';
        const filas = d && d.status === 'ok' && Array.isArray(d.data) ? d.data.filter((r) => (!window.ERP.enUnidad || window.ERP.enUnidad(r)) && (!p.chq_emp || r.empresa === p.chq_emp)) : [];
        const hoy = new Date().toISOString().slice(0, 10);
        box.querySelectorAll('.chq-op').forEach((b) => {
          const v = b.dataset.v; b.classList.toggle('activo', v === dir); b.setAttribute('aria-selected', String(v === dir));
          if (!v) { b.querySelector('.chq-op-v').textContent = `${filas.filter((r) => r.estado !== 'Anulado').length} cheques`; b.querySelector('.chq-op-s').textContent = 'Tocá un lado para ver solo esos'; return; }
          const lado = filas.filter((r) => (r.direccion || 'Emitido') === v);
          const pend = lado.filter((r) => PEND[v].includes(r.estado));
          const venc = pend.filter((r) => r.fecha_debito && r.fecha_debito < hoy);
          b.querySelector('.chq-op-v').textContent = plata(sumar(pend));
          b.querySelector('.chq-op-s').textContent = `${pend.length} ${v === 'Emitido' ? 'a debitar' : 'en cartera o depositados'}${venc.length ? ` · ${venc.length} vencidos sin confirmar` : ''} · ${lado.length} en total`;
        });
        // los indicadores y el gráfico de arriba son de cheques emitidos
        const ocultar = dir === 'Recibido';
        ['kpis-cheques', 'graf-cheques-sem'].forEach((id) => { const x = document.getElementById(id); if (x) x.style.display = ocultar ? 'none' : ''; });
        const h = box.nextElementSibling; if (h && h.tagName === 'H2') h.textContent = dir === 'Recibido' ? 'Cheques recibidos' : dir === 'Emitido' ? 'Cheques emitidos' : 'Cheques emitidos (indicadores) y listado completo';
      },
    });
  }

  /* ---------- tabla: tipo con color ---------- */
  const tb = document.querySelector('tbody[data-draw="tb_cheques"]');
  if (tb) {
    const idx = (tb.dataset.cols || '').split(',').findIndex((c) => c.startsWith('direccion:'));
    const pintar = () => tb.querySelectorAll('tr').forEach((tr) => {
      const td = tr.children[idx]; if (!td || td.querySelector('.chq-tag')) return;
      const t = td.textContent.trim(); if (!/^(Emitido|Recibido)$/.test(t)) return;
      const rec = t === 'Recibido';
      td.replaceChildren(el('span', `chq-tag ${rec ? 'rec' : 'emit'}`, `${rec ? '↓' : '↑'} ${t}`));
      tr.classList.add(rec ? 'chq-fila-rec' : 'chq-fila-emit');
    });
    if (idx >= 0) { new MutationObserver(pintar).observe(tb, { childList: true }); pintar(); }
  }

  /* ---------- formulario ---------- */
  const f = document.getElementById('form-cheque');
  if (!f) return;
  const E = (n) => f.elements.namedItem(n);
  const lab = (n) => E(n) && E(n).closest('label');
  const textoBase = {};
  ['banco', 'beneficiario', 'cuit', 'cuenta', 'numero', 'fecha_emision', 'fecha_pago', 'importe', 'empresa'].forEach((n) => { const l = lab(n); if (l) textoBase[n] = l.firstChild.textContent; });
  const rotular = (n, txt) => { const l = lab(n); if (l && l.firstChild.nodeType === 3) l.firstChild.textContent = txt; };
  const nota = el('p', 'chq-aviso'); nota.style.display = 'none'; nota.setAttribute('role', 'alert');
  f.querySelector('.gs-pie') ? f.querySelector('.gs-pie').before(nota) : f.append(nota);
  const ayuda = el('p', 'sp-note chq-req-nota'); f.querySelector('.gs-fields').after(ayuda);

  // lista de clientes para el librador de cheques recibidos
  const dlCli = el('datalist'); dlCli.id = 'lista-cli-chq'; document.body.append(dlCli);
  const llenarClientes = () => {
    const d = window.dash.data('clientes');
    const n = [...new Set((d && d.status === 'ok' ? d.data : []).map((r) => String(r.razon_social || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    if (dlCli.childElementCount !== n.length) dlCli.replaceChildren(...n.map((x) => { const o = el('option'); o.value = x; return o; }));
  };

  const ajustar = (porUsuario) => {
    const dir = E('direccion').value === 'Recibido' ? 'Recibido' : 'Emitido';
    f.classList.toggle('chq-form-rec', dir === 'Recibido'); f.classList.toggle('chq-form-emit', dir === 'Emitido');
    // estados posibles según el tipo
    const est = E('estado'); const ok = ESTADOS[dir];
    [...est.options].forEach((o) => { const si = ok.includes(o.value); o.disabled = !si; o.style.display = si ? '' : 'none'; });
    if (porUsuario && !ok.includes(est.value)) est.value = ok[0];
    // etiquetas
    rotular('beneficiario', dir === 'Recibido' ? 'Librador (quién firmó el cheque)' : 'Beneficiario (a quién se paga)');
    rotular('cuit', dir === 'Recibido' ? 'CUIT del librador' : 'CUIT del beneficiario');
    rotular('banco', dir === 'Recibido' ? 'Banco del cheque' : 'Banco (cuenta emisora)');
    rotular('cuenta', dir === 'Recibido' ? 'Cuenta del librador (opcional)' : 'Cuenta emisora (Nº o CBU)');
    E('beneficiario').setAttribute('list', dir === 'Recibido' ? 'lista-cli-chq' : 'lista-prov');
    if (dir === 'Recibido') llenarClientes();
    // obligatorios (asterisco y atributo required)
    const planificado = dir === 'Emitido' && est.value === 'Planificado';
    const req = new Set(['empresa', 'banco', 'beneficiario', 'importe', 'fecha_pago']);
    if (!planificado) { req.add('numero'); req.add('fecha_emision'); }
    if (dir === 'Emitido' && !planificado) req.add('cuenta');
    if (dir === 'Recibido') req.add('cuit');
    ['empresa', 'banco', 'beneficiario', 'importe', 'fecha_pago', 'numero', 'fecha_emision', 'cuenta', 'cuit'].forEach((n) => {
      const x = E(n); if (!x) return; x.required = req.has(n); const l = lab(n);
      if (l && l.firstChild.nodeType === 3) { const t = l.firstChild.textContent.replace(/ \*$/, ''); l.firstChild.textContent = req.has(n) ? `${t} *` : t; }
    });
    ayuda.textContent = dir === 'Recibido'
      ? 'Cheque recibido: son obligatorios banco, librador, CUIT del librador, número, importe y fechas de emisión y de pago.'
      : planificado
        ? 'Cheque planificado: alcanza con banco, beneficiario, importe y fecha de pago; el número y la cuenta se completan al emitirlo.'
        : 'Cheque emitido: son obligatorios banco, cuenta emisora, número, beneficiario, importe y fechas de emisión y de pago.';
    nota.style.display = 'none';
  };
  E('direccion').addEventListener('change', () => ajustar(true));
  E('estado').addEventListener('change', () => ajustar(false));
  f.addEventListener('gs-cargado', () => setTimeout(() => ajustar(false), 0));
  f.addEventListener('reset', () => setTimeout(() => ajustar(false), 0));
  f.addEventListener('input', (e) => { if (e.target.name === 'cuit') { const d = e.target.value.replace(/\D/g, '').slice(0, 11); if (d.length === 11) e.target.value = `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}`; } });

  // control antes de guardar (corre antes que el guardado del formulario)
  f.addEventListener('submit', (e) => {
    const v = {}; ['direccion', 'estado', 'empresa', 'banco', 'cuenta', 'numero', 'beneficiario', 'cuit', 'importe', 'fecha_emision', 'fecha_pago'].forEach((n) => { const x = E(n); if (x) v[n] = x.value; });
    const mal = validarCheque(v);
    if (!mal) { nota.style.display = 'none'; return; }
    e.preventDefault(); e.stopImmediatePropagation();
    nota.textContent = `No se guardó: ${mal[1]}`; nota.style.display = '';
    const x = E(mal[0]); if (x) { x.focus(); const l = lab(mal[0]); if (l) { l.classList.remove('chq-mal'); void l.offsetWidth; l.classList.add('chq-mal'); } }
  }, true);
  ajustar(false);
}
