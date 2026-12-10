try {
  importScripts('https://www.gstatic.com/firebasejs/12.15.0/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/12.15.0/firebase-messaging-compat.js');
  importScripts('firebase-messaging-config.js');

  if (self.FIREBASE_CONFIG?.apiKey) {
    if (!firebase.apps.length) {
      firebase.initializeApp(self.FIREBASE_CONFIG);
    }
    firebase.messaging().onBackgroundMessage((payload) => {
      const title = payload.data?.title || payload.notification?.title || 'Wab Rédaction';
      const body = payload.data?.body || payload.notification?.body || '';
      const url = payload.data?.url || self.FCM_DEFAULT_URL || '/comments';
      // Chat « style WhatsApp » : photo de profil ronde à côté du nom et du message.
      const avatar = payload.data?.icon || '';
      const image = payload.notification?.image || '';

      const iconUrl = avatar || new URL('logo.png', self.location.href).href;
      return self.registration.showNotification(title, {
        body,
        icon: iconUrl,
        badge: iconUrl,
        ...(image ? { image } : {}),
        data: { url, icon: avatar },
        tag: self.FCM_NOTIFICATION_TAG || 'wab-redaction-notification',
        ...(avatar ? { vibrate: [80, 40, 80] } : {}),
      });
    });
  }
} catch (error) {
  console.error('[fcm-background]', error);
}
