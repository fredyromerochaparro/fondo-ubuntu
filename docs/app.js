'use strict';
/* Fondo Ubuntu: lo que ve cada asociado. La gestión del tesorero está en gestion.js. */

const S = {token: null, d: null, t: 0, carga: null};
const V = {};   // vistas: nombre -> {titulo, raiz, pinta(args)}
const A = {};   // acciones de los botones: nombre -> función(elemento, evento)

// ------------------------------------------------------------------ utilidades
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const mil = n => String(Math.abs(Math.round(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const pesos = n => (Math.round(Number(n) || 0) < 0 ? '−$' : '$') + mil(n);
const digitos = s => Number(String(s ?? '').replace(/\D/g, '')) || 0;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIA = 86400000;
const hoy = () => (S.d ? S.d.hoy : new Date().toLocaleDateString('sv-SE', {timeZone: 'America/Bogota'}));
const utc = f => Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10));
const dias = (a, b) => Math.round((utc(a) - utc(b)) / DIA);
const fecha = (f, larga) => { if (!f) return ''; const [a, m, d] = f.split('-'); return larga ? `${+d} de ${MESES[m - 1]} de ${a}` : `${+d} ${MESES[m - 1].slice(0, 3)}${a === hoy().slice(0, 4) ? '' : ' ' + a}`; };
const periodo = p => { if (!p) return ''; const [a, m] = p.split('-'); return MESES[m - 1] + (a === hoy().slice(0, 4) ? '' : ' de ' + a); };
const mesMas = (p, n) => { const i = +p.slice(0, 4) * 12 + (+p.slice(5, 7) - 1) + n; return Math.floor(i / 12) + '-' + String(i % 12 + 1).padStart(2, '0'); };
const mayus = s => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);
const ico = n => `<svg class="ico" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const suma = (L, f) => L.reduce((s, x) => s + (f ? f(x) : x), 0);
const sinTildes = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const guardar = (k, v) => { try { v === null ? localStorage.removeItem('ubuntu.' + k) : localStorage.setItem('ubuntu.' + k, v); } catch (e) { /* sin espacio */ } };
const leer = k => { try { return localStorage.getItem('ubuntu.' + k); } catch (e) { return null; } };
const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2));

const ESTADOS = {
  'MORA MAYOR A 30 DÍAS': ['En mora', 'mal'], 'EN MORA': ['En mora', 'mal'], 'POR VENCER': ['Vence pronto', 'ojo'], 'AL DÍA': ['Al día', 'bien'], 'PAGADO': ['Pagado', 'bien'], 'PAGADA': ['Pagada', 'bien'],
  'PAGADA CON RETRASO': ['Pagada tarde', 'bien'], 'VENCIDA': ['Vencida', 'mal'], 'VENCIDA PARCIAL': ['Vencida, falta una parte', 'mal'], 'PARCIAL': ['Falta una parte', 'ojo'], 'PENDIENTE': ['Pendiente', ''], 'SIN SALDO': ['Sin saldo', ''],
  'PAGADO TARDE': ['Pagado tarde', 'bien'], 'VENCIDO': ['Vencido', 'mal'], 'VENCIDO PARCIAL': ['Vencido, falta una parte', 'mal'], 'POR PAGAR': ['Por pagar', 'ojo'], 'FUTURO': ['Más adelante', ''], 'ADELANTO PARCIAL': ['Adelantado en parte', 'ojo'], 'EXENTO': ['Sin ahorro', ''],
  'POR VERIFICAR': ['Por verificar', 'ojo'], 'VERIFICADO': ['Verificado', 'bien'], 'CONDONADA': ['Condonada', ''], 'PAGO PARCIAL': ['Falta una parte', 'ojo'], 'APROBADA': ['Aprobada', 'bien'], 'RECHAZADA': ['Rechazada', 'mal'], 'RETIRADA': ['Retirada', '']
};
const tag = (e, extra) => { const [t, c] = ESTADOS[e] || [mayus(String(e).toLowerCase()), '']; return `<span class="tag ${c}">${esc(t)}${extra ? ' ' + esc(extra) : ''}</span>`; };
const TIPOS = {'AHORRO': 'Ahorro', 'CUOTA PRÉSTAMO': 'Cuota de préstamo', 'ABONO A CAPITAL': 'Abono a capital', 'MULTA': 'Multa', 'ADMINISTRACIÓN': 'Administración', 'DESEMBOLSO PRÉSTAMO': 'Desembolso de préstamo', 'INGRESO EVENTO': 'Ingreso de evento',
  'GASTO EVENTO': 'Gasto de evento', 'GASTO DEL FONDO': 'Gasto del fondo', 'OTRO INGRESO': 'Otro ingreso', 'DISTRIBUCIÓN UTILIDADES': 'Entrega de utilidades', 'RETIRO / LIQUIDACIÓN': 'Retiro del fondo', 'PAGO ADMINISTRACIÓN': 'Pago a quien administra',
  'RENDIMIENTO BANCARIO': 'Intereses de la cuenta', 'ANTICIPO': 'Dinero entregado, por devolver', 'DEVOLUCIÓN ANTICIPO': 'Devolución al fondo', 'POR ACLARAR (ENTRA)': 'Entrada por aclarar', 'POR ACLARAR (SALE)': 'Salida por aclarar', 'AJUSTE INGRESO': 'Ajuste (entra)', 'AJUSTE EGRESO': 'Ajuste (sale)'};
function nombreMov(m) {
  if (m.tipo === 'AHORRO') return 'Ahorro' + (m.periodo ? ' de ' + periodo(m.periodo) : '');
  if (m.tipo === 'ADMINISTRACIÓN') return 'Administración' + (m.periodo ? ' de ' + periodo(m.periodo) : '');
  if (m.tipo === 'CUOTA PRÉSTAMO') return 'Cuota del préstamo ' + m.prestamo;
  if (m.tipo === 'ABONO A CAPITAL') return 'Abono a capital, préstamo ' + m.prestamo;
  if (m.tipo === 'DESEMBOLSO PRÉSTAMO') return 'Desembolso del préstamo ' + m.prestamo;
  if (m.tipo === 'MULTA') return 'Multa' + (m.periodo ? ' de ' + periodo(m.periodo) : '');
  return TIPOS[m.tipo] || m.tipo;
}

let tAviso;
function avisar(t) { const a = $('#aviso'); a.textContent = t; a.classList.add('ver'); clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove('ver'), 2800); }
function hoja(titulo, html) { const h = $('#hoja'); h.innerHTML = `<div class="cabecera"><h2>${esc(titulo)}</h2><button class="redondo" data-ac="cerrarHoja" aria-label="Cerrar">${ico('cerrar')}</button></div>${html}`; if (!h.open) h.showModal(); h.scrollTop = 0; }
function cerrarHoja() { const h = $('#hoja'); if (h.open) h.close(); h.innerHTML = ''; }
A.cerrarHoja = cerrarHoja;
/** Pregunta con un campo opcional de texto; devuelve el texto, true o null. */
function preguntar(titulo, texto, boton, op = {}) {
  return new Promise(ok => {
    hoja(titulo, `<p class="nota">${esc(texto)}</p>${op.campo ? `<label class="campo">${esc(op.campo)}<input id="pgTexto" maxlength="200"></label>` : ''}<button class="boton ${op.peligro ? 'peligro' : ''}" id="pgSi">${esc(boton)}</button>`);
    let r = null; const h = $('#hoja');
    $('#pgSi').onclick = () => { if (op.campo) { r = $('#pgTexto').value.trim(); if (!r) { $('#pgTexto').focus(); return; } } else r = true; h.close(); };
    h.addEventListener('close', () => { h.innerHTML = ''; ok(r); }, {once: true});
  });
}
async function copiar(t, que) { try { await navigator.clipboard.writeText(t); avisar('Copiado'); } catch (e) { hoja('Copia este texto', `<textarea rows="8" readonly>${esc(t)}</textarea>`); } }
A.copiar = el => copiar(el.dataset.texto, el.dataset.que);
async function compartirTexto(t) { if (navigator.share) { try { await navigator.share({text: t}); return; } catch (e) { if (e.name === 'AbortError') return; } } copiar(t); }

/** Ejecuta fn con el botón ocupado y muestra el error junto a él. */
async function ocupado(b, texto, fn) {
  const antes = b.innerHTML; b.disabled = true; b.textContent = texto;
  const previo = b.parentNode.querySelector('.franja.fallo'); if (previo) previo.remove();
  try { return await fn(); }
  catch (e) { if (b.isConnected) b.insertAdjacentHTML('beforebegin', `<div class="franja mal fallo" role="alert">${esc(e.message)}</div>`); }
  finally { if (b.isConnected) { b.disabled = false; b.innerHTML = antes; } }
}

// ------------------------------------------------------------------ comunicación
async function api(accion, datos, idem) {
  if (!FONDO.api) throw new Error('La app todavía no está conectada al sistema.');
  const c = new AbortController(), t = setTimeout(() => c.abort(), 120000); let r, j;
  try { r = await fetch(FONDO.api, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({accion, token: S.token, datos: datos || {}, idem}), redirect: 'follow', signal: c.signal}); }
  catch (e) { throw new Error(navigator.onLine === false ? 'No hay conexión a internet.' : 'No pude conectarme con el sistema. Inténtalo de nuevo.'); }
  finally { clearTimeout(t); }
  try { j = await r.json(); } catch (e) { throw new Error('El sistema no respondió bien. Inténtalo de nuevo en un momento.'); }
  if (!j.ok) { if (j.codigo === 'SESION') { olvidar(); entrada(j.error); } throw Object.assign(new Error(j.error), {codigo: j.codigo}); }
  return j.datos;
}
function refrescar() {
  if (S.carga) return S.carga;
  S.carga = api('estado').then(d => { S.d = d; S.t = Date.now(); guardar('estado', JSON.stringify(d)); return d; }).finally(() => { S.carga = null; });
  return S.carga;
}
/** Vuelve a pintar la vista actual con datos nuevos, si la persona no está escribiendo. */
async function refrescarVista(silencio) {
  try { await refrescar(); const v = V[ruta()[0]]; marco(); if (v && !v.formulario && !$('#hoja').open) pintar(true); if (!silencio) avisar('Datos al día'); }
  catch (e) { if (e.codigo !== 'SESION' && !silencio) avisar(e.message); }
}
A.actualizar = () => refrescarVista();
function olvidar() { S.token = null; S.d = null; ['token', 'estado'].forEach(k => guardar(k, null)); }

// ------------------------------------------------------------------ marco y navegación
const ruta = () => { const p = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/'); return p[0] ? p : ['inicio']; };
const ir = r => { if (location.hash === '#/' + r) pintar(); else location.hash = '#/' + r; };
function marco() {
  const d = S.d, r = ruta()[0], v = V[r] || V.inicio, raiz = v.raiz, n = d.adm ? d.adm.movimientos.filter(m => m.estado === 'POR VERIFICAR').length + d.adm.banco.length + d.adm.solicitudes.length : 0;
  const t = typeof v.titulo === 'function' ? v.titulo(ruta().slice(1)) : v.titulo;
  $('#cabeza').hidden = false; $('#pestanas').hidden = false;
  $('#cabeza').innerHTML = (raiz ? '' : `<button class="redondo volver" data-ac="volver" aria-label="Volver">${ico('atras')}</button>`) + `<h1>${esc(t)}</h1>` +
    (raiz ? `<a class="redondo inicial" href="#/cuenta" aria-label="Mi cuenta">${esc(d.yo.corto.charAt(0))}</a>` : '');
  const P = [['inicio', 'Inicio', 'inicio'], ['prestamos', 'Préstamos', 'prestamos'], ['pagar', 'Pagar', 'pagar'], ['fondo', 'Fondo', 'fondo'], d.control ? ['gestion', 'Gestión', 'gestion'] : ['cuenta', 'Cuenta', 'cuenta']];
  const activa = v.de || r;
  $('#pestanas').innerHTML = P.map(([k, tx, i]) => `<a href="#/${k}" class="${k === 'pagar' ? 'centro' : ''}"${activa === k ? ' aria-current="page"' : ''}>${ico(i)}${tx}${k === 'gestion' && n ? `<span class="cuenta">${n}</span>` : ''}</a>`).join('');
}
A.volver = () => (history.length > 1 ? history.back() : ir('inicio'));
const mostrar = html => { $('#vista').innerHTML = html; };
function pintar(quieto) {
  if (!S.d) return;
  if (S.d.temporal) return crearPin();
  const [r, ...args] = ruta(), v = V[r] || V.inicio;
  if (v.control && !S.d.control) return ir('inicio');
  cerrarHoja(); marco();
  const h = v.pinta(args); if (typeof h === 'string') mostrar(h);
  if (!quieto) { scrollTo(0, 0); $('#vista').focus({preventScroll: true}); }
}
addEventListener('hashchange', () => { if (S.d) pintar(); });
// Un enlace a la vista en la que ya se está no cambia la dirección: se vuelve a pintar.
document.addEventListener('click', e => { const a = e.target.closest('a[href^="#/"]'); if (a && !a.dataset.ac && a.getAttribute('href') === location.hash && S.d) { e.preventDefault(); pintar(); } });
document.addEventListener('click', e => { const b = e.target.closest('[data-ac]'); if (b && A[b.dataset.ac]) { if (b.tagName === 'A') e.preventDefault(); A[b.dataset.ac](b, e); } });
document.addEventListener('input', e => {
  const i = e.target; if (!i.classList || !i.classList.contains('plata')) return;
  const n = digitos(i.value), fin = i.selectionStart === i.value.length; i.value = n ? '$' + mil(n) : ''; if (fin) i.setSelectionRange(i.value.length, i.value.length);
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.token && S.d && Date.now() - S.t > 120000) refrescarVista(true); });

// ------------------------------------------------------------------ entrada
// Los tramos llenos toman los colores del logo, de un extremo al otro de la rueda.
const LOGO = [[117, 109, 235], [58, 82, 205], [27, 102, 186], [46, 196, 194], [85, 202, 186]];
const tinte = f => { const x = Math.min(Math.max(f, 0), .9999) * (LOGO.length - 1), i = Math.floor(x); return 'rgb(' + LOGO[i].map((v, k) => Math.round(v + (LOGO[i + 1][k] - v) * (x - i))).join(' ') + ')'; };
/** La rueda del fondo: un tramo por cupo. clases = «lleno», «tarde» o vacío por cada tramo. */
function rueda(clases, centro) {
  const n = Math.max(clases.length, 1), paso = 360 / n, hueco = n > 1 ? Math.min(3.4, paso * .22) : 0, R = 86, pt = g => { const a = (g - 90) * Math.PI / 180; return (100 + R * Math.cos(a)).toFixed(2) + ' ' + (100 + R * Math.sin(a)).toFixed(2); };
  return `<div class="rueda"><svg viewBox="0 0 200 200" aria-hidden="true">${clases.map((c, i) => `<path class="${c}"${c === 'lleno' ? ` style="stroke:${tinte(i / Math.max(n - 1, 1))}"` : ''} d="M${pt(i * paso + hueco / 2)}A${R} ${R} 0 0 1 ${pt((i + 1) * paso - hueco / 2)}"/>`).join('')}</svg>${centro ? `<div class="centro">${centro}</div>` : ''}</div>`;
}
const tramos = L => L.flatMap(([n, c]) => Array(Math.max(0, n)).fill(c));

function entrada(mensaje) {
  $('#cabeza').hidden = true; $('#pestanas').hidden = true; cerrarHoja();
  mostrar(`<div class="entrada"><h1 class="logo"><img src="iconos/logo.svg" width="236" height="128" alt="${esc(FONDO.nombre)}"></h1><p>Entra con tu celular y tu PIN.</p>
    ${mensaje ? `<div class="franja">${esc(mensaje)}</div>` : ''}
    <form id="fEntrar"><label class="campo">Celular<input id="eCel" type="tel" inputmode="numeric" autocomplete="username" maxlength="16" required value="${esc(leer('celular') || '')}"></label>
    <label class="campo">PIN<input id="ePin" class="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8" required></label>
    <button class="boton">Entrar</button></form><p class="nota" style="text-align:center;margin-top:18px">¿No tienes PIN o lo olvidaste? Pídeselo al tesorero.</p></div>`);
  $('#fEntrar').onsubmit = e => {
    e.preventDefault(); const cel = $('#eCel').value.replace(/\D/g, '').slice(-10);
    ocupado(e.target.querySelector('.boton'), 'Entrando…', async () => {
      const r = await api('entrar', {celular: cel, pin: $('#ePin').value, equipo: (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || ''});
      S.token = r.token; guardar('token', r.token); guardar('celular', cel);
      mostrar('<p class="cargando">Cargando tu información…</p>'); await refrescar();
      if (r.cambiarPin) crearPin(); else pintar();
    }).then(() => { if (!S.token && $('#ePin')) { $('#ePin').value = ''; $('#ePin').focus(); } });
  };
}
const formPin = pedirActual => `<form id="fPin">${pedirActual ? '<label class="campo">PIN actual<input id="pA" class="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8" required></label>' : ''}
  <label class="campo">PIN nuevo<small>6 números que solo tú sepas. Evita fechas de nacimiento.</small><input id="pN" class="pin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6" required></label>
  <label class="campo">Escríbelo otra vez<input id="pR" class="pin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6" required></label><button class="boton">Guardar mi PIN</button></form>`;
function alGuardarPin(listo) {
  $('#fPin').onsubmit = e => {
    e.preventDefault();
    ocupado(e.target.querySelector('.boton'), 'Guardando…', async () => {
      if ($('#pN').value !== $('#pR').value) throw new Error('Los dos PIN no son iguales.');
      await api('cambiarPin', {actual: $('#pA') ? $('#pA').value : '', nuevo: $('#pN').value}); await refrescar(); listo();
    });
  };
}
function crearPin() {
  $('#cabeza').hidden = true; $('#pestanas').hidden = true;
  mostrar(`<div class="entrada"><h1>Hola, ${esc(S.d.yo.corto.split(' ')[0])}</h1><p>Antes de seguir, crea tu propio PIN. El que te dieron era temporal.</p>${formPin(false)}</div>`);
  alGuardarPin(() => { avisar('PIN guardado'); ir('inicio'); });
}

// ------------------------------------------------------------------ lo que cada quien debe pagar
/** datos = {id, cupos, pagaAdmin, anticipo, ahorros, prestamos, multas, movimientos}. Devuelve los pagos pendientes, del más urgente al más lejano. */
function pendientes(x) {
  const h = hoy(), mesHoy = h.slice(0, 7), cfg = S.d.cfg, L = [], enVer = {};
  x.movimientos.forEach(m => { if (m.estado === 'POR VERIFICAR') { const k = clavePago(m); enVer[k] = (enVer[k] || 0) + m.valor; } });
  const pon = (o, valor) => { const v = enVer[o.k] || 0; o.enVerificacion = Math.min(v, valor); o.valor = valor - o.enVerificacion; if (valor > 0.5) L.push(o); };
  let ultimo = '';
  x.ahorros.forEach(p => {
    const falta = Math.max(0, p.obligacion - p.pagado); if (p.obligacion - p.pagado <= cfg.tolerancia) { if (p.periodo > ultimo) ultimo = p.periodo; if (!p.adminPendiente) return; }
    if (p.estado === 'EXENTO') return;
    pon({k: 'AHORRO|' + p.periodo, tipo: 'AHORRO', periodo: p.periodo, vence: p.vence, texto: (falta > cfg.tolerancia ? 'Ahorro de ' : 'Administración de ') + periodo(p.periodo), detalle: p.adminPendiente && falta > cfg.tolerancia ? `${pesos(falta)} de ahorro y ${pesos(p.adminPendiente)} por administrar` : ''}, (falta > cfg.tolerancia ? falta : 0) + p.adminPendiente);
  });
  // El próximo mes de ahorro que todavía no aparece en la lista.
  let sig = x.ahorros.length ? x.ahorros[x.ahorros.length - 1].periodo : mesHoy; if (sig < mesHoy) sig = mesHoy; sig = x.ahorros.some(p => p.periodo === sig) ? mesMas(sig, 1) : sig;
  for (let i = 0; i < 12 && cfg.mesesExentos.includes(+sig.slice(5)); i++) sig = mesMas(sig, 1);
  pon({k: 'AHORRO|' + sig, tipo: 'AHORRO', periodo: sig, vence: sig + '-' + String(cfg.diaLimite).padStart(2, '0'), texto: 'Ahorro de ' + periodo(sig), detalle: x.pagaAdmin && cfg.adminCupo ? `${pesos(x.cupos * cfg.valorCupo)} de ahorro y ${pesos(x.cupos * cfg.adminCupo)} por administrar` : ''}, x.cupos * (cfg.valorCupo + (x.pagaAdmin ? cfg.adminCupo : 0)));
  const usadoPrestamo = {};
  x.prestamos.forEach(p => {
    if (p.estado === 'PAGADO') return;
    p.cuotas.forEach(c => {
      if (!(c.pendiente > cfg.tolerancia) || !(/VENCIDA|PARCIAL/.test(c.estado) || (p.proxima && p.proxima.n === c.n))) return;
      const k = 'CUOTA PRÉSTAMO|' + p.no, ya = Math.min((enVer[k] || 0) - (usadoPrestamo[k] || 0), c.pendiente); usadoPrestamo[k] = (usadoPrestamo[k] || 0) + ya;
      L.push({k: k + '|' + c.n, tipo: 'CUOTA PRÉSTAMO', prestamo: p.no, n: c.n, vence: c.vence, texto: `Cuota ${c.n} del préstamo ${p.no}`, detalle: '', enVerificacion: ya, valor: c.pendiente - ya});
    });
  });
  x.multas.forEach(m => { if (m.pendiente > 0) pon({k: 'MULTA|' + (m.periodo || ''), tipo: 'MULTA', periodo: m.periodo, causal: m.causal, vence: m.fecha, texto: 'Multa' + (m.periodo ? ' de ' + periodo(m.periodo) : ''), detalle: mayus(m.causal.toLowerCase())}, m.pendiente); });
  if (x.anticipo > 0.5) pon({k: 'DEVOLUCIÓN ANTICIPO|', tipo: 'DEVOLUCIÓN ANTICIPO', vence: h, texto: 'Devolver dinero al fondo', detalle: 'Recibiste este dinero del fondo y está por devolver.', devolver: true}, x.anticipo);
  L.forEach(o => { const f = dias(o.vence, h); o.cuando = f < 0 ? 'vencido' : (f <= 20 ? 'pronto' : 'luego'); o.faltan = f; });
  return L.sort((a, b) => (a.vence < b.vence ? -1 : a.vence > b.vence ? 1 : 0));
}
const clavePago = m => (m.tipo === 'AHORRO' || m.tipo === 'ADMINISTRACIÓN' ? 'AHORRO|' + m.periodo : m.tipo === 'CUOTA PRÉSTAMO' || m.tipo === 'ABONO A CAPITAL' ? 'CUOTA PRÉSTAMO|' + m.prestamo : m.tipo === 'MULTA' ? 'MULTA|' + (m.periodo || '') : m.tipo + '|');
const datosMios = () => ({...S.d.yo, ahorros: S.d.ahorros, prestamos: S.d.prestamos, multas: S.d.multas, movimientos: S.d.movimientos});
const cuandoVence = o => (o.devolver ? '' : o.faltan < 0 ? `<span class="t-mal">Venció el ${fecha(o.vence)} (${plural(-o.faltan, 'día', 'días')})</span>` : o.faltan === 0 ? '<span class="t-ojo">Vence hoy</span>' : `Vence el ${fecha(o.vence)}`);
const filaPago = o => `<div class="fila"><div>${esc(o.texto)}<div class="nota">${cuandoVence(o)}${o.enVerificacion ? `${o.devolver ? '' : '<br>'}Reportaste ${pesos(o.enVerificacion)}, por verificar` : ''}</div></div><div class="der monto">${o.valor > 0 ? pesos(o.valor) : tag('POR VERIFICAR')}</div></div>`;

// ------------------------------------------------------------------ inicio
V.inicio = {raiz: true, titulo: () => 'Hola, ' + S.d.yo.corto.split(' ')[0], pinta() {
  const d = S.d, y = d.yo, P = pendientes(datosMios()), ya = P.filter(o => o.cuando !== 'luego'), debe = suma(ya, o => o.valor), venc = suma(P.filter(o => o.cuando === 'vencido'), o => o.valor), luego = P.filter(o => o.cuando === 'luego');
  const otros = d.fondo.cupos - y.cupos;
  return `${rueda(tramos([[y.cupos, 'lleno'], [otros, '']]), `<span class="nota">Tu capital</span><span class="cifra">${pesos(y.acumulado)}</span>`)}
    <p class="leyenda">${y.cupos === 1 ? 'Tienes 1 cupo' : `Tienes ${y.cupos} cupos`} de los ${d.fondo.cupos} del fondo</p>
    ${venc > 0 ? `<div class="franja mal">Tienes ${pesos(venc)} vencidos.</div>` : ''}
    <section class="bloque"><h2>${ya.length ? 'Por pagar' : 'Estás al día'}</h2>${ya.length ? `<div class="lista">${ya.map(filaPago).join('')}</div>${ya.length > 1 && debe > 0 ? `<div class="fila"><div><b>Total</b></div><div class="der monto">${pesos(debe)}</div></div>` : ''}` : '<p class="nota">No tienes pagos para estos días.</p>'}
      ${debe > 0 ? '<a class="boton" href="#/pagar">Reportar un pago</a>' : ''}</section>
    ${luego.length ? `<section class="bloque"><h2>Más adelante</h2><div class="lista">${luego.slice(0, 4).map(filaPago).join('')}</div></section>` : ''}
    <section class="bloque"><h2>Tu cuenta</h2><div class="pares"><div><span>Ahorros</span><span>${pesos(y.ahorros)}</span></div><div><span>Utilidades</span><span>${pesos(y.utilidades)}</span></div><div><span>Debes de préstamos (capital)</span><span>${pesos(y.deudaCapital)}</span></div>
      <div><span>Respaldo para pedir prestado</span><span>${pesos(Math.max(0, y.disponible))}</span></div></div></section>
    <nav class="bloque lista" aria-label="Más de tu cuenta">${enlace('ahorros', 'Ahorro mes a mes')}${enlace('movimientos', 'Tus movimientos y comprobantes')}<button class="fila" data-ac="estadoPdf"><div>Estado de cuenta en PDF</div>${ico('archivo')}</button></nav>
    <p class="leyenda">Datos del ${fecha(d.hoy, true)}${S.viejo ? ', guardados en este celular' : ''}. <button class="enlace" data-ac="actualizar">Actualizar</button></p>`;
}};
const enlace = (r, t, nota) => `<a class="fila" href="#/${r}"><div>${esc(t)}${nota ? `<div class="nota">${nota}</div>` : ''}</div>${ico('sigue')}</a>`;

// ------------------------------------------------------------------ archivos
const aBlob = r => { const b = atob(r.datos), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Blob([u], {type: r.mime}); };
/** Muestra un archivo que entrega el sistema: la imagen en pantalla; el PDF, para abrirlo o compartirlo. */
async function verArchivo(titulo, accion, datos) {
  hoja(titulo, '<p class="cargando chico">Abriendo…</p>');
  try {
    const r = await api(accion, datos), b = aBlob(r), url = URL.createObjectURL(b), nombre = /\.\w{3,4}$/.test(r.nombre) ? r.nombre : r.nombre + (r.mime === 'application/pdf' ? '.pdf' : '.jpg'), f = new File([b], nombre, {type: r.mime});
    const comp = navigator.canShare && navigator.canShare({files: [f]});
    hoja(titulo, (/^image\//.test(r.mime) ? `<img src="${url}" alt="${esc(titulo)}">` : `<p class="nota">${esc(nombre)}</p>`) + `<div class="dos arriba"><a class="boton otro" href="${url}" target="_blank" rel="noopener"${comp ? '' : ` download="${esc(nombre)}"`}>${comp ? 'Abrir' : 'Descargar'}</a>${comp ? `<button class="boton" id="hComp">${ico('compartir')}Compartir</button>` : `<button class="boton" data-ac="cerrarHoja">Listo</button>`}</div>`);
    if (comp) $('#hComp').onclick = () => navigator.share({files: [f]}).catch(() => {});
    $('#hoja').addEventListener('close', () => setTimeout(() => URL.revokeObjectURL(url), 60000), {once: true});
  } catch (e) { if (S.token) hoja(titulo, `<div class="franja mal">${esc(e.message)}</div>`); }
}
A.estadoPdf = el => verArchivo('Estado de cuenta', 'estadoCuentaPdf', {asociado: el.dataset.id || ''});
A.planPdf = el => verArchivo('Plan del préstamo ' + el.dataset.no, 'planPdf', {prestamo: +el.dataset.no, nuevo: !!el.dataset.nuevo});
A.comprobante = el => verArchivo('Comprobante', 'verComprobante', {movimiento: el.dataset.id});

/** Prepara una foto o PDF para subirlo: las fotos se reducen para que carguen rápido. */
function prepararArchivo(f) {
  const base = b => new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => mal(new Error('No pude leer el archivo.')); r.readAsDataURL(b); });
  if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '')) return base(f).then(archivo => ({archivo, mime: 'application/pdf', vista: null}));
  return new Promise((ok, mal) => {
    const u = URL.createObjectURL(f), i = new Image();
    i.onload = () => {
      const k = Math.min(1, 1700 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height);
      const v = c.toDataURL('image/jpeg', .84); URL.revokeObjectURL(u); ok({archivo: v.split(',')[1], mime: 'image/jpeg', vista: v});
    };
    i.onerror = () => { URL.revokeObjectURL(u); if (/^image\/(heic|heif)$/.test(f.type)) base(f).then(archivo => ok({archivo, mime: f.type, vista: null}), mal); else mal(new Error('No pude abrir la foto. Prueba con una captura de pantalla.')); };
    i.src = u;
  });
}

// ------------------------------------------------------------------ pagar (y registrar, para el tesorero)
let P = null;
function iniciarPago(tes, archivo) {
  P = {tes, id: tes ? '' : S.d.yo.id, sel: {}, extra: [], archivo: null, fecha: hoy(), idem: nuevoId()};
  pintarPago(); if (archivo) subirPago(archivo);
}
V.pagar = {raiz: true, formulario: true, titulo: () => (S.d.tesorero ? 'Pagar o registrar' : 'Reportar un pago'), pinta() {
  if (S.compartido) { const f = S.compartido; S.compartido = null; return void (S.d.tesorero ? elegirDestino(f) : iniciarPago(false, f)); }
  iniciarPago(false);
}};
const datosDe = id => { if (id === S.d.yo.id) return datosMios(); const a = S.d.adm; return {...a.asociados.find(x => x.id === id), ahorros: a.ahorros[id] || [], prestamos: a.prestamos.filter(p => p.asociadoId === id), multas: a.multas.filter(m => m.asociadoId === id), movimientos: a.movimientos.filter(m => m.asociadoId === id)}; };
function pintarPago() {
  const c = S.d.cuenta;
  mostrar(`${!P.tes && S.d.tesorero ? '<div class="franja">Para registrar el pago de otra persona, usa <a href="#/registrar">Registrar un pago</a>.</div>' : ''}
    ${P.tes ? '' : `<section class="bloque"><h2>Cuenta del fondo</h2><div class="fila"><div><b>${esc(c.llave)}</b><div class="nota">Llave de ${esc(c.banco)}, a nombre de ${esc(c.titular)}</div></div><button class="boton otro corto" data-ac="copiar" data-que="Llave" data-texto="${esc(c.llave)}">${ico('copiar')}Copiar</button></div></section>`}
    <section class="bloque"><h2>Comprobante</h2><div id="pArchivo">${pedirArchivo('Elige la foto o el PDF', 'La captura que te da el banco al transferir')}</div></section>
    <section class="bloque" id="pQue"></section>
    <section class="bloque"><label class="campo" style="margin-top:0">Fecha del pago<input type="date" id="pFecha" value="${P.fecha}" max="${hoy()}"></label><label class="campo">Nota (opcional)<input id="pNota" maxlength="200"></label>
    <div id="pTotal"></div><button class="boton" id="pEnviar" data-ac="enviarPago">${P.tes ? 'Registrar el pago' : 'Enviar para verificación'}</button></section>`);
  $('#vista [type=file]').onchange = e => e.target.files[0] && subirPago(e.target.files[0]);
  pintarQue();
}
const pedirArchivo = (t, n, acepta) => `<label class="soltar">${ico('foto')}${esc(t)}<small>${esc(n)}</small><input type="file" accept="${acepta || 'image/*,application/pdf'}" aria-label="${esc(t)}"></label>`;
async function subirPago(f) {
  const caja = $('#pArchivo'), mio = P; caja.innerHTML = '<p class="cargando chico">Leyendo el comprobante…</p>';
  const otra = `<button class="enlace" data-ac="otroArchivo">Cambiar el archivo</button>`;
  try {
    const x = await prepararArchivo(f); if (P !== mio || !caja.isConnected) return;
    if (x.vista) caja.innerHTML = `<img class="miniatura" src="${x.vista}" alt="Comprobante elegido"><p class="cargando chico">Leyendo el comprobante…</p>`;
    const r = await api('subirComprobante', {archivo: x.archivo, mime: x.mime}); if (P !== mio || !caja.isConnected) return;
    P.archivo = r; const L = r.lectura;
    if (L.fecha) { P.fecha = L.fecha; $('#pFecha').value = L.fecha; }
    caja.innerHTML = (x.vista ? `<img class="miniatura" src="${x.vista}" alt="Comprobante elegido">` : `<p>${ico('archivo')} PDF cargado</p>`) +
      (L.duplicado ? `<div class="franja mal">Este comprobante ya está registrado (${pesos(L.duplicado.valor)}, ${fecha(L.duplicado.fecha)}).</div>` : '') +
      (L.destinoOk === false ? `<div class="franja ojo">No veo la cuenta del fondo en el comprobante. Revisa que la transferencia haya sido a ${esc(S.d.cuenta.llave)}.</div>` : '') +
      `<p class="nota" style="margin-top:12px">${L.valor ? `Leí un pago de <b>${pesos(L.valor)}</b>${L.fecha ? ' del ' + fecha(L.fecha) : ''}.` : 'No pude leer el valor. Elige abajo lo que pagaste.'}</p>${otra}`;
    if (L.valor && !Object.keys(P.sel).length) { if (P.tes && !P.id) pintarQue(); else { const m = combinar(itemsPago(), L.valor); if (m) m.forEach(o => { P.sel[o.k] = o.valor; }); } }
    pintarQue();
  } catch (e) { if (P === mio && caja.isConnected) { caja.innerHTML = `<div class="franja mal" style="margin-top:0">${esc(e.message)}</div>${otra}`; } }
}
A.otroArchivo = () => { P.archivo = null; $('#pArchivo').innerHTML = pedirArchivo('Elige la foto o el PDF', 'La captura que te da el banco al transferir'); $('#pArchivo [type=file]').onchange = e => e.target.files[0] && subirPago(e.target.files[0]); totalPago(); };
const itemsPago = () => (P.id ? pendientes(datosDe(P.id)).filter(o => o.valor > 0) : []).concat(P.extra);
/** Busca los pagos pendientes que suman exactamente lo que dice el comprobante (hasta 5 a la vez, primero los más urgentes). */
function combinar(items, total) {
  const L = items.slice(0, 14); let mejor = null;
  (function buscar(i, resto, sel) {
    if (Math.abs(resto) < 1) { if (!mejor || sel.length < mejor.length) mejor = sel.slice(); return; }
    if (i >= L.length || resto < 0 || sel.length >= 5 || (mejor && sel.length >= mejor.length)) return;
    sel.push(L[i]); buscar(i + 1, resto - L[i].valor, sel); sel.pop(); buscar(i + 1, resto, sel);
  })(0, total, []);
  if (!mejor) { const c = L.find(o => o.tipo === 'CUOTA PRÉSTAMO' && Math.abs(o.valor - total) <= S.d.cfg.tolerancia); if (c) mejor = [{...c, valor: total}]; }
  return mejor;
}
function pintarQue() {
  const caja = $('#pQue'); if (!caja) return;
  if (P.tes && !P.id) {
    const v = P.archivo && P.archivo.lectura.valor, sug = v ? S.d.adm.asociados.filter(a => a.estado === 'ACTIVO').map(a => ({a, m: combinar(pendientes(datosDe(a.id)).filter(o => o.valor > 0), v)})).filter(x => x.m).sort((x, y) => x.m.length - y.m.length || (x.m[0].vence < y.m[0].vence ? -1 : 1)).slice(0, 6) : [];
    caja.innerHTML = `<h2>¿Quién pagó?</h2>${sug.length ? `<p class="nota">Estos pagos pendientes suman ${pesos(v)}:</p><div class="lista">${sug.map((x, i) => `<button class="fila" data-ac="usarSugerido" data-i="${i}"><div><b>${esc(x.a.corto)}</b><div class="nota">${x.m.map(o => esc(o.texto)).join(' y ')}</div></div>${ico('sigue')}</button>`).join('')}</div>` : ''}
      <label class="campo">${sug.length ? 'O elige a otra persona' : 'Asociado'}${selAsociado('pQuien', '')}</label>`;
    P.sug = sug; $('#pQuien').onchange = e => { P.id = e.target.value; if (v) (combinar(itemsPago(), v) || []).forEach(o => { P.sel[o.k] = o.valor; }); pintarQue(); };
    return totalPago();
  }
  const L = itemsPago(), quien = P.tes ? S.d.adm.asociados.find(a => a.id === P.id) : null;
  caja.innerHTML = `<h2>${P.tes ? '¿Qué pagó ' + esc(quien.corto.split(' ')[0]) + '?' : '¿Qué pagaste?'}</h2><div>${L.map(o => `<label class="elegible"><input type="checkbox" data-k="${esc(o.k)}"${P.sel[o.k] !== undefined ? ' checked' : ''}><div>${esc(o.texto)}<div class="nota">${o.vence ? cuandoVence({...o, faltan: dias(o.vence, hoy())}) : esc(o.detalle || '')}</div>${P.sel[o.k] !== undefined ? `<input class="plata" inputmode="numeric" data-v="${esc(o.k)}" value="$${mil(P.sel[o.k])}" aria-label="Valor de ${esc(o.texto)}">` : ''}</div>${P.sel[o.k] === undefined ? `<span class="monto">${pesos(o.valor)}</span>` : ''}</label>`).join('') || '<p class="vacio">No hay pagos pendientes. Agrega lo que pagó.</p>'}</div>
    <button class="enlace" data-ac="otroConcepto">Agregar otro concepto</button>${P.tes ? '<br><button class="enlace" data-ac="otraPersona">Cambiar de persona</button>' : ''}`;
  caja.querySelectorAll('[data-k]').forEach(c => { c.onchange = () => { const o = L.find(x => x.k === c.dataset.k); if (c.checked) P.sel[o.k] = o.valor; else { delete P.sel[o.k]; P.extra = P.extra.filter(x => x.k !== o.k); } pintarQue(); }; });
  caja.querySelectorAll('[data-v]').forEach(c => { c.onclick = e => e.preventDefault(); c.oninput = () => { P.sel[c.dataset.v] = digitos(c.value); totalPago(); }; });
  totalPago();
}
const selAsociado = (id, valor, vacio) => `<select id="${id}"><option value="">${vacio || 'Elige a la persona'}</option>${S.d.adm.asociados.filter(a => a.estado === 'ACTIVO' || a.id === valor).map(a => `<option value="${esc(a.id)}"${a.id === valor ? ' selected' : ''}>${esc(a.corto)}</option>`).join('')}</select>`;
A.usarSugerido = el => { const x = P.sug[+el.dataset.i]; P.id = x.a.id; x.m.forEach(o => { P.sel[o.k] = o.valor; }); pintarQue(); };
A.otraPersona = () => { P.id = ''; P.sel = {}; P.extra = []; pintarQue(); };
function totalPago() {
  const t = suma(Object.values(P.sel)), v = P.archivo && P.archivo.lectura.valor, c = $('#pTotal'); if (!c) return;
  c.innerHTML = `<div class="pares" style="margin-top:16px"><div class="suma"><span>Total</span><span>${pesos(t)}</span></div></div>` + (v && t && Math.abs(v - t) >= 1 ? `<div class="franja ojo">El comprobante es por ${pesos(v)}: ${v > t ? `faltan ${pesos(v - t)} por asignar` : `asignaste ${pesos(t - v)} de más`}.</div>` : v && t ? '<p class="nota t-bien">Coincide con el comprobante.</p>' : '');
}
A.otroConcepto = () => {
  const x = datosDe(P.id), vig = x.prestamos.filter(p => p.estado !== 'PAGADO');
  hoja('Otro concepto', `<label class="campo">Concepto<select id="oT"><option value="AHORRO">Ahorro de otro mes</option>${vig.length ? '<option value="CUOTA PRÉSTAMO">Cuota de préstamo</option><option value="ABONO A CAPITAL">Abono a capital</option>' : ''}<option value="MULTA">Multa</option><option value="DEVOLUCIÓN ANTICIPO">Devolver dinero al fondo</option></select></label><div id="oC"></div>
    <label class="campo">Valor<input id="oV" class="plata" inputmode="numeric"></label><button class="boton" id="oB">Agregar</button>`);
  const camb = () => {
    const t = $('#oT').value, u = x.ahorros.filter(p => /^PAGADO/.test(p.estado)).map(p => p.periodo).sort().pop() || hoy().slice(0, 7); let sig = mesMas(u, 1); while (S.d.cfg.mesesExentos.includes(+sig.slice(5))) sig = mesMas(sig, 1);
    $('#oC').innerHTML = t === 'AHORRO' ? `<label class="campo">Mes<select id="oP">${Array.from({length: 18}, (_, i) => mesMas(sig, i - 3)).filter(m => !S.d.cfg.mesesExentos.includes(+m.slice(5))).map(m => `<option value="${m}"${m === sig ? ' selected' : ''}>${mayus(periodo(m))}</option>`).join('')}</select></label>` : /PRÉSTAMO|CAPITAL/.test(t) ? `<label class="campo">Préstamo<select id="oN">${vig.map(p => `<option value="${p.no}">No. ${p.no}, debe ${pesos(p.saldo)}</option>`).join('')}</select></label>` : '';
    if (t === 'AHORRO') $('#oV').value = pesos(x.cupos * (S.d.cfg.valorCupo + (x.pagaAdmin ? S.d.cfg.adminCupo : 0)));
  };
  $('#oT').onchange = camb; camb();
  $('#oB').onclick = () => {
    const o = {tipo: $('#oT').value, periodo: $('#oP') ? $('#oP').value : '', prestamo: $('#oN') ? +$('#oN').value : '', valor: digitos($('#oV').value)}; if (!o.valor) { $('#oV').focus(); return; }
    o.k = 'X' + nuevoId(); o.texto = nombreMov(o); P.extra.push(o); P.sel[o.k] = o.valor; cerrarHoja(); pintarQue();
  };
};
A.enviarPago = b => {
  const L = itemsPago().filter(o => P.sel[o.k] > 0).map(o => ({tipo: o.tipo, periodo: o.periodo || '', prestamo: o.prestamo || '', causal: o.causal || '', valor: P.sel[o.k], asociadoId: P.id}));
  ocupado(b, P.tes ? 'Registrando…' : 'Enviando…', async () => {
    if (!P.archivo && !P.tes) throw new Error('Falta el comprobante.');
    if (P.tes && !P.id) throw new Error('Elige quién pagó.');
    if (!L.length) throw new Error(P.tes ? 'Marca lo que pagó.' : 'Marca lo que pagaste.');
    const v = P.archivo && P.archivo.lectura.valor, t = suma(L, o => o.valor);
    if (v && Math.abs(v - t) >= 1 && !P.revisado) { P.revisado = true; throw new Error(`El comprobante es por ${pesos(v)} y marcaste ${pesos(t)}. Si está bien así, toca el botón otra vez.`); }
    await api(P.tes ? 'registrar' : 'reportarPago', {fecha: $('#pFecha').value, comprobante: P.archivo ? P.archivo.id : '', referencia: P.archivo ? P.archivo.lectura.referencia : '', nota: $('#pNota').value, lineas: L}, P.idem);
    const tes = P.tes; await refrescar().catch(() => {}); marco();
    mostrar(`<div class="entrada"><h1>${tes ? 'Pago registrado' : 'Pago enviado'}</h1><p>${pesos(t)}. ${tes ? 'Ya cuenta en el sistema.' : 'El tesorero lo verifica y lo verás en tus movimientos.'}</p>${tes ? '<button class="boton" data-ac="registrarOtro">Registrar otro</button><a class="boton otro" href="#/gestion">Volver a gestión</a>' : '<a class="boton" href="#/inicio">Volver al inicio</a>'}</div>`);
  });
};

// ------------------------------------------------------------------ préstamos
const estadoPrestamo = p => tag(p.estado, /MORA/.test(p.estado) ? plural(p.diasMora, 'día', 'días') : '');
const filaPrestamo = (p, conNombre) => `<a class="fila" href="#/prestamo/${p.no}"><div><b>${conNombre ? esc(p.nombre) + ', No. ' + p.no : 'Préstamo ' + p.no}</b><div class="nota">${pesos(p.monto)} del ${fecha(p.fecha)}. ${p.cuotasPagadas} de ${plural(p.totalCuotas, 'cuota', 'cuotas')}</div><div style="margin-top:6px">${estadoPrestamo(p)}</div></div><div class="der">${p.estado === 'PAGADO' ? '' : `<span class="monto">${pesos(p.saldo)}</span><div class="nota">por pagar</div>`}</div></a>`;
V.prestamos = {raiz: true, titulo: 'Préstamos', pinta() {
  const d = S.d, vig = d.prestamos.filter(p => p.estado !== 'PAGADO').sort((a, b) => b.diasMora - a.diasMora || b.no - a.no), pag = d.prestamos.filter(p => p.estado === 'PAGADO').sort((a, b) => b.no - a.no), sol = d.solicitudes.filter(s => s.estado === 'PENDIENTE' || (s.estado === 'RECHAZADA' && dias(hoy(), s.fecha) < 30));
  return `${sol.length ? `<section class="bloque"><h2>Lo que pediste</h2>${sol.map(s => `<div class="fila"><div>${pesos(s.monto)} a ${plural(s.cuotas, 'cuota', 'cuotas')}<div class="nota">${fecha(s.fecha)}${s.respuesta ? '. ' + esc(s.respuesta) : ''}</div>${s.estado === 'PENDIENTE' ? `<button class="enlace" data-ac="retirarSolicitud" data-id="${esc(s.id)}">Retirar la solicitud</button>` : ''}</div>${s.estado === 'PENDIENTE' ? '<span class="tag ojo">En espera</span>' : tag(s.estado)}</div>`).join('')}</section>` : ''}
    <section class="bloque"><h2>Vigentes</h2>${vig.length ? `<div class="lista">${vig.map(p => filaPrestamo(p)).join('')}</div>` : '<p class="vacio">No tienes préstamos vigentes.</p>'}<a class="boton" href="#/pedir">Pedir un préstamo</a></section>
    ${pag.length ? `<section class="bloque"><h2>Pagados</h2><div class="lista">${pag.map(p => filaPrestamo(p)).join('')}</div></section>` : ''}`;
}};
A.retirarSolicitud = async el => { if (await preguntar('Retirar la solicitud', 'El tesorero ya no la verá.', 'Retirar')) { try { await api('retirarSolicitud', {id: el.dataset.id}); await refrescar(); pintar(true); avisar('Solicitud retirada'); } catch (e) { avisar(e.message); } } };

V.prestamo = {de: 'prestamos', titulo: a => 'Préstamo ' + a[0], pinta([no]) {
  const p = (S.d.adm ? S.d.adm.prestamos : S.d.prestamos).find(x => x.no === +no); if (!p) return '<p class="vacio">No encuentro ese préstamo.</p>';
  const mio = p.asociadoId === S.d.yo.id, mov = (S.d.adm ? S.d.adm.movimientos : S.d.movimientos).filter(m => m.prestamo === p.no);
  return `<section class="suelto"><p class="nota">${mio ? '' : esc(p.nombre) + '. '}${pesos(p.monto)} el ${fecha(p.fecha, true)}</p><p style="font-size:36px;font-weight:700;line-height:1.15">${pesos(p.saldo)}</p><p class="nota">${p.estado === 'PAGADO' ? 'Pagado por completo.' : `Saldo por pagar; ${pesos(p.capitalPendiente)} son capital.`}</p><div style="margin-top:8px">${estadoPrestamo(p)}</div></section>
    ${p.vencido > 0 ? `<div class="franja mal">${pesos(p.vencido)} vencidos.</div>` : ''}
    <section class="bloque"><h2>Plan de pagos</h2><div class="tabla"><table><thead><tr><th>Cuota</th><th>Vence</th><th class="n">Valor</th></tr></thead><tbody>${p.cuotas.map(c => `<tr><td>${c.n}</td><td>${fecha(c.vence)}<div class="nota">${c.fechaPago ? 'Pagada el ' + fecha(c.fechaPago) : tag(c.estado)}</div></td><td class="n"><b>${pesos(c.valor)}</b><div class="nota">${c.pagado > 0 && c.pendiente > S.d.cfg.tolerancia ? 'Faltan ' + pesos(c.pendiente) : pesos(c.interes) + ' de interés'}</div></td></tr>`).join('')}</tbody></table></div>
      <button class="boton otro" data-ac="planPdf" data-no="${p.no}">${ico('archivo')}Plan de pagos en PDF</button>${S.d.tesorero && p.tienePlan ? `<button class="enlace" data-ac="planPdf" data-no="${p.no}" data-nuevo="1">Volver a crear el PDF</button>` : ''}</section>
    ${p.destino || p.nota ? `<section class="bloque"><h2>Notas</h2>${p.destino ? `<p>Para: ${esc(p.destino)}</p>` : ''}<p class="nota">${esc(p.nota)}</p></section>` : ''}
    <section class="bloque"><h2>Pagos y desembolsos</h2><div class="lista">${mov.map(m => filaMov(m)).join('') || '<p class="vacio">Sin movimientos.</p>'}</div></section>`;
}};

/** Mismo cálculo del sistema: cuotas mensuales el mismo día, capital parejo e interés sobre el saldo. */
function planDe(monto, n, tipo, desde) {
  const L = [], base = Math.floor(monto / n); let saldo = monto, ac = 0;
  for (let i = 1; i <= n; i++) {
    const [a, m, d] = desde.split('-').map(Number), mi = a * 12 + m - 1 + i, y = Math.floor(mi / 12), mm = mi % 12, ult = new Date(Date.UTC(y, mm + 1, 0)).getUTCDate();
    const cap = tipo === 'INTERESES' ? (i === n ? monto : 0) : (i === n ? monto - ac : base); ac += cap;
    L.push({n: i, vence: `${y}-${String(mm + 1).padStart(2, '0')}-${String(Math.min(d, ult)).padStart(2, '0')}`, capital: cap, interes: Math.round(saldo * S.d.cfg.tasa)}); saldo -= cap;
  }
  return L;
}
const tablaPlan = (L, total) => `<div class="tabla" style="margin-top:14px"><table><thead><tr><th>Cuota</th><th>Vence</th><th class="n">Capital</th><th class="n">Interés</th><th class="n">Total</th></tr></thead><tbody>${L.map(c => `<tr><td>${c.n}</td><td>${fecha(c.vence)}</td><td class="n">${pesos(c.capital)}</td><td class="n">${pesos(c.interes)}</td><td class="n"><b>${pesos(c.capital + c.interes)}</b></td></tr>`).join('')}</tbody></table></div><div class="pares"><div><span>Intereses en total</span><span>${pesos(suma(L, c => c.interes))}</span></div><div class="suma"><span>${total || 'Vas a pagar'}</span><span>${pesos(suma(L, c => c.capital + c.interes))}</span></div></div>`;
V.pedir = {de: 'prestamos', formulario: true, titulo: 'Pedir un préstamo', pinta() {
  const y = S.d.yo, f = S.d.fondo;
  mostrar(`<section class="bloque"><div class="pares"><div><span>Tu respaldo</span><span>${pesos(Math.max(0, y.disponible))}</span></div><div><span>El fondo puede prestar hoy</span><span>${pesos(f.disponible)}</span></div></div></section>
    <section class="bloque"><label class="campo" style="margin-top:0">¿Cuánto necesitas?<input id="sM" class="plata" inputmode="numeric"></label><label class="campo">¿En cuántos meses lo pagas?<select id="sC">${Array.from({length: 24}, (_, i) => `<option${i === 2 ? ' selected' : ''}>${i + 1}</option>`).join('')}</select></label>
    <label class="campo">¿Cómo lo pagas?<select id="sT"><option value="CAPITAL + INTERESES">Una parte del capital y los intereses cada mes</option><option value="INTERESES">Solo intereses cada mes y el capital al final</option></select></label><label class="campo">¿Para quién o para qué? (opcional)<input id="sD" maxlength="150"></label><div id="sP"></div><button class="boton" data-ac="enviarSolicitud">Enviar solicitud</button></section>`);
  const calc = () => {
    const m = digitos($('#sM').value), n = +$('#sC').value; if (m < 10000) { $('#sP').innerHTML = ''; return; }
    $('#sP').innerHTML = tablaPlan(planDe(m, n, $('#sT').value, hoy())) + (m > Math.max(0, y.disponible) ? '<div class="franja ojo">Pides más que tu respaldo, así que la solicitud necesita la aprobación de la mayoría.</div>' : '') + (m > f.disponible ? '<div class="franja ojo">Hoy el fondo no tiene todo ese dinero. Se desembolsaría cuando lo haya.</div>' : '') + `<p class="nota" style="margin-top:12px">Interés del ${String(Math.round(S.d.cfg.tasa * 1000) / 10).replace('.', ',')} % mensual sobre lo que vas debiendo. Las fechas definitivas dependen del día del desembolso.</p>`;
  };
  ['#sM', '#sC', '#sT'].forEach(s => $(s).addEventListener('input', () => setTimeout(calc)));
  S.idemSol = nuevoId();
}};
A.enviarSolicitud = b => ocupado(b, 'Enviando…', async () => {
  const m = digitos($('#sM').value); if (m < 10000) throw new Error('Escribe cuánto necesitas.');
  await api('solicitarPrestamo', {monto: m, cuotas: +$('#sC').value, tipo: $('#sT').value, destino: $('#sD').value}, S.idemSol); await refrescar(); avisar('Solicitud enviada'); ir('prestamos');
});

// ------------------------------------------------------------------ ahorros y movimientos
V.ahorros = {de: 'inicio', titulo: 'Ahorro mes a mes', pinta() {
  const L = S.d.ahorros.slice().reverse(), an = [...new Set(L.map(p => p.periodo.slice(0, 4)))];
  return `<section class="suelto"><p class="nota">Has ahorrado</p><p style="font-size:36px;font-weight:700;line-height:1.15">${pesos(S.d.yo.ahorros)}</p></section>` + an.map(a => `<section class="bloque"><h2>${a}</h2><div class="lista">${L.filter(p => p.periodo.startsWith(a)).map(p => `<div class="fila"><div>${mayus(MESES[+p.periodo.slice(5) - 1])}<div class="nota">${p.estado === 'EXENTO' ? 'Este mes no se ahorra' : p.fechaPago ? 'Pagado el ' + fecha(p.fechaPago) : 'Vence el ' + fecha(p.vence)}</div></div><div class="der">${p.estado === 'EXENTO' ? '' : `<span class="monto">${pesos(p.pagado || p.obligacion)}</span><div style="margin-top:4px">${tag(p.estado)}</div>`}</div></div>`).join('')}</div></section>`).join('');
}};
const filaMov = (m, nombre) => `<button class="fila" data-ac="verMov" data-id="${m.id}"><div>${nombre ? `<b>${esc(nombre)}</b><br>` : ''}${esc(nombreMov(m))}<div class="nota">${fecha(m.fecha)}${m.archivo ? ', con comprobante' : ''}</div></div><div class="der"><span class="monto">${m.sale ? '−' : ''}${pesos(m.valor)}</span>${m.estado === 'POR VERIFICAR' ? `<div style="margin-top:4px">${tag(m.estado)}</div>` : ''}</div></button>`;
V.movimientos = {de: 'inicio', titulo: 'Tus movimientos', pinta([n]) {
  const L = S.d.movimientos, tope = +n || 40;
  return `<section class="bloque"><div class="lista">${L.slice(0, tope).map(m => filaMov(m)).join('') || '<p class="vacio">Todavía no tienes movimientos.</p>'}</div>${L.length > tope ? `<a class="boton otro" href="#/movimientos/${tope + 60}">Ver más</a>` : ''}</section>`;
}};
A.verMov = el => {
  const m = (S.d.adm ? S.d.adm.movimientos : S.d.movimientos).find(x => x.id === el.dataset.id); if (!m) return;
  const a = S.d.adm && S.d.adm.asociados.find(x => x.id === m.asociadoId), mio = m.asociadoId === S.d.yo.id;
  hoja(nombreMov(m), `<div class="pares fino"><div class="suma"><span>Valor</span><span>${m.sale ? '−' : ''}${pesos(m.valor)}</span></div><div><span>Fecha</span><span>${fecha(m.fecha, true)}</span></div>${a && !mio ? `<div><span>Asociado</span><span>${esc(a.corto)}</span></div>` : ''}<div><span>Estado</span><span>${tag(m.estado)}</span></div>${m.referencia && !/^(SA|WA|PDF|CHAT|BANCO|B\d)/.test(m.referencia) ? `<div><span>Referencia</span><span>${esc(m.referencia)}</span></div>` : ''}${m.concepto ? `<div><span>Detalle</span><span>${esc(m.concepto)}</span></div>` : ''}${S.d.control && /^B\d/.test(m.banco) ? `<div><span>En el extracto</span><span>${esc(m.banco)}</span></div>` : ''}${S.d.control ? `<div><span>Número</span><span>${m.id}</span></div>` : ''}</div>
    ${m.nota && S.d.control ? `<p class="nota">${esc(m.nota)}</p>` : ''}${m.archivo && (mio || S.d.control) ? `<button class="boton otro" data-ac="comprobante" data-id="${m.id}">${ico('foto')}Ver comprobante</button>` : ''}
    ${mio && m.estado === 'POR VERIFICAR' && !S.d.tesorero ? `<button class="boton peligro" data-ac="retirarReporte" data-id="${m.id}">Retirar este reporte</button>` : ''}${S.d.tesorero ? `<div class="dos arriba"><button class="boton otro" data-ac="corregirMov" data-id="${m.id}">Corregir</button><button class="boton peligro" data-ac="anularMov" data-id="${m.id}">Anular</button></div>` : ''}`);
};
A.retirarReporte = async el => { if (!(await preguntar('Retirar el reporte', 'El pago deja de aparecer. Puedes reportarlo otra vez.', 'Retirar', {peligro: true}))) return; try { await api('retirarReporte', {ids: [el.dataset.id]}); await refrescar(); pintar(true); avisar('Reporte retirado'); } catch (e) { avisar(e.message); } };

// ------------------------------------------------------------------ el fondo
V.fondo = {raiz: true, titulo: 'El fondo', pinta() {
  const f = S.d.fondo, m = f.mes, faltan = m.total - m.pagados - m.vencidos, max = Math.max(1, ...f.flujo.map(x => Math.max(x.ingresos, x.egresos)));
  const produjo = [['Intereses de los préstamos', f.intereses], ['Actividades', f.eventosNeto], ['Multas', f.multas], ['Intereses de la cuenta', f.rendimientos], ['Otros', f.otros], ['Gastos', -f.gastos]].filter(x => Math.abs(x[1]) > .5);
  return `${m.exento ? rueda(tramos([[m.total, 'lleno']]), `<span class="cifra" style="font-size:24px">${mayus(periodo(m.periodo))}</span><span class="nota">sin ahorro</span>`) : rueda(tramos([[m.pagados, 'lleno'], [m.vencidos, 'tarde'], [faltan, '']]), `<span class="cifra">${m.pagados} de ${m.total}</span><span class="nota">cupos pagos en ${periodo(m.periodo)}</span>`)}
    <section class="bloque"><h2>Dónde está el dinero</h2><div class="pares"><div><span>En la cuenta</span><span>${pesos(f.caja)}</span></div><div><span>Prestado</span><span>${pesos(f.cartera)}</span></div>${f.anticipos > .5 ? `<div><span>Por devolver al fondo</span><span>${pesos(f.anticipos)}</span></div>` : ''}<div class="suma"><span>Total</span><span>${pesos(f.caja + f.cartera + f.anticipos)}</span></div></div><p class="nota" style="margin-top:8px">Para prestar hay <b>${pesos(f.disponible)}</b>. Se guarda una reserva solidaria de ${pesos(f.reserva)}.</p></section>
    <section class="bloque"><h2>Lo que ha producido</h2><div class="pares">${produjo.map(x => `<div><span>${x[0]}</span><span>${pesos(x[1])}</span></div>`).join('')}<div class="suma"><span>Utilidades</span><span>${pesos(suma(produjo, x => x[1]))}</span></div></div><p class="nota" style="margin-top:8px">Se reparten por cupo entre los ${f.asociados} asociados.</p></section>
    ${f.eventos.length ? `<section class="bloque"><h2>Actividades</h2>${f.eventos.map(e => `<div class="fila"><div>${esc(mayus(e.nombre.toLowerCase()))}<div class="nota">Entraron ${pesos(e.ingresos)} y se gastaron ${pesos(e.gastos)}</div></div><div class="der monto">${pesos(e.ingresos - e.gastos)}</div></div>`).join('')}</section>` : ''}
    <section class="bloque"><h2>Entradas y salidas por mes</h2><div class="barras" role="img" aria-label="Entradas y salidas de los últimos meses">${f.flujo.map(x => `<div><i style="height:${Math.round(x.ingresos / max * 100)}%"></i><i style="height:${Math.round(x.egresos / max * 100)}%"></i><span>${MESES[+x.periodo.slice(5) - 1].slice(0, 3)}</span></div>`).join('')}</div><div class="clave"><span><i></i>Entradas</span><span><i></i>Salidas</span></div></section>
    <section class="bloque"><h2>Préstamos vigentes</h2><div class="lista">${f.prestamos.slice().sort((a, b) => b.no - a.no).map(p => `<div class="fila"><div>${esc(p.nombre)}, No. ${p.no}<div class="nota">${pesos(p.monto)} del ${fecha(p.fecha)}</div></div><div class="der"><span class="monto">${pesos(p.capital)}</span><div class="nota">de capital</div></div></div>`).join('')}</div></section>
    <nav class="bloque lista">${enlace('documentos', 'Documentos del fondo', 'Estatutos, actas y otros archivos')}</nav>`;
}};
V.documentos = {de: 'fondo', titulo: 'Documentos', pinta() {
  mostrar('<p class="cargando">Buscando los documentos…</p>');
  api('documentos').then(L => {
    if (ruta()[0] !== 'documentos') return;
    mostrar(`<section class="bloque"><div class="lista">${L.map(x => `<button class="fila" data-ac="documento" data-id="${esc(x.id)}" data-nombre="${esc(x.nombre)}"><div>${esc(x.nombre)}<div class="nota">${fecha(x.fecha)}</div></div>${ico('archivo')}</button>`).join('') || '<p class="vacio">Todavía no hay documentos.</p>'}</div>${S.d.tesorero ? `<div style="margin-top:14px">${pedirArchivo('Subir un documento', 'Lo podrán ver todos los asociados')}</div>` : ''}</section>`);
    if (S.d.tesorero) $('#vista [type=file]').onchange = async e => {
      const f = e.target.files[0]; if (!f) return; const nombre = await preguntar('Subir documento', 'Escribe el nombre con el que lo verán los asociados.', 'Subir', {campo: 'Nombre'}); if (!nombre) return;
      mostrar('<p class="cargando">Subiendo…</p>'); try { const x = await prepararArchivo(f); await api('subirDocumento', {archivo: x.archivo, mime: x.mime, nombre}); avisar('Documento guardado'); } catch (z) { avisar(z.message); } pintar();
    };
  }).catch(e => { if (S.token) mostrar(`<div class="franja mal">${esc(e.message)}</div>`); });
}};
A.documento = el => verArchivo(el.dataset.nombre, 'verDocumento', {id: el.dataset.id});

// ------------------------------------------------------------------ mi cuenta
V.cuenta = {raiz: true, titulo: 'Tu cuenta', pinta() {
  const y = S.d.yo;
  return `<section class="bloque"><h2>${esc(y.corto)}</h2><div class="pares fino"><div><span>Celular</span><span>${esc(y.celular)}</span></div><div><span>Cupos</span><span>${y.cupos}</span></div>${S.d.rol ? `<div><span>Cargo</span><span>${esc(mayus(S.d.rol.toLowerCase()))}</span></div>` : ''}</div><p class="nota" style="margin-top:8px">Para cambiar tu celular, escríbele al tesorero.</p></section>
    <nav class="bloque lista">${enlace('pin', 'Cambiar mi PIN')}${enMovil() && !instalada() ? `<button class="fila" data-ac="instalar"><div>Poner la app en la pantalla de inicio</div>${ico('mas')}</button>` : ''}${enlace('documentos', 'Documentos del fondo')}</nav>
    <button class="boton otro" data-ac="salir">Cerrar sesión</button><button class="enlace" data-ac="salir" data-todas="1" style="display:block;margin:6px auto 0">Cerrarla en todos mis equipos</button>`;
}};
V.pin = {de: 'cuenta', formulario: true, titulo: 'Cambiar mi PIN', pinta() { mostrar(`<section class="bloque">${formPin(true)}</section>`); alGuardarPin(() => { avisar('PIN cambiado'); ir('cuenta'); }); }};
A.salir = async el => { if (!(await preguntar('Cerrar sesión', 'Para volver a entrar necesitas tu celular y tu PIN.', 'Cerrar sesión'))) return; const todas = !!el.dataset.todas; api('salir', {todas}).catch(() => {}).finally(() => { olvidar(); history.replaceState(null, '', '#/'); entrada(); }); };
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const enMovil = () => /android|iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let instalador = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalador = e; });
A.instalar = async () => {
  if (instalador) { instalador.prompt(); await instalador.userChoice; instalador = null; return; }
  const ios = !/android/i.test(navigator.userAgent);
  hoja('Poner la app en tu celular', ios ? '<p>1. Abre esta página en Safari.</p><p>2. Toca el botón Compartir, el cuadro con la flecha hacia arriba.</p><p>3. Elige «Agregar a inicio» y toca «Agregar».</p>' : '<p>1. Abre esta página en Chrome.</p><p>2. Toca el menú de los tres puntos.</p><p>3. Elige «Agregar a la pantalla principal» o «Instalar app».</p>');
};
