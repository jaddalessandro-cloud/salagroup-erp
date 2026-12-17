/**
 * Ficha de cliente (o proveedor): se abre al tocar una fila de la tabla y reúne
 * saldo, comprobantes pendientes, movimientos, notas y documentos, con acciones puntuales:
 * cobrar/pagar un comprobante, nueva factura, nota, documento, contacto, editar y activar/suspender.
 */
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const filas = (id) => { const d = window.dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
const num = (v) => { const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const plata = (v) => (window.SP && window.SP.$ ? window.SP.$(v) : `$ ${Math.round(v).toLocaleString('es-AR')}`);
const hoy = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const fecha = (s) => { const t = String(s || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(t) ? `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)}` : ''; };
const clave = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
const ANULADO = /anulad/i;

const CONF = {
  clientes: { titulo: 'Cliente', tipoFac: 'Emitida', tipoCta: 'Cobrar', ok: 'Cobrada', okCta: 'Saldado', verbo: 'Cobrar', hecho: 'cobrado', kpi: ['Facturado', 'Cobrado', 'Saldo a cobrar', 'Vencido'], categoria: 'Ventas', sub: 'adm-cli' },
  proveedores: { titulo: 'Proveedor', tipoFac: 'Recibida', tipoCta: 'Pagar', ok: 'Pagada', okCta: 'Saldado', verbo: 'Pagar', hecho: 'pagado', kpi: ['Facturado', 'Pagado', 'Saldo a pagar', 'Vencido'], categoria: 'Proveedores', sub: 'adm-prov' },
};

const numWa = (tel) => (tel.startsWith('+') ? tel.slice(1) : tel.startsWith('54') ? tel : `549${tel.replace(/^0/, '').replace(/^(\d{2,4})15/, '$1')}`);

/* datos del tercero: comprobantes y movimientos que llevan su nombre */
/* Cada parte se arma solo si el perfil lee el área de donde sale: sin «pagos» no hay comprobantes ni saldos
 * (conPagos = false, y quien dibuja los oculta en vez de mostrar ceros); los contratos son de Administración. */
export const reunir = (ds, t) => {
  const c = CONF[ds]; const k = clave(t.razon_social);
  const P = window.ERP_PERMISOS; const lee = (a) => !P || P.leeArea(a);
  const conPagos = lee('pagos');
  const mio = (v, r) => (r && r.tercero_id ? r.tercero_id === t.id : k && clave(v) === k);
  const todasFac = conPagos ? filas('facturas') : [];
  const facturas = todasFac.filter((r) => r.tipo === c.tipoFac && mio(r.tercero, r));
  const repite = window.SP_CTA_REPITE(todasFac);
  const cuentas = (conPagos ? filas('cuentas') : []).filter((r) => r.tipo === c.tipoCta && mio(r.tercero, r) && !repite(r));
  const comp = [
    ...facturas.map((r) => ({ ds: 'facturas', r, fecha: r.fecha, vence: r.vence, importe: num(r.total), texto: `${r.comprobante || 'Factura'} ${r.numero || ''}`.trim(), saldado: [c.ok, 'Pagada', 'Cobrada'].includes(r.estado) })),
    ...cuentas.map((r) => ({ ds: 'cuentas', r, fecha: r.fecha, vence: r.vencimiento, importe: num(r.monto), texto: r.comprobante || 'Cuenta corriente', saldado: r.estado === c.okCta })),
  ].filter((x) => !ANULADO.test(x.r.estado || ''));
  const otros = [];
  if (ds === 'proveedores' && conPagos) {
    filas('egresos').filter((r) => mio(r.beneficiario, r)).forEach((r) => otros.push({ tipo: 'Egreso', fecha: r.fecha, importe: num(r.importe), estado: r.estado, id: r.id }));
    filas('ordenes_compra').filter((r) => mio(r.proveedor, r)).forEach((r) => otros.push({ tipo: 'Orden de compra', fecha: r.fecha, importe: num(r.monto), estado: r.estado, id: r.id }));
    filas('pagos_prov').filter((r) => mio(r.proveedor)).forEach((r) => otros.push({ tipo: 'Pago', fecha: r.fecha, importe: num(r.importe), estado: r.estado, id: r.id }));
  }
  // la compañía de una póliza es un proveedor del maestro: sus pólizas se ven en su ficha
  if (ds === 'proveedores' && lee('adm')) filas('seguros').filter((r) => mio(r.compania, r)).forEach((r) => otros.push({ tipo: 'Póliza', fecha: r.vigencia_desde, importe: num(r.prima), estado: r.estado, id: r.id }));
  if (lee('adm')) filas('contratos').filter((r) => mio(r.contraparte)).forEach((r) => otros.push({ tipo: 'Contrato', fecha: r.inicio, importe: num(r.monto), estado: r.estado, id: r.id }));
  const h = hoy();
  const total = comp.reduce((a, x) => a + x.importe, 0);
  const saldado = comp.filter((x) => x.saldado).reduce((a, x) => a + x.importe, 0);
  const pend = comp.filter((x) => !x.saldado);
  const vencido = pend.filter((x) => x.vence && String(x.vence).slice(0, 10) < h).reduce((a, x) => a + x.importe, 0);
  const ultimo = comp.map((x) => String(x.fecha || '').slice(0, 10)).filter(Boolean).sort().pop() || '';
  return { comp, pend, otros, total, saldado, saldo: total - saldado, vencido, ultimo, conPagos };
};

const GESTIONES = ['Llamada', 'WhatsApp', 'Visita', 'Correo', 'Reunión', 'Nota'];

export function montarCliente(datos, role) {
  void role;
  // edición según la tabla de permisos: la ficha (clientes o proveedores) y los comprobantes (pagos y cobros) son áreas distintas
  const P = window.ERP_PERMISOS;
  const editaFicha = (ds) => P.edita(ds);
  const editaPagos = P.edita('facturas') && P.edita('pagos_prov');
  const editaVenc = P.edita('vencimientos');
  let abierto = null; // { ds, id }
  const fondo = el('div', 'cf-fondo'); fondo.hidden = true;
  const panel = el('aside', 'cf-panel'); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.hidden = true;
  document.body.append(fondo, panel);
  const cerrar = () => { abierto = null; panel.hidden = true; fondo.hidden = true; document.body.classList.remove('cf-abierta'); };
  fondo.addEventListener('click', cerrar);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && abierto) cerrar(); });

  const avisar = (t, err) => { if (window.ERP_AVISAR) window.ERP_AVISAR(t, err); };
  const motivo = (e) => (window.ERP && window.ERP.motivo ? window.ERP.motivo(e) : `No se guardó: ${e.message || e}`);
  const actualizar = async (ds, fila, cambios, accion, detalle) => {
    const db = await window.ERP.db();
    await db.doc(`data/erp/${ds}/${fila.id}`).update({ ...cambios, modificado: new Date().toISOString(), modificado_por: window.ERP.uid || '' });
    await window.ERP.log(db, ds, fila.id, accion, detalle);
  };


  /* formulario chico para cobrar o pagar un comprobante */
  const formSaldar = (ds, x, c, li) => {
    if (li.querySelector('.cf-saldar')) return;
    if (x.ds === 'facturas' && window.ERP.formPago) {
      const fp2 = window.ERP.formPago(x.r, (hecho) => { fp2.remove(); avisar(`${x.texto}: ${hecho.join(', ')}.`); dibujar(); }, () => fp2.remove());
      fp2.classList.add('cf-saldar'); li.append(fp2); return;
    }
    const f = el('form', 'cf-saldar');
    const lf = el('label', null, c.verbo === 'Cobrar' ? 'Fecha de cobro' : 'Fecha de pago'); const fp = el('input'); fp.type = 'date'; fp.required = true; fp.value = hoy(); lf.append(fp);
    const lm = el('label', null, 'Medio'); const mp = el('select', 'dash-select');
    ['Transferencia', 'Cheque', 'E-Cheq', 'Efectivo', 'Débito automático', 'Tarjeta', 'Compensación'].forEach((m) => mp.add(new Option(m, m))); lm.append(mp);
    const lo = el('label', null, 'Nº de operación'); const op = el('input'); op.maxLength = 40; op.placeholder = 'opcional'; lo.append(op);
    const ok = el('button', 'gs-btn', `Registrar ${c.hecho}`); ok.type = 'submit';
    const no = el('button', 'gs-act', 'Cancelar'); no.type = 'button'; no.onclick = () => f.remove();
    f.append(lf, lm, lo, ok, no);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const E = window.ERP; const nuevo = x.ds === 'facturas' ? c.ok : c.okCta;
      const conf = await E.confirmar({ tipo: 'modificar', titulo: `Registrar ${c.hecho}`, accion: `Vas a **registrar el ${c.hecho}** de este comprobante.`, registro: [['Comprobante', x.texto], ['Importe', E.plata2(x.importe)], ['Estación', E.estacionDe(x.r)], [c.verbo === 'Cobrar' ? 'Fecha de cobro' : 'Fecha de pago', fecha(fp.value)], ['Medio', mp.value], ['N.º de operación', op.value.trim()]], cambios: [['Estado', x.r.estado || 'Pendiente', nuevo]],
        consecuencias: [`${c.verbo === 'Cobrar' ? 'Lo que nos deben' : 'Lo que debemos'} baja ${E.plata2(x.importe)}.`, 'Queda anotado en el historial con tu usuario.', 'Se puede deshacer: volviendo el comprobante a su estado anterior (pide motivo).'], boton: `Registrar ${c.hecho}` });
      if (!conf) return;
      ok.disabled = true;
      try {
        const extra = { fecha_pago: fp.value, medio_pago: mp.value, ...(op.value.trim() ? { operacion_pago: op.value.trim() } : {}) };
        await window.ERP.cambiarEstado(x.ds, x.r, x.ds === 'facturas' ? c.ok : c.okCta, extra);
        f.remove(); avisar(`${x.texto}: ${c.hecho} el ${fecha(fp.value)}.`); dibujar();
      } catch (er) { avisar(motivo(er), true); ok.disabled = false; }
    });
    li.append(f); fp.focus();
  };

  const dibujar = () => {
    if (!abierto) return;
    const { ds, id } = abierto; const c = CONF[ds];
    const t = filas(ds).find((r) => r.id === id);
    if (!t) { cerrar(); return; }
    const d = reunir(ds, t);
    const activo = (t.estado || 'Activo') !== 'Inactivo';
    const quedo = panel.querySelector('.cf-cuerpo'); const scroll = quedo ? quedo.scrollTop : 0;
    const abiertoForm = panel.querySelector('.cf-saldar, .cf-nota-form') ? true : false;
    if (abiertoForm) return; // no pisar un formulario a medio completar

    /* cabecera */
    const cab = el('header', 'cf-cab');
    const x = el('button', 'cf-x', '×'); x.type = 'button'; x.title = 'Cerrar (Esc)'; x.setAttribute('aria-label', 'Cerrar'); x.onclick = cerrar;
    const tit = el('div', 'cf-tit');
    tit.append(el('span', 'cf-eyebrow', `${c.titulo} · ${t.id}`), el('h2', null, t.razon_social || t.id));
    const chips = el('div', 'cf-chips');
    if (t.estacion || Array.isArray(t.estaciones)) chips.append(el('span', 'cf-chip', window.ERP_TERCEROS ? window.ERP_TERCEROS.textoEstaciones(window.ERP_TERCEROS.estacionesDe(t)) : t.estacion));
    if (window.ERP_TERCEROS && activo && !window.ERP_TERCEROS.completa(ds, t)) chips.append(el('span', 'cf-chip pend', 'Ficha incompleta'));
    chips.append(el('span', `cf-chip ${activo ? 'ok' : 'off'}`, activo ? 'Activo' : 'Inactivo'));
    if (d.vencido > 0) chips.append(el('span', 'cf-chip mal', `Vencido ${plata(d.vencido)}`));
    tit.append(chips);
    cab.append(tit, x);

    /* contacto */
    const cont = el('div', 'cf-contacto');
    const tel = String(t.telefono || '').replace(/[^\d+]/g, '');
    const enlace = (txt, href, ext) => { const a = el('a', 'cf-btn-cont', txt); a.href = href; if (ext) { a.target = '_blank'; a.rel = 'noopener'; } return a; };
    if (tel) {
      cont.append(enlace(`Llamar ${t.telefono}`, `tel:${tel}`));
      const wa = numWa(tel);
      cont.append(enlace('WhatsApp', `https://wa.me/${wa}`, true));
    }
    if (t.email) cont.append(enlace(`Correo`, `mailto:${t.email}`));
    const TE = window.ERP_TERCEROS;
    const otroDs = ds === 'clientes' ? 'proveedores' : 'clientes';
    const gemela = TE && (t.cuit_n || t.cuit) ? TE.conCuit(filas(otroDs), t.cuit_n || t.cuit) : null; // el mismo CUIT en el otro maestro: dos fichas vinculadas
    const ultCbu = Array.isArray(t.cbu_historial) && t.cbu_historial.length ? t.cbu_historial[t.cbu_historial.length - 1] : null;
    const datosL = [['CUIT', t.cuit], ['Condición de IVA', t.condicion_iva], ['Estaciones', TE ? TE.textoEstaciones(TE.estacionesDe(t)) : t.estacion], ['Contacto', t.contacto], ['Domicilio', t.domicilio],
      ...(ds === 'clientes' ? [['Cuenta corriente', t.cta_cte], ['Plazo de pago', Number(t.plazo_pago) > 0 ? `${t.plazo_pago} días` : ''], ['Patentes autorizadas', Array.isArray(t.patentes) ? t.patentes.join(' · ') : '']]
        : [['Rubros', Array.isArray(t.rubros) && t.rubros.length ? t.rubros.join(' · ') : t.rubro], ['Plazo de pago', Number(t.plazo_pago) > 0 ? `${t.plazo_pago} días` : ''], ['Medio de pago habitual', t.medio_pago],
          ['CBU', t.cbu], ['Alias', t.alias], ['Titular de la cuenta', t.titular], ['Dato anterior para transferir', ultCbu ? `${ultCbu.cbu ? `CBU ${TE ? TE.cbuCorto(ultCbu.cbu) : ''}` : ultCbu.alias ? `alias ${ultCbu.alias}` : ''} · hasta el ${fecha(ultCbu.hasta)}` : ''],
          [t.cbu || t.alias ? 'Datos bancarios (texto anterior)' : 'Datos bancarios (texto anterior, sin revisar)', t.datos_bancarios]]),
      ['Condiciones', t.condiciones], ['Observaciones', t.observaciones],
      [ds === 'clientes' ? 'También es proveedor' : 'También es cliente', gemela ? `${gemela.razon_social} (${gemela.id}) · mismo CUIT; las cuentas no se compensan solas` : '']].filter(([, v]) => v);
    const dl = el('dl', 'cf-datos');
    datosL.forEach(([k, v]) => dl.append(el('dt', null, k), el('dd', null, String(v))));
    if (!tel && !t.email) cont.append(el('span', 'cf-nota-s', 'Sin teléfono ni correo cargados: tocá «Editar datos» para agregarlos.'));

    /* indicadores */
    const kpis = el('div', 'cf-kpis');
    if (d.conPagos) [[c.kpi[0], d.total], [c.kpi[1], d.saldado], [c.kpi[2], d.saldo], [c.kpi[3], d.vencido]].forEach(([k, v], i) => {
      const b = el('div', `cf-kpi${i === 3 && v > 0 ? ' mal' : i === 2 && v > 0 ? ' pend' : ''}`); b.append(el('span', null, k), el('strong', null, plata(v))); kpis.append(b);
    });

    /* límite de crédito (clientes) */
    let limite = null;
    if (ds === 'clientes') {
      const lim = num(t.limite_credito);
      limite = el('div', 'cf-limite');
      const txt = el('div', 'cf-limite-t');
      if (lim > 0 && !d.conPagos) { txt.append(el('span', null, 'Límite de crédito'), el('strong', null, plata(lim))); limite.append(txt); } else if (lim > 0) {
        const uso = d.saldo / lim; const pct = Math.round(uso * 100);
        txt.append(el('span', null, 'Límite de crédito'), el('strong', null, `${plata(lim)} · usado ${pct}%`));
        const barra = el('div', `cf-limite-b${uso > 1 ? ' mal' : uso > 0.8 ? ' pend' : ''}`); const ll = el('i'); ll.style.width = `${Math.min(100, Math.max(0, pct))}%`; barra.append(ll);
        limite.append(txt, barra);
        if (uso > 1) chips.append(el('span', 'cf-chip mal', 'Supera el límite'));
      } else { txt.append(el('span', null, 'Límite de crédito'), el('strong', null, 'Sin definir')); limite.append(txt); }
      if (editaFicha(ds)) {
        const b = el('button', 'gs-act cf-mini', lim > 0 ? 'Cambiar' : 'Definir'); b.type = 'button';
        b.onclick = () => {
          if (limite.querySelector('.cf-lim-form')) return;
          const fl = el('form', 'cf-lim-form'); const i = el('input'); i.type = 'number'; i.min = '0'; i.step = '0.01'; i.required = true; i.value = lim > 0 ? String(lim) : ''; i.placeholder = '0 para quitarlo'; i.setAttribute('aria-label', 'Límite de crédito en pesos (0 para quitarlo)');
          const g = el('button', 'gs-btn cf-mini', 'Guardar'); g.type = 'submit'; const c2 = el('button', 'gs-act cf-mini', 'Cancelar'); c2.type = 'button'; c2.onclick = () => fl.remove();
          fl.append(i, g, c2);
          fl.addEventListener('submit', async (e) => {
            e.preventDefault(); const n = Math.round(Number(i.value) * 100) / 100; const E = window.ERP;
            if (!(n >= 0) || !Number.isFinite(n)) { avisar('Escribí un importe válido.', true); return; }
            if (n === lim) { fl.remove(); return; }
            const conf = await E.confirmar({ tipo: 'modificar', titulo: 'Modificar límite de crédito', accion: `Vas a **modificar** el límite de crédito de ${t.razon_social}.`, registro: [['Cliente', t.razon_social], ['Código', t.id], ['Estación', E.estacionDe(t)]], cambios: [['Límite de crédito', lim > 0 ? E.plata2(lim) : 'Sin definir', n > 0 ? E.plata2(n) : 'Sin definir']],
              consecuencias: ['No cambia ningún comprobante ni saldo: solo el tope con el que se avisa.', n > 0 && d.saldo > n ? `Con este límite el cliente queda **excedido**: debe ${E.plata2(d.saldo)}.` : '', 'Queda anotado en el historial y se puede volver a cambiar.'], boton: 'Guardar cambios' });
            if (!conf) return;
            try { await actualizar(ds, t, { limite_credito: n }, 'Límite de crédito', `${plata(lim)} → ${plata(n)}`); avisar(n ? `Límite de crédito de ${t.id}: ${plata(n)}.` : `Límite de crédito de ${t.id} quitado.`); } catch (er) { avisar(motivo(er), true); }
          });
          limite.append(fl); i.focus();
        };
        limite.append(b);
      }
    }

    /* seguimiento comercial (clientes): último contacto y próximo contacto agendado */
    let seg = null;
    if (ds === 'clientes') {
      seg = el('div', 'cf-seg');
      const h0 = hoy(); const px = String(t.proximo_contacto || '').slice(0, 10); const ul0 = String(t.ultimo_contacto || '').slice(0, 10);
      const a1 = el('div', `cf-seg-i${px && px < h0 ? ' mal' : px === h0 ? ' pend' : ''}`);
      a1.append(el('span', null, 'Próximo contacto'), el('strong', null, px ? `${px === h0 ? 'Hoy' : fecha(px)}${px < h0 ? ' (atrasado)' : ''}` : 'Sin agendar'));
      if (px && t.proximo_motivo) a1.append(el('em', null, t.proximo_motivo));
      const a2 = el('div', 'cf-seg-i');
      a2.append(el('span', null, 'Último contacto'), el('strong', null, ul0 ? fecha(ul0) : 'Sin registrar'));
      if (ul0 && t.ultimo_contacto_tipo) a2.append(el('em', null, t.ultimo_contacto_tipo));
      seg.append(a1, a2);
    }

    /* acciones */
    const acc = el('div', 'cf-acciones');
    const accion = (txt, fn, cls) => { const b = el('button', cls || 'gs-btn', txt); b.type = 'button'; b.onclick = fn; acc.append(b); return b; };
    if (editaPagos) accion(ds === 'clientes' ? 'Nueva factura' : 'Cargar factura', () => nuevaFactura(ds, t));
    if (editaFicha(ds)) {
      accion('Registrar gestión', () => abrirNota(ds, t), 'gs-btn gs-btn-sec');
      const adj = el('input'); adj.type = 'file'; adj.hidden = true;
      adj.onchange = async () => {
        const f = adj.files[0]; adj.value = ''; if (!f) return;
        if (!(await window.ERP.confirmar({ tipo: 'agregar', titulo: 'Agregar documento', accion: `Vas a **agregar** un documento a la ficha de ${t.razon_social}.`, registro: [['Ficha', `${t.id} · ${t.razon_social}`], ['Archivo', f.name], ['Estación', window.ERP.estacionDe(t)]], consecuencias: ['El archivo queda guardado en la ficha, a la vista de quien la abra.', 'No cambia ningún importe.', 'Se puede deshacer: quitando el adjunto desde «Editar datos».'], boton: 'Agregar documento' }))) return;
        try { avisar(`Subiendo «${f.name}»…`); const a = await window.ERP.subirAdjunto(f); await actualizar(ds, t, { adjuntos: [...(Array.isArray(t.adjuntos) ? t.adjuntos : []), a] }, 'Adjunto agregado', f.name); avisar('Documento agregado.'); } catch (er) { avisar(motivo(er), true); }
      };
      accion('Adjuntar documento', () => adj.click(), 'gs-btn gs-btn-sec'); acc.append(adj);
      accion('Editar datos', () => { cerrar(); window.ERP.abrir(null, c.sub); setTimeout(() => ((window.ERP.editores && window.ERP.editores[ds]) || ((f) => window.ERP.editar(ds, f)))(t), 80); }, 'gs-btn gs-btn-sec');
      if (activo) accion('Dar de baja', () => window.ERP.quitar(ds, t), 'gs-act');
      else if (window.ERP.gerencia()) accion('Reactivar', () => window.ERP.reactivar(ds, t), 'gs-act');
    }
    if (ds === 'clientes' && d.pend.length) accion('Recordar deuda por WhatsApp', () => recordar(t, d), 'gs-btn gs-btn-wa');
    if (d.conPagos) accion('Estado de cuenta (PDF)', () => estadoCuenta(ds, t, d), 'gs-act');

    /* comprobantes pendientes */
    const secPend = el('section', 'cf-sec');
    secPend.append(el('h3', null, `Pendientes (${d.pend.length})`));
    const ul = el('ul', 'cf-lista');
    d.pend.slice().sort((a, b) => String(a.vence || a.fecha || '').localeCompare(String(b.vence || b.fecha || ''))).forEach((x2) => {
      const li = el('li', 'cf-item');
      const venc = x2.vence && String(x2.vence).slice(0, 10) < hoy();
      const izq = el('div', 'cf-item-t'); izq.append(el('strong', null, x2.texto), el('span', `cf-item-s${venc ? ' mal' : ''}`, `${x2.fecha ? fecha(x2.fecha) : ''}${x2.vence ? ` · vence ${fecha(x2.vence)}${venc ? ' (vencido)' : ''}` : ''} · ${x2.r.estado || 'Pendiente'}`));
      const der = el('div', 'cf-item-d'); der.append(el('strong', null, plata(x2.importe)));
      if (editaPagos) { const b = el('button', 'gs-btn cf-mini', c.verbo); b.type = 'button'; b.onclick = () => formSaldar(ds, x2, c, li); der.append(b); }
      li.append(izq, der); ul.append(li);
    });
    if (!d.pend.length) ul.append(el('li', 'gs-vacio', ds === 'clientes' ? 'No tiene comprobantes pendientes de cobro.' : 'No tiene comprobantes pendientes de pago.'));
    secPend.append(ul);

    /* movimientos */
    const secMov = el('section', 'cf-sec');
    const movs = [
      ...d.comp.filter((x2) => x2.saldado).map((x2) => ({ fecha: x2.r.fecha_pago || x2.fecha, tipo: `${x2.texto} · ${x2.r.estado}`, importe: x2.importe, extra: x2.r.medio_pago || '' })),
      ...d.otros.map((o) => ({ fecha: o.fecha, tipo: `${o.tipo} · ${o.estado || ''}`, importe: o.importe, extra: o.id })),
    ].sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
    secMov.append(el('h3', null, `Movimientos (${movs.length})`));
    const ul2 = el('ul', 'cf-lista');
    movs.slice(0, 40).forEach((m) => { const li = el('li', 'cf-item'); const izq = el('div', 'cf-item-t'); izq.append(el('strong', null, m.tipo), el('span', 'cf-item-s', `${fecha(m.fecha)}${m.extra ? ` · ${m.extra}` : ''}`)); const der = el('div', 'cf-item-d'); der.append(el('strong', null, plata(m.importe))); li.append(izq, der); ul2.append(li); });
    if (!movs.length) ul2.append(el('li', 'gs-vacio', 'Sin movimientos registrados todavía.'));
    secMov.append(ul2);

    /* notas */
    const secNotas = el('section', 'cf-sec cf-notas');
    const notas = Array.isArray(t.notas) ? t.notas.slice().reverse() : [];
    secNotas.append(el('h3', null, `Notas y gestiones (${notas.length})`));
    const ul3 = el('ul', 'cf-lista');
    notas.forEach((n) => { const li = el('li', 'cf-item cf-nota'); li.append(el('p', null, n.tipo && n.tipo !== 'Nota' ? `${n.tipo}: ${n.texto}` : n.texto), el('span', 'cf-item-s', `${fecha(window.SP_FH(n.fecha))} ${window.SP_FH(n.fecha).slice(11, 16)} · ${window.ERP.nombre(n.usuario) || ''}${n.recordar ? ` · recordar el ${fecha(n.recordar)}` : ''}`)); ul3.append(li); });
    if (!notas.length) ul3.append(el('li', 'gs-vacio', 'Sin gestiones. Usá «Registrar gestión» para anotar llamadas, visitas, acuerdos o reclamos.'));
    secNotas.append(ul3);

    /* documentos */
    const secDoc = el('section', 'cf-sec');
    const docs = (Array.isArray(t.adjuntos) ? t.adjuntos : []).filter((a) => a && typeof a.url === 'string');
    secDoc.append(el('h3', null, `Documentos (${docs.length})`));
    const dv = el('div', 'cf-docs');
    docs.forEach((a) => { const l = el('a', 'gs-adj', a.nombre || 'Documento'); l.href = a.url; l.target = '_blank'; l.rel = 'noopener'; dv.append(l); });
    if (!docs.length) dv.append(el('p', 'gs-vacio', 'Sin documentos adjuntos.'));
    secDoc.append(dv);

    const cuerpo = el('div', 'cf-cuerpo');
    // sin el área de pagos y cobros no hay saldos ni comprobantes: se dice, en vez de mostrar ceros
    const sinPagos = d.conPagos ? null : el('p', 'cf-nota-s', `Los comprobantes y el saldo de este ${ds === 'clientes' ? 'cliente' : 'proveedor'} los ve el área de pagos y cobros; tu perfil no los incluye.`);
    cuerpo.append(cont, ...(d.conPagos ? [kpis] : []), ...(seg ? [seg] : []), ...(limite ? [limite] : []), acc, ...(d.conPagos ? [secPend] : [sinPagos]), secNotas, ...(d.conPagos || d.otros.length ? [secMov] : []), secDoc);
    if (datosL.length) { const sd = el('section', 'cf-sec'); sd.append(el('h3', null, 'Datos'), dl); cuerpo.append(sd); }
    panel.replaceChildren(cab, cuerpo);
    panel.setAttribute('aria-label', `${c.titulo} ${t.razon_social || ''}`);
    cuerpo.scrollTop = scroll;
  };

  /* gestión: qué se hizo (llamada, visita, nota…) y, si hace falta, cuándo volver a contactar */
  const abrirNota = (ds, t) => {
    const sec = panel.querySelector('.cf-notas'); if (!sec || sec.querySelector('.cf-nota-form')) return;
    const cli = ds === 'clientes';
    const f = el('form', 'cf-nota-form');
    const lt = el('label', null, 'Tipo de gestión'); const tipo = el('select', 'dash-select'); GESTIONES.forEach((g) => tipo.add(new Option(g, g))); if (!cli) tipo.value = 'Nota'; lt.append(tipo);
    const ta = el('textarea'); ta.rows = 3; ta.maxLength = 600; ta.required = true; ta.placeholder = 'Ej.: llamé, se comprometió a pagar el viernes';
    const lr = el('label', null, cli ? 'Próximo contacto (opcional)' : 'Recordar el (opcional)'); const rec = el('input'); rec.type = 'date'; rec.min = hoy(); lr.append(rec);
    if (!cli && !editaVenc) lr.hidden = true; // el recordatorio de un proveedor se guarda como vencimiento: solo si el perfil los carga
    const lm = el('label', null, 'Para qué (opcional)'); const mot = el('input'); mot.maxLength = 100; mot.placeholder = 'Ej.: confirmar el pago'; lm.append(mot);
    const ok = el('button', 'gs-btn', 'Guardar gestión'); ok.type = 'submit';
    const no = el('button', 'gs-act', 'Cancelar'); no.type = 'button'; no.onclick = () => { f.remove(); dibujar(); };
    f.append(lt, ta, lr, ...(cli ? [lm] : []), ok, no);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!(await window.ERP.confirmar({ tipo: 'agregar', titulo: cli && tipo.value !== 'Nota' ? 'Agregar gestión' : 'Agregar nota', accion: `Vas a **agregar** una ${cli && tipo.value !== 'Nota' ? 'gestión' : 'nota'} a la ficha de ${t.razon_social}.`, registro: [['Ficha', `${t.id} · ${t.razon_social}`], ['Tipo', tipo.value], ['Texto', ta.value.trim().slice(0, 600)], [cli ? 'Próximo contacto' : 'Recordar el', rec.value ? fecha(rec.value) : ''], ['Estación', window.ERP.estacionDe(t)]],
        consecuencias: ['Queda en el historial de gestiones de la ficha, con tu usuario y la fecha.', rec.value ? (cli ? 'Se agenda el próximo contacto: va a aparecer en los avisos ese día.' : 'Se agrega un vencimiento de seguimiento para esa fecha.') : 'No cambia ningún importe.', 'Las gestiones no se borran: si hay un error, se aclara con otra nota.'], boton: 'Agregar' }))) return;
      ok.disabled = true;
      const nota = { texto: ta.value.trim().slice(0, 600), tipo: tipo.value, fecha: new Date().toISOString(), usuario: window.ERP.uid || '', ...(rec.value ? { recordar: rec.value } : {}) };
      const cambios = { notas: [...(Array.isArray(t.notas) ? t.notas : []), nota].slice(-60) };
      if (cli) {
        const contacto = tipo.value !== 'Nota';
        if (contacto) { cambios.ultimo_contacto = hoy(); cambios.ultimo_contacto_tipo = tipo.value; }
        if (rec.value) { cambios.proximo_contacto = rec.value; cambios.proximo_motivo = mot.value.trim().slice(0, 100); }
        else if (contacto && t.proximo_contacto && String(t.proximo_contacto).slice(0, 10) <= hoy()) { cambios.proximo_contacto = ''; cambios.proximo_motivo = ''; } // el contacto agendado ya se hizo
      }
      try {
        await actualizar(ds, t, cambios, cli && tipo.value !== 'Nota' ? `Gestión: ${tipo.value}` : 'Nota', nota.texto);
        if (rec.value && !cli) {
          const db = await window.ERP.db();
          const idv = `VEN-${Date.now().toString(36).toUpperCase()}`;
          await db.doc(`data/erp/vencimientos/${idv}`).set({ titulo: `Seguimiento ${t.razon_social}: ${nota.texto}`.slice(0, 140), tipo: 'Otro', fecha: rec.value, estacion: t.estacion || '', prioridad: 'Media', responsable: window.ERP.nombre(nota.usuario) || '', estado: 'Pendiente', creado: nota.fecha, creado_por: nota.usuario, creado_ts: db.ahora(), modificado: nota.fecha, modificado_por: nota.usuario });
        }
        f.remove(); avisar(rec.value ? (cli ? `Gestión guardada. Próximo contacto: ${fecha(rec.value)}.` : `Nota guardada. Te lo recuerda el ${fecha(rec.value)} en Vencimientos.`) : 'Gestión guardada.'); dibujar();
      } catch (er) { avisar(motivo(er), true); ok.disabled = false; }
    });
    sec.querySelector('h3').after(f); ta.focus();
  };

  /* texto armado con los comprobantes pendientes; se abre WhatsApp (o se copia) y queda una nota en la ficha */
  const recordar = async (t, d) => {
    const lista = d.pend.slice().sort((a, b) => String(a.vence || a.fecha || '').localeCompare(String(b.vence || b.fecha || '')));
    const h = hoy(); const total = lista.reduce((a, x) => a + x.importe, 0);
    const lineas = lista.slice(0, 12).map((x) => `• ${x.texto} · ${plata(x.importe)}${x.vence ? ` · ${String(x.vence).slice(0, 10) < h ? 'venció' : 'vence'} el ${fecha(x.vence)}` : ''}`);
    if (lista.length > 12) lineas.push(`• y ${lista.length - 12} comprobantes más`);
    const txt = `Hola${t.contacto ? ` ${t.contacto}` : ''}, ¿cómo estás? Te escribimos de Sala Group${t.estacion && t.estacion !== 'Grupo' ? ` (${t.estacion})` : ''} para recordarte los comprobantes pendientes de ${t.razon_social}:\n\n${lineas.join('\n')}\n\nTotal: ${plata(total)}.\n¿Nos confirmás la fecha de pago? Si ya lo abonaste, avisanos y lo registramos. ¡Gracias!`;
    const tel = String(t.telefono || '').replace(/[^\d+]/g, '');
    if (!(await window.ERP.confirmar({ tipo: 'agregar', titulo: 'Enviar recordatorio de deuda', accion: `Vas a **enviar un recordatorio** de deuda a ${t.razon_social}.`, registro: [['Cliente', `${t.id} · ${t.razon_social}`], ['Comprobantes', String(lista.length)], ['Importe', window.ERP.plata2(total)], ['Teléfono', tel || 'Sin teléfono: el mensaje se copia'], ['Estación', window.ERP.estacionDe(t)]], consecuencias: [tel ? 'Se abre WhatsApp con el mensaje armado: lo enviás vos desde ahí.' : 'El mensaje queda copiado para pegarlo donde quieras.', editaFicha('clientes') ? 'Se anota la gestión en la ficha del cliente, con la fecha de hoy.' : '', 'No cambia ningún comprobante ni importe.'], boton: 'Enviar recordatorio' }))) return;
    if (tel) window.open(`https://wa.me/${numWa(tel)}?text=${encodeURIComponent(txt)}`, '_blank', 'noopener');
    else { try { await navigator.clipboard.writeText(txt); avisar('No tiene teléfono cargado: el mensaje quedó copiado para pegarlo donde quieras.'); } catch { avisar('No se pudo copiar el mensaje: el navegador no dio permiso para el portapapeles.', true); } }
    if (editaFicha('clientes')) {
      const nota = { texto: `Recordatorio de deuda: ${lista.length} ${lista.length === 1 ? 'comprobante' : 'comprobantes'}, total ${plata(total)}.`, tipo: 'WhatsApp', fecha: new Date().toISOString(), usuario: window.ERP.uid || '' };
      try { await actualizar('clientes', t, { notas: [...(Array.isArray(t.notas) ? t.notas : []), nota].slice(-60), ultimo_contacto: hoy(), ultimo_contacto_tipo: 'WhatsApp' }, 'Gestión: WhatsApp', nota.texto); } catch { /* el mensaje ya salió */ }
    }
  };

  const nuevaFactura = (ds, t) => {
    const c = CONF[ds];
    cerrar();
    window.ERP.abrir('adm', 'adm-fac', true);
    setTimeout(() => {
      const f = document.querySelector('form.gs-form[data-ds="facturas"]'); if (!f) return;
      const set = (n, v) => { const e = f.elements.namedItem(n); if (e && v) e.value = v; };
      set('tipo', c.tipoFac); f.elements.namedItem('tipo')?.dispatchEvent(new Event('change'));
      window.dash.draw('sel_tercero');
      const st = f.elements.namedItem('tercero');
      if (st && ![...st.options].some((o) => o.value === t.razon_social)) st.add(new Option(t.razon_social, t.razon_social));
      set('tercero', t.razon_social); set('categoria', c.categoria); set('estacion', t.estacion); set('fecha', hoy());
      f.dispatchEvent(new Event('gs-cargado'));
      f.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(() => f.elements.namedItem('numero')?.focus(), 300);
    }, 120);
  };

  const estadoCuenta = async (ds, t, d) => {
    const c = CONF[ds];
    const filasPdf = d.comp.slice().sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || ''))).map((x2) => [fecha(x2.fecha), x2.texto, fecha(x2.vence), x2.r.estado || '', plata(x2.importe), x2.saldado ? fecha(x2.r.fecha_pago) : '']);
    const tot = ['TOTAL', '', '', `${c.kpi[2]}: ${plata(d.saldo)}`, plata(d.total), ''];
    try {
      const blob = window.ERP.pdf(`Estado de cuenta · ${t.razon_social}`, `${c.titulo} ${t.id}${t.cuit ? ` · CUIT ${t.cuit}` : ''} · ${t.estacion || ''} · al ${fecha(hoy())} · vencido ${plata(d.vencido)}`, ['Fecha', 'Comprobante', 'Vence', 'Estado', 'Importe', ds === 'clientes' ? 'Cobrado el' : 'Pagado el'], filasPdf, tot);
      const dl = await window.claude.use('downloads');
      await dl.save({ filename: `estado_cuenta_${String(t.razon_social).replace(/[^\w]+/g, '_')}_${hoy()}.pdf`, data: blob, mime: 'application/pdf' });
    } catch (er) { avisar(`No se pudo generar el PDF: ${er.message || er}`, true); }
  };

  const abrir = (ds, id) => {
    abierto = { ds, id };
    panel.replaceChildren();
    panel.hidden = false; fondo.hidden = false; document.body.classList.add('cf-abierta');
    dibujar();
    panel.querySelector('.cf-x')?.focus();
  };
  window.ERP.abrirTercero = abrir;

  /* tocar una fila de Clientes o Proveedores abre la ficha (antes que la ficha genérica) */
  document.addEventListener('click', (ev) => {
    const tr = ev.target.closest && ev.target.closest('tbody[data-ds="clientes"] tr, tbody[data-ds="proveedores"] tr');
    if (!tr || ev.target.closest('button, a, input, select, label')) return;
    const ds = tr.closest('tbody').dataset.ds; const id = decodeURIComponent(tr.dataset.key || '');
    if (!id || !filas(ds).some((r) => r.id === id)) return;
    ev.stopImmediatePropagation(); ev.preventDefault();
    abrir(ds, id);
  }, true);
  /* filas con aspecto de botón */
  const marcar = () => document.querySelectorAll('tbody[data-ds="clientes"] tr, tbody[data-ds="proveedores"] tr').forEach((tr) => { if (tr.dataset.key && !tr.classList.contains('cf-fila')) { tr.classList.add('cf-fila'); tr.title = 'Tocá para abrir la ficha'; } });
  let pend = false;
  new MutationObserver(() => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; marcar(); }); }).observe(document.body, { childList: true, subtree: true });
  marcar();

  datos.alCambiar(() => { if (abierto) dibujar(); });
}
