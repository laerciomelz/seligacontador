// Service worker mínimo: só habilita a instalação como aplicativo. Não guarda nada em cache (dados privados).
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function () {});
