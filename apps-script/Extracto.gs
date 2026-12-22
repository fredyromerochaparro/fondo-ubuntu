/**
 * EXTRACTO — lectura del extracto de la cuenta y cruce con los movimientos.
 * ------------------------------------------------------------------------
 * Funciones puras (sin hojas ni Drive): reciben el texto que devuelve el OCR y
 * devuelven las líneas, verificadas contra los totales que imprime el banco.
 * Se ejecutan igual en Apps Script y en Node (pruebas).
 */

var MES_EXTRACTO = {ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, sept: 9, set: 9, oct: 10, nov: 11, dic: 12,
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12};

/** Clases de línea: patrón de la descripción y sentido del dinero (1 entra, -1 sale). */
var CLASES_EXTRACTO = [
  {re: 'Dep[oó]sito desde llave', clase: 'Depósito desde llave', signo: 1},
  {re: 'Env[ií]o a (?:otra llave|otro banco|[^\\n$]{3,60})', clase: 'Envío a otra llave', signo: -1},
  {re: 'Env[ií]o de [^\\n$+]{3,60}', clase: 'Envío de otra persona', signo: 1},
  {re: 'Intereses (?:ganados|recibidos)', clase: 'Intereses', signo: 1},
  {re: 'Pago de RappiCard', clase: 'Pago de RappiCard', signo: -1},
  {re: 'Disposici[oó]n de RappiCard', clase: 'Avance de RappiCard', signo: 1},
  {re: 'Transferencia recibida[^\\n$]{0,40}', clase: 'Transferencia recibida', signo: 1},
  {re: 'Transferencia (?:enviada|a )[^\\n$]{0,40}', clase: 'Transferencia enviada', signo: -1},
  {re: 'Recarga[^\\n$]{0,40}', clase: 'Recarga', signo: 1},
  {re: '(?:Devoluci[oó]n|Reversi[oó]n|Reintegro)[^\\n$]{0,40}', clase: 'Devolución', signo: 1},
  {re: 'Retiro(?!s)[^\\n$]{0,40}', clase: 'Retiro', signo: -1},
  {re: 'Compra[^\\n$]{0,40}', clase: 'Compra', signo: -1},
  {re: 'Pago (?!de RappiCard)[^\\n$]{0,40}', clase: 'Pago', signo: -1},
  {re: 'Cobro[^\\n$]{0,40}', clase: 'Cobro', signo: -1}
];

function valorExtracto_(s) {
  s = String(s).replace(/\s/g, '');
  var m = s.match(/^(.*)[.,](\d{2})$/);
  var entero = (m ? m[1] : s).replace(/[.,]/g, '');
  return Number(entero || 0) + (m ? Number(m[2]) / 100 : 0);
}

function red2_(x) { return Math.round(x * 100) / 100; }
function dosD_(n) { return (n < 10 ? '0' : '') + n; }

/**
 * Lee el texto de un extracto. existentes = líneas del sistema [{id, fecha, clase, valor}]: si el mismo mes ya se había
 * cargado en parte, se usan para ubicar mejor las demás. Devuelve {cuenta, desde, hasta, saldoInicial, abonos, intereses,
 * retiros, saldoFinal, lineas: [{id (si ya estaba), fecha, clase, descripcion, valor}], cuadra, avisos}
 */
function leerExtracto(texto, existentes) {
  var t = String(texto || '').replace(/\r/g, '').replace(/[−–—]/g, '-');
  var res = {cuenta: '', desde: '', hasta: '', saldoInicial: null, abonos: 0, intereses: 0, retiros: 0, saldoFinal: null, lineas: [], cuadra: false, avisos: []};
  var c = t.match(/N[uú]mero de cuenta:?\s*(\d{6,14})/i) || t.match(/\b(\d{9,11})\b/);
  if (c) res.cuenta = c[1];

  // Los rótulos del resumen no son movimientos (a veces el OCR los pone después de "Detalles").
  var limpio = t.replace(/Abonos\s+Intereses (?:ganados|recibidos)/ig, 'Abonos').replace(/Intereses (?:ganados|recibidos)\s+Retiros/ig, 'Retiros');
  var ini = limpio.search(/Detalles? de movimientos/i);
  var antes = ini >= 0 ? limpio.slice(0, ini) : '', cuerpo = ini >= 0 ? limpio.slice(ini) : limpio;

  // 1) Fechas, descripciones y valores, cada lista en el orden en que aparecen.
  var fechas = [], m;
  var reF = /\b(\d{1,2})\s+([a-zñ]{3,10})\.?\s+(\d{4})\b/ig;
  while ((m = reF.exec(cuerpo)) !== null) {
    var mes = MES_EXTRACTO[m[2].toLowerCase()];
    if (mes && +m[1] >= 1 && +m[1] <= 31) fechas.push(m[3] + '-' + dosD_(mes) + '-' + dosD_(+m[1]));
  }
  fechas.sort();   // el extracto va en orden de fecha, aunque el OCR lea alguna fila antes de tiempo
  var descs = [];
  var reD = new RegExp(CLASES_EXTRACTO.map(function (k) { return '(' + k.re + ')'; }).join('|'), 'ig');
  while ((m = reD.exec(cuerpo)) !== null) {
    for (var g = 0; g < CLASES_EXTRACTO.length; g++) if (m[g + 1] !== undefined) { descs.push({clase: CLASES_EXTRACTO[g].clase, signo: CLASES_EXTRACTO[g].signo, texto: m[g + 1].trim()}); break; }
  }
  var vals = [];
  var reV = /([+-])?\s*\$\s*(\d[\d.,]*)/g;
  var todo = antes + '\n' + cuerpo;
  while ((m = reV.exec(todo)) !== null) vals.push({signo: m[1] || '', v: valorExtracto_(m[2]), usado: false});

  // 2) Resumen del periodo: saldo anterior (sin signo) seguido de abonos, intereses y retiros, y el saldo final que resulta de sumarlos.
  function hay(x, desdeIdx) { for (var i = 0; i < vals.length; i++) if (i !== desdeIdx && Math.abs(vals[i].v - x) < 0.011 && vals[i].signo !== '-') return true; return false; }
  for (var j = 0; j + 3 < vals.length; j++) {
    if (vals[j].signo) continue;
    var A = vals[j + 1], I = vals[j + 2], R = vals[j + 3];
    if (A.signo === '-' || I.signo === '-' || R.signo === '+') continue;
    if (!A.v && !I.v && !R.v) continue;
    var fin = red2_(vals[j].v + A.v + I.v - R.v);
    if (fin < 0 || !hay(fin, j)) continue;
    res.saldoInicial = vals[j].v; res.abonos = A.v; res.intereses = I.v; res.retiros = R.v; res.saldoFinal = fin;
    [vals[j], A, I, R].forEach(function (x) { x.usado = true; });
    break;
  }
  // Extracto nuevo: "Saldo disponible + bolsillos + bóvedas + garantía = saldo total", con signo.
  if (res.saldoFinal !== null) {
    for (var k = 0; k < vals.length; k++) {
      if (vals[k].usado || vals[k].signo !== '+' || Math.abs(vals[k].v - res.saldoFinal) > 0.011) continue;
      for (var n = 2; n <= 4; n++) {
        if (k - n < 0) break;
        var suma = 0; for (var q = k - n; q < k; q++) suma += vals[q].v;
        if (Math.abs(suma - res.saldoFinal) < 0.011) { for (q = k - n; q <= k; q++) vals[q].usado = true; break; }
      }
    }
  }
  var pos = [], neg = [], orden = [];
  vals.forEach(function (x) { if (x.usado || !x.signo || !x.v) return; (x.signo === '-' ? neg : pos).push(x.v); orden.push(x.signo === '-' ? -x.v : x.v); });

  // 3) Periodo del extracto.
  var per = t.match(/Detalles? de movimientos\s+(?:Del\s+)?(\d{1,2})\s+([a-zñ]{3,10})\.?\s*-\s*(\d{1,2})\s+([a-zñ]{3,10})/i);
  var anio = fechas.length ? fechas[fechas.length - 1].slice(0, 4) : '';
  if (!anio) { var g2 = t.match(/generado el\s+\d{1,2}\s+de\s+[a-zñ]+\s+de\s+(\d{4})/i); if (g2) anio = g2[1]; }
  if (per && anio && MES_EXTRACTO[per[2].toLowerCase()] && MES_EXTRACTO[per[4].toLowerCase()]) {
    res.desde = anio + '-' + dosD_(MES_EXTRACTO[per[2].toLowerCase()]) + '-' + dosD_(+per[1]);
    res.hasta = anio + '-' + dosD_(MES_EXTRACTO[per[4].toLowerCase()]) + '-' + dosD_(+per[3]);
  } else if (fechas.length) { res.desde = fechas[0]; res.hasta = fechas[fechas.length - 1]; }

  // 4) Líneas que ya estaban en el sistema: se apartan de las listas y conservan su número.
  var total = pos.length + neg.length;
  if (fechas.length !== total) res.avisos.push('Leí ' + fechas.length + ' fechas y ' + total + ' valores. Revisa las líneas antes de guardar.');
  var parejas = descs.length === fechas.length;
  (existentes || []).filter(function (x) { return x.fecha >= res.desde && x.fecha <= res.hasta; }).forEach(function (x) {
    var L = x.valor > 0 ? pos : neg, iv = -1, i;
    for (i = 0; i < L.length; i++) if (Math.abs(L[i] - Math.abs(x.valor)) < 0.011) { iv = i; break; }
    var iF = -1;
    for (i = 0; i < fechas.length; i++) if (fechas[i] === x.fecha) { if (iF < 0) iF = i; if (parejas && (descs[i].signo > 0) === (x.valor > 0)) { iF = i; break; } }
    if (iv < 0 || iF < 0) { res.avisos.push('La línea ' + x.id + ' (' + x.fecha + '), que ya estaba cargada, no aparece en este extracto.'); return; }
    L.splice(iv, 1); fechas.splice(iF, 1); if (parejas) descs.splice(iF, 1);
    for (i = 0; i < orden.length; i++) if (Math.abs(orden[i] - x.valor) < 0.011) { orden.splice(i, 1); break; }
    res.lineas.push({id: x.id, fecha: x.fecha, clase: x.clase, descripcion: '', valor: x.valor});
  });

  // 5) Emparejar las demás: la i-ésima fecha con la i-ésima descripción, y el valor según el sentido de la descripción.
  var usarSentido = parejas && descs.filter(function (d) { return d.signo > 0; }).length === pos.length;
  var filas = Math.max(fechas.length, orden.length), ultima = res.desde;
  for (var f = 0; f < filas; f++) {
    var d = descs[f] || {clase: '', texto: '', signo: 0};
    var v = usarSentido ? (d.signo > 0 ? pos.shift() : -neg.shift()) : orden[f];
    if (v === undefined || isNaN(v)) v = 0;
    if (!usarSentido && v && (d.signo > 0) !== (v > 0)) d = {clase: v > 0 ? 'Depósito desde llave' : 'Envío a otra llave', texto: '', signo: 0};
    ultima = fechas[f] || ultima;
    res.lineas.push({fecha: ultima, clase: d.clase, descripcion: d.texto, valor: v});
  }
  res.lineas.sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0; });
  comprobarExtracto(res);
  return res;
}

/** Compara las líneas con los totales del extracto (también se usa después de corregirlas a mano). */
function comprobarExtracto(res) {
  var ab = 0, inte = 0, re = 0;
  res.lineas.forEach(function (l) { if (l.valor < 0) re -= l.valor; else if (l.clase === 'Intereses') inte += l.valor; else ab += l.valor; });
  res.sumas = {abonos: red2_(ab), intereses: red2_(inte), retiros: red2_(re)};
  if (res.saldoFinal === null) { res.cuadra = false; res.avisos.push('No pude leer el resumen del extracto (saldos y totales).'); return res; }
  res.cuadra = Math.abs(ab + inte - res.abonos - res.intereses) < 0.02 && Math.abs(re - res.retiros) < 0.02;
  if (!res.cuadra) res.avisos.push('Las líneas no suman lo que dice el resumen del extracto. Revisa los valores marcados.');
  return res;
}

/** Líneas leídas que todavía no están en el sistema (un extracto parcial se puede volver a cargar completo). */
function lineasNuevas(existentes, leidas) {
  var cuenta = {};
  function k(l) { return l.fecha + '|' + red2_(l.valor).toFixed(2); }
  existentes.forEach(function (l) { cuenta[k(l)] = (cuenta[k(l)] || 0) + 1; });
  return leidas.filter(function (l) { if (cuenta[k(l)] > 0) { cuenta[k(l)]--; return false; } return true; });
}

function diasEntre_(a, b) { return Math.round((Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10)) - Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10))) / 86400000); }

/**
 * Cruza líneas del banco sin movimiento con movimientos sin línea. Los movimientos de un mismo comprobante
 * se comparan por su suma. Solo une cuando el valor es exacto y la fecha del banco está entre 2 días antes y
 * 6 después; si hay varios candidatos iguales, los asigna en orden de fecha.
 * grupos = [{clave, fecha, valor (con signo), ids}] → devuelve [{linea, clave, ids}]
 */
function cruzarLineas(lineas, grupos) {
  var pares = [];
  lineas.forEach(function (l, li) {
    grupos.forEach(function (g, gi) {
      var d = diasEntre_(l.fecha, g.fecha);
      if (Math.abs(l.valor - g.valor) < 0.51 && d >= -2 && d <= 6) pares.push({li: li, gi: gi, costo: (d >= 0 ? d : 1.5 - d), orden: li * 1000 + gi});
    });
  });
  pares.sort(function (a, b) { return a.costo - b.costo || a.orden - b.orden; });
  var uL = {}, uG = {}, sal = [];
  pares.forEach(function (p) {
    if (uL[p.li] || uG[p.gi]) return;
    uL[p.li] = uG[p.gi] = true;
    sal.push({linea: lineas[p.li].id, clave: grupos[p.gi].clave, ids: grupos[p.gi].ids});
  });
  return sal;
}

if (typeof module !== 'undefined') module.exports = {leerExtracto: leerExtracto, comprobarExtracto: comprobarExtracto, lineasNuevas: lineasNuevas, cruzarLineas: cruzarLineas};
