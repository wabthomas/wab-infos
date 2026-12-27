'use client';

import { useEffect, useState } from 'react';
import { Check, Loader2, ShieldCheck, X } from 'lucide-react';
import { FlaticonWhatsAppIcon } from '@/components/ui/flaticon-social';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { readApiJsonResponse } from '@/lib/redaction/api-response';
import { useToast } from '@/components/ui/toast';
import { WHATSAPP_CONSENT_TEXT, maskWhatsAppNumber, normalizeWhatsAppNumber, type WhatsAppEvent } from '@/lib/redaction/rh/whatsapp';

type EventInfo = { key: WhatsAppEvent; label: string; text: string; category: string; enabled: boolean };
type ConsentData = { consented: boolean; consentVersion: number | null; consentedAt: string | null; number: string | null };

interface Response {
  consent: ConsentData;
  enabled?: boolean;
  activeByDefault?: boolean;
  optedOut?: boolean;
  amountAllowed: boolean;
  phone: string;
  available: boolean;
  events: EventInfo[];
}

export function WhatsAppConsentPanel({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [data, setData] = useState<Response | null>(null);
  const [phone, setPhone] = useState('');
  const [events, setEvents] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    fetchRedaction('/api/redaction/rh/mon-espace/whatsapp', { cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'Réglages indisponibles.');
        if (!active) return;
        setData(body);
        setPhone(body.consent?.number ? `+${body.consent.number}` : body.phone ?? '');
        setEvents(Object.fromEntries((body.events as EventInfo[]).map((item) => [item.key, item.enabled])));
      })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Réglages indisponibles.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const consented = data?.enabled ?? (data?.consent.consented === true);
  const displayNumber = data?.consent.number ?? normalizeWhatsAppNumber(data?.phone);

  async function consent(next: boolean) {
    setSaving(true); setError(''); setNotice('');
    try {
      if (next && !normalizeWhatsAppNumber(phone)) throw new Error('Saisissez un numéro avec l’indicatif du pays, par exemple +243 970 123 456.');
      const response = await fetchRedaction('/api/redaction/rh/mon-espace/whatsapp', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'consent', consented: next, phone }),
      });
      const body = await readApiJsonResponse<{ error?: string }>(response);
      if (!response.ok) throw new Error(body.error || 'Enregistrement impossible.');
      const normalized = normalizeWhatsAppNumber(phone);
      setData((current) => current ? {
        ...current,
        enabled: next,
        activeByDefault: false,
        optedOut: !next,
        phone: next && normalized ? `+${normalized}` : current.phone,
        consent: { consented: next, consentVersion: next ? 1 : null, consentedAt: next ? new Date().toISOString() : null, number: next ? normalized : null },
      } : current);
      setNotice(next ? 'Notifications WhatsApp activées pour ce numéro.' : 'Notifications WhatsApp désactivées : plus aucun message WhatsApp ne sera envoyé.');
      toast.success(next ? 'WhatsApp activé' : 'WhatsApp désactivé');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Enregistrement impossible.'); }
    finally { setSaving(false); }
  }

  async function setAmounts(allowed: boolean) {
    setSaving(true); setError(''); setNotice('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/mon-espace/whatsapp', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'amounts', allowed }),
      });
      const body = await readApiJsonResponse<{ error?: string }>(response);
      if (!response.ok) throw new Error(body.error || 'Enregistrement impossible.');
      setData((current) => current ? { ...current, amountAllowed: allowed } : current);
      setNotice(allowed ? 'Les montants figureront dans vos messages WhatsApp.' : 'Les montants ne figureront plus dans vos messages.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Enregistrement impossible.'); }
    finally { setSaving(false); }
  }

  async function saveEvents(next: Record<string, boolean>) {
    setEvents(next); setSaving(true); setError(''); setNotice('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/mon-espace/whatsapp', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'events', events: next }),
      });
      const body = await readApiJsonResponse<{ error?: string }>(response);
      if (!response.ok) throw new Error(body.error || 'Enregistrement impossible.');
      setNotice('Choix des notifications WhatsApp enregistré.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enregistrement impossible.');
      setEvents(Object.fromEntries(data?.events.map((item) => [item.key, item.enabled]) ?? []));
    } finally { setSaving(false); }
  }

  if (loading) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Chargement…</p>;

  return <div className="space-y-4">
    <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs leading-5 text-emerald-900 dark:text-emerald-200">
      <FlaticonWhatsAppIcon className="mt-0.5 shrink-0 text-sm" />
      <span>{data?.available ? 'Le service RH peut vous joindre sur WhatsApp aux moments indiqués.' : 'Le service RH n’a pas encore configuré l’envoi WhatsApp. Votre accord peut être préparé dès maintenant.'}</span>
    </div>

    {consented ? <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{data?.activeByDefault ? 'Activées par défaut' : 'Notifications WhatsApp activées'}</p>
          <p className="text-xs text-muted-foreground">{displayNumber ? maskWhatsAppNumber(displayNumber) : 'numéro non communiqué'}{data?.consent.consentedAt ? ` · ${new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(new Date(data.consent.consentedAt))}` : ''}</p>
        </div>
        <button type="button" disabled={saving} onClick={() => void consent(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-semibold text-red-700 disabled:opacity-50 dark:text-red-300"><X className="h-3.5 w-3.5" /> Désactiver WhatsApp</button>
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-muted/20 p-3">
        <label className="min-w-[12rem] flex-1 text-xs font-medium">Numéro WhatsApp
          <input type="tel" value={phone} placeholder="+243 970 123 456" onChange={(event) => setPhone(event.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary" autoComplete="tel" />
        </label>
        <button type="button" disabled={saving} onClick={() => void consent(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"><Check className="h-3.5 w-3.5 text-primary" /> Mettre à jour le numéro</button>
      </div>

      <ul className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border bg-card">
        {data?.events.map((item) => <li key={item.key} className="flex items-start justify-between gap-3 px-3 py-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold">{item.label}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{item.text}</p>
          </div>
          <label className="inline-flex shrink-0 items-center gap-2">
            <span className="sr-only">Recevoir {item.label} sur WhatsApp</span>
            <input type="checkbox" disabled={saving} checked={events[item.key] ?? true} onChange={(event) => void saveEvents({ ...events, [item.key]: event.target.checked })} />
          </label>
        </li>)}
      </ul>
      <label className="flex items-start gap-2 rounded-xl border border-border bg-muted/30 p-3 text-sm">
        <input type="checkbox" className="mt-1" disabled={saving} checked={data?.amountAllowed === true} onChange={(event) => void setAmounts(event.target.checked)} />
        <span><span className="font-semibold">Afficher les montants dans les messages</span><span className="mt-0.5 block text-xs text-muted-foreground">Désactivé par défaut : le message indique seulement qu’un paiement ou un retrait a été traité. Activé, le montant en dollars ou en francs apparaît sur l’écran de notification du téléphone.</span></span>
      </label>
    </div> : <div className="space-y-3">
      <p className="text-xs leading-5 text-muted-foreground">
        {data?.optedOut
          ? 'Vous avez désactivé les notifications WhatsApp. Vous pouvez les réactiver à tout moment ci-dessous.'
          : 'Ajoutez votre numéro au format international (avec indicatif du pays, ex. +243…) pour recevoir vos alertes RH sur WhatsApp.'}
      </p>
      <label className="block text-sm font-medium">Mon numéro WhatsApp
        <input type="tel" value={phone} placeholder="+243 970 123 456" onChange={(event) => setPhone(event.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-primary" autoComplete="tel" />
      </label>
      <p className="flex items-start gap-2 rounded-xl border border-border bg-muted/30 p-3 text-xs leading-5 text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{WHATSAPP_CONSENT_TEXT}</p>
      <button type="button" disabled={saving} onClick={() => void consent(true)} className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Activer les notifications WhatsApp</button>
    </div>}

    {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-200">{notice}</p>}
    <button type="button" onClick={onClose} className="text-xs font-semibold text-primary hover:underline">Fermer</button>
  </div>;
}
