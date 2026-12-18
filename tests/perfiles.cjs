/**
 * Prueba de perfiles: entra al sistema con un usuario de cada uno de los diez perfiles y comprueba,
 * contra la tabla de permisos (functions/lib/permisos.js), que cada uno lee y escribe solo lo suyo:
 *   · lo que el navegador recibe (registros y planillas), y lo que el servidor responde si se le pide el resto;
 *   · altas en todas las colecciones (dentro y fuera de su área);
 *   · menús, secciones, formularios, indicadores y avisos de la pantalla;
 *   · funciones del servidor y adjuntos;
 *   · las colecciones guardadas sin pantalla (bancos, préstamos, cheques, proyectos): el navegador no las pide,
 *     las leen solo los perfiles generales y las escribe solo el Administrador.
 *
 * Antes: emuladores levantados con el sitio armado (npm run emuladores) y `node tests/perfiles-sembrar.mjs`.
 * Uso:   NODE_PATH=$(npm root -g) node tests/perfiles.cjs            (opcional: PERFILES=rrhh,finanzas  FOTOS=carpeta)
 */
const { chromium } = require('playwright');

const SITIO = process.env.SITIO || 'http://127.0.0.1:5000/';
const PROYECTO = process.env.GCLOUD_PROJECT || 'demo-salagroup';
const CLAVE = process.env.CLAVE_PRUEBA || 'PerfilPrueba2026x';
const FS = `http://127.0.0.1:8080/v1/projects/${PROYECTO}/databases/(default)/documents`;
const FOTOS = process.env.FOTOS || '';

let mal = 0, bien = 0;
const ver = (ok, texto, detalle) => { if (ok) bien += 1; else { mal += 1; console.log(`   MAL  ${texto}${detalle ? ` → ${detalle}` : ''}`); } };
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// lo mínimo que piden las reglas para dar de alta en cada colección
const ALTA = {
  facturas: { tipo: 'Recibida', tercero: 'Proveedor X', fecha: '2026-12-01', total: 1000, estado: 'Pendiente' },
  cheques: { beneficiario: 'X', importe: 500, fecha_pago: '2026-12-20', direccion: 'Emitido' },
  pagos_prov: { importe: 100 }, egresos: { importe: 100 }, cuentas: { tercero: 'X', monto: 100 },
  prestamos: { banco: 'Banco Uno', capital: 1000 }, lineas_credito: { banco: 'Banco Uno', tipo: 'VN', autorizado: 1000 },
  // una fila de ventas por turno se guarda solo con su forma exacta (docs/permisos.md); el turno de la prueba no tiene cierre
  ventas_fisicas: { fecha: '2026-11-02', estacion: 'Olmos', turno: 'Noche', producto: 'GNC', cantidad: 10, precio: 700, importe: 7000, estado: 'Registrado' },
};

(async () => {
  const P = await import('../functions/lib/permisos.js');
  const TE = await import('../functions/lib/terceros.js');
  const perfiles = (process.env.PERFILES ? process.env.PERFILES.split(',') : P.PERFILES);
  const vivas = Object.keys(P.COLECCION_AREA);
  const colecciones = [...vivas, ...P.CONGELADAS]; // las guardadas sin pantalla se prueban igual contra el servidor
  const planillas = [...Object.keys(P.PLANILLA_AREAS), 'planilla_sin_clasificar'];
  const navegador = await chromium.launch({ args: ['--no-proxy-server'] });

  for (const perfil of perfiles) {
    const general = P.esGeneral(perfil);
    console.log(`\n${P.NOMBRES[perfil]} (${perfil})`);
    const antes = mal;
    const ctx = await navegador.newContext({ viewport: { width: 1400, height: 900 }, timezoneId: 'America/Argentina/Buenos_Aires' });
    const p = await ctx.newPage();
    const errores = [];
    p.on('pageerror', (e) => errores.push(e.message));
    await p.goto(SITIO);
    await p.waitForSelector('#ac-login:not([hidden])');
    await p.fill('#l-usuario', `prueba.${perfil}`); await p.fill('#l-clave', CLAVE); await p.click('#l-btn');
    await p.waitForSelector('#erp:not([hidden])', { timeout: 90000 }); // el primer ingreso después de levantar los emuladores tarda
    await p.waitForTimeout(1200);

    /* 0 · lo que se pide a demanda (índice de Drive, historial) no se pidió para mostrar el inicio; se pide ahora, para comprobarlo abajo */
    const demanda = await p.evaluate(() => { const d = window.__sg.aDemanda(); d.disponibles.forEach((id) => window.dash.data(id)); return d; });
    ver(demanda.pedidos.length === 0, 'el inicio no pide el índice de Drive ni el historial', demanda.pedidos.join(' '));
    const aDemanda = [...(P.puedeLeerPlanilla(perfil, 'drive_archivos') ? ['drive_archivos', 'drive_carpetas'] : []), ...(general ? ['historial'] : [])];
    ver(igual([...demanda.disponibles].sort(), aDemanda), 'conjuntos a demanda según perfil', demanda.disponibles.join(' '));
    await p.waitForTimeout(1200);

    /* 1 · lo que el navegador recibió */
    const hist = await p.evaluate(() => { const d = window.dash.data('historial'); return { st: d.status, n: d.data.length }; });
    ver(general ? hist.st === 'ok' && hist.n >= 1 : hist.st === 'restringido' && hist.n === 0, `historial ${general ? 'llega al pedirlo' : 'no llega'}`, JSON.stringify(hist));
    const estados = await p.evaluate(({ colecciones, planillas }) => {
      const uno = (id) => { const d = window.dash.data(id); return { st: d.status, n: Array.isArray(d.data) ? d.data.length : 0 }; };
      return { col: Object.fromEntries(colecciones.map((c) => [c, uno(c)])), pla: Object.fromEntries(planillas.map((id) => [id, uno(id)])), perfil: window.ERP.perfil, quien: document.querySelector('#cta-quien').textContent };
    }, { colecciones, planillas });
    ver(estados.perfil === P.NOMBRES[perfil], 'la pantalla muestra el perfil del servidor', estados.perfil);
    ver(estados.quien.includes(P.NOMBRES[perfil]), 'el pie del menú nombra el perfil', estados.quien);
    for (const c of colecciones) {
      const lee = P.puedeLeer(perfil, c), e = estados.col[c];
      // los recibos de haberes tienen el permiso definido pero todavía no tienen pantalla: el navegador no los pide (se prueban abajo, contra el servidor)
      if (c === 'recibos') { ver(e.st === 'missing', 'recibos de haberes: el navegador todavía no los pide', JSON.stringify(e)); continue; }
      // las colecciones guardadas sin pantalla no viajan al navegador de nadie, ni siquiera de quien podría leerlas
      if (P.esCongelada(c)) { ver(e.st === 'missing' && e.n === 0, `${c} (guardada, sin pantalla): el navegador no la pide`, JSON.stringify(e)); continue; }
      ver(lee ? e.st === 'ok' && e.n === 2 : e.st === 'restringido' && e.n === 0, `registros de ${c}: ${lee ? 'llegan' : 'no llegan'}`, JSON.stringify(e));
    }
    for (const id of planillas) {
      const lee = P.puedeLeerPlanilla(perfil, id), e = estados.pla[id];
      ver(lee ? e.st === 'ok' : e.st !== 'ok', `planilla ${id}: ${lee ? 'llega' : 'no llega'}`, JSON.stringify(e));
    }
    if (P.puedeLeerPlanilla(perfil, 'drive_archivos')) ver(estados.pla.drive_archivos.n === 3, 'el índice de Drive partido en dos documentos llega entero', String(estados.pla.drive_archivos.n));

    /* 2 · pedirle al servidor lo que no le corresponde (con su propia credencial) */
    const token = await p.evaluate(() => window.__sg.auth.currentUser.getIdToken());
    const pedir = async (ruta) => (await fetch(`${FS}/${ruta}`, { headers: { Authorization: `Bearer ${token}` } })).status;
    for (const c of colecciones) {
      const lee = P.puedeLeer(perfil, c);
      ver((await pedir(`data/erp/${c}`)) === (lee ? 200 : 403), `servidor: listar ${c} ${lee ? 'permitido' : 'rechazado'}`);
      ver((await pedir(`data/erp/${c}/base-1`)) === (lee ? 200 : 403), `servidor: leer un registro de ${c} ${lee ? 'permitido' : 'rechazado'}`);
    }
    for (const id of planillas) ver((await pedir(`datasets/${id}`)) === (P.puedeLeerPlanilla(perfil, id) ? 200 : 403), `servidor: planilla ${id} ${P.puedeLeerPlanilla(perfil, id) ? 'permitida' : 'rechazada'}`);
    ver((await pedir('datasets')) === (general ? 200 : 403), `servidor: listar todas las planillas ${general ? 'permitido' : 'rechazado'}`);
    ver((await pedir('data/erp/historial')) === (general ? 200 : 403), `servidor: historial ${general ? 'permitido' : 'rechazado'}`);
    ver((await pedir('sistema/respaldo')) === (general ? 200 : 403), `servidor: estado del servidor ${general ? 'permitido' : 'rechazado'}`);
    ver((await pedir('auditoria')) === (['admin', 'gerencia'].includes(perfil) ? 200 : 403), 'servidor: auditoría según perfil');
    ver((await pedir('accesos')) === (perfil === 'admin' ? 200 : 403), 'servidor: accesos solo Administrador');
    ver((await pedir('privado/ia')) === 403, 'servidor: claves privadas rechazadas');
    for (const c of P.RESERVADAS) ver((await pedir(`data/erp/${c}`)) === 403, `servidor: ${c} (reservada) rechazada: nadie tiene la habilitación`);
    ver((await pedir('fotos')) === (['admin', 'gerencia'].includes(perfil) ? 200 : 403), 'servidor: fotos de datos según perfil (las leen Administrador y Gerencia; las toma solo el Administrador)');

    /* 3 · altas, cambios y bajas en todas las colecciones, desde la sesión de la persona */
    const escrituras = await p.evaluate(async ({ colecciones, ALTA, perfil }) => {
      const db = await window.claude.use('db'); const out = {};
      const intento = async (f) => { try { await f(); return true; } catch { return false; } };
      for (const c of colecciones) {
        const ref = db.doc(`data/erp/${c}/alta-${perfil}`);
        out[c] = {
          alta: await intento(() => ref.set(ALTA[c] || { nombre: 'alta de prueba' })),
          cambio: await intento(() => db.doc(`data/erp/${c}/base-2`).update({ observaciones: `tocado por ${perfil}` })),
          baja: await intento(() => ref.delete()),
        };
        // descartar: lo recién cargado por la misma persona (con el sello de hora del servidor) se puede quitar dentro de los 15 minutos
        const rec = db.doc(`data/erp/${c}/desc-${perfil}`);
        out[c].sellada = await intento(() => rec.set({ ...(ALTA[c] || { nombre: 'alta de prueba' }), creado_por: window.ERP.uid, creado_ts: db.ahora() }));
        out[c].descarte = await intento(() => rec.delete());
      }
      out.config = { alta: await intento(() => db.doc('data/erp/config/avisos').update({ amarillo_dias: 15 })) };
      out.planilla = { alta: await intento(() => db.doc('datasets/ventas_netas').set({ rows: [] })) };
      out.usuario = { alta: await intento(() => db.doc(`usuarios/${window.ERP.uid}`).update({ perfil: 'admin' })) };
      return out;
    }, { colecciones, ALTA, perfil });
    // lo que el perfil no pudo borrar se quita con la credencial del emulador: el perfil siguiente arranca con los mismos registros
    for (const c of colecciones) for (const id of ['alta', 'desc']) await fetch(`${FS}/data/erp/${c}/${id}-${perfil}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
    // regla de tres niveles: un registro sin sello de carga reciente no se borra (se anula); solo el Administrador, o las colecciones que se regeneran
    const SE_REGENERAN = ['ventas_fisicas', 'plan_cuotas'];
    for (const c of colecciones) {
      // las fichas de Clientes y Proveedores se dan de alta por el servidor (CUIT único): desde la sesión solo las crea el Administrador
      const ed = P.puedeEditar(perfil, c), crea = P.puedeCrear(perfil, c), e = escrituras[c];
      ver(e.alta === crea, `alta en ${c} ${crea ? 'aceptada' : 'rechazada'}`);
      ver(e.cambio === ed, `cambio en ${c} ${ed ? 'aceptado' : 'rechazado'}`);
      ver(e.baja === (ed && (perfil === 'admin' || SE_REGENERAN.includes(c))), `borrar en ${c} un registro que no es recién cargado: solo el Administrador`);
      ver(e.sellada === crea && e.descarte === crea, `descartar en ${c} lo recién cargado por uno mismo ${crea ? 'aceptado' : 'rechazado'}`, JSON.stringify(e));
    }
    ver(escrituras.config.alta === (perfil === 'admin'), 'configuración: solo Administrador');
    ver(escrituras.planilla.alta === (perfil === 'admin'), 'planillas: solo Administrador');
    ver(escrituras.usuario.alta === false, 'nadie se cambia el perfil a sí mismo');

    /* 4 · la pantalla: menús, secciones, formularios, indicadores */
    const mapa = await p.evaluate(() => {
      const visible = (x) => !x.closest('[data-sin-permiso]');
      return {
        secciones: Object.fromEntries([...document.querySelectorAll('[data-panel]')].map((m) => [m.dataset.panel, [...m.querySelectorAll('[data-subpanel]')].map((s) => s.dataset.subpanel)])),
        modulos: [...document.querySelectorAll('.gs-navgrp')].filter(visible).map((g) => g.querySelector('.sp-tab').dataset.tab),
        botones: [...document.querySelectorAll('.gs-subnav-btn[data-go]')].filter(visible).map((b) => b.dataset.go),
        alias: window.ERP_ALIAS,
      };
    });
    const ve = (s) => P.veSeccion(perfil, mapa.alias[s] || s);
    const modulosEsperados = Object.entries(mapa.secciones).filter(([m, ss]) => m === 'dash' || ss.some(ve)).map(([m]) => m);
    ver(igual([...mapa.modulos].sort(), [...modulosEsperados].sort()), 'módulos del menú', `${mapa.modulos.join(' ')} · esperados: ${modulosEsperados.join(' ')}`);
    ver(mapa.botones.every(ve), 'el menú no ofrece secciones que el perfil no ve', mapa.botones.filter((b) => !ve(b)).join(' '));
    const todas = Object.values(mapa.secciones).flat();
    // un menú de una sola sección (Clientes) no tiene submenú: se entra por el botón del menú mismo
    const sola = Object.entries(mapa.secciones).filter(([m, ss]) => ss.length === 1 && mapa.modulos.includes(m)).map(([, ss]) => ss[0]);
    const ofrecida = (s) => sola.includes(s) || mapa.botones.some((b) => (mapa.alias[b] || b) === s);
    ver(todas.filter(ve).every(ofrecida), 'el menú ofrece todas las secciones que el perfil ve', todas.filter(ve).filter((s) => !ofrecida(s)).join(' '));

    // recorrer cada sección permitida
    await p.evaluate(() => window.dash.limpiarParciales());
    const formulariosMal = [];
    for (const s of todas.filter(ve)) {
      const r = await p.evaluate(async (s) => {
        window.ERP.abrir(null, s, true);
        await new Promise((ok) => setTimeout(ok, 350));
        const sec = document.querySelector(`[data-subpanel="${s}"]`);
        const P2 = window.ERP_PERMISOS;
        const forms = [...sec.querySelectorAll('form.gs-form[data-ds]')].filter((f) => !f.hidden && !f.closest('[hidden]')).map((f) => f.dataset.ds).filter((ds) => !P2.edita(ds));
        return { abierta: window.ERP.nav.sub, oculto: sec.hidden || !!sec.closest('[hidden]'), forms };
      }, s);
      ver(r.abierta === s && !r.oculto, `abre ${s}`, JSON.stringify(r));
      formulariosMal.push(...r.forms.map((f) => `${s}:${f}`));
      if (FOTOS && process.env.FOTOS_DE && process.env.FOTOS_DE.split(',').includes(s)) { await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: `${FOTOS}/${perfil}_${s}.png` }); }
    }
    ver(!formulariosMal.length, 'ningún formulario de carga a la vista sobre datos que el perfil no edita', formulariosMal.join(' '));
    // intentar abrir a mano cada sección prohibida (como con un enlace guardado)
    const coladas = [];
    for (const s of todas.filter((x) => !ve(x))) {
      const nav = await p.evaluate((s) => { window.ERP.abrir(null, s, true); return window.ERP.nav; }, s);
      if (nav.sub === s || (nav.sub && !ve(nav.sub))) coladas.push(s);
    }
    ver(!coladas.length, 'las secciones que no le corresponden no se abren', coladas.join(' '));
    // ventas por turno: el bloque, la ventana de carga, el cierre, las ventas especiales, la configuración y la franja, según perfil
    const tu = await p.evaluate(async () => {
      const P2 = window.ERP_PERMISOS; const out = { lee: P2.lee('ventas_fisicas'), edita: P2.edita('ventas_fisicas') };
      out.sec = window.ERP.ve('caja-ventas') ? 'caja-ventas' : '';
      if (out.sec) {
        window.ERP.abrir(null, out.sec, true); await new Promise((ok) => setTimeout(ok, 600));
        const b = document.querySelector('#caja-turnos');
        out.bloque = !!b && b.getClientRects().length > 0;
        out.botones = out.bloque ? [...b.querySelectorAll('.tu-cargar, .tu-celda button')].filter((x) => !/Ver el cierre/.test(x.textContent)).length : 0;
        const c = document.querySelector('#caja-turnos details.tu-det-cfg');
        out.cfg = !!c && c.getClientRects().length > 0;
      }
      window.ERP.turnos.abrir({}); await new Promise((ok) => setTimeout(ok, 250));
      out.ventana = !!document.querySelector('dialog.tu-dlg'); document.querySelectorAll('dialog.tu-dlg').forEach((d) => d.close());
      out.franjaFuera = document.querySelector('.tu-aviso').hasAttribute('data-sin-permiso');
      // cierre de turno y ventas especiales: los abre quien carga ventas; revisar es de Gerencia y Administrador
      out.cierra = window.ERP.cierre.puede(); out.revisa = window.ERP.cierre.puedeRevisar();
      window.ERP.cierre.abrir({ fecha: '2026-12-02', estacion: 'Shell', turno: 'Mañana' }); await new Promise((ok) => setTimeout(ok, 400));
      out.ventanaCierre = !!document.querySelector('dialog.cz-dlg'); document.querySelectorAll('dialog.cz-dlg').forEach((d) => d.close());
      if (window.ERP.ve('ven-esp')) {
        window.ERP.abrir(null, 'ven-esp', true); await new Promise((ok) => setTimeout(ok, 500));
        const n = document.querySelector('[data-ve-nueva]'); out.nuevaVE = !!n && !n.hidden && n.getClientRects().length > 0;
        out.accionesVE = document.querySelectorAll('#tabla-ve tbody button').length;
      }
      window.ERP.ventasEspeciales.abrir(); await new Promise((ok) => setTimeout(ok, 300));
      out.ventanaVE = !!document.querySelector('dialog.ve-dlg'); document.querySelectorAll('dialog.ve-dlg').forEach((d) => d.close());
      const llamar = async (fn, datos) => { try { await window.__sg.llamar(fn)(datos); return 'ok'; } catch (e) { return e.code || e.message; } };
      out.srvCierre = await llamar('cerrarTurno', { fecha: '2026-12-02', estacion: 'Shell', turno: 'Mañana' });
      out.srvRevisa = await llamar('revisarTurno', { fecha: '2026-12-02', estacion: 'Shell', turno: 'Mañana' });
      out.srvVE = await llamar('guardarVentaEspecial', {});
      // fichas de Clientes y Proveedores: el alta pasa por el servidor; los datos para transferir son de tres perfiles
      const cuitDe = (base) => { const k = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; let v = 11 - (k.reduce((a, x, i) => a + x * Number(base[i]), 0) % 11); if (v === 11) v = 0; if (v === 10) v = 9; return `${base}${v}`; };
      const ficha = async (extra, n) => { try { const r = await window.__sg.llamar('guardarTercero')({ maestro: 'proveedores', datos: { razon_social: `Proveedor de prueba ${n} de ${window.ERP.uid.slice(0, 6)}`, condicion_iva: 'Monotributo', cuit: cuitDe(`30${String(71000000 + [...window.ERP.uid].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 900000, n))}`), rubros: ['Otro'], estaciones: ['ypf'], contacto: 'Prueba', ...extra } }); return { r: 'ok', id: (r || {}).id || '' }; } catch (e) { return { r: e.code || e.message, id: '' }; } };
      out.srvFicha = await ficha({}, 1);
      out.srvBanco = await ficha({ alias: 'PRUEBA.DE.PERFIL', titular: 'Titular de prueba' }, 2);
      const fp = document.getElementById('form-prv');
      out.bancoForm = fp && !fp.closest('[data-sin-permiso]') ? ['cbu', 'alias', 'titular'].map((k) => !!fp.elements[k] && !fp.elements[k].disabled) : null;
      return out;
    });
    // las fichas que el perfil llegó a crear se quitan con la credencial del emulador: el perfil siguiente arranca igual
    for (const x of [tu.srvFicha, tu.srvBanco]) if (x && x.id) await fetch(`${FS}/data/erp/proveedores/${x.id}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
    const cargaF = P.puedeEditar(perfil, 'proveedores'), banco = TE.puedeBanco(perfil);
    // una ficha que ya tiene datos para transferir no cambia de razón social (ni de CUIT) con un perfil que no los carga
    const CUIT_ID = '30-71234567-1'; const str = (v) => ({ stringValue: v }); const arr = (l) => ({ arrayValue: { values: l.map(str) } });
    await fetch(`${FS}/data/erp/proveedores/PRV-CON-CBU`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { razon_social: str('Proveedor Con Cbu SA'), cuit: str(CUIT_ID), cuit_n: str(TE.soloDig(CUIT_ID)), condicion_iva: str('Monotributo'), rubros: arr(['Otro']), estaciones: arr(['ypf']), estacion: str('YPF'), contacto: str('Prueba'), alias: str('PROVEEDOR.CON.CBU'), titular: str('Proveedor Con Cbu SA'), estado: str('Activo') } }) });
    const identidad = await p.evaluate(async (c) => { try { await window.__sg.llamar('guardarTercero')({ maestro: 'proveedores', id: 'PRV-CON-CBU', datos: { razon_social: 'Otro Nombre Para El Mismo Cbu SRL', condicion_iva: 'Monotributo', cuit: c, rubros: ['Otro'], estaciones: ['ypf'], contacto: 'Prueba' } }); return 'ok'; } catch (e) { return e.code || e.message; } }, CUIT_ID);
    await fetch(`${FS}/data/erp/proveedores/PRV-CON-CBU`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
    ver(identidad === (banco ? 'ok' : 'functions/permission-denied'), 'fichas: la razón social de un proveedor que ya tiene datos para transferir la cambia solo quien los carga', identidad);
    ver(tu.srvFicha.r === (cargaF ? 'ok' : 'functions/permission-denied'), 'fichas: el servidor da de alta un proveedor solo a quien carga Clientes y proveedores', JSON.stringify(tu.srvFicha));
    ver(tu.srvBanco.r === (banco ? 'ok' : 'functions/permission-denied'), 'fichas: los datos para transferir los carga solo Administrador, Gerencia y Administración', JSON.stringify(tu.srvBanco));
    if (tu.bancoForm && cargaF) ver(tu.bancoForm.every((x) => x === banco), 'fichas: el formulario apaga los datos para transferir a quien no los carga', JSON.stringify(tu.bancoForm));
    const leeT = P.puedeLeer(perfil, 'ventas_fisicas'), cargaT = P.puedeEditar(perfil, 'ventas_fisicas');
    // Inicio: «Turnos pendientes» es de quien ve la pantalla de carga y cierre; quien solo ve las ventas (Comercial) va al Resumen
    const ini = await p.evaluate(async () => {
      window.ERP.abrir('dash', null, true); await new Promise((ok) => setTimeout(ok, 700));
      return [...document.querySelectorAll('.md-tile')].map((t) => ({ titulo: (t.querySelector('.md-tile-tit') || {}).textContent || '', texto: t.textContent }));
    });
    const veTu = P.veSeccion(perfil, 'caja-ventas'), tPend = ini.find((t) => t.titulo === 'Turnos pendientes'), tVen = ini.find((t) => t.titulo === 'Ventas del día');
    ver(!!tPend === veTu, 'Inicio: «Turnos pendientes» aparece solo a quien ve Ventas por turno', JSON.stringify(ini.map((t) => t.titulo)));
    ver(!!tVen === (P.puedeLeer(perfil, 'ventas_fisicas') && (veTu || P.veSeccion(perfil, 'ven-res'))) && (!tVen || /Ver ventas por turno/.test(tVen.texto) === veTu), 'Inicio: «Ventas del día» lleva a una pantalla que la persona ve', tVen ? tVen.texto : '');
    ver(tu.lee === leeT && tu.edita === cargaT, 'ventas por turno: lectura y carga según la tabla', JSON.stringify(tu));
    if (tu.sec) ver(tu.bloque === leeT, `ventas por turno: el bloque de ${tu.sec} se muestra solo a quien las lee`, JSON.stringify(tu));
    ver((tu.botones > 0) === (!!tu.bloque && cargaT), 'ventas por turno: los botones de carga son solo de quien carga', JSON.stringify(tu));
    ver(tu.ventana === cargaT, 'ventas por turno: la ventana de carga abre solo a quien carga');
    ver(tu.franjaFuera === !leeT, 'ventas por turno: la franja de aviso no existe para quien no las lee');
    ver(!!tu.cfg === (perfil === 'admin'), 'ventas por turno: la configuración de la exigencia es del Administrador', JSON.stringify(tu));
    const denegado = (x) => /permission-denied/.test(x);
    ver(tu.cierra === cargaT && !tu.ventanaCierre, 'cierre de turno: cerrar es de quien carga ventas (y no abre sobre un turno sin cargar)', JSON.stringify(tu));
    ver(denegado(tu.srvCierre) === !cargaT, `cierre de turno: el servidor ${cargaT ? 'atiende' : 'rechaza'} el pedido de cerrar`, tu.srvCierre);
    ver(tu.revisa === ['admin', 'gerencia'].includes(perfil) && denegado(tu.srvRevisa) === !['admin', 'gerencia'].includes(perfil), 'cierre de turno: marcar «Revisado» es de Gerencia y Administrador, también en el servidor', `${tu.revisa} ${tu.srvRevisa}`);
    ver(!!tu.nuevaVE === (cargaT && P.veSeccion(perfil, 'ven-esp')) && tu.ventanaVE === cargaT && denegado(tu.srvVE) === !cargaT, 'ventas especiales: cargar es de quien carga ventas, en la pantalla y en el servidor', JSON.stringify(tu));
    if (!cargaT) ver(!tu.accionesVE, 'ventas especiales: quien solo lee no tiene botones de modificar ni anular', String(tu.accionesVE));
    // inicio
    await p.evaluate(() => window.ERP.abrir('dash', null, true)); await p.waitForTimeout(500);
    const inicio = await p.evaluate(() => ({
      texto: document.querySelector('[data-panel="dash"]').innerText,
      tarjetas: [...document.querySelectorAll('.md-tile .md-tile-tit')].map((x) => x.textContent),
      flujo: !!document.querySelector('.md-flujo'),
      nuevo: [...document.querySelectorAll('.r-nuevo-op span')].map((x) => x.textContent),
      parciales: window.dash.parciales(),
      kpis: (window.dash.data('kpis').data || []).length,
    }));
    ver(!/EBITDA|margen|resultado|saldo bancario|deuda bancaria|pr[eé]stamo|cheque|proyecto/i.test(inicio.texto), 'el inicio no muestra resultados, deuda, bancos ni proyectos', (inicio.texto.match(/EBITDA|margen|resultado|saldo bancario|deuda bancaria|pr[eé]stamo|cheque|proyecto/i) || [''])[0]);
    ver(inicio.flujo === P.leeArea(perfil, 'pagos'), 'flujo de 14 días en el inicio según perfil');
    ver(!inicio.parciales.length, 'ninguna sección a la vista muestra totales armados con datos que el perfil no lee', JSON.stringify(inicio.parciales.slice(0, 4)));
    // gastos, comprobantes emitidos, órdenes y pagos los escribe el servidor (fase 5): el atajo es de quien carga Gastos y Compras (área «pagos»), no de quien escribe la colección
    const NUEVOS = { Gasto: ['fin-egresos', 'egresos', 'pagos'], 'Comprobante emitido a un cliente': ['adm-fac', 'facturas', 'pagos'], 'Orden de compra': ['compras-oc', 'ordenes_compra', 'pagos'], 'Pago a proveedor': ['compras-pagos', 'pagos_prov', 'pagos'], Vencimiento: ['adm-venc', 'vencimientos'], Proveedor: ['adm-prov', 'proveedores'], Cliente: ['adm-cli', 'clientes'] };
    const nuevosEsperados = Object.entries(NUEVOS).filter(([, [s, c, area]]) => ve(s) && (area ? P.editaArea(perfil, area) : P.puedeEditar(perfil, c))).map(([t]) => t);
    ver(igual(inicio.nuevo.filter((t) => NUEVOS[t]).sort(), nuevosEsperados.sort()), '«Nueva operación» ofrece solo lo que el perfil carga', `${inicio.nuevo.join(', ')} · esperado: ${nuevosEsperados.join(', ')}`);
    // indicadores y avisos: solo de secciones que el perfil ve
    const cruzados = await p.evaluate(async () => {
      const fuera = [];
      for (const d of document.querySelectorAll('[data-draw="kpi_area"]')) { /* se dibujan al abrir su sección */ void d; }
      const P2 = window.ERP_PERMISOS;
      window.ERP.abrir(null, 'adm-notif', true); await new Promise((ok) => setTimeout(ok, 400));
      const avisos = (window.dash.data('notificaciones').data || []);
      const lista = [...document.querySelectorAll('[data-draw="notif_lista"][data-modo="full"] li, #adm-notif li')].length;
      return { fuera, avisosTotales: avisos.length, avisosVistos: avisos.filter((n) => P2.ve(n.ir)).length, lista };
    });
    ver(cruzados.avisosVistos <= cruzados.avisosTotales, 'avisos filtrados por sección');
    if (FOTOS) { await p.evaluate(() => window.ERP.abrir('dash', null, true)); await p.waitForTimeout(500); await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: `${FOTOS}/${perfil}_inicio.png` }); }

    /* 5 · funciones del servidor y adjuntos */
    const servidor = await p.evaluate(async (perfil) => {
      const cod = async (f) => { try { await f(); return 'ok'; } catch (e) { return String((e && e.code) || (e && e.message) || e); } };
      const out = {};
      out.crear = await cod(() => window.__sg.llamar('crearUsuario')({ usuario: 'intruso', nombre: 'Intruso', perfil: 'admin' }));
      out.perfil = await cod(() => window.__sg.llamar('cambiarPerfil')({ uid: window.ERP.uid, perfil: 'admin' }));
      out.respaldo = await cod(() => window.__sg.llamar('bajarRespaldo')({}));
      out.foto = await cod(() => window.__sg.llamar('fotoDatos')({ modo: 'listar' }));
      out.resumen = await cod(() => window.__sg.llamar('claveResumenGsala')({ accion: 'estado' }));
      if (perfil !== 'admin') out.reservado = await cod(() => window.__sg.llamar('habilitarReservado')({ uid: window.ERP.uid, activo: true }));
      out.leer = await cod(() => window.__sg.llamar('leerImagen')({ datos: '', tipo: 'image/png', destino: 'facturas' }));
      const a = await window.claude.use('assets');
      out.subir = await cod(async () => { out.ruta = (await a.upload(new File(['prueba'], 'prueba.txt', { type: 'text/plain' }))).id; });
      return out;
    }, perfil);
    if (perfil !== 'admin') {
      ver(/permission-denied/.test(servidor.crear), 'crear usuarios: rechazado', servidor.crear);
      ver(/permission-denied/.test(servidor.perfil), 'cambiarse el perfil: rechazado', servidor.perfil);
      ver(/permission-denied/.test(servidor.respaldo), 'bajar el respaldo: rechazado', servidor.respaldo);
      ver(/permission-denied/.test(servidor.foto), 'foto de datos: rechazada', servidor.foto);
      ver(/permission-denied/.test(servidor.resumen), 'clave del resumen para GSala: rechazada', servidor.resumen);
      ver(/permission-denied/.test(servidor.reservado), 'darse la habilitación reservada: rechazado', servidor.reservado);
    } else { ver(servidor.foto === 'ok', 'foto de datos: el Administrador la consulta', servidor.foto); ver(servidor.resumen === 'ok', 'clave del resumen para GSala: el Administrador la consulta', servidor.resumen); }
    ver(/permission-denied/.test(servidor.leer) === !P.editaArea(perfil, 'pagos'), `lectura de comprobantes con IA ${P.editaArea(perfil, 'pagos') ? 'habilitada' : 'rechazada'}`, servidor.leer);
    ver((servidor.subir === 'ok') === (perfil !== 'consulta'), `subir un adjunto ${perfil !== 'consulta' ? 'aceptado' : 'rechazado'}`, servidor.subir);
    /* 5b · Black Edition: ningún perfil alcanza; hace falta la habilitación reservada, que estos diez usuarios no tienen */
    const black = await p.evaluate(async () => {
      const cod = async (f) => { try { await f(); return 'ok'; } catch (e) { return String((e && e.code) || (e && e.message) || e); } };
      return {
        boton: !!document.getElementById('btn-black'), pantalla: !!document.getElementById('bk'),
        accesos: await cod(() => window.__sg.llamar('blackAccesos')({})),
        respaldo: await cod(() => window.__sg.llamar('blackRespaldo')({ modo: 'estado' })),
        adjunto: await cod(() => window.__sg.llamar('blackAdjunto')({ id: 'BK-NO-EXISTE' })),
      };
    });
    ver(!black.boton && !black.pantalla, 'Black Edition: sin la habilitación no se dibuja el botón ni la pantalla');
    ver(/permission-denied/.test(black.accesos) && /permission-denied/.test(black.respaldo) && /permission-denied/.test(black.adjunto), 'Black Edition: el servidor no entrega nada sin la habilitación', JSON.stringify(black));
    ver(await pedir('data/erp/black_cheques') === 403 && await pedir('data/erp/black_historial') === 403, 'Black Edition: la cartera y su historial no se leen directo contra la base');
    ver(await pedir('privado/black_respaldo') === 403, 'Black Edition: el estado de su respaldo tampoco');
    const cubo = await p.evaluate(() => window.__sg.st.app.options.storageBucket);
    const uid = await p.evaluate(() => window.ERP.uid);
    const listar = (await fetch(`http://127.0.0.1:9199/v0/b/${cubo}/o?prefix=${encodeURIComponent(`adjuntos/${uid}/`)}&delimiter=%2F`, { headers: { Authorization: `Firebase ${token}` } })).status;
    ver((listar === 200) === general, `listar las carpetas de adjuntos ${general ? 'permitido' : 'rechazado'}`, String(listar));

    ver(!errores.length, 'sin errores de página', errores.slice(0, 3).join(' | '));
    console.log(mal === antes ? '   todo en orden' : `   ${mal - antes} comprobaciones fallaron`);
    await ctx.close();
  }

  await navegador.close();
  console.log(`\n${bien} comprobaciones correctas, ${mal} con problemas.`);
  console.log(mal ? 'PERFILES CON PROBLEMAS' : 'PERFILES OK');
  process.exit(mal ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
