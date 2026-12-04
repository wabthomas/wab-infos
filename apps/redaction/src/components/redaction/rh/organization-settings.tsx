'use client';
import { useRhNotice } from './use-rh-notice';
import { useToast } from '@/components/ui/toast';

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { MediaLibrarySheet } from '@/components/redaction/media-library-sheet';
import type { RedactionMediaItem } from '@/lib/redaction/types';
import { Building2, Check, FileText, ImagePlus, Save, Trash2, Upload } from 'lucide-react';
import { DEFAULT_OFFICIAL_REFERENCE_FORMAT, MANUAL_OFFICIAL_REFERENCE_FORMAT, formatOfficialReference, validOfficialReferenceConfig } from '@/lib/redaction/rh/official-reference';
import { fetchRedaction } from '@/lib/redaction/public-path';
import {
  DEFAULT_ORGANIZATION_SETTINGS,
  ORGANIZATION_ASSETS,
  ORGANIZATION_SETTING_LABELS,
  type OrganizationAssetKey,
  type OrganizationSettingKey,
  type OrganizationSettings as OrganizationProfile,
} from '@/lib/redaction/rh/organization';

const assetList = Object.values(ORGANIZATION_ASSETS) as Array<{ key: OrganizationAssetKey; label: string; hint: string }>;
const textFields: OrganizationSettingKey[] = ['companyName','companyAddress','companyPhone','companyEmail','companyWebsite','companyTaxId','companyRegistration','directorName','directorTitle','documentHeader','documentFooter'];
const signatureSizes: OrganizationSettingKey[] = ['directorSignatureWidth','directorSignatureHeight'];
type AssetState = { data: string | null; busy: boolean; error: string };

export function OrganizationSettings() {
  const toast = useToast();
  const [settings, setSettings] = useState<OrganizationProfile>(DEFAULT_ORGANIZATION_SETTINGS);
  const [assets, setAssets] = useState<Record<string, AssetState>>({});
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useRhNotice('error');
  const [notice, setNotice] = useRhNotice('success');
  const [libraryFor, setLibraryFor] = useState<OrganizationAssetKey | null>(null);

  async function readJson(response: Response): Promise<Record<string, unknown> | null> {
    try { return await response.json() as Record<string, unknown>; } catch { return null; }
  }

  async function loadAsset(key: string) {
    try {
      const response = await fetchRedaction(`/api/redaction/rh/organisation/assets/${key}`, { cache: 'no-store' });
      const data = await readJson(response);
      if (!response.ok || !data) throw new Error(typeof data?.error === 'string' ? data.error : response.ok ? 'Lecture impossible.' : `Lecture impossible (réponse du serveur invalide, HTTP ${response.status}).`);
      setAssets((current) => ({ ...current, [key]: { data: (data.asset as string | null) ?? null, busy: false, error: '' } }));
    } catch (cause) {
      setAssets((current) => ({ ...current, [key]: { data: current[key]?.data ?? null, busy: false, error: cause instanceof Error ? cause.message : 'Lecture impossible.' } }));
    }
  }

  useEffect(() => {
    let active = true;
    fetchRedaction('/api/redaction/rh/organisation', { cache: 'no-store' })
      .then(async (response) => {
        const data = await readJson(response);
        if (!response.ok || !data) throw new Error(typeof data?.error === 'string' ? data.error : 'Paramètres indisponibles (réponse du serveur invalide).');
        if (active) setSettings({ ...DEFAULT_ORGANIZATION_SETTINGS, ...(data.settings as object) });
      })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Paramètres indisponibles.'); })
      .finally(() => { if (active) setLoading(false); });
    for (const asset of assetList) void loadAsset(asset.key);
    return () => { active = false; };
  }, []);

  function change(key: OrganizationSettingKey, value: string) {
    setSettings((current) => ({ ...current, [key]: value }));
    setNotice('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(''); setNotice('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/organisation', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings }),
      });
      const data = await readJson(response);
      if (!response.ok || !data) throw new Error(typeof data?.error === 'string' ? data.error : 'Enregistrement impossible (réponse du serveur invalide).');
      setNotice('Les paramètres de l’entreprise ont été enregistrés.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Enregistrement impossible.'); }
    finally { setSaving(false); }
  }

  async function uploadFile(key: OrganizationAssetKey, file: File) {
    if (!file) return;
    const imageByName = /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!(['image/jpeg','image/png','image/webp'].includes(file.type) || imageByName) || file.size > 2_000_000) {
      setAssets((current) => ({ ...current, [key]: { data: current[key]?.data ?? null, busy: false, error: 'Choisissez une image JPG, PNG (transparence acceptée) ou WebP de 2 Mo maximum.' } }));
      toast.error('Choisissez une image JPG, PNG (transparence acceptée) ou WebP de 2 Mo maximum.');
      return;
    }
    setAssets((current) => ({ ...current, [key]: { data: current[key]?.data ?? null, busy: true, error: '' } }));
    const form = new FormData(); form.set('file', file);
    try {
      const response = await fetchRedaction(`/api/redaction/rh/organisation/assets/${key}`, { method: 'POST', body: form });
      const data = await readJson(response);
      if (!response.ok || !data) throw new Error(typeof data?.error === 'string' ? data.error : 'Téléversement impossible (réponse du serveur invalide).');
      await loadAsset(key); setNotice('Élément visuel enregistré.');
    } catch (cause) {
      setAssets((current) => ({ ...current, [key]: { data: current[key]?.data ?? null, busy: false, error: cause instanceof Error ? cause.message : 'Téléversement impossible.' } }));
      toast.error(cause instanceof Error ? cause.message : 'Téléversement impossible.');
    }
  }

  async function upload(key: OrganizationAssetKey, event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) await uploadFile(key, file);
  }

  async function selectLibraryMedia(media: RedactionMediaItem) {
    const key = libraryFor;
    setLibraryFor(null);
    if (!key) return;
    setAssets((current) => ({ ...current, [key]: { data: current[key]?.data ?? null, busy: true, error: '' } }));
    try {
      const response = await fetchRedaction(`/api/redaction/rh/medias/${media.id}/download`, { cache: 'no-store' });
      if (!response.ok) { const result = await response.json().catch(() => ({})); throw new Error(result.error || 'Lecture du média impossible.'); }
      const blob = await response.blob();
      const extension = media.mime === 'image/png' ? 'png' : media.mime === 'image/webp' ? 'webp' : 'jpg';
      await uploadFile(key, new File([blob], media.name || `media.${extension}`, { type: media.mime || blob.type }));
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Import depuis la bibliothèque impossible.';
      setAssets((current) => ({ ...current, [key]: { data: current[key]?.data ?? null, busy: false, error: message } }));
      toast.error(message);
    }
  }

  async function removeAsset(key: OrganizationAssetKey) {
    setAssets((current) => ({ ...current, [key]: { data: current[key]?.data ?? null, busy: true, error: '' } }));
    try {
      const response = await fetchRedaction(`/api/redaction/rh/organisation/assets/${key}`, { method: 'DELETE' });
      const data = await readJson(response);
      if (!response.ok || !data) throw new Error(typeof data?.error === 'string' ? data.error : 'Suppression impossible (réponse du serveur invalide).');
      setAssets((current) => ({ ...current, [key]: { data: null, busy: false, error: '' } }));
      toast.success('Visuel retiré.');
    } catch (cause) {
      setAssets((current) => ({ ...current, [key]: { data: current[key]?.data ?? null, busy: false, error: cause instanceof Error ? cause.message : 'Suppression impossible.' } }));
      toast.error(cause instanceof Error ? cause.message : 'Suppression impossible.');
    }
  }

  return <div className="space-y-5">
    <section className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex items-center gap-3 border-b border-border bg-gradient-to-r from-primary/[0.08] to-transparent p-5 sm:p-6">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><Building2 className="h-5 w-5" /></span>
        <div><h2 className="font-display text-lg font-bold">Identité de l’entreprise</h2><p className="mt-1 text-sm text-muted-foreground">Coordonnées officielles réutilisées sur les reçus et documents RH.</p></div>
      </div>
      <form onSubmit={save} className="space-y-5 p-5 sm:p-6">
        {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
        {notice && <p role="status" className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300"><Check className="h-4 w-4" />{notice}</p>}
        {loading ? <p className="text-sm text-muted-foreground">Chargement des paramètres…</p> : <>
          <div className="grid gap-3 sm:grid-cols-2">
            {textFields.slice(0, 9).map((key) => <label key={key} className="block text-sm font-medium">{ORGANIZATION_SETTING_LABELS[key]}
              <input type={key === 'companyEmail' ? 'email' : key === 'companyWebsite' ? 'url' : 'text'} maxLength={key === 'companyAddress' ? 500 : 320} value={settings[key]} onChange={(event) => change(key, event.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2.5" />
            </label>)}
          </div>
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <p className="text-sm font-bold">Format de la signature du DG · 190 × 92 px par défaut</p>
            <p className="mt-1 text-xs text-muted-foreground">Dimensions d’affichage sur les lettres et communiqués. Le visuel original n’est pas modifié ; le sceau est placé derrière la zone signataire.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {<label className="text-sm font-medium">{ORGANIZATION_SETTING_LABELS.signatureColor}<input type="color" value={settings.signatureColor} onChange={(event) => change('signatureColor', event.target.value)} className="mt-1 block h-11 w-full rounded-lg border border-border bg-background px-2 py-1.5" /></label>}
        {<label className="text-sm font-medium">{ORGANIZATION_SETTING_LABELS.attendanceEndTime}<input type="time" value={settings.attendanceEndTime} onChange={(event) => change('attendanceEndTime', event.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2.5" /></label>}
        {signatureSizes.map(key => <label key={key} className="text-sm font-medium">{ORGANIZATION_SETTING_LABELS[key]}<input type="number" min={key === 'directorSignatureWidth' ? 120 : 50} max={key === 'directorSignatureWidth' ? 269 : 129} value={settings[key]} onChange={event => change(key,event.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2.5" /></label>)}
            </div>
          </div>
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <p className="text-sm font-bold">Référence des communiqués officiels</p>
            <p className="mt-1 text-xs text-muted-foreground">Choisissez l’attribution et le format. Le numéro unique est figé au moment de l’émission ; modifier ce réglage ne renumérote aucun document antérieur.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">Mode d’attribution<select value={settings.communiqueReferenceMode} onChange={event => { setNotice(''); setSettings(current => ({ ...current, communiqueReferenceMode: event.target.value, communiqueReferenceFormat: current.communiqueReferenceFormat === (event.target.value === 'manual' ? DEFAULT_OFFICIAL_REFERENCE_FORMAT : MANUAL_OFFICIAL_REFERENCE_FORMAT) ? (event.target.value === 'manual' ? MANUAL_OFFICIAL_REFERENCE_FORMAT : DEFAULT_OFFICIAL_REFERENCE_FORMAT) : current.communiqueReferenceFormat })); }} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2.5"><option value="automatic">Automatique (compteur unique)</option><option value="manual">Manuel (code saisi avant émission)</option></select></label>
              <label className="text-sm font-medium">Format<input type="text" maxLength={64} value={settings.communiqueReferenceFormat} onChange={event => change('communiqueReferenceFormat', event.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2.5 font-mono text-xs" /></label>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Placeholders : <code>{'{AAAA}'}</code> (année d’émission à Kinshasa), <code>{'{MM}'}</code> (mois), et une seule fois <code>{settings.communiqueReferenceMode === 'manual' ? '{REF}' : '{SEQ:6}'}</code> ({settings.communiqueReferenceMode === 'manual' ? 'code fourni à l’émission' : 'compteur à 6 chiffres minimum ; largeur de 2 à 10'}). Littéraux autorisés : lettres latines, chiffres, points, tirets, barres et soulignés. Le compteur automatique est global, sans remise à zéro annuelle.</p>
            {validOfficialReferenceConfig(settings.communiqueReferenceMode, settings.communiqueReferenceFormat) ? <p className="mt-2 text-xs font-semibold text-emerald-700">Exemple : {formatOfficialReference(settings.communiqueReferenceMode as 'automatic'|'manual', settings.communiqueReferenceFormat, new Date(), settings.communiqueReferenceMode === 'manual' ? 'EXEMPLE' : 42)}</p> : <p role="alert" className="mt-2 text-xs font-semibold text-red-700">Le format doit contenir exactement un marqueur de numéro adapté au mode choisi.</p>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {textFields.slice(9).map((key) => <label key={key} className="block text-sm font-medium">{ORGANIZATION_SETTING_LABELS[key]}
              <textarea rows={3} maxLength={1200} value={settings[key]} onChange={(event) => change(key, event.target.value)} className="mt-1 block w-full resize-y rounded-lg border border-border bg-background px-3 py-2.5" />
            </label>)}
          </div>
          <div className="flex justify-end border-t border-border pt-4">
            <button type="submit" disabled={saving || loading} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"><Save className="h-4 w-4" />{saving ? 'Enregistrement…' : 'Enregistrer les paramètres'}</button>
          </div>
        </>}
      </form>
    </section>

    <section className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/[0.08] text-primary"><ImagePlus className="h-5 w-5" /></span><div><h2 className="font-display text-lg font-bold">Identité visuelle et signatures</h2><p className="mt-1 text-sm text-muted-foreground">Les visuels sont conservés dans la base RH privée ; JPG, PNG ou WebP jusqu’à 2 Mo.</p></div></div>
      <p className="text-xs leading-5 text-muted-foreground">Choisissez un fichier local ou une image déjà téléversée. La sélection évite un nouvel upload dans le CMS ; l’image est copiée dans le stockage RH privé afin de garder les documents confidentiels indépendants de la médiathèque publique.</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {assetList.map((asset) => {
          const state = assets[asset.key] ?? { data: null, busy: false, error: '' };
          return <article key={asset.key} className="rounded-xl border border-border p-4">
            <h3 className="text-sm font-semibold">{asset.label}</h3><p className="mt-1 min-h-10 text-xs leading-5 text-muted-foreground">{asset.hint}</p>
            <div className="mt-3 flex h-28 items-center justify-center overflow-hidden rounded-lg bg-muted/50 p-3">
              {state.data ? <img src={state.data} alt={asset.label} className="max-h-full max-w-full object-contain" /> : <span className="inline-flex items-center gap-2 text-xs text-muted-foreground"><FileText className="h-4 w-4" />Aucun visuel</span>}
            </div>
            {state.error && <p role="alert" className="mt-2 text-xs text-red-700">{state.error}</p>}
            <div className="mt-3 flex items-center gap-2">
              <button type="button" disabled={state.busy} onClick={() => fileInputs.current[asset.key]?.click()} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"><Upload className="h-3.5 w-3.5" />Fichier local</button>
              <button type="button" disabled={state.busy} onClick={() => setLibraryFor(asset.key)} className="rounded-lg border border-border px-3 py-2 text-xs font-semibold disabled:opacity-50">Bibliothèque</button>
              <input ref={(node) => { fileInputs.current[asset.key] = node; }} type="file" accept="image/jpeg,image/png,image/webp" disabled={state.busy} onChange={(event) => void upload(asset.key, event)} className="hidden" />
              {state.data && <button type="button" disabled={state.busy} onClick={() => void removeAsset(asset.key)} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-red-600 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" />Retirer</button>}
            </div>
          </article>;
        })}
      </div>
    </section>
    <MediaLibrarySheet open={libraryFor !== null} onClose={() => setLibraryFor(null)} onSelect={(media) => void selectLibraryMedia(media)} title="Choisir un média pour RH" apiBase="/api/redaction/rh/medias" browseOnly />
  </div>;
}
