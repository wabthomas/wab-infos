import fs from 'node:fs';
const file = 'apps/redaction/src/app/(editor)/mon-rh/layout.tsx';
let text = fs.readFileSync(file, 'utf8');
text = text.replace("import { redirect } from 'next/navigation';", "import { headers } from 'next/headers';\nimport { redirect } from 'next/navigation';");
text = text.replace("import { requireRhPrincipal } from '@/lib/redaction/rh/identity';", "import { requireRhPrincipal } from '@/lib/redaction/rh/identity';\nimport { isRedactionSuperAdmin, requireRedactionUser } from '@/lib/redaction/strapi-editor';");
text = text.replace(`  let accountId: number;
  try {
    const principal = await requireRhPrincipal();
    accountId = principal.id;
    const person = await getMyCollaborator(principal);
    if (!person) redirect('/profil');
  } catch {
    redirect('/profil');
  }`, `  let principal;
  try {
    principal = await requireRhPrincipal();
  } catch {
    redirect('/profil');
  }
  const accountId = principal.id;
  const person = await getMyCollaborator(principal).catch(() => null);
  if (!person) {
    const [user, requestHeaders] = await Promise.all([requireRedactionUser().catch(() => null), headers()]);
    const pathname = requestHeaders.get('x-wab-pathname') ?? '';
    if (!(isRedactionSuperAdmin(user) && pathname.startsWith('/mon-rh/chat'))) redirect('/profil');
  }`);
fs.writeFileSync(file, text, 'utf8');
console.log('OK', text.includes("pathname.startsWith('/mon-rh/chat')") ? 'YES' : 'NO');
