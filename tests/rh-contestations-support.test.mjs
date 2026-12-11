import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { rhScreenInfo } from '../apps/redaction/src/lib/redaction/rh/rh-screens.ts';
import {
  DEFAULT_CHAT_MAX_CHARS,
  DEFAULT_DISPUTE_MAX_CHARS,
  MAX_MESSAGE_MAX_CHARS,
  MIN_MESSAGE_MAX_CHARS,
  parseMessageCharLimit,
} from '../apps/redaction/src/lib/redaction/rh/message-limits-config.ts';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('migration SQL Support Contestations : numéros de dossier, fil de messages et clôture', async () => {
  const db = new PGlite();
  try {
    for (const file of [
      'initial',
      'prestations',
      'absences',
      'account-links',
      'declarations',
      'remunerations',
      'retraits',
      'payouts-attendance',
      'roles',
      'notifications',
      'contestations',
      'contestations-rapport',
    ]) {
      await db.exec(await read(`../docs/sql/rh-${file}.sql`));
    }
    const person = '01234567-89ab-cdef-0123-456789abcdef';
    await db.query(
      `INSERT INTO redaction_rh.collaborators (id,first_name,last_name,job_title,team,contract_status) VALUES ($1,'A','B','Journaliste','Rédaction','Salarié')`,
      [person],
    );
    // Dossier historique créé avant la migration Support : doit recevoir un numéro rétroactif et son fil initial.
    const legacyId = '99999999-2222-3333-4444-555555555555';
    await db.query(
      `INSERT INTO redaction_rh.disputes (id,collaborator_id,requester_account_id,requester_email,idempotency_key,category,message,status,response,resolved_at)
       VALUES ($1,$2,1,'alice@example.com','88888888-2222-3333-4444-555555555555','prestation','Ancien message','answered','Ancienne réponse',now())`,
      [legacyId, person],
    );
    await db.exec(await read(`../docs/sql/rh-contestations-support.sql`));
    const legacyRow = (await db.query(`SELECT dossier_number FROM redaction_rh.disputes WHERE id=$1`, [legacyId])).rows[0];
    assert.match(legacyRow.dossier_number, /^DOS-\d{4}-0001$/);
    const legacyMsgs = await db.query(`SELECT sender_role, body FROM redaction_rh.dispute_messages WHERE dispute_id=$1 ORDER BY created_at ASC`, [legacyId]);
    assert.equal(legacyMsgs.rows.length, 2);
    const disputeId = '11111111-2222-3333-4444-555555555555';
    const seq = (await db.query(`SELECT nextval('redaction_rh.dispute_number_seq') AS n`)).rows[0].n;
    const dossierNumber = `DOS-2026-${String(seq).padStart(4, '0')}`;
    await db.query(
      `INSERT INTO redaction_rh.disputes (id,collaborator_id,requester_account_id,requester_email,idempotency_key,category,message,dossier_number,last_message_by)
       VALUES ($1,$2,1,'alice@example.com','22222222-2222-3333-4444-555555555555','remuneration',$3,$4,'collaborator')`,
      [disputeId, person, 'Ligne 1\nLigne 2', dossierNumber],
    );
    await db.query(
      `INSERT INTO redaction_rh.dispute_messages (id,dispute_id,sender_role,sender_email,body)
       VALUES ('33333333-2222-3333-4444-555555555555',$1,'collaborator','alice@example.com','Ligne 1\nLigne 2')`,
      [disputeId],
    );
    // Réponse RH tout en gardant le dossier ouvert pour suivi.
    await db.query(
      `UPDATE redaction_rh.disputes SET response='Nous vérifions.', last_message_by='rh', version=version+1, updated_at=now() WHERE id=$1 AND status='open'`,
      [disputeId],
    );
    await db.query(
      `INSERT INTO redaction_rh.dispute_messages (id,dispute_id,sender_role,sender_email,body,emailed_at)
       VALUES ('44444444-2222-3333-4444-555555555555',$1,'rh','rh@example.com','Nous vérifions.',now())`,
      [disputeId],
    );
    // Clôture du dossier.
    const closed = await db.query(
      `UPDATE redaction_rh.disputes SET status='closed', resolved_at=now(), closed_at=now(), closed_by='alice@example.com', version=version+1 WHERE id=$1 AND status='open' RETURNING dossier_number, status`,
      [disputeId],
    );
    assert.equal(closed.rows[0].status, 'closed');
    assert.equal(closed.rows[0].dossier_number, dossierNumber);
    const msgs = await db.query(`SELECT sender_role FROM redaction_rh.dispute_messages WHERE dispute_id=$1 ORDER BY created_at ASC`, [disputeId]);
    assert.deepEqual(msgs.rows.map((r) => r.sender_role), ['collaborator', 'rh']);
  } finally {
    await db.close();
  }
});

test('UIX Support Contestations : sujets masquables, champ Chat RH, clavier mobile et titres normaux', async () => {
  const [ui, dbLayer] = await Promise.all([
    read('../apps/redaction/src/components/redaction/rh/disputes.tsx'),
    read('../apps/redaction/src/lib/redaction/rh/disputes-db.ts'),
  ]);
  // Titres en casse normale (aucune classe Tailwind uppercase sur les titres de disputes.tsx).
  assert.doesNotMatch(ui, /\buppercase\b/);
  // Sujets dans une liste de choix avec masquage après sélection + possibilité de changer.
  assert.match(ui, /Changer de sujet/);
  assert.match(ui, /role="radiogroup" aria-label="Sujet de la contestation"/);
  // Champ message emprunté au Chat RH + élévation au-dessus du clavier mobile.
  assert.match(ui, /useEditorKeyboardInset/);
  assert.match(ui, /keyboardBottom = window\.innerHeight/);
  assert.match(ui, /Math\.min\(visualBottom, keyboardBottom\)/);
  assert.match(ui, /rounded-\[1\.4rem\]/);
  assert.match(ui, /max-h-36 min-h-7/);
  // Dossier ouvert / fermé + numéro de dossier.
  assert.match(ui, /Fermer le dossier/);
  assert.match(ui, /dossierCode/);
  // Envoi par e-mail sur chaque réponse.
  assert.match(dbLayer, /sendRhNotificationEmail/);
  assert.match(dbLayer, /notifyCollaboratorDisputeEmail/);
  // FAB masqué sur les écrans Contestations pour ne pas couvrir le bouton Envoyer.
  assert.equal(rhScreenInfo('/mon-rh/contestations').showFab, false);
  assert.equal(rhScreenInfo('/rh/contestations').showFab, false);
  assert.equal(rhScreenInfo('/rh/chat').showFab, false);
});

test('migration SQL Transfert Chat RH -> Contestations et réouverture de dossier fermé', async () => {
  const db = new PGlite();
  try {
    for (const file of [
      'initial',
      'prestations',
      'absences',
      'account-links',
      'declarations',
      'remunerations',
      'retraits',
      'payouts-attendance',
      'roles',
      'notifications',
      'contestations',
      'contestations-rapport',
      'contestations-support',
      'chat',
      'chat-read-receipts',
      'chat-private-unique',
      'contestations-chat-transfer',
    ]) {
      await db.exec(await read(`../docs/sql/rh-${file}.sql`));
    }
    const person = '01234567-89ab-cdef-0123-456789abcdef';
    await db.query(
      `INSERT INTO redaction_rh.collaborators (id,first_name,last_name,job_title,team,contract_status) VALUES ($1,'A','B','Journaliste','Rédaction','Salarié')`,
      [person],
    );
    const roomId = 'aaaaaaaa-1111-2222-3333-444444444444';
    const chatMsgId = 'bbbbbbbb-1111-2222-3333-444444444444';
    await db.query(`INSERT INTO redaction_rh.chat_rooms (id,kind,title,created_by,private_key) VALUES ($1,'private','Ressources humaines',$2,$3)`, [
      roomId,
      person,
      `rh:${person}`,
    ]);
    await db.query(`INSERT INTO redaction_rh.chat_messages (id,room_id,sender_id,body) VALUES ($1,$2,$3,'Message privé Chat RH')`, [
      chatMsgId,
      roomId,
      person,
    ]);

    const disputeId = 'cccccccc-1111-2222-3333-444444444444';
    await db.query(
      `INSERT INTO redaction_rh.disputes (id,collaborator_id,requester_account_id,requester_email,idempotency_key,category,message,dossier_number,status,resolved_at,closed_at,closed_by)
       VALUES ($1,$2,1,'alice@example.com','dddddddd-1111-2222-3333-444444444444','remuneration','Dossier initial','DOS-2026-0001','closed',now(),now(),'admin@example.com')`,
      [disputeId, person],
    );

    // Réouverture du dossier fermé + annexion du message Chat RH avec traçabilité.
    await db.query(
      `UPDATE redaction_rh.disputes
       SET status='open', resolved_at=NULL, closed_at=NULL, closed_by=NULL, updated_at=now(), last_message_by='collaborator', version=version+1
       WHERE id=$1`,
      [disputeId],
    );
    await db.query(
      `INSERT INTO redaction_rh.dispute_messages
         (id,dispute_id,sender_role,sender_email,body,source_chat_message_id,source_chat_room_id,forwarded_by,forwarded_at,origin_created_at,forward_note)
       VALUES ('eeeeeeee-1111-2222-3333-444444444444',$1,'collaborator','alice@example.com','Message privé Chat RH',$2,$3,'admin@example.com',now(),now(),'Transféré pour suivi')`,
      [disputeId, chatMsgId, roomId],
    );

    const row = (await db.query(`SELECT status, resolved_at FROM redaction_rh.disputes WHERE id=$1`, [disputeId])).rows[0];
    assert.equal(row.status, 'open');
    assert.equal(row.resolved_at, null);
    const trace = (await db.query(`SELECT source_chat_message_id, forwarded_by, forward_note FROM redaction_rh.dispute_messages WHERE dispute_id=$1`, [disputeId])).rows[0];
    assert.equal(trace.source_chat_message_id, chatMsgId);
    assert.equal(trace.forwarded_by, 'admin@example.com');
    assert.equal(trace.forward_note, 'Transféré pour suivi');
  } finally {
    await db.close();
  }
});

test('Transfert Chat RH, retour Admin vers /rh et désactivation Pull-to-Refresh APK', async () => {
  const [shell, sectionShell, fab, inbox, chat, modal, disputesUi, java] = await Promise.all([
    read('../apps/redaction/src/components/redaction/redaction-shell.tsx'),
    read('../apps/redaction/src/components/redaction/rh/rh-section-shell.tsx'),
    read('../apps/redaction/src/components/redaction/rh/rh-chat-fab.tsx'),
    read('../apps/redaction/src/components/redaction/rh/rh-chat-inbox.tsx'),
    read('../apps/redaction/src/components/redaction/rh/chat.tsx'),
    read('../apps/redaction/src/components/redaction/rh/forward-to-disputes-modal.tsx'),
    read('../apps/redaction/src/components/redaction/rh/disputes.tsx'),
    read('../apps/reader-android/android/app/src/main/java/com/wabinfos/app/MainActivity.java'),
  ]);
  // Retour Admin Chat RH -> /rh
  assert.match(shell, /href="\/rh" aria-label="Retour à l’accueil RH"/);
  assert.match(shell, /chatReturnToRh \? '\/rh' : \(rhScreen\?\.parent \?\? null\)/);
  assert.match(sectionShell, /hasPersonalProfile \? '\/mon-rh' : '\/rh'/);
  assert.match(fab, /\/mon-rh\/chat\?from=rh/);
  // Transfert Chat RH -> Contestations + réouverture
  assert.match(inbox, /ForwardToDisputesModal/);
  assert.match(chat, /ForwardToDisputesModal/);
  assert.doesNotMatch(modal, /<select\b/);
  assert.match(modal, /Rouvrir ce dossier fermé/);
  assert.match(disputesUi, /Rouvrir le dossier/);
  assert.match(disputesUi, /Transféré depuis Chat RH/);
  // APK Pull-to-Refresh désactivé sur messages / contestations / modales
  assert.match(java, /isPullRefreshRouteAllowed/);
  assert.match(java, /setWebPullRefreshState/);
  assert.match(java, /data-no-pull-refresh/);
  assert.match(java, /overflow-y-auto/);
});

test('Limites de caractères 5000+ configurables par admin et badges Actions rapides RH', async () => {
  assert.equal(DEFAULT_DISPUTE_MAX_CHARS, 5000);
  assert.equal(DEFAULT_CHAT_MAX_CHARS, 5000);
  assert.equal(parseMessageCharLimit('invalid', 5000), 5000);
  assert.equal(parseMessageCharLimit('100', 5000), MIN_MESSAGE_MAX_CHARS);
  assert.equal(parseMessageCharLimit('12000', 5000), 12000);
  assert.equal(parseMessageCharLimit('999999', 5000), MAX_MESSAGE_MAX_CHARS);

  const db = new PGlite();
  try {
    for (const file of [
      'initial',
      'prestations',
      'absences',
      'account-links',
      'declarations',
      'remunerations',
      'retraits',
      'payouts-attendance',
      'roles',
      'notifications',
      'contestations',
      'contestations-rapport',
      'contestations-support',
      'chat',
      'chat-read-receipts',
      'chat-private-unique',
      'contestations-chat-transfer',
      'message-limits',
    ]) {
      await db.exec(await read(`../docs/sql/rh-${file}.sql`));
    }
    const person = '01234567-89ab-cdef-0123-456789abcdef';
    await db.query(
      `INSERT INTO redaction_rh.collaborators (id,first_name,last_name,job_title,team,contract_status) VALUES ($1,'A','B','Journaliste','Rédaction','Salarié')`,
      [person],
    );
    const longMsg = 'a'.repeat(6500);
    const disputeId = 'ffffffff-1111-2222-3333-444444444444';
    await db.query(
      `INSERT INTO redaction_rh.disputes (id,collaborator_id,requester_account_id,requester_email,idempotency_key,category,message,response,dossier_number)
       VALUES ($1,$2,1,'alice@example.com','12121212-1111-2222-3333-444444444444','autre',$3,$3,'DOS-2026-0099')`,
      [disputeId, person, longMsg],
    );
    await db.query(
      `INSERT INTO redaction_rh.dispute_messages (id,dispute_id,sender_role,sender_email,body)
       VALUES ('34343434-1111-2222-3333-444444444444',$1,'collaborator','alice@example.com',$2)`,
      [disputeId, longMsg],
    );
    const roomId = 'abababab-1111-2222-3333-444444444444';
    await db.query(`INSERT INTO redaction_rh.chat_rooms (id,kind,title,created_by) VALUES ($1,'group','Rédaction',$2)`, [roomId, person]);
    await db.query(
      `INSERT INTO redaction_rh.chat_messages (id,room_id,sender_id,body) VALUES ('cdcdcdcd-1111-2222-3333-444444444444',$1,$2,$3)`,
      [roomId, person, longMsg],
    );
    const dLen = (await db.query(`SELECT length(message) AS len FROM redaction_rh.disputes WHERE id=$1`, [disputeId])).rows[0].len;
    const cLen = (await db.query(`SELECT length(body) AS len FROM redaction_rh.chat_messages WHERE room_id=$1`, [roomId])).rows[0].len;
    assert.equal(dLen, 6500);
    assert.equal(cLen, 6500);
  } finally {
    await db.close();
  }

  const [featureSettings, rhDash, myDash, tile, disputesUi, chatUi, inboxUi] = await Promise.all([
    read('../apps/redaction/src/components/redaction/rh/feature-settings.tsx'),
    read('../apps/redaction/src/components/redaction/rh/rh-dashboard.tsx'),
    read('../apps/redaction/src/components/redaction/rh/my-rh-dashboard.tsx'),
    read('../apps/redaction/src/components/redaction/rh/rh-quick-action-tile.tsx'),
    read('../apps/redaction/src/components/redaction/rh/disputes.tsx'),
    read('../apps/redaction/src/components/redaction/rh/chat.tsx'),
    read('../apps/redaction/src/components/redaction/rh/rh-chat-inbox.tsx'),
  ]);
  assert.match(featureSettings, /Limites de caractères \(Messages\)/);
  assert.match(featureSettings, /disputeMaxChars/);
  assert.match(featureSettings, /chatMaxChars/);
  assert.match(disputesUi, /maxLength=\{maxChars\}/);
  assert.match(chatUi, /maxLength=\{maxChars\}/);
  assert.match(inboxUi, /maxLength=\{maxChars\}/);
  assert.match(rhDash, /RhQuickActionTile/);
  assert.match(myDash, /RhQuickActionTile/);
  assert.match(tile, /\(\{formatted\}\)/);
});
