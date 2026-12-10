import fs from 'node:fs';
const files = [
  'apps/redaction/src/app/api/redaction/rh/mon-espace/chat/non-lus/route.ts',
  'apps/redaction/src/app/api/redaction/rh/mon-espace/chat/photos/[id]/route.ts',
  'apps/redaction/src/app/api/redaction/rh/mon-espace/chat/rooms/[id]/contact/route.ts',
];
for (const file of files) {
  const eol = fs.readFileSync(file, 'utf8').includes('\r\n') ? '\r\n' : '\n';
  let lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines = lines.map(line => line.trim() === "import { requireRhPrincipal } from '@/lib/redaction/rh/identity';" ? "import { resolveChatIdentity } from '@/lib/redaction/rh/chat-identity';" : line);
  lines = lines.map(line => line.trim() === "import { getMyCollaborator, db } from '@/lib/redaction/rh/database';" ? "import { db } from '@/lib/redaction/rh/database';" : line);
  lines = lines.map(line => line.trim() === 'const principal = await requireRhPrincipal();' ? '    const identity = await resolveChatIdentity();' : line);
  lines = lines.map(line => line.trim() === 'const person = await getMyCollaborator(principal);' ? '    const person = identity.person;' : line);
  fs.writeFileSync(file, lines.join(eol), 'utf8');
  console.log('OK', file);
}
