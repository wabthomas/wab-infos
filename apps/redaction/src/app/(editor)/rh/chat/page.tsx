import { redirect } from 'next/navigation';
import { RhChatInbox } from '@/components/redaction/rh/rh-chat-inbox';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';

export const dynamic = 'force-dynamic';

export default async function RhChatPage() {
  let capabilities;
  try {
    capabilities = await getRhCapabilities();
  } catch {
    redirect('/login');
  }
  if (!capabilities.teamRead) redirect('/rh');
  if (!(await getRhFlags()).chatEnabled) redirect('/rh');
  return <RhChatInbox />;
}
