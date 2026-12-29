import { redirect } from 'next/navigation';
import { RhEmploiEmployers } from '@/components/redaction/rh/rh-emploi-employers';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';

export default async function RhEmploiEmployersPage() {
  let capabilities;
  try {
    capabilities = await getRhCapabilities();
  } catch {
    redirect('/');
  }
  if (!capabilities.teamRead && !capabilities.hrManage) redirect('/rh');
  return <RhEmploiEmployers canManage={capabilities.hrManage} />;
}
