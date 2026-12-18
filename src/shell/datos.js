/**
 * Datos del ERP en Firestore, en vivo.
 *  - datasets/<id>            planillas importadas y carpetas de Drive (una fila por registro en `rows`)
 *  - data/erp/<colección>/<id> registros cargados en el sistema
 *  - usuarios/<uid>           personas (nombre y perfil), escritas solo por el servidor
 */
import { collection, doc, onSnapshot, getDocs, setDoc, updateDoc, deleteDoc, addDoc, query, where, orderBy, limit, documentId, serverTimestamp } from 'firebase/firestore';
import { seAparta, estaAnulado } from '../../functions/lib/quitar.js';

// colección de Firestore → nombre del conjunto de datos en el ERP
// (las colecciones congeladas —bancarias, Proyectos y Oportunidades— no están: ninguna pantalla las lee; se bajan solo para la copia de datos)
export const COLECCIONES = {
  vencimientos: 'vencimientos', cuentas: 'cuentas', flota: 'flota',
  legajos: 'legajos', ordenes_trabajo: 'ordenes_trabajo', ordenes_compra: 'ordenes_compra',
  habilitaciones: 'habilitaciones', notif_estado: 'notif_estado', historial: 'historial', config: 'config', egresos: 'egresos',
  caja: 'caja',
  planes_fin: 'planes_fin', clientes: 'clientes', proveedores: 'proveedores', facturas: 'facturas', contratos: 'contratos',
  societaria: 'societaria', seguros: 'seguros', tramites: 'tramites', ventas_fisicas: 'ventas_fisicas', precios: 'precios',
  tienda: 'tienda', pagos_prov: 'pagos_prov', plan_cuotas: 'plan_cuotas',
  turnos_cierre: 'turnos_cierre', ventas_especiales: 'ventas_especiales', // los escribe el servidor (cierre de turno y ventas especiales)
  recepciones: 'recepciones', cobros: 'cobros', gastos_b: 'gastos_b', // libro de comprobantes (fase 5): los escribe el servidor (functions/libro.js)
  recibos: 'recibos', haberes_periodos: 'haberes_periodos', haberes_totales: 'haberes_totales', // recibos de haberes (fase 8): los escribe el servidor (functions/haberes.js)
};

import { perfilNombre } from '../../functions/lib/permisos.js';

// lo que el perfil no tiene permitido leer: no se pide al servidor y la pantalla lo recibe vacío, marcado como restringido
const RESTRINGIDO = Object.freeze({ status: 'restringido', data: Object.freeze([]) });

/* A demanda: lo que solo usan algunas pantallas no se pide al entrar, sino la primera vez que una lo lee.
 *  - el índice de Google Drive (drive_*): la mitad del peso de las planillas, y crece con la carpeta;
 *  - el historial de operaciones: crece con cada operación, así que además se pide de a tramos (los más recientes). */
const A_DEMANDA = (id) => id.startsWith('drive_');
export const HISTORIAL_TRAMO = 500;

const vigila = (op, ruta) => { if (typeof window !== 'undefined' && typeof window.ERP_VIGILA === 'function') window.ERP_VIGILA(op, ruta); };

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

  // a demanda: id → función que abre la suscripción; se llama una sola vez, al primer `leer`
  const perezosas = {}; const abiertas = new Set(); const ampliar = {};
  const cargando = (id) => { tablas[id] = { status: 'loading', data: [] }; };

  // registros del sistema
  Object.entries(COLECCIONES).forEach(([col, id]) => {
    if (!permisos.leeColeccion(col)) { tablas[id] = RESTRINGIDO; return; }
    if (col === 'historial') {
      let tope = HISTORIAL_TRAMO; let baja = null;
      const abrir = () => {
        if (baja) baja(); else cargando(id);
        baja = onSnapshot(query(collection(fs, 'data/erp/historial'), orderBy('fecha', 'desc'), limit(tope)), (snap) => {
          const filas = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
          // hayMas: llegó el tramo completo, así que puede haber operaciones anteriores sin traer
          tablas[id] = { status: 'ok', data: filas, columns: filas[0] ? Object.keys(filas[0]) : [], meta: { tope, hayMas: filas.length >= tope } };
          avisar();
        }, (e) => { console.warn(col, e.code); tablas[id] = { status: 'error', data: [], error: e.code }; avisar(); });
      };
      perezosas[id] = abrir;
      ampliar[id] = () => { tope += HISTORIAL_TRAMO; abrir(); };
      return;
    }
    const listo = primera();
    tablas[id] = { status: 'loading', data: [] };
    onSnapshot(collection(fs, `data/erp/${col}`), (snap) => {
      let filas = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      // donde antes se borraba, lo anulado sale de la lista (los totales no conocen ese estado) y queda en «<conjunto>_anulados»
      if (seAparta(col)) {
        const anulados = filas.filter((r) => estaAnulado(r) && r.anulado_el);
        if (anulados.length || tablas[`${id}_anulados`]) tablas[`${id}_anulados`] = { status: 'ok', data: anulados, columns: [] };
        if (anulados.length) filas = filas.filter((r) => !(estaAnulado(r) && r.anulado_el));
      }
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
  const quitar = (id) => { delete tablas[id]; conjuntos.delete(id); };
  // un grupo de planillas que llega por una misma consulta: lo que deja de venir se quita
  const oirConsulta = (q, nombre, alLlegar) => {
    const propios = new Set();
    onSnapshot(q, (snap) => {
      const grupos = {};
      snap.docs.forEach((d) => {
        const x = d.data(); const id = x.parte_de || d.id;
        (grupos[id] = grupos[id] || []).push(x);
      });
      propios.forEach((id) => { if (!grupos[id]) quitar(id); });
      propios.clear();
      Object.entries(grupos).forEach(([id, partes]) => { armar(id, partes); propios.add(id); });
      alLlegar(propios); avisar();
    }, (e) => { console.warn(nombre, e.code); alLlegar(propios); avisar(); });
  };
  // una planilla pedida por su nombre (y sus partes), para los perfiles que no pueden listar la colección
  const oirPlanilla = (id, listo) => {
    const partes = {}; const bajas = {}; let total = 1;
    const juntar = () => {
      const lista = []; for (let i = 1; i <= total; i++) { if (!partes[i]) return; lista.push(partes[i]); }
      armar(id, lista); avisar();
    };
    onSnapshot(doc(fs, `datasets/${id}`), (d) => {
      if (!d.exists()) { quitar(id); listo(); avisar(); return; }
      partes[1] = d.data(); total = Math.max(1, Number(partes[1].partes) || 1);
      Object.keys(bajas).filter((k) => Number(k) > total).forEach((k) => { bajas[k](); delete bajas[k]; delete partes[k]; });
      for (let i = 2; i <= total; i++) {
        if (bajas[i]) continue;
        bajas[i] = onSnapshot(doc(fs, `datasets/${id}__${i}`), (x) => { if (x.exists()) { partes[i] = x.data(); juntar(); } }, (e) => console.warn(`${id}__${i}`, e.code));
      }
      juntar(); listo();
    }, (e) => { console.warn(id, e.code); quitar(id); listo(); avisar(); });
  };
  if (permisos.general) {
    // los perfiles generales leen la colección entera, menos el índice de Drive, que queda a demanda.
    // Los nombres van en orden alfabético: lo anterior a «drive_» y lo posterior («`» es el carácter que sigue a «_»).
    const planillas = collection(fs, 'datasets');
    const l1 = primera(), l2 = primera();
    oirConsulta(query(planillas, where(documentId(), '<', 'drive_')), 'datasets (a–d)', l1);
    oirConsulta(query(planillas, where(documentId(), '>=', 'drive`')), 'datasets (d–z)', l2);
    const DRIVE = ['drive_archivos', 'drive_carpetas'];
    const abrirDrive = () => {
      DRIVE.forEach((id) => { abiertas.add(id); cargando(id); });
      // lo que no exista en la base deja de figurar como «cargando»
      oirConsulta(query(planillas, where(documentId(), '>=', 'drive_'), where(documentId(), '<', 'drive`')), 'datasets (drive)', (llegaron) => DRIVE.forEach((id) => { if (!llegaron.has(id)) quitar(id); }));
    };
    DRIVE.forEach((id) => { perezosas[id] = abrirDrive; });
  } else {
    // los perfiles por área piden solo las planillas de sus áreas, de a una
    permisos.planillas().forEach((id) => {
      if (A_DEMANDA(id)) { perezosas[id] = () => { cargando(id); oirPlanilla(id, () => {}); }; return; }
      oirPlanilla(id, primera());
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
    if (perezosas[id] && !abiertas.has(id)) { abiertas.add(id); perezosas[id](); }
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
    /** diagnóstico: qué conjuntos son a demanda y cuáles ya se pidieron */
    aDemanda: () => ({ disponibles: Object.keys(perezosas), pedidos: [...abiertas] }),
    /** todos los registros de una colección, de una vez y sin tope (para la copia completa) */
    todo: async (col) => (await getDocs(collection(fs, `data/erp/${col}`))).docs.map((d) => ({ ...d.data(), id: d.id })),
    /** trae un tramo más de un conjunto acotado (el historial) */
    ampliar: (id) => { if (ampliar[id]) ampliar[id](); },
    version: () => version,
    alCambiar: (f) => { oyentes.add(f); return () => oyentes.delete(f); },
    // escrituras con la misma forma que la base del tablero original
    // Cada escritura avisa a la guardia (src/shell/cimientos.js), que anota lo que se guarde sin el cuadro de confirmación.
    db: {
      /** sello de hora del servidor para `creado_ts` (el reloj de la computadora no cuenta) */
      ahora: () => serverTimestamp(),
      doc: (ruta) => {
        const ref = doc(fs, ruta);
        return {
          id: ref.id,
          set: (d) => { vigila('set', ruta); return setDoc(ref, d); },
          update: (d) => { vigila('update', ruta); return updateDoc(ref, d); },
          delete: () => { vigila('delete', ruta); return deleteDoc(ref); },
        };
      },
      collection: (ruta) => ({
        doc: (id) => { const ref = doc(fs, `${ruta}/${id}`); const r = `${ruta}/${id}`; return { id, set: (d) => { vigila('set', r); return setDoc(ref, d); }, update: (d) => { vigila('update', r); return updateDoc(ref, d); }, delete: () => { vigila('delete', r); return deleteDoc(ref); } }; },
        add: async (d) => { vigila('add', ruta); const r = await addDoc(collection(fs, ruta), d); return { id: r.id }; },
      }),
    },
  };
}
