/**
 * Cierre de turno y ventas especiales: las cuentas y las reglas, sin pantalla ni base de datos.
 *
 * Lo usan el servidor (functions/index.js: cerrarTurno, reabrirTurno, revisarTurno, guardarVentaEspecial,
 * anularVentaEspecial), la pantalla (src/shell/ventas.js, para mostrar las mismas cuentas antes de guardar) y las pruebas.
 *
 * Fórmulas (docs/modificaciones.md, «Fase 3 · Ventas»):
 *   importe de una fila            = cantidad × precio, a centavos (igual que siempre)
 *   vendido por surtidor           = suma de las filas del turno
 *   descuento de una venta especial «Por surtidor» = (precio del turno − precio especial) × cantidad
 *   ventas aparte                  = ventas especiales «Por cantidad» y «Con envío» del turno (importe + flete)
 *   total vendido del turno        = vendido por surtidor − descuentos + ventas aparte
 *   vendido en cuenta corriente    = ventas especiales «A cuenta» del turno (importe, más el flete en las de envío)
 *   total cobrado                  = efectivo + tarjetas + QR y billeteras + cuenta corriente + otros medios
 *   diferencia de cierre           = total vendido − total cobrado   (positiva: faltante · negativa: sobrante)
 *   estado                         = «Cerrado» si |diferencia| ≤ tolerancia; si no, «Con diferencia» (pide motivo)
 */
export const TURNOS = ['Mañana', 'Tarde', 'Noche'];
export const ESTACIONES = ['Shell', 'YPF', 'Tolosa', 'Olmos'];
/** Tolerancia de fábrica para la diferencia de cierre, en pesos (decisión del dueño, 17/12/2026). Se cambia en la configuración. */
export const TOLERANCIA = 10000;
/** Pasados estos días desde la fecha del turno, solo Gerencia y Administrador lo reabren. */
export const DIAS_REABRIR = 7;
export const MOTIVO_MIN = 10;
export const ESTADOS = ['Borrador', 'Cerrado', 'Con diferencia', 'Revisado'];
export const MOTIVOS = ['Faltante de caja', 'Sobrante de caja', 'Error en litros o precio', 'Cobro registrado en otro turno', 'Vale o consumo interno', 'Otro'];
export const DESTINOS = ['Retiro de la empresa', 'Depósito en banco', 'Traslado a otra estación', 'Otro'];
export const CANALES = ['Por surtidor', 'Por cantidad', 'Con envío'];
export const COBROS = ['Contado', 'A cuenta'];
export const MAX_SALIDAS = 6;
/** Productos que admite una venta especial: combustibles y GNC (los lubricantes no tienen precio por litro). */
/** Productos que se cargan por turno: la misma lista que src/erp/turnos.js (functions/test/cierre.test.js vigila que coincidan). */
export const PRODUCTOS = ['Nafta Súper', 'Nafta V-Power', 'Nafta Infinia', 'Nafta (bandera blanca)', 'Gasoil Evolux / Diesel 500', 'Gasoil V-Power / Infinia Diesel', 'Gasoil Euro', 'Gas oil (bandera blanca)', 'GNC', 'Lubricantes'];
/** Tope de cualquier importe o cantidad que llega de la pantalla (evita cifras absurdas por error de tipeo o a propósito). */
export const TOPE = 1e11;
export const sinEspecial = (producto) => producto === 'Lubricantes' || producto === 'Sin ventas';

export const N = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
/* a centavos, sin que el punto flotante tuerza los medios (igual que src/erp/turnos.js) */
export const r2 = (v) => Math.round(Number((N(v) * 100).toPrecision(15))) / 100;
export const esFecha = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const utc = (s) => Date.parse(`${s}T00:00:00Z`);
export const masDias = (s, k) => new Date(utc(s) + k * 864e5).toISOString().slice(0, 10);
export const diasEntre = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
const ff = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
export const vale = (r) => !!r && !/^anulad/i.test(String(r.estado || ''));
const del = (r, fecha, estacion, turno) => !!r && r.fecha === fecha && r.estacion === estacion && r.turno === turno;

/**
 * Código del cierre de un turno: uno solo por fecha, estación y turno. Las reglas de la base arman el mismo código
 * (fecha + estación en minúsculas + inicial del turno) para saber si una fila pertenece a un turno cerrado.
 */
export const idCierre = (fecha, estacion, turno) => `${fecha}-${String(estacion).toLowerCase()}-${String(turno).slice(0, 1)}`;
export const cerrado = (c) => !!c && vale(c) && ESTADOS.includes(c.estado) && c.estado !== 'Borrador';

/** Lo que vale de la configuración de turnos (data/erp/config/turnos) para el cierre. */
export const configCierre = (doc) => {
  const d = doc || {};
  const t = Number(d.tolerancia);
  const estaciones = {};
  ESTACIONES.forEach((e) => { const v = (d.estaciones || {})[e]; estaciones[e] = Array.isArray(v) ? TURNOS.filter((x) => v.includes(x)) : [...TURNOS]; });
  return { tolerancia: Number.isFinite(t) && t >= 0 && d.tolerancia !== '' && d.tolerancia != null ? r2(t) : TOLERANCIA, cierre_desde: esFecha(d.cierre_desde) ? d.cierre_desde : '', estaciones };
};

const importeFila = (r) => (r.importe != null && r.importe !== '' ? N(r.importe) : r2(N(r.cantidad) * N(r.precio)));
export const importeEspecial = (v) => r2(N(v.cantidad) * N(v.precio));
/** Lo que una venta especial le cobra al cliente: el combustible y, si es con envío, el flete. */
export const totalEspecial = (v) => r2(importeEspecial(v) + (v.canal === 'Con envío' ? N(v.flete) : 0));

/**
 * Cuentas de un turno a partir de sus filas (ventas_fisicas) y de sus ventas especiales.
 * @returns { cargado, sin_ventas, productos: { [producto]: { cantidad, precio, importe, especial, descuento } }, litros, m3,
 *            surtidor, descuentos, aparte, vendido, cuenta_corriente, especiales, sin_turno }
 *          `especial` son los litros del producto vendidos a precio especial por surtidor y `descuento` lo que restan;
 *          `sin_turno` son las ventas por surtidor de un producto que el turno no tiene cargado (no descuentan nada).
 */
export function cuentasTurno(filas, especiales, fecha, estacion, turno) {
  const mias = (filas || []).filter((r) => vale(r) && del(r, fecha, estacion, turno));
  const sinVentas = mias.some((r) => r.sin_ventas);
  const productos = Object.create(null); // sin prototipo: un producto llamado «__proto__» o «constructor» es una clave más
  let surtidor = 0, litros = 0, m3 = 0;
  mias.filter((r) => !r.sin_ventas && N(r.cantidad) > 0).forEach((r) => {
    const p = productos[r.producto] || (productos[r.producto] = { cantidad: 0, precio: 0, importe: 0, especial: 0, descuento: 0, precios: 0 });
    p.cantidad = r2(p.cantidad + N(r.cantidad)); p.importe = r2(p.importe + importeFila(r));
    // precio del producto en el turno: el de su fila. Si hubiera más de una fila con precios distintos (o alguna sin precio), el promedio del turno
    if (!(N(r.precio) > 0) || (p.precios && N(r.precio) !== p.precio)) p.precios = 2; else if (!p.precios) p.precios = 1;
    p.precio = p.precios === 1 ? N(r.precio) : p.importe / p.cantidad;
    surtidor = r2(surtidor + importeFila(r));
    if (r.unidad === 'Litros') litros = r2(litros + N(r.cantidad)); else if (r.unidad === 'm³') m3 = r2(m3 + N(r.cantidad));
  });
  const ves = (especiales || []).filter((v) => vale(v) && del(v, fecha, estacion, turno));
  let descuentos = 0, aparte = 0, cc = 0, sinTurno = 0;
  ves.forEach((v) => {
    if (v.canal === 'Por surtidor') {
      const p = productos[v.producto];
      if (p) { const d = r2((p.precio - N(v.precio)) * N(v.cantidad)); p.especial = r2(p.especial + N(v.cantidad)); p.descuento = r2(p.descuento + d); descuentos = r2(descuentos + d); }
      else sinTurno += 1;
    } else aparte = r2(aparte + totalEspecial(v));
    if (v.cobro === 'A cuenta') cc = r2(cc + totalEspecial(v));
  });
  return {
    cargado: sinVentas || Object.keys(productos).length > 0, sin_ventas: sinVentas, productos, litros, m3,
    surtidor, descuentos, aparte, vendido: r2(surtidor - descuentos + aparte), cuenta_corriente: cc, especiales: ves.length, sin_turno: sinTurno,
  };
}

/** Total cobrado de un cierre: los medios que se escriben más la cuenta corriente, que se calcula. */
export const totalCobrado = (c, cuentaCorriente) => r2(N(c.efectivo) + N(c.tarjetas) + N(c.qr) + N(c.otros) + N(cuentaCorriente));
export const diferencia = (vendido, cobrado) => r2(N(vendido) - N(cobrado));
export const estadoPorDiferencia = (dif, tolerancia) => (Math.abs(N(dif)) <= N(tolerancia) + 0.004 ? 'Cerrado' : 'Con diferencia');
export const textoDiferencia = (dif) => (N(dif) > 0 ? 'faltante' : N(dif) < 0 ? 'sobrante' : 'sin diferencia');

/** Un importe escrito: número (o texto con un número) de cero al tope. Ni vacío, ni verdadero/falso, ni listas. */
const numero = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= TOPE;
/**
 * Revisa un cierre antes de guardarlo.
 * @param c { responsable, efectivo, tarjetas, qr, otros, otros_detalle, salidas: [{ importe, destino, detalle }], motivo_tipo, motivo }
 * @param cuentas lo que devuelve cuentasTurno
 * @returns texto del problema o ''
 */
export function validarCierre(c, cuentas, tolerancia = TOLERANCIA) {
  if (!cuentas || !cuentas.cargado) return 'Primero cargá las ventas del turno (o marcalo «sin ventas»): un turno sin carga no se puede cerrar.';
  if (cuentas.sin_turno) return 'Hay ventas especiales por surtidor de un combustible que el turno no tiene cargado: corregí el turno o esas ventas antes de cerrar.';
  const pasado = Object.entries(cuentas.productos || {}).find(([, p]) => p.especial > p.cantidad + 0.004);
  if (pasado) return `Los litros a precio especial de ${pasado[0]} (${pasado[1].especial}) superan los ${pasado[1].cantidad} cargados en el turno: corregí el turno o las ventas especiales antes de cerrar.`;
  if (!String(c.responsable || '').trim()) return 'Elegí el responsable del turno.';
  for (const [k, n] of [['efectivo', 'Cobrado en efectivo'], ['tarjetas', 'Cobrado con tarjetas'], ['qr', 'Cobrado con QR y billeteras']]) {
    if (!numero(c[k])) return `${n}: escribí el importe (puede ser cero).`;
  }
  if (c.otros !== '' && c.otros != null && !numero(c.otros)) return 'Otros medios: el importe no puede ser negativo.';
  if (N(c.otros) > 0 && !String(c.otros_detalle || '').trim()) return 'Otros medios: escribí de qué se trata.';
  const salidas = c.salidas || [];
  if (salidas.length > MAX_SALIDAS) return `Efectivo que salió: hasta ${MAX_SALIDAS} renglones.`;
  for (const s of salidas) {
    if (!numero(s.importe) || !(N(s.importe) > 0)) return 'Efectivo que salió de la estación: cada renglón lleva un importe mayor que cero.';
    if (!DESTINOS.includes(s.destino)) return 'Efectivo que salió de la estación: elegí el destino.';
  }
  const dif = diferencia(cuentas.vendido, totalCobrado(c, cuentas.cuenta_corriente));
  if (estadoPorDiferencia(dif, tolerancia) === 'Con diferencia') {
    if (!MOTIVOS.includes(c.motivo_tipo)) return 'La diferencia supera la tolerancia: elegí el motivo.';
    if (String(c.motivo || '').trim().length < MOTIVO_MIN) return `La diferencia supera la tolerancia: explicá el motivo (al menos ${MOTIVO_MIN} letras).`;
  }
  return '';
}

/**
 * Punto desde el que se exige cerrar los turnos de una estación: una fecha (desde su primer turno) o { fecha, turno }
 * (desde ese turno: es lo que guarda el servidor cuando se cierra el primer turno de la estación).
 */
const punto = (d) => {
  if (!d) return null;
  if (typeof d === 'string') return esFecha(d) ? { fecha: d, i: 0 } : null;
  return esFecha(d.fecha) ? { fecha: d.fecha, i: Math.max(0, TURNOS.indexOf(d.turno)) } : null;
};
/** ¿Se exige cerrar este turno, dado el punto de arranque? */
export const seExige = (desde, fecha, turno) => { const p = punto(desde); return !!p && (fecha > p.fecha || (fecha === p.fecha && TURNOS.indexOf(turno) >= p.i)); };
/** ¿El punto `a` es anterior al punto `b`? (sin `b`, cualquiera lo es) */
export const antesQue = (a, b) => { const x = punto(a), y = punto(b); return !!x && (!y || x.fecha < y.fecha || (x.fecha === y.fecha && x.i < y.i)); };

/** Turno exigido anterior de la estación (o null si no hay ninguno desde `desde`). */
export function turnoAnterior(cfg, fecha, estacion, turno, desde) {
  const exigidos = (cfg.estaciones || {})[estacion] || TURNOS;
  if (!exigidos.length) return null;
  let f = fecha, i = TURNOS.indexOf(turno);
  for (let pasos = 0; pasos < 3 * 400; pasos += 1) {
    i -= 1;
    if (i < 0) { i = TURNOS.length - 1; f = masDias(f, -1); }
    if (desde && !seExige(desde, f, TURNOS[i])) return null;
    if (exigidos.includes(TURNOS[i])) return { fecha: f, estacion, turno: TURNOS[i] };
  }
  return null;
}

/**
 * Continuidad: no se cierra un turno si el anterior de esa estación está sin cerrar.
 * Se exige desde la fecha configurada («cierre_desde»); sin configurar, desde el primer turno cerrado de la estación
 * (los turnos anteriores a ese, aunque sean del mismo día, no se exigen).
 * @param cierres   lista de cierres (cada uno con id, fecha, estacion, turno, estado)
 * @param desdeDado punto desde el que se exige, si quien llama ya lo conoce (el servidor guarda el del primer cierre)
 * @returns texto del problema o ''
 */
export function continuidad(cierres, cfg, fecha, estacion, turno, desdeDado) {
  const lista = (cierres || []).filter((c) => c.estacion === estacion && cerrado(c));
  const desde = desdeDado || cfg.cierre_desde || lista.reduce((m, c) => (antesQue(c, m) ? { fecha: c.fecha, turno: c.turno } : m), null);
  if (!desde) return '';
  const ant = turnoAnterior(cfg, fecha, estacion, turno, desde);
  if (!ant) return '';
  const id = idCierre(ant.fecha, ant.estacion, ant.turno);
  if (lista.some((c) => (c.id || idCierre(c.fecha, c.estacion, c.turno)) === id)) return '';
  return `No se puede cerrar: antes falta cerrar el turno ${ant.turno} del ${ff(ant.fecha)} de ${estacion}.`;
}

/** ¿Este perfil puede reabrir un turno de esa fecha? Pasados siete días, solo Gerencia y Administrador. */
export const puedeReabrir = (perfil, fecha, hoy) => ['admin', 'gerencia'].includes(perfil) || diasEntre(fecha, hoy) <= DIAS_REABRIR;
/** Marcar «Revisado» un turno con diferencia es del supervisor: Gerencia o Administrador. */
export const puedeRevisar = (perfil) => ['admin', 'gerencia'].includes(perfil);

/** Patente argentina (AA 123 BB o AAA 123), en mayúsculas y sin espacios; '' si no tiene esa forma. */
export const patente = (s) => { const t = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-Z]{2}\d{3}[A-Z]{2}$/.test(t) || /^[A-Z]{3}\d{3}$/.test(t) ? t : ''; };

/**
 * Revisa una venta especial antes de guardarla.
 * @param v       { fecha, estacion, turno, producto, cantidad, precio, canal, cobro, cliente, patente, direccion, fecha_entrega, flete }
 * @param cuentas cuentas del turno SIN contar esta venta (si se está modificando)
 * @param hoy     fecha de hoy
 * @returns texto del problema o ''
 */
export function validarEspecial(v, cuentas, hoy) {
  if (!esFecha(v.fecha)) return 'Indicá la fecha.';
  if (hoy && v.fecha > hoy) return 'La fecha no puede ser futura.';
  if (!ESTACIONES.includes(v.estacion)) return 'Elegí la estación.';
  if (!TURNOS.includes(v.turno)) return 'Elegí el turno.';
  if (!PRODUCTOS.includes(v.producto) || sinEspecial(v.producto)) return 'Elegí el combustible.';
  if (!numero(v.cantidad) || !(N(v.cantidad) > 0)) return 'La cantidad tiene que ser mayor que cero.';
  if (!numero(v.precio) || !(N(v.precio) > 0)) return 'Escribí el precio por litro.';
  if (!CANALES.includes(v.canal)) return 'Elegí el canal: por surtidor, por cantidad o con envío.';
  if (!COBROS.includes(v.cobro)) return 'Elegí la forma de cobro.';
  if (v.cobro === 'A cuenta' && !String(v.cliente || '').trim()) return 'Una venta a cuenta necesita el cliente.';
  if (String(v.patente || '').trim() && !patente(v.patente)) return 'La patente no tiene forma de dominio (AA 123 BB o AAA 123).';
  if (v.canal === 'Con envío') {
    if (!String(v.direccion || '').trim()) return 'Venta con envío: escribí la dirección de entrega.';
    if (!esFecha(v.fecha_entrega)) return 'Venta con envío: indicá la fecha de entrega.';
    if (v.fecha_entrega < v.fecha) return 'Venta con envío: la entrega no puede ser anterior a la venta.';
    if (v.flete !== '' && v.flete != null && !numero(v.flete)) return 'El flete no puede ser negativo.';
  }
  if (v.canal === 'Por surtidor') {
    const p = cuentas && cuentas.productos ? cuentas.productos[v.producto] : null;
    if (!p) return `Primero cargá el turno: ${v.producto} no figura en el turno ${v.turno} del ${ff(v.fecha)} de ${v.estacion}. Una venta por surtidor no suma litros, solo dice que una parte se vendió a otro precio.`;
    const total = r2(p.especial + N(v.cantidad));
    if (total > p.cantidad + 0.004) return `Los litros especiales de ${v.producto} (${total}) superan los ${p.cantidad} cargados en el turno.`;
  }
  return '';
}

/** Precio de cartel vigente en una fecha para estación y producto: el último con vigencia igual o anterior. null si no hay. */
export function precioVigente(precios, estacion, producto, fecha) {
  let p = null;
  (precios || []).forEach((r) => {
    if (!vale(r) || r.estacion !== estacion || r.producto !== producto || !(N(r.precio) > 0) || !esFecha(String(r.fecha_vigencia || '').slice(0, 10)) || r.fecha_vigencia > fecha) return;
    if (!p || r.fecha_vigencia > p.fecha_vigencia || (r.fecha_vigencia === p.fecha_vigencia && String(r.modificado || r.creado || '') > String(p.modificado || p.creado || ''))) p = r;
  });
  return p ? { precio: N(p.precio), desde: p.fecha_vigencia, id: p.id || '' } : null;
}
