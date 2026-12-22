// Emulador mínimo de Apps Script: ejecuta el código de ../apps-script con hojas y Drive en memoria.
// node pruebas/emulador.js [datos.json]   → sirve la app en http://localhost:8787 con la API en /exec
const fs = require('fs'), vm = require('vm'), crypto = require('crypto'), http = require('http'), path = require('path'), zlib = require('zlib');
const RAIZ = path.join(__dirname, '..'), GAS = path.join(RAIZ, 'apps-script');
const lista = f => f.split(' ');

class Rango {
  constructor(h, r, c, nr, nc) { if (!(r >= 1 && c >= 1 && nr >= 1 && nc >= 1)) throw new Error('Rango inválido en ' + h.nombre + ': ' + [r, c, nr, nc]); Object.assign(this, {h, r, c, nr, nc}); }
  getValues() { return Array.from({length: this.nr}, (_, i) => Array.from({length: this.nc}, (_, j) => { const v = (this.h.d[this.r - 1 + i] || [])[this.c - 1 + j]; return v === undefined || v === null ? '' : v; })); }
  getValue() { return this.getValues()[0][0]; }
  setValues(v) {
    if (v.length !== this.nr || v.some(f => f.length !== this.nc)) throw new Error('setValues: ' + v.length + '×' + (v[0] || []).length + ' en un rango de ' + this.nr + '×' + this.nc + ' (' + this.h.nombre + ')');
    if (this.r + this.nr - 1 > this.h.filas || this.c + this.nc - 1 > this.h.cols) throw new Error('Fuera de la hoja ' + this.h.nombre);
    v.forEach((f, i) => f.forEach((x, j) => this.h.validar(this.r + i, this.c + j, x)));
    v.forEach((f, i) => { const k = this.r - 1 + i, fila = this.h.d[k] = this.h.d[k] || []; f.forEach((x, j) => { fila[this.c - 1 + j] = typeof x === 'string' && x[0] === "'" ? x.slice(1) : x; }); });
    return this;
  }
  setValue(v) { return this.setValues([[v]]); }
  setBackgrounds(v) { if (v.length !== this.nr || v[0].length !== this.nc) throw new Error('setBackgrounds: tamaño'); return this; }
}
lista('setNumberFormat setFontWeight setBackground setFontColor setWrap setWrapStrategy setVerticalAlignment setHorizontalAlignment setFontSize setFontStyle').forEach(m => { Rango.prototype[m] = function () { return this; }; });
Rango.prototype.setDataValidation = function (regla) { this.h.reglas = this.h.reglas.filter(x => !(x.r === this.r && x.c === this.c && x.nr === this.nr && x.nc === this.nc)); if (regla) this.h.reglas.push({r: this.r, c: this.c, nr: this.nr, nc: this.nc, regla}); return this; };
class Hoja {
  constructor(n) { this.nombre = n; this.d = []; this.filas = 1000; this.cols = 26; this.reglas = []; }
  validar(r, c, x) {
    if (x === '' || x === null || x === undefined) return;
    this.reglas.forEach(g => {
      if (r < g.r || c < g.c || r >= g.r + g.nr || c >= g.c + g.nc || g.regla.libre) return;
      const permitidos = g.regla.lista || g.regla.rango.getValues().map(f => String(f[0]));
      if (!permitidos.includes(String(x))) throw new Error('Validación de datos en ' + this.nombre + ' fila ' + r + ' columna ' + c + ': ' + x);
    });
  }
  getName() { return this.nombre; }
  getMaxRows() { return this.filas; } getMaxColumns() { return this.cols; }
  insertRowsAfter(_, n) { this.filas += n; } insertColumnsAfter(_, n) { this.cols += n; }
  getLastRow() { let n = this.d.length; while (n > 0 && !(this.d[n - 1] || []).some(v => v !== '' && v !== null && v !== undefined)) n--; return n; }
  getRange(r, c, nr, nc) { return typeof r === 'string' ? new Rango(this, 2, 1, 199, 1) : new Rango(this, r, c, nr === undefined ? 1 : nr, nc === undefined ? 1 : nc); }
  appendRow(f) { this.getRange(this.getLastRow() + 1, 1, 1, f.length).setValues([f]); return this; }
  clear() { this.d = []; return this; }
  getProtections() { return []; } protect() { return {setDescription() { return this; }, setWarningOnly() { return this; }}; }
}
lista('setFrozenRows setFrozenColumns setColumnWidth setHiddenGridlines setTabColor').forEach(m => { Hoja.prototype[m] = function () { return this; }; });

function crear(opciones) {
  const op = opciones || {}, props = {}, cache = new Map(), correos = [], archivos = {}, hojas = {}, orden = [], ocr = {texto: ''};
  const libro = {getSheetByName: n => hojas[n] || null, insertSheet: n => { orden.push(n); return (hojas[n] = new Hoja(n)); }, getId: () => 'LIBRO', toast() {}, setSpreadsheetTimeZone() {}, setSpreadsheetLocale() {}, setActiveSheet() {}, moveActiveSheet() {}};
  const iter = L => { let i = 0; return {hasNext: () => i < L.length, next: () => L[i++]}; };
  const blob = (bytes, mime, name) => ({b: Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.map(x => x & 255)), mime, name, getContentType() { return this.mime; }, setContentType(m) { this.mime = m; return this; }, getName() { return this.name; }, setName(n) { this.name = n; return this; },
    getBytes() { return Array.from(this.b).map(x => (x > 127 ? x - 256 : x)); }, getDataAsString() { return this.b.toString('utf8'); }, getAs(m) { return blob(this.b, m, this.name); }});
  const nuevoId = () => crypto.randomBytes(22).toString('base64url').replace(/^-/, 'A').padEnd(33, 'x');
  const archivo = (b, padre) => { const id = nuevoId(), f = {id, blob: b, padre, creado: new Date(), basura: false, getId: () => id, getName: () => f.blob.name, setName: n => { f.blob.name = n; return f; }, getBlob: () => f.blob, getSize: () => f.blob.b.length, getMimeType: () => f.blob.mime,
    getUrl: () => 'https://drive.google.com/file/d/' + id + '/view', getParents: () => iter(padre ? [padre] : []), setTrashed: v => { f.basura = v; }, getLastUpdated: () => f.creado, getDateCreated: () => f.creado, getAs: m => f.blob.getAs(m)}; archivos[id] = f; return f; };
  const carpeta = (n, padre) => { const id = nuevoId(), c = {id, carpeta: true, getId: () => id, getName: () => n, subs: [], getParents: () => iter(padre ? [padre] : []), createFolder: m => { const s = carpeta(m, c); c.subs.push(s); return s; }, getFoldersByName: m => iter(c.subs.filter(s => s.getName() === m)),
    createFile: b => archivo(b, c), getFiles: () => iter(Object.values(archivos).filter(f => f.padre === c && !f.basura)), getFilesByName: m => iter(Object.values(archivos).filter(f => f.padre === c && !f.basura && f.getName() === m))}; archivos[id] = c; return c; };
  const raiz = carpeta('SISTEMA CONTABLE');
  archivos.LIBRO = {getParents: () => iter([raiz])};
  const val = () => { const g = {}, b = {requireValueInList: L => { g.lista = Array.from(L).map(String); return b; }, requireValueInRange: r => { g.rango = r; return b; }, setAllowInvalid: v => { g.libre = v; return b; }, build: () => Object.assign({}, g)}; return b; };
  const ctx = {
    console: op.callado ? {log() {}, warn() {}, error() {}} : console,
    SpreadsheetApp: {getActive: () => libro, flush() {}, newDataValidation: val, ProtectionType: {SHEET: 1}, WrapStrategy: {CLIP: 1}},
    PropertiesService: {getScriptProperties: () => ({getProperty: k => (k in props ? props[k] : null), setProperty(k, v) { props[k] = String(v); }, setProperties(o) { Object.keys(o).forEach(k => { props[k] = String(o[k]); }); }, deleteProperty(k) { delete props[k]; }})},
    CacheService: {getScriptCache: () => ({get: k => (cache.has(k) ? cache.get(k) : null), put(k, v) { cache.set(k, String(v)); }, putAll(o) { Object.keys(o).forEach(k => { if (Buffer.byteLength(o[k]) > 100000) throw new Error('caché: valor muy grande'); cache.set(k, String(o[k])); }); }, getAll: ks => Object.fromEntries(ks.filter(k => cache.has(k)).map(k => [k, cache.get(k)])), remove(k) { cache.delete(k); }})},
    LockService: {getScriptLock: () => ({waitLock() {}, tryLock: () => true, releaseLock() {}})},
    Utilities: {
      DigestAlgorithm: {SHA_256: 'sha256'}, Charset: {UTF_8: 'utf8'}, sleep() {}, getUuid: () => crypto.randomUUID(),
      computeDigest: (a, s) => Array.from(crypto.createHash('sha256').update(String(s), 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)),
      computeHmacSha256Signature: (v, k) => Array.from(crypto.createHmac('sha256', k).update(String(v), 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)),
      base64Encode: b => Buffer.from(b.map(x => x & 255)).toString('base64'), base64Decode: s => Array.from(Buffer.from(s, 'base64')).map(b => (b > 127 ? b - 256 : b)), newBlob: blob,
      formatDate(d, tz, f) { const p = n => String(n).padStart(2, '0'), h = d.getHours(); return f.replace('yyyy', d.getFullYear()).replace('yy', String(d.getFullYear()).slice(2)).replace('MM', p(d.getMonth() + 1)).replace('dd', p(d.getDate())).replace(/\bd\b/, d.getDate()).replace('HH', p(h)).replace('mm', p(d.getMinutes())).replace('ss', p(d.getSeconds())).replace(/\bh\b/, ((h + 11) % 12) + 1).replace(' a', h < 12 ? ' a. m.' : ' p. m.'); }
    },
    DriveApp: {getFolderById: id => { if (!archivos[id] || !archivos[id].carpeta) throw new Error('carpeta'); return archivos[id]; }, getFileById: id => { if (!archivos[id]) throw new Error('archivo'); return archivos[id]; }, getRootFolder: () => raiz},
    Drive: {Files: {create: () => ({id: 'ocr'}), remove() {}}}, DocumentApp: {openById: () => ({getBody: () => ({getText: () => ocr.texto})})},
    HtmlService: {createHtmlOutput: h => ({getAs: m => blob(Buffer.from(h), m, 'x.pdf'), setTitle() { return this; }, html: h})},
    ContentService: {MimeType: {JSON: 'application/json'}, createTextOutput: t => ({t, setMimeType() { return this; }})},
    MailApp: {sendEmail: o => correos.push(o)}, Session: {getEffectiveUser: () => ({getEmail: () => 'tesorero@ejemplo.com'})},
    UrlFetchApp: {fetchAll: r => r.map(() => ({getResponseCode: () => 404})), fetch: () => ({getBlob: () => blob(Buffer.from('xlsx'), 'application/xlsx', 'x')})},
    ScriptApp: {WeekDay: {SUNDAY: 0}, getOAuthToken: () => 'x', getProjectTriggers: () => [], newTrigger: () => { const t = {timeBased: () => t, everyMinutes: () => t, onWeekDay: () => t, atHour: () => t, create() {}}; return t; }}
  };
  vm.createContext(ctx);
  fs.readdirSync(GAS).filter(f => f.endsWith('.gs')).forEach(f => vm.runInContext(fs.readFileSync(path.join(GAS, f), 'utf8'), ctx, {filename: f}));
  ctx.configurarHojas();
  const api = (accion, datos, token) => JSON.parse(ctx.doPost({postData: {contents: JSON.stringify({accion, datos, token})}}).t);
  return {ctx, libro, hojas, props, cache, correos, archivos, ocr, raiz, blob, api, cargar: d => { ctx.cargarDatos_(d); ctx.marcarCambio_(); }};
}
module.exports = {crear};

if (require.main === module) {
  const E = crear(), d = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : require('./datos_ficticios.js');
  E.cargar(d);
  const pines = JSON.parse(process.env.PINES || '{}');
  Object.keys(pines).forEach(id => E.ctx.guardarPin_(id, pines[id], false));
  const TIPO = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json'};
  http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]);
    if (u === '/ocr' && q.method === 'POST') { let b = ''; q.on('data', c => b += c).on('end', () => { E.ocr.texto = b; r.end('ok'); }); return; }
    if (u === '/exec') {
      const p = []; q.on('data', c => p.push(c)).on('end', () => { const t0 = Date.now(), s = E.ctx.doPost({postData: {contents: Buffer.concat(p).toString('utf8')}}).t; r.setHeader('Access-Control-Allow-Origin', '*'); r.setHeader('Content-Type', 'application/json'); setTimeout(() => r.end(s), +(process.env.DEMORA || 0)); if (process.env.VER) console.log(JSON.parse(Buffer.concat(p)).accion, s.length, Date.now() - t0 + 'ms', s.slice(0, 120)); });
      return;
    }
    const f = path.join(RAIZ, 'docs', u === '/' ? 'index.html' : u);
    if (!f.startsWith(path.join(RAIZ, 'docs')) || !fs.existsSync(f)) { r.statusCode = 404; return r.end('no'); }
    r.setHeader('Content-Type', TIPO[path.extname(f)] || 'application/octet-stream');
    let c = fs.readFileSync(f);
    if (u.endsWith('config.js')) c = Buffer.from("window.FONDO = {api: '/exec', nombre: 'Fondo de prueba'};");
    r.end(c);
  }).listen(8787, () => console.log('App de prueba en http://localhost:8787'));
}
