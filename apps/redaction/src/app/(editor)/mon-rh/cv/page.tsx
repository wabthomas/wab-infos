import { redirect } from 'next/navigation';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getMyCvOverview } from '@/lib/redaction/rh/cv-db';
import { CvWorkspace } from '@/components/redaction/rh/cv-workspace';

export const dynamic = 'force-dynamic';

/** Mon CV — accueil collaborateur : liste des CV, demandes RH, complétude. */
export default async function MonCvPage() {
  const principal = await requireRhPrincipal().catch(() => null);
  if (!principal) redirect('/profil');
  const flags = await getRhFlags();
  if (!flags.cvEnabled) redirect('/mon-rh');
  const overview = await getMyCvOverview(principal).catch(() => null);
  if (!overview) redirect('/profil');
  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-bold sm:text-2xl">Mon CV</h1>
      </header>
      <CvWorkspace overview={overview} />
    </div>
  );
}