/**
 * "Completar desde una foto o PDF": lee un comprobante con IA (función leerImagen del servidor)
 * y completa el formulario. No guarda nada: la persona revisa los datos y toca Guardar.
 */
const FORMULARIOS = {
  facturas: 'factura o nota de crédito/débito',
  ordenes_compra: 'orden de compra o factura del proveedor',
  egresos: 'factura, ticket o comprobante del gasto',
  cheques_reg: 'cheque o e-cheq',
  pagos_prov: 'comprobante de pago o transferencia',
};
const MAX_LADO = 2000;
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\b(s\.?a\.?|s\.?r\.?l\.?|s\.?a\.?s\.?|srl|sa)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const soloDig = (s) => String(s || '').replace(/\D/g, '');
const pesos = (v) => (window.SP && window.SP.$ ? window.SP.$(v) : `$ ${v}`);

/** Achica fotos grandes (los celulares sacan imágenes de 4000 px) y devuelve base64. */
const prepararArchivo = async (file) => {
  if (file.type === 'application/pdf') {
    if (file.size > 6 * 1024 * 1024) throw new Error('El PDF supera los 6 MB. Probá con una foto de la página.');
    return { datos: await aBase64(file), tipo: 'application/pdf' };
  }
  if (!/^image\//.test(file.type)) throw new Error('Elegí una foto (JPG, PNG) o un PDF.');
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('No se pudo abrir la imagen. Si es una foto HEIC del iPhone, compartila como JPG.'); }
  const f = Math.min(1, MAX_LADO / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
  return { datos: await aBase64(blob), tipo: 'image/jpeg' };
};
const aBase64 = (blob) => new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = mal; r.readAsDataURL(blob); });

/* ---------- completar campos ---------- */
const poner = (form, nombre, valor, marcados) => {
  if (valor == null || valor === '') return false;
  const x = form.elements.namedItem(nombre);
  if (!x || x.type === 'file' || x.type === 'hidden') return false;
  if (x.tagName === 'SELECT') {
    const v = String(valor);
    const op = [...x.options].find((o) => o.value === v || norm(o.textContent) === norm(v));
    if (!op) return false;
    x.value = op.value;
  } else x.value = typeof valor === 'number' ? String(Math.round(valor * 100) / 100) : String(valor).slice(0, x.maxLength > 0 ? x.maxLength : 300);
  x.dispatchEvent(new Event('input', { bubbles: true }));
  x.dispatchEvent(new Event('change', { bubbles: true }));
  marcados.push(x);
  return true;
};
const ponerImportes = (form, d, campoTotal, marcados) => {
  const otros = (d.otros_impuestos || 0) + (d.impuestos_internos || 0);
  const imp = (d.iva || 0) + (d.percepcion_iibb || 0) + (d.percepcion_iva || 0) + otros;
  let neto = d.neto_gravado;
  if (neto == null && d.total != null) neto = d.total - imp - (d.no_gravado || 0) - (d.exento || 0);
  if (form.elements.namedItem('neto')) {
    poner(form, 'neto', neto, marcados);
    poner(form, 'iva', d.iva, marcados);
    poner(form, 'perc_iibb', d.percepcion_iibb, marcados);
    poner(form, 'otros_imp', otros || null, marcados);
    poner(form, 'no_gravado', d.no_gravado, marcados);
    poner(form, 'exento', d.exento, marcados);
    poner(form, 'perc_iva', d.percepcion_iva, marcados);
    poner(form, 'detalle_impuestos', d.iva_detalle, marcados);
    const det = form.querySelector('details.gs-imp-mas');
    if (det && (d.no_gravado || d.exento || d.percepcion_iva)) det.open = true;
    const t = form.elements.namedItem(campoTotal);
    const calc = t ? Number(t.value) || 0 : 0;
    return d.total != null && Math.abs(calc - d.total) > 1 ? `El total calculado (${pesos(calc)}) no coincide con el total del comprobante (${pesos(d.total)}): revisá los importes.` : '';
  }
  poner(form, campoTotal, d.total, marcados);
  return '';
};

const FECHA_OK = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
const COMP = { nota_credito: 'Nota de crédito', nota_debito: 'Nota de débito', recibo: 'Recibo' };

/** Busca al emisor entre los proveedores (o clientes) cargados, por CUIT o por nombre. */
const buscarTercero = (lista, nombre, cuit) => {
  const c = soloDig(cuit);
  const porCuit = c.length === 11 ? lista.find((r) => soloDig(r.cuit) === c) : null;
  if (porCuit) return porCuit;
  const n = norm(nombre); if (!n) return null;
  return lista.find((r) => norm(r.razon_social) === n) || lista.find((r) => { const m = norm(r.razon_social); return m && (m.includes(n) || n.includes(m)); }) || null;
};

const completar = (form, ds, d, avisos, acciones) => {
  const m = [];
  const fecha = FECHA_OK(d.fecha), vence = FECHA_OK(d.vencimiento), fpago = FECHA_OK(d.fecha_pago);
  if (ds === 'facturas') {
    poner(form, 'comprobante', d.comprobante || COMP[d.tipo_documento], m);
    poner(form, 'numero', d.numero, m); poner(form, 'fecha', fecha, m); poner(form, 'vence', vence, m);
    poner(form, 'observaciones', [d.concepto, d.emisor_cuit ? `CUIT ${d.emisor_cuit}` : ''].filter(Boolean).join(' · '), m);
    const tipo = form.elements.namedItem('tipo');
    const emitida = tipo && tipo.value === 'Emitida';
    const filas = (window.dash.data(emitida ? 'clientes' : 'proveedores').data) || [];
    const nombre = emitida ? d.receptor : d.emisor, cuit = emitida ? d.receptor_cuit : d.emisor_cuit;
    const t = buscarTercero(filas, nombre, cuit);
    if (t) { window.dash.draw('sel_tercero'); setTimeout(() => poner(form, 'tercero', t.razon_social, m), 50); }
    else if (nombre) acciones.push({ texto: `Crear ${emitida ? 'cliente' : 'proveedor'} «${nombre}»${cuit ? ` (CUIT ${cuit})` : ''}`, ds: emitida ? 'clientes' : 'proveedores', nombre, cuit });
    avisos.push(ponerImportes(form, d, 'total', m));
  } else if (ds === 'ordenes_compra') {
    poner(form, 'proveedor', d.emisor, m); poner(form, 'cuit', d.emisor_cuit, m); poner(form, 'fecha', fecha, m);
    poner(form, 'concepto', d.concepto, m); poner(form, 'moneda', d.moneda, m); poner(form, 'fecha_pago', vence, m);
    if (d.tipo_documento !== 'orden_compra') poner(form, 'factura', d.numero, m); else poner(form, 'numero', d.numero, m);
    avisos.push(ponerImportes(form, d, 'monto', m));
  } else if (ds === 'egresos') {
    poner(form, 'fecha', fpago || fecha, m); poner(form, 'concepto', d.concepto || [d.comprobante, d.numero].filter(Boolean).join(' '), m);
    poner(form, 'beneficiario', d.emisor, m); poner(form, 'medio', d.medio_pago, m); poner(form, 'banco', d.banco, m); poner(form, 'vence', vence, m);
    poner(form, 'observaciones', [d.comprobante, d.numero, d.emisor_cuit ? `CUIT ${d.emisor_cuit}` : ''].filter(Boolean).join(' · '), m);
    avisos.push(ponerImportes(form, d, 'importe', m));
  } else if (ds === 'cheques_reg') {
    poner(form, 'numero', d.numero_cheque || d.numero, m); poner(form, 'banco', d.banco, m);
    poner(form, 'beneficiario', d.receptor, m); poner(form, 'cuit', d.receptor_cuit, m);
    poner(form, 'importe', d.total, m); poner(form, 'moneda', d.moneda, m);
    poner(form, 'fecha_emision', fecha, m); poner(form, 'fecha_pago', fpago || vence, m); poner(form, 'concepto', d.concepto, m);
  } else if (ds === 'pagos_prov') {
    poner(form, 'fecha', fpago || fecha, m); poner(form, 'importe', d.total, m); poner(form, 'medio', d.medio_pago, m);
    poner(form, 'banco', d.banco, m); poner(form, 'comprobante_nro', d.numero_operacion || d.numero, m);
    poner(form, 'observaciones', [d.receptor && `A ${d.receptor}`, d.concepto].filter(Boolean).join(' · '), m);
    const ocs = ((window.dash.data('oc_saldos').data) || []).filter((o) => o.saldo > 0 && d.receptor && norm(o.proveedor) && (norm(o.proveedor).includes(norm(d.receptor)) || norm(d.receptor).includes(norm(o.proveedor))));
    if (ocs.length === 1) poner(form, 'oc_id', ocs[0].id, m);
    else if (ocs.length > 1) avisos.push(`Hay ${ocs.length} órdenes pendientes de ${d.receptor}: elegí a cuál corresponde el pago.`);
    else avisos.push('Elegí la orden de compra a la que corresponde el pago.');
  }
  if (d.moneda === 'USD') avisos.push('El comprobante está en dólares.');
  return m;
};

/* ---------- interfaz ---------- */
const textoError = (e) => (e && e.message ? e.message.replace(/^Firebase(Error)?:\s*/, '').replace(/\s*\[\d+\]$/, '') : 'No se pudo leer el archivo.');

/** Vuelca en el formulario lo que se leyó y muestra el resumen. No guarda nada: la persona revisa y toca Guardar. */
const aplicarLectura = (ctx, form, ds, file, d, estado) => {
  form.classList.remove('gs-plegado');
  const avisos = [], acciones = [];
  const marcados = completar(form, ds, d, avisos, acciones);
  // el archivo queda como adjunto del registro
  const adj = form.elements.namedItem('_adjunto');
  if (adj) { try { const dt = new DataTransfer(); dt.items.add(file); adj.files = dt.files; } catch { /* navegador sin DataTransfer */ } }
  marcados.forEach((x) => { x.classList.add('gs-ocr-lleno'); x.addEventListener('input', () => x.classList.remove('gs-ocr-lleno'), { once: true }); });
  estado.style.display = ''; estado.className = 'gs-ocr-estado ok';
  const resumen = [d.comprobante || d.tipo_documento, d.numero, d.emisor && `de ${d.emisor}`, d.total != null && `total ${pesos(d.total)}`].filter(Boolean).join(' · ');
  const hijos = [el('b', null, marcados.length ? `Se completaron ${marcados.length} campos (resaltados). Revisalos y tocá Guardar.` : 'No se pudieron leer datos útiles de este archivo.'), el('span', null, resumen)];
  avisos.filter(Boolean).forEach((a) => hijos.push(el('span', 'gs-ocr-aviso', a)));
  if (d.dudas) hijos.push(el('span', 'gs-ocr-aviso', `A revisar: ${d.dudas}`));
  acciones.forEach((a) => {
    const b = el('button', 'gs-act', a.texto); b.type = 'button';
    b.onclick = async () => {
      const que = a.ds === 'clientes' ? 'cliente' : 'proveedor';
      if (!(await window.ERP_CONFIRMAR({ tipo: 'agregar', titulo: `Agregar ${que}`, accion: `Vas a **agregar** un ${que} con los datos leídos del comprobante.`, registro: [['Razón social', a.nombre], ['CUIT', a.cuit || ''], ['Estación', 'Sin estación']], consecuencias: [`Se agrega a la lista de ${que === 'cliente' ? 'clientes' : 'proveedores'} y queda elegido en este comprobante.`, 'No cambia ningún importe.', 'Se puede deshacer: durante 15 minutos lo podés descartar; después se da de baja.'], boton: `Agregar ${que}` }))) return;
      b.disabled = true;
      try {
        const db = await window.claude.use('db'); const ahora = new Date().toISOString();
        const id = `${a.ds === 'clientes' ? 'CLI' : 'PRV'}-${Date.now().toString(36).toUpperCase()}`;
        await db.doc(`data/erp/${a.ds}/${id}`).set({ razon_social: a.nombre, ...(a.cuit ? { cuit: a.cuit } : {}), estado: 'Activo', observaciones: 'Creado desde la lectura de un comprobante', creado: ahora, creado_por: ctx.auth.currentUser.uid, creado_ts: db.ahora(), modificado: ahora, modificado_por: ctx.auth.currentUser.uid });
        if (window.ERP && window.ERP.log) await window.ERP.log(db, a.ds, id, 'Alta', `${a.nombre} (desde lectura de comprobante)`);
        b.textContent = 'Creado ✓';
        setTimeout(() => { window.dash.draw('sel_tercero'); setTimeout(() => poner(form, 'tercero', a.nombre, []), 80); }, 600);
      } catch (e) { b.textContent = 'No se pudo crear'; b.disabled = false; }
    };
    hijos.push(b);
  });
  estado.replaceChildren(...hijos);
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return marcados.length;
};

export function montarLectura(ctx, role) {
  // la lectura completa formularios de pagos, cobros y cheques: la tiene quien puede cargarlos (igual que en el servidor)
  void role;
  if (!window.ERP_PERMISOS || !window.ERP_PERMISOS.editaArea('pagos')) return;
  Object.entries(FORMULARIOS).forEach(([ds, que]) => document.querySelectorAll(`form.gs-form[data-ds="${ds}"]`).forEach((form) => {
    const barra = el('div', 'gs-ocr');
    const btn = el('button', 'gs-btn gs-ocr-btn', 'Completar desde una foto o PDF'); btn.type = 'button';
    btn.prepend(Object.assign(el('span', 'gs-ocr-ico'), { innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>' }));
    const inp = el('input'); inp.type = 'file'; inp.accept = 'image/*,application/pdf'; inp.hidden = true;
    const ayuda = el('span', 'gs-ocr-ayuda', `Sacale una foto a la ${que} o subí el PDF: el sistema lee los datos y completa el formulario para que los revises antes de guardar.`);
    const estado = el('div', 'gs-ocr-estado'); estado.style.display = 'none';
    barra.append(btn, inp, ayuda, estado);
    const tit = form.querySelector('h3'); if (tit) tit.after(barra); else form.prepend(barra);
    btn.addEventListener('click', () => inp.click());
    inp.addEventListener('change', async () => {
      const file = inp.files && inp.files[0]; if (!file) return;
      inp.value = '';
      btn.disabled = true; estado.style.display = ''; estado.className = 'gs-ocr-estado';
      estado.replaceChildren(el('span', 'gs-ocr-spin'), el('span', null, `Leyendo «${file.name}»… puede tardar unos segundos.`));
      try {
        const { datos, tipo } = await prepararArchivo(file);
        const d = await ctx.llamar('leerImagen')({ datos, tipo, destino: ds });
        aplicarLectura(ctx, form, ds, file, d, estado);
      } catch (e) {
        estado.className = 'gs-ocr-estado err';
        estado.replaceChildren(el('span', null, textoError(e)));
      } finally { btn.disabled = false; }
    });
  }));
  montarSubida(ctx);
}

/* ---------- subir un documento sin elegir antes el formulario ---------- */
// El sistema lee el archivo, reconoce qué es y abre el formulario que corresponde ya completado.
const SECCION = { facturas: 'adm-fac', cheques_reg: 'fin-chcal', pagos_prov: 'compras-oc', ordenes_compra: 'compras-oc', egresos: 'fin-egresos' };
const NOMBRE = { facturas: 'Factura', cheques_reg: 'Cheque', pagos_prov: 'Pago a proveedor', ordenes_compra: 'Orden de compra', egresos: 'Egreso' };
const PROPIAS = /\b(dsb|magdalena|alvemem|sala group|grupo sala)\b/;
/** A qué formulario va cada documento. Devuelve null cuando no se puede decidir solo. */
export const destinoDe = (d, ocs = []) => {
  const t = d && d.tipo_documento;
  if (['factura', 'nota_credito', 'nota_debito'].includes(t)) return 'facturas';
  if (t === 'cheque') return 'cheques_reg';
  if (t === 'orden_compra') return 'ordenes_compra';
  if (t === 'recibo') return 'egresos';
  if (t === 'comprobante_pago') {
    const quien = norm(d.receptor);
    const tieneOC = quien && ocs.some((o) => o.saldo > 0 && norm(o.proveedor) && (norm(o.proveedor).includes(quien) || quien.includes(norm(o.proveedor))));
    return tieneOC ? 'pagos_prov' : 'egresos';
  }
  return null;
};

function montarSubida(ctx) {
  if (document.querySelector('.sd-caja')) return;
  const caja = el('div', 'sd-caja'); caja.hidden = true; caja.setAttribute('role', 'status'); caja.setAttribute('aria-live', 'polite');
  const velo = el('div', 'sd-velo'); velo.hidden = true;
  velo.append(el('div', 'sd-velo-in', 'Soltá el archivo: lo leo y abro el formulario que corresponde'));
  const inp = el('input'); inp.type = 'file'; inp.accept = 'image/*,application/pdf'; inp.multiple = true; inp.hidden = true;
  document.body.append(caja, velo, inp);
  let cola = [], ocupado = false;

  const mostrar = (cls, ...hijos) => {
    const x = el('button', 'sd-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.addEventListener('click', () => { caja.hidden = true; });
    caja.className = `sd-caja ${cls}`; caja.replaceChildren(...hijos, x); caja.hidden = false;
  };
  const abrirEn = (ds, file, d) => {
    const sub = SECCION[ds]; const E = window.ERP;
    E.abrir((E.modDe && E.modDe(sub)) || null, sub, true);
    setTimeout(() => {
      const form = document.querySelector(`[data-subpanel="${sub}"] form.gs-form[data-ds="${ds}"]`) || document.querySelector(`form.gs-form[data-ds="${ds}"]`);
      if (!form) { mostrar('err', el('span', null, 'No se encontró el formulario para este documento.')); return; }
      if (ds === 'facturas') { // emitida si la emite una empresa del grupo; si no, recibida
        const tipo = form.elements.namedItem('tipo');
        if (tipo) { tipo.value = PROPIAS.test(norm(d.emisor)) && !PROPIAS.test(norm(d.receptor)) ? 'Emitida' : 'Recibida'; tipo.dispatchEvent(new Event('change', { bubbles: true })); }
      }
      let estado = form.querySelector('.gs-ocr-estado');
      if (!estado) { estado = el('div', 'gs-ocr-estado'); form.prepend(estado); }
      const n = aplicarLectura(ctx, form, ds, file, d, estado);
      const sig = cola.length ? ` Quedan ${cola.length} en espera: guardá este y tocá «Siguiente».` : '';
      const hijos = [el('span', null, `${NOMBRE[ds]} · ${n} campos completados. Revisá los datos y tocá Guardar.${sig}`)];
      if (cola.length) { const b = el('button', 'gs-act', 'Siguiente'); b.type = 'button'; b.addEventListener('click', procesar); hijos.push(b); }
      mostrar('ok', ...hijos);
    }, 200);
  };
  async function procesar() {
    if (ocupado) return;
    const file = cola.shift(); if (!file) return;
    ocupado = true;
    mostrar('', el('span', 'gs-ocr-spin'), el('span', null, `Leyendo «${file.name || 'imagen pegada'}»… puede tardar unos segundos.`));
    try {
      const { datos, tipo } = await prepararArchivo(file);
      const d = await ctx.llamar('leerImagen')({ datos, tipo, destino: 'auto' });
      const ds = destinoDe(d, (window.dash.data('oc_saldos').data) || []);
      if (ds) abrirEn(ds, file, d);
      else {
        const hijos = [el('span', null, `No pude reconocer qué documento es «${file.name || 'la imagen'}». Elegí dónde cargarlo:`)];
        Object.keys(SECCION).forEach((k) => { const b = el('button', 'gs-act', NOMBRE[k]); b.type = 'button'; b.addEventListener('click', () => abrirEn(k, file, d)); hijos.push(b); });
        mostrar('', ...hijos);
      }
    } catch (e) {
      const hijos = [el('span', null, textoError(e))];
      if (cola.length) { const b = el('button', 'gs-act', 'Seguir con el siguiente'); b.type = 'button'; b.addEventListener('click', procesar); hijos.push(b); }
      mostrar('err', ...hijos);
    } finally { ocupado = false; }
  }
  const recibir = (files) => {
    const ok = [...files].filter((f) => /^image\//.test(f.type) || f.type === 'application/pdf');
    if (!ok.length) { mostrar('err', el('span', null, 'Subí una foto (JPG, PNG) o un PDF.')); return; }
    cola.push(...ok); procesar();
  };
  inp.addEventListener('change', () => { const fs = [...(inp.files || [])]; inp.value = ''; if (fs.length) recibir(fs); });
  window.ERP_SUBIR = () => inp.click();

  /* arrastrar y soltar en cualquier parte de la pantalla */
  const conArchivos = (e) => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  let dentro = 0;
  window.addEventListener('dragenter', (e) => { if (!conArchivos(e)) return; e.preventDefault(); dentro += 1; velo.hidden = false; });
  window.addEventListener('dragover', (e) => { if (conArchivos(e)) e.preventDefault(); });
  window.addEventListener('dragleave', (e) => { if (!conArchivos(e)) return; dentro = Math.max(0, dentro - 1); if (!dentro) velo.hidden = true; });
  window.addEventListener('drop', (e) => {
    if (!conArchivos(e)) return;
    dentro = 0; velo.hidden = true;
    if (e.target && e.target.closest && e.target.closest('input[type="file"]')) return; // un campo de adjunto recibe su archivo como siempre
    e.preventDefault(); recibir(e.dataTransfer.files);
  });
  /* pegar una captura de pantalla (Ctrl+V) fuera de un campo de texto */
  document.addEventListener('paste', (e) => {
    const a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    const fs = [...((e.clipboardData && e.clipboardData.files) || [])]; if (fs.length) { e.preventDefault(); recibir(fs); }
  });
}
