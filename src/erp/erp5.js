/* ================= Sala Group · ventas por turno: carga en Caja › Ventas por turno y aviso obligatorio =================
 * La carga se hace en una sola ventana («Cargar ventas del turno»), que se abre desde Caja, desde Operativo y
 * desde la franja de aviso. Guarda en data/erp/ventas_fisicas (la misma fuente de las cantidades de Operativo).
 * Los cálculos están en turnos.js (window.TURNOS); acá solo hay pantalla y guardado.
 */
(() => {
  const ERP = window.ERP, T = window.TURNOS, dash = window.dash;
  const DS = 'ventas_fisicas', RUTA = 'data/erp/ventas_fisicas';
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const filas = (id) => { const d = dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
  const p2 = (n) => String(n).padStart(2, '0');
  const hoy = () => window.SP_HOY();
  const ahora = () => { const d = new Date(); return `${hoy()}T${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const ff = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
  const fc = (iso) => (iso === hoy() ? 'hoy' : iso === T.masDias(hoy(), -1) ? 'ayer' : `${iso.slice(8, 10)}/${iso.slice(5, 7)}`);
  const nf2 = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const nf0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
  const plata2 = (v) => `$ ${nf2.format(T.N(v))}`;
  const plata = (v) => window.SP.$(Math.round(T.N(v)));
  const cant = (v) => nf0.format(T.N(v));
  const avisar = (t, err) => { if (window.ERP_AVISAR) window.ERP_AVISAR(t, err); };
  const PERM = () => window.ERP_PERMISOS;
  /* quien no lee las ventas por turno no ve ni la franja ni los cuadros (y no se le piden los datos) */
  const lee = () => { const P = PERM(); return !!P && P.lee(DS); };
  const puede = () => lee() && ERP.puedeEditar(DS);
  const cfg = () => T.config(filas('config').find((r) => r.id === 'turnos'));
  /* el historial de precios es de Comercial: quien no lo lee recibe el precio del último turno */
  const precios = () => { const P = PERM(); return P && P.lee('precios') ? filas('precios') : []; };
  const delTurno = (fecha, estacion, turno) => filas(DS).filter((r) => r.fecha === fecha && r.estacion === estacion && (r.turno || '') === turno && !/^anulad/i.test(r.estado || ''));
  const seccion = () => (ERP.ve('caja-ventas') ? 'caja-ventas' : 'ope-per');

  /* ---------- ventana de carga ---------- */
  const abrir = (pre = {}) => {
    if (!puede()) { avisar('Tu perfil no carga ventas por turno.', true); return; }
    document.querySelectorAll('dialog.tu-dlg').forEach((x) => x.close());
    const pend = T.pendientes(filas(DS), cfg(), ahora());
    const base = { ...(pend[0] || {}), ...pre };
    const d = el('dialog', 'ci-dlg tu-dlg');
    const cab = el('div', 'ci-cab'); const tit = el('div'); const h = el('h3', null, 'Cargar ventas del turno');
    tit.append(h, el('p', 'ci-sub', 'Cantidad vendida y precio por litro de cada combustible. El importe se calcula solo.'));
    const x = el('button', 'cf-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.onclick = () => d.close();
    cab.append(tit, x);
    const f = el('form', 'tu-form'); f.noValidate = true;

    const campo = (rot, input, cls) => { const l = el('label', cls || null, rot); l.append(input); return l; };
    const iFecha = el('input'); iFecha.type = 'date'; iFecha.name = 'fecha'; iFecha.max = hoy(); iFecha.required = true; iFecha.value = T.esFecha(base.fecha) ? base.fecha : hoy();
    const iEst = el('select', 'dash-select'); iEst.name = 'estacion'; T.ESTACIONES.forEach((e) => iEst.add(new Option(e, e))); if (T.ESTACIONES.includes(base.estacion)) iEst.value = base.estacion;
    const iTur = el('select', 'dash-select'); iTur.name = 'turno'; T.LISTA.forEach((t) => iTur.add(new Option(t, t)));
    if (base.turno === '') iTur.add(new Option('Día completo (carga anterior)', ''));
    if (base.turno != null && [...iTur.options].some((o) => o.value === base.turno)) iTur.value = base.turno;
    else { // sin turno pedido: el primero del día que todavía no se cargó
      const m = T.cargados(filas(DS)); const libre = T.LISTA.find((t) => !m.has(T.clave(iFecha.value, iEst.value, t))); if (libre) iTur.value = libre;
    }
    const iResp = el('input'); iResp.name = 'responsable'; iResp.maxLength = 80; iResp.placeholder = 'Quién cerró el turno';
    const arriba = el('div', 'tu-campos'); arriba.append(campo('Fecha', iFecha), campo('Estación', iEst), campo('Turno', iTur), campo('Responsable del turno', iResp));

    const ya = el('p', 'tu-ya'); ya.hidden = true;
    const tabla = el('table', 'tu-tabla'); const thead = el('thead'); const trh = el('tr');
    [['Producto'], ['Cantidad', 'gs-num'], ['Precio por unidad', 'gs-num'], ['Importe', 'gs-num']].forEach(([t, c]) => trh.append(el('th', c || null, t)));
    thead.append(trh); const tbody = el('tbody'); const tfoot = el('tfoot'); tabla.append(thead, tbody, tfoot);
    const mas = el('select', 'dash-select tu-mas'); mas.setAttribute('aria-label', 'Agregar otro producto');
    const iSin = el('input'); iSin.type = 'checkbox'; iSin.name = 'sin_ventas';
    const lSin = el('label', 'tu-sin'); lSin.append(iSin, document.createTextNode(' Turno sin ventas (estación cerrada o sin despacho)'));
    const iObs = el('input'); iObs.name = 'observaciones'; iObs.maxLength = 200;
    const iAdj = el('input'); iAdj.type = 'file'; iAdj.name = '_adjunto';
    const abajo = el('div', 'tu-campos tu-abajo'); abajo.append(campo('Observaciones', iObs), campo('Adjuntar la planilla del turno (opcional)', iAdj));
    const err = el('p', 'ci-err'); err.hidden = true;
    const ok = el('button', 'gs-btn', 'Guardar turno'); ok.type = 'submit';
    const no = el('button', 'gs-act', 'Cancelar'); no.type = 'button'; no.onclick = () => d.close();
    const borrar = el('button', 'gs-act gs-act-warn tu-borrar', 'Quitar la carga de este turno'); borrar.type = 'button'; borrar.hidden = true;
    const pie = el('div', 'ci-pie'); pie.append(ok, no, borrar);
    const wrap = el('div', 'tu-tabla-w'); wrap.append(tabla);
    f.append(arriba, ya, wrap, mas, lSin, abajo, err, pie);

    let lineas = []; // { producto, c: input cantidad, p: input precio, i: celda importe }
    let previas = [];
    const decir = (t) => { err.textContent = t || ''; err.hidden = !t; };
    const totales = () => {
      let lit = 0, m3 = 0, tot = 0;
      lineas.forEach((l) => {
        const q = T.N(l.c.value), imp = q > 0 ? T.importe(q, l.p.value) : 0;
        l.i.textContent = q > 0 && T.N(l.p.value) > 0 ? plata2(imp) : '—';
        if (q > 0) { tot = T.r2(tot + imp); const u = T.unidadDe(l.producto); if (u === 'Litros') lit += q; else if (u === 'm³') m3 += q; }
      });
      const tr = el('tr'); const partes = []; if (lit) partes.push(`${cant(lit)} litros`); if (m3) partes.push(`${cant(m3)} m³`);
      const c1 = el('td', null, 'Total del turno'); const c2 = el('td', 'gs-num', partes.join(' · ')); c2.colSpan = 2; const c3 = el('td', 'gs-num tu-total', plata2(tot));
      tr.append(c1, c2, c3); tfoot.replaceChildren(tr);
      return tot;
    };
    const fila = (producto, cantidad, precio) => {
      const tr = el('tr'); const u = T.unidadDe(producto);
      const c = el('input'); c.type = 'number'; c.min = '0'; c.step = '0.01'; c.inputMode = 'decimal'; c.setAttribute('aria-label', `${producto}: cantidad en ${u.toLowerCase()}`); c.dataset.producto = producto; c.dataset.campo = 'cantidad'; c.placeholder = u === 'Litros' ? 'Litros' : u; if (cantidad) c.value = String(cantidad);
      const p = el('input'); p.type = 'number'; p.min = '0'; p.step = '0.01'; p.inputMode = 'decimal'; p.setAttribute('aria-label', `${producto}: precio por ${T.porUnidad(producto)}`); p.dataset.producto = producto; p.dataset.campo = 'precio'; p.placeholder = `$ por ${T.porUnidad(producto)}`; if (precio) p.value = String(precio);
      const i = el('td', 'gs-num tu-imp', '—');
      const n = el('td'); n.append(el('b', null, producto), el('span', 'tu-u', u === 'Litros' ? 'litros · $ por litro' : u === 'm³' ? 'm³ · $ por m³' : 'unidades · $ por unidad'));
      const tc = el('td', 'gs-num'); tc.append(c); const tp = el('td', 'gs-num'); tp.append(p);
      tr.append(n, tc, tp, i); tbody.append(tr);
      [c, p].forEach((inp) => inp.addEventListener('input', () => { decir(''); totales(); }));
      lineas.push({ producto, c, p, i });
    };
    const armarMas = () => {
      const faltan = T.PRODUCTOS.map((q) => q.nombre).filter((n) => !lineas.some((l) => l.producto === n));
      mas.replaceChildren(new Option('+ Agregar otro producto…', ''), ...faltan.map((n) => new Option(n, n)));
      mas.hidden = !faltan.length;
    };
    const cargar = () => {
      decir('');
      const fecha = iFecha.value, est = iEst.value, tur = iTur.value;
      previas = delTurno(fecha, est, tur);
      const todas = filas(DS), pr = precios();
      const prods = T.productosDe(todas, pr, est);
      previas.forEach((r) => { if (!r.sin_ventas && r.producto && !prods.includes(r.producto)) prods.push(r.producto); });
      tbody.replaceChildren(); lineas = [];
      prods.forEach((n) => {
        const mias = previas.filter((r) => !r.sin_ventas && r.producto === n);
        const q = mias.reduce((s, r) => s + T.N(r.cantidad), 0);
        const propio = mias.map((r) => T.N(r.precio)).find((v) => v > 0);
        fila(n, q || '', propio || T.precioSugerido(todas, pr, est, n, fecha) || '');
      });
      iSin.checked = previas.some((r) => r.sin_ventas);
      const r0 = previas.find((r) => r.responsable); if (r0) iResp.value = r0.responsable; else if (previas.length) iResp.value = '';
      const o0 = previas.find((r) => r.observaciones); iObs.value = o0 ? o0.observaciones : '';
      const hay = previas.length > 0;
      h.textContent = hay ? 'Corregir ventas del turno' : 'Cargar ventas del turno';
      ok.textContent = hay ? 'Guardar cambios' : 'Guardar turno';
      borrar.hidden = !hay;
      const u = previas.map((r) => ({ t: r.modificado || r.creado || '', q: r.modificado_por || r.creado_por || '' })).sort((a, b) => b.t.localeCompare(a.t))[0];
      ya.hidden = !hay;
      if (hay) { ya.textContent = `Este turno ya está cargado${u && u.q ? ` por ${ERP.nombre(u.q)}` : ''}${u && u.t ? ` (${window.SP_FH(u.t)})` : ''}. Lo que guardes reemplaza la carga anterior.`; }
      armarMas(); totales();
    };
    mas.addEventListener('change', () => { if (!mas.value) return; fila(mas.value, '', T.precioSugerido(filas(DS), precios(), iEst.value, mas.value, iFecha.value) || ''); armarMas(); totales(); lineas[lineas.length - 1].c.focus(); });
    [iFecha, iEst, iTur].forEach((i) => i.addEventListener('change', cargar));
    iSin.addEventListener('change', () => { decir(''); wrap.classList.toggle('tu-apagada', iSin.checked); });

    const carga = () => ({ fecha: iFecha.value, estacion: iEst.value, turno: iTur.value, sin_ventas: iSin.checked, responsable: iResp.value.trim(), observaciones: iObs.value.trim(), lineas: iSin.checked ? [] : lineas.map((l) => ({ producto: l.producto, cantidad: l.c.value, precio: l.p.value })) });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const c = carga(); const mal = T.validar(c, hoy());
      if (mal) { decir(mal); return; }
      decir('');
      {
        const nuevas = T.filasDe(c); const tot = nuevas.reduce((a, n) => T.r2(a + T.N(n.importe)), 0); const antes = previas.reduce((a, r) => T.r2(a + T.N(r.importe)), 0);
        const reg = [['Estación', c.estacion], ['Fecha', ff(c.fecha)], ['Turno', c.turno || 'Día completo'], ['Responsable', c.responsable], ...(c.sin_ventas ? [['Ventas', 'Turno sin ventas']] : nuevas.map((n) => [n.producto, `${n.cantidad} × ${plata2(n.precio)} = ${plata2(n.importe)}`])), ['Importe del turno', plata2(tot)], ['Adjunto', iAdj.files && iAdj.files[0] ? iAdj.files[0].name : '']];
        const quita = previas.filter((r) => !nuevas.some((n) => (n.sin_ventas ? !!r.sin_ventas : !r.sin_ventas && r.producto === n.producto)));
        const conf = await ERP.confirmar(previas.length
          ? { tipo: 'modificar', titulo: 'Modificar carga de turno', accion: 'Vas a **modificar** la carga de este turno.', registro: reg, cambios: [['Importe del turno', plata2(antes), plata2(tot)]], consecuencias: [tot === antes ? 'El importe del turno no cambia.' : `Las ventas de ${c.estacion} del ${ff(c.fecha)} ${tot > antes ? 'suben' : 'bajan'} ${plata2(Math.abs(tot - antes))}.`, quita.length ? `Se quitan ${quita.length} renglones que ya no figuran (${quita.map((r) => r.producto || 'sin ventas').join(', ')}): quedan guardados en la auditoría.` : '', 'El cambio queda en el historial, dato por dato, con tu usuario.'], boton: 'Guardar cambios' }
          : { tipo: 'agregar', titulo: 'Agregar carga de turno', accion: 'Vas a **agregar** la carga de este turno.', registro: reg, consecuencias: [c.sin_ventas ? 'El turno queda cargado como «sin ventas»: deja de figurar como pendiente.' : `Suma ${plata2(tot)} a las ventas de ${c.estacion} del ${ff(c.fecha)}.`, 'El turno deja de figurar en el aviso de cargas pendientes.', 'Se puede deshacer: volviendo a abrir el turno para corregirlo o eliminarlo.'], boton: 'Agregar carga' });
        if (!conf) return; // canceló: la ventana queda como estaba
      }
      ok.disabled = true;
      try {
        const db = await ERP.db(); const ts = new Date().toISOString(); const uid = ERP.uid || '';
        let adj = null, sinAdj = '';
        if (iAdj.files && iAdj.files[0]) { try { adj = await ERP.subirAdjunto(iAdj.files[0]); } catch (ex) { sinAdj = (ex && ex.message) || 'no se pudo subir el archivo'; } }
        const quedan = [...previas]; let total = 0;
        for (const n of T.filasDe(c)) {
          const { id, ...datos } = n; total = T.r2(total + T.N(datos.importe));
          const i = quedan.findIndex((r) => (n.sin_ventas ? !!r.sin_ventas : !r.sin_ventas && r.producto === n.producto));
          const prev = i >= 0 ? quedan.splice(i, 1)[0] : null;
          if (adj) datos.adjuntos = [...(prev && Array.isArray(prev.adjuntos) ? prev.adjuntos : []), adj];
          if (prev) {
            await db.doc(`${RUTA}/${prev.id}`).update({ ...datos, modificado: ts, modificado_por: uid });
            await ERP.log(db, DS, prev.id, 'Modificación', ERP.cambios(prev, datos) || 'Sin cambios de datos');
          } else {
            await db.collection(RUTA).doc(id).set({ ...datos, creado: ts, creado_por: uid, modificado: ts, modificado_por: uid });
            await ERP.log(db, DS, id, 'Alta', `Turno ${c.turno || 'día completo'} · ${c.estacion} · ${c.fecha} · ${datos.producto}: ${datos.cantidad} × ${datos.precio} = ${datos.importe}`);
          }
        }
        // lo que estaba cargado y ya no figura en el turno se da de baja (queda en el historial)
        for (const r of quedan) { await db.doc(`${RUTA}/${r.id}`).delete(); await ERP.log(db, DS, r.id, 'Baja', JSON.stringify(r).slice(0, 600)); }
        d.close();
        avisar(sinAdj ? `Turno guardado, pero sin el adjunto: ${sinAdj}` : `Turno guardado · ${c.estacion} · ${c.turno || 'día completo'} del ${ff(c.fecha)} · ${c.sin_ventas ? 'sin ventas' : plata2(total)}`, !!sinAdj);
      } catch (ex) { decir(ERP.motivo(ex)); ok.disabled = false; }
    });
    borrar.onclick = async () => {
      const antes = previas.reduce((a, r) => T.r2(a + T.N(r.importe)), 0);
      const conf = await ERP.confirmar({ tipo: 'quitar', titulo: 'Quitar carga de turno', accion: 'Vas a **quitar** la carga completa de este turno.', registro: [['Estación', iEst.value], ['Fecha', ff(iFecha.value)], ['Turno', iTur.value || 'Día completo'], ['Renglones', String(previas.length)], ['Importe del turno', plata2(antes)]], motivo: true,
        consecuencias: [`Las ventas de ${iEst.value} del ${ff(iFecha.value)} bajan ${plata2(antes)}.`, 'El turno vuelve a figurar como pendiente de carga.', 'No se pierde: los renglones quedan guardados en la auditoría y un Administrador los puede recuperar.'], boton: 'Quitar carga' });
      if (!conf) return;
      borrar.disabled = true;
      try {
        const db = await ERP.db();
        for (const r of previas) { await db.doc(`${RUTA}/${r.id}`).delete(); await ERP.log(db, DS, r.id, 'Baja', `Motivo: ${conf.motivo} · ${JSON.stringify(r).slice(0, 500)}`); }
        d.close(); avisar(`Se quitó la carga del turno ${iTur.value || 'día completo'} de ${iEst.value} del ${ff(iFecha.value)}.`);
      } catch (ex) { decir(ERP.motivo(ex)); borrar.disabled = false; }
    };

    d.append(cab, f);
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
    cargar();
    const primero = lineas.find((l) => !l.c.value) || lineas[0]; if (primero) primero.c.focus();
    return d;
  };
  /* Inicio usa estos tres para sus tarjetas «Ventas del día» y «Turnos pendientes» */
  ERP.turnos = { abrir, lee, seccion, pendientes: () => (lee() ? T.pendientes(filas(DS), cfg(), ahora()) : []) };
  /* «Editar» en la tabla de cantidades abre el turno entero */
  ERP.editores = ERP.editores || {};
  ERP.editores[DS] = (r) => abrir({ fecha: r.fecha, estacion: r.estacion, turno: T.LISTA.includes(r.turno) ? r.turno : '' });
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-turno-cargar]'); if (b) { e.preventDefault(); abrir(); } });

  /* ---------- cuadro del día: estación × turno ---------- */
  let dia = '';
  const chip = (color, texto) => el('span', `gs-st ${color}`, texto);
  dash.draw('turnos_dia', (cont) => {
    if (!lee()) { cont.replaceChildren(); return; }
    const C = cfg(), todas = filas(DS), mapa = T.cargados(todas), now = ahora();
    if (!dia || dia > hoy()) dia = hoy();
    const cab = el('div', 'tu-nav');
    const ant = el('button', 'gs-act', '‹'); ant.type = 'button'; ant.setAttribute('aria-label', 'Día anterior'); ant.onclick = () => { dia = T.masDias(dia, -1); dash.draw('turnos_dia'); };
    const sig = el('button', 'gs-act', '›'); sig.type = 'button'; sig.setAttribute('aria-label', 'Día siguiente'); sig.disabled = dia >= hoy(); sig.onclick = () => { dia = T.masDias(dia, 1); dash.draw('turnos_dia'); };
    const inp = el('input'); inp.type = 'date'; inp.max = hoy(); inp.value = dia; inp.setAttribute('aria-label', 'Día a revisar'); inp.onchange = () => { if (T.esFecha(inp.value)) { dia = inp.value; dash.draw('turnos_dia'); } };
    const bh = el('button', 'gs-act', 'Hoy'); bh.type = 'button'; bh.hidden = dia === hoy(); bh.onclick = () => { dia = hoy(); dash.draw('turnos_dia'); };
    cab.append(ant, inp, sig, bh);
    if (puede()) { const b = el('button', 'gs-btn tu-cargar', '+ Cargar ventas del turno'); b.type = 'button'; b.onclick = () => abrir(dia === hoy() ? {} : { fecha: dia }); cab.append(b); }
    const tabla = el('table', 'sp-table gs-left tu-dia'); const th = el('thead'); const trh = el('tr');
    ['Estación', ...T.LISTA, 'Total del día'].forEach((t, i) => trh.append(el('th', i === 4 ? 'gs-num' : null, t))); th.append(trh);
    const tb = el('tbody');
    const ests = T.ESTACIONES.filter((e) => ERP.enUnidad({ estacion: e }) && ((C.estaciones[e] || []).length || T.LISTA.some((t) => mapa.has(T.clave(dia, e, t)))));
    ests.forEach((e) => {
      const tr = el('tr'); tr.append(el('td', 'tu-est', e)); let lit = 0, m3 = 0, imp = 0, hay = false;
      const vol = (l, m) => [l ? `${cant(l)} l` : '', m ? `${cant(m)} m³` : ''].filter(Boolean).join(' · ');
      T.LISTA.forEach((t) => {
        const td = el('td', 'tu-celda'); const c = mapa.get(T.clave(dia, e, t)); const exigido = (C.estaciones[e] || []).includes(t);
        const v = T.vence(dia, t, C.horarios[e]);
        if (c) { hay = true; lit += c.litros; m3 += c.m3 || 0; imp = T.r2(imp + c.importe); td.append(chip('verde', 'Cargado'), el('span', 'tu-det', c.sin_ventas ? 'Sin ventas' : [vol(c.litros, c.m3), plata(c.importe)].filter(Boolean).join(' · '))); }
        else if (!exigido) td.append(el('span', 'tu-det', 'No se exige'));
        else if (C.activa && now >= v) td.append(chip('rojo', 'Falta cargar'), el('span', 'tu-det', `Cerró ${v.slice(11)}${v.slice(0, 10) !== dia ? ' del día siguiente' : ''}`));
        else td.append(chip('gris', 'Abierto'), el('span', 'tu-det', `Cierra ${v.slice(11)}`));
        if (puede()) { const b = el('button', 'gs-act', c ? 'Corregir' : 'Cargar'); b.type = 'button'; b.setAttribute('aria-label', `${c ? 'Corregir' : 'Cargar'} ${e} · ${t} del ${ff(dia)}`); b.onclick = () => abrir({ fecha: dia, estacion: e, turno: t }); td.append(b); }
        tr.append(td);
      });
      tr.append(el('td', 'gs-num tu-tot', hay ? [vol(lit, m3), plata(imp)].filter(Boolean).join(' · ') : '—'));
      tb.append(tr);
    });
    if (!ests.length) { const tr = el('tr'); const td = el('td', null, 'No hay turnos exigidos para la unidad elegida.'); td.colSpan = 5; tr.append(td); tb.append(tr); }
    tabla.append(th, tb);
    const w = el('div', 'sp-tw'); w.append(tabla);
    cont.replaceChildren(cab, w);
  });

  /* ---------- últimos turnos cargados ---------- */
  dash.draw('turnos_lista', (tb) => {
    if (!lee()) { tb.replaceChildren(); return; }
    const lista = [...T.cargados(filas(DS)).values()].filter((o) => ERP.enUnidad(o)).sort((a, b) => b.fecha.localeCompare(a.fecha) || a.estacion.localeCompare(b.estacion) || T.LISTA.indexOf(b.turno) - T.LISTA.indexOf(a.turno));
    if (!lista.length) return window.spVacia(tb, 8, 'Todavía no se cargó ningún turno.');
    ERP.pedirNombres(lista.map((o) => o.modificado_por).filter(Boolean), 'turnos_lista');
    const ver = ERP.tramo(tb, lista);
    tb.replaceChildren(...ver.map((o) => {
      const tr = el('tr');
      tr.append(el('td', null, ff(o.fecha)), el('td', null, o.estacion), el('td', null, o.turno), el('td', 'gs-num', o.sin_ventas ? '—' : [o.litros ? `${cant(o.litros)} l` : '', o.m3 ? `${cant(o.m3)} m³` : ''].filter(Boolean).join(' · ') || '—'), el('td', 'gs-num', o.sin_ventas ? 'Sin ventas' : plata(o.importe)), el('td', null, o.responsable || ''), el('td', null, o.modificado_por ? `${ERP.nombre(o.modificado_por)} · ${window.SP_FH(o.modificado)}` : ''));
      const ta = el('td', 'gs-acciones');
      if (puede()) { const b = ERP.botonIcono('editar', 'Corregir el turno'); b.onclick = () => abrir({ fecha: o.fecha, estacion: o.estacion, turno: o.turno }); ta.append(b); }
      tr.append(ta); return tr;
    }));
    if (ver.length < lista.length) ERP.tramoPie(tb, ver.length, lista.length, 8);
  });

  /* ---------- franja de aviso (toda la pantalla) e insignias del menú ---------- */
  const insignias = (n) => {
    const P = PERM(); if (!P) return;
    const sub = seccion(), mod = sub.split('-')[0];
    // la insignia va como atributo (la dibuja la hoja de estilos): el texto del botón no cambia
    document.querySelectorAll('[data-tu-pend]').forEach((x) => { x.removeAttribute('data-tu-pend'); x.removeAttribute('title'); });
    if (!n) return;
    const poner = (b) => { if (!b) return; b.dataset.tuPend = n > 99 ? '99+' : String(n); b.title = `${n} turno${n === 1 ? '' : 's'} de ventas sin cargar`; };
    poner(document.querySelector(`.gs-nav .sp-tab[data-tab="${mod}"]`));
    poner(document.querySelector(`.gs-subnav-btn[data-go="${sub}"]`));
    document.querySelectorAll(`.gs-subtab[data-sub="${sub}"]`).forEach(poner);
  };
  dash.draw('turnos_aviso', (cont) => {
    if (!puede()) { cont.replaceChildren(); cont.classList.remove('on'); insignias(0); return; }
    const pend = T.pendientes(filas(DS), cfg(), ahora());
    insignias(pend.length);
    cont.classList.toggle('on', pend.length > 0);
    if (!pend.length) { cont.replaceChildren(); return; }
    const dias = T.porDia(pend), atrasados = pend.filter((p) => p.dias > 0).length;
    const ic = el('span', 'tu-aviso-ic', '!'); ic.setAttribute('aria-hidden', 'true');
    const tx = el('div', 'tu-aviso-tx');
    tx.append(el('b', null, `Carga diaria obligatoria: ${pend.length === 1 ? 'falta 1 turno' : `faltan ${pend.length} turnos`} de ventas${atrasados ? ` (${atrasados} de días anteriores)` : ''}`));
    const det = dias.slice(0, 4).map((x) => `${x.estacion} ${fc(x.fecha)}: ${x.turnos.join(', ')}`).join(' · ') + (dias.length > 4 ? ` · y ${dias.length - 4} más` : '');
    tx.append(el('span', null, det));
    const b = el('button', 'tu-aviso-b', 'Cargar ahora'); b.type = 'button'; b.onclick = () => abrir({ fecha: pend[0].fecha, estacion: pend[0].estacion, turno: pend[0].turno });
    const v = el('button', 'tu-aviso-v', 'Ver el detalle'); v.type = 'button'; v.onclick = () => { dia = pend[0].fecha; ERP.abrir(null, seccion(), true); dash.draw('turnos_dia'); };
    cont.replaceChildren(ic, tx, b, v);
  });
  /* los turnos vencen con el reloj, no con un cambio de datos: se vuelve a mirar cada minuto */
  setInterval(() => { dash.draw('turnos_aviso'); dash.draw('turnos_dia'); }, 60000);
  /* la franja queda fija debajo de la barra superior, mida lo que mida */
  const barra = document.querySelector('.gs-topbar');
  if (barra && window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty('--tu-top', `${Math.round(barra.getBoundingClientRect().height)}px`)).observe(barra);

  /* ---------- configuración de la carga obligatoria (Administrador) ---------- */
  let cfgSucio = false;
  dash.draw('turnos_cfg', {
    mount: (cont) => {
      const f = el('form', 'tu-cfg-form');
      const act = el('input'); act.type = 'checkbox'; act.name = 'activa';
      const lAct = el('label', 'tu-sin'); lAct.append(act, document.createTextNode(' Exigir la carga diaria y mostrar el aviso'));
      const desde = el('input'); desde.type = 'date'; desde.name = 'desde';
      const lDesde = el('label', null, 'Exigir desde (vacío: desde el primer turno cargado)'); lDesde.append(desde);
      const horas = el('div', 'tu-campos');
      horas.append(lDesde);
      const tabla = el('table', 'sp-table gs-left tu-cfg-t'); const trh = el('tr'); ['Estación', ...T.LISTA.map((t) => `${t} · cierre${t === 'Noche' ? ' (día siguiente)' : ''}`)].forEach((t) => trh.append(el('th', null, t))); const th = el('thead'); th.append(trh); const tb = el('tbody');
      T.ESTACIONES.forEach((e) => {
        const tr = el('tr'); tr.append(el('td', null, e));
        T.LISTA.forEach((t) => {
          const c = el('input'); c.type = 'checkbox'; c.name = `ex_${e}_${t}`; c.setAttribute('aria-label', `Exigir ${t} en ${e}`);
          const h = el('input'); h.type = 'time'; h.name = `cierre_${e}_${t}`; h.required = true; h.setAttribute('aria-label', `Cierre del turno ${t} en ${e}`);
          const td = el('td', 'tu-cfg-celda'); td.append(c, h); tr.append(td);
        });
        tb.append(tr);
      });
      tabla.append(th, tb);
      const msg = el('span', 'tu-cfg-msg'); const ok = el('button', 'gs-btn', 'Guardar'); ok.type = 'submit';
      const pie = el('div', 'ci-pie'); pie.append(ok, msg);
      f.append(lAct, horas, el('p', 'sp-note', 'Marcá los turnos que trabaja cada estación (solo esos se exigen) y la hora en que cierra cada uno: desde esa hora, si no se cargó, aparece el aviso.'), tabla, pie);
      f.addEventListener('input', () => { cfgSucio = true; msg.textContent = ''; });
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const g = (n) => f.elements.namedItem(n);
        const doc = { activa: g('activa').checked, desde: T.esFecha(g('desde').value) ? g('desde').value : '', horarios: {}, estaciones: {} };
        T.ESTACIONES.forEach((x) => { doc.horarios[x] = {}; T.LISTA.forEach((t) => { const v = g(`cierre_${x}_${t}`).value; doc.horarios[x][t] = T.esHora(v) ? v : T.CIERRES_ESTACION[x][t]; }); });
        T.ESTACIONES.forEach((x) => { doc.estaciones[x] = T.LISTA.filter((t) => g(`ex_${x}_${t}`).checked); });
        const C0 = cfg(); const linea = (o) => T.ESTACIONES.map((x) => `${x}: ${T.LISTA.filter((t) => ((o.estaciones || {})[x] || []).includes(t)).map((t) => `${t} ${((o.horarios || {})[x] || {})[t] || ''}`).join(', ') || 'ninguno'}`);
        const a0 = linea(C0), a1 = linea(doc);
        const camb = [['Carga exigida', C0.activa ? 'Sí' : 'No', doc.activa ? 'Sí' : 'No'], ['Se exige desde', C0.desde ? ff(C0.desde) : 'El primer turno cargado', doc.desde ? ff(doc.desde) : 'El primer turno cargado'], ...a1.map((t, i) => ['Turnos y cierres', a0[i], t])].filter(([, a, b]) => a !== b);
        if (!camb.length) { cfgSucio = false; msg.textContent = 'No cambiaste nada.'; return; }
        if (!(await ERP.confirmar({ tipo: 'modificar', titulo: 'Modificar configuración de la carga por turno', accion: 'Vas a **modificar** qué turnos se exigen y a qué hora cierran.', cambios: camb, consecuencias: ['Cambia el aviso de cargas pendientes para todos los usuarios.', 'No cambia ninguna venta ya cargada.', 'Queda anotado en el historial y se puede volver a cambiar.'], boton: 'Guardar cambios' }))) return;
        ok.disabled = true;
        try {
          const db = await ERP.db(); await db.doc('data/erp/config/turnos').set({ ...doc, modificado: new Date().toISOString(), modificado_por: ERP.uid || '' });
          await ERP.log(db, 'config', 'turnos', 'Configuración de la carga por turno', `${doc.activa ? 'exigida' : 'sin exigir'} · desde ${doc.desde || 'el primer turno cargado'} · ${T.ESTACIONES.map((x) => `${x}: ${T.LISTA.filter((t) => doc.estaciones[x].includes(t)).map((t) => `${t} ${doc.horarios[x][t]}`).join(', ') || 'ninguno'}`).join('; ')}`);
          cfgSucio = false; msg.textContent = 'Guardado.'; avisar('Configuración de la carga por turno guardada.');
        } catch (ex) { msg.textContent = ERP.motivo(ex); avisar(ERP.motivo(ex), true); }
        ok.disabled = false;
      });
      cont.append(f);
      return f;
    },
    update: (cont, f) => {
      if (cfgSucio || f.contains(document.activeElement)) return;
      const C = cfg(); const g = (n) => f.elements.namedItem(n);
      g('activa').checked = C.activa; g('desde').value = C.desde;
      T.ESTACIONES.forEach((x) => T.LISTA.forEach((t) => { g(`cierre_${x}_${t}`).value = C.horarios[x][t]; }));
      T.ESTACIONES.forEach((x) => T.LISTA.forEach((t) => { g(`ex_${x}_${t}`).checked = C.estaciones[x].includes(t); }));
    },
  });
})();
