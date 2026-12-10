import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = path => readFile(new URL(`../apps/redaction/src/components/redaction/${path}`, import.meta.url), 'utf8');

test('Chat RH : composition multiligne auto-agrandissante et envoi conservé', async () => {
  const chat = await read('rh/chat.tsx');
  assert.match(chat, /<textarea ref=\{input\} rows=\{1\}/);
  assert.match(chat, /field\.style\.height = 'auto'/);
  assert.match(chat, /Math\.min\(field\.scrollHeight, 144\)/);
  assert.match(chat, /max-h-36.*resize-none.*overflow-y-auto/);
  assert.match(chat, /event\.key === 'Enter' && !event\.shiftKey/);
  assert.match(chat, /requestSubmit\(\)/);
  assert.match(chat, /action: 'message', roomId: room, body, replyTo: reply\?\.id/);
  assert.match(chat, /<form ref=\{composer\} onSubmit=\{send\}/);
});

test('Chat RH : affichage mobile des conversations, pièces jointes et vocal', async () => {
  const chat = await read('rh/chat.tsx');
  assert.match(chat, /mobileView === 'list'/);
  assert.match(chat, /aria-label="Retour aux discussions"/);
  assert.match(chat, /aria-label="Rechercher une discussion ou un collaborateur"/);
  assert.doesNotMatch(chat, /<select\b/);
  assert.match(chat, /<RoomAvatar room=\{active\}/);
  assert.match(chat, /onChange=\{chooseFile\}/);
  assert.match(chat, /recordVoice\(\)/);
  assert.match(chat, /visual\?\.addEventListener\('resize', resize\)/);
});

test('Actions flottantes : remplacées par Chat RH dans les espaces RH, sauf le Chat', async () => {
  const shell = await read('redaction-shell.tsx');
  assert.match(shell, /!rhOnly && !inRh && !inMyRh && <Link/);
  assert.match(shell, /!rhOnly && !inRh && !inMyRh && !aiOpen/);
  assert.match(shell, /open=\{aiOpen && !inRh && !inMyRh\}/);
  // La bulle s'étend hors des espaces RH pour un compte qui a accès au chat,
  // et se décale vers le haut pour ne pas recouvrir « Wab Ai » et « Rédiger ».
  assert.match(shell, /<RhChatFab enabled=\{rhAccess \|\| isSuperAdmin\} stacked=\{!inRh && !inMyRh\} \/>/);
  assert.match(shell, /bottom-\[calc\(10\.5rem\+env\(safe-area-inset-bottom\)\)\] right-5 h-12 w-12 lg:hidden/);
  assert.match(shell, /right-6 hidden h-14 w-14 lg:flex/);
});

test('Chat mobile plein écran : topbar retour, sans titre RH, onglets ni barre basse', async () => {
  const [shell, section, api, photo] = await Promise.all([
    read('redaction-shell.tsx'), read('rh/rh-section-shell.tsx'),
    readFile(new URL('../apps/redaction/src/app/api/redaction/rh/mon-espace/chat/route.ts', import.meta.url), 'utf8'),
    readFile(new URL('../apps/redaction/src/app/api/redaction/rh/mon-espace/chat/photos/[id]/route.ts', import.meta.url), 'utf8'),
  ]);
  assert.match(shell, /href="\/mon-rh" aria-label="Retour à mon espace RH"/);
  assert.match(shell, /<span className="truncate font-display text-lg font-bold">Chat RH<\/span>/);
  assert.match(shell, /inChat \? null : inMyRh/);
  assert.match(shell, /inChat \? 'hidden' : ''\} redaction-mobile-nav/);
  assert.match(section, /pathname === '\/mon-rh\/chat'\) \? 'hidden lg:block'/);
  assert.match(section, /pathname === '\/mon-rh\/chat'\) \? 'hidden lg:block' : ''/);
  assert.match(api, /AS "photoId"/);
  assert.match(photo, /JOIN redaction_rh\.chat_room_members me/);
});

test('sélection de contact et conversation immersive sur mobile', async () => {
  const [chat, shell] = await Promise.all([read('rh/chat.tsx'), read('redaction-shell.tsx')]);
  assert.match(chat, /aria-label="Sélectionner un contact"/);
  assert.match(chat, /role="dialog" aria-modal="true" aria-label="Sélectionner un contact"/);
  assert.match(chat, /aria-label="Rechercher un contact"/);
  assert.match(chat, /aria-label="Options des contacts"/);
  assert.match(chat, /setContactPicker\(false\); setContactQuery\(''\);.*switchRoom/);
  assert.doesNotMatch(chat, /＋ Nouvelle discussion<\/option>/);
  assert.match(chat, /<CheckCheck aria-label="Lu"/);
  assert.match(chat, /<Check aria-label="Envoyé, non lu"/);
  assert.match(chat, /<span className="float-right inline-flex/);
  assert.match(chat, /'rh-chat-view', \{ detail: mobileView \}/);
  assert.match(shell, /inChat && chatConversation && 'hidden'/);
  assert.ok(chat.indexOf('aria-label="Ajouter un emoji"') < chat.indexOf('<textarea ref={input}'));
  assert.ok(chat.indexOf('aria-label="Joindre un fichier"') < chat.indexOf('<textarea ref={input}'));
});
