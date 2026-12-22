/**
 * DATOS — lectura y escritura de las hojas del Sistema Contable.
 * --------------------------------------------------------------
 * Las hojas de ENTRADA son la fuente de verdad: las llenan la app, el menú o el tesorero a mano.
 * Las hojas de SALIDA las genera el motor y no se editan.
 */

var ZONA = 'America/Bogota';

var HOJAS = {
  MOVIMIENTOS: {cols: ['ID', 'FECHA', 'TIPO', 'ASOCIADO', 'VALOR', 'PRÉSTAMO', 'PERIODO', 'CONCEPTO', 'REFERENCIA', 'COMPROBANTE',
    'ORIGEN', 'ESTADO', 'CAUSAL MULTA', 'EVENTO', 'NOTA', 'BANCO', 'FECHA DEL BANCO', 'REGISTRÓ', 'REGISTRADO EL'],
    anchos: [70, 90, 170, 100, 110, 85, 85, 260, 140, 170, 150, 115, 150, 170, 330, 110, 100, 120, 130]},
  PRESTAMOS: {cols: ['No.', 'ASOCIADO', 'FECHA', 'MONTO', 'TASA MENSUAL', 'TIPO', 'CUOTAS', 'ESTADO MANUAL', 'DESTINO / BENEFICIARIO', 'PLAN (PDF)', 'NOTA'],
    anchos: [55, 100, 90, 115, 80, 170, 70, 110, 220, 220, 330]},
  PLAN_CUOTAS: {cols: ['PRÉSTAMO', 'CUOTA', 'VENCE', 'CAPITAL', 'INTERÉS'], anchos: [85, 70, 95, 120, 110]},
  BANCO: {cols: ['LÍNEA', 'FECHA', 'CLASE', 'VALOR', 'ESTADO', 'NOTA', 'EXTRACTO', 'MOVIMIENTOS'],
    anchos: [85, 90, 190, 120, 120, 360, 220, 200]},
  CONCILIACION: {cols: ['FECHA', 'SALDO EN BANCO', 'FUENTE', 'NOTA', 'SALDO SEGÚN SISTEMA', 'DIFERENCIA'], anchos: [90, 130, 260, 300, 150, 110]},
  ASOCIADOS: {cols: ['ID', 'NOMBRE', 'CUPOS INICIALES', 'INGRESO', 'RETIRO', 'ESTADO', 'ROL', 'ALIAS', 'DOCUMENTO', 'CELULAR', 'BANCO', 'CUENTA',
    'PAGA ADMINISTRACIÓN', 'ACCESO A LA APP', 'ÚLTIMO INGRESO'], anchos: [90, 270, 80, 90, 90, 80, 140, 110, 110, 110, 130, 130, 120, 160, 130]},
  CAMBIOS_CUPOS: {cols: ['ASOCIADO', 'DESDE (AAAA-MM)', 'CUPOS', 'NOTA'], anchos: [110, 130, 80, 380]},
  CUPO_VALOR: {cols: ['DESDE (AAAA-MM)', 'VALOR DEL CUPO', 'PAGO POR ADMINISTRAR (POR CUPO)', 'NOTA'], anchos: [130, 130, 190, 420]},
  MULTAS_AJUSTES: {cols: ['ID', 'ACCIÓN', 'ASOCIADO', 'PERIODO', 'CAUSAL', 'FECHA', 'VALOR', 'MULTA ID', 'NOTA', 'APROBADO POR'],
    anchos: [120, 100, 100, 85, 210, 90, 100, 170, 300, 200]},
  SOLICITUDES: {cols: ['ID', 'FECHA', 'ASOCIADO', 'TIPO', 'MONTO', 'CUOTAS', 'MODALIDAD', 'DESTINO', 'ESTADO', 'RESPUESTA', 'PRÉSTAMO No.', 'ACTUALIZADO'],
    anchos: [120, 90, 100, 100, 110, 70, 170, 240, 110, 240, 100, 130]},
  CONFIG: {cols: ['CLAVE', 'VALOR', 'DESCRIPCIÓN'], anchos: [230, 330, 560]},
  BITACORA: {cols: ['FECHA', 'QUIÉN', 'ACCIÓN', 'DETALLE'], anchos: [130, 130, 220, 620]}
};
var SALIDAS = ['PANEL', 'ESTADO_ASOCIADOS', 'ESTADO_PRESTAMOS', 'CUOTAS', 'AHORROS', 'MULTAS', 'FLUJO_CAJA', 'REVISION'];
var ORDEN_HOJAS = ['PANEL', 'REVISION', 'ESTADO_ASOCIADOS', 'ESTADO_PRESTAMOS', 'AHORROS', 'CUOTAS', 'MULTAS', 'FLUJO_CAJA',
  'MOVIMIENTOS', 'BANCO', 'CONCILIACION', 'PRESTAMOS', 'PLAN_CUOTAS', 'SOLICITUDES', 'MULTAS_AJUSTES', 'ASOCIADOS', 'CAMBIOS_CUPOS', 'CUPO_VALOR', 'CONFIG', 'BITACORA', 'MIGRACION'];

function libro_() { return SpreadsheetApp.getActive(); }
function props_() { return PropertiesService.getScriptProperties(); }

function hoja_(clave) {
  var h = libro_().getSheetByName(clave);
  if (!h) throw new Error('No existe la hoja ' + clave + '.');
  return h;
}

/** Número de columna (desde 1) por su encabezado: así un cambio de orden en el código no daña las escrituras. */
function col_(clave, nombre) {
  var i = HOJAS[clave].cols.indexOf(nombre);
  if (i < 0) throw new Error('La hoja ' + clave + ' no tiene la columna ' + nombre + '.');
  return i + 1;
}

/** Filas de datos de una hoja de entrada como arreglos (sin encabezado ni filas vacías). */
function filas_(clave) {
  var h = hoja_(clave), n = h.getLastRow();
  if (n < 2) return [];
  return h.getRange(2, 1, n - 1, HOJAS[clave].cols.length).getValues().filter(function (f) {
    return f.some(function (v) { return v !== '' && v !== null; });
  });
}

/** Busca una fila por el valor de su primera columna. Devuelve {fila, datos} o null. */
function filaPorId_(clave, id) {
  var h = hoja_(clave), n = h.getLastRow();
  if (n < 2) return null;
  var ids = h.getRange(2, 1, n - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (txt_(ids[i][0]) === txt_(id) && txt_(id)) return {fila: i + 2, datos: h.getRange(i + 2, 1, 1, HOJAS[clave].cols.length).getValues()[0]};
  }
  return null;
}

function txt_(v) { return v === null || v === undefined ? '' : String(v).trim(); }
function esFecha_(v) { return Object.prototype.toString.call(v) === '[object Date]'; }
function fechaTxt_(v) { return esFecha_(v) ? Utilities.formatDate(v, ZONA, 'yyyy-MM-dd') : txt_(v); }
function periodoTxt_(v) { return esFecha_(v) ? Utilities.formatDate(v, ZONA, 'yyyy-MM') : txt_(v); }
function hoyTxt_() { return Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd'); }
function fechaHoja_(t) {
  var p = String(t || '').split('-');
  return p.length === 3 ? new Date(+p[0], +p[1] - 1, +p[2]) : (t || '');
}
/** Texto escrito por una persona: sin saltos raros, con tope de largo y sin que la hoja lo tome como fórmula. */
function limpiar_(s, max) {
  var t = txt_(s).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').slice(0, max || 300);
  return /^[=+\-@]/.test(t) ? "'" + t : t;
}

// ===================================================================
// LECTURA
// ===================================================================

function leerPares_() { return filas_('CONFIG').map(function (f) { return [txt_(f[0]), f[1]]; }); }
function config_(clave) {
  var c = CacheService.getScriptCache(), v = props_().getProperty('VERSION_DATOS') || '0', g = c.get('cfg-' + v);
  var pares = g ? JSON.parse(g) : leerPares_().map(function (p) { return [p[0], txt_(p[1])]; });
  if (!g) c.put('cfg-' + v, JSON.stringify(pares), 600);
  for (var i = 0; i < pares.length; i++) if (pares[i][0] === clave) return pares[i][1];
  return '';
}

/** Nombre, estado y rol de un asociado (con caché que se invalida con cada cambio). */
function asociado_(id) {
  var c = CacheService.getScriptCache(), k = 'aso-' + (props_().getProperty('VERSION_DATOS') || '0'), g = c.get(k), L = {};
  if (g) L = JSON.parse(g);
  else {
    filas_('ASOCIADOS').forEach(function (f) { L[txt_(f[0])] = {nombre: txt_(f[1]), estado: txt_(f[5]).toUpperCase(), rol: txt_(f[6]).toUpperCase()}; });
    c.put(k, JSON.stringify(L), 1800);
  }
  return Object.prototype.hasOwnProperty.call(L, id) ? L[id] : null;
}

/** Lee todas las hojas de entrada y arma la entrada del motor. */
function leerEntrada(hoy) {
  return {
    config: leerPares_(),
    cupoValor: filas_('CUPO_VALOR').map(function (f) { return {desde: periodoTxt_(f[0]), valor: f[1], admin: f[2]}; }),
    asociados: filas_('ASOCIADOS').map(function (f) {
      return {id: txt_(f[0]), nombre: txt_(f[1]), cupos: f[2], ingreso: fechaTxt_(f[3]), retiro: fechaTxt_(f[4]),
        estado: txt_(f[5]), rol: txt_(f[6]), alias: txt_(f[7]), celular: txt_(f[9]), pagaAdmin: txt_(f[12]), acceso: txt_(f[13]), ultimo: esFecha_(f[14]) ? f[14].toISOString() : ''};
    }),
    cambiosCupos: filas_('CAMBIOS_CUPOS').map(function (f) { return {asociadoId: txt_(f[0]), desde: periodoTxt_(f[1]), cupos: f[2]}; }),
    movimientos: filas_('MOVIMIENTOS').map(function (f) {
      return {id: txt_(f[0]), fecha: fechaTxt_(f[1]), tipo: txt_(f[2]), asociadoId: txt_(f[3]), valor: f[4], prestamo: f[5], periodo: periodoTxt_(f[6]),
        concepto: txt_(f[7]), referencia: txt_(f[8]), comprobante: txt_(f[9]), origen: txt_(f[10]), estado: txt_(f[11]), causal: txt_(f[12]),
        evento: txt_(f[13]), nota: txt_(f[14]), banco: txt_(f[15]), fechaBanco: fechaTxt_(f[16])};
    }),
    prestamos: filas_('PRESTAMOS').map(function (f) {
      return {no: f[0], asociadoId: txt_(f[1]), fecha: fechaTxt_(f[2]), monto: f[3], tasa: f[4], tipo: txt_(f[5]), cuotas: f[6],
        estadoManual: txt_(f[7]), destino: txt_(f[8]), plan: txt_(f[9]), nota: txt_(f[10])};
    }),
    plan: filas_('PLAN_CUOTAS').map(function (f) { return {prestamo: f[0], n: f[1], vence: fechaTxt_(f[2]), capital: f[3], interes: f[4]}; }),
    multasAjustes: filas_('MULTAS_AJUSTES').map(function (f) {
      return {id: txt_(f[0]), accion: txt_(f[1]), asociadoId: txt_(f[2]), periodo: periodoTxt_(f[3]), causal: txt_(f[4]),
        fecha: fechaTxt_(f[5]), valor: f[6], multaId: txt_(f[7]), nota: txt_(f[8]), aprobadoPor: txt_(f[9])};
    }),
    banco: filas_('BANCO').map(function (f) {
      return {id: txt_(f[0]), fecha: fechaTxt_(f[1]), clase: txt_(f[2]), valor: f[3], estado: txt_(f[4]), nota: txt_(f[5]), extracto: txt_(f[6])};
    }),
    conciliacion: filas_('CONCILIACION').map(function (f) { return {fecha: fechaTxt_(f[0]), saldo: f[1], fuente: txt_(f[2]), nota: txt_(f[3])}; }),
    hoy: aDia(hoy || hoyTxt_())
  };
}

/** Estado completo del fondo para la app, con caché que se invalida con cada cambio y cada día. */
function estado_(sinCache) {
  var cache = CacheService.getScriptCache();
  var clave = 'estado-' + (props_().getProperty('VERSION_DATOS') || '0') + '-' + hoyTxt_();
  if (!sinCache) { var g = leerCacheGrande_(cache, clave); if (g) return g; }
  var entrada = leerEntrada();
  var e = resumirParaApp_(calcularTodo(entrada), entrada);
  guardarCacheGrande_(cache, clave, e, 1800);
  return e;
}

/** Marca que los datos cambiaron: invalida la caché de la app y pide regenerar las hojas de salida. */
function marcarCambio_() {
  props_().setProperties({VERSION_DATOS: String(Date.now()), PENDIENTE_RECALCULO: '1'});
}

function guardarCacheGrande_(cache, clave, obj, segundos) {
  try {
    var s = JSON.stringify(obj), trozo = 30000, n = Math.ceil(s.length / trozo), valores = {};
    if (n > 60) return;
    for (var i = 0; i < n; i++) valores[clave + '-' + i] = s.substr(i * trozo, trozo);
    valores[clave + '-n'] = String(n);
    cache.putAll(valores, segundos);
  } catch (e) { /* la caché es opcional */ }
}
function leerCacheGrande_(cache, clave) {
  try {
    var n = +cache.get(clave + '-n');
    if (!n) return null;
    var claves = [];
    for (var i = 0; i < n; i++) claves.push(clave + '-' + i);
    var partes = cache.getAll(claves), s = '';
    for (var j = 0; j < n; j++) { if (!partes[claves[j]]) return null; s += partes[claves[j]]; }
    return JSON.parse(s);
  } catch (e) { return null; }
}

function nombreCorto_(nombre) {
  var w = txt_(nombre).split(/\s+/), t = function (s) { return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : ''; };
  if (w.length >= 4) return t(w[0]) + ' ' + t(w[2]);
  if (w.length === 3) return t(w[0]) + ' ' + t(w[1]);
  return w.map(t).join(' ');
}

/** Estructura compacta que consume la app: fechas como texto y valores redondeados. */
function resumirParaApp_(r, entrada) {
  var T = textoFecha, R = Math.round, extra = {}, planes = {}, corto = {};
  entrada.asociados.forEach(function (a) { extra[a.id] = a; corto[a.id] = nombreCorto_(a.nombre); });
  entrada.prestamos.forEach(function (p) { planes[R(num(p.no))] = {plan: p.plan, destino: p.destino, nota: p.nota}; });
  var notas = {};
  entrada.movimientos.forEach(function (m) { if (m.nota) notas[m.id] = m.nota; });
  var prestamos = r.prestamos.map(function (x) {
    var q = planes[x.p.no] || {};
    return {no: x.p.no, asociadoId: x.p.asociadoId, nombre: corto[x.p.asociadoId] || x.p.asociadoId, fecha: T(x.p.fecha), monto: x.p.monto,
      tipo: x.p.tipo, tasa: x.p.tasa, estado: x.estado, diasMora: x.diasMora, vencido: R(x.valorVencido), capitalPendiente: R(x.capitalPendiente),
      saldo: R(x.saldoTotal), interesesCobrados: R(x.interesesCobrados), desembolsado: R(x.desembolsado || 0), cuotasPagadas: x.cuotasPagadas,
      totalCuotas: x.cuotas.length, destino: q.destino || '', nota: q.nota || '', tienePlan: /[-\w]{25,}/.test(q.plan || ''),
      proxima: x.proxima ? {n: x.proxima.n, vence: T(x.proxima.vence), valor: R(x.proxima.pendiente)} : null,
      cuotas: x.cuotas.map(function (c) {
        return {n: c.n, vence: T(c.vence), capital: R(c.cap), interes: R(c.int), valor: R(c.valor), pagado: R(c.pagado), pendiente: R(c.pendiente),
          estado: c.estado, diasMora: c.diasMora, fechaPago: c.fechaPagoTotal !== null ? T(c.fechaPagoTotal) : ''};
      })};
  });
  var ahorros = {};
  Object.keys(r.ahorros).forEach(function (id) {
    ahorros[id] = r.ahorros[id].periodos.map(function (p) {
      return {periodo: p.periodo, obligacion: R(p.obligacion), pagado: R(p.pagado), estado: p.estado, vence: T(p.vence), diasRetraso: p.diasRetraso,
        admin: R(p.admin || 0), adminPagado: R(p.adminPagado || 0), adminPendiente: R(p.adminPendiente || 0), fechaPago: p.fechaCompleto !== null ? T(p.fechaCompleto) : ''};
    });
  });
  var movimientos = r.movimientos.concat(r.porVerificar).map(function (m) {
    return {id: m.id, fecha: T(m.fecha), tipo: m.tipo, asociadoId: m.asociadoId, valor: m.valor, prestamo: m.prestamo, periodo: m.periodo,
      concepto: m.concepto, referencia: m.referencia, archivo: idArchivo_(m.comprobante), origen: m.origen, estado: m.estado, evento: m.evento,
      nota: notas[m.id] || '', banco: m.banco, sale: m.sentido < 0};
  }).sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : (a.id < b.id ? 1 : -1); });
  var eventos = {};
  r.movimientos.forEach(function (m) {
    if (m.tipo !== 'INGRESO EVENTO' && m.tipo !== 'GASTO EVENTO') return;
    var k = m.evento || 'EVENTO SIN NOMBRE', ev = eventos[k] = eventos[k] || {nombre: k, fecha: T(m.fecha), ingresos: 0, gastos: 0};
    if (m.tipo === 'INGRESO EVENTO') ev.ingresos += m.valor; else ev.gastos += m.valor;
    if (T(m.fecha) > ev.fecha) ev.fecha = T(m.fecha);
  });
  var periodoHoy = periodoDeDia(r.resumen.hoy), sinBolsillo = {};
  return {
    generado: new Date().toISOString(), hoy: T(r.resumen.hoy),
    cfg: {nombre: r.cfg.NOMBRE_FONDO, valorCupo: valorCupo(r.historialCupo, periodoHoy), adminCupo: adminCupo(r.historialCupo, periodoHoy),
      tasa: r.cfg.TASA_INTERES_MENSUAL, diaLimite: r.cfg.DIA_LIMITE_AHORRO, multaPct: r.cfg.MULTA_AHORRO_PCT, reservaPct: r.cfg.FONDO_SOLIDARIDAD_PCT,
      mesesExentos: r.cfg.mesesExentos, maxCupos: r.cfg.MAX_CUPOS_POR_ASOCIADO, multasDesde: r.cfg.multasDesde, tolerancia: r.cfg.TOLERANCIA_REDONDEO},
    resumen: redondearObjeto_(r.resumen), asociados: r.asociados.map(function (a) {
      var x = extra[a.id] || {}, o = redondearObjeto_(a);
      o.corto = corto[a.id]; o.celular = x.celular || ''; o.acceso = x.acceso || ''; o.ultimo = x.ultimo || '';
      return o;
    }),
    prestamos: prestamos, ahorros: ahorros,
    multas: r.multas.map(function (m) {
      return {id: m.id, asociadoId: m.asociadoId, periodo: m.periodo, causal: m.causal, fecha: T(m.fecha), valor: R(m.valor), pagado: R(m.pagado),
        pendiente: R(m.pendiente), estado: m.estado, origen: m.origen, nota: m.nota || m.notaCondonacion || ''};
    }),
    flujo: r.flujo.map(function (f) { return {periodo: f.periodo, ingresos: R(f.ingresos), egresos: R(f.egresos), saldo: R(f.saldo)}; }),
    conciliacion: r.conciliacion.map(function (c) { return {fecha: T(c.fecha), real: c.real, esperado: c.esperado, diferencia: Math.round(c.diferencia * 100) / 100, fuente: c.fuente, nota: c.nota}; }),
    eventos: Object.keys(eventos).map(function (k) { return redondearObjeto_(eventos[k]); }).sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; }),
    banco: r.banco.filter(function (b) { return !b.movs.length && ['TRASLADO', 'IGNORAR'].indexOf(b.estado) < 0; }).map(function (b) {
      return {id: b.id, fecha: T(b.fecha), clase: b.clase, valor: b.valor, nota: b.nota};
    }),
    alertas: r.alertas, movimientos: movimientos
  };
}

function redondearObjeto_(o) {
  var s = {};
  Object.keys(o).forEach(function (k) { s[k] = typeof o[k] === 'number' ? Math.round(o[k]) : (k === 'hoy' || k === 'porTipo' ? undefined : o[k]); });
  if (o.bancoHasta) s.bancoHasta = textoFecha(o.bancoHasta);
  return s;
}
function idArchivo_(v) { var m = txt_(v).match(/(?:\/d\/|id=)([-\w]{25,})/) || txt_(v).match(/^([-\w]{28,})$/); return m ? m[1] : ''; }

// ===================================================================
// ESCRITURA DE LAS HOJAS DE SALIDA
// ===================================================================

var PESOS = '$#,##0;[RED]-$#,##0';
var COLOR = {marca: '#4b1a3f', suave: '#f3edf2', verde: '#d7ecdc', amarillo: '#fdf0c4', naranja: '#fbdcc0', rojo: '#f6cccb', gris: '#ececef', texto: '#2a1a28', tenue: '#7a6b78'};

function colorEstado_(estado) {
  var e = String(estado || '').toUpperCase();
  if (/MORA MAYOR|VENCID|ROJO|^ALTA/.test(e)) return COLOR.rojo;
  if (/EN MORA|NARANJA|PARCIAL|CON RETRASO|TARDE|^MEDIA/.test(e)) return COLOR.naranja;
  if (/POR VENCER|AMARILLO|POR PAGAR|PENDIENTE|^BAJA/.test(e)) return COLOR.amarillo;
  if (/PAGAD|AL DÍA|VERDE|CONDONADA/.test(e)) return COLOR.verde;
  if (/FUTURO|ADELANTO|EXENTO|SIN SALDO|INFO/.test(e)) return COLOR.gris;
  return null;
}

/** Escribe una tabla de salida completa: título, encabezado, datos, formatos y colores por estado. */
function escribirTabla_(nombre, titulo, enc, filas, op) {
  op = op || {};
  var h = libro_().getSheetByName(nombre) || libro_().insertSheet(nombre);
  h.clear();
  var ancho = enc.length, alto = filas.length;
  if (h.getMaxColumns() < ancho) h.insertColumnsAfter(h.getMaxColumns(), ancho - h.getMaxColumns());
  if (h.getMaxRows() < alto + 4) h.insertRowsAfter(h.getMaxRows(), alto + 4 - h.getMaxRows());
  h.getRange(1, 1).setValue(titulo).setFontWeight('bold').setFontSize(14).setFontColor(COLOR.marca);
  h.getRange(2, 1).setValue('Lo genera el sistema (' + Utilities.formatDate(new Date(), ZONA, 'd/MM/yyyy h:mm a') + '). Los cambios se hacen en la app o en las hojas de entrada.')
    .setFontColor(COLOR.tenue).setFontStyle('italic').setFontSize(9);
  h.getRange(4, 1, 1, ancho).setValues([enc]).setFontWeight('bold').setBackground(COLOR.marca).setFontColor('#ffffff').setWrap(true).setVerticalAlignment('middle');
  if (alto) {
    var rango = h.getRange(5, 1, alto, ancho);
    rango.setValues(filas.map(function (f) { return f.map(function (v) { return v === null || v === undefined ? '' : v; }); })).setFontColor(COLOR.texto).setVerticalAlignment('top');
    (op.pesos || []).forEach(function (c) { h.getRange(5, c, alto, 1).setNumberFormat(PESOS); });
    (op.fechas || []).forEach(function (c) { h.getRange(5, c, alto, 1).setNumberFormat('d/MM/yyyy'); });
    if (op.fondos) h.getRange(5, op.fondos.desde, alto, op.fondos.colores[0].length).setBackgrounds(op.fondos.colores).setNumberFormat(PESOS);
    if (op.colEstado) h.getRange(5, op.colEstado, alto, 1).setBackgrounds(filas.map(function (f) { return [colorEstado_(f[op.colEstado - 1])]; })).setFontWeight('bold');
    if (op.ajustar) h.getRange(5, op.ajustar, alto, 1).setWrap(true);
  }
  h.setFrozenRows(4);
  h.setFrozenColumns(op.congelar || 0);
  (op.anchos || []).forEach(function (a, i) { if (a) h.setColumnWidth(i + 1, a); });
  h.setHiddenGridlines(true);
  return h;
}

function escribirPanel_(r) {
  var s = r.resumen, L = [];
  function sec(t) { L.push(['', '', 's']); L.push([t, '', 't']); }
  function fila(t, v, f) { L.push([t, Math.round(v * 100) / 100, f || 'p']); }
  L.push([r.cfg.NOMBRE_FONDO, '', 'h']);
  L.push(['Actualizado el ' + Utilities.formatDate(new Date(), ZONA, 'd/MM/yyyy h:mm a'), '', 'n']);
  sec('Dónde está el dinero');
  fila('En la cuenta, según el sistema', s.caja);
  fila('Prestado (capital por cobrar)', s.cartera);
  if (Math.abs(s.anticipos) > 0.5) fila('Entregado y por devolver al fondo', s.anticipos);
  fila('Total', s.caja + s.cartera + s.anticipos, 'pt');
  sec('De quién es');
  fila('Capital de los asociados (ahorros y utilidades)', s.capitalAsociados);
  if (Math.abs(s.saldosAFavor) > 0.5) fila('Saldos a favor de asociados', s.saldosAFavor);
  fila('Pago por administrar, pendiente de entregar', s.adminPorPagar);
  if (Math.abs(s.porAclararNeto) > 0.5) fila('Partidas por aclarar (neto)', s.porAclararNeto);
  fila('Descuadre (debe ser 0)', s.descuadre, 'd');
  sec('Para prestar');
  fila('Reserva solidaria (' + Math.round(r.cfg.FONDO_SOLIDARIDAD_PCT * 1000) / 10 + ' % del capital)', s.reserva);
  fila('Disponible para prestar', s.disponibleParaPrestar, 'pt');
  sec('Acumulado desde ' + nombrePeriodo(r.cfg.periodoInicio).toLowerCase());
  fila('Ahorros recibidos', s.ahorros); fila('Intereses de préstamos', s.intereses); fila('Multas', s.multas); fila('Eventos (neto)', s.eventosNeto);
  fila('Rendimientos de la cuenta', s.rendimientos);
  if (Math.abs(s.otros) > 0.5) fila('Otros ingresos y ajustes', s.otros);
  fila('Gastos del fondo', -s.gastos);
  if (s.distribuciones) fila('Utilidades entregadas', -s.distribuciones);
  if (s.retiros) fila('Retiros y liquidaciones', -s.retiros);
  fila('Préstamos desembolsados', s.desembolsos);
  sec('Cartera');
  fila('Préstamos registrados', s.prestamosTotal, 'i'); fila('Vigentes', s.prestamosVigentes, 'i'); fila('En mora', s.prestamosEnMora, 'i'); fila('Valor vencido', s.carteraVencida);
  sec('Asociados');
  fila('Activos', s.asociadosActivos, 'i'); fila('Cupos', s.cupos, 'i'); fila('Pagos por verificar', s.porVerificar, 'i');
  sec('Banco');
  r.conciliacion.slice(-3).reverse().forEach(function (c) { fila('Saldo real al ' + fechaLarga_(textoFecha(c.fecha)), c.real); fila('Diferencia con el sistema', c.diferencia, 'd'); });
  fila('Líneas del extracto sin clasificar', s.lineasSinClasificar, 'i');
  fila('Alertas en la hoja REVISION', r.alertas.filter(function (a) { return a.sev !== 'INFO'; }).length, 'i');
  var h = libro_().getSheetByName('PANEL') || libro_().insertSheet('PANEL', 0);
  h.clear();
  h.getRange(1, 1, L.length, 2).setValues(L.map(function (x) { return [x[0], x[1]]; })).setFontColor(COLOR.texto).setFontSize(11);
  L.forEach(function (x, i) {
    var a = h.getRange(i + 1, 1), b = h.getRange(i + 1, 2), dos = h.getRange(i + 1, 1, 1, 2);
    if (x[2] === 'h') a.setFontSize(18).setFontWeight('bold').setFontColor(COLOR.marca);
    if (x[2] === 'n') a.setFontSize(9).setFontColor(COLOR.tenue);
    if (x[2] === 't') dos.setBackground(COLOR.marca).setFontColor('#ffffff').setFontWeight('bold');
    if (x[2] === 'p' || x[2] === 'pt' || x[2] === 'd') b.setNumberFormat(PESOS);
    if (x[2] === 'i') b.setNumberFormat('#,##0');
    if (x[2] === 'pt') dos.setFontWeight('bold').setBackground(COLOR.suave);
    if (x[2] === 'd') b.setBackground(Math.abs(x[1]) > 1 ? COLOR.rojo : COLOR.verde);
  });
  h.setColumnWidth(1, 400); h.setColumnWidth(2, 180); h.setHiddenGridlines(true);
}

var MESES_MIN = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function fechaLarga_(t) { var p = String(t || '').split('-'); return p.length === 3 ? (+p[2]) + ' de ' + MESES_MIN[+p[1] - 1] + ' de ' + p[0] : ''; }
function pesosTxt_(n) { n = Math.round(Number(n) || 0); return (n < 0 ? '-$' : '$') + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

/** Recalcula y escribe todas las hojas de salida. */
function recalcular() {
  var lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try {
    var r = calcularTodo(leerEntrada()), nombres = {};
    r.asociados.forEach(function (a) { nombres[a.id] = a.nombre; });
    var F = function (dn) { return dn === null || dn === undefined ? '' : fechaHoja_(textoFecha(dn)); };
    escribirPanel_(r);

    escribirTabla_('ESTADO_ASOCIADOS', 'Estado de cada asociado',
      ['ID', 'NOMBRE', 'CUPOS', 'ROL', 'SEMÁFORO', 'AHORROS', 'UTILIDADES', 'ACUMULADO', 'DEUDA (CAPITAL)', 'RESPALDO DISPONIBLE', 'PRÉSTAMOS VENCIDOS', 'DÍAS DE MORA',
        'AHORRO VENCIDO', 'MESES VENCIDOS', 'MULTAS PENDIENTES', 'POR DEVOLVER', 'SALDO A FAVOR', 'SI SE RETIRARA HOY', 'PRÉSTAMOS VIGENTES', 'PRÉSTAMOS ESTE AÑO',
        'INTERESES', 'MULTAS (SU PARTE)', 'EVENTOS', 'OTROS', 'GASTOS', 'RESERVA'],
      r.asociados.map(function (a) {
        return [a.id, a.nombre, a.cupos, a.rol, a.semaforo, a.ahorros, a.utilidades, a.acumulado, a.deudaCapital, a.disponible, a.vencidoPrestamos, a.diasMora,
          a.ahorroVencido, a.periodosVencidos.map(nombrePeriodo).join(', '), a.multasPendientes, a.anticipo, a.saldoAFavor, a.liquidacionEstimada, a.prestamosVigentes, a.prestamosAnio,
          a.intereses, a.multasFondo, a.eventos, a.otros, a.gastos, a.reserva];
      }), {pesos: [6, 7, 8, 9, 10, 11, 13, 15, 16, 17, 18, 21, 22, 23, 24, 25, 26], colEstado: 5, congelar: 2, anchos: [90, 270, 60, 130, 90, 110, 110, 110, 115, 120, 110, 70, 110, 150, 100, 100, 100, 115, 85, 85, 100, 100, 100, 100, 100, 100]});

    var pos = {'MORA MAYOR A 30 DÍAS': 0, 'EN MORA': 1, 'POR VENCER': 2, 'AL DÍA': 3, 'PAGADO': 4};
    escribirTabla_('ESTADO_PRESTAMOS', 'Estado de los préstamos (primero los que están en mora)',
      ['No.', 'ASOCIADO', 'FECHA', 'MONTO', 'TIPO', 'CUOTAS', 'PAGADAS', 'ESTADO', 'DÍAS DE MORA', 'VALOR VENCIDO', 'CAPITAL PENDIENTE', 'SALDO TOTAL', 'PRÓXIMA CUOTA', 'VALOR PRÓXIMA', 'INTERESES COBRADOS', 'DESEMBOLSADO'],
      r.prestamos.slice().sort(function (a, b) { return (pos[a.estado] - pos[b.estado]) || (b.p.no - a.p.no); }).map(function (x) {
        return [x.p.no, nombres[x.p.asociadoId] || x.p.asociadoId, F(x.p.fecha), x.p.monto, x.p.tipo, x.cuotas.length, x.cuotasPagadas, x.estado, x.diasMora, x.valorVencido,
          x.capitalPendiente, x.saldoTotal, x.proxima ? F(x.proxima.vence) : '', x.proxima ? x.proxima.pendiente : '', x.interesesCobrados, x.desembolsado];
      }), {pesos: [4, 10, 11, 12, 14, 15, 16], fechas: [3, 13], colEstado: 8, congelar: 2, anchos: [50, 270, 90, 110, 170, 70, 70, 190, 70, 110, 120, 110, 95, 110, 110, 115]});

    var cuotas = [];
    r.prestamos.slice().sort(function (a, b) { return b.p.no - a.p.no; }).forEach(function (x) {
      x.cuotas.forEach(function (c) {
        cuotas.push([x.p.no, x.p.asociadoId, c.n, F(c.vence), c.cap, c.int, c.valor, c.pagado, c.pendiente, c.estado, c.diasMora, c.fechaPagoTotal !== null ? F(c.fechaPagoTotal) : '']);
      });
    });
    escribirTabla_('CUOTAS', 'Cuotas de todos los préstamos', ['PRÉSTAMO', 'ASOCIADO', 'CUOTA', 'VENCE', 'CAPITAL', 'INTERÉS', 'VALOR', 'PAGADO', 'PENDIENTE', 'ESTADO', 'DÍAS DE MORA', 'PAGADA EL'],
      cuotas, {pesos: [5, 6, 7, 8, 9], fechas: [4, 12], colEstado: 10, congelar: 3, anchos: [80, 100, 60, 90, 110, 100, 110, 110, 110, 160, 70, 90]});

    var per = {};
    Object.keys(r.ahorros).forEach(function (id) { r.ahorros[id].periodos.forEach(function (p) { per[p.periodo] = 1; }); });
    var cols = Object.keys(per).sort(), colores = [];
    var matriz = r.asociados.map(function (a) {
      var m = {}, fila = [];
      r.ahorros[a.id].periodos.forEach(function (p) { m[p.periodo] = p; });
      colores.push(cols.map(function (c) { return m[c] ? colorEstado_(m[c].estado) : null; }));
      cols.forEach(function (c) { fila.push(!m[c] ? '' : (m[c].estado === 'EXENTO' ? 'exento' : m[c].pagado)); });
      return [a.nombre, a.cupos, a.ahorros].concat(fila);
    });
    escribirTabla_('AHORROS', 'Ahorros por mes (verde: a tiempo; naranja: tarde o parcial; rojo: vencido; gris: exento o adelantado)', ['NOMBRE', 'CUPOS', 'TOTAL'].concat(cols.map(nombrePeriodo)), matriz,
      {pesos: [3], congelar: 1, fondos: {desde: 4, colores: colores}, anchos: [270, 60, 110].concat(cols.map(function () { return 95; }))});

    escribirTabla_('MULTAS', 'Multas', ['ID', 'ASOCIADO', 'PERIODO', 'CAUSAL', 'FECHA', 'VALOR', 'PAGADO', 'PENDIENTE', 'ESTADO', 'ORIGEN'],
      r.multas.map(function (m) { return [m.id, m.asociadoId, m.periodo ? nombrePeriodo(m.periodo) : '', m.causal, F(m.fecha), m.valor, m.pagado, m.pendiente, m.estado, m.origen]; }),
      {pesos: [6, 7, 8], fechas: [5], colEstado: 9, anchos: [170, 100, 140, 230, 90, 100, 100, 100, 110, 200]});

    var tipos = Object.keys(TIPOS).filter(function (t) { return r.flujo.some(function (f) { return f.detalle[t]; }); });
    escribirTabla_('FLUJO_CAJA', 'Entradas y salidas por mes', ['MES', 'ENTRADAS', 'SALIDAS', 'SALDO ACUMULADO'].concat(tipos),
      r.flujo.map(function (f) { return [nombrePeriodo(f.periodo), f.ingresos, f.egresos, f.saldo].concat(tipos.map(function (t) { return f.detalle[t] || 0; })); }),
      {pesos: [2, 3, 4].concat(tipos.map(function (t, i) { return 5 + i; })), congelar: 1, anchos: [150, 115, 115, 125].concat(tipos.map(function () { return 120; }))});

    escribirTabla_('REVISION', 'Lo que hay que revisar (de mayor a menor importancia)', ['IMPORTANCIA', 'TIPO', 'DETALLE', 'ASOCIADO', 'PRÉSTAMO'],
      r.alertas.map(function (a) { return [a.sev, a.tipo, a.detalle, a.asociadoId || '', a.prestamo || '']; }), {colEstado: 1, ajustar: 3, anchos: [105, 260, 700, 100, 80]});

    // Columnas calculadas dentro de hojas de entrada
    var hc = hoja_('CONCILIACION'), nc = hc.getLastRow() - 1;
    if (nc > 0) {
      var porFecha = {};
      r.conciliacion.forEach(function (c) { porFecha[textoFecha(c.fecha) + '|' + Math.round(c.real)] = c; });
      hc.getRange(2, 5, nc, 2).setValues(hc.getRange(2, 1, nc, 2).getValues().map(function (f) {
        var c = porFecha[fechaTxt_(f[0]) + '|' + Math.round(num(f[1]))];
        return c ? [c.esperado, Math.round(c.diferencia * 100) / 100] : ['', ''];
      })).setNumberFormat(PESOS);
    }
    var hb = hoja_('BANCO'), nb = hb.getLastRow() - 1;
    if (nb > 0) {
      var porLinea = {};
      r.banco.forEach(function (b) { porLinea[b.id] = b; });
      var est = hb.getRange(2, 1, nb, 5).getValues().map(function (f) {
        var b = porLinea[txt_(f[0])], e = txt_(f[4]);
        if (!b) return [e, ''];
        if (['TRASLADO', 'IGNORAR'].indexOf(e) < 0) e = b.movs.length ? 'CONCILIADO' : 'POR CLASIFICAR';
        return [e, b.movs.join(', ')];
      });
      hb.getRange(2, 5, nb, 1).setValues(est.map(function (x) { return [x[0]]; })).setBackgrounds(est.map(function (x) { return [x[0] === 'POR CLASIFICAR' ? COLOR.rojo : null]; }));
      hb.getRange(2, 8, nb, 1).setValues(est.map(function (x) { return [x[1]]; }));
    }
    props_().deleteProperty('PENDIENTE_RECALCULO');
    return {alertas: r.alertas.filter(function (a) { return a.sev !== 'INFO'; }).length, descuadre: Math.round(r.resumen.descuadre)};
  } finally { lock.releaseLock(); }
}

/** Disparador: regenera las hojas de salida solo si hubo cambios. */
function recalcularSiHayCambios() { if (props_().getProperty('PENDIENTE_RECALCULO')) recalcular(); }

// ===================================================================
// ESCRITURAS PUNTUALES (las usan la app y el menú)
// ===================================================================

/** Ejecuta fn con el candado del documento: evita que dos registros simultáneos se pisen. */
function conCandado_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw fallo_('El sistema está ocupado. Intenta de nuevo en un momento.');
  try { return fn(); } finally { SpreadsheetApp.flush(); lock.releaseLock(); }
}

/** Agrega movimientos y devuelve sus ID. Se llama dentro de conCandado_. */
function agregarMovimientos_(lista, quien) {
  if (!lista.length) return [];
  var h = hoja_('MOVIMIENTOS'), n = h.getLastRow(), max = 0;
  if (n >= 2) h.getRange(2, 1, n - 1, 1).getValues().forEach(function (f) { var m = String(f[0]).match(/^M(\d+)$/); if (m) max = Math.max(max, +m[1]); });
  var ahora = new Date(), ids = [];
  var filas = lista.map(function (m) {
    max++;
    var id = 'M' + (max < 10000 ? ('0000' + max).slice(-4) : max);
    ids.push(id);
    return [id, fechaHoja_(m.fecha), m.tipo, m.asociadoId || '', Math.round(Number(m.valor) * 100) / 100, m.prestamo || '', m.periodo || '', limpiar_(m.concepto, 250), limpiar_(m.referencia, 80),
      m.comprobante || '', m.origen || '', m.estado || 'VERIFICADO', m.causal || '', limpiar_(m.evento, 100), limpiar_(m.nota, 400), m.banco || '', m.fechaBanco ? fechaHoja_(m.fechaBanco) : '', quien || '', ahora];
  });
  var r = h.getRange(n + 1, 1, filas.length, filas[0].length);
  h.getRange(n + 1, 7, filas.length, 1).setNumberFormat('@');
  h.getRange(n + 1, 9, filas.length, 1).setNumberFormat('@');
  r.setValues(filas);
  marcarCambio_();
  return ids;
}

/** Cambia campos de movimientos. cambios = {ID: {COLUMNA: valor}}; nota se agrega a la que ya tenga. */
function actualizarMovimientos_(cambios, nota) {
  var h = hoja_('MOVIMIENTOS'), n = h.getLastRow(), cN = col_('MOVIMIENTOS', 'NOTA'), hechos = [];
  if (n < 2) return hechos;
  var datos = h.getRange(2, 1, n - 1, HOJAS.MOVIMIENTOS.cols.length).getValues();
  datos.forEach(function (f, i) {
    var c = cambios[txt_(f[0])];
    if (!c) return;
    var antes = {};
    Object.keys(c).forEach(function (k) {
      var j = col_('MOVIMIENTOS', k);
      antes[k] = k.indexOf('FECHA') === 0 ? fechaTxt_(f[j - 1]) : f[j - 1];
      if (k === 'PERIODO') h.getRange(i + 2, j).setNumberFormat('@');
      h.getRange(i + 2, j).setValue(k.indexOf('FECHA') === 0 && c[k] ? fechaHoja_(c[k]) : c[k]);
    });
    if (nota) h.getRange(i + 2, cN).setValue(limpiar_((txt_(f[cN - 1]) ? txt_(f[cN - 1]) + ' ' : '') + nota, 500));
    hechos.push({id: txt_(f[0]), antes: antes});
  });
  if (hechos.length) marcarCambio_();
  return hechos;
}

function anotar_(quien, accion, detalle) {
  try { hoja_('BITACORA').appendRow([new Date(), quien || '', accion, (typeof detalle === 'string' ? detalle : JSON.stringify(detalle)).slice(0, 2000)]); } catch (e) { /* opcional */ }
}

/** Crea un préstamo y su plan de cuotas. Se llama dentro de conCandado_. */
function crearPrestamo_(p, quien) {
  var hp = hoja_('PRESTAMOS'), existentes = filas_('PRESTAMOS').map(function (f) { return Number(f[0]); });
  var no = p.no ? Number(p.no) : Math.max.apply(null, existentes.concat([0])) + 1;
  if (existentes.indexOf(no) >= 0) throw fallo_('Ya existe el préstamo No. ' + no + '.');
  var tasa = p.tasa === undefined || p.tasa === '' || p.tasa === null ? leerConfig(leerPares_()).TASA_INTERES_MENSUAL : Number(p.tasa);
  var base = p.primeraCuota ? sumarMeses(aDia(p.primeraCuota), -1) : aDia(p.fecha);
  var plan = generarPlan(Number(p.monto), Number(p.cuotas), p.tipo, base, 0, tasa);
  hp.appendRow([no, p.asociadoId, fechaHoja_(p.fecha), Number(p.monto), tasa, p.tipo, Number(p.cuotas), '', limpiar_(p.destino, 150), '', limpiar_(p.nota, 300)]);
  var hc = hoja_('PLAN_CUOTAS');
  hc.getRange(hc.getLastRow() + 1, 1, plan.length, 5).setValues(plan.map(function (c) { return [no, c.n, fechaHoja_(textoFecha(c.vence)), c.capital, c.interes]; }));
  marcarCambio_();
  anotar_(quien, 'CREAR PRÉSTAMO', {no: no, asociado: p.asociadoId, monto: p.monto, cuotas: p.cuotas, tipo: p.tipo});
  return {no: no, plan: plan.map(function (c) { return {n: c.n, vence: textoFecha(c.vence), capital: c.capital, interes: c.interes}; })};
}
