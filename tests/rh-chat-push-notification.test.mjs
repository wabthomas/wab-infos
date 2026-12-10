import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import {
  chatAvatarUrl,
  chatNoticePreview,
  rhChatRoomNotice,
  signChatAvatarToken,
} from '../apps/redaction/src/lib/redaction/rh/chat-notify.ts';
import { seedChatSchema } from './helpers/chat-notify-db.mjs';
import { buildFcmMessage } from '../apps/redaction/src/lib/firebase/admin.ts';
import { adminChatEmails } from '../apps/redaction/src/lib/redaction/rh/chat-recipients.ts';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

process.env.REVALIDATION_SECRET = 'secret-chat-test';
process.env.NEXT_PUBLIC_REDACTION_URL = 'https://redaction.test';

test('aperçu chat : texte, pièces jointes et repli', () => {
  assert.equal(chatNoticePreview('Bonjour  à tous\n'), 'Bonjour à tous');
  const long = chatNoticePreview('a'.repeat(400));
  assert.equal(long.length, 178);
  assert.ok(long.endsWith('…'));
  assert.equal(chatNoticePreview('', 'photo.jpg', 'image/jpeg'), 'Photo');
  assert.equal(chatNoticePreview('', 'vocal.ogg', 'audio/ogg'), 'Message vocal');
  assert.equal(chatNoticePreview('', 'dossier.pdf', 'application/pdf'), 'Document PDF');
  assert.equal(chatNoticePreview('   '), 'Nouveau message');
});

test('aperçu chat : URL de photo signée, expirante et liée au collaborateur', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const now = Date.UTC(2026, 11, 3, 10);
  const url = chatAvatarUrl(id, now);
  assert.match(url, /^https:\/\/redaction\.test\/api\/redaction\/rh\/mon-espace\/chat\/photos\/0000[^?]*\?sig=\d{10,}\.[A-Za-z0-9_-]{16,64}$/);
  assert.equal(signChatAvatarToken(id, now), signChatAvatarToken(id, now));
  assert.notEqual(
    signChatAvatarToken(id, now),
    signChatAvatarToken('00000000-0000-4000-8000-000000000002', now)
  );
});

test('aperçu chat : privé = nom + message, groupe = titre + « nom : message »', async () => {
  const db = new PGlite();
  try {
    const { alice, bob, group, priv } = await seedChatSchema(db);

    let notice = await rhChatRoomNotice(db, {
      roomId: priv,
      senderId: alice,
      senderEmail: 'alice@wab-infos.com',
      body: 'Bonjour, le papier est prêt.',
    });
    assert.equal(notice.title, 'Alice Mbala');
    assert.equal(notice.body, 'Bonjour, le papier est prêt.');
    assert.equal(notice.kind, 'private');
    assert.match(notice.image.roundUrl, /\/photos\/0000.*\?sig=/);

    notice = await rhChatRoomNotice(db, {
      roomId: group,
      senderId: alice,
      senderEmail: 'alice@wab-infos.com',
      body: 'Réunion à 15 h.',
    });
    assert.equal(notice.title, 'Rédaction Kinshasa');
    assert.equal(notice.body, 'Alice Mbala : Réunion à 15 h.');
    assert.equal(notice.kind, 'group');
    assert.match(notice.image.roundUrl, /\/photos\//);

    notice = await rhChatRoomNotice(db, {
      roomId: priv,
      senderId: alice,
      senderEmail: 'alice@wab-infos.com',
      body: '',
      fileName: 'photo.jpg',
      mime: 'image/jpeg',
    });
    assert.equal(notice.body, 'Photo');

    // Sans photo de profil : logo, jamais d'image cassée.
    notice = await rhChatRoomNotice(db, {
      roomId: priv,
      senderId: bob,
      senderEmail: 'bob@wab-infos.com',
      body: 'Salut',
    });
    assert.equal(notice.title, 'Bob Kasa');
    assert.equal(notice.image.url, 'https://redaction.test/logo.png');
    assert.equal(notice.image.roundUrl, undefined);
  } finally {
    await db.close();
  }
});

test('aperçu chat : base indisponible, la notification part quand même', async () => {
  const broken = { query: async () => { throw new Error('db down'); } };
  const notice = await rhChatRoomNotice(broken, {
    roomId: '10000000-0000-4000-8000-00000000000b',
    senderId: '00000000-0000-4000-8000-00000000000b',
    senderEmail: 'bob@wab-infos.com',
    body: 'Test',
  });
  assert.equal(notice.title, 'bob');
  assert.equal(notice.body, 'Test');
  assert.equal(notice.image.url, 'https://redaction.test/logo.png');
});

test('push chat : photo et nom transmis par FCM, ouverture sur la conversation', async () => {
  const [admin, push, chatRoute, filesRoute, chatRh, sw, client] = await Promise.all([
    read('apps/redaction/src/lib/firebase/admin.ts'),
    read('apps/redaction/src/lib/redaction/rh/chat-push.ts'),
    read('apps/redaction/src/app/api/redaction/rh/mon-espace/chat/route.ts'),
    read('apps/redaction/src/app/api/redaction/rh/mon-espace/chat/fichiers/route.ts'),
    read('apps/redaction/src/lib/redaction/rh/chat-rh.ts'),
    read('apps/redaction/public/fcm-background.js'),
    read('apps/redaction/src/lib/firebase/client.ts'),
  ]);

  // Rendu « WhatsApp » : vignette ronde côté Android, icône côté web.
  assert.match(admin, /imageUrl: payload\.image\.roundUrl/);
  assert.match(admin, /icon: payload\.image\.roundUrl/);
  assert.match(admin, /\.\.\.\(payload\.image \? \{ image: payload\.image\.url \} : \{\}\)/);

  // Aperçu construit avant COMMIT puis transmis.
  assert.match(chatRoute, /const notice = await rhChatRoomNotice\(client,\s*\{/);
  assert.match(chatRoute, /await pushRhChatMessage\(pushEmails, notice\)/);
  assert.match(filesRoute, /rhChatRoomNotice\(client,/);
  assert.match(chatRh, /const notice = await rhChatRoomNotice\(client, \{/);
  assert.match(push, /notice\.roomId[\s\S]*room=\$\{encodeURIComponent\(notice\.roomId\)\}/);
  assert.match(push, /\.\.\.\(notice\.image \? \{ image: notice\.image \} : \{\}\)/);

  // Service worker et notification au premier plan reprennent l'image.
  assert.match(sw, /const avatar = payload\.data\?\.icon \|\| ''/);
  assert.match(sw, /icon: iconUrl/);
  assert.match(client, /const icon = payload\.data\?\.icon \|\| '\/logo\.png'/);
});

test('photo chat : url signée acceptée sans session, signature vérifiée', async () => {
  const route = await read('apps/redaction/src/app/api/redaction/rh/mon-espace/chat/photos/[id]/route.ts');
  assert.match(route, /function validAvatarSignature/);
  assert.match(route, /createHmac\('sha256', secret\)/);
  assert.match(route, /expires \* 1000 <= Date\.now\(\)/);
  assert.match(route, /timingSafeEqual\(a, b\)/);
  // Le chemin signé ne résout aucune identité de session.
  assert.match(route, /if \(validAvatarSignature\(id, signature\)\) \{[\s\S]*?return new Response\(new Uint8Array\(photo\.bytes\)/);
  assert.match(route, /const identity = await resolveChatIdentity\(\);[\s\S]*?max-age=60/);
});

test('aperçu chat : les URL respectent le basePath /redaction', async () => {
  process.env.NEXT_PUBLIC_REDACTION_URL = 'https://wab-infos.com/redaction';
  try {
    const db = new PGlite();
    try {
      const { alice, priv } = await seedChatSchema(db);
      const notice = await rhChatRoomNotice(db, {
        roomId: priv,
        senderId: alice,
        senderEmail: 'alice@wab-infos.com',
        body: 'Test',
      });
      assert.match(notice.image.roundUrl, /^https:\/\/wab-infos\.com\/redaction\/api\/redaction\/rh\/mon-espace\/chat\/photos\//);
      const bob = await rhChatRoomNotice(db, {
        roomId: priv,
        senderId: '00000000-0000-4000-8000-00000000000b',
        senderEmail: 'bob@wab-infos.com',
        body: 'Test',
      });
      assert.equal(bob.image.url, 'https://wab-infos.com/redaction/logo.png');
    } finally {
      await db.close();
    }
  } finally {
    process.env.NEXT_PUBLIC_REDACTION_URL = 'https://redaction.test';
  }
});

test('push chat : données seules pour le rendu natif, bannière pour le reste', () => {
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    type: 'service_account',
    project_id: 'demo',
    client_email: 'x@demo.iam.gserviceaccount.com',
    private_key: '-----BEGIN PRIVATE KEY-----\nMIIB\n-----END PRIVATE KEY-----\n',
  });
  const chat = buildFcmMessage(
    'token-1',
    {
      title: 'Rédaction Kinshasa',
      body: 'Alice Mbala : Réunion à 15 h.',
      url: '/mon-rh/chat?room=abc',
      image: { url: 'https://redaction.test/logo.png', roundUrl: 'https://redaction.test/photo?a=1' },
      chat: { sender: 'Alice Mbala', conversation: 'abc', kind: 'group' },
    },
    'https://redaction.test/'
  );
  // Pas de bloc `notification` : sinon Android affiche une bannière simple et ignore
  // le fil de discussion construit par FcmService.
  assert.equal(chat.notification, undefined);
  assert.equal(chat.android.notification, undefined);
  assert.equal(chat.data.chat, '1');
  assert.equal(chat.data.chatKind, 'group');
  assert.equal(chat.data.sender, 'Alice Mbala');
  assert.equal(chat.data.conversation, 'abc');
  assert.equal(chat.data.avatar, 'https://redaction.test/photo?a=1');
  assert.equal(chat.data.url, 'https://redaction.test/mon-rh/chat?room=abc');
  // Le web push garde un rendu lisible.
  assert.equal(chat.webpush.notification.body, 'Alice Mbala : Réunion à 15 h.');

  const simple = buildFcmMessage(
    'token-2',
    { title: 'Nouvelle application Rédaction 1.0.19', body: 'Mise à jour', url: '/profil' },
    'https://redaction.test'
  );
  assert.equal(simple.notification.title, 'Nouvelle application Rédaction 1.0.19');
  assert.equal(simple.android.notification.channelId, 'wabinfos_notifications');
  assert.equal(simple.data.chat, undefined);
  assert.equal(simple.data.url, 'https://redaction.test/profil');
});

test('APK : FcmService dessine un fil de discussion (photo ronde, groupe, un fil par conversation)', async () => {
  const service = await read('apps/reader-android/android/app/src/withFcm/java/com/wabinfos/app/FcmService.java');
  assert.match(service, /new NotificationCompat\.MessagingStyle\(/);
  // Canal dédié : l'utilisateur peut couper ou garder le son des messages séparément.
  assert.match(service, /new NotificationCompat\.Builder\(this, WabInfosApp\.CHAT_CHANNEL_ID\)/);
  assert.match(service, /setConversationTitle\(group \? title : null\)/);
  assert.match(service, /IconCompat\.createWithBitmap\(circleCrop\(photo\)\)/);
  // Messages de la même conversation empilés sous un identifiant stable.
  assert.match(service, /int id = 0x0C4A7000 \^ conversation\.hashCode\(\);/);
  // Les messages de chat sont reconnus par les données envoyées par le serveur.
  assert.match(service, /"1"\.equals\(data\.get\("chat"\)\)/);
  // L'ancien rendu (bannière + grande image) reste utilisé pour les autres notifications.
  assert.match(service, /new NotificationCompat\.BigPictureStyle\(\)/);
  // Ouverture au clic sur la conversation transmise.
  assert.match(service, /pendingIntent|chatIntent\(url, conversation\)/);
  assert.match(service, /intent\.putExtra\("open_url", url\)/);

  const app = await read('apps/reader-android/android/app/src/main/java/com/wabinfos/app/WabInfosApp.java');
  assert.match(app, /public static final String CHAT_CHANNEL_ID = "wabredaction_chat";/);
  assert.match(app, /if \(isRedactionApp\(this\)\) \{\s*createChatNotificationChannel\(\);/);
  // Les abonnements aux sujets lecteurs ne sont pas créés dans l'APK Rédaction.
  assert.match(app, /\} else \{\s*WabInfosFcmInit\.subscribeToDefaultTopics\(\);/);
});

test('aperçu chat : une réponse nomme l’auteur cité', async () => {
  const db = new PGlite();
  try {
    const { alice, bob, group, priv } = await seedChatSchema(db);
    await db.exec(`CREATE TABLE redaction_rh.chat_messages(
      id uuid PRIMARY KEY, room_id uuid, sender_id uuid, reply_to uuid, body text,
      file_name text, file_mime text);`);
    const parent = '30000000-0000-4000-8000-000000000001';
    await db.query(
      `INSERT INTO redaction_rh.chat_messages(id,room_id,sender_id,body) VALUES($1,$2,$3,'Le papier est prêt pour relecture.')`,
      [parent, group, bob]
    );

    // Groupe : « Alice répond à Bob Kasa : … »
    let notice = await rhChatRoomNotice(db, {
      roomId: group,
      senderId: alice,
      senderEmail: 'alice@wab-infos.com',
      body: 'Merci, je relis.',
      replyTo: parent,
    });
    assert.equal(notice.replyToName, 'Bob Kasa');
    assert.equal(notice.replyPreview, 'Le papier est prêt pour relecture.');
    assert.equal(notice.body, 'Alice Mbala : Alice Mbala répond à Bob Kasa : Merci, je relis.');
    assert.equal(notice.message, 'Merci, je relis.');

    // Sans citation, le texte reste inchangé.
    notice = await rhChatRoomNotice(db, {
      roomId: group,
      senderId: alice,
      senderEmail: 'alice@wab-infos.com',
      body: 'Réunion à 15 h.',
    });
    assert.equal(notice.body, 'Alice Mbala : Réunion à 15 h.');
    assert.equal(notice.replyToName, undefined);

    // Fil privé : « Réponse à Bob Kasa : … » (le message cité doit appartenir au fil).
    const privateParent = '30000000-0000-4000-8000-000000000002';
    await db.query(
      `INSERT INTO redaction_rh.chat_messages(id,room_id,sender_id,body) VALUES($1,$2,$3,'Tu peux relire ?')`,
      [privateParent, priv, bob]
    );
    notice = await rhChatRoomNotice(db, {
      roomId: priv,
      senderId: alice,
      senderEmail: 'alice@wab-infos.com',
      body: 'Bien reçu.',
      replyTo: privateParent,
    });
    assert.equal(notice.body, 'Réponse à Bob Kasa : Bien reçu.');

    // Une citation d'une autre conversation est ignorée (pas de fuite de contenu).
    notice = await rhChatRoomNotice(db, {
      roomId: priv,
      senderId: alice,
      senderEmail: 'alice@wab-infos.com',
      body: 'Sans contexte.',
      replyTo: parent,
    });
    assert.equal(notice.body, 'Sans contexte.');
    assert.equal(notice.replyToName, undefined);
  } finally {
    await db.close();
  }
});

test('chat : les administrateurs reçoivent aussi les notifications', async () => {
  const [recipients, push] = await Promise.all([
    read('apps/redaction/src/lib/redaction/rh/chat-recipients.ts'),
    read('apps/redaction/src/lib/redaction/rh/chat-push.ts'),
  ]);
  // Ajout avant le filtre des préférences : un admin qui coupe « Chat » reste exclu.
  // Limité aux groupes et fils RH : une conversation privée n'est jamais transmise à l'admin.
  assert.match(push, /const recipients = notice\.adminVisible\s*\? await withAdminChatRecipients\(allEmails\)\s*: allEmails;/);
  assert.match(push, /const emails = await filterAllowedEmails\(recipients, 'chat'\);/);
  assert.match(recipients, /REDACTION_CHAT_ADMIN_EMAILS/);
  assert.match(recipients, /\/api\/auth\/redaction-admins/);
  assert.match(recipients, /'x-revalidation-secret': secret/);
  // Sans CMS joignable, la liste configurée suffit et rien ne bloque.
  assert.match(recipients, /\} catch \{\s*\/\/ CMS indisponible/);

  const cms = await read('apps/cms/src/index.ts');
  assert.match(cms, /path: '\/auth\/redaction-admins'/);
  assert.match(cms, /code === 'strapi-super-admin' \|\| code === 'strapi-admin'/);
  assert.match(cms, /plugin::users-permissions\.role/);
  assert.match(cms, /for \(const email of extra\) emails\.add\(email\);/);

  process.env.REDACTION_CHAT_ADMIN_EMAILS = 'boss@wab-infos.com, second@wab-infos.com';
  process.env.REVALIDATION_SECRET = '';
  try {
    const adminEmails = await adminChatEmails();
    assert.deepEqual(adminEmails, ['boss@wab-infos.com', 'second@wab-infos.com']);
  } finally {
    delete process.env.REDACTION_CHAT_ADMIN_EMAILS;
    process.env.REVALIDATION_SECRET = 'secret-chat-test';
  }
});

test('fil natif : la réponse citée apparaît dans le message empilé', async () => {
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    type: 'service_account',
    project_id: 'demo',
    client_email: 'x@demo.iam.gserviceaccount.com',
    private_key: '-----BEGIN PRIVATE KEY-----\nMIIB\n-----END PRIVATE KEY-----\n',
  });
  const message = buildFcmMessage(
    'token-1',
    {
      title: 'Rédaction Kinshasa',
      body: 'Alice Mbala : Alice Mbala répond à Bob Kasa : Merci.',
      url: '/mon-rh/chat?room=abc',
      chat: {
        sender: 'Alice Mbala',
        conversation: 'abc',
        kind: 'group',
        message: 'Merci.',
        replyTo: 'Bob Kasa',
        replyPreview: 'Le papier est prêt.',
      },
    },
    'https://redaction.test'
  );
  assert.equal(message.data.message, 'Merci.');
  assert.equal(message.data.replyTo, 'Bob Kasa');
  assert.equal(message.data.replyPreview, 'Le papier est prêt.');

  const service = await read('apps/reader-android/android/app/src/withFcm/java/com/wabinfos/app/FcmService.java');
  assert.match(service, /String replyTo = clean\(data\.get\("replyTo"\), ""\);/);
  assert.match(service, /"\\u21AA " \+ replyTo \+ " : "/);
});

test('aperçu chat : l’administration ne voit que les groupes et les fils RH', async () => {
  const db = new PGlite();
  try {
    const { alice, group, priv, rhThread } = await seedChatSchema(db);
    const base = { senderId: alice, senderEmail: 'alice@wab-infos.com', body: 'Bonjour' };

    assert.equal((await rhChatRoomNotice(db, { ...base, roomId: group })).adminVisible, true);
    assert.equal((await rhChatRoomNotice(db, { ...base, roomId: rhThread })).adminVisible, true);
    // Discussion privée entre deux collaborateurs : hors de portée de l'administration.
    assert.equal((await rhChatRoomNotice(db, { ...base, roomId: priv })).adminVisible, false);
  } finally {
    await db.close();
  }
});
