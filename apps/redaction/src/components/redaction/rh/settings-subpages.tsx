'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  Check,
  Clock,
  Copy,
  DatabaseZap,
  Fingerprint,
  KeyRound,
  Loader2,
  LockKeyhole,
  Plus,
  ScanFace,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useToast } from '@/components/ui/toast';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { arrayBufferToBase64Url } from '@/lib/redaction/webauthn-client';
import type { UserPasskeySummary, UserSecuritySummary } from '@/lib/redaction/rh/user-security-db';

const TIMEZONE_OPTIONS = [
  { value: 'Africa/Kinshasa', label: 'Kinshasa (WAT · UTC+1)' },
  { value: 'Africa/Lubumbashi', label: 'Lubumbashi / Goma / Bukavu (CAT · UTC+2)' },
  { value: 'Africa/Brazzaville', label: 'Brazzaville (WAT · UTC+1)' },
  { value: 'Africa/Kigali', label: 'Kigali (CAT · UTC+2)' },
  { value: 'Africa/Nairobi', label: 'Nairobi (EAT · UTC+3)' },
  { value: 'Europe/Paris', label: 'Paris (CET / CEST)' },
  { value: 'Europe/Brussels', label: 'Bruxelles (CET / CEST)' },
  { value: 'UTC', label: 'Temps universel coordonné (UTC)' },
] as const;

async function postSecurityAction<T = { ok: boolean; security?: UserSecuritySummary }>(
  payload: Record<string, unknown>,
): Promise<T> {
  const res = await fetchRedaction('/api/redaction/rh/mon-espace/parametres/securite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || 'Opération impossible.');
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('wab-lock-config-updated'));
  }
  return data;
}

export function TimezoneSettingsView({ initialTimezone }: { initialTimezone: string }) {
  const [timezone, setTimezone] = useState(initialTimezone);
  const [saving, setSaving] = useState(false);
  const [deviceTz, setDeviceTz] = useState('');
  const [nowPreview, setNowPreview] = useState('');
  const toast = useToast();

  useEffect(() => {
    try {
      setDeviceTz(Intl.DateTimeFormat().resolvedOptions().timeZone || '');
    } catch {
      setDeviceTz('');
    }
  }, []);

  useEffect(() => {
    try {
      setNowPreview(
        new Intl.DateTimeFormat('fr-FR', {
          timeZone: timezone,
          dateStyle: 'full',
          timeStyle: 'medium',
        }).format(new Date()),
      );
    } catch {
      setNowPreview('');
    }
  }, [timezone]);

  async function save(next: string) {
    setTimezone(next);
    setSaving(true);
    try {
      await postSecurityAction({ action: 'timezone', timezone: next });
      toast.success('Fuseau horaire enregistré', next);
    } catch (error) {
      toast.error('Échec de mise à jour', error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <section className="rounded-3xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
            <Clock className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base font-bold">Fuseau horaire d’affichage</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {nowPreview ? `Heure locale calculée : ${nowPreview}` : 'Choisissez votre fuseau horaire.'}
            </p>
            {deviceTz && deviceTz !== timezone && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void save(deviceTz)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/15"
              >
                Utiliser le fuseau de l’appareil ({deviceTz})
              </button>
            )}
          </div>
        </div>

        <ul className="mt-4 divide-y divide-border/70 overflow-hidden rounded-2xl border border-border">
          {TIMEZONE_OPTIONS.map((opt) => {
            const active = timezone === opt.value;
            return (
              <li key={opt.value}>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void save(opt.value)}
                  className="flex min-h-13 w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-muted/50"
                >
                  <div>
                    <p className="text-sm font-semibold text-foreground">{opt.label}</p>
                    <p className="text-[11px] font-mono text-muted-foreground">{opt.value}</p>
                  </div>
                  {active && <Check className="h-4 w-4 shrink-0 text-primary" />}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

export function PurgeCacheView() {
  const router = useRouter();
  const toast = useToast();
  const [cacheNames, setCacheNames] = useState<string[]>([]);
  const [localKeys, setLocalKeys] = useState(0);
  const [purging, setPurging] = useState(false);
  const [doneMessage, setDoneMessage] = useState('');

  async function inspectCache() {
    try {
      if ('caches' in window) {
        setCacheNames(await window.caches.keys());
      }
      let count = 0;
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i) ?? '';
        if (!key.startsWith('theme')) count += 1;
      }
      setLocalKeys(count);
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    void inspectCache();
  }, []);

  async function purgeAll() {
    setPurging(true);
    setDoneMessage('');
    let clearedCaches = 0;
    let clearedStorage = 0;
    try {
      if ('caches' in window) {
        const names = await window.caches.keys();
        for (const name of names) {
          if (await window.caches.delete(name)) clearedCaches += 1;
        }
      }
      const toRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (key && key !== 'theme') toRemove.push(key);
      }
      for (const key of toRemove) {
        localStorage.removeItem(key);
        clearedStorage += 1;
      }
      sessionStorage.clear();

      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => undefined)));
      }
      await inspectCache();
      router.refresh();
      const msg = `${clearedCaches} cache(s) navigateur et ${clearedStorage} entrée(s) locales nettoyées.`;
      setDoneMessage(msg);
      toast.success('Cache purgé', msg);
    } catch (error) {
      toast.error('Nettoyage incomplet', error instanceof Error ? error.message : undefined);
    } finally {
      setPurging(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <section className="rounded-3xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-300">
            <DatabaseZap className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-base font-bold">Cache local &amp; données hors-ligne</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Libère les ressources mises en cache sur cet appareil sans fermer votre session ni supprimer vos données serveur.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-border bg-muted/25 p-3.5">
            <p className="text-[11px] font-semibold text-muted-foreground">Caches PWA / navigateur</p>
            <p className="mt-1 font-display text-xl font-bold tabular-nums">{cacheNames.length}</p>
          </div>
          <div className="rounded-2xl border border-border bg-muted/25 p-3.5">
            <p className="text-[11px] font-semibold text-muted-foreground">Clés locales temporaires</p>
            <p className="mt-1 font-display text-xl font-bold tabular-nums">{localKeys}</p>
          </div>
        </div>

        {doneMessage && (
          <p role="status" className="mt-4 rounded-xl bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            {doneMessage}
          </p>
        )}

        <button
          type="button"
          disabled={purging}
          onClick={() => void purgeAll()}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
        >
          {purging ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          {purging ? 'Nettoyage en cours…' : 'Purger le cache maintenant'}
        </button>
      </section>
    </div>
  );
}

export function PinSettingsView({ initial }: { initial: UserSecuritySummary }) {
  const [summary, setSummary] = useState(initial);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [protectSensitive, setProtectSensitive] = useState(initial.pinProtectSensitive);
  const [disableCurrentPin, setDisableCurrentPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();

  async function savePin(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!/^\d{4,6}$/.test(newPin)) {
      setError('Le code PIN doit contenir entre 4 et 6 chiffres.');
      return;
    }
    if (newPin !== confirmPin) {
      setError('La confirmation du code PIN ne correspond pas.');
      return;
    }
    setBusy(true);
    try {
      const res = await postSecurityAction<{ ok: boolean; security: UserSecuritySummary }>({
        action: 'pin_set',
        ...(summary.pinEnabled ? { currentPin } : {}),
        newPin,
        protectSensitive,
      });
      if (res.security) setSummary(res.security);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      toast.success(summary.pinEnabled ? 'Code PIN mis à jour' : 'Code PIN activé');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Modification impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function removePin(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await postSecurityAction<{ ok: boolean; security: UserSecuritySummary }>({
        action: 'pin_disable',
        currentPin: disableCurrentPin,
      });
      if (res.security) setSummary(res.security);
      setDisableCurrentPin('');
      setProtectSensitive(false);
      toast.success('Code PIN désactivé');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Suppression impossible.');
    } finally {
      setBusy(false);
    }
  }

  const input = 'mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm tracking-widest';

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <section className="rounded-3xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
            <LockKeyhole className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-base font-bold">
              {summary.pinEnabled ? 'Modifier le code PIN' : 'Configurer un code PIN'}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Code rapide de 4 à 6 chiffres (chiffré scrypt côté serveur) pour sécuriser l’accès rapide.
            </p>
          </div>
        </div>

        <form onSubmit={savePin} className="mt-4 grid gap-3">
          {summary.pinEnabled && (
            <label className="text-xs font-semibold">
              Code PIN actuel
              <input
                type="password"
                inputMode="numeric"
                pattern="\d{4,6}"
                maxLength={6}
                required
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                className={input}
              />
            </label>
          )}
          <label className="text-xs font-semibold">
            Nouveau code PIN (4 à 6 chiffres)
            <input
              type="password"
              inputMode="numeric"
              pattern="\d{4,6}"
              maxLength={6}
              required
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
              className={input}
            />
          </label>
          <label className="text-xs font-semibold">
            Confirmer le nouveau code PIN
            <input
              type="password"
              inputMode="numeric"
              pattern="\d{4,6}"
              maxLength={6}
              required
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
              className={input}
            />
          </label>

          <label className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-muted/20 px-3.5 py-2.5 text-xs font-semibold">
            <span>Exiger le PIN pour rémunérations, retraits &amp; documents</span>
            <input
              type="checkbox"
              checked={protectSensitive}
              onChange={(e) => setProtectSensitive(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
          </label>

          {error && <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="mt-1 rounded-2xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
          >
            {busy ? 'Enregistrement…' : summary.pinEnabled ? 'Mettre à jour le code PIN' : 'Activer le code PIN'}
          </button>
        </form>
      </section>

      {summary.pinEnabled && (
        <section className="rounded-3xl border border-rose-500/25 bg-card p-5 shadow-sm">
          <h3 className="text-sm font-bold text-rose-700 dark:text-rose-300">Désactiver le code PIN</h3>
          <form onSubmit={removePin} className="mt-3 flex flex-col gap-3 sm:flex-row">
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              required
              placeholder="PIN actuel"
              value={disableCurrentPin}
              onChange={(e) => setDisableCurrentPin(e.target.value.replace(/\D/g, ''))}
              className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl border border-rose-500/40 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
            >
              Supprimer le PIN
            </button>
          </form>
        </section>
      )}
    </div>
  );
}

export function ChangePasswordPageView() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const router = useRouter();

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/mon-espace/parametres/mot-de-passe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: current, newPassword: next, confirmPassword: confirm }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || 'Modification impossible.');
      toast.success('Mot de passe modifié', 'Utilisez-le lors de votre prochaine connexion.');
      router.push('/mon-rh/parametres');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Modification impossible.');
    } finally {
      setBusy(false);
    }
  }

  const input = 'mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm';

  return (
    <div className="mx-auto max-w-2xl">
      <section className="rounded-3xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
            <KeyRound className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-base font-bold">Changer le mot de passe</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              8 caractères minimum. Le changement s’applique immédiatement à votre compte Wab-infos.
            </p>
          </div>
        </div>

        <form onSubmit={submit} className="mt-4 grid gap-3">
          <label className="text-xs font-semibold">
            Mot de passe actuel
            <input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} className={input} />
          </label>
          <label className="text-xs font-semibold">
            Nouveau mot de passe
            <input type="password" autoComplete="new-password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} className={input} />
          </label>
          <label className="text-xs font-semibold">
            Confirmer le nouveau mot de passe
            <input type="password" autoComplete="new-password" required minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} className={input} />
          </label>
          {error && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="mt-1 rounded-2xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
          >
            {busy ? 'Modification…' : 'Enregistrer le nouveau mot de passe'}
          </button>
        </form>
      </section>
    </div>
  );
}

export function TwoFactorSettingsView({ initial }: { initial: UserSecuritySummary }) {
  const [summary, setSummary] = useState(initial);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(initial.totpQrDataUrl);
  const [secret, setSecret] = useState<string | null>(initial.totpPendingSecret);
  const [code, setCode] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();

  async function startSetup() {
    setBusy(true);
    setError('');
    try {
      const res = await postSecurityAction<{
        ok: boolean;
        secret: string;
        qrDataUrl: string;
        security: UserSecuritySummary;
      }>({ action: 'totp_setup' });
      setSecret(res.secret);
      setQrDataUrl(res.qrDataUrl);
      if (res.security) setSummary(res.security);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Initialisation impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function verifyAndEnable(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await postSecurityAction<{
        ok: boolean;
        recoveryCodes: string[];
        security: UserSecuritySummary;
      }>({ action: 'totp_enable', code });
      setRecoveryCodes(res.recoveryCodes ?? []);
      if (res.security) setSummary(res.security);
      setCode('');
      setQrDataUrl(null);
      setSecret(null);
      toast.success('2FA activée', 'Conservez précieusement vos codes de secours.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Code invalide.');
    } finally {
      setBusy(false);
    }
  }

  async function disable2fa(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await postSecurityAction<{ ok: boolean; security: UserSecuritySummary }>({
        action: 'totp_disable',
        code: disableCode,
      });
      if (res.security) setSummary(res.security);
      setDisableCode('');
      setRecoveryCodes([]);
      toast.success('2FA désactivée');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Code invalide.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <section className="rounded-3xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-base font-bold">Authentification à deux facteurs (2FA · TOTP)</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Compatible avec Google Authenticator, Microsoft Authenticator, Authy ou 1Password.
            </p>
          </div>
        </div>

        {summary.totpEnabled ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              Double authentification active · {summary.recoveryCodesRemaining} code(s) de secours restant(s).
            </div>

            {recoveryCodes.length > 0 && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
                <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
                  Codes de secours (affichés une seule fois) :
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-xs">
                  {recoveryCodes.map((rc) => (
                    <span key={rc} className="rounded-lg bg-background px-2.5 py-1 text-center font-bold">
                      {rc}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={disable2fa} className="space-y-2 border-t border-border/70 pt-4">
              <label className="block text-xs font-semibold">
                Saisissez un code à 6 chiffres ou un code de secours pour désactiver la 2FA
                <input
                  type="text"
                  required
                  value={disableCode}
                  onChange={(e) => setDisableCode(e.target.value)}
                  placeholder="123456 ou A1B2-C3D4"
                  className="mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2.5 font-mono text-sm"
                />
              </label>
              {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl border border-rose-500/40 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
              >
                Désactiver la 2FA
              </button>
            </form>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {!secret ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void startSetup()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Générer une clé 2FA (QR Code)
              </button>
            ) : (
              <div className="space-y-4">
                {qrDataUrl && (
                  <div className="flex flex-col items-center rounded-2xl border border-border bg-white p-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={qrDataUrl} alt="QR Code 2FA" className="h-44 w-44" />
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-muted-foreground">Clé manuelle</p>
                    <p className="truncate font-mono text-xs font-bold">{secret}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(secret);
                      toast.success('Clé copiée');
                    }}
                    className="rounded-lg border border-border bg-background p-2 hover:bg-muted"
                    aria-label="Copier la clé 2FA"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>

                <form onSubmit={verifyAndEnable} className="space-y-3">
                  <label className="block text-xs font-semibold">
                    Code de vérification à 6 chiffres
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                      placeholder="000000"
                      className="mt-1 block w-full rounded-xl border border-border bg-background px-3 py-2.5 text-center font-mono text-base tracking-[0.35em]"
                    />
                  </label>
                  {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-2xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
                  >
                    {busy ? 'Vérification…' : 'Activer la double authentification'}
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export function PasskeysSettingsView({ initial }: { initial: UserSecuritySummary }) {
  const [passkeys, setPasskeys] = useState<UserPasskeySummary[]>(initial.passkeys);
  const [label, setLabel] = useState('');
  const [supported, setSupported] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();

  useEffect(() => {
    setSupported(typeof window !== 'undefined' && 'PublicKeyCredential' in window && Boolean(navigator.credentials?.create));
  }, []);

  async function addPasskey(event: FormEvent) {
    event.preventDefault();
    if (!supported) {
      setError('Ce navigateur ne prend pas en charge WebAuthn / Passkeys.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const challengeRes = await postSecurityAction<{
        ok: boolean;
        challenge: string;
        userId: string;
        userName: string;
      }>({ action: 'passkey_challenge' });

      const challengeBytes = Uint8Array.from(atob(challengeRes.challenge.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
      const userIdBytes = new TextEncoder().encode(challengeRes.userId);

      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge: challengeBytes,
          rp: { name: 'Wab-infos RH' },
          user: {
            id: userIdBytes,
            name: challengeRes.userName,
            displayName: challengeRes.userName,
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 },
          ],
          authenticatorSelection: {
            residentKey: 'preferred',
            userVerification: 'preferred',
          },
          timeout: 60_000,
        },
      })) as PublicKeyCredential | null;

      if (!cred) throw new Error('Enregistrement annulé.');
      const response = cred.response as AuthenticatorAttestationResponse;
      const transports = typeof response.getTransports === 'function' ? response.getTransports() : [];
      const spkiBuffer = typeof response.getPublicKey === 'function' ? response.getPublicKey() : null;
      const spkiAlg =
        typeof response.getPublicKeyAlgorithm === 'function' ? response.getPublicKeyAlgorithm() : -7;
      const encodedPublicKey = spkiBuffer
        ? JSON.stringify({ spki: arrayBufferToBase64Url(spkiBuffer), alg: spkiAlg })
        : undefined;

      const regRes = await postSecurityAction<{ ok: boolean; security: UserSecuritySummary }>({
        action: 'passkey_register',
        challenge: challengeRes.challenge,
        credentialId: cred.id,
        publicKey: encodedPublicKey,
        transports,
        label: label.trim() || 'Appareil actuel',
        deviceInfo: navigator.platform || 'Navigateur',
      });
      if (regRes.security) setPasskeys(regRes.security.passkeys);
      setLabel('');
      toast.success('Passkey enregistrée');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enregistrement Passkey annulé ou impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function removePasskey(id: string) {
    setBusy(true);
    try {
      const res = await postSecurityAction<{ ok: boolean; security: UserSecuritySummary }>({
        action: 'passkey_delete',
        id,
      });
      if (res.security) setPasskeys(res.security.passkeys);
      toast.success('Passkey supprimée');
    } catch (cause) {
      toast.error('Suppression impossible', cause instanceof Error ? cause.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <section className="rounded-3xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
            <Smartphone className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-base font-bold">Passkeys (WebAuthn)</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Clés cryptographiques liées à votre appareil ou gestionnaire de clés.
            </p>
          </div>
        </div>

        <form onSubmit={addPasskey} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Nom de la clé (ex. Téléphone pro, Chrome)"
            className="flex-1 rounded-xl border border-border bg-background px-3 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={busy || !supported}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Ajouter une Passkey
          </button>
        </form>

        {!supported && (
          <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">
            WebAuthn nécessite un navigateur compatible en HTTPS ou localhost.
          </p>
        )}
        {error && <p role="alert" className="mt-3 text-xs text-rose-600">{error}</p>}

        <div className="mt-5 space-y-2">
          {passkeys.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              Aucune Passkey enregistrée pour ce compte.
            </p>
          ) : (
            passkeys.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-muted/20 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{item.label}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {item.deviceInfo || 'Appareil'} · ajoutée le {new Date(item.createdAt).toLocaleDateString('fr-FR')}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void removePasskey(item.id)}
                  aria-label={`Supprimer ${item.label}`}
                  className="rounded-lg border border-border p-2 text-rose-600 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

export function BiometricSettingsView({ initial }: { initial: UserSecuritySummary }) {
  const [fingerprint, setFingerprint] = useState(initial.biometricFingerprint);
  const [faceId, setFaceId] = useState(initial.biometricFaceId);
  const [protectSensitive, setProtectSensitive] = useState(initial.biometricProtectSensitive);
  const [platformCapable, setPlatformCapable] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  useEffect(() => {
    const bridge = (window as unknown as { AndroidBridge?: { biometricAvailable?: () => boolean } }).AndroidBridge;
    let hasBridge = false;
    try {
      hasBridge = Boolean(bridge?.biometricAvailable?.());
    } catch {
      hasBridge = false;
    }
    if (hasBridge) {
      setPlatformCapable(true);
      return;
    }
    if (typeof PublicKeyCredential !== 'undefined' && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) {
      void PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
        .then((ok) => setPlatformCapable(ok))
        .catch(() => setPlatformCapable(false));
    } else {
      setPlatformCapable(false);
    }
  }, []);

  async function save(next: { fingerprint: boolean; faceId: boolean; protectSensitive: boolean }) {
    setFingerprint(next.fingerprint);
    setFaceId(next.faceId);
    setProtectSensitive(next.protectSensitive);
    setSaving(true);
    try {
      await postSecurityAction({ action: 'biometric_update', ...next });
      toast.success('Préférences biométriques enregistrées');
    } catch (error) {
      toast.error('Enregistrement impossible', error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <section className="rounded-3xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
            <Fingerprint className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-base font-bold">Authentification biométrique</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {platformCapable === null
                ? 'Vérification des capteurs de l’appareil…'
                : platformCapable
                  ? 'Capteur biométrique détecté sur cet appareil.'
                  : 'Aucun capteur natif détecté dans cette session navigateur (actif sur APK / appareil compatible).'}
            </p>
          </div>
        </div>

        <ul className="mt-4 divide-y divide-border/70 overflow-hidden rounded-2xl border border-border">
          <li>
            <label className="flex min-h-16 cursor-pointer items-center justify-between gap-4 px-4 py-3">
              <span className="flex items-center gap-3">
                <Fingerprint className="h-5 w-5 text-primary" />
                <span>
                  <span className="block text-sm font-semibold">Empreinte digitale (Fingerprint)</span>
                  <span className="block text-xs text-muted-foreground">Déverrouillage et validation par empreinte</span>
                </span>
              </span>
              <input
                type="checkbox"
                disabled={saving}
                checked={fingerprint}
                onChange={(e) => void save({ fingerprint: e.target.checked, faceId, protectSensitive })}
                className="h-5 w-5 accent-primary"
              />
            </label>
          </li>
          <li>
            <label className="flex min-h-16 cursor-pointer items-center justify-between gap-4 px-4 py-3">
              <span className="flex items-center gap-3">
                <ScanFace className="h-5 w-5 text-primary" />
                <span>
                  <span className="block text-sm font-semibold">Reconnaissance faciale (Face ID)</span>
                  <span className="block text-xs text-muted-foreground">Validation biométrique par reconnaissance faciale</span>
                </span>
              </span>
              <input
                type="checkbox"
                disabled={saving}
                checked={faceId}
                onChange={(e) => void save({ fingerprint, faceId: e.target.checked, protectSensitive })}
                className="h-5 w-5 accent-primary"
              />
            </label>
          </li>
          <li>
            <label className="flex min-h-16 cursor-pointer items-center justify-between gap-4 px-4 py-3">
              <span className="flex items-center gap-3">
                <LockKeyhole className="h-5 w-5 text-muted-foreground" />
                <span>
                  <span className="block text-sm font-semibold">Protéger paiements et documents</span>
                  <span className="block text-xs text-muted-foreground">Exiger l’empreinte / Face ID pour ouvrir soldes, retraits et reçus</span>
                </span>
              </span>
              <input
                type="checkbox"
                disabled={saving}
                checked={protectSensitive}
                onChange={(e) => void save({ fingerprint, faceId, protectSensitive: e.target.checked })}
                className="h-5 w-5 accent-primary"
              />
            </label>
          </li>
        </ul>
      </section>
    </div>
  );
}
