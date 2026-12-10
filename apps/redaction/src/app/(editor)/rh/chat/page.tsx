import { redirect } from 'next/navigation';
import { RhChatInbox } from '@/components/redaction/rh/rh-chat-inbox';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { requireRedactionUser, isRedactionSuperAdmin } from '@/lib/redaction/strapi-editor';
import { getRhFlags } from '@/lib/redaction/rh/flags';

export const dynamic = 'force-dynamic';

export default async function RhChatPage() {
  let capabilities;
  try {
    capabilities = await getRhCapabilities();
  } catch {
    redirect('/login');
  }
  // Le super-admin garde l'accès à la boîte même sans droit RH délégué.
  if (!capabilities.teamRead) {
    const user = await requireRedactionUser().catch(() => null);
    if (!(user && isRedactionSuperAdmin(user))) redirect('/rh');
  }
  if (!(await getRhFlags()).chatEnabled) redirect('/rh');
  return <RhChatInbox />;
}
