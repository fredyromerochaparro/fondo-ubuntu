/**
 * SESIONES — entrada a la app con celular y PIN.
 * ----------------------------------------------
 * - Los PIN se guardan como resumen (hash) con sal y con una clave secreta del proyecto, en las propiedades
 *   del script: no están en la hoja ni se pueden leer desde ella.
 * - El PIN que asigna el tesorero es temporal: vence a los 7 días y la app pide cambiarlo al entrar.
 * - Tras varios intentos fallidos hay bloqueos cada vez más largos. El mensaje es el mismo si falla el celular o el PIN.
 * - De cada sesión se guarda solo el resumen de su llave. Duran 30 días (7 para quien administra) y se renuevan con el uso.
 */

var ROLES_CONTROL = ['TESORERO', 'REVISOR FISCAL', 'PRESIDENTA', 'PRESIDENTE', 'TITULAR CUENTA'];
var DIA_MS = 86400000;

/** Error que la app le puede mostrar a la persona. */
function fallo_(mensaje, codigo) { var e = new Error(mensaje); e.visible = true; e.codigo = codigo || ''; return e; }

function hexa_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function secreto_() {
  var s = props_().getProperty('SECRETO');
  if (!s) { s = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); props_().setProperty('SECRETO', s); }
  return s;
}
function resumen_(texto) {
  var h = Utilities.computeHmacSha256Signature(texto, secreto_());
  for (var i = 0; i < 40; i++) h = Utilities.computeHmacSha256Signature(hexa_(h), secreto_());
  return hexa_(h);
}
function resumenLlave_(t) { return hexa_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t, Utilities.Charset.UTF_8)).slice(0, 40); }
function soloDigitos_(v) { return txt_(v).replace(/\D/g, ''); }
function celular_(v) { var d = soloDigitos_(v); return d.length > 10 ? d.slice(-10) : d; }

function guardarPin_(id, pin, temporal) {
  var sal = Utilities.getUuid().replace(/-/g, '').slice(0, 20);
  props_().setProperty('pin-' + id, JSON.stringify({s: sal, h: resumen_(sal + '|' + pin), t: temporal ? 1 : 0, f: Date.now()}));
  props_().deleteProperty('fallos-' + id);
  var fa = filaPorId_('ASOCIADOS', id);
  if (fa) hoja_('ASOCIADOS').getRange(fa.fila, col_('ASOCIADOS', 'ACCESO A LA APP')).setValue(temporal ? 'PIN temporal enviado' : 'Activo');
}

function pinAleatorio_() {
  var pin;
  do {
    var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid());
    var n = ((b[0] & 255) * 16777216 + (b[1] & 255) * 65536 + (b[2] & 255) * 256 + (b[3] & 255)) % 1000000;
    pin = ('000000' + n).slice(-6);
  } while (pinFacil_(pin));
  return pin;
}
function pinFacil_(p) { return /^(\d)\1+$/.test(p) || /^(\d\d)\1+$/.test(p) || /^(\d\d\d)\1+$/.test(p) || '01234567890123456789'.indexOf(p) >= 0 || '98765432109876543210'.indexOf(p) >= 0; }

/** Asigna un PIN temporal y cierra las sesiones abiertas de esa persona. Devuelve el PIN una sola vez. */
function asignarPin_(id, quien) {
  if (!filaPorId_('ASOCIADOS', id)) throw fallo_('No existe el asociado ' + id + '.');
  var pin = pinAleatorio_();
  guardarPin_(id, pin, true);
  props_().deleteProperty('ses-' + id);
  anotar_(quien, 'PIN TEMPORAL', id);
  return pin;
}

function sesiones_(id) { try { return JSON.parse(props_().getProperty('ses-' + id) || '[]'); } catch (e) { return []; } }
function guardarSesiones_(id, L) {
  var ahora = Date.now();
  L = L.filter(function (s) { return s.e > ahora; }).sort(function (a, b) { return b.e - a.e; }).slice(0, 6);
  if (L.length) props_().setProperty('ses-' + id, JSON.stringify(L)); else props_().deleteProperty('ses-' + id);
}
function duracion_(rol) { return (ROLES_CONTROL.indexOf(rol) >= 0 ? 7 : 30) * DIA_MS; }

function accEntrar_(d) {
  var cel = celular_(d.celular), pin = soloDigitos_(d.pin), MAL = 'El celular o el PIN no son correctos.';
  if (cel.length !== 10 || pin.length < 4 || pin.length > 8) throw fallo_(MAL);
  var filas = filas_('ASOCIADOS').filter(function (f) { return celular_(f[9]) === cel && txt_(f[5]).toUpperCase() !== 'RETIRADO'; });
  var fa = filas.length === 1 ? filas[0] : null, id = fa ? txt_(fa[0]) : 'X' + cel;
  // Bloqueo progresivo por celular (también para celulares que no existen, para no revelar cuáles sí).
  var kF = 'fallos-' + id, fallos = {n: 0, h: 0};
  try { fallos = JSON.parse((fa ? props_().getProperty(kF) : CacheService.getScriptCache().get(kF)) || '{"n":0,"h":0}'); } catch (e) { /* vacío */ }
  if (fallos.h > Date.now()) throw fallo_('Demasiados intentos. Espera ' + Math.ceil((fallos.h - Date.now()) / 60000) + ' minutos o pídele un PIN nuevo al tesorero.');
  var g = null;
  try { g = fa ? JSON.parse(props_().getProperty('pin-' + id) || 'null') : null; } catch (e) { g = null; }
  var bien = resumen_((g ? g.s : 'nada') + '|' + pin) === (g ? g.h : '');
  if (!bien) {
    fallos.n++;
    if (fallos.n % 5 === 0) fallos.h = Date.now() + [15, 60, 360, 1440][Math.min(3, fallos.n / 5 - 1)] * 60000;
    var txtF = JSON.stringify(fallos);
    if (fa) props_().setProperty(kF, txtF); else CacheService.getScriptCache().put(kF, txtF, 21600);
    Utilities.sleep(600);
    throw fallo_(MAL);
  }
  if (g.t && Date.now() - g.f > 7 * DIA_MS) throw fallo_('Ese PIN temporal ya venció. Pídele uno nuevo al tesorero.');
  props_().deleteProperty(kF);
  return abrirSesion_(id, txt_(fa[6]).toUpperCase(), !!g.t, d.equipo);
}

function abrirSesion_(id, rol, temporal, equipo) {
  var llave = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''), ahora = Date.now();
  var L = sesiones_(id);
  L.push({h: resumenLlave_(llave), e: ahora + duracion_(rol), d: limpiar_(equipo, 60), t: temporal ? 1 : 0});
  guardarSesiones_(id, L);
  var fa = filaPorId_('ASOCIADOS', id);
  if (fa) hoja_('ASOCIADOS').getRange(fa.fila, col_('ASOCIADOS', 'ÚLTIMO INGRESO')).setValue(new Date());
  return {token: id + '.' + llave, cambiarPin: temporal};
}

/** Valida la llave y devuelve {id, nombre, rol, control, temporal}. */
function sesion_(token) {
  var p = txt_(token).split('.');
  if (p.length !== 2 || !/^[A-Z0-9_]{2,20}$/.test(p[0]) || !/^[0-9a-f]{64}$/.test(p[1])) throw fallo_('Vuelve a entrar.', 'SESION');
  var L = sesiones_(p[0]), h = resumenLlave_(p[1]), ahora = Date.now();
  var s = L.filter(function (x) { return x.h === h && x.e > ahora; })[0];
  if (!s) throw fallo_('Tu sesión terminó. Vuelve a entrar.', 'SESION');
  var a = asociado_(p[0]);
  if (!a || a.estado === 'RETIRADO') throw fallo_('Tu acceso está cerrado. Habla con el tesorero.', 'SESION');
  var rol = a.rol, dur = duracion_(rol);
  if (s.e - ahora < dur / 2) { s.e = ahora + dur; guardarSesiones_(p[0], L); }
  return {id: p[0], nombre: a.nombre, rol: rol, control: ROLES_CONTROL.indexOf(rol) >= 0, tesorero: rol === 'TESORERO', llave: h, temporal: !!s.t};
}

function accSalir_(d, ses) {
  guardarSesiones_(ses.id, d.todas ? [] : sesiones_(ses.id).filter(function (s) { return s.h !== ses.llave; }));
  return true;
}

function accCambiarPin_(d, ses) {
  var nuevo = soloDigitos_(d.nuevo), g = JSON.parse(props_().getProperty('pin-' + ses.id) || 'null');
  if (nuevo.length !== 6) throw fallo_('El PIN nuevo debe tener 6 números.');
  if (pinFacil_(nuevo)) throw fallo_('Ese PIN es muy fácil de adivinar. Elige otro.');
  // Quien acaba de entrar con un PIN temporal no tiene que volver a escribirlo.
  if (!ses.temporal && (!g || resumen_(g.s + '|' + soloDigitos_(d.actual)) !== g.h)) { Utilities.sleep(600); throw fallo_('El PIN actual no es correcto.'); }
  guardarPin_(ses.id, nuevo, false);
  // Las demás sesiones se cierran; esta sigue.
  guardarSesiones_(ses.id, sesiones_(ses.id).filter(function (s) { return s.h === ses.llave; }).map(function (s) { s.t = 0; return s; }));
  anotar_(ses.id, 'CAMBIO DE PIN', '');
  return true;
}
