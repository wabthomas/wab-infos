import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { RhReleasePopup } from '@/components/redaction/rh/release-popup';
import { RhSectionShell } from '@/components/redaction/rh/rh-section-shell';
import { getMyCollaborator } from '@/lib/redaction/rh/database';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { isRedactionSuperAdmin, requireRedactionUser } from '@/lib/redaction/strapi-editor';

export default async function MyRhLayout({ children }: { children: React.ReactNode }) {
  let principal;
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
    const allowedWithoutCollaborator =
      pathname.startsWith('/mon-rh/parametres') ||
      (Boolean(user && isRedactionSuperAdmin(user)) && pathname.startsWith('/mon-rh/chat'));
    if (!allowedWithoutCollaborator) redirect('/profil');
  }
  return (
    <RhSectionShell mode="employee" flags={await getRhFlags()} hasPersonalProfile={Boolean(person)}>
      <RhReleasePopup accountId={accountId} />
      {children}
    </RhSectionShell>
  );
}
