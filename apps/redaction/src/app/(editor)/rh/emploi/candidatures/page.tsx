import { redirect } from 'next/navigation';
import { RhEmploiApplications } from '@/components/redaction/rh/rh-emploi-applications';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';

export default async function RhEmploiApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ jobId?: string }>;
}) {
  let capabilities;
  try {
    capabilities = await getRhCapabilities();
  } catch {
    redirect('/');
  }
  if (!capabilities.teamRead && !capabilities.hrManage) redirect('/rh');
  const { jobId } = await searchParams;
  return (
    <RhEmploiApplications
      initialJobId={typeof jobId === 'string' ? jobId : ''}
      canManage={capabilities.hrManage}
    />
  );
}
