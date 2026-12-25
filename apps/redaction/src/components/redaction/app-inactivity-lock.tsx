'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Delete, Fingerprint, Loader2, Lock, LogOut, ScanFace, ShieldCheck } from 'lucide-react';
import { SiteLogo } from '@/components/brand/site-logo';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { performPasskeyAssertion } from '@/lib/redaction/webauthn-client';

const INACTIVITY_TIMEOUT_MS = 3 * 60 * 1000;
const LAST_ACTIVE_KEY = 'wab_app_last_active_at';
const LOCKED_KEY = 'wab_app_locked';

interface LockStatusResponse {
  lockEnabled: boolean;
  pinEnabled: boolean;
  pinLength: number | null;
  biometricEnabled: boolean;
  biometricFingerprint: boolean;
  biometricFaceId: boolean;
  sessionIssuedAt?: number | null;
  passkeyCredentials?: Array<{ credentialId: string; transports: string[] }>;
  challenge?: string | null;
}

type AndroidBiometricWindow = Window & {
  AndroidBridge?: {
    authenticateBiometric?: (title: string, subtitle: string) => boolean;
  };
  __wabBiometricResult?: (ok: boolean, message?: string) => void;
};

export function resetInactivityLockOnLogin(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LOCKED_KEY);
    window.localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
  } catch {
    // ignore storage restrictions
  }
}

export function AppInactivityLock() {
  const [config, setConfig] = useState<LockStatusResponse | null>(null);
  const [locked, setLocked] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lastWriteRef = useRef(0);

  const loadConfig = useCallback(async (): Promise<LockStatusResponse | null> => {
    try {
      const res = await fetchRedaction('/api/redaction/auth/lock-status', {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (!res.ok) return null;
      const data = (await res.json()) as LockStatusResponse;
      setConfig(data);
      return data;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    void loadConfig().then((data) => {
      if (!active || !data?.lockEnabled) return;
      try {
        const now = Date.now();
        const issuedAt = typeof data.sessionIssuedAt === 'number' ? data.sessionIssuedAt : null;
        const rawLast = Number(window.localStorage.getItem(LAST_ACTIVE_KEY) || '0');
        const storedLocked = window.localStorage.getItem(LOCKED_KEY) === '1';

        // Si l'utilisateur vient de se connecter (session récente < 3 min ou plus récente que la dernière activité),
        // on réinitialise le compteur d'inactivité sans afficher le verrouillage.
        if (
          (issuedAt && now - issuedAt < INACTIVITY_TIMEOUT_MS) ||
          (issuedAt && rawLast > 0 && rawLast < issuedAt)
        ) {
          window.localStorage.removeItem(LOCKED_KEY);
          window.localStorage.setItem(LAST_ACTIVE_KEY, String(now));
          setLocked(false);
          return;
        }

        const elapsed = rawLast > 0 ? now - rawLast : 0;
        if (storedLocked || (rawLast > 0 && elapsed >= INACTIVITY_TIMEOUT_MS)) {
          window.localStorage.setItem(LOCKED_KEY, '1');
          setLocked(true);
        } else {
          window.localStorage.setItem(LAST_ACTIVE_KEY, String(now));
        }
      } catch {
        // ignore storage restrictions
      }
    });
    const onRefresh = () => {
      void loadConfig();
    };
    window.addEventListener('wab-lock-config-updated', onRefresh);
    return () => {
      active = false;
      window.removeEventListener('wab-lock-config-updated', onRefresh);
    };
  }, [loadConfig]);

  useEffect(() => {
    if (!config?.lockEnabled) return;

    const markActive = () => {
      if (locked) return;
      const now = Date.now();
      if (now - lastWriteRef.current < 8_000) return;
      lastWriteRef.current = now;
      try {
        window.localStorage.setItem(LAST_ACTIVE_KEY, String(now));
      } catch {
        // ignore
      }
    };

    const checkInactivity = () => {
      if (locked) return;
      try {
        const rawLast = Number(window.localStorage.getItem(LAST_ACTIVE_KEY) || '0');
        if (rawLast > 0 && Date.now() - rawLast >= INACTIVITY_TIMEOUT_MS) {
          window.localStorage.setItem(LOCKED_KEY, '1');
          setLocked(true);
          setPin('');
          setError('');
        }
      } catch {
        // ignore
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkInactivity();
      }
    };

    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));
    document.addEventListener('visibilitychange', onVisibilityChange);
    const interval = window.setInterval(checkInactivity, 10_000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActive));
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(interval);
    };
  }, [config?.lockEnabled, locked]);

  function finishUnlock(unlockedPinLength?: number) {
    if (unlockedPinLength && config && !config.pinLength) {
      setConfig((prev) => (prev ? { ...prev, pinLength: unlockedPinLength } : prev));
    }
    setLocked(false);
    setPin('');
    setError('');
    lastWriteRef.current = Date.now();
    try {
      window.localStorage.removeItem(LOCKED_KEY);
      window.localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
    } catch {
      // ignore
    }
  }

  async function submitPin(candidatePin: string) {
    if (!/^\d{4,6}$/.test(candidatePin) || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetchRedaction('/api/redaction/auth/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ mode: 'pin', pin: candidatePin }),
      });
      const data = (await res.json().catch(() => ({}))) as { unlocked?: boolean; error?: string };
      if (!res.ok || !data.unlocked) {
        setError(data.error || 'Code PIN incorrect.');
        setPin('');
        return;
      }
      finishUnlock(candidatePin.length);
    } catch {
      setError('Impossible de vérifier le code PIN.');
    } finally {
      setBusy(false);
    }
  }

  async function triggerBiometricUnlock() {
    if (busy || !config?.biometricEnabled) return;
    setError('');
    setBusy(true);

    const w = window as AndroidBiometricWindow;
    if (w.AndroidBridge?.authenticateBiometric) {
      w.__wabBiometricResult = (ok: boolean, message?: string) => {
        w.__wabBiometricResult = undefined;
        if (!ok) {
          setBusy(false);
          setError(message || 'Authentification biométrique annulée.');
          return;
        }
        void fetchRedaction('/api/redaction/auth/unlock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ mode: 'native_biometric' }),
        })
          .then(async (res) => {
            const d = (await res.json().catch(() => ({}))) as { unlocked?: boolean; error?: string };
            if (!res.ok || !d.unlocked) {
              setError(d.error || 'Déverrouillage biométrique refusé.');
            } else {
              finishUnlock();
            }
          })
          .catch(() => setError('Erreur réseau lors du déverrouillage.'))
          .finally(() => setBusy(false));
      };
      try {
        const started = w.AndroidBridge.authenticateBiometric(
          'Déverrouiller WAB Rédaction',
          'Utilisez votre empreinte digitale ou Face ID pour reprendre la session.',
        );
        if (!started) {
          w.__wabBiometricResult = undefined;
          setBusy(false);
          setError('Biométrie matérielle indisponible. Utilisez votre code PIN.');
        }
        return;
      } catch {
        w.__wabBiometricResult = undefined;
      }
    }

    try {
      const fresh = await loadConfig();
      const challenge = fresh?.challenge;
      const creds = fresh?.passkeyCredentials ?? [];
      if (!challenge || creds.length === 0) {
        throw new Error(
          config.pinEnabled
            ? 'Aucune Passkey liée à ce navigateur. Déverrouillez avec votre code PIN ou ajoutez une Passkey dans Paramètres.'
            : 'Ajoutez une Passkey dans Paramètres > Passkeys pour déverrouiller par biométrie sur ce navigateur.',
        );
      }
      const assertion = await performPasskeyAssertion({
        challenge,
        allowCredentials: creds,
      });
      const res = await fetchRedaction('/api/redaction/auth/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          mode: 'passkey',
          challenge,
          ...assertion,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { unlocked?: boolean; error?: string };
      if (!res.ok || !data.unlocked) {
        throw new Error(data.error || 'Vérification biométrique refusée.');
      }
      finishUnlock();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec du déverrouillage biométrique.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    try {
      window.localStorage.removeItem(LOCKED_KEY);
      window.localStorage.removeItem(LAST_ACTIVE_KEY);
      await fetchRedaction('/api/redaction/auth/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      // ignore
    } finally {
      window.location.assign('/login');
    }
  }

  if (!config?.lockEnabled || !locked) return null;

  const configuredPinLength = config.pinLength;
  const maxPinDigits = configuredPinLength ?? 6;
  const displayedDots = configuredPinLength ?? Math.max(4, pin.length);

  const biometricLabel =
    config.biometricFaceId && config.biometricFingerprint
      ? 'Empreinte ou Face ID'
      : config.biometricFaceId
        ? 'Face ID'
        : 'Empreinte digitale';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Écran de verrouillage"
      className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-background/95 px-5 py-8 backdrop-blur-xl"
    >
      <div className="w-full max-w-sm rounded-3xl border border-border/80 bg-card p-6 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <SiteLogo className="h-9" />
          <div className="mt-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Lock className="h-6 w-6" aria-hidden />
          </div>
          <h2 className="mt-3 text-lg font-bold text-foreground">Application verrouillée</h2>
        </div>

        {error ? (
          <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-center text-xs font-medium text-destructive">
            {error}
          </div>
        ) : null}

        {config.pinEnabled ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitPin(pin);
            }}
            className="mt-5 space-y-4"
          >
            <div className="flex items-center justify-center gap-3" aria-label="Saisie code PIN">
              {Array.from({ length: displayedDots }).map((_, idx) => (
                <span
                  key={idx}
                  className={`h-3.5 w-3.5 rounded-full border transition-all ${
                    idx < pin.length
                      ? 'scale-110 border-primary bg-primary'
                      : 'border-border bg-muted'
                  }`}
                />
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setError('');
                    const next = pin.length < maxPinDigits ? `${pin}${digit}` : pin;
                    setPin(next);
                    if (configuredPinLength && next.length === configuredPinLength) {
                      void submitPin(next);
                    }
                  }}
                  className="flex h-12 items-center justify-center rounded-2xl border border-border/70 bg-muted/35 text-lg font-bold text-foreground transition hover:bg-muted active:scale-95 disabled:opacity-50"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                disabled={busy || pin.length === 0}
                onClick={() => setPin('')}
                className="flex h-12 items-center justify-center rounded-2xl border border-border/60 bg-background text-xs font-semibold text-muted-foreground transition hover:bg-muted disabled:opacity-40"
              >
                Effacer
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setError('');
                  const next = pin.length < maxPinDigits ? `${pin}0` : pin;
                  setPin(next);
                  if (configuredPinLength && next.length === configuredPinLength) {
                    void submitPin(next);
                  }
                }}
                className="flex h-12 items-center justify-center rounded-2xl border border-border/70 bg-muted/35 text-lg font-bold text-foreground transition hover:bg-muted active:scale-95 disabled:opacity-50"
              >
                0
              </button>
              <button
                type="button"
                disabled={busy || pin.length === 0}
                onClick={() => setPin((cur) => cur.slice(0, -1))}
                aria-label="Effacer un chiffre"
                className="flex h-12 items-center justify-center rounded-2xl border border-border/60 bg-background text-muted-foreground transition hover:bg-muted disabled:opacity-40"
              >
                <Delete className="h-4 w-4" />
              </button>
            </div>

            <button
              type="submit"
              disabled={busy || pin.length < (configuredPinLength ?? 4)}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:opacity-55"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              Déverrouiller (PIN)
            </button>
          </form>
        ) : null}

        {config.biometricEnabled ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void triggerBiometricUnlock()}
            className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-primary/30 bg-primary/8 text-sm font-semibold text-primary transition hover:bg-primary/15 disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : config.biometricFaceId && !config.biometricFingerprint ? (
              <ScanFace className="h-4 w-4" />
            ) : (
              <Fingerprint className="h-4 w-4" />
            )}
            Déverrouiller via {biometricLabel}
          </button>
        ) : null}

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleLogout()}
          className="mt-4 flex w-full items-center justify-center gap-1.5 py-1 text-xs font-medium text-muted-foreground transition hover:text-destructive"
        >
          <LogOut className="h-3.5 w-3.5" />
          Fermer la session
        </button>
      </div>
    </div>
  );
}
