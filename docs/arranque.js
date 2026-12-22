'use strict';
/* Arranque: abre con los datos guardados en el celular y luego los actualiza. Recibe archivos compartidos desde otras apps. */
(async () => {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    const habia = !!navigator.serviceWorker.controller; let ya = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!habia || ya) return; ya = true; const v = V[ruta()[0]]; if (!v || !v.formulario) location.reload(); });
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  // Archivo compartido desde WhatsApp u otra app (Android): el service worker lo dejó en la caché.
  if (/compartido/.test(location.search)) {
    history.replaceState(null, '', location.pathname + '#/pagar');
    try { const c = await caches.open('compartido'), r = await c.match('archivo'); if (r) { const b = await r.blob(); S.compartido = new File([b], decodeURIComponent(r.headers.get('X-Nombre') || 'comprobante'), {type: b.type}); await c.delete('archivo'); } } catch (e) { /* sin archivo */ }
  }
  S.token = leer('token');
  if (!S.token) return entrada();
  try { S.d = JSON.parse(leer('estado')); } catch (e) { S.d = null; }
  if (S.d && S.d.yo) { S.viejo = true; pintar(); }
  try { await refrescar(); S.viejo = false; const v = V[ruta()[0]] || V.inicio; if ($('#vista .cargando') || !v.formulario) pintar(true); else marco(); }
  catch (e) { if (e.codigo === 'SESION') return; if (S.d) avisar(e.message); else mostrar(`<div class="entrada"><h1>No pude abrir la app</h1><p>${esc(e.message)}</p><button class="boton" id="reint">Intentar de nuevo</button></div>`); const b = $('#reint'); if (b) b.onclick = () => location.reload(); }
})();
