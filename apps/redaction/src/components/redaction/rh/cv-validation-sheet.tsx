'use client';

/**
 * Module CV — panneau d'examination d'une version soumise : lecture seule du contenu figé,
 * validation (référence + QR + version de référence) ou renvoi pour correction (motif obligatoire).
 * La RH ne modifie jamais le contenu : seule la décision est humaine.
 */
import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, X, XCircle } from 'lucide-react';
import { planCvPages } from '@/lib/redaction/rh/cv-layout';
import { CvPreview } from '@/components/redaction/rh/cv-preview';
import { RhStatusPill } from '@/components/redaction/rh/rh-mobile-kit';
import { formatCvDate } from '@/lib/redaction/rh/cv';
import { buildCvRenderModel } from '@/lib/redaction/rh/cv-render-model';
import type { CvVersionRow } from '@/lib/redaction/rh/cv-db';

type QueueItem = {
  versionId: string; documentId: string; collaboratorId: string; firstName: string; lastName: string;
  team: string | null; hasPhoto: boolean; language: 'fr' | 'en'; submittedAt: string; contentHash: string;
  dueDate: string | null; requestMessage: string;
};

export function CvValidationSheet({ item, onClose, onDone, personIdentity }: {
  item: QueueItem; onClose: () => void; onDone: () => Promise<void>;
  /** Identité déjà connue (fiche RH) : évite un second chargement quand l'écran appelant la connaît. */
  personIdentity?: { firstName: string; lastName: string; jobTitle: string; email: string; phone: string; city: string } | null;
}) {
  const [version, setVersion] = useState<(CvVersionRow & { documentKind: 'administratif' | 'libre' }) | null>(null);
  const [identity, setIdentity] = useState<{ firstName: string; lastName: string; jobTitle: string; team: string | null; email: string; phone: string; city: string; photo: string | null } | null>(null);
  const [motif, setMotif] = useState('');
  const [busy, setBusy] = useState<'valider' | 'renvoi' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);
  const [verificationUrl, setVerificationUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [versionResponse, dossierResponse, peopleResponse] = await Promise.all([
          fetch(`/api/redaction/rh/cv/versions/${item.versionId}`),
          fetch(`/api/redaction/rh/cv/dossier?collaboratorId=${encodeURIComponent(item.collaboratorId)}`),
          fetch('/api/redaction/rh/collaborateurs'),
        ]);
        const versionData = await versionResponse.json() as { version?: CvVersionRow & { documentKind?: 'administratif' | 'libre' }; error?: string };
        const dossierData = await dossierResponse.json() as { versions?: CvVersionRow[] };
        const peopleData = await peopleResponse.json() as { collaborators?: Array<{ id: string; firstName: string; lastName: string; jobTitle: string; team: string; workEmail?: string; phone?: string; city?: string }> };
        if (cancelled) return;
        if (!versionResponse.ok || !versionData.version) { setError(versionData.error ?? 'Version introuvable.'); return; }
        setVersion({ ...versionData.version, documentKind: versionData.version.documentKind ?? 'administratif' });
        const known = personIdentity ?? null;
        const person = known ? null : (peopleData.collaborators ?? []).find((entry) => entry.id === item.collaboratorId);
        // Fiche administrative (e-mail pro, téléphone, ville) : la liste des collaborateurs ne les contient pas.
        let profile: Record<string, string | null> = {};
        if (person) {
          try {
            const profileResponse = await fetch(`/api/redaction/rh/fiche/${person.id}`);
            const profileData = await profileResponse.json() as { profile?: Record<string, string | null> };
            if (profileResponse.ok) profile = profileData.profile ?? {};
          } catch { /* fiche facultative : identité de base suffit */ }
        }
        setIdentity({
          firstName: person?.firstName ?? item.firstName, lastName: person?.lastName ?? item.lastName,
          jobTitle: person?.jobTitle ?? '', team: person?.team ?? item.team,
          email: person ? (profile.workEmail ?? '') : (known?.email ?? ''), phone: person ? (profile.phone ?? '') : (known?.phone ?? ''),
          city: person ? (profile.city ?? '') : (known?.city ?? ''), photo: null,
        });
        void dossierData; // Les pièces du dossier restent consultables depuis la fiche.
        void peopleData;
      } catch { if (!cancelled) setError('Chargement impossible.'); }
    })();
    return () => { cancelled = true; };
  }, [item.versionId, item.collaboratorId, item.firstName, item.lastName, item.team]);

  async function decide(decision: 'valider' | 'renvoi') {
    if (decision === 'renvoi' && motif.trim().length < 10) { setError('Le motif de correction est obligatoire (10 caractères minimum).'); return; }
    setBusy(decision); setError(null);
    try {
      const response = await fetch(`/api/redaction/rh/cv/versions/${item.versionId}/decision`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, motif: decision === 'renvoi' ? motif.trim() : undefined }),
      });
      const data = await response.json() as { error?: string; reference?: string; verificationUrl?: string };
      if (!response.ok) { setError(data.error ?? 'Décision impossible.'); return; }
      if (decision === 'valider') { setReference(data.reference ?? null); setVerificationUrl(data.verificationUrl ?? null); return; }
      await onDone();
    } catch { setError('Décision impossible.'); }
    finally { setBusy(null); }
  }

  const model = version?.content && version.settings && identity ? buildCvRenderModel({
    identity: { ...identity, languages: '', startDate: null },
    content: version.content,
    settings: version.settings,
    language: version.language,
    kind: version.documentKind,
    signature: version.signatureMode ? { mode: version.signatureMode, image: version.signatureDataUrl ?? null, text: '', place: version.signaturePlace, date: version.signatureDate } : null,
    footer: { kind: version.documentKind, status: 'soumis', reference: null, validatedLabel: null, qr: null },
  }) : null;

  return (
    <div role="dialog" aria-modal="true" aria-label={`Examiner le CV de ${item.firstName} ${item.lastName}`} className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-t-2xl bg-card shadow-xl sm:rounded-2xl">
        <header className="flex flex-wrap items-center gap-2 border-b border-border p-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold">{item.firstName} {item.lastName}{item.team ? ` · ${item.team}` : ''}</h2>
            <p className="text-xs text-muted-foreground">
              Soumis le {formatCvDate(item.submittedAt, { dateFormat: 'fr' }, item.language, '')}
              {item.dueDate ? ` · échéance ${formatCvDate(item.dueDate, { dateFormat: 'fr' }, item.language, '')}` : ''}
              {item.requestMessage ? ` · « ${item.requestMessage} »` : ''}
            </p>
          </div>
          <RhStatusPill tone="sky">Version soumise — figée</RhStatusPill>
          <button type="button" aria-label="Fermer" onClick={onClose} className="ml-auto rounded-lg border border-border p-1.5"><X className="h-4 w-4" /></button>
        </header>

        <div className="flex-1 overflow-y-auto p-4">
          {error && <p role="alert" className="mb-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900">{error}</p>}
          {reference && (
            <div className="mb-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
              <p className="flex items-center gap-1.5 font-semibold"><CheckCircle2 className="h-4 w-4" /> CV validé — référence {reference}</p>
              <p className="mt-1 text-xs">Le QR de vérification a été généré ; la version précédente devient « Remplacé ». Le collaborateur est notifié.</p>
              {verificationUrl && <a href={verificationUrl} className="mt-1 inline-block text-xs font-semibold text-primary underline">Ouvrir la page de vérification</a>}
              <button type="button" onClick={() => void onDone()} className="mt-3 block rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white">Terminer</button>
            </div>
          )}
          {!version && !error && <p className="text-sm text-muted-foreground">Chargement de la version…</p>}
          {version && !version.content && <p className="text-sm text-muted-foreground">Contenu de la version indisponible.</p>}
          {model && <CvPreview model={model} fileNameBase={`cv-${item.lastName}-${item.firstName}`.toLowerCase().replace(/\s+/g, '-')} allowExport={{ pdf: true, png: true }} />}
        </div>

        {!reference && <footer className="space-y-3 border-t border-border p-4">
          <label className="block text-xs">
            <span className="font-semibold text-muted-foreground">Motif de renvoi pour correction (obligatoire si renvoi)</span>
            <textarea value={motif} maxLength={600} rows={2} onChange={(event) => setMotif(event.target.value)}
              placeholder="Ex. : la date de fin de l'expérience 2 est antérieure à la date de début."
              className="mt-0.5 block w-full rounded-xl border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" disabled={busy !== null} onClick={() => void decide('renvoi')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900 disabled:opacity-50">
              {busy === 'renvoi' ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />} Renvoyer pour correction</button>
            <button type="button" disabled={busy !== null} onClick={() => void decide('valider')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {busy === 'valider' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Valider ce CV</button>
          </div>
          <p className="text-xs text-muted-foreground">La validation attribue la référence CV-AAAA-NNNN, génère le QR de vérification et fige la version. La signature de la version soumise est conservée ; elle n&apos;est jamais réutilisée pour les contrats.</p>
        </footer>}
      </div>
    </div>
  );
}