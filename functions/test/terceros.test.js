import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as TE from '../lib/terceros.js';
import { repartirTerceros } from '../lib/planillas.js';

// Datos inventados. Los CUIT y los CBU de prueba tienen el dígito verificador bien calculado.
const CBU = '0170099220000067797370';
const cuitDe = (base10) => { const p = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; let v = 11 - (p.reduce((a, x, i) => a + x * Number(base10[i]), 0) % 11); if (v === 11) v = 0; if (v === 10) v = 9; return `${base10}${v}`; };
const A = cuitDe('3071234567'), B = cuitDe('2012345678'), C = cuitDe('3355555555');

const cliente = (o = {}) => ({ razon_social: 'Transportes Ejemplo SA', condicion_iva: 'Responsable inscripto', cuit: A, estaciones: ['shell', 'ypf'], contacto: 'Laura Pérez', cta_cte: 'Sí', limite_credito: '1500000', plazo_pago: '30', ...o });
const proveedor = (o = {}) => ({ razon_social: 'Lubricantes del Sur SRL', condicion_iva: 'Responsable inscripto', cuit: B, estaciones: ['tolosa'], rubros: ['Lubricantes'], contacto: 'Mario Díaz', ...o });

test('CUIT: once números con dígito verificador', () => {
  assert.equal(TE.cuitValido(A), true);
  assert.equal(TE.cuitValido(`${A.slice(0, 2)}-${A.slice(2, 10)}-${A.slice(10)}`), true);
  const malo = `${A.slice(0, 10)}${(Number(A[10]) + 1) % 10}`;
  assert.equal(TE.cuitValido(malo), false);
  assert.equal(TE.cuitValido('3071234567'), false);
  assert.equal(TE.cuitValido(''), false);
  assert.equal(TE.cuitFormato(A), `${A.slice(0, 2)}-${A.slice(2, 10)}-${A.slice(10)}`);
});

test('CBU: 22 números con sus dos verificadores; alias de 6 a 20 caracteres', () => {
  assert.equal(TE.cbuValido(CBU), true);
  assert.equal(TE.cbuValido(`${CBU.slice(0, 21)}${(Number(CBU[21]) + 1) % 10}`), false);
  assert.equal(TE.cbuValido(`${CBU.slice(0, 7)}${(Number(CBU[7]) + 1) % 10}${CBU.slice(8)}`), false);
  assert.equal(TE.cbuValido('123'), false);
  assert.equal(TE.aliasValido('lubri.sur.pagos'), true);
  assert.equal(TE.aliasValido('corto'), false);
  assert.equal(TE.aliasValido('con espacio adentro'), false);
  assert.equal(TE.cbuCorto(CBU), `… ${CBU.slice(-4)}`);
});

test('cliente: campos obligatorios, cuenta corriente y patentes', () => {
  const ok = TE.normalizar('clientes', cliente({ patentes: 'ab123cd, AAA 123' }));
  assert.equal(ok.error, undefined);
  assert.equal(ok.datos.cuit_n, A);
  assert.deepEqual(ok.datos.estaciones, ['shell', 'ypf']);
  assert.equal(ok.datos.estacion, 'Shell · YPF');
  assert.equal(ok.datos.limite_credito, 1500000);
  assert.equal(ok.datos.plazo_pago, 30);
  assert.equal(ok.datos.patentes.length, 2);
  assert.match(TE.normalizar('clientes', cliente({ razon_social: ' ' })).error, /razón social/);
  assert.match(TE.normalizar('clientes', cliente({ condicion_iva: '' })).error, /IVA/);
  assert.match(TE.normalizar('clientes', cliente({ cuit: '' })).error, /CUIT/);
  assert.match(TE.normalizar('clientes', cliente({ cuit: '30-12345678-0' })).error, /no es válido/);
  assert.match(TE.normalizar('clientes', cliente({ estaciones: [] })).error, /estación/);
  assert.match(TE.normalizar('clientes', cliente({ estaciones: ['marte'] })).error, /no existe/);
  assert.match(TE.normalizar('clientes', cliente({ contacto: '' })).error, /contacto/);
  assert.match(TE.normalizar('clientes', cliente({ cta_cte: '' })).error, /cuenta corriente/);
  assert.match(TE.normalizar('clientes', cliente({ limite_credito: '' })).error, /límite/);
  assert.match(TE.normalizar('clientes', cliente({ plazo_pago: '0' })).error, /plazo/);
  assert.match(TE.normalizar('clientes', cliente({ patentes: 'XX' })).error, /patentes/);
  // sin cuenta corriente no hacen falta límite ni plazo, y quedan en cero
  const sin = TE.normalizar('clientes', cliente({ cta_cte: 'No', limite_credito: '', plazo_pago: '' }));
  assert.equal(sin.datos.limite_credito, 0); assert.equal(sin.datos.plazo_pago, 0);
  // el consumidor final recurrente es el único que puede quedar sin CUIT
  const cf = TE.normalizar('clientes', cliente({ condicion_iva: 'Consumidor final', cuit: '', cta_cte: 'No' }));
  assert.equal(cf.error, undefined); assert.equal(cf.datos.cuit_n, '');
  // las cuatro estaciones se escriben «Grupo»
  assert.equal(TE.normalizar('clientes', cliente({ estaciones: ['olmos', 'shell', 'tolosa', 'ypf'] })).datos.estacion, 'Grupo');
});

test('proveedor: CUIT siempre, rubros y condiciones de pago', () => {
  const ok = TE.normalizar('proveedores', proveedor({ rubros: ['Seguros', 'Lubricantes'], plazo_pago: '45', medio_pago: 'Transferencia' }));
  assert.equal(ok.error, undefined);
  assert.deepEqual(ok.datos.rubros, ['Lubricantes', 'Seguros']);
  assert.equal(ok.datos.rubro, 'Lubricantes · Seguros');
  assert.equal(ok.datos.plazo_pago, 45);
  assert.match(TE.normalizar('proveedores', proveedor({ cuit: '' })).error, /CUIT/);
  assert.match(TE.normalizar('proveedores', proveedor({ condicion_iva: 'Consumidor final' })).error, /IVA/);
  assert.match(TE.normalizar('proveedores', proveedor({ rubros: [] })).error, /rubro/);
  assert.match(TE.normalizar('proveedores', proveedor({ rubros: ['Astronomía'] })).error, /rubro/);
  assert.match(TE.normalizar('proveedores', proveedor({ plazo_pago: '900' })).error, /plazo/);
  assert.match(TE.normalizar('proveedores', proveedor({ medio_pago: 'Trueque' })).error, /medio/);
  assert.equal(TE.normalizar('proveedores', proveedor()).datos.plazo_pago, 0);
  assert.match(TE.normalizar('otra', proveedor()).error, /cliente o un proveedor/);
});

test('datos para transferir: CBU o alias con titular; quién los cambia', () => {
  assert.deepEqual(TE.normalizarBanco({}).banco, { cbu: '', alias: '', titular: '' });
  assert.equal(TE.normalizarBanco({ cbu: CBU, titular: 'Lubricantes del Sur SRL' }).banco.cbu, CBU);
  assert.match(TE.normalizarBanco({ cbu: '123', titular: 'X' }).error, /CBU/);
  assert.match(TE.normalizarBanco({ alias: 'no', titular: 'X' }).error, /alias/i);
  assert.match(TE.normalizarBanco({ cbu: CBU }).error, /titular/i);
  assert.deepEqual(TE.PERFILES_BANCO, ['admin', 'gerencia', 'administracion']);
  ['finanzas', 'tesoreria', 'comercial', 'operaciones', 'consulta', 'rrhh', 'contador'].forEach((p) => assert.equal(TE.puedeBanco(p), false, p));
  const prev = { cbu: CBU, alias: '', titular: 'Lubricantes del Sur SRL' };
  assert.equal(TE.tieneBanco(prev), true);
  assert.equal(TE.tieneBanco({ datos_bancarios: 'texto de antes' }), false);
  assert.equal(TE.cambiaBanco(prev, { cbu: CBU, alias: '', titular: 'Lubricantes del Sur SRL' }), false);
  assert.equal(TE.cambiaBanco(prev, { cbu: '', alias: 'lubri.sur.pagos', titular: 'Lubricantes del Sur SRL' }), true);
  assert.equal(TE.cambiaBanco(null, { cbu: '', alias: '', titular: '' }), false);
});

test('CUIT único en el maestro y aviso por razón social parecida', () => {
  const fichas = [{ id: 'CLI-1', razon_social: 'Transportes Ejemplo S.A.', cuit: `${A.slice(0, 2)}-${A.slice(2, 10)}-${A.slice(10)}` }, { id: 'CLI-2', razon_social: 'Otra Firma SRL', cuit_n: B }, { id: 'CLI-3', razon_social: 'Sin Cuit' }];
  assert.equal(TE.conCuit(fichas, A).id, 'CLI-1'); // una ficha vieja, con el CUIT escrito con guiones, también cuenta
  assert.equal(TE.conCuit(fichas, B).id, 'CLI-2');
  assert.equal(TE.conCuit(fichas, A, 'CLI-1'), null); // la propia ficha no se cuenta al editarla
  assert.equal(TE.conCuit(fichas, C), null);
  assert.equal(TE.conCuit(fichas, ''), null);
  assert.deepEqual(TE.parecidos(fichas, 'TRANSPORTES EJEMPLO SA').map((r) => r.id), ['CLI-1']);
  assert.deepEqual(TE.parecidos(fichas, 'Transportes Ejemplo SA', 'CLI-1'), []);
});

test('estaciones de una ficha: lista nueva, texto de antes y filtro «opera en alguna de las elegidas»', () => {
  assert.deepEqual(TE.estacionesDe({ estaciones: ['ypf', 'shell'] }), ['shell', 'ypf']);
  assert.deepEqual(TE.estacionesDe({ estacion: 'Tolosa' }), ['tolosa']);
  assert.equal(TE.estacionesDe({ estacion: 'Grupo' }).length, 4);
  assert.equal(TE.estacionesDe({}).length, 4);
  assert.equal(TE.operaEn({ estaciones: ['shell', 'ypf'] }, ''), true);
  assert.equal(TE.operaEn({ estaciones: ['shell', 'ypf'] }, 'Shell'), true);
  assert.equal(TE.operaEn({ estaciones: ['shell', 'ypf'] }, 'Tolosa'), false);
  assert.equal(TE.operaEn({ estacion: 'Olmos' }, 'Tolosa,Olmos'), true);
  assert.equal(TE.activo({ estado: 'Inactivo' }), false);
  assert.equal(TE.activo({}), true);
  assert.equal(TE.completa('clientes', TE.normalizar('clientes', cliente()).datos), true);
  assert.equal(TE.completa('clientes', { razon_social: 'Vieja', cuit: A, estacion: 'Shell' }), false);
  assert.equal(TE.completa('proveedores', TE.normalizar('proveedores', proveedor()).datos), true);
});

test('cruce contra el maestro: por código, por CUIT, por razón social, o sin vincular; ningún texto se toca', () => {
  const prov = [{ id: 'PRV-1', razon_social: 'Lubricantes del Sur S.R.L.', cuit_n: B }, { id: 'PRV-2', razon_social: 'Seguros La Plata SA', cuit_n: C }, { id: 'PRV-3', razon_social: 'Dos Iguales SA' }, { id: 'PRV-4', razon_social: 'Dos Iguales S.A.' }];
  assert.equal(TE.cruzar('ordenes_compra', { proveedor: 'cualquier texto', tercero_id: 'PRV-2' }, prov).como, 'vinculado');
  const porCuit = TE.cruzar('ordenes_compra', { proveedor: 'Lubri Sur', cuit: `${B.slice(0, 2)}-${B.slice(2, 10)}-${B.slice(10)}` }, prov);
  assert.equal(porCuit.como, 'cuit'); assert.equal(porCuit.ficha.id, 'PRV-1');
  const porNombre = TE.cruzar('seguros', { compania: 'SEGUROS LA PLATA S.A.' }, prov);
  assert.equal(porNombre.como, 'nombre'); assert.equal(porNombre.ficha.id, 'PRV-2');
  assert.equal(TE.cruzar('egresos', { beneficiario: 'Municipalidad' }, prov).como, 'sin');
  assert.equal(TE.cruzar('egresos', { beneficiario: 'Dos Iguales SA' }, prov).como, 'sin'); // dos fichas con el mismo nombre: no se propone ninguna
  assert.equal(TE.cruzar('egresos', { beneficiario: '' }, prov).como, 'vacio');
  assert.equal(TE.cruzar('egresos', { beneficiario: 'X', tercero_id: 'PRV-99' }, prov).como, 'sin'); // un código que ya no existe no cuenta
  const datos = {
    ordenes_compra: [{ id: 'OC-1', proveedor: 'Lubri Sur', cuit: B, fecha: '2026-11-03' }, { id: 'OC-2', proveedor: 'Lubricantes del Sur SRL', tercero_id: 'PRV-1' }, { id: 'OC-3', proveedor: 'Anulada SA', estado: 'Anulada' }],
    egresos: [{ id: 'EG-1', beneficiario: 'Municipalidad', fecha: '2026-11-04' }, { id: 'EG-2', beneficiario: '' }, { id: 'EG-3', beneficiario: 'De archivo', origen: 'Archivo' }],
    seguros: [{ id: 'SEG-1', compania: 'Seguros La Plata SA', vigencia_desde: '2026-01-01' }],
  };
  const copia = JSON.stringify(datos);
  const pend = TE.pendientes(datos, prov);
  assert.deepEqual(pend.map((x) => [x.id, x.como, x.ficha ? x.ficha.id : null]), [['OC-1', 'cuit', 'PRV-1'], ['EG-1', 'sin', null], ['SEG-1', 'nombre', 'PRV-2']]);
  assert.equal(pend[0].texto, 'Lubri Sur'); assert.equal(pend[2].fecha, '2026-01-01');
  assert.equal(JSON.stringify(datos), copia); // el cruce no modifica ningún registro
});

test('importación desde Excel: un CUIT que ya está no se carga como una ficha nueva', () => {
  const hay = [{ id: 'PRV-1', razon_social: 'Lubricantes del Sur SRL', cuit: `${B.slice(0, 2)}-${B.slice(2, 10)}-${B.slice(10)}`, estacion: 'Shell' }];
  const filas = [
    { razon_social: 'LUBRI SUR (otro nombre)', cuit: B }, // mismo CUIT, otra estación y otro nombre: no es un alta
    { razon_social: 'Nuevo Proveedor SA', cuit: C },
    { razon_social: 'Nuevo Proveedor (repetido en el Excel)', cuit: C },
  ];
  const r = repartirTerceros(hay, filas, 'Tolosa');
  assert.equal(r.nuevos.length, 1);
  assert.equal(r.nuevos[0].razon_social, 'Nuevo Proveedor SA');
});

test('venta a cuenta: el límite de crédito y las patentes autorizadas avisan con los números; sin dato cargado no avisan', () => {
  const cli = { limite_credito: 1000000, patentes: ['AB123CD', 'ABC123'] };
  assert.equal(TE.creditoSuperado(cli, 600000, 400000), null, 'justo en el límite no avisa');
  assert.deepEqual(TE.creditoSuperado(cli, 600000, 400000.01), { saldo: 600000, venta: 400000.01, limite: 1000000 });
  assert.deepEqual(TE.creditoSuperado(cli, 0, 1500000), { saldo: 0, venta: 1500000, limite: 1000000 }, 'una sola venta mayor al límite');
  assert.equal(TE.creditoSuperado({ limite_credito: 0 }, 5000000, 1), null, 'sin límite cargado no hay control');
  assert.equal(TE.creditoSuperado({}, 5000000, 1), null);
  assert.equal(TE.creditoSuperado(null, 1, 1), null);
  assert.equal(TE.creditoSuperado(cli, -200000, 1100000), null, 'un saldo a favor del cliente le da margen');
  assert.equal(TE.patenteAutorizada(cli, 'ab 123 cd'), true, 'se compara sin espacios ni mayúsculas');
  assert.equal(TE.patenteAutorizada(cli, 'ABC123'), true);
  assert.equal(TE.patenteAutorizada(cli, 'AD999ZZ'), false);
  assert.equal(TE.patenteAutorizada(cli, ''), true, 'sin patente en la venta no hay nada que avisar');
  assert.equal(TE.patenteAutorizada({ patentes: [] }, 'AD999ZZ'), true, 'sin patentes cargadas en la ficha no hay control');
  assert.equal(TE.patenteAutorizada({}, 'AD999ZZ'), true);
});

test('datos para transferir: cambiar la razón social o el CUIT de la ficha es cambiar a quién nombra', () => {
  const prev = { razon_social: 'Lubri Sur S.A.', cuit: '30-71234567-1', alias: 'LUBRI.SUR' };
  assert.equal(TE.cambiaIdentidad(prev, { razon_social: 'LUBRI SUR SA', cuit_n: '30712345671' }), false, 'mayúsculas, acentos y la sigla societaria no cuentan');
  assert.equal(TE.cambiaIdentidad({ ...prev, cuit_n: '30712345671' }, { razon_social: 'Lubri Sur S.A.', cuit: '30-71234567-1' }), false);
  assert.equal(TE.cambiaIdentidad(prev, { razon_social: 'Otra Empresa SRL', cuit_n: '30712345671' }), true, 'otra razón social');
  assert.equal(TE.cambiaIdentidad(prev, { razon_social: 'Lubri Sur S.A.', cuit_n: '30555111224' }), true, 'otro CUIT');
  assert.equal(TE.cambiaIdentidad(prev, { razon_social: 'Lubri Sur S.A.', cuit_n: '' }), true, 'quitarle el CUIT también');
  assert.equal(TE.cambiaIdentidad(null, { razon_social: 'Nueva SA', cuit_n: '30712345671' }), false, 'un alta no cambia nada');
});
