// Service worker minimal : il permet à Chrome (Android) de proposer d'installer le jeu
// comme une appli. Il ne met RIEN en cache : on charge toujours la dernière version
// du jeu. Sans connexion, il affiche juste un petit message.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
    '<p style="font-family:sans-serif;padding:24px">Pas de connexion : reconnecte-toi pour jouer.</p>',
    { headers: { "Content-Type": "text/html; charset=utf-8" } }
  )));
});
