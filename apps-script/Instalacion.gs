/**
 * INSTALACIÓN — se ejecuta una sola vez, desde el editor, al estrenar el sistema.
 * 1. instalar: prepara las hojas, carga migracion.json (si está junto al libro), activa las tareas y recalcula.
 * 2. importarComprobantes: descomprime comprobantes.zip en la carpeta COMPROBANTES y enlaza cada archivo con su movimiento.
 * 3. importarEnlaces: trae a Drive los comprobantes que todavía están en una página web.
 */

function carpetaDelLibro_() { var p = DriveApp.getFileById(libro_().getId()).getParents(); return p.hasNext() ? p.next() : DriveApp.getRootFolder(); }
function archivoDelLibro_(nombre) { var it = carpetaDelLibro_().getFilesByName(nombre); return it.hasNext() ? it.next() : null; }

function instalar() {
  configurarHojas();
  var f = archivoDelLibro_('migracion.json');
  if (f) { cargarDatos_(JSON.parse(f.getBlob().getDataAsString('UTF-8'))); f.setTrashed(true); }
  marcarCambio_();
  var r = recalcular();
  activarTareas();
  anotar_('SISTEMA', 'INSTALACIÓN', r);
  console.log('Instalado. Alertas: ' + r.alertas + '. Descuadre: ' + r.descuadre + '.');
  return r;
}

var COLS_FECHA = ['FECHA', 'FECHA DEL BANCO', 'VENCE', 'INGRESO', 'RETIRO', 'REGISTRADO EL', 'ACTUALIZADO', 'ÚLTIMO INGRESO'];

/** datos = {hojas: {MOVIMIENTOS: [[...], ...], ...}, bitacora: [[tipo, detalle, fila], ...]}. Solo escribe en hojas vacías. */
function cargarDatos_(datos) {
  Object.keys(datos.hojas).forEach(function (k) { if (hoja_(k).getLastRow() > 1) throw new Error('La hoja ' + k + ' ya tiene datos. No cargo nada para no duplicar.'); });
  Object.keys(datos.hojas).forEach(function (k) {
    var filas = datos.hojas[k], h = hoja_(k), cols = HOJAS[k].cols;
    if (!filas.length) return;
    if (h.getMaxRows() < filas.length + 200) h.insertRowsAfter(h.getMaxRows(), filas.length + 200 - h.getMaxRows());
    var v = filas.map(function (f) { return f.map(function (x, j) { return COLS_FECHA.indexOf(cols[j]) >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(x) ? fechaHoja_(x) : x; }); });
    h.getRange(2, 1, v.length, cols.length).setValues(v);
    SpreadsheetApp.flush();
  });
  if (datos.bitacora) {
    var hm = libro_().getSheetByName('MIGRACION') || libro_().insertSheet('MIGRACION');
    hm.clear();
    hm.getRange(1, 1).setValue('Qué se corrigió al pasar del sistema anterior').setFontWeight('bold').setFontSize(14).setFontColor(COLOR.marca);
    hm.getRange(3, 1, 1, 3).setValues([['TIPO', 'DETALLE', 'FILA EN EL SISTEMA ANTERIOR']]).setFontWeight('bold').setBackground(COLOR.marca).setFontColor('#ffffff');
    hm.getRange(4, 1, datos.bitacora.length, 3).setValues(datos.bitacora).setVerticalAlignment('top').setWrap(true);
    hm.setFrozenRows(3); hm.setColumnWidth(1, 200); hm.setColumnWidth(2, 820); hm.setColumnWidth(3, 180); hm.setHiddenGridlines(true);
  }
  SpreadsheetApp.flush();
}

/** Los archivos del zip se llaman como la referencia del movimiento (por ejemplo, WA-001.jpeg). */
function importarComprobantes() {
  var f = archivoDelLibro_('comprobantes.zip');
  if (!f) throw new Error('No encuentro comprobantes.zip junto al libro.');
  var carpeta = carpeta_('COMPROBANTES'), ya = {}, it = carpeta.getFiles(), url = {};
  while (it.hasNext()) { var x = it.next(); ya[x.getName()] = x.getId(); }
  Utilities.unzip(f.getBlob().setContentType('application/zip')).forEach(function (b) {
    var n = b.getName();
    url[n.replace(/\.\w+$/, '')] = urlArchivo_(ya[n] || carpeta.createFile(b).getId());
  });
  var n = enlazar_(function (v) { return url[v]; });
  f.setTrashed(true);
  console.log(Object.keys(url).length + ' archivos guardados; ' + n + ' movimientos enlazados.');
  return n;
}

/** Cambia el texto de la columna COMPROBANTE según la función dada (devuelve la dirección nueva o nada). */
function enlazar_(fn) {
  var h = hoja_('MOVIMIENTOS'), n = h.getLastRow() - 1, c = col_('MOVIMIENTOS', 'COMPROBANTE'), cambios = 0;
  if (n < 1) return 0;
  var r = h.getRange(2, c, n, 1);
  r.setValues(r.getValues().map(function (f) { var u = txt_(f[0]) && fn(txt_(f[0])); if (u) cambios++; return [u || f[0]]; }));
  marcarCambio_();
  return cambios;
}

/** Trae a Drive los comprobantes que siguen en la página web anterior. Se puede repetir: aprovecha los que ya trajo y guarda el avance por tandas. */
function importarEnlaces() {
  var pend = {}, carpeta = carpeta_('COMPROBANTES'), inicio = Date.now(), ya = {}, it = carpeta.getFiles(), listos = {}, caidos = 0, traidos = 0, n = 0;
  while (it.hasNext()) { var x = it.next(); ya[x.getName().replace(/\.\w+$/, '')] = x.getId(); }
  filas_('MOVIMIENTOS').forEach(function (f) { var u = txt_(f[9]); if (/^https?:\/\//.test(u) && !/google\.com/.test(u)) (pend[u] = pend[u] || []).push(txt_(f[0])); });
  var guardar = function () { if (Object.keys(listos).length) { n += enlazar_(function (v) { return listos[v]; }); SpreadsheetApp.flush(); listos = {}; } };
  var L = Object.keys(pend).filter(function (u) { var id = ya[pend[u].join(' ')]; if (id) listos[u] = urlArchivo_(id); return !id; });
  guardar();
  for (var i = 0; i < L.length && Date.now() - inicio < 270000; i += 15) {
    var tanda = L.slice(i, i + 15), res;
    try { res = UrlFetchApp.fetchAll(tanda.map(function (u) { return {url: encodeURI(decodeURI(u)), muteHttpExceptions: true, followRedirects: true}; })); } catch (e) { console.warn('Tanda ' + i + ': ' + e); continue; }
    res.forEach(function (r, j) {
      var b = r.getResponseCode() === 200 ? r.getBlob() : null, mime = b ? String(b.getContentType()).split(';')[0] : '';
      if (!MIMES_OK[mime]) { caidos++; return; }
      listos[tanda[j]] = urlArchivo_(carpeta.createFile(b.setName(pend[tanda[j]].join(' ') + '.' + MIMES_OK[mime])).getId()); traidos++;
    });
    guardar();
  }
  console.log('Direcciones: ' + Object.keys(pend).length + '. Traídas ahora: ' + traidos + '. No disponibles: ' + caidos + '. Movimientos enlazados: ' + n + '.');
}
