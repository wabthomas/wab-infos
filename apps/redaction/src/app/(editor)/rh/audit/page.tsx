import { redirect } from 'next/navigation';
import { AuditJournal } from '@/components/redaction/rh/audit-journal';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';

export const dynamic = 'force-dynamic';

export default async function AuditPage() {
  let capabilities;
  try {
    capabilities = await getRhCapabilities();
  } catch {
    redirect('/');
  }
  if (!capabilities.hrManage && !capabilities.accessManage) redirect('/rh');

  return <AuditJournal />;
}
