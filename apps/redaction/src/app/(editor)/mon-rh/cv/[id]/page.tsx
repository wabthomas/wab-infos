import { redirect } from 'next/navigation';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getMyCvOverview } from '@/lib/redaction/rh/cv-db';
import { CvWorkspace } from '@/components/redaction/rh/cv-workspace';

export const dynamic = 'force-dynamic';

/** Mon CV — édition d'un CV précis (/mon-rh/cv/<documentId>). */
export default async function MonCvDocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const principal = await requireRhPrincipal().catch(() => null);
  if (!principal) redirect('/profil');
  const flags = await getRhFlags();
  if (!flags.cvEnabled) redirect('/mon-rh');
  const { id } = await params;
  const overview = await getMyCvOverview(principal).catch(() => null);
  if (!overview) redirect('/profil');
  if (!overview.documents.some((item) => item.id === id)) redirect('/mon-rh/cv');
  return (
    <div className="space-y-4">
      <CvWorkspace overview={overview} initialDocumentId={id} />
    </div>
  );
}