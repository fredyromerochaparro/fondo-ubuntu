/**
 * MENÚ DEL LIBRO, FORMATO DE LAS HOJAS, RESPALDOS Y TAREAS AUTOMÁTICAS.
 */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Fondo Ubuntu')
    .addItem('Recalcular todo', 'menuRecalcular')
    .addSeparator()
    .addItem('Dar un PIN a un asociado…', 'menuPin')
    .addItem('Crear el plan de pagos (PDF) de un préstamo…', 'menuPlan')
    .addSeparator()
    .addItem('Respaldar el libro ahora', 'menuRespaldar')
    .addItem('Revisar formato y listas de las hojas', 'configurarHojas')
    .addItem('Activar tareas automáticas', 'activarTareas')
    .addToUi();
}

function aviso_(t) { try { SpreadsheetApp.getActive().toast(t, 'Fondo Ubuntu', 8); } catch (e) { console.log(t); } }
function menuRecalcular() { var r = recalcular(); aviso_('Listo. Alertas: ' + r.alertas + '. Descuadre: ' + r.descuadre + '.'); }

function menuPin() {
  var ui = SpreadsheetApp.getUi(), ids = filas_('ASOCIADOS').filter(function (f) { return txt_(f[5]).toUpperCase() !== 'RETIRADO'; }).map(function (f) { return txt_(f[0]); });
  var r = ui.prompt('Dar un PIN', 'Escribe el ID del asociado:\n' + ids.join(', '), ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var id = clave(r.getResponseText()).replace(/\s/g, ''), f = filaPorId_('ASOCIADOS', id);
  if (!f) { ui.alert('No existe el asociado ' + id + '.'); return; }
  if (celular_(f.datos[9]).length !== 10) { ui.alert('Falta el celular de ' + id + ' en la hoja ASOCIADOS (10 números). Con él entra a la app.'); return; }
  ui.alert('PIN temporal de ' + nombreCorto_(f.datos[1]), asignarPin_(id, Session.getEffectiveUser().getEmail()) + '\n\nEntra con el celular ' + celular_(f.datos[9]) + ' y este PIN. Sirve 7 días y la app pide cambiarlo. No se vuelve a mostrar.', ui.ButtonSet.OK);
}

function menuPlan() {
  var ui = SpreadsheetApp.getUi(), r = ui.prompt('Plan de pagos', 'Número del préstamo:', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  try { var f = crearPlanPdf_(Number(r.getResponseText())); ui.alert('Plan creado', f.getName() + '\n' + f.getUrl(), ui.ButtonSet.OK); } catch (e) { ui.alert(e.message); }
}
function menuRespaldar() { aviso_('Respaldo guardado: ' + respaldar_(Session.getEffectiveUser().getEmail()).nombre); }

/** Copia del libro en la carpeta RESPALDOS; conserva las últimas 12. */
function respaldar_(quien) {
  var c = carpeta_('RESPALDOS'), nombre = 'Sistema Contable ' + Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd HH.mm'), blob = respaldoXlsx_();
  var f = c.createFile(blob.setName(nombre + '.xlsx')), L = [], it = c.getFiles();
  while (it.hasNext()) L.push(it.next());
  L.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); }).slice(12).forEach(function (x) { x.setTrashed(true); });
  anotar_(quien || 'SISTEMA', 'RESPALDO', nombre);
  return {nombre: nombre, id: f.getId()};
}
function respaldoXlsx_() {
  var u = 'https://docs.google.com/spreadsheets/d/' + libro_().getId() + '/export?format=xlsx';
  return UrlFetchApp.fetch(u, {headers: {Authorization: 'Bearer ' + ScriptApp.getOAuthToken()}}).getBlob();
}
function respaldoSemanal() { respaldar_('SISTEMA'); }

/** Tareas automáticas: regenerar las hojas si hubo cambios (cada 15 minutos) y respaldo semanal. */
function activarTareas() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (['recalcularSiHayCambios', 'respaldoSemanal'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('recalcularSiHayCambios').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('respaldoSemanal').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3).create();
  aviso_('Tareas automáticas activas.');
}

/** Un cambio a mano en una hoja de entrada actualiza la app y pide regenerar las hojas de salida. */
function onEdit(e) {
  try { if (HOJAS[e.range.getSheet().getName()]) marcarCambio_(); } catch (x) { /* nada */ }
}

/** Encabezados, anchos, formatos, listas desplegables, orden y protección de las hojas. */
function configurarHojas() {
  var L = libro_();
  L.setSpreadsheetTimeZone(ZONA);
  try { L.setSpreadsheetLocale('es_CO'); } catch (e) { /* opcional */ }
  Object.keys(HOJAS).forEach(function (k) {
    var d = HOJAS[k], h = L.getSheetByName(k) || L.insertSheet(k), n = d.cols.length;
    if (h.getMaxColumns() < n) h.insertColumnsAfter(h.getMaxColumns(), n - h.getMaxColumns());
    if (h.getMaxRows() < 1000) h.insertRowsAfter(h.getMaxRows(), 1000 - h.getMaxRows());
    h.getRange(1, 1, 1, n).setValues([d.cols]).setFontWeight('bold').setBackground(COLOR.marca).setFontColor('#ffffff').setWrap(true).setVerticalAlignment('middle');
    h.setFrozenRows(1);
    d.anchos.forEach(function (a, i) { h.setColumnWidth(i + 1, a); });
    h.setTabColor('#c9b3c3');
  });
  var R = function (k, nombre) { var h = hoja_(k); return h.getRange(2, col_(k, nombre), h.getMaxRows() - 1, 1); };
  var lista = function (v, libre) { return SpreadsheetApp.newDataValidation().requireValueInList(v, true).setAllowInvalid(!!libre).build(); };
  var asoc = SpreadsheetApp.newDataValidation().requireValueInRange(hoja_('ASOCIADOS').getRange('A2:A200'), true).setAllowInvalid(false).build();
  var F = 'd/MM/yyyy', FH = 'd/MM/yyyy h:mm am/pm';
  R('MOVIMIENTOS', 'FECHA').setNumberFormat(F); R('MOVIMIENTOS', 'FECHA DEL BANCO').setNumberFormat(F); R('MOVIMIENTOS', 'REGISTRADO EL').setNumberFormat(FH);
  R('MOVIMIENTOS', 'VALOR').setNumberFormat(PESOS); R('MOVIMIENTOS', 'PERIODO').setNumberFormat('@'); R('MOVIMIENTOS', 'REFERENCIA').setNumberFormat('@');
  R('MOVIMIENTOS', 'TIPO').setDataValidation(lista(Object.keys(TIPOS))); R('MOVIMIENTOS', 'ASOCIADO').setDataValidation(asoc);
  R('MOVIMIENTOS', 'ESTADO').setDataValidation(lista(['VERIFICADO', 'POR VERIFICAR', 'RECHAZADO', 'ANULADO']));
  R('PRESTAMOS', 'FECHA').setNumberFormat(F); R('PRESTAMOS', 'MONTO').setNumberFormat(PESOS); R('PRESTAMOS', 'TASA MENSUAL').setNumberFormat('0.0%'); R('PRESTAMOS', 'ASOCIADO').setDataValidation(asoc);
  R('PRESTAMOS', 'TIPO').setDataValidation(lista(['CAPITAL + INTERESES', 'INTERESES'])); R('PRESTAMOS', 'ESTADO MANUAL').setDataValidation(lista(['ANULADO', 'CERRADO'], true));
  R('PLAN_CUOTAS', 'VENCE').setNumberFormat(F); R('PLAN_CUOTAS', 'CAPITAL').setNumberFormat(PESOS); R('PLAN_CUOTAS', 'INTERÉS').setNumberFormat(PESOS);
  R('BANCO', 'FECHA').setNumberFormat(F); R('BANCO', 'VALOR').setNumberFormat('$#,##0.00;[RED]-$#,##0.00');
  R('CONCILIACION', 'FECHA').setNumberFormat(F); ['SALDO EN BANCO', 'SALDO SEGÚN SISTEMA', 'DIFERENCIA'].forEach(function (c) { R('CONCILIACION', c).setNumberFormat('$#,##0.00;[RED]-$#,##0.00'); });
  R('ASOCIADOS', 'INGRESO').setNumberFormat(F); R('ASOCIADOS', 'RETIRO').setNumberFormat(F); R('ASOCIADOS', 'ÚLTIMO INGRESO').setNumberFormat(FH); ['DOCUMENTO', 'CELULAR', 'CUENTA'].forEach(function (c) { R('ASOCIADOS', c).setNumberFormat('@'); });
  R('ASOCIADOS', 'ESTADO').setDataValidation(lista(['ACTIVO', 'RETIRADO'])); R('ASOCIADOS', 'PAGA ADMINISTRACIÓN').setDataValidation(lista(['SÍ', 'NO']));
  R('ASOCIADOS', 'ROL').setDataValidation(lista(['TESORERO', 'TITULAR CUENTA', 'REVISOR FISCAL', 'PRESIDENTA', 'PRESIDENTE', 'CONCILIADORA'], true));
  R('CAMBIOS_CUPOS', 'DESDE (AAAA-MM)').setNumberFormat('@'); R('CAMBIOS_CUPOS', 'ASOCIADO').setDataValidation(asoc);
  R('CUPO_VALOR', 'DESDE (AAAA-MM)').setNumberFormat('@'); R('CUPO_VALOR', 'VALOR DEL CUPO').setNumberFormat(PESOS); R('CUPO_VALOR', 'PAGO POR ADMINISTRAR (POR CUPO)').setNumberFormat(PESOS);
  R('MULTAS_AJUSTES', 'FECHA').setNumberFormat(F); R('MULTAS_AJUSTES', 'VALOR').setNumberFormat(PESOS); R('MULTAS_AJUSTES', 'PERIODO').setNumberFormat('@'); R('MULTAS_AJUSTES', 'ACCIÓN').setDataValidation(lista(['CAUSAR', 'CONDONAR']));
  R('SOLICITUDES', 'FECHA').setNumberFormat(F); R('SOLICITUDES', 'MONTO').setNumberFormat(PESOS); R('SOLICITUDES', 'ACTUALIZADO').setNumberFormat(FH);
  R('CONFIG', 'VALOR').setNumberFormat('@').setHorizontalAlignment('left'); R('CONFIG', 'DESCRIPCIÓN').setWrap(true); R('BITACORA', 'FECHA').setNumberFormat(FH);
  ['CONCEPTO', 'NOTA'].forEach(function (c) { R('MOVIMIENTOS', c).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP); });
  SALIDAS.forEach(function (k) {
    var h = L.getSheetByName(k) || L.insertSheet(k);
    h.setTabColor(COLOR.marca);
    if (!h.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) h.protect().setDescription('Hoja generada por el sistema').setWarningOnly(true);
  });
  ORDEN_HOJAS.forEach(function (k, i) { var h = L.getSheetByName(k); if (h) { L.setActiveSheet(h); L.moveActiveSheet(i + 1); } });
  L.setActiveSheet(L.getSheetByName('PANEL'));
  aviso_('Hojas listas.');
}
