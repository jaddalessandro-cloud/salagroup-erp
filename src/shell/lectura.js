/**
 * "Completar desde una foto o PDF": lee un comprobante con IA (función leerImagen del servidor) y completa la ventana de
 * carga que corresponde. No guarda nada: la persona revisa los datos y toca Guardar.
 *
 * Desde la fase 5 los comprobantes se cargan en ventanas propias (Gastos, Compras y Pagos, Facturación), no en formularios
 * de la página: cada ventana pone su barra con `barraLectura` y recibe lo leído; lo que se suelta o se pega en cualquier
 * parte de la pantalla abre la ventana que corresponde según el tipo de documento.
 */
import * as LB from '../../functions/lib/libro.js';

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

/* ---------- lo leído, en los campos de un comprobante del libro ---------- */
const FECHA_OK = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '');
const CLASE = { nota_credito: 'Nota de crédito', nota_debito: 'Nota de débito', recibo: 'Recibo' };
/**
 * Traduce lo que devolvió la lectura a los campos de un comprobante: tipo, letra, punto de venta, número, fechas y desglose.
 * La lectura trae el IVA sumado: va a la alícuota que corresponde al neto (21 %, 10,5 % o 27 %); si no coincide con ninguna,
 * queda en 21 % para que la persona lo reparta.
 */
export const comprobanteLeido = (d) => {
  const txt = String(d.comprobante || '');
  const letra = ((txt.match(/\b([ABCM])\b\s*$/i) || txt.match(/(?:factura|recibo|nota de (?:cr[eé]dito|d[eé]bito)|ti(?:que|cket))\s+([ABCM])\b/i) || [])[1] || '').toUpperCase();
  const clase = CLASE[d.tipo_documento] || (/ti(que|cket)/i.test(txt) ? 'Tique' : /recibo/i.test(txt) ? 'Recibo' : 'Factura');
  const m = String(d.numero || '').match(/(\d{1,5})\D+(\d{1,8})\s*$/);
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) && v !== 0 ? Math.round(v * 100) / 100 : null);
  const neto = n(d.neto_gravado), iva = n(d.iva);
  const cerca = (t) => neto && iva && Math.abs(iva - neto * t) <= Math.max(1, neto * 0.005);
  const ali = cerca(0.105) ? '105' : cerca(0.27) ? '27' : '21';
  const o = { clase, letra, pv: m ? LB.pv5(m[1]) : '', nro: m ? LB.nro8(m[2]) : '', fecha: FECHA_OK(d.fecha), vence: FECHA_OK(d.vencimiento),
    [`neto_${ali}`]: neto, [`iva_${ali}`]: iva, perc_iibb: n(d.percepcion_iibb), perc_iva: n(d.percepcion_iva), imp_internos: n(d.impuestos_internos), otros_imp: n(d.otros_impuestos), no_gravado: n(d.no_gravado), exento: n(d.exento), total: n(d.total) };
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ''));
};
/** Busca al emisor entre los proveedores (o clientes) cargados, por CUIT o por nombre. */
export const buscarTercero = (lista, nombre, cuit) => {
  const c = soloDig(cuit);
  const porCuit = c.length === 11 ? lista.find((r) => soloDig(r.cuit_n || r.cuit) === c) : null;
  if (porCuit) return porCuit;
  const n = norm(nombre); if (!n) return null;
  return lista.find((r) => norm(r.razon_social) === n) || lista.find((r) => { const m = norm(r.razon_social); return m && m.length > 3 && n.length > 3 && (m.includes(n) || n.includes(m)); }) || null;
};
/** Deja el archivo leído como adjunto de la ventana. */
export const adjuntar = (input, file) => { if (!input || !file) return; try { const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files; } catch { /* navegador sin DataTransfer */ } };

/* ---------- interfaz ---------- */
const textoError = (e) => (e && e.message ? e.message.replace(/^Firebase(Error)?:\s*/, '').replace(/\s*\[\d+\]$/, '') : 'No se pudo leer el archivo.');
let servidor = null; // queda puesto solo para quien puede cargar pagos y cobros (igual que en el servidor)
const resumenDe = (d) => [d.comprobante || d.tipo_documento, d.numero, d.emisor && `de ${d.emisor}`, d.total != null && `total ${pesos(d.total)}`].filter(Boolean).join(' · ');
/** Muestra en la barra qué se leyó. `r` = { campos, avisos } que devolvió la ventana al completar. */
const informar = (estado, d, r) => {
  const campos = (r && r.campos) || [];
  campos.forEach((x) => { x.classList.add('gs-ocr-lleno'); x.addEventListener('input', () => x.classList.remove('gs-ocr-lleno'), { once: true }); });
  estado.style.display = ''; estado.className = 'gs-ocr-estado ok';
  const hijos = [el('b', null, campos.length ? `Se completaron ${campos.length} campos (resaltados). Revisalos y tocá Guardar.` : 'No se pudieron leer datos útiles de este archivo.'), el('span', null, resumenDe(d))];
  ((r && r.avisos) || []).filter(Boolean).forEach((a) => hijos.push(el('span', 'gs-ocr-aviso', a)));
  if (d.moneda === 'USD') hijos.push(el('span', 'gs-ocr-aviso', 'El comprobante está en dólares.'));
  if (d.iva_detalle && /;/.test(d.iva_detalle)) hijos.push(el('span', 'gs-ocr-aviso', `Tiene más de una alícuota de IVA (${d.iva_detalle}): repartí el neto y el IVA en sus casilleros.`));
  if (d.dudas) hijos.push(el('span', 'gs-ocr-aviso', `A revisar: ${d.dudas}`));
  estado.replaceChildren(...hijos);
};
/**
 * Barra «Completar desde una foto o PDF» para una ventana de carga. `alLeer(d, file)` completa la ventana y devuelve
 * { campos: [inputs completados], avisos: [textos] }. `previa` = { d, file }: algo ya leído (lo que se soltó en la pantalla).
 * Devuelve null si el perfil no usa la lectura.
 */
export function barraLectura({ que, destino = 'facturas', alLeer, previa }) {
  if (!servidor) return null;
  const barra = el('div', 'gs-ocr');
  const btn = el('button', 'gs-btn gs-ocr-btn', 'Completar desde una foto o PDF'); btn.type = 'button';
  btn.prepend(Object.assign(el('span', 'gs-ocr-ico'), { innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>' }));
  const inp = el('input'); inp.type = 'file'; inp.accept = 'image/*,application/pdf'; inp.hidden = true;
  const ayuda = el('span', 'gs-ocr-ayuda', `Sacale una foto a ${que} o subí el PDF: el sistema lee los datos y completa esta ventana para que los revises antes de guardar.`);
  const estado = el('div', 'gs-ocr-estado'); estado.style.display = 'none';
  barra.append(btn, inp, ayuda, estado);
  btn.addEventListener('click', () => inp.click());
  inp.addEventListener('change', async () => {
    const file = inp.files && inp.files[0]; if (!file) return;
    inp.value = '';
    btn.disabled = true; estado.style.display = ''; estado.className = 'gs-ocr-estado';
    estado.replaceChildren(el('span', 'gs-ocr-spin'), el('span', null, `Leyendo «${file.name}»… puede tardar unos segundos.`));
    try {
      const { datos, tipo } = await prepararArchivo(file);
      const d = await servidor('leerImagen')({ datos, tipo, destino });
      informar(estado, d, alLeer(d, file));
    } catch (e) { estado.className = 'gs-ocr-estado err'; estado.replaceChildren(el('span', null, textoError(e))); } finally { btn.disabled = false; }
  });
  if (previa && previa.d) setTimeout(() => informar(estado, previa.d, alLeer(previa.d, previa.file)), 0);
  return barra;
}

export function montarLectura(ctx, role) {
  // la lectura completa cargas de pagos y cobros: la tiene quien puede cargarlos (igual que en el servidor)
  void role;
  if (!window.ERP_PERMISOS || !window.ERP_PERMISOS.editaArea('pagos')) return;
  servidor = (fn) => ctx.llamar(fn);
  montarSubida(ctx);
}

/* ---------- subir un documento sin elegir antes la ventana ---------- */
// El sistema lee el archivo, reconoce qué es y abre la ventana que corresponde ya completada.
const NOMBRE = { gasto: 'Gasto con su comprobante', emitido: 'Comprobante emitido a un cliente', pago: 'Pago a un proveedor' };
const PROPIAS = /\b(dsb|magdalena|alvemem|sala group|grupo sala)\b/;
/**
 * A qué ventana va cada documento: 'gasto' (comprobante recibido), 'emitido' (lo emitió una empresa del grupo), 'pago'
 * (comprobante de pago o transferencia), 'orden' (las órdenes se cargan a mano, con sus renglones), 'gsala' (un cheque:
 * el ERP ya no los lleva) o null cuando no se puede decidir solo.
 */
export const destinoDe = (d) => {
  const t = d && d.tipo_documento;
  if (['factura', 'nota_credito', 'nota_debito', 'recibo'].includes(t)) return PROPIAS.test(norm(d.emisor)) && !PROPIAS.test(norm(d.receptor)) && t !== 'recibo' ? 'emitido' : 'gasto';
  if (t === 'cheque') return 'gsala';
  if (t === 'orden_compra') return 'orden';
  if (t === 'comprobante_pago') return 'pago';
  return null;
};

function montarSubida(ctx) {
  if (document.querySelector('.sd-caja')) return;
  const caja = el('div', 'sd-caja'); caja.hidden = true; caja.setAttribute('role', 'status'); caja.setAttribute('aria-live', 'polite');
  const velo = el('div', 'sd-velo'); velo.hidden = true;
  velo.append(el('div', 'sd-velo-in', 'Soltá el archivo: lo leo y abro la ventana de carga que corresponde'));
  const inp = el('input'); inp.type = 'file'; inp.accept = 'image/*,application/pdf'; inp.multiple = true; inp.hidden = true;
  document.body.append(caja, velo, inp);
  let cola = [], ocupado = false;

  const mostrar = (cls, ...hijos) => {
    const x = el('button', 'sd-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.addEventListener('click', () => { caja.hidden = true; });
    caja.className = `sd-caja ${cls}`; caja.replaceChildren(...hijos, x); caja.hidden = false;
  };
  const abrirEn = (cual, file, d) => {
    const E = window.ERP; const abrir = { gasto: E.cargarGasto, emitido: E.cargarEmitido, pago: E.cargarPago }[cual];
    if (!abrir) { mostrar('err', el('span', null, 'No se encontró dónde cargar este documento.')); return; }
    abrir({ lectura: { d, file } });
    const sig = cola.length ? ` Quedan ${cola.length} en espera: guardá este y tocá «Siguiente».` : '';
    const hijos = [el('span', null, `${NOMBRE[cual]}: se abrió la ventana con los datos leídos. Revisalos y tocá Guardar.${sig}`)];
    if (cola.length) { const b = el('button', 'gs-act', 'Siguiente'); b.type = 'button'; b.addEventListener('click', procesar); hijos.push(b); }
    mostrar('ok', ...hijos);
  };
  async function procesar() {
    if (ocupado) return;
    const file = cola.shift(); if (!file) return;
    ocupado = true;
    mostrar('', el('span', 'gs-ocr-spin'), el('span', null, `Leyendo «${file.name || 'imagen pegada'}»… puede tardar unos segundos.`));
    try {
      const { datos, tipo } = await prepararArchivo(file);
      const d = await ctx.llamar('leerImagen')({ datos, tipo, destino: 'auto' });
      const ds = destinoDe(d);
      if (ds === 'gsala') mostrar('', el('span', null, `«${file.name || 'La imagen'}» es un cheque. Los cheques se cargan en GSala Finanzas: el ERP ya no los lleva.`));
      else if (ds === 'orden') mostrar('', el('span', null, `«${file.name || 'La imagen'}» es una orden de compra. Las órdenes se cargan a mano, con sus renglones, en Compras y Pagos › Órdenes de compra.`));
      else if (ds) abrirEn(ds, file, d);
      else {
        const hijos = [el('span', null, `No pude reconocer qué documento es «${file.name || 'la imagen'}». Elegí dónde cargarlo:`)];
        Object.keys(NOMBRE).forEach((k) => { const b = el('button', 'gs-act', NOMBRE[k]); b.type = 'button'; b.addEventListener('click', () => abrirEn(k, file, d)); hijos.push(b); });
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
