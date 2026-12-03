import { redirect } from 'next/navigation';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { CvManagement } from '@/components/redaction/rh/cv-management';

export const dynamic = 'force-dynamic';

/** CV des collaborateurs — file « À valider », suivi de campagne et demandes. */
export default async function RhCvPage() {
  let capabilities;
  try { capabilities = await getRhCapabilities(); } catch { redirect('/'); }
  if (!capabilities.teamRead) redirect('/rh');
  if (!(await getRhFlags()).cvEnabled) redirect('/rh');
  return <CvManagement canManage={capabilities.hrManage} />;
}