/**
 * MOTOR CONTABLE del fondo de ahorro
 * ---------------------------------------------------
 * Funciones puras: reciben los datos de entrada (asociados, movimientos,
 * préstamos, plan de cuotas, multas, líneas del banco, configuración) y devuelven
 * todos los estados calculados. No leen ni escriben hojas: eso lo hace Datos.gs.
 * Se ejecuta igual en Apps Script (V8) y en Node (pruebas).
 *
 * Fechas: se manejan como "número de día" (días desde 1970-01-01, UTC),
 * para evitar problemas de zona horaria. Periodos: texto 'AAAA-MM'.
 */

// ===================================================================
// 1. UTILIDADES
// ===================================================================

var MESES_ES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO',
  'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
var MESES_CORTOS = {ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8,
  sep: 9, sept: 9, set: 9, oct: 10, nov: 11, dic: 12};

function dnDesdeYMD(y, m, d) { return Math.round(Date.UTC(y, m - 1, d) / 86400000); }

function ymdDesdeDn(dn) {
  var dt = new Date(dn * 86400000);
  return {y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate()};
}

function textoFecha(dn) {
  if (dn === null || dn === undefined || dn === '') return '';
  var f = ymdDesdeDn(dn);
  return f.y + '-' + (f.m < 10 ? '0' : '') + f.m + '-' + (f.d < 10 ? '0' : '') + f.d;
}

/** Convierte Date, número de día, 'AAAA-MM-DD', 'DD/MM/AAAA' o '10-feb-2025' a número de día. */
function aDia(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Math.round(v);
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (isNaN(v.getTime())) return null;
    // En Apps Script la fecha llega en la zona del script: se toman sus componentes locales.
    return dnDesdeYMD(v.getFullYear(), v.getMonth() + 1, v.getDate());
  }
  var s = String(v).trim().toLowerCase();
  var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return dnDesdeYMD(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return dnDesdeYMD(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[-\s]([a-zñ]+)\.?[-\s](\d{4})/);
  if (m && MESES_CORTOS[m[2]]) return dnDesdeYMD(+m[3], MESES_CORTOS[m[2]], +m[1]);
  return null;
}

function periodoDeDia(dn) { var f = ymdDesdeDn(dn); return f.y + '-' + (f.m < 10 ? '0' : '') + f.m; }
function periodoIndice(p) { var a = String(p).split('-'); return (+a[0]) * 12 + (+a[1] - 1); }
function periodoDesdeIndice(i) { var y = Math.floor(i / 12), m = i % 12 + 1; return y + '-' + (m < 10 ? '0' : '') + m; }
function nombrePeriodo(p) { var a = String(p).split('-'); return MESES_ES[+a[1] - 1] + ' ' + a[0]; }

/** Suma n meses a una fecha conservando el día (o el último día del mes). */
function sumarMeses(dn, n) {
  var f = ymdDesdeDn(dn);
  var mi = f.y * 12 + (f.m - 1) + n;
  var y = Math.floor(mi / 12), m = mi % 12 + 1;
  var ultimo = ymdDesdeDn(dnDesdeYMD(y, m + 1, 1) - 1).d;
  return dnDesdeYMD(y, m, Math.min(f.d, ultimo));
}

function num(v) {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return v;
  var s = String(v).replace(/\$/g, '').replace(/\s/g, '');
  if (/^-?0[.,]\d+$/.test(s)) return parseFloat(s.replace(',', '.'));   // 0.025 es un decimal, no 25
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
  var x = parseFloat(s);
  return isNaN(x) ? 0 : x;
}

function r0(x) { return Math.round(x); }
function texto(v) { return (v === null || v === undefined) ? '' : String(v).trim(); }
function mayus(v) { return texto(v).toUpperCase(); }

/** Normaliza un texto para comparar (sin tildes, mayúsculas, espacios simples). */
function clave(v) {
  return mayus(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
}

// ===================================================================
// 2. CONFIGURACIÓN
// ===================================================================

var CONFIG_DEFECTO = {
  NOMBRE_FONDO: 'Fondo de ahorro',
  FECHA_INICIO: '2025-02-01',
  DIA_LIMITE_AHORRO: 10,
  TASA_INTERES_MENSUAL: 0.025,
  MULTA_AHORRO_PCT: 0.10,
  MULTAS_AUTO_DESDE: '2027-01',
  MESES_EXENTOS: '12',
  FONDO_SOLIDARIDAD_PCT: 0.02,
  DESCUENTO_RETIRO_PCT: 0.10,
  TOLERANCIA_REDONDEO: 1000,
  DIAS_AVISO_VENCIMIENTO: 5,
  MAX_CUPOS_POR_ASOCIADO: 4
};

function leerConfig(pares) {
  var c = {};
  for (var k in CONFIG_DEFECTO) c[k] = CONFIG_DEFECTO[k];
  (pares || []).forEach(function (p) { if (p && texto(p[0])) c[texto(p[0])] = p[1]; });
  c.DIA_LIMITE_AHORRO = num(c.DIA_LIMITE_AHORRO) || 10;
  c.TASA_INTERES_MENSUAL = num(c.TASA_INTERES_MENSUAL);
  c.MULTA_AHORRO_PCT = num(c.MULTA_AHORRO_PCT);
  c.FONDO_SOLIDARIDAD_PCT = num(c.FONDO_SOLIDARIDAD_PCT);
  c.DESCUENTO_RETIRO_PCT = num(c.DESCUENTO_RETIRO_PCT);
  c.TOLERANCIA_REDONDEO = num(c.TOLERANCIA_REDONDEO);
  c.DIAS_AVISO_VENCIMIENTO = num(c.DIAS_AVISO_VENCIMIENTO) || 5;
  c.inicioDn = aDia(c.FECHA_INICIO);
  c.periodoInicio = periodoDeDia(c.inicioDn);
  c.multasDesde = normalizarPeriodo(c.MULTAS_AUTO_DESDE) || '2999-12';
  c.mesesExentos = String(c.MESES_EXENTOS).split(/[,;\s]+/).filter(String).map(Number);
  return c;
}

function normalizarPeriodo(v) {
  if (!v && v !== 0) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return periodoDeDia(aDia(v));
  var s = texto(v);
  var m = s.match(/^(\d{4})-(\d{1,2})/);
  if (m) return m[1] + '-' + (+m[2] < 10 ? '0' : '') + (+m[2]);
  var d = aDia(s);
  return d === null ? '' : periodoDeDia(d);
}

/** Valor del cupo vigente para un periodo, según el historial CUPO_VALOR. */
function valorCupo(historial, periodo) {
  var idx = periodoIndice(periodo), val = 0, mejor = -1;
  historial.forEach(function (h) {
    var i = periodoIndice(h.desde);
    if (i <= idx && i > mejor) { mejor = i; val = h.valor; }
  });
  return val;
}

/** Pago por administrar vigente para un periodo (por cupo), según el historial CUPO_VALOR. */
function adminCupo(historial, periodo) {
  return valorCupo(historial.map(function (h) { return {desde: h.desde, valor: h.admin || 0}; }), periodo);
}

/** Cupos de un asociado en un periodo: el último cambio registrado o, si no hay, los iniciales. */
function cuposEn(a, periodo) {
  if (!a.cambios || !a.cambios.length) return a.cupos;
  var idx = periodoIndice(periodo), val = a.cupos, mejor = -1;
  a.cambios.forEach(function (c) {
    var i = periodoIndice(c.desde);
    if (i <= idx && i > mejor) { mejor = i; val = c.cupos; }
  });
  return val;
}

// ===================================================================
// 3. TIPOS DE MOVIMIENTO
// ===================================================================

var TIPOS = {
  'AHORRO': {sentido: 1, grupo: 'AHORROS'},
  'CUOTA PRÉSTAMO': {sentido: 1, grupo: 'PRÉSTAMOS'},
  'ABONO A CAPITAL': {sentido: 1, grupo: 'PRÉSTAMOS'},
  'MULTA': {sentido: 1, grupo: 'MULTAS'},
  'INGRESO EVENTO': {sentido: 1, grupo: 'EVENTOS'},
  'OTRO INGRESO': {sentido: 1, grupo: 'OTROS'},
  'DESEMBOLSO PRÉSTAMO': {sentido: -1, grupo: 'PRÉSTAMOS'},
  'GASTO EVENTO': {sentido: -1, grupo: 'EVENTOS'},
  'GASTO DEL FONDO': {sentido: -1, grupo: 'GASTOS'},
  'DISTRIBUCIÓN UTILIDADES': {sentido: -1, grupo: 'DISTRIBUCIONES'},
  'RETIRO / LIQUIDACIÓN': {sentido: -1, grupo: 'RETIROS'},
  'ADMINISTRACIÓN': {sentido: 1, grupo: 'ADMINISTRACIÓN'},
  'PAGO ADMINISTRACIÓN': {sentido: -1, grupo: 'ADMINISTRACIÓN'},
  'RENDIMIENTO BANCARIO': {sentido: 1, grupo: 'OTROS'},
  'ANTICIPO': {sentido: -1, grupo: 'ANTICIPOS'},
  'DEVOLUCIÓN ANTICIPO': {sentido: 1, grupo: 'ANTICIPOS'},
  'POR ACLARAR (ENTRA)': {sentido: 1, grupo: 'POR ACLARAR'},
  'POR ACLARAR (SALE)': {sentido: -1, grupo: 'POR ACLARAR'},
  'AJUSTE INGRESO': {sentido: 1, grupo: 'AJUSTES'},
  'AJUSTE EGRESO': {sentido: -1, grupo: 'AJUSTES'}
};

function normalizarTipo(t) {
  var k = clave(t);
  var mapa = {
    'AHORRO': 'AHORRO', 'AHORRO MENSUAL': 'AHORRO',
    'CUOTA PRESTAMO': 'CUOTA PRÉSTAMO', 'CUOTA': 'CUOTA PRÉSTAMO',
    'ABONO': 'ABONO A CAPITAL', 'ABONO A CAPITAL': 'ABONO A CAPITAL',
    'MULTA': 'MULTA', 'PAGO MULTA': 'MULTA',
    'INGRESO EVENTO': 'INGRESO EVENTO', 'GASTO EVENTO': 'GASTO EVENTO',
    'OTRO INGRESO': 'OTRO INGRESO', 'GASTO DEL FONDO': 'GASTO DEL FONDO', 'GASTO': 'GASTO DEL FONDO',
    'DESEMBOLSO PRESTAMO': 'DESEMBOLSO PRÉSTAMO', 'DESEMBOLSO': 'DESEMBOLSO PRÉSTAMO',
    'DISTRIBUCION UTILIDADES': 'DISTRIBUCIÓN UTILIDADES',
    'RETIRO / LIQUIDACION': 'RETIRO / LIQUIDACIÓN', 'RETIRO': 'RETIRO / LIQUIDACIÓN', 'LIQUIDACION': 'RETIRO / LIQUIDACIÓN',
    'ADMINISTRACION': 'ADMINISTRACIÓN', 'PAGO ADMINISTRACION': 'PAGO ADMINISTRACIÓN',
    'RENDIMIENTO BANCARIO': 'RENDIMIENTO BANCARIO', 'RENDIMIENTO': 'RENDIMIENTO BANCARIO',
    'ANTICIPO': 'ANTICIPO', 'DEVOLUCION ANTICIPO': 'DEVOLUCIÓN ANTICIPO', 'DEVOLUCION': 'DEVOLUCIÓN ANTICIPO',
    'POR ACLARAR (ENTRA)': 'POR ACLARAR (ENTRA)', 'POR ACLARAR (SALE)': 'POR ACLARAR (SALE)',
    'AJUSTE INGRESO': 'AJUSTE INGRESO', 'AJUSTE EGRESO': 'AJUSTE EGRESO'
  };
  return mapa[k] || '';
}

// ===================================================================
// 4. MOTOR DE PRÉSTAMOS
// ===================================================================

/**
 * Procesa un préstamo: interés sobre saldo, pagos aplicados en orden
 * (primero intereses y luego capital de la cuota más antigua) y abonos a
 * capital que reducen proporcionalmente el capital de las cuotas futuras.
 */
function procesarPrestamo(p, plan, pagos, cfg, hoy) {
  var tol = cfg.TOLERANCIA_REDONDEO;
  var tasa = p.tasa;
  var cuotas = plan.slice().sort(function (a, b) { return a.n - b.n; }).map(function (c) {
    var ip = (c.interes === null || c.interes === undefined || c.interes === '' || isNaN(c.interes)) ? null : Number(c.interes);
    return {n: c.n, vence: c.vence, capProg: c.capital, cap: c.capital, intProg: ip, int: 0,
      pInt: 0, pCap: 0, fechaPagoTotal: null, iniciada: false, pagos: []};
  });
  // Saldo programado antes de cada cuota (para escalar el interés pactado si hay abonos).
  for (var q = 0; q < cuotas.length; q++) {
    var sp = 0;
    for (var w = q; w < cuotas.length; w++) sp += cuotas[w].capProg;
    cuotas[q].saldoProg = sp;
  }
  var alertas = [];
  var sumaCap = cuotas.reduce(function (s, c) { return s + c.cap; }, 0);
  if (Math.abs(sumaCap - p.monto) > 1) {
    alertas.push({sev: 'ALTA', tipo: 'PLAN INCONSISTENTE', detalle: 'El capital del plan de cuotas suma ' +
      r0(sumaCap) + ' y el monto prestado es ' + r0(p.monto) + '.'});
  }

  function recalcularIntereses(desdeIdx, fechaAbono) {
    // Interés de la cuota j: el pactado en el plan (si lo tiene), escalado por el saldo que
    // queda después de los abonos; si el plan no lo trae, saldo antes de la cuota × tasa.
    for (var j = desdeIdx; j < cuotas.length; j++) {
      if (cuotas[j].iniciada) continue;
      if (fechaAbono !== undefined && cuotas[j].vence < fechaAbono) continue;   // interés ya causado: un abono posterior no lo borra
      var saldoAntes = 0;
      for (var k = j; k < cuotas.length; k++) saldoAntes += cuotas[k].cap - cuotas[k].pCap;
      if (cuotas[j].intProg !== null) {
        cuotas[j].int = cuotas[j].saldoProg > 0 ? r0(cuotas[j].intProg * saldoAntes / cuotas[j].saldoProg) : cuotas[j].intProg;
      } else {
        cuotas[j].int = r0(saldoAntes * tasa);
      }
    }
  }
  recalcularIntereses(0);

  var excedente = 0, interesesCobrados = 0, capitalCobrado = 0, abonos = 0;
  var detalleIntereses = []; // {fecha, valor} para repartir rendimientos
  var ordenados = pagos.slice().sort(function (a, b) { return a.fecha - b.fecha || a.orden - b.orden; });

  ordenados.forEach(function (pg) {
    var resto = pg.valor;
    if (pg.tipo === 'ABONO A CAPITAL') {
      // Capital pendiente de cuotas que aún no vencen (si no hay, de las vencidas).
      var futuras = cuotas.filter(function (c) { return c.vence >= pg.fecha && (c.cap - c.pCap) > 0.5; });
      if (!futuras.length) futuras = cuotas.filter(function (c) { return (c.cap - c.pCap) > 0.5; });
      var capFuturo = futuras.reduce(function (s, c) { return s + (c.cap - c.pCap); }, 0);
      var aplicar = Math.min(resto, capFuturo);
      if (capFuturo > 0 && aplicar > 0) {
        var factor = (capFuturo - aplicar) / capFuturo;
        futuras.forEach(function (c) {
          var pendiente = c.cap - c.pCap;
          c.cap = c.pCap + pendiente * factor;
        });
        capitalCobrado += aplicar; abonos += aplicar; resto -= aplicar;
        // Desde la primera cuota que no ha recibido pagos (las iniciadas conservan su interés).
        recalcularIntereses(0, pg.fecha);
      }
      // Si sobra, se aplica como pago ordinario a intereses pendientes.
    }
    for (var i = 0; i < cuotas.length && resto > 0.0001; i++) {
      var c = cuotas[i];
      var faltaInt = c.int - c.pInt, faltaCap = c.cap - c.pCap;
      if (faltaInt + faltaCap <= 0.0001) continue;
      c.iniciada = true;
      var aInt = Math.min(resto, Math.max(0, faltaInt));
      c.pInt += aInt; resto -= aInt; interesesCobrados += aInt;
      if (aInt > 0) detalleIntereses.push({fecha: pg.fecha, valor: aInt, movId: pg.id});
      var aCap = Math.min(resto, Math.max(0, faltaCap));
      c.pCap += aCap; resto -= aCap; capitalCobrado += aCap;
      c.pagos.push({mov: pg.id, fecha: pg.fecha, valor: aInt + aCap});
      if ((c.int - c.pInt) + (c.cap - c.pCap) <= tol && c.fechaPagoTotal === null) c.fechaPagoTotal = pg.fecha;
    }
    if (resto > 0.0001) excedente += resto;
  });

  // Estado de cada cuota
  var vencido = 0, pendienteTotal = 0, capPend = 0, primeraVencida = null, proxima = null, pagadas = 0;
  cuotas.forEach(function (c) {
    c.valor = c.cap + c.int;
    c.pagado = c.pInt + c.pCap;
    c.pendiente = Math.max(0, c.valor - c.pagado);
    capPend += Math.max(0, c.cap - c.pCap);
    pendienteTotal += c.pendiente;
    if (c.pendiente <= tol) {
      c.estado = (c.fechaPagoTotal !== null && c.fechaPagoTotal > c.vence) ? 'PAGADA CON RETRASO' : 'PAGADA';
      if (c.valor <= 0.5) c.estado = 'SIN SALDO';
      pagadas++;
      c.diasMora = (c.fechaPagoTotal !== null && c.fechaPagoTotal > c.vence) ? c.fechaPagoTotal - c.vence : 0;
    } else if (c.vence < hoy) {
      c.estado = c.pagado > 0 ? 'VENCIDA PARCIAL' : 'VENCIDA';
      c.diasMora = hoy - c.vence;
      vencido += c.pendiente;
      if (primeraVencida === null) primeraVencida = c;
    } else {
      c.estado = c.pagado > 0 ? 'PARCIAL' : 'PENDIENTE';
      c.diasMora = 0;
      if (proxima === null) proxima = c;
    }
  });

  var estado, dias = 0;
  if (pendienteTotal <= tol) estado = 'PAGADO';
  else if (primeraVencida) { dias = primeraVencida.diasMora; estado = dias > 30 ? 'MORA MAYOR A 30 DÍAS' : 'EN MORA'; }
  else if (proxima && proxima.vence - hoy <= cfg.DIAS_AVISO_VENCIMIENTO) estado = 'POR VENCER';
  else estado = 'AL DÍA';

  var fechaCancelacion = null;
  if (estado === 'PAGADO') {
    ordenados.forEach(function (pg) { fechaCancelacion = pg.fecha; });
  }

  return {
    p: p, cuotas: cuotas, estado: estado, diasMora: dias, valorVencido: vencido,
    capitalPendiente: capPend, saldoTotal: pendienteTotal,
    interesesCobrados: interesesCobrados, capitalCobrado: capitalCobrado, abonos: abonos,
    excedente: excedente, detalleIntereses: detalleIntereses, cuotasPagadas: pagadas,
    proxima: proxima, primeraVencida: primeraVencida, fechaCancelacion: fechaCancelacion,
    totalPagado: interesesCobrados + capitalCobrado + excedente,
    interesesProyectados: cuotas.reduce(function (s, c) { return s + c.int; }, 0),
    alertas: alertas
  };
}

/** Genera el plan de un préstamo nuevo (cuotas mensuales el mismo día de cada mes). */
function generarPlan(monto, numCuotas, tipo, fechaDesembolso, mesesGracia, tasa) {
  var plan = [], gracia = mesesGracia || 0, n = numCuotas + gracia;
  var t = clave(tipo);
  var capBase = Math.floor(monto / numCuotas);
  var acumulado = 0;
  for (var i = 1; i <= n; i++) {
    var cap = 0;
    if (t === 'SOLO INTERESES' || t === 'INTERESES') {
      cap = (i === n) ? monto : 0;
    } else if (i > gracia) {
      var k = i - gracia;
      cap = (k === numCuotas) ? monto - acumulado : capBase;
    }
    acumulado += cap;
    plan.push({n: i, vence: sumarMeses(fechaDesembolso, i), capital: cap});
  }
  // Interés de cada cuota: saldo antes de la cuota × tasa (si se conoce la tasa).
  if (tasa !== undefined && tasa !== null && tasa !== '') {
    var saldo = monto;
    plan.forEach(function (c) { c.interes = r0(saldo * Number(tasa)); saldo -= c.capital; });
  }
  return plan;
}

// ===================================================================
// 5. MOTOR DE AHORROS
// ===================================================================

function estaActivo(a, dn) {
  if (a.ingreso !== null && dn < a.ingreso) return false;
  if (a.retiro !== null && dn > a.retiro) return false;
  return true;
}

function procesarAhorros(asociados, pagosPorAsociado, historialCupo, cfg, hoy) {
  var tol = cfg.TOLERANCIA_REDONDEO;
  var perHoy = periodoIndice(periodoDeDia(hoy));
  var res = {};
  asociados.forEach(function (a) {
    var inicio = Math.max(periodoIndice(cfg.periodoInicio), a.ingreso !== null ? periodoIndice(periodoDeDia(a.ingreso)) : 0);
    var fin = a.retiro !== null ? Math.min(perHoy, periodoIndice(periodoDeDia(a.retiro))) : perHoy;
    var periodos = {}, orden = [];
    function asegurar(idx) {
      var p = periodoDesdeIndice(idx);
      if (!periodos[p]) {
        var mes = idx % 12 + 1;
        var exento = cfg.mesesExentos.indexOf(mes) >= 0;
        var y = Math.floor(idx / 12);
        periodos[p] = {periodo: p, idx: idx, exento: exento,
          obligacion: exento ? 0 : cuposEn(a, p) * valorCupo(historialCupo, p),
          vence: dnDesdeYMD(y, mes, cfg.DIA_LIMITE_AHORRO), pagado: 0, fechaCompleto: null, pagos: []};
        orden.push(p);
      }
      return periodos[p];
    }
    for (var i = inicio; i <= fin; i++) asegurar(i);

    var pagos = (pagosPorAsociado[a.id] || []).slice().sort(function (x, y) { return x.fecha - y.fecha || x.orden - y.orden; });
    var alertas = [];
    pagos.forEach(function (pg) {
      var resto = pg.valor;
      function aplicar(per) {
        if (resto <= 0.0001 || per.exento) return;
        var falta = per.obligacion - per.pagado;
        if (falta <= 0.0001) return;
        var x = Math.min(resto, falta);
        per.pagado += x; resto -= x;
        per.pagos.push({mov: pg.id, fecha: pg.fecha, valor: x});
        if (per.obligacion - per.pagado <= tol && per.fechaCompleto === null) per.fechaCompleto = pg.fecha;
      }
      if (pg.periodo) {
        var pi = periodoIndice(pg.periodo);
        if (pi < inicio) {
          alertas.push({sev: 'MEDIA', tipo: 'AHORRO FUERA DE PERIODO', detalle: 'Pago ' + pg.id + ' indica ' + pg.periodo + ', antes del ingreso.'});
        } else {
          var per = asegurar(pi);
          if (per.exento) alertas.push({sev: 'MEDIA', tipo: 'AHORRO EN MES EXENTO', detalle: 'Pago ' + pg.id + ' indica ' + nombrePeriodo(pg.periodo) + ', que está exento.'});
          aplicar(per);
        }
      }
      // Sobrante (o pago sin periodo): a los periodos más antiguos pendientes y luego adelantados.
      var guard = 0;
      while (resto > 0.0001 && guard < 240) {
        orden.sort(function (x, y) { return periodos[x].idx - periodos[y].idx; });
        var pendiente = null;
        for (var k = 0; k < orden.length; k++) {
          var pp = periodos[orden[k]];
          if (!pp.exento && pp.obligacion - pp.pagado > 0.0001) { pendiente = pp; break; }
        }
        if (!pendiente) {
          var ultimo = periodos[orden[orden.length - 1]].idx;
          pendiente = asegurar(ultimo + 1);
          if (pendiente.exento) { guard++; continue; }
          if (pendiente.obligacion <= 0) break;
        }
        aplicar(pendiente);
        guard++;
      }
      if (resto > 0.0001) alertas.push({sev: 'MEDIA', tipo: 'AHORRO SIN APLICAR', detalle: 'Sobran ' + r0(resto) + ' del pago ' + pg.id + '.'});
    });

    orden.sort(function (x, y) { return periodos[x].idx - periodos[y].idx; });
    var lista = orden.map(function (k) {
      var per = periodos[k];
      if (per.exento) per.estado = 'EXENTO';
      else if (per.obligacion - per.pagado <= tol) per.estado = per.fechaCompleto > per.vence ? 'PAGADO TARDE' : 'PAGADO';
      else if (per.idx > perHoy) per.estado = per.pagado > 0 ? 'ADELANTO PARCIAL' : 'FUTURO';
      else if (hoy > per.vence) per.estado = per.pagado > 0 ? 'VENCIDO PARCIAL' : 'VENCIDO';
      else per.estado = per.pagado > 0 ? 'PARCIAL' : 'POR PAGAR';
      per.pendiente = Math.max(0, per.obligacion - per.pagado);
      per.diasRetraso = per.fechaCompleto !== null && per.fechaCompleto > per.vence ? per.fechaCompleto - per.vence :
        ((per.estado === 'VENCIDO' || per.estado === 'VENCIDO PARCIAL') ? hoy - per.vence : 0);
      return per;
    });
    var totalPagado = pagos.reduce(function (s, x) { return s + x.valor; }, 0);
    res[a.id] = {periodos: lista, totalPagado: totalPagado,
      vencido: lista.filter(function (x) { return x.estado === 'VENCIDO' || x.estado === 'VENCIDO PARCIAL'; })
        .reduce(function (s, x) { return s + x.pendiente; }, 0),
      alertas: alertas};
  });
  return res;
}

// ===================================================================
// 6. MOTOR DE MULTAS
// ===================================================================

function procesarMultas(asociados, ahorros, pagosMulta, ajustes, cfg, hoy) {
  var multas = [], porId = {};
  function agregar(m) { if (porId[m.id]) return porId[m.id]; m.pagado = 0; m.pagos = []; multas.push(m); porId[m.id] = m; return m; }
  var desde = periodoIndice(cfg.multasDesde);

  // a) Causación automática por pago extemporáneo del ahorro.
  asociados.forEach(function (a) {
    (ahorros[a.id] ? ahorros[a.id].periodos : []).forEach(function (per) {
      if (per.exento || per.idx < desde || per.obligacion <= 0) return;
      var tarde = (per.fechaCompleto !== null && per.fechaCompleto > per.vence) ||
        (per.fechaCompleto === null && hoy > per.vence);
      if (!tarde) return;
      agregar({id: 'MA-' + a.id + '-' + per.periodo, asociadoId: a.id, periodo: per.periodo,
        causal: 'PAGO EXTEMPORÁNEO AHORRO', fecha: per.vence + 1, valor: r0(per.obligacion * cfg.MULTA_AHORRO_PCT),
        origen: 'AUTOMÁTICA', estado: ''});
    });
  });

  // b) Causaciones y condonaciones manuales.
  ajustes.forEach(function (aj) {
    if (aj.accion === 'CAUSAR') {
      agregar({id: aj.id, asociadoId: aj.asociadoId, periodo: aj.periodo, causal: aj.causal || 'OTRA',
        fecha: aj.fecha, valor: aj.valor, origen: 'MANUAL', estado: '', nota: aj.nota});
    }
  });
  ajustes.forEach(function (aj) {
    if (aj.accion !== 'CONDONAR') return;
    var objetivo = porId[aj.multaId] || multas.filter(function (m) {
      return m.asociadoId === aj.asociadoId && (!aj.periodo || m.periodo === aj.periodo) &&
        (!aj.causal || clave(m.causal) === clave(aj.causal));
    })[0];
    if (objetivo) { objetivo.condonada = true; objetivo.notaCondonacion = aj.nota; objetivo.aprobadoPor = aj.aprobadoPor; }
  });

  // c) Pagos de multas: se casan con la multa del mismo asociado/periodo/causal; si es histórica
  //    (antes de la causación automática) y no existe, el pago mismo la evidencia.
  var alertas = [];
  pagosMulta.slice().sort(function (x, y) { return x.fecha - y.fecha; }).forEach(function (pg) {
    var resto = pg.valor;
    var candidatas = multas.filter(function (m) {
      return m.asociadoId === pg.asociadoId && !m.condonada && m.valor - m.pagado > 0.0001 &&
        (!pg.periodo || m.periodo === pg.periodo) && (!pg.causal || clave(m.causal) === clave(pg.causal));
    });
    if (!candidatas.length && (!pg.periodo || periodoIndice(pg.periodo) < desde)) {
      candidatas = [agregar({id: 'MH-' + pg.id, asociadoId: pg.asociadoId, periodo: pg.periodo,
        causal: pg.causal || 'PAGO EXTEMPORÁNEO AHORRO', fecha: pg.fecha, valor: pg.valor,
        origen: 'HISTÓRICA (según pago)', estado: ''})];
    }
    if (!candidatas.length) {
      candidatas = multas.filter(function (m) { return m.asociadoId === pg.asociadoId && !m.condonada && m.valor - m.pagado > 0.0001; });
    }
    candidatas.sort(function (x, y) { return x.fecha - y.fecha; });
    candidatas.forEach(function (m) {
      if (resto <= 0.0001) return;
      var x = Math.min(resto, m.valor - m.pagado);
      m.pagado += x; resto -= x; m.pagos.push({mov: pg.id, fecha: pg.fecha, valor: x});
    });
    if (resto > 0.0001) {
      var m = agregar({id: 'MX-' + pg.id, asociadoId: pg.asociadoId, periodo: pg.periodo, causal: pg.causal || 'SIN IDENTIFICAR',
        fecha: pg.fecha, valor: resto, origen: 'PAGO SIN MULTA CAUSADA', estado: ''});
      m.pagado = resto; m.pagos.push({mov: pg.id, fecha: pg.fecha, valor: resto});
      alertas.push({sev: 'MEDIA', tipo: 'MULTA PAGADA SIN CAUSACIÓN', asociadoId: pg.asociadoId,
        detalle: 'El pago ' + pg.id + ' (' + r0(pg.valor) + ') no corresponde a una multa causada; se registró como multa pagada.'});
    }
  });

  multas.forEach(function (m) {
    if (m.condonada) { m.estado = 'CONDONADA'; m.pendiente = 0; }
    else {
      m.pendiente = Math.max(0, m.valor - m.pagado);
      m.estado = m.pendiente <= 0.5 ? 'PAGADA' : (m.pagado > 0 ? 'PAGO PARCIAL' : 'PENDIENTE');
    }
  });
  multas.sort(function (x, y) { return x.fecha - y.fecha; });
  return {multas: multas, alertas: alertas};
}

// ===================================================================
// 7. MOTOR GENERAL
// ===================================================================

/**
 * entrada = {
 *   config: [[clave, valor], ...],
 *   cupoValor: [{desde:'2025-02', valor:70000}, ...],
 *   asociados: [{id, nombre, cupos, ingreso, retiro, estado, rol, alias, pagaAdmin}],
 *   cambiosCupos: [{asociadoId, desde:'2027-02', cupos}],
 *   movimientos: [{id, fecha, tipo, asociadoId, valor, prestamo, periodo, concepto, referencia,
 *                  comprobante, origen, estado, causal, evento, banco, fechaBanco}],
 *   banco: [{id, fecha, clase, valor, estado, nota}],   líneas de los extractos
 *   prestamos: [{no, asociadoId, fecha, monto, tasa, tipo, cuotas, estadoManual, destino}],
 *   plan: [{prestamo, n, vence, capital}],
 *   multasAjustes: [{id, accion, asociadoId, periodo, causal, fecha, valor, multaId, nota, aprobadoPor}],
 *   conciliacion: [{fecha, saldo, fuente, nota}],
 *   hoy: número de día
 * }
 */
function calcularTodo(entrada) {
  var cfg = leerConfig(entrada.config);
  var hoy = entrada.hoy;
  var tol = cfg.TOLERANCIA_REDONDEO;
  var alertas = [];
  function alerta(sev, tipo, detalle, extra) {
    var a = {sev: sev, tipo: tipo, detalle: detalle};
    if (extra) for (var k in extra) a[k] = extra[k];
    alertas.push(a);
  }

  // --- Asociados
  var asociados = entrada.asociados.map(function (a) {
    return {id: texto(a.id), nombre: texto(a.nombre), cupos: num(a.cupos), ingreso: aDia(a.ingreso),
      retiro: aDia(a.retiro), estado: mayus(a.estado) || 'ACTIVO', rol: mayus(a.rol), alias: texto(a.alias),
      pagaAdmin: clave(a.pagaAdmin) !== 'NO', cambios: []};
  });
  var porAsociado = {};
  asociados.forEach(function (a) { porAsociado[a.id] = a; });
  (entrada.cambiosCupos || []).forEach(function (c) {
    var a = porAsociado[texto(c.asociadoId)], d = normalizarPeriodo(c.desde);
    if (a && d) a.cambios.push({desde: d, cupos: num(c.cupos)});
  });
  var periodoHoy = periodoDeDia(hoy);

  // --- Movimientos (solo los verificados cuentan; los "por verificar" se informan aparte)
  var movs = [], porVerificar = [], rechazados = 0;
  entrada.movimientos.forEach(function (m, i) {
    var tipo = normalizarTipo(m.tipo);
    var estado = mayus(m.estado) || 'VERIFICADO';
    var mv = {id: texto(m.id) || ('FILA-' + (i + 2)), fecha: aDia(m.fecha), tipo: tipo, asociadoId: texto(m.asociadoId),
      valor: num(m.valor), prestamo: m.prestamo === '' || m.prestamo === null || m.prestamo === undefined ? null : Math.round(num(m.prestamo)),
      periodo: normalizarPeriodo(m.periodo), concepto: texto(m.concepto), referencia: texto(m.referencia),
      comprobante: texto(m.comprobante), origen: mayus(m.origen), estado: estado, causal: texto(m.causal),
      evento: texto(m.evento), banco: texto(m.banco), fechaBanco: aDia(m.fechaBanco), orden: i};
    if (!tipo) { alerta('ALTA', 'TIPO DE MOVIMIENTO INVÁLIDO', 'El movimiento ' + mv.id + ' tiene el tipo "' + m.tipo + '".'); return; }
    if (estado === 'RECHAZADO' || estado === 'ANULADO') { rechazados++; return; }
    if (mv.valor <= 0) { alerta('ALTA', 'VALOR INVÁLIDO', 'El movimiento ' + mv.id + ' tiene valor ' + m.valor + '.'); return; }
    if (mv.fecha === null) alerta('MEDIA', 'MOVIMIENTO SIN FECHA', 'El movimiento ' + mv.id + ' (' + tipo + ', ' + r0(mv.valor) + ') no tiene fecha; se toma la fecha de inicio del fondo.');
    if (mv.fecha === null) mv.fecha = cfg.inicioDn;
    if (mv.asociadoId && !porAsociado[mv.asociadoId]) alerta('ALTA', 'ASOCIADO DESCONOCIDO', 'El movimiento ' + mv.id + ' cita al asociado ' + mv.asociadoId + ', que no existe.');
    mv.sentido = TIPOS[tipo].sentido;
    if (estado === 'POR VERIFICAR') { porVerificar.push(mv); return; }
    movs.push(mv);
  });

  // Posibles duplicados
  var vistos = {};
  movs.forEach(function (m) {
    var k = [m.tipo, m.asociadoId, m.fecha, r0(m.valor), m.prestamo || '', m.periodo || '', clave(m.concepto)].join('|');
    // Dos pagos iguales el mismo día pueden ser reales: si cada uno tiene su línea en el extracto, no se avisa.
    if (vistos[k] && !(/^B\d/.test(m.banco) && /^B\d/.test(vistos[k].banco))) alerta('MEDIA', 'POSIBLE DUPLICADO', 'Los movimientos ' + vistos[k].id + ' y ' + m.id + ' son idénticos (' + m.tipo + ', ' + textoFecha(m.fecha) + ', ' + r0(m.valor) + ').', {asociadoId: m.asociadoId});
    else vistos[k] = m;
  });

  // --- Préstamos
  var planPor = {};
  (entrada.plan || []).forEach(function (c) {
    var no = Math.round(num(c.prestamo));
    (planPor[no] = planPor[no] || []).push({n: Math.round(num(c.n)), vence: aDia(c.vence), capital: num(c.capital),
      interes: (c.interes === '' || c.interes === null || c.interes === undefined) ? null : num(c.interes)});
  });
  var pagosPrestamo = {};
  movs.forEach(function (m) {
    if (m.tipo === 'CUOTA PRÉSTAMO' || m.tipo === 'ABONO A CAPITAL') {
      if (m.prestamo === null) { alerta('ALTA', 'PAGO SIN PRÉSTAMO', 'El pago ' + m.id + ' (' + r0(m.valor) + ') no indica número de préstamo.', {asociadoId: m.asociadoId}); return; }
      (pagosPrestamo[m.prestamo] = pagosPrestamo[m.prestamo] || []).push(m);
    }
  });
  var desembolsos = {};
  movs.forEach(function (m) {
    if (m.tipo === 'DESEMBOLSO PRÉSTAMO') {
      if (m.prestamo === null) alerta('ALTA', 'DESEMBOLSO SIN PRÉSTAMO', 'El desembolso ' + m.id + ' no indica número de préstamo.');
      else (desembolsos[m.prestamo] = desembolsos[m.prestamo] || []).push(m);
    }
  });

  var prestamos = [], prestamoPor = {};
  entrada.prestamos.forEach(function (p0) {
    var p = {no: Math.round(num(p0.no)), asociadoId: texto(p0.asociadoId), fecha: aDia(p0.fecha), monto: num(p0.monto),
      tasa: p0.tasa === '' || p0.tasa === undefined || p0.tasa === null ? cfg.TASA_INTERES_MENSUAL : num(p0.tasa),
      tipo: mayus(p0.tipo), cuotas: Math.round(num(p0.cuotas)), estadoManual: mayus(p0.estadoManual), destino: texto(p0.destino)};
    if (!porAsociado[p.asociadoId]) alerta('ALTA', 'PRÉSTAMO SIN ASOCIADO', 'El préstamo ' + p.no + ' cita al asociado ' + p.asociadoId + '.');
    if (p.estadoManual === 'ANULADO') return;
    var plan = planPor[p.no];
    if (!plan || !plan.length) {
      plan = generarPlan(p.monto, p.cuotas || 1, p.tipo, p.fecha, 0);
      alerta('BAJA', 'PLAN GENERADO', 'El préstamo ' + p.no + ' no tenía plan de cuotas; se generó uno con ' + (p.cuotas || 1) + ' cuotas.');
    }
    var res = procesarPrestamo(p, plan, (pagosPrestamo[p.no] || []).map(function (m) {
      return {id: m.id, fecha: m.fecha, tipo: m.tipo, valor: m.valor, orden: m.orden};
    }), cfg, hoy);
    res.alertas.forEach(function (a) { a.prestamo = p.no; a.asociadoId = p.asociadoId; a.detalle = 'Préstamo ' + p.no + ': ' + a.detalle; alertas.push(a); });
    // Pagos de otra persona al préstamo
    (pagosPrestamo[p.no] || []).forEach(function (m) {
      if (m.asociadoId && m.asociadoId !== p.asociadoId) alerta('INFO', 'PAGO DE OTRO ASOCIADO', 'El pago ' + m.id + ' al préstamo ' + p.no + ' figura a nombre de otro asociado (' + m.asociadoId + ').', {prestamo: p.no});
    });
    // Desembolso
    var des = desembolsos[p.no] || [];
    var totalDes = des.reduce(function (s, m) { return s + m.valor; }, 0);
    res.desembolsado = totalDes;
    if (Math.abs(totalDes - p.monto) > 1) alerta('ALTA', 'DESEMBOLSO DIFERENTE AL MONTO', 'Préstamo ' + p.no + ': desembolsado ' + r0(totalDes) + ', monto ' + r0(p.monto) + '.', {prestamo: p.no, asociadoId: p.asociadoId});
    if (res.excedente > tol) alerta('MEDIA', 'PAGO DE MÁS EN PRÉSTAMO', 'Préstamo ' + p.no + ': se pagaron ' + r0(res.excedente) + ' por encima del plan. Quedan como saldo a favor del asociado.', {prestamo: p.no, asociadoId: p.asociadoId});
    if (res.estado !== 'PAGADO' && p.estadoManual === 'CERRADO') alerta('ALTA', 'PRÉSTAMO CERRADO CON SALDO', 'El préstamo ' + p.no + ' figura cerrado pero tiene saldo de ' + r0(res.saldoTotal) + '.', {prestamo: p.no, asociadoId: p.asociadoId});
    prestamos.push(res); prestamoPor[p.no] = res;
  });
  Object.keys(pagosPrestamo).forEach(function (no) {
    if (!prestamoPor[no]) pagosPrestamo[no].forEach(function (m) { alerta('ALTA', 'PAGO A PRÉSTAMO INEXISTENTE', 'El pago ' + m.id + ' cita el préstamo ' + no + ', que no existe.', {asociadoId: m.asociadoId}); });
  });
  Object.keys(desembolsos).forEach(function (no) {
    if (!prestamoPor[no]) desembolsos[no].forEach(function (m) { alerta('ALTA', 'DESEMBOLSO DE PRÉSTAMO INEXISTENTE', 'El desembolso ' + m.id + ' cita el préstamo ' + no + '.'); });
  });

  // --- Ahorros
  var pagosAhorro = {};
  movs.forEach(function (m) { if (m.tipo === 'AHORRO') (pagosAhorro[m.asociadoId] = pagosAhorro[m.asociadoId] || []).push(m); });
  var historialCupo = (entrada.cupoValor || []).map(function (h) { return {desde: normalizarPeriodo(h.desde), valor: num(h.valor), admin: num(h.admin)}; });
  var ahorros = procesarAhorros(asociados, pagosAhorro, historialCupo, cfg, hoy);
  asociados.forEach(function (a) { ahorros[a.id].alertas.forEach(function (x) { x.asociadoId = a.id; alertas.push(x); }); });

  // --- Pago por administrar: no es ahorro ni capital; se debe a quien administra hasta que se le paga.
  asociados.forEach(function (a) {
    var pagado = {};
    movs.forEach(function (m) {
      if (m.tipo === 'ADMINISTRACIÓN' && m.asociadoId === a.id) { var k = m.periodo || periodoDeDia(m.fecha); pagado[k] = (pagado[k] || 0) + m.valor; }
    });
    ahorros[a.id].periodos.forEach(function (per) {
      per.admin = (!a.pagaAdmin || per.exento) ? 0 : cuposEn(a, per.periodo) * adminCupo(historialCupo, per.periodo);
      per.adminPagado = pagado[per.periodo] || 0;
      per.adminPendiente = Math.max(0, per.admin - per.adminPagado);
    });
  });

  // --- Multas
  var pagosMulta = movs.filter(function (m) { return m.tipo === 'MULTA'; });
  var ajustes = (entrada.multasAjustes || []).map(function (x) {
    return {id: texto(x.id), accion: mayus(x.accion), asociadoId: texto(x.asociadoId), periodo: normalizarPeriodo(x.periodo),
      causal: texto(x.causal), fecha: aDia(x.fecha) || hoy, valor: num(x.valor), multaId: texto(x.multaId),
      nota: texto(x.nota), aprobadoPor: texto(x.aprobadoPor)};
  });
  var resMultas = procesarMultas(asociados, ahorros, pagosMulta, ajustes, cfg, hoy);
  resMultas.alertas.forEach(function (x) { alertas.push(x); });

  // --- Ingresos y gastos del fondo que se reparten por cupo
  var partidas = []; // {fecha, valor, clase}
  prestamos.forEach(function (r) {
    r.detalleIntereses.forEach(function (d) { partidas.push({fecha: d.fecha, valor: d.valor, clase: 'INTERESES'}); });
    if (r.excedente > 0 && r.excedente <= tol) partidas.push({fecha: hoy, valor: r.excedente, clase: 'OTROS'});
  });
  pagosMulta.forEach(function (m) { partidas.push({fecha: m.fecha, valor: m.valor, clase: 'MULTAS'}); });
  movs.forEach(function (m) {
    if (m.tipo === 'INGRESO EVENTO') partidas.push({fecha: m.fecha, valor: m.valor, clase: 'EVENTOS'});
    if (m.tipo === 'GASTO EVENTO') partidas.push({fecha: m.fecha, valor: -m.valor, clase: 'EVENTOS'});
    if (m.tipo === 'OTRO INGRESO' || m.tipo === 'AJUSTE INGRESO' || m.tipo === 'RENDIMIENTO BANCARIO') partidas.push({fecha: m.fecha, valor: m.valor, clase: 'OTROS'});
    if (m.tipo === 'GASTO DEL FONDO' || m.tipo === 'AJUSTE EGRESO') partidas.push({fecha: m.fecha, valor: -m.valor, clase: 'GASTOS'});
  });
  var reparto = {};
  asociados.forEach(function (a) { reparto[a.id] = {INTERESES: 0, MULTAS: 0, EVENTOS: 0, OTROS: 0, GASTOS: 0}; });
  var sinRepartir = 0;
  partidas.forEach(function (pt) {
    var per = periodoDeDia(pt.fecha);
    var activos = asociados.filter(function (a) { return estaActivo(a, pt.fecha) && cuposEn(a, per) > 0; });
    var totalCupos = activos.reduce(function (s, a) { return s + cuposEn(a, per); }, 0);
    if (!totalCupos) { sinRepartir += pt.valor; return; }
    activos.forEach(function (a) { reparto[a.id][pt.clase] += pt.valor * cuposEn(a, per) / totalCupos; });
  });
  if (Math.abs(sinRepartir) > 0.5) alerta('ALTA', 'INGRESOS SIN REPARTIR', 'Hay ' + r0(sinRepartir) + ' de ingresos en fechas sin asociados activos.');

  // --- Estado de cada asociado
  var saldosAFavor = {};
  prestamos.forEach(function (r) { if (r.excedente > tol) saldosAFavor[r.p.asociadoId] = (saldosAFavor[r.p.asociadoId] || 0) + r.excedente; });
  var estadoAsociados = asociados.map(function (a) {
    var ah = ahorros[a.id];
    var rp = reparto[a.id];
    var distrib = movs.filter(function (m) { return m.tipo === 'DISTRIBUCIÓN UTILIDADES' && m.asociadoId === a.id; }).reduce(function (s, m) { return s + m.valor; }, 0);
    var retiros = movs.filter(function (m) { return m.tipo === 'RETIRO / LIQUIDACIÓN' && m.asociadoId === a.id; }).reduce(function (s, m) { return s + m.valor; }, 0);
    var utilidadesBrutas = rp.INTERESES + rp.MULTAS + rp.EVENTOS + rp.OTROS + rp.GASTOS;
    var utilidades = utilidadesBrutas - distrib;
    var acumulado = ah.totalPagado + utilidades - retiros;
    var misPrestamos = prestamos.filter(function (r) { return r.p.asociadoId === a.id; });
    var deudaCapital = misPrestamos.reduce(function (s, r) { return s + r.capitalPendiente; }, 0);
    var vencidoPrestamos = misPrestamos.reduce(function (s, r) { return s + r.valorVencido; }, 0);
    var diasMora = misPrestamos.reduce(function (s, r) { return Math.max(s, r.diasMora); }, 0);
    var multasPend = resMultas.multas.filter(function (m) { return m.asociadoId === a.id; }).reduce(function (s, m) { return s + m.pendiente; }, 0);
    var anticipo = movs.reduce(function (s, m) {
      return m.asociadoId !== a.id ? s : (m.tipo === 'ANTICIPO' ? s + m.valor : (m.tipo === 'DEVOLUCIÓN ANTICIPO' ? s - m.valor : s));
    }, 0);
    var reserva = acumulado * cfg.FONDO_SOLIDARIDAD_PCT;
    var disponible = acumulado - reserva - deudaCapital - Math.max(0, anticipo);
    var ahorroVencido = ah.vencido;
    var periodosVencidos = ah.periodos.filter(function (x) { return x.estado === 'VENCIDO' || x.estado === 'VENCIDO PARCIAL'; }).map(function (x) { return x.periodo; });
    var semaforo = 'VERDE';
    if (diasMora > 30 || periodosVencidos.length > 1) semaforo = 'ROJO';
    else if (diasMora > 0 || periodosVencidos.length === 1 || multasPend > 0) semaforo = 'NARANJA';
    else if (misPrestamos.some(function (r) { return r.estado === 'POR VENCER'; })) semaforo = 'AMARILLO';
    // Al retirarse paga todo el capital que debe y los intereses ya vencidos.
    var interesVencido = misPrestamos.reduce(function (s, r) {
      return s + r.cuotas.reduce(function (t, c) { return t + (/^VENCIDA/.test(c.estado) ? Math.max(0, c.int - c.pInt) : 0); }, 0);
    }, 0);
    var liquidacion = ah.totalPagado + utilidades * (1 - cfg.DESCUENTO_RETIRO_PCT) - retiros - deudaCapital - interesVencido + (saldosAFavor[a.id] || 0) - multasPend - anticipo;
    var anioActual = ymdDesdeDn(hoy).y;
    var prestamosAnio = misPrestamos.filter(function (r) { return ymdDesdeDn(r.p.fecha).y === anioActual; }).length;
    return {
      id: a.id, nombre: a.nombre, estado: a.estado, rol: a.rol, cupos: cuposEn(a, periodoHoy), alias: a.alias, pagaAdmin: a.pagaAdmin,
      ahorros: ah.totalPagado, ahorroVencido: ahorroVencido, periodosVencidos: periodosVencidos,
      intereses: rp.INTERESES, multasFondo: rp.MULTAS, eventos: rp.EVENTOS, otros: rp.OTROS, gastos: rp.GASTOS,
      distribuciones: distrib, retiros: retiros, utilidades: utilidades, acumulado: acumulado,
      reserva: reserva, deudaCapital: deudaCapital, vencidoPrestamos: vencidoPrestamos, diasMora: diasMora,
      multasPendientes: multasPend, anticipo: anticipo, disponible: disponible, saldoAFavor: saldosAFavor[a.id] || 0,
      liquidacionEstimada: liquidacion, semaforo: semaforo, prestamosVigentes: misPrestamos.filter(function (r) { return r.estado !== 'PAGADO'; }).length,
      prestamosAnio: prestamosAnio
    };
  });

  // --- Caja, cartera e identidad contable
  var ingresos = 0, egresos = 0, porTipo = {};
  movs.forEach(function (m) {
    if (m.sentido > 0) ingresos += m.valor; else egresos += m.valor;
    porTipo[m.tipo] = (porTipo[m.tipo] || 0) + m.valor;
  });
  var caja = ingresos - egresos;
  var cartera = prestamos.reduce(function (s, r) { return s + r.capitalPendiente; }, 0);
  var totalAcumulado = estadoAsociados.reduce(function (s, e) { return s + e.acumulado; }, 0);
  var totalAFavor = Object.keys(saldosAFavor).reduce(function (s, k) { return s + saldosAFavor[k]; }, 0);
  var adminPorPagar = (porTipo['ADMINISTRACIÓN'] || 0) - (porTipo['PAGO ADMINISTRACIÓN'] || 0);
  var porAclararEntra = porTipo['POR ACLARAR (ENTRA)'] || 0, porAclararSale = porTipo['POR ACLARAR (SALE)'] || 0;
  var porAclararNeto = porAclararEntra - porAclararSale;
  // Anticipos: dinero del fondo entregado a alguien, sin intereses, que debe volver.
  var anticipos = (porTipo['ANTICIPO'] || 0) - (porTipo['DEVOLUCIÓN ANTICIPO'] || 0);
  var descuadre = caja + cartera + anticipos - totalAcumulado - totalAFavor - sinRepartir - adminPorPagar - porAclararNeto;
  if (Math.abs(descuadre) < 0.01) descuadre = 0;   // restos de decimales
  if (Math.abs(descuadre) > 1) alerta('ALTA', 'DESCUADRE CONTABLE', 'Caja (' + r0(caja) + ') + cartera (' + r0(cartera) + ') + anticipos (' + r0(anticipos) + ') no coincide con el capital de los asociados (' + r0(totalAcumulado) + ') + saldos a favor (' + r0(totalAFavor) + ') + administración por pagar (' + r0(adminPorPagar) + ') + partidas por aclarar (' + r0(porAclararNeto) + '). Diferencia: ' + r0(descuadre) + '.');
  var reservaTotal = totalAcumulado * cfg.FONDO_SOLIDARIDAD_PCT;

  // --- Flujo de caja mensual
  var meses = {};
  movs.forEach(function (m) {
    var p = periodoDeDia(m.fecha);
    var x = meses[p] = meses[p] || {periodo: p, ingresos: 0, egresos: 0, detalle: {}};
    if (m.sentido > 0) x.ingresos += m.valor; else x.egresos += m.valor;
    x.detalle[m.tipo] = (x.detalle[m.tipo] || 0) + m.valor;
  });
  var flujo = Object.keys(meses).sort().map(function (k) { return meses[k]; });
  var acum = 0;
  flujo.forEach(function (f) { acum += f.ingresos - f.egresos; f.saldo = acum; });

  // --- Conciliación con el banco
  var conciliacion = (entrada.conciliacion || []).map(function (c) {
    var f = aDia(c.fecha);
    var esperado = movs.filter(function (m) { return (m.fechaBanco === null ? m.fecha : m.fechaBanco) <= f; }).reduce(function (s, m) { return s + m.sentido * m.valor; }, 0);
    var real = num(c.saldo);
    var dif = Math.round((real - esperado) * 100) / 100;
    if (Math.abs(dif) > 1) alerta('ALTA', 'DIFERENCIA CON EL BANCO', 'Al ' + textoFecha(f) + ' el banco reporta ' + r0(real) + ' y el sistema espera ' + r0(esperado) + '. Diferencia: ' + r0(dif) + '.');
    return {fecha: f, real: real, esperado: esperado, diferencia: dif, fuente: texto(c.fuente), nota: texto(c.nota)};
  });

  // --- Líneas del extracto: cada una debe tener su movimiento, y cada movimiento su línea
  var lineas = (entrada.banco || []).map(function (b) {
    return {id: texto(b.id), fecha: aDia(b.fecha), clase: texto(b.clase), valor: num(b.valor), estado: mayus(b.estado), nota: texto(b.nota), extracto: texto(b.extracto), movs: []};
  });
  var lineaPor = {};
  lineas.forEach(function (b) { lineaPor[b.id] = b; });
  var gruposBanco = {};
  movs.concat(porVerificar).forEach(function (m) {
    if (!/^B\d/.test(m.banco)) return;
    m.banco.split(/[,;]\s*/).forEach(function (id) { if (lineaPor[id]) lineaPor[id].movs.push(m.id); });
    if (m.estado !== 'POR VERIFICAR') gruposBanco[m.banco] = (gruposBanco[m.banco] || 0) + m.sentido * m.valor;
  });
  Object.keys(gruposBanco).forEach(function (k) {
    var ids = k.split(/[,;]\s*/), total = 0, faltan = [];
    ids.forEach(function (id) { if (lineaPor[id]) total += lineaPor[id].valor; else faltan.push(id); });
    if (faltan.length) alerta('MEDIA', 'LÍNEA DEL BANCO INEXISTENTE', 'Hay movimientos que citan ' + faltan.join(', ') + ', que no está en la hoja BANCO.');
    else if (Math.abs(total - gruposBanco[k]) > 1) alerta('ALTA', 'EL BANCO Y EL REGISTRO NO COINCIDEN', 'La línea ' + k + ' del extracto es por ' + r0(total) + ' y sus movimientos suman ' + r0(gruposBanco[k]) + '.');
  });
  var sinClasificar = lineas.filter(function (b) { return !b.movs.length && ['TRASLADO', 'IGNORAR'].indexOf(b.estado) < 0; });
  if (sinClasificar.length) alerta('ALTA', 'LÍNEAS DEL BANCO SIN CLASIFICAR', 'Hay ' + sinClasificar.length + ' movimientos del extracto sin registrar en el sistema (' + sinClasificar.slice(0, 6).map(function (b) { return textoFecha(b.fecha) + ': ' + r0(b.valor); }).join('; ') + (sinClasificar.length > 6 ? '…' : '') + ').');
  var bancoDesde = lineas.reduce(function (x, b) { return x === null || b.fecha < x ? b.fecha : x; }, null);
  var bancoHasta = conciliacion.filter(function (c) { return /extracto/i.test(c.fuente); }).reduce(function (x, c) { return x === null || c.fecha > x ? c.fecha : x; }, null);
  if (bancoDesde !== null && bancoHasta !== null) {
    movs.concat(porVerificar).forEach(function (m) {
      if (m.banco || m.fecha < bancoDesde || m.fecha > bancoHasta - 4) return;
      alerta(m.estado === 'POR VERIFICAR' ? 'MEDIA' : 'ALTA', 'NO ESTÁ EN EL BANCO', m.id + ' (' + m.tipo + ', ' + (m.asociadoId || 'fondo') + ', ' + textoFecha(m.fecha) + ', ' + r0(m.valor) + ') no aparece en el extracto.', {asociadoId: m.asociadoId, prestamo: m.prestamo || ''});
    });
  }

  if (Math.abs(porAclararNeto) > 1) alerta('ALTA', 'PARTIDAS POR ACLARAR', 'Hay movimientos del banco sin explicar: entraron ' + r0(porAclararEntra) + ' y salieron ' + r0(porAclararSale) + '. Neto: ' + r0(porAclararNeto) + '.');

  // --- Alertas de cartera y ahorro
  prestamos.forEach(function (r) {
    if (r.estado === 'EN MORA' || r.estado === 'MORA MAYOR A 30 DÍAS') {
      var nom = porAsociado[r.p.asociadoId] ? porAsociado[r.p.asociadoId].nombre : r.p.asociadoId;
      alerta(r.diasMora > 30 ? 'ALTA' : 'MEDIA', 'PRÉSTAMO EN MORA', 'Préstamo ' + r.p.no + ' de ' + nom + ': ' + r.diasMora + ' días de mora, vencido ' + r0(r.valorVencido) + '.', {prestamo: r.p.no, asociadoId: r.p.asociadoId});
    }
  });
  estadoAsociados.forEach(function (e) {
    if (e.periodosVencidos.length) alerta('MEDIA', 'AHORRO VENCIDO', e.nombre + ': ' + e.periodosVencidos.map(nombrePeriodo).join(', ') + ' (' + r0(e.ahorroVencido) + ').', {asociadoId: e.id});
    if (e.anticipo > 1) alerta('MEDIA', 'DINERO POR DEVOLVER', e.nombre + ' debe devolver ' + r0(e.anticipo) + ' que recibió del fondo.', {asociadoId: e.id});
    if (e.multasPendientes > 0) alerta('BAJA', 'MULTA PENDIENTE', e.nombre + ': ' + r0(e.multasPendientes) + ' en multas pendientes.', {asociadoId: e.id});
    if (e.disponible < 0) alerta('INFO', 'DEUDA MAYOR AL RESPALDO', e.nombre + ' debe ' + r0(e.deudaCapital) + ' y su respaldo (acumulado menos reserva) es ' + r0(e.acumulado - e.reserva) + '. El excedente lo respalda el fondo (estatutos, 4.7).', {asociadoId: e.id});
  });
  if (porVerificar.length) alerta('INFO', 'PAGOS POR VERIFICAR', 'Hay ' + porVerificar.length + ' pagos registrados por asociados pendientes de verificación.');

  var resumen = {
    asociadosActivos: asociados.filter(function (a) { return a.estado === 'ACTIVO'; }).length,
    cupos: asociados.filter(function (a) { return a.estado === 'ACTIVO'; }).reduce(function (s, a) { return s + cuposEn(a, periodoHoy); }, 0),
    ahorros: porTipo['AHORRO'] || 0,
    intereses: prestamos.reduce(function (s, r) { return s + r.interesesCobrados; }, 0),
    multas: porTipo['MULTA'] || 0,
    eventosNeto: (porTipo['INGRESO EVENTO'] || 0) - (porTipo['GASTO EVENTO'] || 0),
    gastos: porTipo['GASTO DEL FONDO'] || 0,
    otros: (porTipo['OTRO INGRESO'] || 0) + (porTipo['AJUSTE INGRESO'] || 0) - (porTipo['AJUSTE EGRESO'] || 0),
    rendimientos: porTipo['RENDIMIENTO BANCARIO'] || 0,
    adminRecaudada: porTipo['ADMINISTRACIÓN'] || 0, adminPagada: porTipo['PAGO ADMINISTRACIÓN'] || 0, adminPorPagar: adminPorPagar,
    porAclararEntra: porAclararEntra, porAclararSale: porAclararSale, porAclararNeto: porAclararNeto, anticipos: anticipos,
    distribuciones: porTipo['DISTRIBUCIÓN UTILIDADES'] || 0,
    retiros: porTipo['RETIRO / LIQUIDACIÓN'] || 0,
    desembolsos: porTipo['DESEMBOLSO PRÉSTAMO'] || 0,
    capitalAsociados: totalAcumulado, cartera: cartera, caja: caja, reserva: reservaTotal,
    disponibleParaPrestar: Math.max(0, caja - Math.max(0, adminPorPagar) - reservaTotal), saldosAFavor: totalAFavor, descuadre: descuadre,
    prestamosTotal: prestamos.length,
    prestamosVigentes: prestamos.filter(function (r) { return r.estado !== 'PAGADO'; }).length,
    prestamosEnMora: prestamos.filter(function (r) { return r.estado === 'EN MORA' || r.estado === 'MORA MAYOR A 30 DÍAS'; }).length,
    carteraVencida: prestamos.reduce(function (s, r) { return s + r.valorVencido; }, 0),
    ingresos: ingresos, egresos: egresos, porTipo: porTipo, porVerificar: porVerificar.length, rechazados: rechazados,
    lineasSinClasificar: sinClasificar.length, bancoHasta: bancoHasta,
    hoy: hoy
  };

  var orden = {ALTA: 0, MEDIA: 1, BAJA: 2, INFO: 3};
  alertas.sort(function (x, y) { return orden[x.sev] - orden[y.sev]; });

  return {cfg: cfg, resumen: resumen, asociados: estadoAsociados, prestamos: prestamos, ahorros: ahorros,
    multas: resMultas.multas, flujo: flujo, conciliacion: conciliacion, alertas: alertas,
    movimientos: movs, porVerificar: porVerificar, porAsociado: porAsociado, historialCupo: historialCupo, banco: lineas};
}

if (typeof module !== 'undefined') {
  module.exports = {calcularTodo: calcularTodo, procesarPrestamo: procesarPrestamo, generarPlan: generarPlan,
    aDia: aDia, textoFecha: textoFecha, periodoDeDia: periodoDeDia, nombrePeriodo: nombrePeriodo,
    sumarMeses: sumarMeses, dnDesdeYMD: dnDesdeYMD, ymdDesdeDn: ymdDesdeDn, num: num, clave: clave,
    leerConfig: leerConfig, valorCupo: valorCupo, adminCupo: adminCupo, cuposEn: cuposEn, normalizarPeriodo: normalizarPeriodo, periodoIndice: periodoIndice,
    periodoDesdeIndice: periodoDesdeIndice, TIPOS: TIPOS, normalizarTipo: normalizarTipo};
}
