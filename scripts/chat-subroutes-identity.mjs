import fs from 'node:fs';
const edits = [
  ['apps/redaction/src/app/api/redaction/rh/mon-espace/chat/fichiers/route.ts',
    "import {requireRhPrincipal} from '@/lib/redaction/rh/identity';import {getMyCollaborator,db} from '@/lib/redaction/rh/database';",
    "import {resolveChatIdentity} from '@/lib/redaction/rh/chat-identity';import {db} from '@/lib/redaction/rh/database';"],
  ['apps/redaction/src/app/api/redaction/rh/mon-espace/chat/fichiers/[id]/route.ts',
    "import {requireRhPrincipal} from '@/lib/redaction/rh/identity';import {getMyCollaborator,db} from '@/lib/redaction/rh/database';",
    "import {resolveChatIdentity} from '@/lib/redaction/rh/chat-identity';import {db} from '@/lib/redaction/rh/database';"],
  ['apps/redaction/src/app/api/redaction/rh/mon-espace/chat/non-lus/route.ts',
    "import { requireRhPrincipal } from '@/lib/redaction/rh/identity';\nimport { getMyCollaborator, db } from '@/lib/redaction/rh/database';",
    "import { resolveChatIdentity } from '@/lib/redaction/rh/chat-identity';\nimport { db } from '@/lib/redaction/rh/database';"],
  ['apps/redaction/src/app/api/redaction/rh/mon-espace/chat/photos/[id]/route.ts',
    "import { requireRhPrincipal } from '@/lib/redaction/rh/identity';\nimport { getMyCollaborator, db } from '@/lib/redaction/rh/database';",
    "import { resolveChatIdentity } from '@/lib/redaction/rh/chat-identity';\nimport { db } from '@/lib/redaction/rh/database';"],
  ['apps/redaction/src/app/api/redaction/rh/mon-espace/chat/rooms/[id]/contact/route.ts',
    "import { requireRhPrincipal } from '@/lib/redaction/rh/identity';\nimport { getMyCollaborator, db } from '@/lib/redaction/rh/database';",
    "import { resolveChatIdentity } from '@/lib/redaction/rh/chat-identity';\nimport { db } from '@/lib/redaction/rh/database';"],
];
for (const [file, from, to] of edits) {
  let text = fs.readFileSync(file, 'utf8');
  if (!text.includes(from)) { console.log('MISS_IMPORT', file); continue; }
  text = text.replace(from, to);
  text = text.replaceAll("const principal=await requireRhPrincipal();const person=await getMyCollaborator(principal);", "const identity=await resolveChatIdentity();const person=identity.person;");
  text = text.replaceAll("const principal = await requireRhPrincipal();\n    const person = await getMyCollaborator(principal);", "const identity = await resolveChatIdentity();\n    const person = identity.person;");
  fs.writeFileSync(file, text, 'utf8');
  console.log('OK', file);
}
