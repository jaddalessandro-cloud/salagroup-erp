/**
 * Paneles propios de la versión Firebase, dentro de Administración → Configuración:
 * usuarios y permisos, Google Drive, respaldos, registro de accesos, auditoría e importación de datos.
 * También conecta la cuenta del menú lateral (cambiar contraseña, cerrar sesión).
 */
import { collection, doc, onSnapshot, query, orderBy, limit, writeBatch, setDoc } from 'firebase/firestore';
import { COLECCIONES } from './datos.js';
import { NOMBRES as PERFILES, AREAS, tabla as tablaPermisos } from '../../functions/lib/permisos.js';
const $ = (s) => document.querySelector(s);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const fecha = (t) => {
  const d = t && typeof t.toDate === 'function' ? t.toDate() : t ? new Date(t) : null;
  if (!d || Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
};
const msg = (sel, txt, tipo) => {
  const e = $(sel); if (!e) return;
  // los enlaces del mensaje se pueden tocar
  e.replaceChildren(...String(txt || '').split(/(https:\/\/\S+)/).filter(Boolean).map((p) => { if (!/^https:\/\//.test(p)) return document.createTextNode(p); const a = document.createElement('a'); a.href = p.replace(/[).,]+$/, ''); a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'abrir enlace'; return a; }));
  e.className = `us-msg ${tipo || ''}`; e.hidden = !txt;
};
/* resultado de la carga desde Excel, en una frase por cada cosa que pasó */
const resumenCarga = (r, que, est) => {
  const comp = r.completados || 0; const igual = Math.max(0, (r.repetidos || 0) - comp); const dist = r.distintos || 0;
  return [`Listo: ${r.cargados} ${que} nuevos de ${est}.`,
    comp ? `Se completaron datos de contacto en ${comp} que ya ${comp === 1 ? 'estaba cargado' : 'estaban cargados'}.` : '',
    igual ? `${igual} ya ${igual === 1 ? 'estaba cargado y quedó' : 'estaban cargados y quedaron'} igual.` : '',
    dist ? `En ${dist} la planilla trae un dato distinto del cargado: quedó el que ya estaba.` : ''].filter(Boolean).join(' ');
};
const textoError = (e) => (e && e.message ? e.message.replace(/^Firebase(Error)?:\s*/, '').replace(/\s*\[\d+\]$/, '') : 'No se pudo completar la operación.');

export function montarPaneles(ctx, datos, user, role, acciones) {
  const admin = role === 'admin';
  document.querySelectorAll('[data-solo-admin]').forEach((x) => { x.hidden = !admin; });
  document.querySelectorAll('[data-solo-editor]').forEach((x) => { x.hidden = role === 'consulta'; });

  /* cuenta en el menú lateral */
  const yo = () => datos.usuarios[user.uid] || {};
  const quien = () => { const q = $('#cta-quien'); if (q) q.textContent = `${yo().nombre || ''} · ${PERFILES[role]}`; };
  quien();
  document.querySelectorAll('#btn-salir').forEach((b) => b.addEventListener('click', () => ctx.salir()));
  /* modo claro / oscuro: la elección queda en este navegador (tema.js la aplica al abrir) */
  const raiz = document.documentElement;
  const pintarTema = () => { const osc = raiz.dataset.tema === 'oscuro'; document.querySelectorAll('#btn-tema').forEach((b) => { b.setAttribute('aria-pressed', String(osc)); const t = b.querySelector('span'); if (t) t.textContent = osc ? 'Modo claro' : 'Modo oscuro'; }); };
  document.querySelectorAll('#btn-tema').forEach((b) => b.addEventListener('click', () => {
    const osc = raiz.dataset.tema !== 'oscuro';
    if (osc) raiz.dataset.tema = 'oscuro'; else delete raiz.dataset.tema;
    try { if (osc) localStorage.setItem('sg_tema', 'oscuro'); else localStorage.removeItem('sg_tema'); } catch { /* sin almacenamiento */ }
    pintarTema(); if (window.dash) window.dash.refresh();
  }));
  pintarTema();
  document.querySelectorAll('#btn-clave').forEach((b) => b.addEventListener('click', () => acciones.abrirCambioClave()));

  /* qué puede cada perfil: la misma tabla que aplica el servidor */
  const tp = $('#us-permisos');
  if (tp) {
    const areas = Object.entries(AREAS);
    const th = el('thead'); const trh = el('tr'); trh.append(el('th', null, 'Perfil')); areas.forEach(([, n]) => trh.append(el('th', null, n))); th.append(trh);
    const tb = el('tbody');
    tablaPermisos().forEach((f) => {
      const tr = el('tr'); if (f.perfil === role) tr.className = 'us-mio';
      tr.append(el('th', null, f.nombre));
      areas.forEach(([a]) => { const v = f.areas[a]; const td = el('td'); td.append(el('span', `us-perm ${v === 'edita' ? 'ed' : v === 'lee' ? 'le' : 'no'}`, v === 'edita' ? 'Carga' : v === 'lee' ? 'Ve' : '—')); tr.append(td); });
      tb.append(tr);
    });
    tp.replaceChildren(th, tb);
  }

  /* usuarios */
  const dibujarUsuarios = () => {
    quien();
    const mi = $('#us-mi-perfil'); if (mi) mi.textContent = PERFILES[role];
    const tb = $('#us-filas'); if (!tb) return;
    const lista = Object.values(datos.usuarios).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
    tb.replaceChildren(...lista.map((u) => {
      const tr = el('tr');
      tr.append(el('td', null, u.usuario || ''), el('td', null, u.nombre || ''));
      const tdP = el('td');
      if (admin && u.uid !== user.uid) {
        const s = el('select', 'dash-select'); s.setAttribute('aria-label', `Perfil de ${u.nombre}`);
        Object.entries(PERFILES).forEach(([v, t]) => { const o = el('option', null, t); o.value = v; o.selected = u.perfil === v; s.appendChild(o); });
        s.addEventListener('change', async () => {
          s.disabled = true; msg('#us-msg', '');
          try { await ctx.llamar('cambiarPerfil')({ uid: u.uid, perfil: s.value }); msg('#us-msg', `Perfil de ${u.nombre} actualizado. Lo verá al volver a ingresar.`, 'ok'); } catch (e) { msg('#us-msg', textoError(e), 'err'); s.value = u.perfil; } finally { s.disabled = false; }
        });
        tdP.appendChild(s);
      } else tdP.appendChild(el('span', 'us-chip', PERFILES[u.perfil] || u.perfil));
      const tdE = el('td');
      tdE.appendChild(el('span', `us-chip ${u.activo === false ? 'off' : u.clave_provisoria ? 'temp' : ''}`, u.activo === false ? 'Desactivado' : u.clave_provisoria ? 'Contraseña provisoria' : 'Activo'));
      tr.append(tdP, tdE, el('td', null, fecha(u.ultimo_ingreso)));
      const tdA = el('td'); const acc = el('div', 'us-acc'); tdA.appendChild(acc);
      if (admin && u.uid !== user.uid) {
        const r = el('button', 'gs-act', 'Contraseña provisoria'); r.type = 'button';
        r.addEventListener('click', async () => {
          if (!r.dataset.ok) { r.dataset.ok = '1'; r.textContent = '¿Generar? Confirmar'; r.classList.add('gs-act-warn'); setTimeout(() => { delete r.dataset.ok; r.textContent = 'Contraseña provisoria'; r.classList.remove('gs-act-warn'); }, 5000); return; }
          r.disabled = true;
          try { const x = await ctx.llamar('restablecerClave')({ uid: u.uid }); mostrarClave(u.nombre, x.usuario, x.clave); } catch (e) { msg('#us-msg', textoError(e), 'err'); } finally { r.disabled = false; }
        });
        const a = el('button', 'gs-act', u.activo === false ? 'Reactivar' : 'Desactivar'); a.type = 'button';
        a.addEventListener('click', async () => {
          a.disabled = true;
          try { await ctx.llamar('activarUsuario')({ uid: u.uid, activo: u.activo === false }); msg('#us-msg', `${u.nombre}: ${u.activo === false ? 'reactivado' : 'desactivado'}.`, 'ok'); } catch (e) { msg('#us-msg', textoError(e), 'err'); } finally { a.disabled = false; }
        });
        acc.append(r, a);
      }
      tr.appendChild(tdA);
      return tr;
    }));
  };
  const mostrarClave = (nombre, usuario, clave) => {
    $('#us-clave-quien').textContent = `${nombre} (usuario: ${usuario})`;
    $('#us-clave').textContent = clave;
    $('#us-clave-box').hidden = false;
  };
  document.querySelectorAll('#us-clave-ok').forEach((b) => b.addEventListener('click', () => { $('#us-clave').textContent = ''; $('#us-clave-box').hidden = true; }));
  document.querySelectorAll('#us-nuevo').forEach((f) => f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    const b = f.querySelector('button[type="submit"]'); b.disabled = true; msg('#us-nuevo-msg', '');
    try {
      const x = await ctx.llamar('crearUsuario')({ usuario: d.usuario, nombre: d.nombre, perfil: d.perfil });
      f.reset(); mostrarClave(d.nombre, x.usuario, x.clave);
      msg('#us-nuevo-msg', `Usuario ${x.usuario} creado.`, 'ok');
    } catch (e) { msg('#us-nuevo-msg', textoError(e), 'err'); } finally { b.disabled = false; }
  }));

  /* Google Drive */
  const dibujarDrive = () => {
    const e = $('#drive-estado'); if (!e) return;
    const s = datos.sistema.drive;
    if (!s) { e.textContent = 'Todavía no se sincronizó la carpeta ESTACIONES.'; return; }
    const partes = [];
    if (s.ultima) partes.push(`Última sincronización: ${fecha(s.ultima)} · ${s.carpetas} carpetas y ${s.archivos} archivos.`);
    if (s.error) partes.push(`Último intento con error (${fecha(s.intento)}): ${s.error}`);
    if (s.cuenta) partes.push(`Cuenta de servicio con acceso de lectura: ${s.cuenta}`);
    e.textContent = partes.join(' ');
  };
  document.querySelectorAll('#drive-sync').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true; msg('#drive-msg', 'Sincronizando… puede tardar unos minutos.');
    try { const r = await ctx.llamar('sincronizarDriveAhora')({}); msg('#drive-msg', `Listo: ${r.carpetas} carpetas y ${r.archivos} archivos.`, 'ok'); } catch (e) { msg('#drive-msg', textoError(e), 'err'); } finally { b.disabled = false; }
  }));

  /* respaldos, accesos y auditoría (solo Administrador) */
  const dibujarRespaldo = () => {
    const e = $('#resp-estado'); if (!e) return;
    const s = datos.sistema.respaldo;
    const partes = [s && s.ultimo ? `Último respaldo: ${fecha(s.ultimo)} (${s.origen || 'automático'})${s.registros != null ? `: ${s.registros} registros y ${s.planillas} planillas, ${s.tamano_kb} KB` : ''}. Se hace todos los días a las 03:17 y se guardan 30 días.` : 'El respaldo automático corre todos los días a las 03:17 (hora de Buenos Aires). Todavía no hay ninguno registrado.'];
    if (s && s.error && (!s.ultimo || (s.intento && s.intento.toMillis && s.ultimo.toMillis && s.intento.toMillis() > s.ultimo.toMillis()))) partes.push(`Último intento con error (${fecha(s.intento)}): ${s.error}`);
    e.textContent = partes.join(' ');
  };
  document.querySelectorAll('#resp-ahora').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true; msg('#resp-msg', 'Iniciando el respaldo…');
    try { const r = await ctx.llamar('respaldarAhora')({}); msg('#resp-msg', `Respaldo guardado: ${r.registros} registros y ${r.planillas} planillas (${r.tamano_kb} KB).`, 'ok'); } catch (e) { msg('#resp-msg', textoError(e), 'err'); } finally { b.disabled = false; }
  }));
  document.querySelectorAll('#resp-bajar').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true; msg('#resp-msg', 'Buscando el último respaldo…');
    try {
      const r = await ctx.llamar('bajarRespaldo')({});
      const gz = Uint8Array.from(atob(r.datos), (c) => c.charCodeAt(0));
      const texto = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      const dl = await window.claude.use('downloads');
      await dl.save({ filename: `salagroup-erp_respaldo_${r.nombre.replace('.json.gz', '')}.json`, data: texto, mime: 'application/json' });
      msg('#resp-msg', `Descargado el respaldo ${r.nombre.replace('.json.gz', '')}. Se restaura con «Importar datos», más abajo.`, 'ok');
    } catch (e) { msg('#resp-msg', textoError(e), 'err'); } finally { b.disabled = false; }
  }));
  if (admin) {
    const nombre = (uid) => (datos.usuarios[uid] && datos.usuarios[uid].nombre) || uid || '—';
    onSnapshot(query(collection(ctx.fs, 'accesos'), orderBy('fecha', 'desc'), limit(60)), (snap) => {
      const tb = $('#acc-filas'); if (!tb) return;
      tb.replaceChildren(...snap.docs.map((d) => { const x = d.data(); const tr = el('tr'); tr.append(el('td', null, fecha(x.fecha)), el('td', null, nombre(x.uid)), el('td', null, x.evento || ''), el('td', null, x.detalle || ''), el('td', null, x.ip || '')); return tr; }));
    }, () => {});
    onSnapshot(query(collection(ctx.fs, 'auditoria'), orderBy('fecha', 'desc'), limit(60)), (snap) => {
      const tb = $('#aud-filas'); if (!tb) return;
      tb.replaceChildren(...snap.docs.map((d) => { const x = d.data(); const tr = el('tr'); tr.append(el('td', null, fecha(x.fecha)), el('td', null, nombre(x.uid)), el('td', null, x.accion || ''), el('td', null, `${x.coleccion}/${x.registro}`), el('td', null, (x.campos || []).join(', '))); return tr; }));
    }, () => {});
  }

  /* auditoría oficial del servidor en Historial (Administrador y Gerencia); Administrador puede recuperar una baja */
  const histSec = document.getElementById('adm-hist');
  if (histSec && ['admin', 'gerencia'].includes(role)) {
    const card = el('div', 'sp-card sp-tw sp-gap');
    card.append(el('h3', null, 'Auditoría del servidor (registro oficial)'), el('p', 'sp-note', 'La escribe el servidor en cada alta, cambio o baja; nadie puede modificarla. Las bajas guardan el registro completo.'));
    const tabla = el('table', 'sp-table gs-left'); const th = el('thead'); const trh = el('tr');
    ['Fecha', 'Persona', 'Acción', 'Registro', 'Campos', ''].forEach((t) => trh.append(el('th', null, t))); th.append(trh);
    const tb = el('tbody'); tabla.append(th, tb); card.append(tabla); histSec.append(card);
    const quienEs = (uid) => (datos.usuarios[uid] && datos.usuarios[uid].nombre) || (uid ? uid.slice(0, 6) : 'Servidor');
    onSnapshot(query(collection(ctx.fs, 'auditoria'), orderBy('fecha', 'desc'), limit(100)), (snap) => {
      tb.replaceChildren(...snap.docs.map((d) => {
        const x = d.data(); const tr = el('tr');
        tr.append(el('td', null, fecha(x.fecha)), el('td', null, quienEs(x.uid)), el('td', null, x.accion || ''), el('td', null, `${x.coleccion}/${x.registro}`), el('td', null, (x.campos || []).join(', ')));
        const td = el('td');
        if (admin && x.accion === 'Baja' && x.anterior) {
          const b = el('button', 'gs-act', 'Recuperar'); b.type = 'button';
          b.onclick = async () => {
            if (!window.confirm(`¿Recuperar ${x.coleccion}/${x.registro} tal como estaba antes de la baja?`)) return;
            b.disabled = true;
            try { await setDoc(doc(ctx.fs, `data/erp/${x.coleccion}/${x.registro}`), JSON.parse(x.anterior)); b.textContent = 'Recuperado'; } catch (e) { b.textContent = 'No se pudo'; b.title = textoError(e); }
          };
          td.append(b);
        }
        tr.append(td); return tr;
      }));
    }, () => {});
  }

  /* clientes o proveedores desde un Excel */
  document.querySelectorAll('#ter-form').forEach((f) => f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const archivo = f.querySelector('input[type="file"]').files[0];
    if (!archivo) { msg('#ter-msg', 'Elegí la planilla.', 'err'); return; }
    if (archivo.size > 10e6) { msg('#ter-msg', 'La planilla es demasiado grande (máximo 10 MB).', 'err'); return; }
    const b = f.querySelector('button[type="submit"]'); b.disabled = true;
    msg('#ter-msg', 'Leyendo la planilla…');
    try {
      const bytes = new Uint8Array(await archivo.arrayBuffer()); let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const col = f.elements.namedItem('coleccion').value; const est = f.elements.namedItem('estacion').value;
      const r = await ctx.llamar('importarTerceros')({ datos: btoa(bin), coleccion: col, estacion: est, archivo: archivo.name });
      const que = col === 'clientes' ? 'clientes' : 'proveedores';
      msg('#ter-msg', `${resumenCarga(r, que, est)} Los ves en ${col === 'clientes' ? 'Comercial → Clientes' : 'Administración → Proveedores'}, con la estación ${est} o Grupo elegida arriba.`, 'ok');
      f.reset();
    } catch (e) { msg('#ter-msg', textoError(e), 'err'); } finally { b.disabled = false; }
  }));

  /* botón «Cargar desde Excel» dentro de Clientes y Proveedores */
  const EST_DE = { shell: 'Shell', ypf: 'YPF', tolosa: 'Tolosa', olmos: 'Olmos' };
  if (admin) [['form-cli', 'clientes'], ['form-prv', 'proveedores']].forEach(([id, col]) => {
    const form = document.getElementById(id); if (!form || form.previousElementSibling?.classList.contains('gs-xls')) return;
    const barra = el('div', 'sp-card gs-xls');
    const sel = el('select'); ['Shell', 'YPF', 'Tolosa', 'Olmos', 'Grupo'].forEach((x) => sel.append(new Option(x, x)));
    const inp = el('input'); inp.type = 'file'; inp.accept = '.xlsx'; inp.style.display = 'none';
    const btn = el('button', 'gs-btn', `Cargar ${col} desde Excel`); btn.type = 'button';
    const est = el('label', null, 'Estación '); est.append(sel);
    const m = el('p', 'us-msg'); m.style.display = 'none';
    const ayuda = el('span', 'sp-note', ' Subí la planilla (.xlsx). Carga los nombres nuevos y, a los que ya están, les completa teléfono, correo, CUIT, contacto y domicilio si los tenían vacíos. No pisa datos ya cargados.');
    barra.append(btn, ' ', est, ayuda, inp, m);
    form.before(barra);
    const decir = (t, cls) => { m.style.display = ''; m.className = `us-msg${cls ? ` ${cls}` : ''}`; m.textContent = t; };
    btn.addEventListener('click', () => { sel.value = EST_DE[(window.dash.params() || {}).emp] || sel.value; inp.click(); });
    inp.addEventListener('change', async () => {
      const archivo = inp.files[0]; inp.value = ''; if (!archivo) return;
      if (archivo.size > 10e6) { decir('La planilla es demasiado grande (máximo 10 MB).', 'err'); return; }
      btn.disabled = true; decir(`Leyendo «${archivo.name}»…`);
      try {
        const bytes = new Uint8Array(await archivo.arrayBuffer()); let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        const r = await ctx.llamar('importarTerceros')({ datos: btoa(bin), coleccion: col, estacion: sel.value, archivo: archivo.name });
        decir(resumenCarga(r, col, sel.value), 'ok');
      } catch (e) { decir(textoError(e), 'err'); } finally { btn.disabled = false; }
    });
  });

  /* importar y descargar datos (solo Administrador) */
  document.querySelectorAll('#imp-form').forEach((f) => f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const archivo = f.querySelector('input[type="file"]').files[0];
    if (!archivo) { msg('#imp-msg', 'Elegí el archivo de datos.', 'err'); return; }
    const b = f.querySelector('button[type="submit"]'); b.disabled = true;
    try {
      const paquete = JSON.parse(await archivo.text());
      if (!paquete || paquete.formato !== 'salagroup-erp/1') throw new Error('El archivo no es un paquete de datos del ERP Sala Group.');
      const r = await importar(ctx.fs, paquete, (t) => msg('#imp-msg', t));
      msg('#imp-msg', `Importación terminada: ${r.planillas} planillas y ${r.registros} registros.`, 'ok');
      f.reset();
    } catch (e) { msg('#imp-msg', textoError(e), 'err'); } finally { b.disabled = false; }
  }));
  document.querySelectorAll('#exp-todo').forEach((b) => b.addEventListener('click', async () => {
    const paquete = { formato: 'salagroup-erp/1', generado: new Date().toISOString(), datasets: {}, registros: {} };
    Object.entries(COLECCIONES).forEach(([col, id]) => { if (col === 'historial') return; const t = datos.leer(id); if (col !== 'config' && t && t.status === 'ok') paquete.registros[col] = t.data; });
    // el historial se muestra de a tramos: para la copia se trae entero
    try { paquete.registros.historial = await datos.todo('historial'); } catch (e) { msg('#imp-msg', 'No se pudo leer el historial completo; la copia no se generó.', 'err'); return; }
    const cfg = window.dash.data('config'); paquete.registros.config = (cfg.data || []).filter((r) => r.id !== 'perfiles');
    datos.planillas().forEach((id) => { const t = datos.leer(id); if (t && t.status === 'ok') paquete.datasets[id] = { rows: t.data, columns: t.columns }; });
    const dl = await window.claude.use('downloads');
    await dl.save({ filename: `salagroup-erp_copia_${new Date().toISOString().slice(0, 10)}.json`, data: JSON.stringify(paquete), mime: 'application/json' });
  }));

  /* planillas vinculadas de Drive */
  const PLANILLAS = { planes_pago: 'PLANES DE PAGO', lineas_bancarias: 'Situación', cheques: 'Cheques emitidos' };
  const cfgPlanillas = () => { const c = window.dash.data('config'); return ((c && c.data) || []).find((r) => r.id === 'planillas') || {}; };
  const dibujarPlanillas = () => {
    const f = $('#pla-form'); if (!f) return;
    const cfg = cfgPlanillas(); const s = datos.sistema.planillas || {};
    Object.keys(PLANILLAS).forEach((k) => {
      const inp = f.elements.namedItem(k); if (!inp) return;
      inp.readOnly = !admin;
      if (document.activeElement !== inp && !f.dataset.sucio) inp.value = cfg[k] || '';
    });
    const ul = $('#pla-estado');
    ul.replaceChildren(...Object.entries(PLANILLAS).map(([k, nombre]) => {
      const p = s[k];
      const t = !p ? `${nombre}: todavía no se leyó.` : p.estado === 'ok' ? `${nombre}: ${p.filas} filas de «${p.archivo}» (modificada en Drive el ${fecha(p.modificado)}), leída el ${fecha(s.ultima)}.` : p.estado === 'error' ? `${nombre}: error en la última lectura (${fecha(s.ultima)}): ${p.error}` : `${nombre}: sin vincular (se usa lo importado).`;
      return el('li', p && p.estado === 'error' ? 'us-msg err' : null, t);
    }));
  };
  document.querySelectorAll('#pla-form').forEach((f) => {
    f.addEventListener('input', () => { f.dataset.sucio = '1'; });
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const b = f.querySelector('button[type="submit"]'); b.disabled = true; msg('#pla-msg', 'Guardando y leyendo las planillas…');
      try {
        const { id: _i, ...resto } = cfgPlanillas();
        const nuevos = Object.fromEntries(Object.keys(PLANILLAS).map((k) => [k, f.elements.namedItem(k).value.trim()]));
        await datos.db.doc('data/erp/config/planillas').set({ ...resto, ...nuevos, modificado: new Date().toISOString(), modificado_por: user.uid });
        delete f.dataset.sucio;
        const r = await ctx.llamar('actualizarPlanillasAhora')({});
        const ok = Object.keys(PLANILLAS).filter((k) => r[k] && r[k].estado === 'ok').map((k) => `${PLANILLAS[k]} (${r[k].filas})`);
        const errs = Object.keys(PLANILLAS).filter((k) => r[k] && r[k].estado === 'error').map((k) => r[k].error);
        msg('#pla-msg', [ok.length ? `Leídas: ${ok.join(', ')}.` : '', ...errs].filter(Boolean).join(' ') || 'No hay planillas vinculadas.', errs.length ? 'err' : 'ok');
      } catch (e) { msg('#pla-msg', textoError(e), 'err'); } finally { b.disabled = false; }
    });
  });

  /* lectura de comprobantes con IA */
  const dibujarIA = () => {
    const e = $('#ia-estado'); if (!e) return;
    const s = datos.sistema.ia;
    const via = s && s.configurada ? `clave propia de la API de Claude (terminada en …${s.termina})` : 'Google Cloud (Vertex AI) del proyecto';
    const prueba = !s || !s.prueba ? ' Todavía no se probó.' : s.prueba_ok ? ` Última prueba: funcionando (${fecha(s.prueba)}${s.modelo_usado ? `, modelo ${s.modelo_usado}` : ''}).` : ` Última prueba con error (${fecha(s.prueba)}): ${s.error}`;
    e.textContent = `Usa ${via}.${prueba}`;
    e.style.color = s && s.prueba && !s.prueba_ok ? 'var(--color-bad)' : '';
  };
  document.querySelectorAll('#ia-enlace').forEach((a) => { const pid = ctx.auth.app.options.projectId; a.href = `https://console.cloud.google.com/vertex-ai/publishers/anthropic/model-garden/claude-opus-5-5?project=${encodeURIComponent(pid)}`; });
  document.querySelectorAll('#ia-probar').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true; msg('#ia-msg', 'Probando… puede tardar unos segundos.');
    try { await ctx.llamar('probarLecturaIA')({}); msg('#ia-msg', 'Funciona: ya se pueden cargar comprobantes desde fotos o PDF.', 'ok'); } catch (e) { msg('#ia-msg', textoError(e), 'err'); } finally { b.disabled = false; }
  }));
  document.querySelectorAll('#ia-form').forEach((f) => {
    const enviar = async (clave) => {
      msg('#ia-msg', 'Guardando…');
      try { await ctx.llamar('guardarClaveIA')({ clave }); f.reset(); msg('#ia-msg', clave ? 'Clave guardada. Tocá «Probar la lectura» para confirmar.' : 'Clave quitada: se usa Google Cloud.', 'ok'); } catch (e) { msg('#ia-msg', textoError(e), 'err'); }
    };
    f.addEventListener('submit', (ev) => { ev.preventDefault(); const c = f.elements.namedItem('clave').value.trim(); if (!c) { msg('#ia-msg', 'Pegá la clave.', 'err'); return; } enviar(c); });
    f.querySelectorAll('#ia-quitar').forEach((b) => b.addEventListener('click', () => enviar('')));
  });

  const todo = () => { dibujarUsuarios(); dibujarDrive(); dibujarRespaldo(); dibujarPlanillas(); dibujarIA(); };
  datos.alCambiar(todo);
  todo();
}

/** Escribe un paquete de datos en Firestore (lotes de hasta 400 operaciones). */
export async function importar(fs, paquete, avance) {
  const ops = [];
  let planillas = 0, registros = 0;
  Object.entries(paquete.datasets || {}).forEach(([id, ds]) => {
    if (!/^[a-z0-9_]{2,60}$/.test(id) || id.startsWith('drive_')) return;
    const filas = Array.isArray(ds) ? ds : ds.rows || [];
    const partes = partir(filas);
    partes.forEach((p, i) => ops.push([`datasets/${i ? `${id}__${i + 1}` : id}`, { parte_de: id, parte: i + 1, partes: partes.length, rows: p, columns: ds.columns || (filas[0] ? Object.keys(filas[0]) : []), fuente: ds.fuente || ds.title || '', actualizado: new Date().toISOString() }]));
    planillas += 1;
  });
  Object.entries(paquete.registros || {}).forEach(([col, filas]) => {
    if (!(col in COLECCIONES) || col === 'historial' || !Array.isArray(filas)) return;
    filas.forEach((r) => { if (!r || !r.id || col === 'config' && r.id === 'perfiles') return; const { id, ...resto } = r; ops.push([`data/erp/${col}/${String(id).replace(/\//g, '_')}`, resto]); registros += 1; });
  });
  for (let i = 0; i < ops.length; i += 400) {
    const lote = writeBatch(fs);
    ops.slice(i, i + 400).forEach(([ruta, d]) => lote.set(doc(fs, ruta), d));
    if (avance) avance(`Guardando ${Math.min(i + 400, ops.length)} de ${ops.length}…`);
    await lote.commit();
  }
  return { planillas, registros };
}
const partir = (filas, max = 700000) => {
  const partes = [[]]; let tam = 0;
  filas.forEach((f) => { const t = JSON.stringify(f).length + 40; if (tam + t > max && partes[partes.length - 1].length) { partes.push([]); tam = 0; } partes[partes.length - 1].push(f); tam += t; });
  return partes;
};
