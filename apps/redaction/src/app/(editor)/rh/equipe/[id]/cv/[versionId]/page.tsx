import { notFound, redirect } from 'next/navigation';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { listCollaborators } from '@/lib/redaction/rh/database';
import { db } from '@/lib/redaction/rh/database';
import { getVersionForManager } from '@/lib/redaction/rh/cv-db';
import { CvVersionViewer } from '@/components/redaction/rh/cv-version-viewer';

export const dynamic = 'force-dynamic';

/** Version figée d'un CV consultée par la RH (/rh/equipe/<id>/cv/<versionId>) — consultation journalisée. */
export default async function RhEmployeeCvVersionPage({ params }: { params: Promise<{ id: string; versionId: string }> }) {
  let capabilities;
  try { capabilities = await getRhCapabilities(); } catch { redirect('/'); }
  if (!capabilities.teamRead) redirect('/rh');
  if (!(await getRhFlags()).cvEnabled) redirect('/rh');

  const principal = await requireRhPrincipal().catch(() => null);
  if (!principal) redirect('/profil');
  const { id, versionId } = await params;
  const person = (await listCollaborators()).find((collaborator) => collaborator.id === id);
  if (!person) notFound();
  const version = await getVersionForManager({ email: principal.email }, versionId).catch(() => null);
  if (!version || version.collaboratorId !== id) notFound();

  const profile = await db().query(
    `SELECT work_email,phone,city FROM redaction_rh.employee_profiles WHERE collaborator_id=$1 LIMIT 1`, [id],
  ).then((result) => result.rows[0] ?? null).catch(() => null);

  return (
    <CvVersionViewer versionId={version.id} person={{
      firstName: person.firstName, lastName: person.lastName, jobTitle: person.jobTitle,
      team: person.team, startDate: person.startDate,
      email: (profile?.work_email as string | null) ?? '', phone: (profile?.phone as string | null) ?? '',
      city: (profile?.city as string | null) ?? '', photo: null,
    }} />
  );
}