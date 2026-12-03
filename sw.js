// ÍRIS — service worker (v3) (necessário para instalar o app). Avisos (push) entram aqui depois.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
/* Páginas e scripts do próprio app sempre vêm frescos (sem usar a cópia guardada pelo navegador), para as atualizações chegarem na hora. */
/* modelos 3D, imagens e bibliotecas pesadas: guardados no aparelho (versão no nome do arquivo) */
const HEAVY = /\/(assets|js\/vendor)\//;
/* "Compartilhar com a ÍRIS" (WhatsApp, galeria…): guarda o que chegou e abre o app para você decidir o destino */
self.addEventListener("fetch", e => { const u = new URL(e.request.url);
  if (e.request.method !== "POST" || u.origin !== self.location.origin || u.pathname !== "/compartilhar") return;
  e.respondWith((async () => {
    try { const fd = await e.request.formData(), c = await caches.open("iris-share"), files = [];
      let i = 0; for (const f of fd.getAll("files")) { if (!f || typeof f === "string" || !f.size) continue; const key = "/__compartilhado/" + (i++); await c.put(key, new Response(f, { headers:{ "Content-Type": f.type || "application/octet-stream" } })); files.push({ key, name: f.name || "imagem", type: f.type || "" }); if (i >= 4) break; }
      await c.put("/__compartilhado.json", new Response(JSON.stringify({ title: fd.get("title") || "", text: fd.get("text") || "", url: fd.get("url") || "", files }), { headers:{ "Content-Type":"application/json" } }));
    } catch {}
    return Response.redirect("/?compartilhado=1#inicio", 303);
  })()); });
self.addEventListener("fetch", e => { if (e.request.method !== "GET") return; const u = new URL(e.request.url);
  if (u.origin === self.location.origin && HEAVY.test(u.pathname)) { e.respondWith(caches.open("iris-heavy-v1").then(async c => { const hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => fetch(e.request))); return; }
  const same = new URL(e.request.url).origin === self.location.origin;
  e.respondWith((same ? fetch(e.request, { cache: "no-store" }) : fetch(e.request)).catch(() => new Response("Sem conexão.", { status: 503 }))); });
self.addEventListener("push", e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "ÍRIS", { body: d.body || "", icon: "icon-192.png", badge: "icon-192.png", data: { url: d.url || "./" } }));
});
self.addEventListener("notificationclick", e => { e.notification.close(); const u = (e.notification.data && e.notification.data.url) || "./"; e.waitUntil(self.clients.matchAll({ type: "window" }).then(l => { for (const c of l) if ("focus" in c) return c.focus(); return self.clients.openWindow(u); })); });
