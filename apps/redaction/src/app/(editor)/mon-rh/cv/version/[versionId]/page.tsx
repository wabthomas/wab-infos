import { redirect } from 'next/navigation';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getVersionForOwner } from '@/lib/redaction/rh/cv-db';
import { getMyCollaborator } from '@/lib/redaction/rh/database';
import { db } from '@/lib/redaction/rh/database';
import { CvVersionViewer } from '@/components/redaction/rh/cv-version-viewer';

export const dynamic = 'force-dynamic';

/** Version figée d'un CV (/mon-rh/cv/<versionId>) : lecture seule, exports journalisés. */
export default async function MonCvVersionPage({ params }: { params: Promise<{ versionId: string }> }) {
  const principal = await requireRhPrincipal().catch(() => null);
  if (!principal) redirect('/profil');
  const flags = await getRhFlags();
  if (!flags.cvEnabled) redirect('/mon-rh');
  const { versionId } = await params;
  const version = await getVersionForOwner(principal, versionId).catch(() => null);
  if (!version) redirect('/mon-rh/cv');
  const person = await getMyCollaborator(principal).catch(() => null);
  if (!person) redirect('/profil');
  const profile = await db().query(
    `SELECT work_email,phone,city FROM redaction_rh.employee_profiles WHERE collaborator_id=$1 LIMIT 1`, [person.id],
  ).then((result) => result.rows[0] ?? null).catch(() => null);
  return (
    <CvVersionViewer versionId={version.id} person={{
      firstName: person.firstName, lastName: person.lastName, jobTitle: person.jobTitle,
      team: person.team, startDate: null,
      email: (profile?.work_email as string | null) ?? '', phone: (profile?.phone as string | null) ?? '',
      city: (profile?.city as string | null) ?? '', photo: null,
    }} />
  );
}