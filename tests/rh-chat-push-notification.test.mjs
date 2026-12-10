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
