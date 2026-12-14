/**
 * Datos del ERP en Firestore, en vivo.
 *  - datasets/<id>            planillas importadas y carpetas de Drive (una fila por registro en `rows`)
 *  - data/erp/<colección>/<id> registros cargados en el sistema
 *  - usuarios/<uid>           personas (nombre y perfil), escritas solo por el servidor
 */
import { collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, addDoc } from 'firebase/firestore';

// colección de Firestore → nombre del conjunto de datos en el ERP
export const COLECCIONES = {
  vencimientos: 'vencimientos', cuentas: 'cuentas', flota: 'flota', oportunidades: 'oportunidades', cheques: 'cheques_reg',
  cheques_estado: 'cheques_estado', legajos: 'legajos', ordenes_trabajo: 'ordenes_trabajo', ordenes_compra: 'ordenes_compra',
  mantenimientos: 'mantenimientos', notif_estado: 'notif_estado', historial: 'historial', config: 'config', egresos: 'egresos',
  caja: 'caja', cuentas_banco: 'cuentas_banco', extractos: 'extractos', extracto_mov: 'extracto_mov', conciliacion: 'conciliacion',
  planes_fin: 'planes_fin', clientes: 'clientes', proveedores: 'proveedores', facturas: 'facturas', contratos: 'contratos',
  societaria: 'societaria', seguros: 'seguros', tramites: 'tramites', ventas_fisicas: 'ventas_fisicas', precios: 'precios',
  tienda: 'tienda', proyectos: 'proyectos', pagos_prov: 'pagos_prov', plan_cuotas: 'plan_cuotas',
  prestamos: 'prestamos', lineas_credito: 'lineas_credito', bancos: 'bancos',
};

import { perfilNombre } from '../../functions/lib/permisos.js';

// lo que el perfil no tiene permitido leer: no se pide al servidor y la pantalla lo recibe vacío, marcado como restringido
const RESTRINGIDO = Object.freeze({ status: 'restringido', data: Object.freeze([]) });

/** @param permisos lo que puede el perfil que ingresó (src/shell/permisos.js) */
export function crearDatos(fs, permisos) {
  const tablas = {};       // id del ERP → { status, data, columns }
  const usuarios = {};     // uid → { nombre, perfil, ... }
  const sistema = {};      // documentos de estado del servidor (drive, respaldo)
  const oyentes = new Set();
  let version = 0;
  const avisar = () => { version += 1; oyentes.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); };
  const pendientes = [];
  const primera = () => { let r; const p = new Promise((ok) => { r = ok; }); pendientes.push(p); return r; };

  // registros del sistema
  Object.entries(COLECCIONES).forEach(([col, id]) => {
    if (!permisos.leeColeccion(col)) { tablas[id] = RESTRINGIDO; return; }
    const listo = primera();
    tablas[id] = { status: 'loading', data: [] };
    onSnapshot(collection(fs, `data/erp/${col}`), (snap) => {
      const filas = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      tablas[id] = { status: 'ok', data: filas, columns: filas[0] ? Object.keys(filas[0]) : [] };
      listo(); avisar();
    }, (e) => { console.warn(col, e.code); tablas[id] = { status: 'error', data: [], error: e.code }; listo(); avisar(); });
  });

  // planillas (con soporte para conjuntos partidos en varios documentos: <nombre>, <nombre>__2, …)
  const conjuntos = new Set();
  const armar = (id, partes) => {
    partes.sort((a, b) => (a.parte || 1) - (b.parte || 1));
    const filas = partes.flatMap((p) => (Array.isArray(p.rows) ? p.rows : []));
    tablas[id] = { status: 'ok', data: filas, columns: partes[0].columns || (filas[0] ? Object.keys(filas[0]) : []), meta: { actualizado: partes[0].actualizado || null, fuente: partes[0].fuente || '' } };
    conjuntos.add(id);
  };
  if (permisos.general) {
    // los perfiles generales leen la colección entera
    const listoDs = primera();
    onSnapshot(collection(fs, 'datasets'), (snap) => {
      const grupos = {};
      snap.docs.forEach((d) => {
        const x = d.data(); const id = x.parte_de || d.id;
        (grupos[id] = grupos[id] || []).push(x);
      });
      conjuntos.forEach((id) => { if (!grupos[id]) delete tablas[id]; });
      conjuntos.clear();
      Object.entries(grupos).forEach(([id, partes]) => armar(id, partes));
      listoDs(); avisar();
    }, (e) => { console.warn('datasets', e.code); listoDs(); avisar(); });
  } else {
    // los perfiles por área piden solo las planillas de sus áreas, de a una
    permisos.planillas().forEach((id) => {
      const listo = primera();
      const partes = {}; const bajas = {}; let total = 1;
      const juntar = () => {
        const lista = []; for (let i = 1; i <= total; i++) { if (!partes[i]) return; lista.push(partes[i]); }
        armar(id, lista); avisar();
      };
      onSnapshot(doc(fs, `datasets/${id}`), (d) => {
        if (!d.exists()) { delete tablas[id]; conjuntos.delete(id); listo(); avisar(); return; }
        partes[1] = d.data(); total = Math.max(1, Number(partes[1].partes) || 1);
        Object.keys(bajas).filter((k) => Number(k) > total).forEach((k) => { bajas[k](); delete bajas[k]; delete partes[k]; });
        for (let i = 2; i <= total; i++) {
          if (bajas[i]) continue;
          bajas[i] = onSnapshot(doc(fs, `datasets/${id}__${i}`), (x) => { if (x.exists()) { partes[i] = x.data(); juntar(); } }, (e) => console.warn(`${id}__${i}`, e.code));
        }
        juntar(); listo();
      }, (e) => { console.warn(id, e.code); listo(); avisar(); });
    });
  }

  // personas
  const listoUs = primera();
  onSnapshot(collection(fs, 'usuarios'), (snap) => {
    Object.keys(usuarios).forEach((k) => delete usuarios[k]);
    snap.docs.forEach((d) => { usuarios[d.id] = { ...d.data(), uid: d.id }; });
    listoUs(); avisar();
  }, () => { listoUs(); });

  // estado del servidor
  if (permisos.general) ['drive', 'respaldo', 'planillas', 'ia'].forEach((k) => onSnapshot(doc(fs, `sistema/${k}`), (d) => { sistema[k] = d.exists() ? d.data() : null; avisar(); }, () => {}));

  const leer = (id) => {
    if (id === 'config') {
      // los perfiles los define el servidor; el ERP los lee de config/perfiles
      const base = tablas.config && tablas.config.status === 'ok' ? tablas.config.data.filter((r) => r.id !== 'perfiles') : [];
      const asignaciones = Object.fromEntries(Object.values(usuarios).filter((u) => u.activo !== false).map((u) => [u.uid, perfilNombre(u.perfil) || 'Consulta']));
      return { status: 'ok', data: [...base, { id: 'perfiles', asignaciones }], columns: ['id'] };
    }
    if (tablas[id]) return tablas[id];
    // una planilla conocida que el perfil no lee: restringida (lo demás es un cálculo o todavía no se importó)
    return permisos.esPlanilla(id) && !permisos.leePlanilla(id) ? RESTRINGIDO : undefined;
  };

  return {
    listo: Promise.all(pendientes),
    leer,
    usuarios,
    sistema,
    planillas: () => [...conjuntos].filter((id) => !id.startsWith('drive_')),
    version: () => version,
    alCambiar: (f) => { oyentes.add(f); return () => oyentes.delete(f); },
    // escrituras con la misma forma que la base del tablero original
    db: {
      doc: (ruta) => {
        const ref = doc(fs, ruta);
        return {
          id: ref.id,
          set: (d) => setDoc(ref, d),
          update: (d) => updateDoc(ref, d),
          delete: () => deleteDoc(ref),
        };
      },
      collection: (ruta) => ({
        doc: (id) => { const ref = doc(fs, `${ruta}/${id}`); return { id, set: (d) => setDoc(ref, d), update: (d) => updateDoc(ref, d), delete: () => deleteDoc(ref) }; },
        add: async (d) => { const r = await addDoc(collection(fs, ruta), d); return { id: r.id }; },
      }),
    },
  };
}
