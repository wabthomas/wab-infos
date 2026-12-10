import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const read = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');

test('Chat RH & Boîte RH : aucun select/dropbox, collaborateurs dans la liste Discussions façon WhatsApp', async () => {
  const [chat, inbox] = await Promise.all([
    read('components/redaction/rh/chat.tsx'),
    read('components/redaction/rh/rh-chat-inbox.tsx'),
  ]);
  assert.doesNotMatch(chat, /<select\b/);
  assert.doesNotMatch(inbox, /<select\b/);
  assert.match(chat, /remainingPeople/);
  assert.match(chat, /desktopPeople\.map/);
  assert.match(chat, /visiblePeople\.map/);
  assert.match(chat, /PersonAvatar/);
  assert.match(inbox, /filteredPeople\.map/);
  assert.match(inbox, /action: 'start_rh_thread'/);
});

test('Bascule SuperAdmin placée dans Paramètres Chat et Mon compte, jamais en haut du Chat', async () => {
  const [chat, account, rhPlus, monRhPlus] = await Promise.all([
    read('components/redaction/rh/chat.tsx'),
    read('components/redaction/rh/rh-account-page.tsx'),
    read('app/(editor)/rh/plus/page.tsx'),
    read('app/(editor)/mon-rh/plus/page.tsx'),
  ]);
  assert.match(chat, /const renderSettingsBody = \(\) =>[\s\S]*Compte du chat \(SuperAdmin\)/);
  assert.match(chat, /desktopTab === 'settings' \? renderSettingsBody\(\)/);
  assert.match(chat, /mobileTab === 'settings' \? renderSettingsBody\(\)/);
  assert.match(account, /chatSwitch && chatSwitch\.targets\.length > 0/);
  assert.match(account, /Chat RH · Bascule SuperAdmin/);
  assert.match(rhPlus, /isRedactionSuperAdmin\(user\)/);
  assert.match(rhPlus, /resolveChatIdentity/);
  assert.match(monRhPlus, /isRedactionSuperAdmin\(user\)/);
  assert.match(monRhPlus, /resolveChatIdentity/);
});

test('chat-identity : seuls les rôles RH et Finance sont ciblés pour la bascule, jamais les collaborateurs simples', async () => {
  const identitySource = await read('lib/redaction/rh/chat-identity.ts');
  const sql = identitySource.match(/async function adminTargets[\s\S]*?db\(\)\.query\(`([\s\S]*?)`\)/)?.[1];
  assert.ok(sql, 'requête adminTargets présente');
  assert.match(identitySource, /if \(!superAdmin\)\s*\{\s*return \{ person: own, superAdmin: false, actingAs: null, own: ownSummary, targets: \[\], switchable: false \}/);

  const db = new PGlite();
  try {
    await db.exec(`CREATE SCHEMA redaction_rh;
      CREATE TABLE redaction_rh.collaborators(id uuid PRIMARY KEY, first_name text, last_name text, archived boolean DEFAULT false);
      CREATE TABLE redaction_rh.role_grants(collaborator_id uuid, role text);`);
    const rhId = '00000000-0000-4000-8000-000000000001';
    const finId = '00000000-0000-4000-8000-000000000002';
    const jourId = '00000000-0000-4000-8000-000000000003';
    const techId = '00000000-0000-4000-8000-000000000004';
    const archivedId = '00000000-0000-4000-8000-000000000005';
    await db.query(
      `INSERT INTO redaction_rh.collaborators(id, first_name, last_name, archived) VALUES
        ($1,'Faustin','Muhiwa',false),
        ($2,'Claire','Kanza',false),
        ($3,'Bob','Ilunga',false),
        ($4,'Marc','Tshibangu',false),
        ($5,'Ancien','Admin',true)`,
      [rhId, finId, jourId, techId, archivedId]
    );
    await db.query(
      `INSERT INTO redaction_rh.role_grants(collaborator_id, role) VALUES
        ($1,'rh_manager'),
        ($2,'finance_manager'),
        ($3,'rh_manager')`,
      [rhId, finId, archivedId]
    );
    const result = await db.query(sql);
    assert.deepEqual(
      result.rows.map((row) => ({ id: row.id, roles: row.roles })),
      [
        { id: finId, roles: ['finance_manager'] },
        { id: rhId, roles: ['rh_manager'] },
      ]
    );
  } finally {
    await db.close();
  }
});
