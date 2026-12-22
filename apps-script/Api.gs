/**
 * API — puerta de entrada de la app (doPost). La app envía {accion, token, datos} y recibe {ok, datos} o {ok:false, error}.
 * Cada acción declara quién puede usarla:
 *   publica   cualquiera (solo «entrar»)
 *   asociado  cualquier asociado con sesión; solo ve y registra lo suyo
 *   control   tesorero, revisor fiscal, presidenta y titular de la cuenta (consulta)
 *   banco     tesorero y titular de la cuenta (cargar extractos)
 *   multas    tesorero y revisor fiscal
 *   tesorero  solo el tesorero
 */

function acciones_() {
  return {
    entrar: ['publica', accEntrar_], salir: ['asociado', accSalir_], cambiarPin: ['asociado', accCambiarPin_], estado: ['asociado', accEstado_],
    subirComprobante: ['asociado', accSubirComprobante_], reportarPago: ['asociado', accReportarPago_], retirarReporte: ['asociado', accRetirarReporte_],
    solicitarPrestamo: ['asociado', accSolicitarPrestamo_], retirarSolicitud: ['asociado', accRetirarSolicitud_],
    verComprobante: ['asociado', accVerComprobante_], planPdf: ['asociado', accPlanPdf_], estadoCuentaPdf: ['asociado', accEstadoCuentaPdf_],
    documentos: ['asociado', accDocumentos_], verDocumento: ['asociado', accVerDocumento_],
    extractoLeer: ['banco', accExtractoLeer_], extractoGuardar: ['banco', accExtractoGuardar_],
    condonarMulta: ['multas', accCondonarMulta_], causarMulta: ['multas', accCausarMulta_],
    bancoClasificar: ['tesorero', accBancoClasificar_], bancoEnlazar: ['tesorero', accBancoEnlazar_], conciliar: ['tesorero', accConciliar_],
    verificar: ['tesorero', accVerificar_], registrar: ['tesorero', accRegistrar_], editarMovimiento: ['tesorero', accEditarMovimiento_],
    crearPrestamo: ['tesorero', accCrearPrestamo_], responderSolicitud: ['tesorero', accResponderSolicitud_],
    asignarPin: ['tesorero', accAsignarPin_], guardarAsociado: ['tesorero', accGuardarAsociado_], subirDocumento: ['tesorero', accSubirDocumento_],
    recalcular: ['tesorero', function () { return recalcular(); }], respaldar: ['tesorero', function (d, s) { return respaldar_(s.id); }]
  };
}

function puede_(nivel, ses) {
  if (nivel === 'asociado') return true;
  if (nivel === 'control') return ses.control;
  if (nivel === 'banco') return ses.tesorero || ses.rol === 'TITULAR CUENTA';
  if (nivel === 'multas') return ses.tesorero || ses.rol === 'REVISOR FISCAL';
  return nivel === 'tesorero' && ses.tesorero;
}

function doPost(e) {
  var sal, repetido = '', cache = CacheService.getScriptCache();
  try {
    var p = JSON.parse(e.postData.contents), A = acciones_(), ac = txt_(p.accion);
    if (!Object.prototype.hasOwnProperty.call(A, ac)) throw fallo_('La app está desactualizada. Ciérrala y vuelve a abrirla.');
    var nivel = A[ac][0], ses = null;
    if (nivel !== 'publica') {
      ses = sesion_(p.token);
      if (!puede_(nivel, ses)) throw fallo_('No tienes permiso para esta acción.');
      if (ses.temporal && ['cambiarPin', 'salir', 'estado'].indexOf(ac) < 0) throw fallo_('Primero crea tu PIN.', 'PIN');
    }
    // Si la app repite un envío porque se cayó la conexión, se responde lo mismo sin registrarlo dos veces.
    if (ses && /^[\w-]{8,60}$/.test(txt_(p.idem))) {
      repetido = 'idem-' + ses.id + '-' + p.idem;
      var ya = cache.get(repetido);
      if (ya === '…') { repetido = ''; throw fallo_('Ya lo estoy guardando. Espera un momento.'); }
      if (ya) return ContentService.createTextOutput(ya).setMimeType(ContentService.MimeType.JSON);
      cache.put(repetido, '…', 120);
    }
    sal = {ok: true, datos: A[ac][1](p.datos || {}, ses)};
    if (repetido) cache.put(repetido, JSON.stringify(sal), 21600);
  } catch (x) {
    if (repetido) cache.remove(repetido);
    if (!x.visible) console.error((x.stack || x) + '');
    sal = {ok: false, error: x.visible ? x.message : 'Algo falló en el sistema. Inténtalo de nuevo; si sigue igual, avísale al tesorero.', codigo: x.codigo || ''};
  }
  return ContentService.createTextOutput(JSON.stringify(sal)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  var url = '';
  try { url = config_('URL_APP'); } catch (e) { /* sin configurar */ }
  return HtmlService.createHtmlOutput('<p style="font:16px sans-serif;margin:24px">Esta dirección la usa la app del fondo.' + (/^https:/.test(url) ? ' <a target="_top" href="' + h_(url) + '">Abrir la app</a>' : '') + '</p>').setTitle('Fondo');
}

// ------------------------------------------------------------------ consultas

function accEstado_(d, ses) {
  var e = estado_(), yo = e.asociados.filter(function (a) { return a.id === ses.id; })[0], r = e.resumen, mes = e.hoy.slice(0, 7);
  if (!yo) throw fallo_('Tu usuario no está en la lista de asociados.', 'SESION');
  var cupos = {total: r.cupos, pagados: 0, vencidos: 0, exento: e.cfg.mesesExentos.indexOf(+mes.slice(5)) >= 0, periodo: mes};
  e.asociados.forEach(function (a) {
    var p = (e.ahorros[a.id] || []).filter(function (x) { return x.periodo === mes; })[0];
    if (p && /^PAGADO/.test(p.estado)) cupos.pagados += a.cupos; else if (p && /^VENCIDO/.test(p.estado)) cupos.vencidos += a.cupos;
  });
  var s = {
    hoy: e.hoy, generado: e.generado, cfg: e.cfg, cuenta: cuentaFondo_(), yo: yo, rol: ses.rol, control: ses.control, tesorero: ses.tesorero, temporal: ses.temporal,
    puedeBanco: puede_('banco', ses), puedeMultas: puede_('multas', ses),
    prestamos: e.prestamos.filter(function (p) { return p.asociadoId === ses.id; }), ahorros: e.ahorros[ses.id] || [],
    multas: e.multas.filter(function (m) { return m.asociadoId === ses.id; }), movimientos: e.movimientos.filter(function (m) { return m.asociadoId === ses.id; }),
    solicitudes: solicitudes_().filter(function (x) { return x.asociadoId === ses.id; }).slice(-10),
    fondo: {
      caja: r.caja, cartera: r.cartera, anticipos: r.anticipos, capital: r.capitalAsociados, reserva: r.reserva, disponible: r.disponibleParaPrestar, ahorros: r.ahorros, intereses: r.intereses,
      multas: r.multas, eventosNeto: r.eventosNeto, rendimientos: r.rendimientos, otros: r.otros, gastos: r.gastos, vigentes: r.prestamosVigentes, asociados: r.asociadosActivos, cupos: r.cupos,
      mes: cupos, eventos: e.eventos, flujo: e.flujo.slice(-12), bancoHasta: r.bancoHasta || '',
      prestamos: e.prestamos.filter(function (p) { return p.estado !== 'PAGADO'; }).map(function (p) { return {no: p.no, nombre: p.nombre, monto: p.monto, fecha: p.fecha, capital: p.capitalPendiente, estado: p.estado}; })
    }
  };
  if (ses.control) {
    s.adm = {resumen: r, asociados: e.asociados, prestamos: e.prestamos, ahorros: e.ahorros, multas: e.multas, movimientos: e.movimientos, alertas: e.alertas, conciliacion: e.conciliacion,
      banco: e.banco, solicitudes: solicitudes_().filter(function (x) { return x.estado === 'PENDIENTE'; }), urlApp: config_('URL_APP')};
  }
  return s;
}

function solicitudes_() {
  return filas_('SOLICITUDES').map(function (f) {
    return {id: txt_(f[0]), fecha: fechaTxt_(f[1]), asociadoId: txt_(f[2]), monto: num(f[4]), cuotas: num(f[5]), modalidad: txt_(f[6]), destino: txt_(f[7]), estado: txt_(f[8]), respuesta: txt_(f[9]), prestamo: f[10]};
  });
}

// ------------------------------------------------------------------ registrar pagos

var CON_ASOCIADO = ['AHORRO', 'CUOTA PRÉSTAMO', 'ABONO A CAPITAL', 'MULTA', 'ADMINISTRACIÓN', 'DESEMBOLSO PRÉSTAMO', 'DISTRIBUCIÓN UTILIDADES', 'RETIRO / LIQUIDACIÓN', 'ANTICIPO', 'DEVOLUCIÓN ANTICIPO'];
var DEL_ASOCIADO = ['AHORRO', 'CUOTA PRÉSTAMO', 'ABONO A CAPITAL', 'MULTA', 'DEVOLUCIÓN ANTICIPO'];

/** El pago del mes trae el ahorro y, para quien lo paga, el valor por administrar: se separan. */
function desglosarAhorro_(e, a, periodo, valor) {
  var p = (e.ahorros[a.id] || []).filter(function (x) { return x.periodo === periodo; })[0], exento = e.cfg.mesesExentos.indexOf(+periodo.slice(5)) >= 0;
  var falta = p ? Math.max(0, p.obligacion - p.pagado) : (exento ? 0 : a.cupos * e.cfg.valorCupo);
  var admin = p ? p.adminPendiente : (a.pagaAdmin && !exento ? a.cupos * e.cfg.adminCupo : 0);
  var x = Math.max(0, Math.min(admin, valor - falta));
  return {ahorro: valor - x, admin: x};
}

/** Valida los conceptos que llegan de la app y los convierte en movimientos. libre = los escribe el tesorero. */
function prepararLineas_(lineas, ses, fecha, libre) {
  if (!lineas || !lineas.length || lineas.length > 30) throw fallo_('Indica qué se está pagando.');
  var e = estado_(), sal = [];
  lineas.forEach(function (l) {
    var tipo = normalizarTipo(l.tipo), v = Math.round(Number(l.valor) * 100) / 100, id = txt_(l.asociadoId) || (libre ? '' : ses.id);
    if (!tipo) throw fallo_('Elige el concepto.');
    if (!libre && DEL_ASOCIADO.indexOf(tipo) < 0) throw fallo_('No puedes registrar ese concepto.');
    if (!(v > 0) || v > 1e9) throw fallo_('Cada concepto necesita un valor mayor que cero.');
    var m = {fecha: fecha, tipo: tipo, asociadoId: id, valor: v, concepto: l.concepto || '', evento: '', causal: '', nota: l.nota || ''};
    if (/PRÉSTAMO$|CAPITAL$/.test(tipo)) {
      var pr = e.prestamos.filter(function (x) { return x.no === Number(l.prestamo); })[0];
      if (!pr) throw fallo_('Elige el préstamo.');
      m.prestamo = pr.no;
      if (id && id !== pr.asociadoId) m.nota = ('Lo pagó ' + (asociado_(id) || {nombre: id}).nombre + '. ' + m.nota).trim();
      m.asociadoId = id = pr.asociadoId;
    }
    var a = id ? e.asociados.filter(function (x) { return x.id === id; })[0] : null;
    if (id && !a) throw fallo_('No existe ese asociado.');
    if (!a && CON_ASOCIADO.indexOf(tipo) >= 0) throw fallo_('Elige el asociado.');
    if (/EVENTO$/.test(tipo)) { m.evento = limpiar_(l.evento || l.concepto, 100); if (!m.evento) throw fallo_('Escribe el nombre del evento.'); }
    if (tipo === 'MULTA') { m.periodo = normalizarPeriodo(l.periodo); m.causal = limpiar_(l.causal || 'PAGO EXTEMPORÁNEO AHORRO', 80); }
    if (tipo === 'ADMINISTRACIÓN') m.periodo = normalizarPeriodo(l.periodo) || fecha.slice(0, 7);
    if (tipo === 'AHORRO') {
      m.periodo = normalizarPeriodo(l.periodo) || fecha.slice(0, 7);
      var q = desglosarAhorro_(e, a, m.periodo, v);
      if (q.admin > 0) sal.push({fecha: fecha, tipo: 'ADMINISTRACIÓN', asociadoId: id, valor: q.admin, periodo: m.periodo, concepto: 'Pago por administrar', nota: 'Incluido en el pago del ahorro.'});
      if (!(q.ahorro > 0)) return;
      m.valor = q.ahorro;
    }
    sal.push(m);
  });
  return sal;
}

function fechaPago_(f) {
  var d = aDia(f), h = aDia(hoyTxt_());
  if (d === null || d > h || d < h - 730) throw fallo_('Revisa la fecha del pago.');
  return textoFecha(d);
}
function sumaValores_(L) { return L.reduce(function (s, m) { return s + m.valor; }, 0); }
function describir_(m) { return m.tipo.toLowerCase() + (m.prestamo ? ' No. ' + m.prestamo : '') + (m.periodo ? ' de ' + nombrePeriodo(m.periodo).toLowerCase() : '') + ': ' + pesosTxt_(m.valor); }

/** Un asociado reporta un pago: queda por verificar hasta que lo revise el tesorero o aparezca en el extracto. */
function accReportarPago_(d, ses) {
  var fecha = fechaPago_(d.fecha), lista = prepararLineas_(d.lineas, ses, fecha, false), f = archivoDe_(d.comprobante, 'COMPROBANTES');
  if (!f) throw fallo_('Sube el comprobante.');
  lista.forEach(function (m) { m.referencia = d.referencia || ''; m.comprobante = urlArchivo_(f.getId()); m.origen = 'APP'; m.estado = 'POR VERIFICAR'; m.nota = [m.nota, limpiar_(d.nota, 200)].filter(String).join(' '); });
  var ids = conCandado_(function () { return agregarMovimientos_(lista, ses.id); });
  anotar_(ses.id, 'REPORTE DE PAGO', {ids: ids, total: sumaValores_(lista)});
  avisar_('Pago de ' + nombreCorto_(ses.nombre) + ' por ' + pesosTxt_(sumaValores_(lista)), nombreCorto_(ses.nombre) + ' reportó un pago del ' + fechaLarga_(fecha) + ':\n\n' + lista.map(function (m) { return '- ' + describir_(m); }).join('\n') + (d.nota ? '\n\nNota: ' + d.nota : '') + '\n\nVerifícalo en la app.');
  return {ids: ids};
}

/** Quien reportó un pago puede retirarlo mientras esté por verificar. */
function accRetirarReporte_(d, ses) {
  var mios = estado_().movimientos.filter(function (m) { return (d.ids || []).indexOf(m.id) >= 0 && m.asociadoId === ses.id && m.estado === 'POR VERIFICAR' && m.origen === 'APP'; }), c = {};
  if (!mios.length) throw fallo_('Ese pago ya se verificó o no es tuyo.');
  mios.forEach(function (m) { c[m.id] = {'ESTADO': 'ANULADO'}; });
  conCandado_(function () { return actualizarMovimientos_(c, 'Lo retiró quien lo reportó.'); });
  anotar_(ses.id, 'REPORTE RETIRADO', Object.keys(c));
  return true;
}

/** Registro directo del tesorero: queda verificado. */
function accRegistrar_(d, ses) {
  var fecha = fechaPago_(d.fecha), lista = prepararLineas_(d.lineas, ses, fecha, true), f = archivoDe_(d.comprobante, 'COMPROBANTES');
  lista.forEach(function (m) { m.referencia = d.referencia || ''; m.comprobante = f ? urlArchivo_(f.getId()) : ''; m.origen = 'TESORERO'; m.estado = 'VERIFICADO'; m.nota = [m.nota, limpiar_(d.nota, 200)].filter(String).join(' '); if (d.sinDinero) m.banco = 'SIN DINERO'; if (d.efectivo) m.banco = 'EFECTIVO'; });
  var ids = conCandado_(function () { return agregarMovimientos_(lista, ses.id); });
  anotar_(ses.id, 'REGISTRO', {ids: ids, total: sumaValores_(lista)});
  return {ids: ids};
}

function accVerificar_(d, ses) {
  if (['VERIFICADO', 'RECHAZADO', 'ANULADO'].indexOf(d.decision) < 0) throw fallo_('Decisión no válida.');
  if (d.decision !== 'VERIFICADO' && !txt_(d.nota)) throw fallo_('Escribe el motivo.');
  var c = {};
  (d.ids || []).slice(0, 50).forEach(function (id) { c[txt_(id)] = {'ESTADO': d.decision}; if (d.decision !== 'VERIFICADO') { c[txt_(id)]['BANCO'] = ''; c[txt_(id)]['FECHA DEL BANCO'] = ''; } });
  var h = conCandado_(function () { return actualizarMovimientos_(c, d.decision === 'VERIFICADO' ? '' : d.decision + ': ' + limpiar_(d.nota, 200)); });
  anotar_(ses.id, d.decision, {ids: h.map(function (x) { return x.id; }), nota: d.nota || ''});
  return h.length;
}

/** Corrige un movimiento ya registrado; en la bitácora queda lo que decía antes. */
function accEditarMovimiento_(d, ses) {
  var campos = {fecha: 'FECHA', tipo: 'TIPO', asociadoId: 'ASOCIADO', valor: 'VALOR', prestamo: 'PRÉSTAMO', periodo: 'PERIODO', concepto: 'CONCEPTO', evento: 'EVENTO', causal: 'CAUSAL MULTA'}, c = {}, x = d.cambios || {};
  Object.keys(x).forEach(function (k) {
    if (!campos[k]) return;
    var v = x[k];
    if (k === 'fecha') v = fechaPago_(v);
    else if (k === 'tipo') { v = normalizarTipo(v); if (!v) throw fallo_('Elige el concepto.'); }
    else if (k === 'valor') { v = Number(v); if (!(v > 0)) throw fallo_('Escribe un valor mayor que cero.'); }
    else if (k === 'asociadoId') { v = txt_(v); if (v && !asociado_(v)) throw fallo_('No existe ese asociado.'); }
    else if (k === 'prestamo') { v = v ? Number(v) : ''; if (v && !filaPorId_('PRESTAMOS', v)) throw fallo_('No existe ese préstamo.'); }
    else if (k === 'periodo') v = normalizarPeriodo(v);
    else v = limpiar_(v, 250);
    c[campos[k]] = v;
  });
  if (!Object.keys(c).length) throw fallo_('No cambiaste nada.');
  if (!txt_(d.motivo)) throw fallo_('Escribe por qué lo corriges.');
  var q = {}; q[txt_(d.id)] = c;
  var h = conCandado_(function () { return actualizarMovimientos_(q, 'Corregido: ' + limpiar_(d.motivo, 200)); });
  if (!h.length) throw fallo_('No existe ese movimiento.');
  anotar_(ses.id, 'CORRECCIÓN', {id: d.id, antes: h[0].antes, ahora: c, motivo: d.motivo});
  return true;
}

// ------------------------------------------------------------------ préstamos

function accSolicitarPrestamo_(d, ses) {
  var monto = Number(d.monto), n = Math.round(Number(d.cuotas)), tipo = d.tipo === 'INTERESES' ? 'INTERESES' : 'CAPITAL + INTERESES';
  if (!(monto >= 10000 && monto <= 1e9) || !(n >= 1 && n <= 24)) throw fallo_('Revisa el monto y el número de cuotas (máximo 24).');
  if (solicitudes_().filter(function (s) { return s.asociadoId === ses.id && s.estado === 'PENDIENTE'; }).length >= 3) throw fallo_('Ya tienes tres solicitudes pendientes.');
  var id = 'S' + Utilities.formatDate(new Date(), ZONA, 'yyMMddHHmmss');
  hoja_('SOLICITUDES').appendRow([id, new Date(), ses.id, 'PRÉSTAMO', monto, n, tipo, limpiar_(d.destino, 150), 'PENDIENTE', '', '', new Date()]);
  marcarCambio_();
  anotar_(ses.id, 'SOLICITUD DE PRÉSTAMO', {id: id, monto: monto, cuotas: n});
  avisar_(nombreCorto_(ses.nombre) + ' pide un préstamo de ' + pesosTxt_(monto), nombreCorto_(ses.nombre) + ' pide ' + pesosTxt_(monto) + ' a ' + n + (n === 1 ? ' cuota' : ' cuotas') + ' (' + tipo.toLowerCase() + ').' + (d.destino ? '\nPara: ' + d.destino : '') + '\n\nRespóndele en la app.');
  return {id: id};
}
function actualizarSolicitud_(id, estado, respuesta, prestamo) {
  var f = filaPorId_('SOLICITUDES', id);
  if (!f) throw fallo_('No existe esa solicitud.');
  hoja_('SOLICITUDES').getRange(f.fila, 9, 1, 4).setValues([[estado, limpiar_(respuesta, 300), prestamo || '', new Date()]]);
  marcarCambio_();
  return f;
}
function accRetirarSolicitud_(d, ses) {
  var s = solicitudes_().filter(function (x) { return x.id === d.id && x.asociadoId === ses.id && x.estado === 'PENDIENTE'; })[0];
  if (!s) throw fallo_('Esa solicitud ya se respondió.');
  actualizarSolicitud_(s.id, 'RETIRADA', '', '');
  return true;
}
function accResponderSolicitud_(d, ses) {
  if (d.estado !== 'RECHAZADA') throw fallo_('Decisión no válida.');
  if (!txt_(d.respuesta)) throw fallo_('Escribe el motivo.');
  actualizarSolicitud_(d.id, 'RECHAZADA', d.respuesta, '');
  anotar_(ses.id, 'SOLICITUD RECHAZADA', {id: d.id, respuesta: d.respuesta});
  return true;
}

/** d = {no, asociadoId, fecha, monto, cuotas, tipo, primeraCuota, destino, nota, solicitud, desembolso: {valor, comprobante, referencia}, refinancia: {prestamo, valor}} */
function accCrearPrestamo_(d, ses) {
  var monto = Number(d.monto), n = Math.round(Number(d.cuotas)), fecha = fechaPago_(d.fecha), a = asociado_(txt_(d.asociadoId));
  if (!a) throw fallo_('Elige el asociado.');
  if (!(monto > 0) || !(n >= 1 && n <= 60)) throw fallo_('Revisa el monto y las cuotas.');
  if (d.primeraCuota && (aDia(d.primeraCuota) === null || aDia(d.primeraCuota) <= aDia(fecha))) throw fallo_('La primera cuota debe ser después del desembolso.');
  var archivo = d.desembolso ? archivoDe_(d.desembolso.comprobante, 'COMPROBANTES') : null, refi = d.refinancia && Number(d.refinancia.valor) > 0 ? {no: Number(d.refinancia.prestamo), valor: Number(d.refinancia.valor)} : null;
  if (refi) {
    var viejo = estado_().prestamos.filter(function (p) { return p.no === refi.no; })[0];
    if (!viejo || viejo.asociadoId !== d.asociadoId) throw fallo_('El préstamo que se unifica no es de ese asociado.');
    if (refi.valor > viejo.capitalPendiente + 1) throw fallo_('El préstamo ' + refi.no + ' debe ' + pesosTxt_(viejo.capitalPendiente) + ' de capital.');
  }
  var res = conCandado_(function () {
    var r = crearPrestamo_({no: d.no, asociadoId: d.asociadoId, fecha: fecha, monto: monto, tasa: d.tasa, tipo: d.tipo === 'INTERESES' ? 'INTERESES' : 'CAPITAL + INTERESES', cuotas: n, primeraCuota: d.primeraCuota, destino: d.destino, nota: d.nota}, ses.id), L = [];
    if (refi) {
      var c = 'Unificación: el capital del préstamo ' + refi.no + ' pasa al ' + r.no;
      L.push({fecha: fecha, tipo: 'ABONO A CAPITAL', asociadoId: d.asociadoId, valor: refi.valor, prestamo: refi.no, concepto: c, referencia: 'REFI-' + refi.no + '-' + r.no, origen: 'REFINANCIACIÓN', banco: 'SIN DINERO'});
      L.push({fecha: fecha, tipo: 'DESEMBOLSO PRÉSTAMO', asociadoId: d.asociadoId, valor: refi.valor, prestamo: r.no, concepto: c, referencia: 'REFI-' + refi.no + '-' + r.no, origen: 'REFINANCIACIÓN', banco: 'SIN DINERO'});
    }
    if (d.desembolso && Number(d.desembolso.valor) > 0) L.push({fecha: fecha, tipo: 'DESEMBOLSO PRÉSTAMO', asociadoId: d.asociadoId, valor: Number(d.desembolso.valor), prestamo: r.no, concepto: 'Desembolso del préstamo ' + r.no,
      referencia: d.desembolso.referencia || '', comprobante: archivo ? urlArchivo_(archivo.getId()) : '', origen: 'TESORERO', nota: d.destino ? 'Para: ' + d.destino : ''});
    agregarMovimientos_(L, ses.id);
    if (d.solicitud) actualizarSolicitud_(d.solicitud, 'APROBADA', 'Préstamo No. ' + r.no, r.no);
    return r;
  });
  return res;
}

// ------------------------------------------------------------------ banco, multas, asociados

function accConciliar_(d, ses) {
  var f = aDia(d.fecha), saldo = Number(d.saldo);
  if (f === null || f > aDia(hoyTxt_()) || !(saldo >= 0) || d.saldo === '') throw fallo_('Revisa la fecha y el saldo.');
  hoja_('CONCILIACION').appendRow([fechaHoja_(textoFecha(f)), saldo, limpiar_(d.fuente || 'Saldo visto en la app del banco', 80), limpiar_(d.nota, 200), '', '']);
  marcarCambio_();
  anotar_(ses.id, 'CONCILIACIÓN', {fecha: d.fecha, saldo: saldo});
  return estado_(true).conciliacion.filter(function (c) { return c.fecha === textoFecha(f); }).pop() || null;
}

function accCondonarMulta_(d, ses) {
  var m = estado_().multas.filter(function (x) { return x.id === d.multa; })[0];
  if (!m || !(m.pendiente > 0)) throw fallo_('Esa multa no está pendiente.');
  if (!txt_(d.nota)) throw fallo_('Escribe el motivo.');
  hoja_('MULTAS_AJUSTES').appendRow(['C' + Utilities.formatDate(new Date(), ZONA, 'yyMMddHHmmss'), 'CONDONAR', m.asociadoId, m.periodo ? "'" + m.periodo : '', m.causal, new Date(), '', m.id, limpiar_(d.nota, 250), ses.nombre]);
  marcarCambio_();
  anotar_(ses.id, 'MULTA CONDONADA', {multa: m.id, valor: m.pendiente, nota: d.nota});
  return true;
}
function accCausarMulta_(d, ses) {
  if (!asociado_(txt_(d.asociadoId))) throw fallo_('Elige el asociado.');
  if (!(Number(d.valor) > 0) || !txt_(d.causal)) throw fallo_('Escribe la causa y el valor.');
  var id = 'MM' + Utilities.formatDate(new Date(), ZONA, 'yyMMddHHmmss'), per = normalizarPeriodo(d.periodo);
  hoja_('MULTAS_AJUSTES').appendRow([id, 'CAUSAR', d.asociadoId, per ? "'" + per : '', limpiar_(d.causal, 100).toUpperCase(), new Date(), Number(d.valor), '', limpiar_(d.nota, 250), ses.nombre]);
  marcarCambio_();
  anotar_(ses.id, 'MULTA', {id: id, asociado: d.asociadoId, valor: d.valor, causal: d.causal});
  return {id: id};
}

function accAsignarPin_(d, ses) {
  var f = filaPorId_('ASOCIADOS', d.id);
  if (!f) throw fallo_('No existe ese asociado.');
  if (celular_(f.datos[9]).length !== 10) throw fallo_('Primero guarda el celular de esa persona: con él entra a la app.');
  return {pin: asignarPin_(txt_(d.id), ses.id), celular: celular_(f.datos[9]), nombre: nombreCorto_(f.datos[1])};
}

/** Crea o actualiza un asociado. Un cambio de cupos queda con su mes de inicio: no altera lo anterior. */
function accGuardarAsociado_(d, ses) {
  return conCandado_(function () {
    var h = hoja_('ASOCIADOS'), C = function (n) { return col_('ASOCIADOS', n); }, id = txt_(d.id), f = id ? filaPorId_('ASOCIADOS', id) : null, max = leerConfig(leerPares_()).MAX_CUPOS_POR_ASOCIADO;
    var cel = celular_(d.celular), cupos = Math.round(Number(d.cupos));
    if (cel && cel.length !== 10) throw fallo_('El celular debe tener 10 números.');
    if (cel && filas_('ASOCIADOS').some(function (x) { return txt_(x[0]) !== id && celular_(x[9]) === cel; })) throw fallo_('Ese celular ya es de otro asociado.');
    if (!(cupos >= 0 && cupos <= num(max))) throw fallo_('Los cupos van de 1 a ' + num(max) + '.');
    if (!f) {
      var nombre = limpiar_(d.nombre, 80).toUpperCase(), base = clave(nombre).split(' ')[0].replace(/[^A-Z]/g, ''), k = 2;
      if (!base || nombre.split(' ').length < 2) throw fallo_('Escribe el nombre completo.');
      id = base; while (filaPorId_('ASOCIADOS', id)) id = base + (k++);
      h.appendRow([id, nombre, cupos, fechaHoja_(d.ingreso && aDia(d.ingreso) !== null ? textoFecha(aDia(d.ingreso)) : hoyTxt_()), '', 'ACTIVO', '', limpiar_(d.alias, 40), limpiar_(d.documento, 20), cel ? "'" + cel : '', '', '', 'SÍ', 'Sin PIN', '']);
      anotar_(ses.id, 'ASOCIADO NUEVO', {id: id, nombre: nombre, cupos: cupos});
    } else {
      var actual = estado_().asociados.filter(function (a) { return a.id === id; })[0];
      if (cel !== celular_(f.datos[9])) { h.getRange(f.fila, C('CELULAR')).setNumberFormat('@').setValue(cel); props_().deleteProperty('ses-' + id); }
      if (d.alias !== undefined) h.getRange(f.fila, C('ALIAS')).setValue(limpiar_(d.alias, 40));
      if (actual && cupos !== actual.cupos) {
        var desde = normalizarPeriodo(d.desde) || periodoDesdeIndice(periodoIndice(hoyTxt_().slice(0, 7)) + 1);
        hoja_('CAMBIOS_CUPOS').appendRow([id, "'" + desde, cupos, 'Antes: ' + actual.cupos + '. Lo registró ' + nombreCorto_(ses.nombre) + '.']);
      }
      if (d.retiro) {
        if (aDia(d.retiro) === null) throw fallo_('Revisa la fecha de retiro.');
        h.getRange(f.fila, C('RETIRO')).setValue(fechaHoja_(textoFecha(aDia(d.retiro)))); h.getRange(f.fila, C('ESTADO')).setValue('RETIRADO'); props_().deleteProperty('ses-' + id);
      }
      anotar_(ses.id, 'ASOCIADO', {id: id, celular: cel, cupos: cupos, retiro: d.retiro || ''});
    }
    marcarCambio_();
    return {id: id};
  });
}

/** Aviso por correo al tesorero (se apaga con AVISOS_CORREO = NO en CONFIG). */
function avisar_(asunto, cuerpo) {
  try {
    if (/^no$/i.test(config_('AVISOS_CORREO'))) return;
    var correo = config_('CORREO_TESORERO') || Session.getEffectiveUser().getEmail();
    if (correo) MailApp.sendEmail({to: correo, subject: asunto, body: cuerpo + (config_('URL_APP') ? '\n' + config_('URL_APP') : ''), name: config_('NOMBRE_FONDO') || 'Fondo'});
  } catch (e) { console.error('Aviso: ' + e); }
}
