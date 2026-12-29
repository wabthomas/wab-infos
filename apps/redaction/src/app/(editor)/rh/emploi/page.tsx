import { redirect } from 'next/navigation';
import { RhEmploiJobs } from '@/components/redaction/rh/rh-emploi-jobs';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';

export default async function RhEmploiPage() {
  let capabilities;
  try {
    capabilities = await getRhCapabilities();
  } catch {
    redirect('/');
  }
  if (!capabilities.teamRead && !capabilities.hrManage) redirect('/rh');
  return <RhEmploiJobs canManage={capabilities.hrManage} />;
}
