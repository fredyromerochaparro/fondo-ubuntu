/* Guarda los archivos de la app para que abra rápido y sin conexión. Los datos del fondo nunca pasan por aquí. */
const VERSION = 'fondo-1.1.0';
const ARCHIVOS = ['./', 'index.html', 'estilos.css', 'config.js', 'app.js', 'gestion.js', 'arranque.js', 'manifest.webmanifest', 'fuentes/gabarito.woff2', 'iconos/logo.svg', 'iconos/icono-32.png', 'iconos/icono-180.png', 'iconos/icono-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS.map(a => new Request(a, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(L => Promise.all(L.filter(k => k.startsWith('fondo-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  if (e.request.method === 'POST' && u.pathname.endsWith('/compartir')) {
    e.respondWith((async () => {
      try { const f = (await e.request.formData()).get('archivo'); if (f && f.size) await (await caches.open('compartido')).put('archivo', new Response(f, {headers: {'Content-Type': f.type || 'application/octet-stream', 'X-Nombre': encodeURIComponent(f.name || 'comprobante')}})); } catch (x) { /* abre sin archivo */ }
      return Response.redirect('./?compartido=1', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then(r => r || fetch(e.request).catch(() => (e.request.mode === 'navigate' ? caches.match('./') : Response.error()))));
});
