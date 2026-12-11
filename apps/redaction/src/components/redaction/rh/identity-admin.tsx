'use client';
import { useRhNotice } from './use-rh-notice';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { fetchRedaction } from '@/lib/redaction/public-path';

export function IdentityAdmin({ personId, personName }: { personId: string; personName: string }) {
  const [open, setOpen] = useState(false);
  const [serviceCard, setServiceCard] = useState<{ issuedAt: string; active: boolean } | null>(null);
  const [profile, setProfile] = useState<Record<string, string | null> | null>(null);
  const [phone, setPhone] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [workLocation, setWorkLocation] = useState('');
  const [contractType, setContractType] = useState('');
  const [contractEndDate, setContractEndDate] = useState('');
  const [cardType, setCardType] = useState<'service' | 'press'>('service');
  const [pressApproved, setPressApproved] = useState(false);
  const [issuedAt, setIssuedAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useRhNotice('auto');

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (!next) return;
    setMessage('');
    try {
      const response = await fetchRedaction(`/api/redaction/rh/fiche/${personId}`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Lecture impossible.');
      const nextProfile = data.profile ?? {};
      setProfile(nextProfile);
      setServiceCard(data.serviceCard ?? null);
      setPhone(nextProfile.phone ?? '');
      setBirthDate(nextProfile.birthDate ?? '');
      setWorkLocation(nextProfile.workLocation ?? '');
      setContractType(nextProfile.contractType ?? '');
      setContractEndDate(nextProfile.contractEndDate ?? '');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Lecture impossible.');
    }
  }

  async function savePhone() {
    setBusy(true);
    setMessage('');
    try {
      const res = await fetchRedaction(`/api/redaction/rh/fiche/${personId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'phone', phone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Mise à jour du téléphone impossible.');
      const savedPhone = typeof data.phone === 'string' ? data.phone : phone;
      setPhone(savedPhone);
      setProfile((cur) => (cur ? { ...cur, phone: savedPhone } : { phone: savedPhone }));
      setMessage(savedPhone ? `Numéro WhatsApp / téléphone enregistré : ${savedPhone}` : 'Numéro effacé.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Mise à jour impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const res = await fetchRedaction(`/api/redaction/rh/fiche/${personId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ birthDate, workLocation, contractType, contractEndDate, phone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Enregistrement impossible.');
      if (data.profile?.phone !== undefined) {
        setPhone(data.profile.phone ?? '');
        setProfile((cur) => (cur ? { ...cur, phone: data.profile.phone ?? '' } : cur));
      }
      setMessage(`Fiche admin enregistrée · Matricule ${data.profile.employeeNumber}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function issueCard() {
    setBusy(true);
    setMessage('');
    try {
      const res = await fetchRedaction(`/api/redaction/rh/cartes/${personId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ issuedAt, expiresAt, cardType, pressApproved: cardType === 'press' ? pressApproved : undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Émission impossible.');
      setServiceCard({ issuedAt, active: true });
      setPressApproved(false);
      setMessage('Carte émise. Le collaborateur sera notifié.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Émission impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.set('seal', file);
    setBusy(true);
    setMessage('');
    try {
      const res = await fetchRedaction('/api/redaction/rh/sceau', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload impossible.');
      setMessage('Sceau RH enregistré.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Upload impossible.');
    } finally {
      setBusy(false);
      event.target.value = '';
    }
  }

  return (
    <div className="mt-3 border-t border-border pt-3">
      <button type="button" onClick={() => void toggle()} className="text-sm font-semibold text-primary underline">
        {open ? 'Fermer la fiche admin' : 'Compléter la fiche RH'}
      </button>
      {open && (
        <form onSubmit={save} className="mt-3 grid gap-3 rounded-xl bg-muted/40 p-3 sm:grid-cols-2">
          <p className="text-xs font-bold sm:col-span-2">Informations administratives · {personName}</p>
          {profile && (
            <div className="grid gap-2 rounded-lg border border-border p-3 text-xs sm:col-span-2 sm:grid-cols-2">
              {([
                ['Téléphone', profile.phone],
                ['E-mail professionnel', profile.workEmail],
                ['Adresse', profile.address],
                ['Pays', profile.country],
                ['Province', profile.province],
                ['Ville', profile.city],
                ['Contact d’urgence', profile.emergencyContact],
                ['Spécialité', profile.specialty],
                ['Langues', profile.languages],
                ['Signature', profile.signature],
                ['Arrivée', profile.startDate],
              ] as const).map(([label, value]) => (
                <div key={label}>
                  <p className="font-semibold text-muted-foreground">{label}</p>
                  <p>{value || '—'}</p>
                </div>
              ))}
              {profile.photo && <img src={String(profile.photo)} alt="Photo du collaborateur" className="h-20 w-20 rounded-lg object-cover" />}
            </div>
          )}

          <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-background/60 p-3 sm:col-span-2">
            <label className="min-w-[14rem] flex-1 text-xs">
              <span className="font-semibold">Téléphone WhatsApp (format international +243…)</span>
              <input
                type="tel"
                maxLength={40}
                value={phone}
                placeholder="+243 991 850 610"
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
              <span className="mt-1 block text-[11px] text-muted-foreground">
                Les numéros locaux commençant par 0 (ex. 099…) sont convertis en +243… automatiquement.
              </span>
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() => void savePhone()}
              className="rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"
            >
              Enregistrer le téléphone
            </button>
          </div>

          <label className="text-xs">
            Date de naissance
            <input type="date" required value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs">
            Lieu d’affectation
            <input required maxLength={180} value={workLocation} onChange={(e) => setWorkLocation(e.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs">
            Type de contrat
            <input required maxLength={100} value={contractType} onChange={(e) => setContractType(e.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs">
            Fin de contrat (facultatif)
            <input type="date" value={contractEndDate} onChange={(e) => setContractEndDate(e.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <button disabled={busy} className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            {busy ? 'Enregistrement…' : 'Enregistrer · générer le matricule'}
          </button>

          <div className="grid gap-2 rounded-lg border border-border p-3 sm:col-span-2 sm:grid-cols-3">
            <p className="text-xs font-bold sm:col-span-3">Carte de service (recto-verso)</p>
            {serviceCard && (
              <p className="rounded-lg bg-emerald-500/10 p-2 text-xs font-semibold text-emerald-700 sm:col-span-3">
                Carte déjà émise le {serviceCard.issuedAt} · {serviceCard.active ? 'active' : 'expirée ou révoquée'}
              </p>
            )}
            {serviceCard?.active && (
              <a href={`/rh/equipe/${personId}/carte`} className="text-xs font-semibold text-primary underline sm:col-span-3">
                Voir, télécharger ou imprimer la carte active
              </a>
            )}
            <label className="text-xs">
              Type de carte
              <select
                value={cardType}
                onChange={(e) => {
                  setCardType(e.target.value as 'service' | 'press');
                  setPressApproved(false);
                }}
                className="mt-1 block w-full rounded-md border border-border bg-background p-2 text-sm"
              >
                <option value="service">Carte de service</option>
                <option value="press">Carte de presse · journalistes</option>
              </select>
            </label>
            <label className="text-xs">
              Date d’émission
              <input type="date" value={issuedAt} onChange={(e) => setIssuedAt(e.target.value)} className="mt-1 block w-full rounded-md border border-border bg-background p-2 text-sm" />
            </label>
            <label className="text-xs">
              Date d’expiration
              <input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="mt-1 block w-full rounded-md border border-border bg-background p-2 text-sm" />
            </label>
            {cardType === 'press' && (
              <label className="flex items-start gap-2 text-xs sm:col-span-3">
                <input type="checkbox" checked={pressApproved} onChange={(e) => setPressApproved(e.target.checked)} /> Je confirme que le DG a autorisé l’emploi de son image de signature et que la mention « LAISSEZ PASSER » et le texte adressé aux autorités ont été vérifiés et approuvés par l’entreprise.
              </label>
            )}
            <button
              type="button"
              disabled={busy || !issuedAt || !expiresAt || (cardType === 'press' && !pressApproved)}
              onClick={() => void issueCard()}
              className="self-end rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              Émettre / renouveler
            </button>
          </div>
          <label className="text-xs sm:col-span-2">
            Téléverser / remplacer le sceau RH (JPG, PNG ou WebP, 2 Mo max)
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={upload}
              className="mt-1 block w-full rounded-lg border border-border bg-background p-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-primary-foreground"
            />
          </label>
          {message && (
            <p role="status" className="text-xs text-primary sm:col-span-2">
              {message}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
