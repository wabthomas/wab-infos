import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../apps/redaction/src/lib/redaction/rh/chat-links.ts', import.meta.url), 'utf8');

test('aperçu de lien : premier lien seulement, adresses privées non interrogées', () => {
  // La fonction est serveur : on vérifie les garde-fous qui protègent la requête sortante.
  assert.match(source, /const LINK = \/\\bhttps\?:\\\/\\\/\[\^\\s<>"'\]\+\/i/);
  assert.match(source, /PRIVATE_HOST/);
  assert.match(source, /localhost\|127\\\./);
  assert.match(source, /172\\\.\(1\[6-9\]\|2\\d\|3\[01\]\)/);
  assert.match(source, /setTimeout\(\(\) => controller\.abort\(\), 3000\)/);
  assert.match(source, /512 \* 1024/);
  assert.match(source, /og:image/);
  assert.match(source, /og:title/);
  assert.match(source, /redirect: 'follow'/);
});

test('aperçu de lien : les URL sont normalisées et bornées', () => {
  assert.match(source, /url\.href\.slice\(0, 2048\)/);
  assert.match(source, /replace\(\/\[\.,;:!\?\)\\\]\]\+\$\/, ''\)/);
});

const unread = readFileSync(new URL('../apps/redaction/src/lib/redaction/rh/chat-unread.ts', import.meta.url), 'utf8');
test('non lus : seuls les messages d’autrui postérieurs à la lecture comptent', () => {
  assert.match(unread, /m\.sender_id<>\$1/);
  assert.match(unread, /read\.read_at IS NULL OR m\.created_at>read\.read_at/);
  assert.match(unread, /chat_room_members/);
  assert.match(unread, /to_regclass\('redaction_rh\.chat_room_reads'\)/);
});

const ephemeral = readFileSync(new URL('../apps/redaction/src/lib/redaction/rh/chat-ephemeral.ts', import.meta.url), 'utf8');
test('éphémère : fichier effacé, discussion supprimée à l’échéance', () => {
  assert.match(ephemeral, /SET file_bytes=NULL, file_name=NULL, file_mime=NULL, file_expires_at=NULL/);
  assert.match(ephemeral, /DELETE FROM redaction_rh\.chat_rooms\s+WHERE expires_at IS NOT NULL AND expires_at<=now\(\)/);
});
