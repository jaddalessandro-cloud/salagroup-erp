/**
 * Clientes y Proveedores (reingeniería, fase 4): los dos maestros con menú propio.
 *
 *  - La ficha (alta y modificación) se guarda por el servidor (guardarTercero), que revisa el dígito verificador del
 *    CUIT, que no se repita en el maestro y quién cambia los datos para transferir. Las reglas de la base no dejan
 *    dar de alta una ficha ni cambiarle esos datos escribiendo directo.
 *  - Acá se avisa antes de mandar (con las mismas cuentas que usa el servidor: functions/lib/terceros.js), se arma el
 *    cuadro de confirmación —reforzado si cambian el CBU, el alias o el titular— y se muestra la lista de órdenes de
 *    compra, egresos y pólizas que todavía no tienen el código de un proveedor del maestro.
 *  - Una orden de compra o una póliza nueva elige su proveedor del maestro; si no existe, «Agregar proveedor» abre
 *    el alta y vuelve al formulario donde estaba la persona, que no pierde lo que había escrito.
 */
import * as TE from '../../functions/lib/terceros.js';

const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const filas = (id) => { const d = window.dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
const avisar = (t, err) => { if (window.ERP_AVISAR) window.ERP_AVISAR(t, err); };
const ff = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const FORM = { clientes: 'form-cli', proveedores: 'form-prv' };
const SUB = { clientes: 'adm-cli', proveedores: 'adm-prov' };
const OTRO = { clientes: 'proveedores', proveedores: 'clientes' };
const CAMPOS_BANCO = ['cbu', 'alias', 'titular'];
/* rótulo de cada dato, como lo ve la persona en el cuadro de confirmación */
const ROTULO = {
  razon_social: 'Razón social', condicion_iva: 'Condición de IVA', cuit: 'CUIT', estaciones: 'Estaciones', contacto: 'Contacto', telefono: 'Teléfono', email: 'Correo',
  domicilio: 'Domicilio', cta_cte: 'Cuenta corriente', limite_credito: 'Límite de crédito', plazo_pago: 'Plazo de pago', patentes: 'Patentes autorizadas',
  condiciones: 'Otras condiciones', observaciones: 'Observaciones', rubros: 'Rubros', medio_pago: 'Medio de pago habitual', cbu: 'CBU', alias: 'Alias', titular: 'Titular de la cuenta',
};

/** Antes de que corra el código del ERP: las tablas de fichas se filtran con «opera en alguna de las estaciones elegidas». */
export function instalarTerceros() { window.ERP_TERCEROS = TE; }

/* lo que contesta el servidor ya viene escrito para la persona: se muestra tal cual */
const motivoSrv = (ex) => {
  const c = String((ex && ex.code) || '');
  if (/failed-precondition|invalid-argument|permission-denied|already-exists|aborted/.test(c) && ex.message && !/^(internal|permission-denied|already-exists)$/i.test(ex.message)) return `No se guardó: ${ex.message}`;
  return window.ERP.motivo(ex);
};

export function montarTerceros(ctx, datos, role) {
  const ERP = window.ERP, dash = window.dash, P = window.ERP_PERMISOS;
  if (!ERP || !P) return;
  const guardar = ctx.llamar('guardarTercero');
  const puedeBanco = TE.puedeBanco(role);
  const plata = (v) => ERP.plata2(v);
  const estTexto = (r) => TE.textoEstaciones(TE.estacionesDe(r));
  const verDato = (k, v) => {
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '';
    if (k === 'estaciones') return TE.textoEstaciones(v);
    if (k === 'limite_credito') return Number(v) > 0 ? plata(v) : '';
    if (k === 'plazo_pago') return Number(v) > 0 ? `${v} días` : '';
    if (k === 'cbu') return TE.cbuCorto(v);
    return Array.isArray(v) ? v.join(', ') : String(v);
  };

  /* ---------- columnas calculadas de las dos tablas y filtro «fichas incompletas» ---------- */
  ERP.teSolo = ERP.teSolo || {}; // { clientes: true } → la tabla muestra solo las fichas incompletas
  const decorar = (ds) => (r) => ({
    ...r, _estaciones: estTexto(r),
    ...(ds === 'proveedores' ? { _rubros: Array.isArray(r.rubros) && r.rubros.length ? r.rubros.join(' · ') : r.rubro || '', _pago: r.cbu ? `CBU ${TE.cbuCorto(r.cbu)}` : r.alias ? `Alias ${r.alias}` : r.datos_bancarios ? 'Texto anterior' : '' } : {}),
  });
  ERP.preparar = ERP.preparar || {};
  Object.keys(FORM).forEach((ds) => {
    const previo = ERP.preparar[ds]; // la cartera de Clientes (src/shell/crm.js) ya pasa por acá
    ERP.preparar[ds] = (rows) => (previo ? previo(rows) : rows).filter((r) => !ERP.teSolo[ds] || !TE.completa(ds, r)).map(decorar(ds));
  });
  Object.keys(FORM).forEach((ds) => {
    const tabla = document.querySelector(`#${ds === 'clientes' ? 'tabla-cli' : 'tabla-prv'}`); if (!tabla) return;
    const caja = el('p', 'te-incompletas'); caja.dataset.draw = `te_inc_${ds}`; // vacía no se ve (un elemento oculto no se vuelve a dibujar)
    tabla.before(caja);
    dash.draw(`te_inc_${ds}`, (box) => {
      const inc = filas(ds).filter((r) => TE.activo(r) && !TE.completa(ds, r));
      if (!inc.length && !ERP.teSolo[ds]) { box.replaceChildren(); return; }
      const b = el('button', 'gs-act', ERP.teSolo[ds] ? 'Ver todas las fichas' : 'Ver cuáles'); b.type = 'button';
      b.onclick = () => { ERP.teSolo[ds] = !ERP.teSolo[ds]; dash.draw(`te_inc_${ds}`); dash.draw('tb_store'); if (ds === 'clientes') dash.draw('crm_panel'); };
      box.replaceChildren(el('strong', null, inc.length === 1 ? '1 ficha incompleta. ' : `${inc.length} fichas incompletas. `),
        `Se cargaron antes de pedir la condición de IVA, el contacto, las estaciones${ds === 'proveedores' ? ' y los rubros' : ' y si tiene cuenta corriente'}. Siguen funcionando igual; al editarlas se completan. `, b);
    });
  });

  /* ---------- formularios ---------- */
  const pendVolver = {}; // ds → { sub, form, campo, titulo }: a dónde volver después de un alta pedida desde otro formulario
  const montarForm = (ds) => {
    const form = document.getElementById(FORM[ds]); if (!form) return;
    const M = TE.MAESTROS[ds];
    const campo = (n) => form.elements.namedItem(n);
    const marcados = (n) => [...form.querySelectorAll(`input[type="checkbox"][name="${n}"]`)].filter((x) => x.checked).map((x) => x.value);
    const err = () => form.querySelectorAll('.gs-unsaved'), ok = () => form.querySelectorAll('.gs-saved');
    const decir = (t, mal) => { err().forEach((m) => { m.hidden = !mal; if (mal) m.textContent = t; }); ok().forEach((m) => { m.hidden = !!mal; if (!mal) { m.textContent = t; m.style.color = ''; } }); };
    const aviso = form.querySelector('.te-aviso');
    const rid = () => { const i = form.querySelector('input[name="_rid"]'); return i ? i.value : ''; };
    const previo = () => (rid() ? filas(ds).find((r) => r.id === rid()) || null : null);

    /* ayudas mientras se escribe */
    const ajustar = () => {
      if (ds === 'clientes') {
        const cc = campo('cta_cte').value === 'Sí';
        ['limite_credito', 'plazo_pago'].forEach((n) => { const x = campo(n); x.disabled = !cc; x.required = cc; if (!cc) x.value = ''; x.closest('label').classList.toggle('te-apagado', !cc); });
        const cf = campo('condicion_iva').value === 'Consumidor final';
        campo('cuit').placeholder = cf ? 'opcional para consumidor final' : '30-12345678-9';
      } else {
        CAMPOS_BANCO.forEach((n) => { campo(n).disabled = !puedeBanco; });
        const nota = form.querySelector('.te-banco-nota'); const p = previo();
        // una ficha que ya tiene datos para transferir no cambia de nombre ni de CUIT con un perfil que no los carga
        const fija = !!p && TE.tieneBanco(p) && !puedeBanco;
        ['razon_social', 'cuit'].forEach((n) => { const x = campo(n); x.readOnly = fija; x.title = fija ? 'Esta ficha tiene datos para transferir: la razón social y el CUIT los cambia Administración, Gerencia o un Administrador.' : ''; x.closest('label').classList.toggle('te-apagado', fija); });
        if (nota) nota.textContent = !puedeBanco ? 'Los datos para transferir los carga y los cambia Administración, Gerencia o un Administrador: con tu perfil se ven, pero no se modifican.'
          : `Los carga y los cambia Administración, Gerencia o un Administrador. Cambiarlos pide una confirmación aparte: es el dato por el que se puede desviar un pago.${p && p.datos_bancarios && !TE.tieneBanco(p) ? ` Texto que tenía la ficha antes: «${p.datos_bancarios}».` : ''}`;
      }
    };
    const mirarCuit = () => {
      if (!aviso) return;
      aviso.hidden = true; aviso.replaceChildren();
      const c = TE.soloDig(campo('cuit').value);
      if (c.length === 11 && TE.cuitValido(c)) campo('cuit').value = TE.cuitFormato(c);
      const rep = TE.conCuit(filas(ds), c, rid());
      if (rep) {
        const b = el('button', 'gs-act', 'Abrir esa ficha'); b.type = 'button'; b.onclick = () => ERP.abrirTercero && ERP.abrirTercero(ds, rep.id);
        aviso.append(`Ya hay un ${M.uno} con ese CUIT: ${rep.razon_social || rep.id} (${rep.id})${TE.activo(rep) ? '' : ', que está inactivo'}. No se carga dos veces. `, b);
        aviso.hidden = false; return;
      }
      if (c.length === 11 && !TE.cuitValido(c)) { aviso.textContent = 'El CUIT no es válido: el último número es el dígito verificador y no coincide. Revisalo contra la constancia.'; aviso.hidden = false; return; }
      const otro = TE.conCuit(filas(OTRO[ds]), c);
      if (otro) { aviso.textContent = `Ese CUIT también está cargado como ${TE.MAESTROS[OTRO[ds]].uno}: ${otro.razon_social} (${otro.id}). Las dos fichas quedan vinculadas por el CUIT.`; aviso.hidden = false; }
    };
    form.addEventListener('change', ajustar);
    campo('cuit').addEventListener('blur', mirarCuit);
    form.addEventListener('gs-cargado', () => { ajustar(); if (aviso) { aviso.hidden = true; aviso.replaceChildren(); } });
    form.addEventListener('reset', () => setTimeout(() => { ajustar(); if (aviso) { aviso.hidden = true; aviso.replaceChildren(); } }, 0));
    setTimeout(ajustar, 0);

    const limpiar = () => { form.reset(); form.querySelectorAll('input[name="_rid"]').forEach((i) => { i.value = ''; }); ERP.modoEdicion(form, false); };
    form.addEventListener('click', (ev) => { if (ev.target.closest && ev.target.closest('.gs-btn-cancel')) { limpiar(); decir('', false); ok().forEach((m) => { m.hidden = true; }); } });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err().forEach((m) => { m.hidden = true; }); ok().forEach((m) => { m.hidden = true; });
      const prev = previo(); const id = rid();
      if (id && !prev) { decir('No se guardó: esa ficha ya no está. Cancelá la edición y volvé a abrirla.', true); return; }
      const crudo = { estaciones: marcados('estaciones') };
      for (const x of form.elements) { if (!x.name || x.name.startsWith('_') || x.type === 'file' || x.type === 'checkbox') continue; crudo[x.name] = x.value; }
      if (ds === 'proveedores') crudo.rubros = marcados('rubros');
      const n = TE.normalizar(ds, crudo);
      if (n.error) { decir(`No se guardó: ${n.error}`, true); return; }
      const ficha = n.datos;
      let banco = null;
      if (ds === 'proveedores' && puedeBanco) { const b = TE.normalizarBanco(crudo); if (b.error) { decir(`No se guardó: ${b.error}`, true); return; } banco = b.banco; }
      const rep = TE.conCuit(filas(ds), ficha.cuit_n, id);
      if (rep) { mirarCuit(); decir(`No se guardó: ya hay un ${M.uno} con ese CUIT, ${rep.razon_social || rep.id} (${rep.id}). Te abrí su ficha.`, true); if (ERP.abrirTercero) ERP.abrirTercero(ds, rep.id); return; }
      const archivo = (() => { const f = [...form.elements].find((x) => x.type === 'file'); return f && f.files && f.files[0] ? f.files[0] : null; })();
      const cambiaBanco = !!banco && TE.cambiaBanco(prev, banco);
      const reforzada = cambiaBanco && TE.tieneBanco(prev);
      const parecidos = TE.parecidos(filas(ds), ficha.razon_social, id);
      const gemela = ficha.cuit_n ? TE.conCuit(filas(OTRO[ds]), ficha.cuit_n) : null;
      const claves = Object.keys(ficha).filter((k) => !['cuit_n', 'estacion', 'rubro'].includes(k));
      const registro = [[M.uno[0].toUpperCase() + M.uno.slice(1), [id, ficha.razon_social].filter(Boolean).join(' · ')], ['CUIT', ficha.cuit || 'Sin CUIT (consumidor final)'], ['Condición de IVA', ficha.condicion_iva], ['Estaciones', TE.textoEstaciones(ficha.estaciones)]];
      const advertencias = [
        parecidos.length ? `Ya hay ${parecidos.length === 1 ? 'una ficha' : `${parecidos.length} fichas`} con una razón social parecida: ${parecidos.slice(0, 3).map((r) => `${r.razon_social} (${r.id})`).join(', ')}. Revisá que no sea el mismo ${M.uno}.` : '',
        gemela ? `Ese CUIT también está cargado como ${TE.MAESTROS[OTRO[ds]].uno} (${gemela.id}): las dos fichas quedan vinculadas por el CUIT. Las cuentas no se compensan solas.` : '',
      ];
      let conf;
      if (!id) {
        conf = await ERP.confirmar({ tipo: 'agregar', titulo: `Agregar ${M.uno}`, accion: `Vas a **agregar** un ${M.uno} al maestro.`,
          registro: [...registro, ...claves.filter((k) => !['razon_social', 'cuit', 'condicion_iva', 'estaciones'].includes(k)).map((k) => [ROTULO[k] || k, verDato(k, ficha[k])]),
            ...(cambiaBanco ? [['CBU', TE.cbuCorto(banco.cbu)], ['Alias', banco.alias], ['Titular de la cuenta', banco.titular]] : []), ['Adjunto', archivo ? archivo.name : '']],
          consecuencias: [`Queda para elegir en los formularios que piden un ${M.uno}.`, 'Queda anotado en el historial con tu usuario.', `Se puede deshacer: durante ${window.ERP_QUITAR.MINUTOS_DESCARTE} minutos lo podés descartar; después se da de baja.`],
          advertencias, boton: `Agregar ${M.uno}` });
      } else {
        const cambios = claves.filter((k) => verDato(k, k === 'estaciones' && !Array.isArray(prev[k]) ? TE.estacionesDe(prev) : k === 'rubros' && !Array.isArray(prev[k]) ? (prev.rubro ? [prev.rubro] : []) : prev[k]) !== verDato(k, ficha[k]))
          .map((k) => [ROTULO[k] || k, verDato(k, k === 'estaciones' && !Array.isArray(prev[k]) ? TE.estacionesDe(prev) : k === 'rubros' && !Array.isArray(prev[k]) ? (prev.rubro ? [prev.rubro] : []) : prev[k]), verDato(k, ficha[k])]);
        if (cambiaBanco) {
          if (TE.soloDig(prev.cbu) !== banco.cbu) cambios.push(['CBU', TE.cbuCorto(prev.cbu), TE.cbuCorto(banco.cbu)]);
          if (String(prev.alias || '').toLowerCase() !== banco.alias.toLowerCase()) cambios.push(['Alias', prev.alias || '', banco.alias]);
          if (String(prev.titular || '') !== banco.titular) cambios.push(['Titular de la cuenta', prev.titular || '', banco.titular]);
        }
        if (archivo) cambios.push(['Adjunto', '', archivo.name]);
        if (!cambios.length) { ok().forEach((m) => { m.textContent = 'No cambiaste ningún dato: no hay nada para guardar.'; m.style.color = 'var(--color-warn)'; m.hidden = false; }); return; }
        conf = await ERP.confirmar(reforzada
          ? { tipo: 'modificar', peligro: true, titulo: 'Cambiar los datos para transferir', accion: `Vas a **modificar los datos para transferir** de ${ficha.razon_social}.`, registro, cambios,
            consecuencias: ['Los próximos pagos a este proveedor se van a hacer a la cuenta nueva.', 'El dato anterior queda guardado en la ficha y en el historial, con tu usuario y la fecha.', 'Se puede deshacer: volviendo a cargar el dato anterior, con esta misma confirmación.'],
            advertencias: ['Un cambio de CBU es la forma más común de desviar un pago. Confirmalo con el proveedor por un teléfono que ya conozcas, no por el que figura en el pedido de cambio.', ...advertencias],
            tilde: 'Lo confirmé con el proveedor por un teléfono que ya conocía', boton: 'Cambiar los datos para transferir' }
          : { tipo: 'modificar', titulo: `Modificar ${M.uno}`, accion: `Vas a **modificar** este ${M.uno}.`, registro, cambios,
            consecuencias: ['Los importes no cambian.', 'El cambio queda en el historial, dato por dato, con tu usuario.', 'Se puede deshacer: volviendo a editar la ficha.'], advertencias, boton: 'Guardar cambios' });
      }
      if (!conf) return; // canceló: el formulario queda como estaba
      const botones = form.querySelectorAll('button[type="submit"]'); botones.forEach((b) => { b.disabled = true; });
      try {
        const enviar = { ...ficha, ...(banco ? banco : {}) };
        const res = await guardar({ maestro: ds, ...(id ? { id } : {}), datos: enviar, ...(reforzada && conf.tilde ? { confirma_cbu: true } : {}) });
        const codigo = res.id;
        let sinAdj = '';
        if (archivo) {
          try {
            const adj = await ERP.subirAdjunto(archivo); const db = await ERP.db();
            await db.doc(`data/erp/${ds}/${codigo}`).update({ adjuntos: [...(prev && Array.isArray(prev.adjuntos) ? prev.adjuntos : []), adj], modificado: new Date().toISOString(), modificado_por: ERP.uid || '' });
          } catch (ex) { sinAdj = (ex && ex.message) || 'no se pudo subir el archivo'; }
        }
        limpiar();
        ok().forEach((m) => { m.textContent = sinAdj ? `Guardado ${codigo}, pero sin el adjunto: ${sinAdj}` : `${id ? 'Modificado' : 'Agregado'}: ${codigo}.`; m.style.color = sinAdj ? 'var(--color-warn)' : ''; m.hidden = false; });
        const v = pendVolver[ds];
        if (v && !id) { delete pendVolver[ds]; mostrarVuelve(ds); volver(v, { id: codigo, ...ficha }); }
      } catch (ex) {
        const existente = ex && ex.details && ex.details.existente;
        decir(motivoSrv(ex), true);
        if (existente && ERP.abrirTercero) ERP.abrirTercero(ds, existente);
      }
      botones.forEach((b) => { b.disabled = false; });
    });

    /* editar: la ficha vieja se lee con sus estaciones y su rubro de antes */
    ERP.editores = ERP.editores || {};
    ERP.editores[ds] = (fila) => {
      const r = filas(ds).find((x) => x.id === fila.id) || fila;
      ERP.editar(ds, { ...r, estaciones: Array.isArray(r.estaciones) && r.estaciones.length ? r.estaciones : (TE.estacionesDe(r).length === 4 && !/grupo/i.test(String(r.estacion || '')) ? [] : TE.estacionesDe(r)),
        rubros: Array.isArray(r.rubros) ? r.rubros : (TE.RUBROS.includes(r.rubro) ? [r.rubro] : []), cuit: r.cuit_n ? TE.cuitFormato(r.cuit_n) : r.cuit || '',
        limite_credito: Number(r.limite_credito) > 0 ? r.limite_credito : '', plazo_pago: Number(r.plazo_pago) > 0 ? r.plazo_pago : '', cbu: r.cbu || '' });
      ajustar();
    };
  };
  Object.keys(FORM).forEach(montarForm);

  /* ---------- «Agregar proveedor» (o cliente) desde otro formulario, sin perder lo escrito ---------- */
  const mostrarVuelve = (ds) => {
    const form = document.getElementById(FORM[ds]); const p = form && form.querySelector('.te-vuelve'); if (!p) return;
    const v = pendVolver[ds];
    p.hidden = !v; p.replaceChildren();
    if (!v) return;
    const no = el('button', 'gs-act', 'Volver sin agregar'); no.type = 'button'; no.onclick = () => { delete pendVolver[ds]; mostrarVuelve(ds); ERP.abrir(null, v.sub, true); };
    p.append(`Cuando lo guardes volvés a «${v.titulo}», con el ${TE.MAESTROS[ds].uno} ya elegido. `, no);
  };
  const volver = (v, ficha) => {
    ERP.abrir(null, v.sub, true);
    const f = document.getElementById(v.form); const c = f && f.elements.namedItem(v.campo);
    if (c) { if (c.tagName === 'SELECT') dash.draw(c.dataset.draw || 'sel_tercero'); c.value = ficha.razon_social; c.dispatchEvent(new Event('change', { bubbles: true })); f.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    avisar(`${ficha.razon_social} quedó en el maestro y elegido en «${v.titulo}».`);
  };
  /** Abre el alta del maestro con lo que ya se sabe; `desde` = { sub, form, campo, titulo } para volver al terminar. */
  ERP.altaTercero = (ds, sabido, desde) => {
    if (!P.edita(ds)) { avisar(`Tu perfil no carga ${TE.MAESTROS[ds].varios}: pedile el alta a quien los carga.`, true); return; }
    const form = document.getElementById(FORM[ds]); if (!form) return;
    if (desde) pendVolver[ds] = desde; else delete pendVolver[ds];
    ERP.abrir(null, SUB[ds], true);
    form.reset(); form.querySelectorAll('input[name="_rid"]').forEach((i) => { i.value = ''; }); ERP.modoEdicion(form, false);
    const set = (n, v) => { const x = form.elements.namedItem(n); if (x && v) x.value = v; };
    set('razon_social', sabido && sabido.razon_social); set('cuit', sabido && sabido.cuit && TE.cuitValido(sabido.cuit) ? TE.cuitFormato(sabido.cuit) : sabido && sabido.cuit);
    mostrarVuelve(ds);
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => { const x = form.elements.namedItem(sabido && sabido.razon_social ? 'condicion_iva' : 'razon_social'); if (x) x.focus(); }, 250);
  };

  /* ---------- órdenes de compra y pólizas: el proveedor se elige del maestro ---------- */
  const activos = () => filas('proveedores').filter(TE.activo);
  ERP.antes = ERP.antes || {};
  const ELIGE = { seguros: ['form-seg', 'compania', 'Contratos y seguros', 'adm-con'] }; // (fase 5: la orden de compra elige el proveedor en su propia ventana)
  Object.entries(ELIGE).forEach(([col, [formId, campo, titulo, sub]]) => {
    const form = document.getElementById(formId); const inp = form && form.elements.namedItem(campo);
    if (!inp) return;
    inp.setAttribute('list', 'lista-prov'); inp.setAttribute('autocomplete', 'off');
    const ayuda = el('span', 'gs-tercero-ayuda', 'Se elige del maestro. Si no figura: ');
    const b = el('button', 'gs-act', 'Agregar proveedor'); b.type = 'button';
    b.onclick = () => ERP.altaTercero('proveedores', { razon_social: inp.value.trim(), cuit: col === 'ordenes_compra' ? (form.elements.namedItem('cuit') || {}).value : '' }, { sub, form: formId, campo, titulo });
    ayuda.append(b); inp.closest('label').append(ayuda);
    // al elegir un proveedor del maestro, la orden toma su CUIT
    const cuit = col === 'ordenes_compra' ? form.elements.namedItem('cuit') : null;
    if (cuit) inp.addEventListener('change', () => { const f = activos().find((p) => TE.claveNombre(p.razon_social) === TE.claveNombre(inp.value)); if (f && (f.cuit_n || f.cuit)) cuit.value = TE.cuitFormato(f.cuit_n || f.cuit); });
    const previo = ERP.antes[col];
    ERP.antes[col] = (fila, prev, edicion) => {
      if (previo) previo(fila, prev, edicion);
      if (!(campo in fila)) return;
      const nombre = String(fila[campo] || '').trim();
      const igual = edicion && TE.claveNombre(nombre) === TE.claveNombre(prev[campo]) && (col !== 'ordenes_compra' || TE.soloDig(fila.cuit ?? prev.cuit) === TE.soloDig(prev.cuit));
      // un registro que se edita sin cambiarle el proveedor conserva su texto, su CUIT y su vínculo tal como estaban
      // (si no tenía vínculo, sigue en «Sin vincular»): el texto original no se reescribe con el nombre del maestro
      if (igual) return;
      const x = TE.cruzar(col, { ...prev, ...fila, tercero_id: '' }, activos());
      if (x.ficha) { fila.tercero_id = x.ficha.id; fila[campo] = x.ficha.razon_social; if (col === 'ordenes_compra' && (x.ficha.cuit_n || x.ficha.cuit)) fila.cuit = TE.cuitFormato(x.ficha.cuit_n || x.ficha.cuit); return; }
      const e = new Error(`No se guardó: «${nombre}» no está en el maestro de proveedores. Elegilo de la lista o agregalo con «Agregar proveedor».`); e.code = 'validacion'; throw e;
    };
  });

  /* ---------- lista de registros sin vincular a un proveedor ---------- */
  const DS_DE = { ordenes_compra: 'ordenes_compra', egresos: 'egresos', seguros: 'seguros' };
  const lista = () => TE.pendientes({ ordenes_compra: filas('ordenes_compra'), egresos: filas('egresos'), seguros: filas('seguros') }, filas('proveedores'));
  const vincular = async (items, uno) => {
    const db = await ERP.db(); let hechos = 0;
    for (const x of items) {
      // órdenes y gastos los escribe solo el servidor (fase 5); la póliza sigue siendo de Administración
      if (x.col === 'seguros') {
        await db.doc(`data/erp/${x.col}/${x.id}`).update({ tercero_id: x.ficha.id, modificado: new Date().toISOString(), modificado_por: ERP.uid || '' });
        await ERP.log(db, DS_DE[x.col], x.id, 'Vínculo con el proveedor', `${x.ficha.id} · ${x.ficha.razon_social} · ${x.como === 'cuit' ? 'coincide el CUIT' : 'coincide la razón social'} · el texto «${x.texto}» no se cambió`);
      } else await ctx.llamar('vincularTercero')({ col: x.col, id: x.id, tercero_id: x.ficha.id });
      hechos += 1;
    }
    avisar(uno ? `${uno.que} ${uno.id}: quedó con el código de ${uno.ficha.razon_social}.` : `${hechos} ${hechos === 1 ? 'registro vinculado' : 'registros vinculados'} con su proveedor.`);
  };
  dash.draw('te_pend', (box) => {
    const todos = lista();
    const porCuit = todos.filter((x) => x.como === 'cuit' && P.edita(x.col));
    const cab = el('div', 'te-pend-cab');
    const cuenta = (c) => todos.filter((x) => x.como === c).length;
    cab.append(el('p', null, todos.length ? `${todos.length} ${todos.length === 1 ? 'registro' : 'registros'} sin vincular: ${cuenta('cuit')} con el mismo CUIT que un proveedor, ${cuenta('nombre')} con la misma razón social y ${cuenta('sin')} que no coinciden con ninguno.` : 'No hay registros sin vincular: todas las órdenes de compra, los egresos y las pólizas con proveedor tienen su código del maestro.'));
    if (porCuit.length) {
      const b = el('button', 'gs-btn', `Vincular los ${porCuit.length} que coinciden por CUIT`); b.type = 'button';
      b.onclick = async () => {
        if (!(await ERP.confirmar({ tipo: 'modificar', titulo: 'Vincular por CUIT', accion: `Vas a **vincular** ${porCuit.length} ${porCuit.length === 1 ? 'registro' : 'registros'} con su proveedor del maestro.`, registro: [['Registros', String(porCuit.length)], ['Criterio', 'El CUIT escrito en el registro es el de un proveedor del maestro']],
          consecuencias: ['A cada registro se le agrega el código del proveedor. El texto que tenía no se toca.', 'Los importes no cambian.', 'Queda anotado en el historial, registro por registro.'], boton: 'Vincular' }))) return;
        b.disabled = true; try { await vincular(porCuit); } catch (ex) { avisar(ERP.motivo(ex), true); b.disabled = false; }
      };
      cab.append(b);
    }
    if (todos.length) {
      const d = el('button', 'gs-act', 'Descargar la lista'); d.type = 'button';
      d.onclick = async () => {
        const esc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
        const csv = [['Tipo', 'Código', 'Fecha', 'Texto del registro', 'CUIT escrito', 'Situación', 'Proveedor propuesto', 'Código del proveedor'], ...todos.map((x) => [x.que, x.id, ff(x.fecha), x.texto, x.cuit, x.como === 'cuit' ? 'Coincide el CUIT' : x.como === 'nombre' ? 'Coincide la razón social' : 'Proveedor sin vincular', x.ficha ? x.ficha.razon_social : '', x.ficha ? x.ficha.id : ''])].map((f) => f.map(esc).join(';')).join('\r\n');
        try { const dl = await window.claude.use('downloads'); await dl.save({ filename: `sin_vincular_${window.SP_HOY()}.csv`, data: new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' }), mime: 'text/csv' }); } catch (ex) { avisar(`No se pudo descargar: ${ex.message || ex}`, true); }
      };
      cab.append(d);
    }
    box.replaceChildren(cab);
    if (!todos.length) return;
    // un renglón por nombre: los trece egresos a «Banco del Plata» se resuelven de una vez, no de a uno
    const grupos = new Map();
    todos.forEach((x) => { const k = `${x.col}|${TE.claveNombre(x.texto)}|${x.como}|${x.ficha ? x.ficha.id : ''}|${TE.soloDig(x.cuit)}`; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(x); });
    const VARIOS = { ordenes_compra: 'órdenes de compra', egresos: 'egresos', seguros: 'pólizas' };
    const orden = { cuit: 0, nombre: 1, sin: 2 }, ordenCol = { ordenes_compra: 0, seguros: 1, egresos: 2 };
    const lista2 = [...grupos.values()].sort((a, b) => orden[a[0].como] - orden[b[0].como] || ordenCol[a[0].col] - ordenCol[b[0].col] || b.length - a.length || a[0].texto.localeCompare(b[0].texto, 'es'));
    const t = el('table', 'sp-table gs-left te-pend-t'); const th = el('tr');
    ['Qué es', 'Texto que tiene', 'Situación', 'Proveedor del maestro', ''].forEach((h) => th.append(el('th', null, h)));
    const thead = el('thead'); thead.append(th); const tb = el('tbody');
    lista2.slice(0, 300).forEach((g) => {
      const x = g[0]; const n = g.length; const tr = el('tr');
      const fechas = g.map((y) => y.fecha).filter(Boolean).sort();
      const tdQ = el('td'); tdQ.append(el('strong', null, n === 1 ? `${x.que} ${x.id}` : `${n} ${VARIOS[x.col]}`), el('span', 'te-pend-s', n === 1 ? ff(x.fecha) : fechas.length ? `del ${ff(fechas[0])} al ${ff(fechas[fechas.length - 1])}` : ''));
      const tdT = el('td'); tdT.append(el('span', null, x.texto)); if (x.cuit) tdT.append(el('span', 'te-pend-s', `CUIT escrito: ${x.cuit}`));
      const sit = el('span', `gs-st ${x.como === 'cuit' ? 'verde' : x.como === 'nombre' ? 'azul' : 'naranja'}`, x.como === 'cuit' ? 'Coincide el CUIT' : x.como === 'nombre' ? 'Razón social igual' : 'Proveedor sin vincular');
      const tdS = el('td'); tdS.append(sit);
      const tdA = el('td', 'gs-acciones');
      if (x.ficha && P.edita(x.col)) {
        const b = el('button', 'gs-act', n === 1 ? 'Vincular' : `Vincular los ${n}`); b.type = 'button';
        b.onclick = async () => {
          if (!(await ERP.confirmar({ tipo: 'modificar', titulo: 'Vincular con el proveedor', accion: `Vas a **vincular** ${n === 1 ? 'este registro' : `estos ${n} registros`} con un proveedor del maestro.`,
            registro: [[n === 1 ? x.que : 'Registros', n === 1 ? x.id : `${n} ${VARIOS[x.col]}`], ['Texto que tienen', x.texto], ['CUIT escrito', x.cuit], ['Proveedor', `${x.ficha.id} · ${x.ficha.razon_social}`], ['CUIT del proveedor', x.ficha.cuit || '']],
            consecuencias: [`A ${n === 1 ? 'el registro' : 'cada registro'} se le agrega el código del proveedor. El texto que tenía no se toca.`, 'Los importes no cambian.', 'Queda anotado en el historial con tu usuario.'],
            advertencias: [x.como === 'nombre' ? 'Coincide la razón social, no el CUIT: revisá que sea el mismo proveedor.' : ''], boton: 'Vincular' }))) return;
          b.disabled = true; try { await vincular(g, n === 1 ? x : null); } catch (ex) { avisar(ERP.motivo(ex), true); b.disabled = false; }
        };
        tdA.append(b);
      } else if (!x.ficha && P.edita('proveedores')) {
        const b = el('button', 'gs-act', 'Agregar proveedor'); b.type = 'button';
        b.onclick = () => ERP.altaTercero('proveedores', { razon_social: x.texto, cuit: x.cuit }, null);
        tdA.append(b);
      }
      tr.append(tdQ, tdT, tdS, el('td', null, x.ficha ? `${x.ficha.razon_social} (${x.ficha.id})` : '—'), tdA);
      tb.append(tr);
    });
    t.append(thead, tb); box.append(t);
    if (lista2.length > 300) box.append(el('p', 'sp-note', `Se muestran los primeros 300 nombres de ${lista2.length}. La lista completa, registro por registro, está en «Descargar la lista».`));
    box.append(el('p', 'sp-note', 'Un egreso puede nombrar a alguien que no es proveedor (un banco, un organismo, el personal): ese queda sin vincular y no hace falta cargarlo. «Descargar la lista» trae un renglón por registro.'));
  });

  let pend = false;
  datos.alCambiar(() => {
    if (pend) return; pend = true;
    requestAnimationFrame(() => { pend = false; const s = ERP.nav && ERP.nav.sub; if (s === 'prov-pend') dash.draw('te_pend'); if (s === 'adm-cli') dash.draw('te_inc_clientes'); if (s === 'adm-prov') dash.draw('te_inc_proveedores'); dash.draw('lista_prov'); });
  });
}
