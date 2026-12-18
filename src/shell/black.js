/**
 * Black Edition: espacio reservado con la cartera de cheques (reingeniería, fase 6).
 *
 * No está en el menú lateral: se entra por un botón propio de la barra superior, que se dibuja solo si la persona tiene
 * la habilitación individual (marca «reservado» en la credencial). Sin la marca no hay botón, y aunque alguien lo
 * dibujara a mano, las reglas de la base y el servidor no entregan nada.
 *
 * La pantalla solo lee (con su propia escucha, que se abre al entrar y se corta al salir): todo lo que se guarda se le
 * pide al servidor (functions/black.js), que vuelve a revisar cada dato con las mismas cuentas (functions/lib/black.js).
 */
import { collection, doc, onSnapshot, query, orderBy, limit } from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import * as B from '../../functions/lib/black.js';
import { IDS, NOMBRE } from '../../functions/lib/estaciones.js';
import { cuitFormato, soloDig } from '../../functions/lib/terceros.js';
import { perfilNombre } from '../../functions/lib/permisos.js';
import { el, filas, avisar, ff, hoy, motivoSrv, coincide, campo, entrada, numero, fecha, texto, lista, grupo, nota, boton, tabla, fila, acciones, tramo, dialogo, codigoOp, anular } from './libro-ui.js';

const plata = B.plata;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const mesTexto = (m) => (/^\d{4}-\d{2}$/.test(m) ? `${MESES[Number(m.slice(5)) - 1]} de ${m.slice(0, 4)}` : 'ese mes');
const COLOR = { 'En cartera': 'azul', Entregado: 'verde', Depositado: 'verde', Negociado: 'naranja', Cobrado: 'verde', Rechazado: 'rojo', Anulado: 'gris' };
const limpio = (s) => String(s || 'archivo').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
const fechaHora = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d); };

export function montarBlack(ctx, user, role, reservado) {
  if (reservado !== true) return; // sin la habilitación no se dibuja nada
  const top = document.querySelector('.gs-topbar'); const main = document.querySelector('.gs-main');
  if (!top || !main || document.getElementById('btn-black')) return;
  const ERP = window.ERP;
  const raiz = document.documentElement;
  const escribe = role !== 'consulta';
  const st = { abierto: false, tab: 'cartera', cheques: [], historial: [], listo: false, cortes: [], temaPrevio: null, f: { periodo: 'todo', desde: '', hasta: '', estado: '', estacion: '', q: '', anulados: false }, lim: {}, hq: '', accesos: null, respaldo: undefined, blobs: [] };

  /* ---------- botón de la barra superior ---------- */
  const btn = el('button', 'bk-boton'); btn.type = 'button'; btn.id = 'btn-black';
  btn.setAttribute('aria-label', 'Black Edition, espacio reservado'); btn.setAttribute('aria-pressed', 'false'); btn.title = 'Black Edition · espacio reservado';
  const iso = el('img'); iso.src = '/logos/black-edition/isotipo-96.webp'; iso.alt = ''; iso.width = 22; iso.height = 22;
  btn.append(iso, el('span', null, 'Black Edition'));
  const campana = top.querySelector('.gs-notif-wrap');
  if (campana) campana.after(btn); else top.appendChild(btn);

  /* ---------- pantalla ---------- */
  const sec = el('section', 'bk'); sec.id = 'bk'; sec.hidden = true; sec.setAttribute('aria-label', 'Black Edition, espacio reservado');
  const cab = el('header', 'bk-cab');
  const marca = el('img', 'bk-marca'); marca.src = '/logos/black-edition/marca.webp'; marca.alt = 'Black Edition'; marca.width = 204; marca.height = 100;
  const cabTxt = el('div', 'bk-cab-t'); cabTxt.append(el('p', 'bk-sub', 'Espacio reservado · cartera de cheques'), el('p', 'bk-sub2', 'Solo lo ven las personas con acceso a Black Edition. No se mezcla con Gastos, Compras y Pagos ni con GSala Finanzas.'));
  const salir = boton('Salir de Black Edition', 'gs-act bk-salir', () => cerrar());
  cab.append(marca, cabTxt, salir);
  const tabs = el('div', 'bk-tabs'); tabs.setAttribute('role', 'tablist');
  const TABS = [['cartera', 'Cartera'], ['historial', 'Historial'], ['accesos', 'Accesos'], ['respaldo', 'Respaldo']];
  const tabBtn = {};
  TABS.forEach(([id, t]) => { const b = boton(t, 'bk-tab', () => { st.tab = id; pintar(); }); b.setAttribute('role', 'tab'); b.dataset.bkTab = id; tabBtn[id] = b; tabs.append(b); });
  const cuerpo = el('div', 'bk-cuerpo');
  sec.append(cab, tabs, cuerpo);
  main.appendChild(sec);

  /* ---------- entrar y salir ---------- */
  const escuchar = () => {
    const mal = (e) => { console.warn('Black Edition', e && e.code); cerrar(); avisar('No se pudo abrir Black Edition: tu acceso ya no está vigente. Cerrá la sesión y volvé a ingresar.', true); };
    st.cortes.push(onSnapshot(collection(ctx.fs, `data/erp/${B.COLECCION}`), (s) => { st.cheques = s.docs.map((d) => ({ ...d.data(), id: d.id })); st.listo = true; if (st.abierto) pintar(); }, mal));
    st.cortes.push(onSnapshot(query(collection(ctx.fs, `data/erp/${B.HISTORIAL}`), orderBy('fecha', 'desc'), limit(300)), (s) => { st.historial = s.docs.map((d) => ({ ...d.data(), id: d.id })); if (st.abierto && st.tab === 'historial') pintar(); }, mal));
  };
  function abrir() {
    if (st.abierto) return;
    st.abierto = true; st.listo = false;
    st.temaPrevio = raiz.dataset.tema || '';
    raiz.dataset.tema = 'oscuro'; raiz.dataset.bk = '1';
    main.classList.add('bk-abierto'); sec.hidden = false;
    btn.setAttribute('aria-pressed', 'true'); btn.classList.add('activo');
    escuchar(); pintar();
    window.scrollTo(0, 0);
  }
  function cerrar() {
    if (!st.abierto) return;
    st.abierto = false;
    st.cortes.splice(0).forEach((c) => { try { c(); } catch { /* */ } });
    st.cheques = []; st.historial = []; st.accesos = null; st.respaldo = undefined; // al salir no queda nada del espacio reservado en la pantalla
    st.f.q = ''; st.hq = ''; // tampoco lo que se estaba buscando
    st.blobs.splice(0).forEach((u) => URL.revokeObjectURL(u));
    // primero los cuadros de confirmación (quedan arriba) y después las ventanas de carga
    document.querySelectorAll('dialog.cf-dlg[open]').forEach((d) => d.close());
    document.querySelectorAll('dialog.bk-dlg').forEach((d) => d.close());
    delete raiz.dataset.bk;
    if (st.temaPrevio) raiz.dataset.tema = st.temaPrevio; else delete raiz.dataset.tema;
    main.classList.remove('bk-abierto'); sec.hidden = true; cuerpo.replaceChildren();
    btn.setAttribute('aria-pressed', 'false'); btn.classList.remove('activo');
  }
  btn.addEventListener('click', () => (st.abierto ? cerrar() : abrir()));
  // Si a la persona le quitan la habilitación (o la dan de baja) con la sesión abierta, la pantalla se cierra y el botón
  // se va en el momento, sin esperar a que venza la credencial. La base ya no le entrega nada desde ese instante.
  const cortarFicha = onSnapshot(doc(ctx.fs, 'usuarios', user.uid), (u) => {
    if (u.exists() && u.get('reservado') === true && u.get('activo') !== false) return;
    const estaba = st.abierto;
    cerrar(); btn.remove(); cortarFicha();
    if (estaba) avisar('Tu acceso a Black Edition ya no está vigente.', true);
  }, () => { /* sin lectura de la ficha no se cambia nada: mandan las reglas y el servidor */ });
  // cualquier navegación del sistema (menú, buscador, avisos, enlaces) sale de Black Edition
  const abrir0 = ERP.abrir;
  ERP.abrir = function abrirSeccion(...a) { cerrar(); return abrir0.apply(this, a); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && st.abierto && !document.querySelector('dialog[open]')) cerrar(); });

  /* ---------- filtros y cuentas ---------- */
  const rango = () => {
    const h = hoy(); const m = h.slice(0, 7);
    const mover = (n) => { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
    const p = st.f.periodo;
    if (p === 'mes') return [`${m}-01`, `${m}-31`];
    if (p === 'proximo') return [`${mover(1)}-01`, `${mover(1)}-31`];
    if (p === 'anterior') return [`${mover(-1)}-01`, `${mover(-1)}-31`];
    if (p === 'fechas') return [st.f.desde || '0000-00-00', st.f.hasta || '9999-99-99'];
    return ['0000-00-00', '9999-99-99'];
  };
  const periodoTexto = () => ({ todo: 'todos los vencimientos', mes: 'vencen este mes', proximo: 'vencen el mes que viene', anterior: 'vencieron el mes pasado', fechas: 'vencimiento entre las fechas elegidas' }[st.f.periodo]);
  const filtrados = () => {
    const [a, b] = rango(); const f = st.f;
    return st.cheques.filter((c) => (f.anulados || !B.anulado(c)) && c.vencimiento >= a && c.vencimiento <= b
      && (!f.estado || c.estado === f.estado) && (!f.estacion || (f.estacion === '-' ? !c.estacion : c.estacion === f.estacion))
      && coincide(f.q, c.numero, B.bancoDe(c), c.librador, c.destino, cuitFormato(c.cuit), c.cuit, c.observaciones))
      .sort((x, y) => (x.vencimiento < y.vencimiento ? -1 : x.vencimiento > y.vencimiento ? 1 : String(x.numero).localeCompare(String(y.numero))));
  };

  /* ---------- pintar ---------- */
  function pintar() {
    if (!st.abierto) return;
    TABS.forEach(([id]) => { tabBtn[id].classList.toggle('activo', st.tab === id); tabBtn[id].setAttribute('aria-selected', String(st.tab === id)); });
    if (!st.listo) { cuerpo.replaceChildren(el('p', 'bk-vacio', 'Abriendo la cartera…')); return; }
    if (st.tab === 'cartera') pintarCartera();
    else if (st.tab === 'historial') pintarHistorial();
    else if (st.tab === 'accesos') pintarAccesos();
    else pintarRespaldo();
  }
  const tile = (k, v, s, cls) => { const d = el('div', `bk-tile${cls ? ` ${cls}` : ''}`); d.append(el('p', 'k', k), el('p', 'v', v)); if (s) d.append(el('p', 's', s)); return d; };
  const chipE = (e) => el('span', `gs-st ${COLOR[e] || 'gris'}`, e);
  const celdaPlata = (v, cls) => el('td', `gs-num${cls ? ` ${cls}` : ''}`, v == null ? '—' : plata(v));
  /** DIFERENCIA: siempre visible, a la derecha; en rojo si es positiva, en gris si es cero, y una raya si el cheque no la lleva. */
  const celdaDif = (c) => {
    if (!B.tieneDiferencia(c)) { const td = el('td', 'gs-num bk-dif bk-raya', '—'); td.title = B.anulado(c) ? 'Anulado' : `Un cheque «${c.estado}» no tiene diferencia`; return td; }
    const td = el('td', `gs-num bk-dif ${c.diferencia > 0 ? 'bk-pos' : c.diferencia < 0 ? 'bk-neg' : 'bk-cero'}`, plata(c.diferencia));
    if (c.diferencia !== 0) td.title = `${B.porcentaje(c.importe, c.diferencia)} del importe · ${B.motivoDe(c)}`;
    return td;
  };

  function pintarCartera() {
    const f = st.f;
    const todos = B.totales(st.cheques);
    const barra = el('div', 'bk-barra');
    const sPer = lista([['todo', 'Todos los vencimientos'], ['mes', 'Vencen este mes'], ['proximo', 'Vencen el mes que viene'], ['anterior', 'Vencieron el mes pasado'], ['fechas', 'Elegir fechas…']], f.periodo);
    sPer.onchange = () => { f.periodo = sPer.value; pintar(); };
    barra.append(campo('Período (por vencimiento)', sPer));
    if (f.periodo === 'fechas') {
      const d1 = fecha(f.desde), d2 = fecha(f.hasta);
      d1.onchange = () => { f.desde = d1.value; pintar(); }; d2.onchange = () => { f.hasta = d2.value; pintar(); };
      barra.append(campo('Desde', d1), campo('Hasta', d2));
    }
    const sEst = lista(B.ESTADOS_CARGA, f.estado, 'Todos los estados'); sEst.onchange = () => { f.estado = sEst.value; pintar(); };
    const sEsta = lista([...IDS.map((id) => [id, NOMBRE[id]]), ['-', B.SIN_ESTACION]], f.estacion, 'Todas las estaciones'); sEsta.onchange = () => { f.estacion = sEsta.value; pintar(); };
    const q = texto(f.q, 60, 'Número, banco, librador o destino'); q.type = 'search'; q.oninput = () => { f.q = q.value; pintarLista(); };
    const an = entrada('checkbox', { checked: f.anulados }); an.onchange = () => { f.anulados = an.checked; pintar(); };
    const lAn = el('label', 'bk-chk'); lAn.append(an, document.createTextNode(` Mostrar anulados${todos.anulados ? ` (${todos.anulados})` : ''}`));
    barra.append(campo('Estado', sEst), campo('Estación', sEsta), campo('Buscar', q, 'bk-buscar'), lAn);
    if (escribe) { const b = boton('Agregar cheque', 'gs-btn bk-agregar', () => ventana(null)); barra.append(b); }

    const tiles = el('div', 'bk-tiles');
    const zona = el('div', 'bk-lista');
    function pintarLista() {
      const lista2 = filtrados(); const tt = B.totales(lista2);
      tiles.replaceChildren(
        tile('En cartera', plata(todos.cartera), `${todos.en_cartera} cheque${todos.en_cartera === 1 ? '' : 's'} sin entregar ni cobrar`, 'bk-t-cartera'),
        tile('Importe', plata(tt.importe), `${tt.cheques} cheque${tt.cheques === 1 ? '' : 's'} · ${periodoTexto()}`),
        tile('Aplicado', plata(tt.aplicado), 'importe menos diferencia, de los que tienen diferencia'),
        tile('DIFERENCIA', plata(tt.diferencia), tt.diferencia > 0 ? 'plata que no se recibió' : tt.diferencia < 0 ? 'los cheques rindieron más' : 'sin diferencia en el período', tt.diferencia > 0 ? 'bk-pos' : tt.diferencia < 0 ? 'bk-neg' : ''),
      );
      const tr = tramo(lista2, st.lim, pintarLista);
      const trs = tr.ver.map((c) => {
        const num = el('td', 'bk-num'); num.append(el('b', null, c.numero), el('span', 'bk-tipo', `${B.bancoDe(c)} · ${c.tipo === 'E-Cheq' ? 'E-Cheq' : 'Físico'}`));
        const est = el('td', 'bk-est'); est.append(chipE(c.estado), el('span', 'bk-tipo', B.estacionDe(c)));
        const lib = el('td', 'bk-lib'); lib.append(el('span', null, c.librador)); if (c.cuit) lib.append(el('span', 'bk-cuit', cuitFormato(c.cuit)));
        const des = el('td', 'bk-destino', c.destino || ''); if (c.observaciones) des.title = c.observaciones;
        const bs = [];
        if (c.adjunto && c.adjunto.url) { const a = boton('Ver adjunto', 'gs-adj bk-adj', () => verAdjunto(c, a)); a.title = c.adjunto.nombre || 'Adjunto'; num.append(a); }
        if (escribe && !B.anulado(c)) bs.push(boton('Modificar', 'gs-act', () => ventana(c)), boton('Anular', 'gs-act bk-anular', () => anularCheque(c)));
        if (escribe && B.anulado(c)) bs.push(boton('Reactivar', 'gs-act', () => reactivar(c)));
        const caja = el('div', 'bk-acc-b'); caja.append(...bs);
        const acc = acciones(caja); acc.classList.add('bk-acc');
        const r = fila(num, lib, ff(c.vencimiento), est, des, celdaPlata(c.importe), celdaPlata(B.tieneDiferencia(c) ? c.aplicado : null, 'bk-apl'), celdaDif(c), acc);
        if (B.anulado(c)) { r.classList.add('bk-anulado'); r.title = `Anulado: ${c.anulado_motivo || ''}`; }
        r.dataset.cheque = c.id;
        return r;
      });
      const tb = tabla(['Cheque', 'Librador', 'Vence', 'Estado', 'Destino', ['Importe', 'gs-num'], ['Aplicado', 'gs-num'], ['DIFERENCIA', 'gs-num bk-dif'], ['', 'bk-acc']], trs, st.cheques.length ? 'Ningún cheque coincide con los filtros.' : 'Todavía no hay cheques en la cartera.');
      tb.classList.add('bk-tabla', 'bk-cartera');
      zona.replaceChildren(tb, ...(tr.pie ? [tr.pie] : []));
    }
    cuerpo.replaceChildren(barra, tiles, zona);
    pintarLista();
  }

  function pintarHistorial() {
    const q = texto(st.hq, 60, 'Número de cheque, persona o acción'); q.type = 'search';
    const zona = el('div', 'bk-lista');
    const pintarH = () => {
      const ver = st.historial.filter((h) => coincide(st.hq, h.numero, h.usuario_nombre, h.accion, h.detalle));
      const tr = tramo(ver, st.lim, pintarH);
      const trs = tr.ver.map((h) => fila(fechaHora(h.fecha), h.usuario_nombre || '', el('span', 'bk-accion', h.accion || ''), h.numero || '', el('span', 'bk-detalle', h.detalle || '')));
      const tb = tabla(['Fecha y hora', 'Quién', 'Acción', 'Cheque', 'Qué pasó'], trs, 'Todavía no hay movimientos.'); tb.classList.add('bk-tabla');
      zona.replaceChildren(tb, ...(tr.pie ? [tr.pie] : []));
    };
    q.oninput = () => { st.hq = q.value; pintarH(); };
    const barra = el('div', 'bk-barra'); barra.append(campo('Buscar', q, 'bk-buscar'));
    cuerpo.replaceChildren(nota('Historial propio de Black Edition: cada alta, modificación, anulación y reactivación, con quién la hizo y cómo estaba antes. Lo leen solo las personas con acceso; no aparece en el historial general del sistema. Se muestran los últimos 300 movimientos.', 'bk-nota'), barra, zona);
    pintarH();
  }

  function pintarAccesos() {
    const zona = el('div', 'bk-lista');
    cuerpo.replaceChildren(nota('El acceso a Black Edition es una habilitación por persona, aparte del perfil. Solo la otorga y la quita quien ya la tiene. La persona tiene que cerrar la sesión y volver a ingresar para que el cambio se vea.', 'bk-nota'), zona);
    const dibujar = () => {
      if (!st.accesos) { zona.replaceChildren(el('p', 'bk-vacio', 'Buscando los usuarios…')); return; }
      const con = st.accesos.filter((u) => u.reservado).length;
      const trs = st.accesos.map((u) => {
        const yo = u.uid === user.uid;
        const b = u.reservado
          ? boton('Quitar acceso', 'gs-act bk-anular', () => cambiarAcceso(u, false))
          : boton('Dar acceso', 'gs-act', () => cambiarAcceso(u, true));
        if (u.reservado && con <= 1) { b.disabled = true; b.title = 'Tiene que quedar al menos una persona con acceso'; }
        return fila(`${u.nombre || u.usuario}${yo ? ' (vos)' : ''}`, u.usuario, perfilNombre(u.perfil), u.reservado ? el('span', 'gs-st verde', 'Con acceso') : el('span', 'gs-st gris', 'Sin acceso'), acciones(b));
      });
      const tb = tabla(['Persona', 'Usuario', 'Perfil', 'Black Edition', ''], trs, 'No hay usuarios activos.'); tb.classList.add('bk-tabla');
      zona.replaceChildren(tb);
    };
    const traer = async () => { try { st.accesos = (await ctx.llamar('blackAccesos')({})).usuarios; } catch (ex) { zona.replaceChildren(el('p', 'bk-vacio', motivoSrv(ex))); return; } if (st.abierto && st.tab === 'accesos') dibujar(); };
    async function cambiarAcceso(u, activo) {
      const yo = u.uid === user.uid;
      const r = await ERP.confirmar({
        tipo: activo ? 'modificar' : 'quitar', titulo: activo ? 'Dar acceso a Black Edition' : 'Quitar acceso a Black Edition',
        accion: activo ? `Vas a **dar acceso** a Black Edition a ${u.nombre || u.usuario}.` : `Vas a **quitar el acceso** a Black Edition a ${u.nombre || u.usuario}.`,
        registro: [['Persona', u.nombre || u.usuario], ['Usuario', u.usuario], ['Perfil', perfilNombre(u.perfil)]],
        consecuencias: activo
          ? ['Va a ver el botón de Black Edition y toda la cartera de cheques, sea cual sea su perfil', 'También va a poder dar y quitar este acceso a otras personas', 'Se le cierra la sesión: tiene que volver a ingresar', 'Queda en el historial reservado']
          : ['Deja de ver el botón y la cartera en el momento', 'Se le cierra la sesión: tiene que volver a ingresar', 'Queda en el historial reservado', yo ? '**Es tu propio acceso**: vas a salir de Black Edition y no vas a poder volver a entrar si otra persona no te lo da' : null],
        boton: activo ? 'Dar acceso' : 'Quitar acceso',
      });
      if (!r) return;
      try { await ctx.llamar('habilitarReservado')({ uid: u.uid, activo }); avisar(activo ? 'Acceso otorgado.' : 'Acceso quitado.'); if (yo && !activo) { cerrar(); btn.remove(); return; } st.accesos = null; dibujar(); traer(); } catch (ex) { avisar(motivoSrv(ex), true); }
    }
    dibujar(); traer();
  }

  function pintarRespaldo() {
    const zona = el('div', 'bk-respaldo');
    cuerpo.replaceChildren(nota('Los cheques de Black Edition y su historial no van en el respaldo general del sistema: se guardan en un archivo aparte, todos los días a las 03:17, y se conservan 30 días. Ese archivo lo baja solo quien tiene acceso a Black Edition. Los adjuntos (fotos o PDF) no van dentro del archivo. Si alguna vez faltara un cheque, «Reponer lo que falte» lo trae del último respaldo sin tocar los que están.', 'bk-nota'), zona);
    const msg = el('p', 'bk-msg'); msg.setAttribute('role', 'status');
    const dibujar = () => {
      const r = st.respaldo;
      const caja = el('div', 'bk-tiles');
      if (r === undefined) caja.append(el('p', 'bk-vacio', 'Consultando el último respaldo…'));
      else if (!r || !r.ultimo) caja.append(tile('Último respaldo', 'Todavía no hay', r && r.error ? `El último intento falló: ${r.error}` : 'El primero se hace solo esta madrugada'));
      else caja.append(
        tile('Último respaldo', fechaHora(r.ultimo), `${r.origen === 'manual' ? 'hecho a mano' : 'automático'} · ${r.destino || ''}`),
        tile('Comprobación', r.verificado ? 'Comprobado' : 'Sin comprobar', r.verificado ? 'el archivo guardado se volvió a abrir y coincide con la base' : (r.verificacion || ''), r.verificado ? 'bk-ok' : 'bk-pos'),
        tile('Contenido', `${r.cheques} cheque${r.cheques === 1 ? '' : 's'}`, `${r.movimientos} movimiento${r.movimientos === 1 ? '' : 's'} del historial · ${r.tamano_kb} KB`),
      );
      const bs = el('div', 'bk-barra');
      const bajar = boton('Bajar el último respaldo', 'gs-act', async () => {
        bajar.disabled = true; msg.textContent = 'Buscando el último respaldo…';
        try {
          const x = await ctx.llamar('blackRespaldo')({ modo: 'bajar' });
          const gz = Uint8Array.from(atob(x.datos), (c) => c.charCodeAt(0));
          const textoJson = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
          const dl = await window.claude.use('downloads');
          await dl.save({ filename: x.nombre.replace('.json.gz', '.json'), data: textoJson, mime: 'application/json' });
          msg.textContent = `Descargado: ${x.nombre.replace('.json.gz', '.json')}. Guardalo en un lugar que solo abran las personas con acceso.`;
        } catch (ex) { msg.textContent = motivoSrv(ex); } finally { bajar.disabled = false; }
      });
      bs.append(bajar);
      if (escribe) {
        const ahora = boton('Hacer un respaldo ahora', 'gs-act', async () => {
          ahora.disabled = true; msg.textContent = 'Haciendo el respaldo…';
          try { st.respaldo = (await ctx.llamar('blackRespaldo')({ modo: 'ahora' })).respaldo; msg.textContent = st.respaldo.verificado ? 'Respaldo hecho y comprobado.' : `Respaldo hecho, pero sin comprobar: ${st.respaldo.verificacion}`; if (st.abierto && st.tab === 'respaldo') dibujar(); } catch (ex) { msg.textContent = motivoSrv(ex); ahora.disabled = false; }
        });
        bs.append(ahora);
        const reponer = boton('Reponer lo que falte', 'gs-act', async () => {
          reponer.disabled = true; msg.textContent = 'Comparando el último respaldo con la base…';
          try {
            const v = (await ctx.llamar('blackRespaldo')({ modo: 'reponer', probar: true })).reposicion;
            const aparte = [v.repetidos.length ? `${v.repetidos.length} cheque(s) del respaldo ya están cargados con otro código` : '', (v.omitidos || []).length ? `${v.omitidos.length} cheque(s) del respaldo no se pueden reponer porque sus datos no cierran` : ''].filter(Boolean);
            if (!v.cheques && !v.movimientos) { msg.textContent = `No falta nada: todo lo que está en el respaldo del ${fechaHora(v.generado)} sigue en la base.${aparte.length ? ` (${aparte.join('; ')}.)` : ''}`; return; }
            const r = await ERP.confirmar({
              tipo: 'agregar', titulo: 'Reponer desde el respaldo', accion: 'Vas a **reponer** lo que está en el respaldo y hoy falta en la base.',
              registro: [['Respaldo', `${v.archivo} · ${fechaHora(v.generado)}`], ['Cheques que faltan', `${v.cheques}${v.cheques ? ` · ${plata(v.importe)}` : ''}`], ['Movimientos del historial', String(v.movimientos)]],
              consecuencias: ['Vuelven a la cartera tal como estaban el día del respaldo', 'No se modifica ni se pisa ningún cheque que hoy existe', ...aparte, 'Queda en el historial reservado'],
              boton: 'Reponer',
            });
            if (!r) { msg.textContent = ''; return; }
            msg.textContent = 'Reponiendo…';
            const h = (await ctx.llamar('blackRespaldo')({ modo: 'reponer', nombre: v.archivo })).reposicion;
            msg.textContent = `Repuestos: ${h.cheques} cheque(s) y ${h.movimientos} movimiento(s) del historial.`;
          } catch (ex) { msg.textContent = motivoSrv(ex); } finally { reponer.disabled = false; }
        });
        bs.append(reponer);
      }
      zona.replaceChildren(caja, bs, msg);
    };
    dibujar();
    if (st.respaldo === undefined) ctx.llamar('blackRespaldo')({ modo: 'estado' }).then((x) => { st.respaldo = x.respaldo || null; if (st.abierto && st.tab === 'respaldo') dibujar(); }).catch((ex) => { st.respaldo = null; msg.textContent = motivoSrv(ex); if (st.abierto && st.tab === 'respaldo') dibujar(); });
  }

  /* ---------- adjunto ---------- */
  // El adjunto no tiene enlace: se le pide al servidor, que revisa la habilitación, y se muestra en una ventana de esta
  // misma pantalla. No se abre en otra pestaña ni queda guardado en el navegador: al cerrar la ventana se descarta.
  async function verAdjunto(c, b) {
    b.disabled = true;
    try {
      const x = await ctx.llamar('blackAdjunto')({ id: c.id });
      if (!st.abierto) return;
      if (!B.TIPOS_ADJUNTO.includes(x.tipo)) { avisar('El adjunto no se puede abrir desde la página.', true); return; }
      const archivo = new Blob([Uint8Array.from(atob(x.datos), (k) => k.charCodeAt(0))], { type: x.tipo });
      const esPdf = x.tipo === 'application/pdf';
      const v = dialogo({ titulo: `Adjunto del cheque ${c.numero}`, sub: `${x.nombre} · ${B.bancoDe(c)} · ${c.librador}`, boton: esPdf ? 'Descargar el PDF' : 'Descargar la imagen', ancho: true });
      v.d.classList.add('bk-dlg', 'bk-ver');
      v.pie.lastChild.textContent = 'Cerrar';
      if (esPdf) v.cuerpo.append(nota('El adjunto es un PDF: descargalo para abrirlo. Guardalo en un lugar que solo abran las personas con acceso a Black Edition.', 'bk-nota'));
      else {
        const url = URL.createObjectURL(archivo); st.blobs.push(url);
        const img = el('img', 'bk-adj-img'); img.src = url; img.alt = `Adjunto del cheque ${c.numero}`;
        v.cuerpo.append(img);
        v.d.addEventListener('close', () => { URL.revokeObjectURL(url); st.blobs = st.blobs.filter((u) => u !== url); });
      }
      v.alEnviar(async () => { const dl = await window.claude.use('downloads'); await dl.save({ filename: x.nombre, data: archivo }); return ''; });
    } catch (ex) { avisar(motivoSrv(ex), true); } finally { b.disabled = false; }
  }

  /* ---------- ventana del cheque ---------- */
  const sugerencias = (id, valores) => { const dl = el('datalist'); dl.id = id; [...new Set(valores.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')).slice(0, 400).forEach((v) => { const o = el('option'); o.value = v; dl.append(o); }); return dl; };
  function ventana(c) {
    const alta = !c;
    const v = dialogo({ titulo: alta ? 'Agregar cheque' : `Modificar cheque ${c.numero}`, sub: alta ? 'Entra a la cartera como «En cartera».' : `${B.bancoDe(c)} · ${c.librador}`, boton: alta ? 'Agregar cheque' : 'Guardar cambios', ancho: true });
    v.d.classList.add('bk-dlg');
    const op = codigoOp(); const id = alta ? `BK-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase().padEnd(3, 'X')}` : c.id;
    const x = c || {};
    const iNum = texto(x.numero, 12, 'Solo números'); iNum.inputMode = 'numeric'; iNum.required = true;
    const sBanco = lista(B.BANCOS, x.banco, 'Elegí…');
    const iBancoOtro = texto(x.banco_otro, 60, 'Nombre del banco'); const cBancoOtro = campo('¿Cuál?', iBancoOtro);
    const clientes = (() => { try { return filas('clientes'); } catch { return []; } })();
    const iLib = texto(x.librador, 120, 'Quién firma el cheque'); iLib.setAttribute('list', 'bk-libradores'); iLib.autocomplete = 'off';
    const iCuit = texto(x.cuit ? cuitFormato(x.cuit) : '', 13, '11 dígitos (optativo)'); iCuit.inputMode = 'numeric';
    iLib.addEventListener('change', () => { if (iCuit.value.trim()) return; const k = iLib.value.trim().toLowerCase(); const cli = clientes.find((r) => String(r.razon_social || r.nombre || '').trim().toLowerCase() === k); if (cli && soloDig(cli.cuit).length === 11) iCuit.value = cuitFormato(cli.cuit); });
    const sTipo = lista(B.TIPOS, x.tipo || 'Físico');
    const iEmi = fecha(x.emision || hoy(), { max: hoy() }); const iVen = fecha(x.vencimiento || '');
    const iImp = numero(x.importe, { min: '0.01' });
    const sEstado = lista(B.ESTADOS_CARGA, x.estado || 'En cartera'); if (alta) sEstado.disabled = true;
    const sEstacion = lista(IDS.map((k) => [k, NOMBRE[k]]), x.estacion || '', B.SIN_ESTACION);
    const iDest = texto(x.destino, 200, 'A quién o adónde fue el cheque'); iDest.setAttribute('list', 'bk-destinos'); iDest.autocomplete = 'off';
    const iDif = numero(x.diferencia == null ? '' : x.diferencia, { min: '', placeholder: 'Se escribe a mano' });
    const oApl = el('output', 'bk-aplicado', '—');
    const sMot = lista(B.MOTIVOS, x.motivo_diferencia || '', 'Elegí el motivo…');
    const iMotOtro = texto(x.motivo_otro, 120, 'Escribí el motivo');
    const iObs = el('textarea'); iObs.rows = 2; iObs.maxLength = 500; iObs.value = x.observaciones || '';
    const iAdj = entrada('file', { accept: B.TIPOS_ADJUNTO.join(',') });
    const cDest = campo('DESTINO', iDest, 'bk-ancho'); const cDif = campo('DIFERENCIA ($)', iDif); const cApl = campo('Importe aplicado (se calcula solo)', oApl);
    const cMot = campo('Motivo de la diferencia', sMot); const cMotOtro = campo('¿Cuál?', iMotOtro);
    const pista = el('p', 'bk-pista');
    const g1 = grupo(campo('Número', iNum), campo('Banco', sBanco), cBancoOtro, campo('Tipo', sTipo));
    const g2 = grupo(campo('Librador o emisor', iLib, 'bk-ancho'), campo('CUIT del librador', iCuit));
    const g3 = grupo(campo('Fecha de emisión', iEmi), campo('Vencimiento o cobro', iVen), campo('Importe ($)', iImp), campo('Estación', sEstacion));
    const g4 = grupo(campo('Estado', sEstado), cDest);
    const g5 = grupo(cDif, cApl, cMot, cMotOtro);
    const adjTxt = x.adjunto && x.adjunto.nombre ? `Adjunto actual: ${x.adjunto.nombre}. Elegí otro archivo solo si querés reemplazarlo.` : `Foto (JPG, PNG o WebP) o PDF del cheque, de hasta ${B.TOPE_ADJUNTO_MB} MB (optativo).`;
    const g6 = grupo(campo('Observaciones', iObs, 'bk-ancho'), campo('Adjunto', iAdj));
    v.cuerpo.append(g1, g2, g3, g4, g5, pista, g6, nota(adjTxt, 'bk-nota'),
      sugerencias('bk-libradores', [...clientes.map((r) => r.razon_social || r.nombre), ...st.cheques.map((r) => r.librador)]),
      sugerencias('bk-destinos', st.cheques.map((r) => r.destino)));
    const refrescar = () => {
      const e = sEstado.value; const sinDif = B.SIN_DIFERENCIA.includes(e);
      cBancoOtro.hidden = sBanco.value !== B.OTRO;
      cDest.firstChild.textContent = e === 'En cartera' ? 'DESTINO (optativo mientras está en cartera)' : 'DESTINO (obligatorio)';
      g5.hidden = sinDif;
      cDif.firstChild.textContent = B.DIFERENCIA_OBLIGATORIA.includes(e) ? 'DIFERENCIA ($) · obligatoria' : 'DIFERENCIA ($) · optativa';
      const dif = iDif.value.trim() === '' ? null : Number(iDif.value); const imp = Number(iImp.value);
      oApl.textContent = !sinDif && dif != null && Number.isFinite(dif) && imp > 0 ? plata(B.aplicadoDe(imp, dif)) : '—';
      const hay = !sinDif && dif != null && dif !== 0;
      cMot.hidden = !hay; cMotOtro.hidden = !hay || sMot.value !== B.OTRO;
      if (hay && dif < 0 && !sMot.value) sMot.value = B.MOTIVO_A_FAVOR;
      pista.textContent = sinDif ? (e === 'En cartera' ? 'Mientras está en cartera el cheque no tiene diferencia ni importe aplicado.' : 'Un cheque rechazado no tiene diferencia ni importe aplicado.')
        : hay && imp > 0 ? `${dif > 0 ? 'Diferencia positiva: plata que no se recibió' : 'Diferencia negativa: el cheque rindió más (motivo «Ajuste a favor»)'} · ${B.porcentaje(imp, dif)} del importe.` : `La diferencia se escribe a mano${B.DIFERENCIA_OBLIGATORIA.includes(e) ? ' (si no hubo, escribí 0)' : ''}. Positiva = plata que no se recibió; negativa = el cheque rindió más.`;
    };
    [sBanco, sEstado, iDif, iImp, sMot].forEach((n) => { n.addEventListener('input', refrescar); n.addEventListener('change', refrescar); });
    refrescar();
    v.alEnviar(async () => {
      const sinDif = B.SIN_DIFERENCIA.includes(sEstado.value);
      const d = {
        numero: iNum.value.trim(), banco: sBanco.value, banco_otro: iBancoOtro.value, librador: iLib.value, cuit: soloDig(iCuit.value), tipo: sTipo.value, emision: iEmi.value, vencimiento: iVen.value,
        importe: iImp.value === '' ? '' : Number(iImp.value), estado: sEstado.value, estacion: sEstacion.value, destino: iDest.value,
        diferencia: sinDif || iDif.value.trim() === '' ? '' : Number(iDif.value), motivo_diferencia: sMot.value, motivo_otro: iMotOtro.value, observaciones: iObs.value,
      };
      const r = B.normalizarCheque({ ...d, reviso: true }, { previo: alta ? null : c, hoy: hoy() });
      if (r.error) return r.error;
      const n = r.cheque;
      if (st.cheques.some((o) => o.id !== id && o.clave && o.clave === n.clave)) return 'Ya hay un cheque con ese número, banco y librador. No se carga dos veces.';
      const archivo = iAdj.files && iAdj.files[0];
      if (archivo && !B.TIPOS_ADJUNTO.includes(archivo.type || '')) return 'El adjunto tiene que ser una imagen (JPG, PNG o WebP) o un PDF.';
      if (archivo && archivo.size >= B.TOPE_ADJUNTO) return `El adjunto supera los ${B.TOPE_ADJUNTO_MB} MB: achicá la foto o el PDF.`;
      const tot = B.totales(st.cheques);
      let conf;
      if (alta) {
        conf = await ERP.confirmar({
          tipo: 'agregar', titulo: 'Agregar cheque', accion: 'Vas a **agregar** un cheque a la cartera.',
          registro: [['Cheque', `${n.numero} · ${B.bancoDe(n)} · ${n.tipo}`], ['Librador', n.librador], ['Importe', plata(n.importe)], ['Vence', ff(n.vencimiento)], ['Estación', B.estacionDe(n)], ['Adjunto', archivo ? archivo.name : '']],
          consecuencias: [`La cartera pasa de ${plata(tot.cartera)} a ${plata(tot.cartera + n.importe)}`, 'Solo lo ven los usuarios con acceso a Black Edition', 'Queda en el historial reservado'],
          boton: 'Agregar cheque',
        });
      } else {
        const cs = B.cambios(c, { ...n, adjunto: c.adjunto });
        if (!cs.length && !archivo) return 'No cambiaste ningún dato.';
        const cons = [];
        if (B.enCartera(c) && !B.enCartera(n)) cons.push(`Sale de la cartera, que pasa de ${plata(tot.cartera)} a ${plata(tot.cartera - c.importe)}`);
        else if (!B.enCartera(c) && B.enCartera(n)) cons.push(`Vuelve a la cartera, que pasa de ${plata(tot.cartera)} a ${plata(tot.cartera + n.importe)}`);
        else if (B.enCartera(n) && n.importe !== c.importe) cons.push(`La cartera pasa de ${plata(tot.cartera)} a ${plata(tot.cartera - c.importe + n.importe)}`);
        const antesDif = B.tieneDiferencia(c) ? c.diferencia : 0, despuesDif = n.diferencia == null ? 0 : n.diferencia;
        if (antesDif !== despuesDif || B.mesDe(c) !== B.mesDe(n)) {
          const mes = B.mesDe(n); const delMes = B.totales(st.cheques.filter((o) => B.mesDe(o) === mes)).diferencia;
          const sinEste = delMes - (B.mesDe(c) === mes ? antesDif : 0);
          cons.push(`La diferencia de ${mesTexto(mes)} pasa de ${plata(delMes)} a ${plata(sinEste + despuesDif)}`);
        }
        cons.push('El estado anterior queda en el historial reservado');
        const pide = r.revisar;
        conf = await ERP.confirmar({
          tipo: 'modificar', titulo: 'Modificar cheque', accion: `Vas a **modificar** el cheque ${c.numero}.`,
          registro: [['Cheque', `${n.numero} · ${B.bancoDe(n)}`], ['Librador', n.librador], ['Estación', B.estacionDe(n)],
            n.diferencia != null ? ['DIFERENCIA', `${plata(n.diferencia)} (${B.porcentaje(n.importe, n.diferencia)})${n.diferencia !== 0 ? ` · Motivo: ${B.motivoDe(n)}` : ''}`] : null, ['Adjunto nuevo', archivo ? archivo.name : '']].filter(Boolean),
          cambios: cs.map((k) => [k.nombre, k.antes, k.despues]),
          consecuencias: cons,
          advertencias: pide ? [`La diferencia es el ${B.porcentaje(n.importe, n.diferencia)} del importe del cheque: supera el 15 %.`] : [],
          tilde: pide ? 'Revisé la diferencia' : null,
          boton: 'Guardar cambios',
        });
      }
      if (!conf) return '';
      let adjunto;
      if (archivo) {
        const ruta = `${B.CARPETA_ADJUNTOS}/${user.uid}/${Date.now()}_${limpio(archivo.name)}`;
        try { await uploadBytes(ref(ctx.st, ruta), archivo, { contentType: archivo.type }); } catch (ex) { return 'No se pudo subir el adjunto. Probá de nuevo o guardá el cheque sin adjunto.'; }
        adjunto = { url: `/adjunto/${encodeURIComponent(ruta)}`, nombre: archivo.name.slice(0, 120) };
      }
      await ctx.llamar('blackGuardar')({ nuevo: alta, id, op, cheque: d, reviso: !!(conf && conf.tilde), ...(alta ? {} : { visto: c.modificado || '' }), ...(adjunto ? { adjunto } : {}) });
      v.cerrar(); avisar(alta ? 'Cheque agregado a la cartera.' : 'Cheque modificado.');
      return '';
    });
    iNum.focus();
  }

  function anularCheque(c) {
    const cuenta = B.tieneDiferencia(c) ? `importe, aplicado (${plata(c.aplicado)}) y diferencia (${plata(c.diferencia)})` : 'importe, aplicado y diferencia';
    return anular({
      titulo: 'Anular cheque', accion: `Vas a **anular** el cheque ${c.numero}.`,
      registro: [['Cheque', `${c.numero} · ${B.bancoDe(c)}`], ['Librador', c.librador], ['Importe', plata(c.importe)], ['Vence', ff(c.vencimiento)], ['Estado', c.estado], ['Estación', B.estacionDe(c)]],
      consecuencias: [`Sale de los totales de ${cuenta}`, 'No se borra: queda como Anulado en el historial reservado', 'Solo un usuario con acceso a Black Edition puede reactivarlo'],
      hacer: (motivo) => ctx.llamar('blackAnular')({ id: c.id, motivo }), listo: 'Cheque anulado.',
    });
  }
  async function reactivar(c) {
    const vuelve = B.ESTADOS_CARGA.includes(c.estado_previo) ? c.estado_previo : 'En cartera';
    const r = await ERP.confirmar({
      tipo: 'modificar', titulo: 'Reactivar cheque', accion: `Vas a **reactivar** el cheque ${c.numero}.`,
      registro: [['Cheque', `${c.numero} · ${B.bancoDe(c)}`], ['Librador', c.librador], ['Importe', plata(c.importe)], ['Se había anulado por', c.anulado_motivo || '']],
      cambios: [['Estado', 'Anulado', vuelve]],
      consecuencias: ['Vuelve a contar en los totales de importe, aplicado y diferencia', 'Queda en el historial reservado'], boton: 'Reactivar cheque',
    });
    if (!r) return;
    try { await ctx.llamar('blackReactivar')({ id: c.id }); avisar('Cheque reactivado.'); } catch (ex) { avisar(motivoSrv(ex), true); }
  }

  // para las pruebas de pantalla
  window.ERP_BLACK = { abrir, cerrar, abierto: () => st.abierto };
}
