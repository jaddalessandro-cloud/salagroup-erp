import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import { validarClave, claveProvisoria, errorUsuario, normalizarUsuario } from '../lib/reglas.js';
import { recorrerCarpeta, partirFilas } from '../lib/drive.js';

test('política de contraseñas', () => {
  assert.match(validarClave('corta1', 'hernan', 'Hernán'), /10 caracteres/);
  assert.match(validarClave('soloLetrasLargas', 'hernan', 'Hernán'), /letras y números/);
  assert.match(validarClave('hernan2026abc', 'hernan', 'Hernán'), /usuario/);
  assert.match(validarClave('xxHERNAN2026', 'hrn', 'Hernán'), /nombre/);
  assert.equal(validarClave('Estaciones2026ok', 'hernan', 'Hernán'), null);
});
test('contraseña provisoria', () => {
  const vistas = new Set();
  for (let i = 0; i < 200; i++) { const c = claveProvisoria(randomInt); assert.equal(c.length, 14); assert.equal(validarClave(c), null); vistas.add(c); }
  assert.equal(vistas.size, 200);
});
test('nombres de usuario', () => {
  assert.equal(errorUsuario(normalizarUsuario(' Hernan ')), null);
  assert.ok(errorUsuario('ab'));
  assert.ok(errorUsuario('hernán'));
  assert.ok(errorUsuario('a b c'));
});
test('Drive: recorre subcarpetas y no repite', async () => {
  const arbol = { R: [{ id: 'A', name: 'BANCOS', mimeType: 'application/vnd.google-apps.folder' }, { id: 'f1', name: 'x.pdf', mimeType: 'application/pdf', modifiedTime: '2026-01-01' }],
    A: [{ id: 'f2', name: 'y.xlsx', mimeType: 'application/vnd.ms-excel', modifiedTime: '2026-02-01', size: '10' }, { id: 'A', name: 'ciclo', mimeType: 'application/vnd.google-apps.folder' }] };
  const drive = { files: { get: async () => ({ data: { id: 'R' } }), list: async ({ q }) => ({ data: { files: arbol[q.match(/'(\w+)'/)[1]] || [] } }) } };
  const { carpetas, archivos } = await recorrerCarpeta(drive, 'R');
  assert.deepEqual(carpetas.map((c) => [c.id, c.carpeta_id]), [['A', 'R']]);
  assert.deepEqual(archivos.map((a) => a.id), ['f2', 'f1']);
  assert.equal(archivos[0].tamano, 10);
});
test('partición de filas grandes', () => {
  const filas = Array.from({ length: 5000 }, (_, i) => ({ id: i, nombre: 'x'.repeat(300) }));
  const partes = partirFilas(filas);
  assert.ok(partes.length > 1);
  assert.equal(partes.flat().length, 5000);
});
test('Drive: avisa si la carpeta no está compartida', async () => {
  const drive = { files: { get: async () => { const e = new Error('nf'); e.code = 404; throw e; }, list: async () => ({ data: { files: [] } }) } };
  await assert.rejects(recorrerCarpeta(drive, 'R'), (e) => e.code === 404 && /no está compartida/.test(e.message));
});
test('planilla PLANES DE PAGO (datos de ejemplo)', async () => {
  const { default: ExcelJS } = await import('exceljs');
  const { leerPlanesDePago } = await import('../lib/planillas.js');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('DSB');
  ws.addRow(['PLANES VIGENTES']);
  ws.addRow(['NRO PLAN', 'CANTIDAD DE CUOTAS', 'FECHA DE DEBITO', new Date('2026-11-26'), 'CUOTAS PENDIENTES', 'IMPORTE CUOTA', 'OBLIGACIONES', 'CBU']);
  ws.addRow(['X000001', 8, new Date('2026-11-26T00:00:00Z'), 3, 5, 1000.5, 'IVA prueba', 'MACRO']);
  ws.addRow(['X000002', 8, new Date('2026-04-16T00:00:00Z'), 4, 4, 2000, 'Seg. Social prueba', 'MACRO', 'CADUCO', 'REGULARIZAR']);
  ws.addRow(['X000003', 8, new Date('2026-12-16T00:00:00Z'), 8, null, 300, null, null]);
  ws.addRow(['X000001', 'SI O SI', new Date('2026-12-12T00:00:00Z'), null, null, 999]);
  ws.addRow(['ARBA PLANES DE PAGO']);
  ws.addRow([1234, 21, new Date('2026-12-10T00:00:00Z'), 3, 18, 50, 'IIBB prueba', 'DEBITO MACRO']);
  wb.addWorksheet('OTRA').addRow(['X9', 1, null, 1, 0, 1]);
  const r = await leerPlanesDePago(await wb.xlsx.writeBuffer());
  assert.equal(r.length, 5);
  assert.deepEqual(r.map((x) => [x.tipo, x.plan, x.organismo, x.estado, x.cuotas_pendientes]), [
    ['Plan', 'X000001', 'ARCA', 'Vigente', 5], ['Plan', 'X000002', 'ARCA', 'Caduco', 4], ['Plan', 'X000003', 'ARCA', 'Vigente', 0],
    ['Pago SI O SI', 'X000001', 'ARCA', 'Vigente', null], ['Plan', '1234', 'ARBA', 'Vigente', 18]]);
  assert.equal(r[0].empresa, 'Shell (DSB)'); assert.equal(r[0].fecha_debito, '2026-11-26'); assert.equal(r[0].banco_debito, 'Macro');
  assert.equal(r[1].nota, 'CADUCO REGULARIZAR');
});
test('planilla Situación (datos de ejemplo)', async () => {
  const { default: ExcelJS } = await import('exceljs');
  const { leerSituacion } = await import('../lib/planillas.js');
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Bancos Shell');
  ws.addRow(['SHELL', 'Empresa de prueba']);
  ws.addRow(['Banco Uno', null, null, null, null, null, null, 'Banco Dos']);
  ws.addRow(['Línea', 'Calificación', 'Saldo', 'Disponible', 'TNA', 'TEA', null, 'Línea', 'Calificación', 'Saldo']);
  ws.addRow(['ACC', 100, 50, 50, null, null, null, 'ACC', null, null]);
  ws.addRow(['VN', null, 0, 0, null, null, null, 'Valores Negociados', 300, 200]);
  ws.addRow(['Total', 100, null, null, null, null, null, 'Total', 300]);
  ws.addRow(['Préstamos', 'N°cuota/Plazo', 'Monto', 'Cuota', 'Saldo', 'Tasa', null, 'Préstamos', 'N°cuota/Plazo', 'Monto', 'Cuota', 'Saldo', 'Tasa']);
  ws.addRow(['Pmo Amort', '3 de 12', 1200, 100, 900, 0.4, null, 'Pmo C/T', new Date('2026-12-04T00:00:00Z'), 500, null, 900, 0.4]);
  ws.addRow(['Total', null, 1200, null, null, null, null, 'Total', null, 500]);
  ws.addRow(['Total Calificación', null, 1300, null, null, null, null, 'Total calificación', null, 800]);
  const r = await leerSituacion(await wb.xlsx.writeBuffer());
  assert.deepEqual(r.map((x) => [x.banco, x.tipo, x.linea]), [['Banco Uno', 'Línea', 'ACC'], ['Banco Uno', 'Préstamo', 'Pmo Amort'], ['Banco Dos', 'Línea', 'Valores Negociados'], ['Banco Dos', 'Préstamo', 'Pmo C/T']]);
  assert.equal(r[1].plazo, '3 de 12'); assert.equal(r[3].vencimiento, '2026-12-04'); assert.match(r[3].nota, /duplicado/);
});
test('planilla de cheques (datos de ejemplo)', async () => {
  const { default: ExcelJS } = await import('exceljs');
  const { leerCheques } = await import('../lib/planillas.js');
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Base_Cheques');
  ws.addRow(['Base']); ws.addRow(['nota']);
  ws.addRow(['ID', 'Fila', 'Empresa emisora', 'Fecha de emisión', 'Nº de cheque', 'Banco emisor', 'Cuenta', 'Beneficiario', 'CUIT', 'Importe ($)', 'Fecha de pago / vencimiento', 'Tipo de cheque', 'Concepto', 'Sector', 'Estado registrado', 'Fecha débito efectivo', 'Rel', 'Observaciones']);
  ws.addRow(['CH-1', 1, 'DSB', null, '123', 'Banco Uno', null, 'Proveedor SA', null, 1000, new Date('2026-11-28T00:00:00Z'), null, null, null, 'Emitido', null, null, '[Diagnóstico] Sin CUIT']);
  ws.addRow(['CH-2', 2, 'CM', null, null, 'Banco Dos', null, null, null, 500, new Date('2026-11-30T00:00:00Z'), null, null, null, 'Rechazado']);
  ws.addRow([null, null, null]);
  const r = await leerCheques(await wb.xlsx.writeBuffer());
  assert.equal(r.length, 2);
  assert.equal(r[0].empresa, 'Shell (DSB)'); assert.equal(r[0].fecha_debito, '2026-11-30'); assert.equal(r[0].observaciones, 'Sin CUIT');
  assert.equal(r[1].empresa, 'YPF (Comb. Magdalena)'); assert.equal(r[1].beneficiario, '(sin dato)'); assert.equal(r[1].estado, 'Rechazado');
});
test('lectura de comprobantes: pedido y respuesta', async () => {
  const { leerComprobante, ESQUEMA } = await import('../lib/lectura.js');
  let pedido;
  const datos = Object.fromEntries(ESQUEMA.required.map((k) => [k, null]));
  Object.assign(datos, { tipo_documento: 'factura', comprobante: 'Factura A', total: 121000, neto_gravado: 100000, iva: 21000 });
  const cliente = { beta: { messages: { create: async (p) => { pedido = p; return { stop_reason: 'end_turn', model: 'claude-opus-5-5', usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'text', text: JSON.stringify(datos) }] }; } } } };
  const r = await leerComprobante({ cliente, via: 'api', datos: 'AAAA', tipo: 'image/png', destino: 'facturas' });
  assert.equal(r.datos.total, 121000);
  assert.equal(pedido.model, 'claude-opus-5-5');
  assert.equal(pedido.output_config.format.type, 'json_schema');
  assert.equal(pedido.messages[0].content[0].type, 'image');
  const pdf = await leerComprobante({ cliente, via: 'api', datos: 'AAAA', tipo: 'application/pdf', destino: 'egresos' });
  assert.ok(pdf); assert.equal(pedido.messages[0].content[0].type, 'document');
  const rechazo = { beta: { messages: { create: async () => ({ stop_reason: 'refusal', content: [], usage: {} }) } } };
  await assert.rejects(leerComprobante({ cliente: rechazo, via: 'api', datos: 'A', tipo: 'image/png' }), (e) => e.code === 'rechazo');
});
test('lectura de comprobantes por Vertex AI', async () => {
  const { leerComprobante, ESQUEMA } = await import('../lib/lectura.js');
  const datos = Object.fromEntries(ESQUEMA.required.map((k) => [k, null])); datos.tipo_documento = 'cheque'; datos.total = 500;
  let pedido;
  const cliente = { messages: { create: async (p) => { pedido = p; return { stop_reason: 'end_turn', model: 'claude-opus-5-5', usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify(datos) }] }; } } };
  const r = await leerComprobante({ cliente, via: 'vertex', datos: 'A', tipo: 'image/jpeg', destino: 'cheques_reg' });
  assert.equal(r.datos.total, 500); assert.equal(pedido.fallbacks, undefined); assert.equal(pedido.betas, undefined);
});
test('lectura por Vertex AI: sin cupo en el modelo principal prueba los otros', async () => {
  const { leerComprobante, MODELOS_VERTEX, REGIONES_VERTEX } = await import('../lib/lectura.js');
  const pedidos = [];
  const crear = ({ region }) => ({ messages: { create: async (p) => {
    pedidos.push(`${p.model}@${region}`);
    if (p.model !== MODELOS_VERTEX[1]) throw Object.assign(new Error('Quota exceeded for aiplatform base model'), { status: 429 });
    return { stop_reason: 'end_turn', model: p.model, content: [{ type: 'text', text: '{"tipo_documento":"factura"}' }], usage: { input_tokens: 1, output_tokens: 1 } };
  } } });
  const r = await leerComprobante({ via: 'vertex', crear, proyecto: 'demo', datos: 'A', tipo: 'image/png', destino: 'auto' });
  assert.equal(r.uso.modelo, MODELOS_VERTEX[1]);
  assert.equal(pedidos.length, REGIONES_VERTEX.length + 1); // todas las regiones del principal y la primera del segundo
  // si ninguno tiene cupo, el error que llega es el del modelo principal
  const nada = () => ({ messages: { create: async (p) => { throw Object.assign(new Error(`Quota exceeded for aiplatform base model ${p.model}`), { status: 429 }); } } });
  await assert.rejects(leerComprobante({ via: 'vertex', crear: nada, proyecto: 'demo', datos: 'A', tipo: 'image/png' }), (e) => e.message.includes(MODELOS_VERTEX[0]));
  // un error que no es de cupo corta enseguida
  let n = 0; const roto = () => ({ messages: { create: async () => { n += 1; throw Object.assign(new Error('bad request'), { status: 400 }); } } });
  await assert.rejects(leerComprobante({ via: 'vertex', crear: roto, proyecto: 'demo', datos: 'A', tipo: 'image/png' })); assert.equal(n, 1);
});
test('lista de clientes en Excel', async () => {
  const { default: ExcelJS } = await import('exceljs');
  const { leerListaTerceros } = await import('../lib/planillas.js');
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Hoja1');
  ['..', 'PEREZ JUAN', 'JUAN PEREZ', 'Gómez Ana', '  ', 'TRANSPORTES SUR'].forEach((x) => ws.addRow([x]));
  const r = await leerListaTerceros(await wb.xlsx.writeBuffer());
  assert.deepEqual(r.map((x) => x.razon_social), ['PEREZ JUAN', 'Gómez Ana', 'TRANSPORTES SUR']);
  const wb2 = new ExcelJS.Workbook(); const w2 = wb2.addWorksheet('Clientes');
  w2.addRow(['Cliente', 'CUIT', 'Teléfono']); w2.addRow(['Acme SA', '30-11111111-1', '221 555']);
  const r2 = await leerListaTerceros(await wb2.xlsx.writeBuffer());
  assert.deepEqual(r2, [{ razon_social: 'Acme SA', cuit: '30-11111111-1', telefono: '221 555' }]);
});

test('nombres iguales aunque cambie el orden o los puntos de la sociedad', async () => {
  const { claveNombre } = await import('../lib/planillas.js');
  assert.equal(claveNombre('Barragán Abel'), claveNombre('ABEL BARRAGAN'));
  assert.equal(claveNombre('ACME S.A.'), claveNombre('Acme SA'));
  assert.equal(claveNombre('Transportes Sur S. R. L.'), claveNombre('TRANSPORTES SUR SRL'));
  assert.equal(claveNombre('Campo S.A.S.'), claveNombre('Campo SAS'));
  assert.notEqual(claveNombre('Acme SA'), claveNombre('Acme SRL'));
  assert.notEqual(claveNombre('S. Alvarez'), claveNombre('Alvarez SA'));
});

test('carga desde Excel: completa los datos de contacto vacíos sin pisar los cargados', async () => {
  const { repartirTerceros } = await import('../lib/planillas.js');
  const existentes = [
    { id: 'CLI-SHELL-001', razon_social: 'PEREZ JUAN', estacion: 'Shell', telefono: '', email: 'jp@correo.com' },
    { id: 'CLI-SHELL-002', razon_social: 'Acme SA', estacion: 'Shell', telefono: '221 555-0000', cuit: '30111111111' },
    { id: 'CLI-YPF-001', razon_social: 'Gómez Ana', estacion: 'YPF' },
    { id: 'CLI-SHELL-003', razon_social: 'Sin Datos SRL', estacion: 'Shell' },
  ];
  const lista = [
    { razon_social: 'Juan Pérez', telefono: '221 400', email: 'otro@correo.com' },
    { razon_social: 'ACME S.A.', telefono: '(221) 555 0000', cuit: '30-11111111-1', domicilio: 'Calle 1' },
    { razon_social: 'Gómez Ana', telefono: '221 777' },
    { razon_social: 'Sin Datos SRL' },
    { razon_social: 'Nuevo Cliente', telefono: '221 999' },
  ];
  const r = repartirTerceros(existentes, lista, 'Shell');
  // Gómez Ana es de YPF: para Shell es un alta, igual que antes
  assert.deepEqual(r.nuevos.map((x) => x.razon_social), ['Gómez Ana', 'Nuevo Cliente']);
  assert.deepEqual(r.cambios, [
    { id: 'CLI-SHELL-001', datos: { telefono: '221 400' } },
    { id: 'CLI-SHELL-002', datos: { domicilio: 'Calle 1' } },
  ]);
  assert.equal(r.distintos, 1); // el correo de Pérez difiere; el teléfono y el CUIT de Acme son el mismo dato escrito distinto
  // cargando como Grupo se completan los de todas las estaciones y no hay altas repetidas
  const g = repartirTerceros(existentes, lista, 'Grupo');
  assert.deepEqual(g.nuevos.map((x) => x.razon_social), ['Nuevo Cliente']);
  assert.deepEqual(g.cambios.map((c) => c.id), ['CLI-SHELL-001', 'CLI-SHELL-002', 'CLI-YPF-001']);
});
