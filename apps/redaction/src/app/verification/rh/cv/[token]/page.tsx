import type { Metadata } from 'next';
import { createHash } from 'node:crypto';
import { db } from '@/lib/redaction/rh/database';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Vérification d’un CV RH', robots: { index: false, follow: false } };

/**
 * Vérification externe d'un CV administratif validé (QR du pied de page).
 * Le contenu du CV n'est jamais affiché : la page atteste seulement que la version existe,
 * a été validée et porte son empreinte SHA-256. Le jeton n'est pas stocké, seule son empreinte.
 */
export default async function VerifyRhCv({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let record: { first_name: string; last_name: string; job_title: string | null; reference: string | null; validated_at: string | null; fingerprint: string; status: string } | undefined;
  let organization = 'WAB Infos';
  if (/^[A-Za-z0-9_-]{16,128}$/.test(token)) {
    try {
      const result = await db().query(`SELECT c.first_name,c.last_name,c.job_title,v.reference,to_char(v.validated_at,'YYYY-MM-DD') AS validated_at,
        encode(v.content_hash,'hex') AS fingerprint,v.status
        FROM redaction_rh.cv_versions v JOIN redaction_rh.collaborators c ON c.id=v.collaborator_id
        WHERE v.token_hash=$1 AND v.status IN ('validee','remplacee','retiree') LIMIT 1`, [createHash('sha256').update(token).digest()]);
      record = result.rows[0];
    } catch { /* Ne pas exposer les détails de la base. */ }
    try {
      const settings = await db().query(`SELECT setting_value FROM redaction_rh.organization_settings WHERE setting_key='companyName' LIMIT 1`);
      if (settings.rows[0]?.setting_value?.trim()) organization = settings.rows[0].setting_value.trim();
    } catch { /* Nom par défaut. */ }
  }
  const statusLabel = record?.status === 'validee' ? 'Valide' : record?.status === 'remplacee' ? 'Remplacé par une version plus récente' : record?.status === 'retiree' ? 'Retiré' : null;
  return <main className="wab-page-fade-in mx-auto min-h-screen max-w-2xl px-5 py-12 text-foreground sm:py-20">
    <div className="rounded-[1.75rem] border border-border bg-card p-6 shadow-lg sm:p-10">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">RH · vérification d’un CV</p>
      <h1 className="mt-3 text-2xl font-bold sm:text-3xl">{statusLabel ? (record?.status === 'validee' ? 'CV validé' : 'CV verifiable, version remplacée') : 'Document non vérifiable'}</h1>
      {record && statusLabel ? <div className="mt-6 space-y-4 text-sm leading-6">
        <p>Le service RH de <strong>{organization}</strong> atteste qu’une version de ce CV a été validée pour :</p>
        <dl className="grid gap-3 rounded-xl bg-muted/50 p-5 sm:grid-cols-2">
          <div><dt className="text-muted-foreground">Nom</dt><dd className="font-semibold">{record.first_name} {record.last_name}</dd></div>
          <div><dt className="text-muted-foreground">Poste</dt><dd className="font-semibold">{record.job_title || '—'}</dd></div>
          <div><dt className="text-muted-foreground">Référence</dt><dd className="font-semibold">{record.reference || '—'}</dd></div>
          <div><dt className="text-muted-foreground">Date de validation</dt><dd className="font-semibold">{record.validated_at || '—'}</dd></div>
          <div><dt className="text-muted-foreground">Statut</dt><dd className="font-semibold">{statusLabel}</dd></div>
          <div className="sm:col-span-2"><dt className="text-muted-foreground">Empreinte SHA-256 de la version validée</dt><dd className="break-all font-mono text-xs">{record.fingerprint}</dd></div>
        </dl>
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">Le contenu du CV n'est pas affiché : cette page atteste de l'existence et de la validation d'une version, pas de son contenu ni d'une signature électronique qualifiée. Comparez l'empreinte avec le document en votre possession.</p>
      </div> : <p className="mt-5 text-sm leading-6 text-muted-foreground">Ce code n'est associé à aucune version validée consultable. Vérifiez l'adresse du QR ou contactez le service RH. Un CV en cours de validation n'est pas encore vérifiable.</p>}
    </div>
  </main>;
}