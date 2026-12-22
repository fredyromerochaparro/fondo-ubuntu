// node pruebas/prueba.js — recorre la API con un fondo inventado.
const assert = require('assert'), {crear} = require('./emulador.js'), {leerExtracto} = require('../apps-script/Extracto.gs');
const E = crear({callado: true}); E.cargar(require('./datos_ficticios.js'));
const bien = (r, m) => { assert(r.ok, (m || '') + ' ' + r.error); return r.datos; }, mal = (r, re) => { assert(!r.ok && re.test(r.error), 'se esperaba un error: ' + JSON.stringify(r).slice(0, 200)); };
const entrar = (id, cel) => { const pin = E.ctx.asignarPin_(id, 'prueba'), t = bien(E.api('entrar', {celular: cel, pin})).token; mal(E.api('documentos', {}, t), /crea tu PIN/); bien(E.api('cambiarPin', {nuevo: '481062'}, t)); return t; };

// Contabilidad: lo que hay más lo prestado es igual al capital de los asociados.
const r = E.ctx.recalcular(); assert.strictEqual(r.descuadre, 0);
const ana = entrar('ANA', '3000000001'), beto = entrar('BETO', '+57 300 000 0002'), hoy = bien(E.api('estado', {}, ana)).hoy;
// Permisos
mal(E.api('entrar', {celular: '3000000002', pin: '000000'}), /no son correctos/); mal(E.api('entrar', {celular: '3999999999', pin: '000000'}), /no son correctos/);
['registrar', 'verificar', 'crearPrestamo', 'extractoLeer', 'asignarPin', 'editarMovimiento'].forEach(a => mal(E.api(a, {}, beto), /permiso/));
assert(!bien(E.api('estado', {}, beto)).adm); mal(E.api('estado', {}, 'ANA.' + '0'.repeat(64)), /sesión/);
// Reporte, repetición del envío y verificación
E.ocr.texto = 'Transferencia\nReferencia: ABC12345\n$ 104.000\nPara Ana Prueba\n@PRUEBA123';
const arch = bien(E.api('subirComprobante', {archivo: Buffer.from('x').toString('base64'), mime: 'image/png'}, beto)); assert.strictEqual(arch.lectura.valor, 104000); assert(arch.lectura.destinoOk);
const envio = {accion: 'reportarPago', token: beto, idem: 'envio-0001', datos: {fecha: hoy, comprobante: arch.id, referencia: 'ABC12345', lineas: [{tipo: 'CUOTA PRÉSTAMO', prestamo: 1, valor: 104000}]}}, post = o => JSON.parse(E.ctx.doPost({postData: {contents: JSON.stringify(o)}}).t);
const a1 = bien(post(envio)), a2 = bien(post(envio)); assert.deepStrictEqual(a1, a2);
bien(E.api('verificar', {ids: a1.ids, decision: 'VERIFICADO'}, ana)); assert.strictEqual(bien(E.api('estado', {}, beto)).prestamos[0].cuotasPagadas, 2);
mal(E.api('reportarPago', {fecha: hoy, comprobante: arch.id, lineas: [{tipo: 'GASTO DEL FONDO', valor: 1}]}, beto), /No puedes/);
// Extracto: una línea se cruza sola, otra se clasifica y al final cuadra
const [y, m, d] = hoy.split('-'), MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'][m - 1], F = `${d} ${MES} ${y}`;
const ocr = `Número de cuenta:\n123456789\nDetalles de movimientos Del ${+d} ${MES} - ${+d} ${MES} (1 días)\nSaldo anterior\n$500,000.00\n+$154,000.00\n$0.00\n-$20,000.00\n$0.00\n$634,000.00\n${F}\nDepósito desde llave\n+$104,000.00\n${F}\nEnvío a otra llave\n${F}\nDepósito desde llave\n+$50,000.00\n-$20,000.00`;
const x = leerExtracto(ocr); assert(x.cuadra); assert.deepStrictEqual(x.lineas.map(l => l.valor), [104000, -20000, 50000]);
E.ocr.texto = ocr; const ext = bien(E.api('extractoLeer', {archivo: Buffer.from('x').toString('base64'), mime: 'application/pdf'}, ana)), g = bien(E.api('extractoGuardar', ext, ana)); assert.strictEqual(g.nuevas, 3); assert.strictEqual(g.cruzadas, 1); assert.strictEqual(g.porClasificar, 2);
assert.strictEqual(bien(E.api('extractoGuardar', ext, ana)).nuevas, 0);
const L = bien(E.api('estado', {}, ana)).adm.banco; bien(E.api('bancoClasificar', {linea: L.find(l => l.valor < 0).id, movimientos: [{tipo: 'GASTO DEL FONDO', valor: 20000, concepto: 'x'}]}, ana)); bien(E.api('bancoClasificar', {linea: L.find(l => l.valor > 0).id, movimientos: [{tipo: 'AHORRO', asociadoId: 'BETO', valor: 50000, periodo: hoy.slice(0, 7)}]}, ana));
// Préstamo nuevo
const p = bien(E.api('crearPrestamo', {asociadoId: 'CARO', fecha: hoy, monto: 200000, cuotas: 2, tipo: 'INTERESES', desembolso: {valor: 200000}}, ana)); assert.deepStrictEqual(p.plan.map(c => c.capital + c.interes), [4000, 204000]);
const fin = bien(E.api('estado', {}, ana)); assert.strictEqual(fin.adm.resumen.descuadre, 0); assert.strictEqual(fin.adm.banco.length, 0);
console.log('Todo bien: contabilidad, permisos, pagos, extracto y préstamos.');
