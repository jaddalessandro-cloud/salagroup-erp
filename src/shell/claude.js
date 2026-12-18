/**
 * Adaptador `claude.use(...)`: base de datos, identidad, descargas y adjuntos,
 * con la misma forma que usaba el tablero original, ahora sobre Firebase.
 */
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';

import { perfilNombre } from '../../functions/lib/permisos.js';
const limpio = (s) => String(s || 'archivo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-120);

export function instalarClaude(ctx, datos, user, role) {
  const nombreDe = (uid) => (datos.usuarios[uid] && datos.usuarios[uid].nombre) || (uid === 'instalación' ? 'Instalación' : '');
  const usuario = {
    me: async () => ({ name: nombreDe(user.uid) || 'Usuario', perfil: perfilNombre(role) }),
    id: async () => user.uid,
    // "editor del tablero" = Administrador (configuración y perfiles); el resto lo controla el servidor
    canEdit: async () => role === 'admin',
    profiles: async (ids) => Object.fromEntries([].concat(ids).map((i) => [i, { name: nombreDe(i) || 'Usuario anterior' }])),
    search: async (q) => {
      const n = String(q || '').toLowerCase();
      return Object.values(datos.usuarios).filter((u) => !n || `${u.nombre} ${u.usuario}`.toLowerCase().includes(n)).map((u) => ({ id: u.uid, name: u.nombre }));
    },
  };
  const descargas = {
    save: async ({ filename, data, mime }) => {
      const blob = data instanceof Blob ? data : new Blob([data], { type: mime || (/\.csv$/i.test(filename) ? 'text/csv;charset=utf-8' : 'application/octet-stream') });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename || 'archivo'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      return {};
    },
  };
  const adjuntos = {
    // `opciones.b`: adjunto de un comprobante B, que va a su carpeta propia (la abren solo Gerencia y Administrador)
    // `opciones.recibo`: recibo de haberes, en su carpeta propia (la abren Contador, RRHH, Gerencia y Administrador): PDF de hasta 5 MB
    upload: async (file, opciones) => {
      if (role === 'consulta') throw new Error('Tu perfil es de consulta.');
      const recibo = !!(opciones && opciones.recibo);
      const carpeta = recibo ? 'recibos' : opciones && opciones.b ? 'adjuntos_b' : 'adjuntos';
      const ruta = `${carpeta}/${user.uid}/${Date.now()}_${limpio(file.name)}`;
      if (recibo && file.type !== 'application/pdf') throw new Error('el recibo tiene que ser un PDF');
      if (recibo && file.size > 5 * 1024 * 1024) throw new Error('el archivo supera los 5 MB');
      if (file.size > 20 * 1024 * 1024) throw new Error('el archivo supera los 20 MB');
      try {
        await uploadBytes(ref(ctx.st, ruta), file, { contentType: file.type || 'application/octet-stream' });
      } catch (e) {
        const c = String((e && e.code) || '');
        if (c === 'storage/unauthorized') throw new Error('tu perfil no puede subir adjuntos');
        throw new Error('los adjuntos todavía no están habilitados en el servidor (falta activar Storage en Firebase)');
      }
      return { id: ruta, url: `/adjunto/${encodeURIComponent(ruta)}` };
    },
    remove: async (url) => {
      if (typeof url !== 'string' || !url.startsWith('/adjunto/')) return;
      try { await deleteObject(ref(ctx.st, decodeURIComponent(url.slice('/adjunto/'.length)))); } catch (e) { if (e && e.code !== 'storage/object-not-found') throw e; }
    },
  };
  window.claude = {
    use: async (n) => (n === 'db' ? datos.db : n === 'user' ? usuario : n === 'downloads' ? descargas : n === 'assets' ? adjuntos : null),
  };

  // los adjuntos se abren con la sesión de la persona (nunca con un enlace público)
  document.addEventListener('click', async (ev) => {
    const a = ev.target.closest && ev.target.closest('a[href^="/adjunto/"]');
    if (!a) return;
    ev.preventDefault();
    const ventana = window.open('', '_blank');
    try {
      const ruta = decodeURIComponent(a.getAttribute('href').slice('/adjunto/'.length));
      // el enlace lo entrega Storage solo a una persona con sesión y permiso de lectura
      const url = await getDownloadURL(ref(ctx.st, ruta));
      if (ventana) ventana.location.href = url; else location.assign(url);
    } catch (e) {
      if (ventana) ventana.close();
      const t = e && e.code === 'storage/object-not-found' ? 'El adjunto ya no existe.' : 'No se pudo abrir el adjunto.';
      if (window.ERP_AVISAR) window.ERP_AVISAR(t, true); else console.warn(t);
    }
  });
}
