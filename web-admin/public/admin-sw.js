/* Service worker web admin: hanya menampilkan pemberitahuan. Tidak menyimpan halaman apa pun. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const { title, body, tag } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, { body, tag, renotify: true, icon: '/icons/admin-192.png', lang: 'id', vibrate: [200, 100, 200] }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      // Tablet absen dan aplikasi kru satu alamat dengan web admin: jangan dibajak
      const open = (await self.clients.matchAll({ type: 'window' })).find((c) => new URL(c.url).pathname === '/');
      if (!open) return self.clients.openWindow('/#hubungi');
      await open.focus();
      open.postMessage({ type: 'open-late-crew' });
    })(),
  );
});
