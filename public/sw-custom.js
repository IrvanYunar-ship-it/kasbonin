// Handler klik notifikasi Kasbonin: fokuskan client yang terbuka,
// lalu minta app membuka sheet "Pengingat Jatuh Tempo".
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'pengingat-klik' });
          return;
        }
      }
      await self.clients.openWindow('/');
    })(),
  );
});