'use client';

/**
 * Module CV — import d'une photo de signature → PNG transparent.
 * Le traitement est fait par NOTRE serveur (sharp) : aucune image n'est envoyée à un service IA externe.
 * Aperçu damier avant/après, choix de l'encre (originale/noire/bleue) et réglage « plus fin / plus épais »,
 * puis validation explicite du collaborateur.
 */
import { useRef, useState } from 'react';
import { Check, Loader2, RotateCcw } from 'lucide-react';

const MAX_BYTES = 8_000_000; // La route serveur accepte jusqu'à 11 Mo de charge (base64 inclus).
type Ink = 'originale' | 'noire' | 'bleue';
type Weight = 'fin' | 'normal' | 'epais';
const WEIGHTS: Weight[] = ['fin', 'normal', 'epais'];

const CHECKER: React.CSSProperties = {
  backgroundImage: 'conic-gradient(#e2e8f0 0 25%, #ffffff 0 50%, #e2e8f0 0 75%, #ffffff 0)',
  backgroundSize: '16px 16px',
};

export function CvSignatureImport({ onValidated, onClose }: { onValidated: (png: string) => void; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const lastFile = useRef<File | undefined>(undefined);
  const [original, setOriginal] = useState<string | null>(null);
  const [processed, setProcessed] = useState<string | null>(null);
  const [ink, setInk] = useState<Ink>('originale');
  const [weight, setWeight] = useState<Weight>('normal');
  const [meta, setMeta] = useState<{ hadTransparency: boolean; width: number; height: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(file: File, nextInk: Ink, nextWeight: Weight) {
    setBusy(true); setError(null);
    try {
      const form = new FormData();
      form.set('file', file);
      form.set('ink', nextInk);
      form.set('weight', nextWeight);
      const response = await fetch('/api/redaction/rh/cv/signature-import', { method: 'POST', body: form });
      const data = await response.json() as { dataUrl?: string; hadTransparency?: boolean; width?: number; height?: number; error?: string };
      if (!response.ok || !data.dataUrl) { setError(data.error ?? 'Traitement impossible.'); setProcessed(null); return; }
      setProcessed(data.dataUrl);
      setMeta({ hadTransparency: Boolean(data.hadTransparency), width: data.width ?? 0, height: data.height ?? 0 });
    } catch { setError('Traitement impossible. Réessayez.'); }
    finally { setBusy(false); }
  }

  function pick(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Choisissez une image (JPG ou PNG).'); return; }
    if (file.size > MAX_BYTES) { setError('Image trop lourde : 8 Mo maximum.'); return; }
    lastFile.current = file;
    setOriginal((previous) => { if (previous) URL.revokeObjectURL(previous); return URL.createObjectURL(file); });
    setProcessed(null);
    void run(file, ink, weight);
  }

  function adjust(nextInk: Ink, nextWeight: Weight) {
    setInk(nextInk); setWeight(nextWeight);
    if (lastFile.current) void run(lastFile.current, nextInk, nextWeight);
  }

  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-muted-foreground">
        Signez votre nom au marqueur sur papier blanc, puis importez la photo ici.
        Le détourage est effectué automatiquement <strong>sur nos serveurs</strong> : aucune image n&apos;est envoyée à un service externe.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
          onChange={(event) => { pick(event.target.files?.[0]); event.target.value = ''; }} />
        <button type="button" onClick={() => input.current?.click()} disabled={busy}
          className="rounded-xl border border-border px-3 py-2 text-sm font-semibold disabled:opacity-50">Choisir une photo</button>
        {busy && <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Traitement en cours…</span>}
        {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}
      </div>

      {original && <div className="grid gap-3 sm:grid-cols-2">
        <figure className="space-y-1">
          <figcaption className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Avant</figcaption>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={original} alt="Photo de signature importée" className="max-h-40 w-full rounded-xl border border-border object-contain" />
        </figure>
        <figure className="space-y-1">
          <figcaption className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Après — fond transparent</figcaption>
          <div className="flex max-h-40 items-center justify-center overflow-hidden rounded-xl border border-border" style={CHECKER}>
            {processed
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={processed} alt="Signature détourée et rendue transparente" className="max-h-40 object-contain" />
              : <span className="p-4 text-xs text-muted-foreground">{busy ? '…' : 'Aucun résultat'}</span>}
          </div>
        </figure>
      </div>}

      {meta && <p className="text-xs text-muted-foreground">
        Image de {meta.width} × {meta.height} px{meta.hadTransparency ? ' — transparence détectée, conservée' : ' — fond estimé et rendu transparent'}.
      </p>}

      <div className="space-y-2">
        <fieldset>
          <legend className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Couleur de l&apos;encre</legend>
          <div className="mt-1 flex gap-2">
            {(['originale', 'noire', 'bleue'] as const).map((value) => (
              <button key={value} type="button" aria-pressed={ink === value} disabled={busy || !original}
                onClick={() => adjust(value, weight)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs ${ink === value ? 'border-primary bg-primary/10 font-semibold' : 'border-border'}`}>
                {value === 'originale' ? 'Originale' : value === 'noire' ? 'Noire' : 'Bleue'}
              </button>
            ))}
          </div>
        </fieldset>
        <div>
          <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground" htmlFor="cv-sig-weight">Épaisseur du trait</label>
          <input id="cv-sig-weight" type="range" min={0} max={2} step={1} value={WEIGHTS.indexOf(weight)} disabled={busy || !original}
            onChange={(event) => adjust(ink, WEIGHTS[Number(event.target.value)])}
            className="mt-1 block w-full max-w-xs" />
          <div className="flex max-w-xs justify-between text-[11px] text-muted-foreground"><span>Plus fin</span><span>Normal</span><span>Plus épais</span></div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!processed} onClick={() => { if (processed) { onValidated(processed); onClose(); } }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
          <Check className="h-4 w-4" /> Valider cette signature</button>
        <button type="button" onClick={() => { lastFile.current = undefined; setOriginal(null); setProcessed(null); setMeta(null); input.current?.click(); }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm"><RotateCcw className="h-4 w-4" /> Recommencer</button>
      </div>
      <p className="text-xs text-muted-foreground">La signature est conservée dans votre dossier de profil et réutilisée dans vos CV. Elle n&apos;est jamais appliquée automatiquement à vos contrats.</p>
    </div>
  );
}