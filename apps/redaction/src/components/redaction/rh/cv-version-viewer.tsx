'use client';

/**
 * Module CV — consultation d'une version figée (soumise, validée, à corriger, remplacée).
 * Chargement côté client (API versions : propriétaire ou RH), exports journalisés côté RH.
 */
import { useEffect, useState } from 'react';
import { CV_VERSION_STATUS_LABELS, CV_VERSION_STATUS_TONES, formatCvDate } from '@/lib/redaction/rh/cv';
import { CvPreview } from '@/components/redaction/rh/cv-preview';
import { planCvPages } from '@/lib/redaction/rh/cv-layout';
import { createCvPdfMeasure } from '@/lib/redaction/rh/cv-pdf';
import { RhStatusPill } from '@/components/redaction/rh/rh-mobile-kit';
import type { CvVersionRow } from '@/lib/redaction/rh/cv-db';
import type { CvRenderModel } from '@/lib/redaction/rh/cv-file-names';

export function CvVersionViewer({ versionId, person }: { versionId: string; person: { firstName: string; lastName: string; jobTitle: string | null; team: string | null; startDate: string | null; email: string; phone: string; city: string; photo: string | null } }) {
  const [state, setState] = useState<{ loading: boolean; version: CvVersionRow | null; manager: boolean; error: string | null }>({ loading: true, version: null, manager: false, error: null });

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/redaction/rh/cv/versions/${versionId}`)
      .then(async (response) => {
        const data = await response.json() as { version?: CvVersionRow; manager?: boolean; error?: string };
        if (cancelled) return;
        if (!response.ok || !data.version) { setState({ loading: false, version: null, manager: false, error: data.error ?? 'Version introuvable.' }); return; }
        setState({ loading: false, version: data.version, manager: Boolean(data.manager), error: null });
      })
      .catch(() => { if (!cancelled) setState({ loading: false, version: null, manager: false, error: 'Chargement impossible.' }); });
    return () => { cancelled = true; };
  }, [versionId]);

  const [exporting, setExporting] = useState(false);

  /** Téléchargement côté RH : journalisé (audit), puis export PDF vectoriel via deliverRhDocument. */
  async function download() {
    if (!state.version || !model || exporting) return;
    setExporting(true);
    try {
      await fetch(`/api/redaction/rh/cv/versions/${state.version.id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'telechargement' }),
      }).catch(() => undefined);
      const { renderCvPdfToBlob } = await import('@/lib/redaction/rh/cv-pdf');
      const { deliverRhDocument } = await import('@/lib/redaction/rh/browser-document');
      const blob = await renderCvPdfToBlob(planCvPages(model, createCvPdfMeasure(await import('jspdf').then(({ jsPDF }) => new jsPDF({ unit: 'pt', format: 'a4' })))));
      await deliverRhDocument(blob, `${(version.reference ?? 'cv-version').toLowerCase()}.pdf`);
    } catch { setErrorSafe('Téléchargement impossible.'); }
    finally { setExporting(false); }
  }

  function setErrorSafe(value: string) { setState((previous) => ({ ...previous, error: value })); }

  if (state.loading) return <p className="text-sm text-muted-foreground">Chargement…</p>;
  if (state.error || !state.version) return <p role="alert" className="text-sm text-red-700">{state.error ?? 'Version introuvable.'}</p>;

  const version = state.version;
  const status = version.status === 'validee' ? 'validee' : version.status === 'remplacee' ? 'remplacee' : version.status === 'retiree' ? 'retiree' : version.status === 'a_corriger' ? 'a_corriger' : 'soumis';
  const model: CvRenderModel | null = version.content && version.settings ? {
    identity: {
      firstName: person.firstName, lastName: person.lastName, jobTitle: person.jobTitle ?? '',
      email: person.email, phone: person.phone, city: person.city, website: '', photo: person.photo,
    },
    content: version.content,
    settings: version.settings,
    language: version.language,
    declarationText: null,
    signature: version.signatureMode ? { place: version.signaturePlace, dateLabel: version.signatureDate ? formatCvDate(version.signatureDate, { dateFormat: 'fr' }, version.language, '') : '', mode: version.signatureMode, image: version.signatureDataUrl ?? null, text: '', name: '' } : null,
    footer: { kind: 'administratif', status, reference: version.reference, validatedLabel: version.validatedAt ? formatCvDate(version.validatedAt, { dateFormat: 'long' }, version.language, '') : null, qr: version.qrDataUrl ?? null },
    organization: 'WAB Infos',
  } : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-lg font-bold">{version.reference ?? 'Version soumise'}</h1>
        <RhStatusPill tone={CV_VERSION_STATUS_TONES[version.status]}>{CV_VERSION_STATUS_LABELS[version.status]}</RhStatusPill>
        <span className="text-xs text-muted-foreground">
          {version.submittedAt ? `Soumise le ${formatCvDate(version.submittedAt, { dateFormat: 'fr' }, version.language, '')}` : ''}
          {version.validatedAt ? ` · Validée le ${formatCvDate(version.validatedAt, { dateFormat: 'fr' }, version.language, '')}` : ''}
        </span>
        {state.manager && <button type="button" disabled={exporting} onClick={download} className="ml-auto rounded-lg border border-border px-2.5 py-1 text-xs font-semibold disabled:opacity-50">{exporting ? 'Téléchargement…' : 'Télécharger (journalisé)'}</button>}
      </div>
      {version.correctionReason && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Correction demandée : {version.correctionReason}</p>}
      {version.status === 'soumise' && <p className="text-xs text-muted-foreground">Version en attente de décision RH. Elle est figée : toute correction crée une nouvelle soumission.</p>}
      {model
        ? <CvPreview model={model} fileNameBase={version.reference ? version.reference.toLowerCase() : 'cv-version'} allowExport={{ pdf: true, png: true }} />
        : <p className="text-sm text-muted-foreground">Contenu de la version indisponible.</p>}
      {version.qrDataUrl && (
        <div className="flex items-center gap-3 rounded-xl border border-border p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={version.qrDataUrl} alt="QR de vérification du CV" className="h-24 w-24" />
          <p className="text-xs leading-5 text-muted-foreground">
            Ce QR renvoie à la page de vérification publique : il atteste que la version existe et a été validée, sans afficher le contenu du CV.
            Empreinte SHA-256 de la version figée : <span className="font-mono">{version.contentHash.slice(0, 32)}…</span>
          </p>
        </div>
      )}
    </div>
  );
}