// ============================================================
//  Salon Manager — Service Worker (PWA: instalacija na telefon + osnovni offline)
//  Strategija: uvijek prvo mreža (da uvijek dobiješ najnoviju verziju aplikacije),
//  a ako nema mreže — pokuša iz keša (zadnja posjećena stranica i fajlovi).
// ============================================================
const KES = 'salon-manager-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      // Obriši stare keševe (kad promijenimo KES verziju)
      const imena = await caches.keys();
      await Promise.all(imena.filter(i => i !== KES).map(i => caches.delete(i)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return; // POST/PUT (baza) — ne diramo
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase i sl. — direktno

  // Stranice (navigacija): mreža prvo; ako nema mreže — keširana stranica
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(r => {
          const kopija = r.clone();
          caches.open(KES).then(c => c.put('/index.html', kopija)).catch(() => {});
          return r;
        })
        .catch(() => caches.match('/index.html')),
    );
    return;
  }

  // Ostalo sa istog domena (JS, CSS, slike, fontovi): mreža prvo, rezerva u kešu
  event.respondWith(
    fetch(req)
      .then(r => {
        if (r && r.ok) {
          const kopija = r.clone();
          caches.open(KES).then(c => c.put(req, kopija)).catch(() => {});
        }
        return r;
      })
      .catch(() => caches.match(req)),
  );
});

// PUSH OBAVJEŠTENJA — poruka stiže iz Edge funkcije „push“ (i kad aplikacija nije otvorena)
self.addEventListener('push', event => {
  let podaci = {};
  try {
    podaci = event.data ? event.data.json() : {};
  } catch {
    podaci = { title: 'Salon Manager', body: event.data ? event.data.text() : '' };
  }
  const naslov = podaci.title || 'Salon Manager';
  const opcije = {
    body: podaci.body || '',
    icon: '/ikonica-192.png',
    badge: '/ikonica-192.png',
    data: { url: podaci.url || '/' },
    tag: podaci.tag || undefined,
    renotify: !!podaci.tag,
  };
  event.waitUntil(self.registration.showNotification(naslov, opcije));
});

// Ako preglednik promijeni pretplatu (rijetko) — probaj se ponovo pretplatiti
self.addEventListener('pushsubscriptionchange', event => {
  event.waitUntil(
    (async () => {
      try {
        const stara = event.oldSubscription;
        if (!stara || !stara.options || !stara.options.applicationServerKey) return;
        await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: stara.options.applicationServerKey,
        });
      } catch {
        // ignorisano — korisnik može ponovo da uključi obavještenja u Profilu
      }
    })(),
  );
});

// Klik na sistemsko obavještenje — otvori adresu iz poruke (ili fokusiraj aplikaciju)
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    (async () => {
      const svi = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of svi) {
        if ('focus' in c) return c.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })(),
  );
});
