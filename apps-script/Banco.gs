/**
 * BANCO — cargar el extracto, cruzarlo con lo registrado y clasificar lo que falte.
 * --------------------------------------------------------------------------------
 * 1. extractoLeer: guarda el PDF en EXTRACTOS, lo lee con OCR y comprueba que sume lo que dice el banco.
 * 2. extractoGuardar: agrega las líneas nuevas, las cruza con los movimientos, da por verificados los pagos
 *    que aparecen en el banco, registra los intereses de la cuenta y deja la conciliación hecha.
 * 3. bancoClasificar / bancoEnlazar: para las líneas que no se pudieron cruzar solas.
 */

function accExtractoLeer_(d, ses) {
  if (d.mime !== 'application/pdf' && !/^image\//.test(d.mime || '')) throw fallo_('Sube el PDF del extracto.');
  var g = guardarArchivo_(d, carpeta_('EXTRACTOS'), 'Extracto cargado ' + Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd HH.mm.ss'));
  var texto = '';
  try { texto = ocr_(g.blob); } catch (e) { console.error('OCR extracto: ' + e); throw fallo_('No pude leer el PDF. Inténtalo de nuevo en un momento.'); }
  var r = leerExtracto(texto, leerLineas_()), num2 = soloDigitos_(config_('CUENTA_NUMERO'));
  if (r.cuenta && num2 && r.cuenta !== num2) throw fallo_('Ese extracto es de la cuenta ' + r.cuenta + ', no de la cuenta del fondo.');
  if (!r.lineas.length) throw fallo_('No encontré movimientos en ese archivo. ¿Es el extracto de la cuenta?');
  if (r.hasta) g.archivo.setName(txt_(config_('CUENTA_BANCO') || 'Extracto') + ' ' + r.desde.slice(0, 7) + (r.hasta === ultimoDia_(r.hasta) ? '' : ' (hasta el ' + (+r.hasta.slice(8)) + ')') + '.' + MIMES_OK[d.mime]);
  r.nuevas = r.lineas.filter(function (l) { return !l.id; }).length;
  r.id = g.archivo.getId();
  // El saldo con que empieza debe ser el saldo con que terminó el anterior.
  var prev = estado_().conciliacion.filter(function (c) { return /extracto/i.test(c.fuente) && c.fecha < r.desde; }).pop();
  if (prev && r.saldoInicial !== null && Math.abs(prev.real - r.saldoInicial) > 0.011) r.avisos.push('Empieza con ' + pesosTxt_(r.saldoInicial) + ' y el extracto anterior terminó en ' + pesosTxt_(prev.real) + '. Puede faltar un extracto intermedio.');
  return r;
}

function ultimoDia_(f) { var p = f.split('-'); return p[0] + '-' + p[1] + '-' + dosD_(new Date(+p[0], +p[1], 0).getDate()); }
function leerLineas_() { return filas_('BANCO').map(function (f) { return {id: txt_(f[0]), fecha: fechaTxt_(f[1]), clase: txt_(f[2]), valor: num(f[3]), estado: txt_(f[4])}; }); }

/** d = {id (archivo), desde, hasta, saldoInicial, abonos, intereses, retiros, saldoFinal, lineas: [{fecha, clase, valor}]} */
function accExtractoGuardar_(d, ses) {
  var lineas = (d.lineas || []).map(function (l) {
    if (aDia(l.fecha) === null || !Number(l.valor)) throw fallo_('Hay una línea sin fecha o sin valor.');
    return {fecha: textoFecha(aDia(l.fecha)), clase: limpiar_(l.clase || (l.valor > 0 ? 'Depósito desde llave' : 'Envío a otra llave'), 60), valor: red2_(Number(l.valor))};
  });
  var chk = comprobarExtracto({lineas: lineas, abonos: Number(d.abonos), intereses: Number(d.intereses), retiros: Number(d.retiros), saldoFinal: Number(d.saldoFinal), avisos: []});
  if (!chk.cuadra) throw fallo_('Las líneas no suman lo que dice el resumen del extracto. Corrígelas antes de guardar.');
  if (aDia(d.hasta) === null) throw fallo_('Falta la fecha final del extracto.');
  var archivo = archivoDe_(d.id, 'EXTRACTOS'), nombreExt = archivo ? archivo.getName().replace(/\.\w+$/, '') : 'Extracto';
  var res = conCandado_(function () {
    var ya = leerLineas_(), nuevas = lineasNuevas(ya.filter(function (l) { return l.fecha >= d.desde && l.fecha <= d.hasta; }), lineas), cont = {}, filas = [];
    ya.forEach(function (l) { var m = l.id.match(/^B(\d{4})-(\d+)$/); if (m) cont[m[1]] = Math.max(cont[m[1]] || 0, +m[2]); });
    nuevas.forEach(function (l) {
      var k = l.fecha.slice(2, 4) + l.fecha.slice(5, 7);
      cont[k] = (cont[k] || 0) + 1; l.id = 'B' + k + '-' + dosD_(cont[k]);
      filas.push([l.id, fechaHoja_(l.fecha), l.clase, l.valor, '', '', nombreExt, '']);
    });
    var hb = hoja_('BANCO');
    if (filas.length) hb.getRange(hb.getLastRow() + 1, 1, filas.length, 8).setValues(filas);
    // Intereses de la cuenta: se registran solos.
    var intereses = nuevas.filter(function (l) { return l.clase === 'Intereses'; });
    agregarMovimientos_(intereses.map(function (l) {
      return {fecha: l.fecha, tipo: 'RENDIMIENTO BANCARIO', valor: l.valor, concepto: 'Intereses de la cuenta', referencia: l.id, comprobante: urlArchivo_(d.id), origen: 'EXTRACTO', banco: l.id, fechaBanco: l.fecha};
    }), ses.id);
    // Conciliación con el saldo final.
    var hc = hoja_('CONCILIACION'), repetida = filas_('CONCILIACION').some(function (f) { return fechaTxt_(f[0]) === d.hasta && /extracto/i.test(txt_(f[2])); });
    if (!repetida) hc.appendRow([fechaHoja_(d.hasta), Number(d.saldoFinal), 'Extracto ' + nombreExt, '', '', '']);
    marcarCambio_();
    var cruce = cruzarBanco_(ses);
    anotar_(ses.id, 'EXTRACTO', {archivo: nombreExt, lineas: nuevas.length, cruzadas: cruce.cruzadas, intereses: intereses.length});
    return {nuevas: nuevas.length, cruzadas: cruce.cruzadas, verificados: cruce.verificados, intereses: intereses.length};
  });
  var e = estado_(true);
  res.porClasificar = e.banco.length;
  res.conciliacion = e.conciliacion.filter(function (c) { return c.fecha === d.hasta; }).pop() || null;
  return res;
}

/** Une líneas sin movimiento con movimientos sin línea (valor exacto y fecha cercana). Se llama dentro de conCandado_. */
function cruzarBanco_(ses) {
  var usados = {}, movs = filas_('MOVIMIENTOS'), grupos = {}, porId = {};
  movs.forEach(function (f) { txt_(f[15]).split(/[,;]\s*/).forEach(function (b) { if (/^B\d/.test(b)) usados[b] = true; }); });
  var libres = leerLineas_().filter(function (l) { return !usados[l.id] && ['TRASLADO', 'IGNORAR'].indexOf(l.estado) < 0; });
  movs.forEach(function (f) {
    var est = txt_(f[11]), tipo = normalizarTipo(f[2]);
    if (txt_(f[15]) || !tipo || (est !== 'VERIFICADO' && est !== 'POR VERIFICAR')) return;
    var k = (idArchivo_(f[9]) || txt_(f[8]) || txt_(f[0])) + '|' + TIPOS[tipo].sentido;
    var g = grupos[k] = grupos[k] || {clave: k, fecha: fechaTxt_(f[1]), valor: 0, ids: []};
    g.valor += TIPOS[tipo].sentido * num(f[4]); g.ids.push(txt_(f[0])); porId[txt_(f[0])] = est;
  });
  var pares = cruzarLineas(libres, Object.keys(grupos).map(function (k) { return grupos[k]; })), cambios = {}, verificados = 0, fechaDe = {};
  libres.forEach(function (l) { fechaDe[l.id] = l.fecha; });
  pares.forEach(function (p) {
    p.ids.forEach(function (id) {
      cambios[id] = {'BANCO': p.linea, 'FECHA DEL BANCO': fechaDe[p.linea]};
      if (porId[id] === 'POR VERIFICAR') { cambios[id]['ESTADO'] = 'VERIFICADO'; verificados++; }
    });
  });
  if (pares.length) actualizarMovimientos_(cambios, '');
  return {cruzadas: pares.length, verificados: verificados};
}

function lineaLibre_(id) {
  var fl = filaPorId_('BANCO', id);
  if (!fl) throw fallo_('No existe la línea ' + id + '.');
  if (filas_('MOVIMIENTOS').some(function (f) { return txt_(f[15]).split(/[,;]\s*/).indexOf(id) >= 0 && ['ANULADO', 'RECHAZADO'].indexOf(txt_(f[11])) < 0; })) throw fallo_('Esa línea ya está clasificada.');
  return {fila: fl.fila, id: id, fecha: fechaTxt_(fl.datos[1]), clase: txt_(fl.datos[2]), valor: num(fl.datos[3])};
}

/** Registra lo que significa una línea del banco. d = {linea, movimientos: [{tipo, asociadoId, valor, prestamo, periodo, concepto, evento}], comprobante} */
function accBancoClasificar_(d, ses) {
  return conCandado_(function () {
    var l = lineaLibre_(txt_(d.linea));
    if (d.ignorar) {
      hoja_('BANCO').getRange(l.fila, 5, 1, 2).setValues([['IGNORAR', limpiar_(d.nota || 'No cambia el dinero del fondo', 200)]]);
      marcarCambio_(); anotar_(ses.id, 'BANCO', {linea: l.id, ignorada: d.nota || ''});
      return {ids: []};
    }
    var lista = prepararLineas_(d.movimientos || [], ses, l.fecha, true), total = 0;
    lista.forEach(function (m) {
      var s = TIPOS[m.tipo].sentido;
      total += s * m.valor;
      m.banco = l.id; m.fechaBanco = l.fecha; m.origen = 'EXTRACTO'; m.estado = 'VERIFICADO'; m.referencia = m.referencia || l.id; m.comprobante = d.comprobante ? urlArchivo_(archivoDe_(d.comprobante, 'COMPROBANTES').getId()) : '';
    });
    if (Math.abs(total - l.valor) > 0.51) throw fallo_('La línea es por ' + pesosTxt_(l.valor) + ' y lo que escribiste suma ' + pesosTxt_(total) + '.');
    var ids = agregarMovimientos_(lista, ses.id);
    anotar_(ses.id, 'BANCO', {linea: l.id, ids: ids});
    return {ids: ids};
  });
}

/** Une una línea con movimientos que ya estaban registrados. */
function accBancoEnlazar_(d, ses) {
  return conCandado_(function () {
    var l = lineaLibre_(txt_(d.linea)), ids = (d.ids || []).map(txt_), total = 0, cambios = {};
    filas_('MOVIMIENTOS').forEach(function (f) {
      if (ids.indexOf(txt_(f[0])) < 0) return;
      if (/^B\d/.test(txt_(f[15]))) throw fallo_(txt_(f[0]) + ' ya está unido a otra línea.');
      total += TIPOS[normalizarTipo(f[2])].sentido * num(f[4]);
      cambios[txt_(f[0])] = {'BANCO': l.id, 'FECHA DEL BANCO': l.fecha, 'ESTADO': 'VERIFICADO'};
    });
    if (Object.keys(cambios).length !== ids.length || !ids.length) throw fallo_('No encuentro esos movimientos.');
    if (Math.abs(total - l.valor) > 0.51) throw fallo_('La línea es por ' + pesosTxt_(l.valor) + ' y esos movimientos suman ' + pesosTxt_(total) + '.');
    actualizarMovimientos_(cambios, '');
    anotar_(ses.id, 'BANCO', {linea: l.id, enlazados: ids});
    return true;
  });
}
