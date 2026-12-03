import { notFound, redirect } from 'next/navigation';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { db, listCollaborators } from '@/lib/redaction/rh/database';
import { getCollaboratorCvDossier } from '@/lib/redaction/rh/cv-db';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { CvManagerDossier } from '@/components/redaction/rh/cv-manager-dossier';

export const dynamic = 'force-dynamic';

/** Dossier CV d'un collaborateur vu par la RH (/rh/equipe/<id>/cv) : versions figées, pièces, décisions. */
export default async function RhEmployeeCvPage({ params }: { params: Promise<{ id: string }> }) {
  let capabilities;
  try { capabilities = await getRhCapabilities(); } catch { redirect('/'); }
  if (!capabilities.teamRead) redirect('/rh');
  if (!(await getRhFlags()).cvEnabled) redirect('/rh');

  const { id } = await params;
  const principal = await requireRhPrincipal().catch(() => null);
  if (!principal) redirect('/profil');
  const person = (await listCollaborators()).find((collaborator) => collaborator.id === id);
  if (!person) notFound();
  const dossier = await getCollaboratorCvDossier({ email: principal.email }, id).catch(() => null);
  if (!dossier) notFound();
  const profile = await db().query(
    `SELECT work_email,phone,city FROM redaction_rh.employee_profiles WHERE collaborator_id=$1 LIMIT 1`, [id],
  ).then((result) => result.rows[0] ?? null).catch(() => null);

  return <CvManagerDossier person={person} versions={dossier.versions} requests={dossier.requests} attachments={dossier.attachments} canManage={capabilities.hrManage}
    personEmail={(profile?.work_email as string | null) ?? ''} personPhone={(profile?.phone as string | null) ?? ''} personCity={(profile?.city as string | null) ?? ''} />;
}