/**
 * DOCUMENTOS — comprobantes, extractos, planes de pago y documentos del fondo en Drive.
 * -------------------------------------------------------------------------------------
 * Los archivos quedan privados en la cuenta del tesorero. La app los entrega solo a quien puede verlos.
 */

var MIMES_OK = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif', 'application/pdf': 'pdf'};

/** Carpeta del sistema (se crea junto al libro si no existe). */
function carpeta_(nombre) {
  var k = 'CARPETA_' + nombre, id = config_(k) || props_().getProperty(k);
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* se vuelve a buscar */ } }
  var padres = DriveApp.getFileById(libro_().getId()).getParents(), padre = padres.hasNext() ? padres.next() : DriveApp.getRootFolder();
  var ya = padre.getFoldersByName(nombre), c = ya.hasNext() ? ya.next() : padre.createFolder(nombre);
  props_().setProperty(k, c.getId());
  return c;
}

/** Valida y guarda un archivo que llega de la app en base64. */
function guardarArchivo_(d, carpeta, nombre) {
  var mime = txt_(d.mime), datos = String(d.archivo || '');
  if (!MIMES_OK[mime]) throw fallo_('Sube una foto o un PDF.');
  if (!datos || datos.length > 11000000) throw fallo_('El archivo es muy grande (máximo 8 MB).');
  var blob = Utilities.newBlob(Utilities.base64Decode(datos), mime, nombre + '.' + MIMES_OK[mime]);
  return {archivo: carpeta.createFile(blob), blob: blob};
}

/** Texto de una imagen o PDF con el OCR de Google Drive (usa un documento temporal que se borra). */
function ocr_(blob) {
  var doc = Drive.Files.create({name: 'lectura-temporal', mimeType: 'application/vnd.google-apps.document', parents: [carpeta_('COMPROBANTES').getId()]}, blob, {ocrLanguage: 'es', fields: 'id'});
  try { return DocumentApp.openById(doc.id).getBody().getText(); }
  finally { try { Drive.Files.remove(doc.id); } catch (e) { try { DriveApp.getFileById(doc.id).setTrashed(true); } catch (x) { /* nada */ } } }
}

var MESES_LARGOS = {enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
  ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, sept: 9, oct: 10, nov: 11, dic: 12, jan: 1, apr: 4, aug: 8, dec: 12};

/** Saca valor, fecha y referencia del texto de un comprobante (Nequi, Bancolombia, Davivienda, DaviPlata, RappiPay, Falabella, Bre-B...). */
function leerComprobante(texto, cuenta) {
  var t = String(texto || ''), res = {valor: null, fecha: null, referencia: '', destinoOk: null}, valores = [], m;
  var re = /\$\s?(\d{1,3}(?:[.,]\d{3})+|\d{4,9})(?:[.,](\d{2}))?(?!\d)/g;
  while ((m = re.exec(t)) !== null) { var v = Number(m[1].replace(/[.,]/g, '')); if (v >= 1000 && v <= 200000000) valores.push(v); }
  if (!valores.length) {
    var re2 = /(?:valor|monto|cu[aá]nto|total)[^\d]{0,30}(\d{1,3}(?:[.,]\d{3})+)/gi;
    while ((m = re2.exec(t)) !== null) valores.push(Number(m[1].replace(/[.,]/g, '')));
  }
  if (valores.length) {
    var veces = {};
    valores.forEach(function (v) { veces[v] = (veces[v] || 0) + 1; });
    res.valor = Number(Object.keys(veces).sort(function (a, b) { return veces[b] - veces[a] || b - a; })[0]);
  }
  var f = null, low = t.toLowerCase(), p;
  p = low.match(/(\d{1,2})\s+(?:de\s+)?([a-zñ]{3,10})\.?,?\s+(?:de\s+|del\s+)?(\d{4})/);
  if (p && MESES_LARGOS[p[2]]) f = [+p[3], MESES_LARGOS[p[2]], +p[1]];
  if (!f) { p = low.match(/([a-zñ]{3,10})\.?\s+(\d{1,2}),?\s+(?:de\s+)?(\d{4})/); if (p && MESES_LARGOS[p[1]]) f = [+p[3], MESES_LARGOS[p[1]], +p[2]]; }
  if (!f) { p = low.match(/(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/); if (p) f = [+p[1], +p[2], +p[3]]; }
  if (!f) { p = low.match(/(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/); if (p) f = [+p[3], +p[2], +p[1]]; }
  if (f && f[1] >= 1 && f[1] <= 12 && f[2] >= 1 && f[2] <= 31) res.fecha = f[0] + '-' + dosD_(f[1]) + '-' + dosD_(f[2]);
  // Referencia: primero las formas propias de cada banco (el OCR suele separar los rótulos de sus valores), luego los rótulos y, si no, el número más largo.
  var sinEquipo = t.replace(/identificador\s+(?:del?\s+)?dispositivo[\s\S]*$/i, '');
  var refs = [/\b(\d{8,}ENT\d{2,}(?:\s*\n\s*\d{6,})?)\b/i, /autorizaci[oó]n\s*[:\n ]\s*(\d{12,}(?:\s+\d{6,})?)\b/i, /comprobante[^\n]*\n?\s*(\d{20,})/i, /\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-?\s*[0-9a-f]{12})\b/i,
    /referencia(?:\s*no\.?)?\s*[:\n ]\s*([A-Z0-9][A-Z0-9-]{5,})/i, /comprobante\s*no\.?\s*[:\n ]?\s*([A-Z0-9]{6,})/i,
    /n[uú]mero de (?:aprobaci[oó]n|transacci[oó]n|comprobante)\s*[:\n ]\s*([A-Z0-9-]{5,})/i, /nro\.? de opera\S*\s*[:\n ]?\s*([0-9A-Z]{8,})/i,
    /autorizaci[oó]n\s*[:\n ]\s*([0-9]{8,})/i, /id transacci[oó]n\s*[:\n ]\s*([0-9A-Z]{8,})/i,
    /de aprobaci[oó]n[\s\S]{0,20}?\b(\d{6,12})\b/i, /n[ro]+\.? de transacci[oó]n[\s\S]{0,30}?\b(\d{6,9})\b/i, /transaction number[\s\S]{0,60}?\b(\d{6,9})\b/i];
  for (var i = 0; i < refs.length && !res.referencia; i++) {
    var x = sinEquipo.match(refs[i]), r = x ? x[1].replace(/\s/g, '').slice(0, 60) : '';
    if (/\d{3}/.test(r) || /^[A-Z]{2}\w{8,}$/.test(r)) res.referencia = r;
  }
  if (!res.referencia) res.referencia = (sinEquipo.match(/\d{14,}/g) || []).sort(function (a, b) { return b.length - a.length; })[0] || '';
  // ¿Fue a la cuenta del fondo? Se busca la llave, el número de cuenta o el nombre del titular (los bancos suelen taparlo con asteriscos).
  if (cuenta && t.trim()) {
    var plano = low.replace(/[^a-z0-9@*]/g, ''), ok = false;
    [cuenta.llave, cuenta.numero].forEach(function (k) { var q = String(k || '').toLowerCase().replace(/[^a-z0-9]/g, ''); if (q.length >= 6 && plano.replace(/@/g, '').indexOf(q) >= 0) ok = true; });
    var w = clave(cuenta.titular).split(' ').filter(function (z) { return z.length > 2; });
    if (w.length >= 2 && new RegExp(w[0].slice(0, 3) + '[A-Z*]*\\s+([A-Z*]+\\s+)?(' + w.slice(1).map(function (z) { return z.slice(0, 3); }).join('|') + ')').test(clave(t))) ok = true;
    res.destinoOk = ok;
  }
  return res;
}

function cuentaFondo_() { return {banco: config_('CUENTA_BANCO'), numero: config_('CUENTA_NUMERO'), llave: config_('CUENTA_LLAVE'), titular: config_('CUENTA_TITULAR')}; }

/** Guarda el comprobante y devuelve lo que se pudo leer de él. */
function accSubirComprobante_(d, ses) {
  var c = CacheService.getScriptCache(), k = 'subidas-' + ses.id + '-' + hoyTxt_(), n = +(c.get(k) || 0);
  if (n >= 60) throw fallo_('Llegaste al máximo de archivos por hoy.');
  c.put(k, String(n + 1), 21600);
  var g = guardarArchivo_(d, carpeta_('COMPROBANTES'), ses.id + ' ' + Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd HH.mm.ss'));
  var texto = '';
  try { texto = ocr_(g.blob); } catch (e) { console.error('OCR: ' + e); }
  var L = leerComprobante(texto, cuentaFondo_());
  if (L.fecha && L.fecha > hoyTxt_()) L.fecha = null;
  if (L.referencia) {
    var rep = estado_().movimientos.filter(function (m) { return m.referencia && clave(m.referencia) === clave(L.referencia); })[0];
    if (rep) L.duplicado = {id: rep.id, fecha: rep.fecha, valor: rep.valor};
  }
  return {id: g.archivo.getId(), lectura: L};
}

function urlArchivo_(id) { return id ? 'https://drive.google.com/file/d/' + id + '/view' : ''; }

/** Comprueba que el archivo sea uno que la app guardó (evita que se cite cualquier archivo de Drive). */
function archivoDe_(id, carpeta) {
  if (!id) return null;
  if (!/^[-\w]{20,}$/.test(id)) throw fallo_('El archivo no es válido.');
  var f, p, raiz = carpeta_(carpeta).getId();
  try { f = DriveApp.getFileById(id); p = f.getParents(); } catch (e) { throw fallo_('No encuentro ese archivo.'); }
  while (p.hasNext()) if (p.next().getId() === raiz) return f;
  throw fallo_('No encuentro ese archivo.');
}

function entregar_(archivo) {
  if (archivo.getSize() > 9000000) throw fallo_('El archivo es muy grande para abrirlo en la app.');
  var b = archivo.getBlob();
  return {nombre: archivo.getName(), mime: b.getContentType(), datos: Utilities.base64Encode(b.getBytes())};
}

/** Comprobante de un movimiento: lo ve quien lo pagó y quienes administran o controlan el fondo. */
function accVerComprobante_(d, ses) {
  var m = estado_().movimientos.filter(function (x) { return x.id === d.movimiento; })[0];
  if (!m || !m.archivo || (!ses.control && m.asociadoId !== ses.id)) throw fallo_('Ese movimiento no tiene un comprobante que puedas ver.');
  try { return entregar_(DriveApp.getFileById(m.archivo)); } catch (e) { throw e.visible ? e : fallo_('No pude abrir el comprobante.'); }
}

/** Documentos del fondo (estatutos, actas…): los ven todos los asociados. */
function accDocumentos_() {
  var L = [], it = carpeta_('DOCUMENTOS').getFiles();
  while (it.hasNext() && L.length < 200) { var f = it.next(); L.push({id: f.getId(), nombre: f.getName().replace(/\.(pdf|jpe?g|png)$/i, ''), mime: f.getMimeType(), fecha: fechaTxt_(f.getLastUpdated())}); }
  return L.sort(function (a, b) { return a.nombre < b.nombre ? -1 : 1; });
}
function accVerDocumento_(d) {
  var f = archivoDe_(d.id, 'DOCUMENTOS');
  if (/^application\/vnd\.google-apps/.test(f.getMimeType())) return {nombre: f.getName() + '.pdf', mime: 'application/pdf', datos: Utilities.base64Encode(f.getAs('application/pdf').getBytes())};
  return entregar_(f);
}
function accSubirDocumento_(d, ses) {
  var nombre = limpiar_(d.nombre, 100).replace(/[\/\\:*?"<>|]/g, ' ') || 'Documento';
  var g = guardarArchivo_(d, carpeta_('DOCUMENTOS'), nombre);
  anotar_(ses.id, 'DOCUMENTO', nombre);
  return {id: g.archivo.getId()};
}

// ===================================================================
// PLAN DE PAGOS Y ESTADO DE CUENTA EN PDF
// ===================================================================

function fechaPlan_(t) { var p = String(t).split('-'); return (+p[2]) + '-' + MESES_MIN[+p[1] - 1].slice(0, 3) + '-' + p[0]; }

/** Plan de pagos en PDF con la plantilla del fondo (documento de Google con marcadores {{…}}). */
function crearPlanPdf_(no) {
  var fp = filaPorId_('PRESTAMOS', no);
  if (!fp) throw fallo_('No existe el préstamo ' + no + '.');
  var a = asociado_(txt_(fp.datos[1])) || {nombre: txt_(fp.datos[1])}, cuotas = filas_('PLAN_CUOTAS').filter(function (f) { return Number(f[0]) === Number(no); })
    .map(function (f) { return {n: Number(f[1]), vence: fechaTxt_(f[2]), capital: num(f[3]), interes: num(f[4])}; }).sort(function (x, y) { return x.n - y.n; });
  if (!cuotas.length) throw fallo_('El préstamo ' + no + ' no tiene plan de cuotas.');
  var plantilla = config_('PLANTILLA_PLAN'), carpeta = carpeta_('PLANES'), nombre = 'PLAN PAGOS ' + a.nombre + ' No ' + no, blob, monto = num(fp.datos[3]);
  if (plantilla) {
    var copia = DriveApp.getFileById(plantilla).makeCopy('temporal ' + nombre, carpeta);
    try {
      var doc = DocumentApp.openById(copia.getId()), cuerpo = doc.getBody(), saldo = monto;
      var pon = function (k, v) { cuerpo.replaceText('\\{\\{' + k + '\\}\\}', String(v)); };
      pon('NOMBREASOCIADO', a.nombre); pon('NÚMERODEPRESTAMO', no); pon('MONTOPRESTAMO', pesosTxt_(monto)); pon('CUOTAS', cuotas.length);
      pon('TIPOAMORTIZACION', txt_(fp.datos[5])); pon('FECHADESEMBOLSO', fechaPlan_(fechaTxt_(fp.datos[2])));
      cuotas.forEach(function (c, i) {
        var k = i + 1; saldo -= c.capital;
        pon('CUOTA' + k, c.n); pon('FECHA' + k, fechaPlan_(c.vence)); pon('MONTO' + k, pesosTxt_(c.capital + c.interes));
        pon('CAPITAL' + k, pesosTxt_(c.capital)); pon('INTERES' + k, pesosTxt_(c.interes)); pon('SALDO' + k, pesosTxt_(Math.max(0, saldo)));
      });
      var tabla = cuerpo.getTables()[0];
      for (var i = tabla.getNumRows() - 1; i > 0; i--) if (/\{\{/.test(tabla.getRow(i).getText())) tabla.removeRow(i);
      doc.saveAndClose();
      blob = copia.getAs('application/pdf');
    } finally { copia.setTrashed(true); }
  } else {
    var s2 = monto;
    blob = pdf_('<h1>Plan de pagos</h1><p><b>' + h_(a.nombre) + '</b><br>Préstamo No. ' + no + ' por ' + pesosTxt_(monto) + '<br>' + cuotas.length + ' cuotas, ' + h_(txt_(fp.datos[5]).toLowerCase()) +
      '<br>Desembolsado el ' + fechaLarga_(fechaTxt_(fp.datos[2])) + '</p>' + tablaHtml_(['Cuota', 'Fecha de pago', 'Monto', 'Capital', 'Intereses', 'Saldo'], cuotas.map(function (c) {
        s2 -= c.capital; return [c.n, fechaLarga_(c.vence), pesosTxt_(c.capital + c.interes), pesosTxt_(c.capital), pesosTxt_(c.interes), pesosTxt_(Math.max(0, s2))];
      })));
  }
  var f = carpeta.createFile(blob.setName(nombre + '.pdf'));
  hoja_('PRESTAMOS').getRange(fp.fila, col_('PRESTAMOS', 'PLAN (PDF)')).setValue(urlArchivo_(f.getId()));
  marcarCambio_();
  return f;
}

/** Plan en PDF: el de siempre si existe; si no, lo crea. Lo ve el dueño del préstamo y quienes administran. */
function accPlanPdf_(d, ses) {
  var fp = filaPorId_('PRESTAMOS', d.prestamo);
  if (!fp || (!ses.control && txt_(fp.datos[1]) !== ses.id)) throw fallo_('No puedes ver ese plan.');
  var id = idArchivo_(fp.datos[9]);
  if (id && !(d.nuevo && ses.tesorero)) { try { return entregar_(DriveApp.getFileById(id)); } catch (e) { /* se vuelve a crear */ } }
  return entregar_(crearPlanPdf_(Number(d.prestamo)));
}

function h_(s) { return txt_(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function tablaHtml_(enc, filas) {
  var esValor = function (v) { return /^[-−]?\$/.test(String(v)); };
  return '<table><tr>' + enc.map(function (e, i) { return '<th' + (filas.length && esValor(filas[0][i]) ? ' class="n"' : '') + '>' + h_(e) + '</th>'; }).join('') + '</tr>' +
    filas.map(function (f) { return '<tr>' + f.map(function (v) { return '<td' + (esValor(v) ? ' class="n"' : '') + '>' + h_(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
}
/** Logo para los PDF: se toma de la app y se guarda en caché. Si no se puede traer, el PDF sale sin logo. */
function logoPdf_() {
  var c = CacheService.getScriptCache(), u = config_('URL_APP'), d = c.get('logo');
  if (d === null && /^https:/.test(u)) {
    try { var r = UrlFetchApp.fetch(u.replace(/\/?$/, '/') + 'iconos/logo-pdf.png', {muteHttpExceptions: true}); d = r.getResponseCode() === 200 ? Utilities.base64Encode(r.getBlob().getBytes()) : ''; } catch (e) { d = ''; }
    c.put('logo', d, d ? 21600 : 600);
  }
  return d ? '<p style="margin:0 0 14pt"><img width="150" src="data:image/png;base64,' + d + '"></p>' : '';
}
function pdf_(cuerpo) {
  return HtmlService.createHtmlOutput('<html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;font-size:11pt;color:#1a1d36}h1{font-size:18pt;color:#2b3480;margin:0 0 4pt}h2{font-size:12.5pt;color:#2b3480;margin:16pt 0 4pt}' +
    'table{border-collapse:collapse;width:100%}th{color:#2b3480;border-bottom:1.5pt solid #2b3480;text-align:left;padding:5pt;font-size:10pt}td{padding:4.5pt 5pt;border-bottom:0.5pt solid #d2d8f1;font-size:10pt}td.n,th.n{text-align:right}p{margin:4pt 0}</style></head><body>' + logoPdf_() + cuerpo + '</body></html>').getAs('application/pdf');
}

/** Nombre de un movimiento como lo ve el asociado en la app. */
function nombreMov_(m) {
  var de = m.periodo ? ' de ' + nombrePeriodo(m.periodo).toLowerCase() : '';
  var N = {'AHORRO': 'Ahorro' + de, 'ADMINISTRACIÓN': 'Administración' + de, 'MULTA': 'Multa' + de, 'CUOTA PRÉSTAMO': 'Cuota del préstamo ' + m.prestamo, 'ABONO A CAPITAL': 'Abono a capital, préstamo ' + m.prestamo,
    'DESEMBOLSO PRÉSTAMO': 'Desembolso del préstamo ' + m.prestamo, 'ANTICIPO': 'Dinero entregado, por devolver', 'DEVOLUCIÓN ANTICIPO': 'Devolución al fondo', 'DISTRIBUCIÓN UTILIDADES': 'Entrega de utilidades', 'RETIRO / LIQUIDACIÓN': 'Retiro del fondo', 'PAGO ADMINISTRACIÓN': 'Pago por administrar'};
  var t = txt_(m.tipo); return N[t] || t.charAt(0) + t.slice(1).toLowerCase();
}

/** Estado de cuenta de un asociado en PDF. */
function accEstadoCuentaPdf_(d, ses) {
  var id = ses.control && d.asociado ? txt_(d.asociado) : ses.id, e = estado_(), a = e.asociados.filter(function (x) { return x.id === id; })[0];
  if (!a) throw fallo_('No existe ese asociado.');
  var vig = e.prestamos.filter(function (p) { return p.asociadoId === id && p.estado !== 'PAGADO'; });
  var mov = e.movimientos.filter(function (m) { return m.asociadoId === id && m.estado === 'VERIFICADO'; }).slice(0, 40);
  var pend = [];
  (e.ahorros[id] || []).forEach(function (p) { var f = Math.max(0, p.obligacion - p.pagado) + p.adminPendiente; if (/VENCIDO|POR PAGAR|^PARCIAL/.test(p.estado) && f > 0) pend.push(['Ahorro de ' + nombrePeriodo(p.periodo).toLowerCase(), fechaLarga_(p.vence), pesosTxt_(f)]); });
  vig.forEach(function (p) { p.cuotas.forEach(function (c) { if (c.pendiente > 0 && (/VENCIDA/.test(c.estado) || (p.proxima && p.proxima.n === c.n))) pend.push(['Cuota ' + c.n + ' del préstamo ' + p.no, fechaLarga_(c.vence), pesosTxt_(c.pendiente)]); }); });
  if (a.anticipo > 0.5) pend.push(['Dinero del fondo por devolver', '', pesosTxt_(a.anticipo)]);
  var html = '<h1>' + h_(e.cfg.nombre) + '</h1><p><b>Estado de cuenta de ' + h_(a.nombre) + '</b><br>Al ' + fechaLarga_(e.hoy) + '. ' + a.cupos + (a.cupos === 1 ? ' cupo' : ' cupos') + '.</p>' +
    tablaHtml_(['Concepto', 'Valor'], [['Ahorros', pesosTxt_(a.ahorros)], ['Utilidades', pesosTxt_(a.utilidades)], ['Capital en el fondo', pesosTxt_(a.acumulado)], ['Deuda por préstamos (capital)', pesosTxt_(a.deudaCapital)], ['Respaldo disponible', pesosTxt_(a.disponible)]]) +
    '<h2>Por pagar</h2>' + (pend.length ? tablaHtml_(['Concepto', 'Vence', 'Valor'], pend) : '<p>No tiene pagos pendientes.</p>') +
    (vig.length ? '<h2>Préstamos vigentes</h2>' + tablaHtml_(['No.', 'Fecha', 'Monto', 'Cuotas pagadas', 'Saldo', 'Estado'], vig.map(function (p) { return [p.no, fechaLarga_(p.fecha), pesosTxt_(p.monto), p.cuotasPagadas + ' de ' + p.totalCuotas, pesosTxt_(p.saldo), p.diasMora > 0 ? 'En mora, ' + p.diasMora + ' días' : p.estado === 'POR VENCER' ? 'Vence pronto' : 'Al día']; })) : '') +
    '<h2>Últimos movimientos</h2>' + tablaHtml_(['Fecha', 'Movimiento', 'Valor'], mov.map(function (m) { return [fechaLarga_(m.fecha), nombreMov_(m), (TIPOS[m.tipo] && TIPOS[m.tipo].sentido < 0 ? '−' : '') + pesosTxt_(m.valor)]; }));
  return {nombre: 'Estado de cuenta ' + a.corto + ' ' + e.hoy + '.pdf', mime: 'application/pdf', datos: Utilities.base64Encode(pdf_(html).getBytes())};
}
