'use client';

import { fetchRedaction } from '@/lib/redaction/public-path';
import { resetInactivityLockOnLogin } from '@/components/redaction/app-inactivity-lock';
import { getInstalledAppVersion } from '@wab-infos/shared/capacitor-app-update';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  Mail,
  MessageCircle,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { SiteLogo } from '@/components/brand/site-logo';
import { PwaInstallBanner } from '@/components/pwa/pwa-install-banner';
import { FlaticonWhatsAppIcon } from '@/components/ui/flaticon-social';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { isGoogleAuthEnabled } from '@/lib/redaction/config';

type AndroidGoogleBridge = {
  signInWithGoogle: (remember: boolean) => void;
};

type GoogleCodeClient = {
  requestCode: () => void;
};

type GoogleCodeClientError = {
  type?: 'popup_failed_to_open' | 'popup_closed' | 'unknown';
  message?: string;
};

type GoogleIdentityWindow = Window & {
  AndroidBridge?: AndroidGoogleBridge;
  google?: {
    accounts?: {
      oauth2?: {
        initCodeClient: (opts: {
          client_id: string;
          scope: string;
          ux_mode: 'popup';
          callback: (res: { code?: string; error?: string; error_description?: string }) => void;
          error_callback?: (err: GoogleCodeClientError) => void;
        }) => GoogleCodeClient;
      };
    };
  };
};

const GOOGLE_IDENTITY_SCRIPT = 'https://accounts.google.com/gsi/client';

const LOGIN_HERO = 'bg-gradient-to-br from-[#c41e3a] via-[#7f1d3a] to-[#1d3557]';
const LOGIN_PATTERN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'%3E%3Ccircle cx='1.5' cy='1.5' r='1.5' fill='%23ffffff'/%3E%3C/svg%3E\")";

let googleScriptPromise: Promise<void> | null = null;
let googleClientIdCache: string | null = null;
let googlePrefetchPromise: Promise<string> | null = null;

function googleOauth2() {
  return (window as GoogleIdentityWindow).google?.accounts?.oauth2;
}

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (googleOauth2()) return Promise.resolve();
  if (googleScriptPromise) return googleScriptPromise;
  googleScriptPromise = new Promise<void>((resolve, reject) => {
    const fail = () => {
      googleScriptPromise = null;
      reject(new Error('Script Google indisponible'));
    };
    const finish = () => {
      if (googleOauth2()) resolve();
      else fail();
    };
    const existing = document.querySelector(`script[src="${GOOGLE_IDENTITY_SCRIPT}"]`);
    if (existing) {
      if (googleOauth2()) {
        resolve();
        return;
      }
      existing.addEventListener('load', finish);
      existing.addEventListener('error', fail);
      return;
    }
    const script = document.createElement('script');
    script.src = GOOGLE_IDENTITY_SCRIPT;
    script.async = true;
    script.onload = finish;
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return googleScriptPromise;
}

function prefetchGoogleLogin(): Promise<string> {
  if (googleClientIdCache && googleOauth2()) return Promise.resolve(googleClientIdCache);
  if (googlePrefetchPromise) return googlePrefetchPromise;
  googlePrefetchPromise = (async () => {
    await loadGoogleIdentityScript();
    if (!googleClientIdCache) {
      const configRes = await fetchRedaction('/api/redaction/auth/google/native-config', {
        cache: 'no-store',
      });
      const config = (await configRes.json()) as { serverClientId?: string; error?: string };
      if (!configRes.ok || !config.serverClientId) {
        throw new Error(config.error || 'Google OAuth non configuré');
      }
      googleClientIdCache = config.serverClientId;
    }
    return googleClientIdCache;
  })().finally(() => {
    googlePrefetchPromise = null;
  });
  return googlePrefetchPromise;
}

function storeGoogleRemember(remember: boolean): void {
  try {
    window.sessionStorage.setItem('redaction_google_remember', remember ? '1' : '0');
  } catch {
    return;
  }
}

function googlePopupErrorMessage(err: GoogleCodeClientError): string {
  if (err.type === 'popup_failed_to_open') {
    return 'Autorisez les fenêtres pop-up pour vous connecter avec Google.';
  }
  if (err.type === 'popup_closed') {
    return 'Connexion Google annulée';
  }
  return err.message || 'Connexion Google impossible';
}

function GoogleGlyph({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function RedactionLoginForm() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [authMode, setAuthMode] = useState<'email' | 'whatsapp' | 'forgot'>('email');
  const [waPhone, setWaPhone] = useState('');
  const [waStep, setWaStep] = useState<'phone' | 'code'>('phone');
  const [waCode, setWaCode] = useState('');
  const [waMaskedPhone, setWaMaskedPhone] = useState('');
  const [waNotice, setWaNotice] = useState('');
  const [waCooldown, setWaCooldown] = useState(0);
  const [waLoading, setWaLoading] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotStep, setForgotStep] = useState<'email' | 'code'>('email');
  const [forgotCode, setForgotCode] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [appVersion, setAppVersion] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [twoFactorChallenge, setTwoFactorChallenge] = useState('');
  const [twoFactorEmail, setTwoFactorEmail] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [twoFactorLoading, setTwoFactorLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const googleEnabled = isGoogleAuthEnabled();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get('error');
    if (oauthError) {
      setError(
        oauthError.includes('Grant')
          ? 'Session Google expirée ou bloquée. Réessayez (fenêtre privée / cookies autorisés).'
          : oauthError
      );
      window.history.replaceState({}, '', '/login');
    }
  }, []);

  useEffect(() => {
    resetInactivityLockOnLogin();
    let cancelled = false;
    fetchRedaction('/api/redaction/auth/me', { credentials: 'same-origin' })
      .then((res) => {
        if (!cancelled && res.ok) window.location.assign('/');
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setCheckingSession(false);
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const installed = await getInstalledAppVersion();
      if (active && installed?.versionName) {
        setAppVersion(installed.versionName);
        return;
      }
      try {
        const res = await fetchRedaction('/api/redaction/apk-version', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { versionName?: string };
        if (active && data?.versionName) setAppVersion(data.versionName);
      } catch {
        return;
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!googleEnabled) return;
    void prefetchGoogleLogin().catch(() => undefined);
  }, [googleEnabled]);

  useEffect(() => {
    if (waCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setWaCooldown((current) => (current > 1 ? current - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [waCooldown]);

  if (checkingSession) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden />
        <p className="text-sm text-muted-foreground">Chargement de l&apos;espace rédaction…</p>
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await fetchRedaction('/api/redaction/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password, remember }),
        credentials: 'same-origin',
      });

      let data: { error?: string; requiresTwoFactor?: boolean; challengeToken?: string; email?: string } = {};
      try {
        data = (await res.json()) as {
          error?: string;
          requiresTwoFactor?: boolean;
          challengeToken?: string;
          email?: string;
        };
      } catch {
        setError('Réponse serveur invalide');
        return;
      }

      if (!res.ok) {
        setError(data.error ?? 'Connexion impossible');
        return;
      }

      if (data.requiresTwoFactor && data.challengeToken) {
        setTwoFactorChallenge(data.challengeToken);
        setTwoFactorEmail(data.email || identifier.trim());
        setTwoFactorCode('');
        return;
      }

      resetInactivityLockOnLogin();
      window.location.assign('/');
      router.refresh();
    } catch {
      setError('Erreur réseau');
    } finally {
      setLoading(false);
    }
  }

  async function handleTwoFactorSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!twoFactorChallenge || !twoFactorCode.trim()) return;
    setError('');
    setTwoFactorLoading(true);
    try {
      const res = await fetchRedaction('/api/redaction/auth/login/2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeToken: twoFactorChallenge,
          code: twoFactorCode.trim(),
        }),
        credentials: 'same-origin',
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Code 2FA invalide');
        return;
      }
      resetInactivityLockOnLogin();
      window.location.assign('/');
      router.refresh();
    } catch {
      setError('Erreur réseau');
    } finally {
      setTwoFactorLoading(false);
    }
  }

  async function handleForgotRequest(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setWaNotice('');
    setForgotLoading(true);
    try {
      const res = await fetchRedaction('/api/redaction/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ action: 'request', email: forgotEmail }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) {
        setError(data.error ?? 'Envoi impossible');
        return;
      }
      setForgotStep('code');
      setForgotCode('');
      setWaNotice(data.message ?? 'Si ce compte existe, un code à 6 chiffres a été envoyé par e-mail.');
    } catch {
      setError('Erreur réseau lors de la demande');
    } finally {
      setForgotLoading(false);
    }
  }

  async function handleForgotConfirm(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setWaNotice('');
    setForgotLoading(true);
    try {
      const res = await fetchRedaction('/api/redaction/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          action: 'confirm',
          email: forgotEmail,
          code: forgotCode,
          newPassword: forgotNewPassword,
          confirmPassword: forgotConfirmPassword,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Réinitialisation impossible');
        return;
      }
      setIdentifier(forgotEmail.trim());
      setPassword('');
      setForgotStep('email');
      setForgotCode('');
      setForgotNewPassword('');
      setForgotConfirmPassword('');
      setAuthMode('email');
      setWaNotice('Mot de passe mis à jour. Connectez-vous avec votre nouveau mot de passe.');
    } catch {
      setError('Erreur réseau lors de la réinitialisation');
    } finally {
      setForgotLoading(false);
    }
  }

  function handleGoogleLogin() {
    setError('');
    setGoogleLoading(true);
    storeGoogleRemember(remember);

    const nativeBridge = (window as GoogleIdentityWindow).AndroidBridge;
    if (nativeBridge?.signInWithGoogle) {
      nativeBridge.signInWithGoogle(remember);
      return;
    }

    const clientId = googleClientIdCache;
    const oauth2 = googleOauth2();
    if (!clientId || !oauth2) {
      setGoogleLoading(false);
      void prefetchGoogleLogin()
        .then(() => {
          setError('Google est prêt. Cliquez à nouveau sur Continuer avec Google.');
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : 'Connexion Google impossible');
        });
      setError('Préparation de Google… réessayez dans un instant.');
      return;
    }

    const client = oauth2.initCodeClient({
      client_id: clientId,
      scope: 'openid email profile',
      ux_mode: 'popup',
      callback: (res) => {
        void (async () => {
          if (res.error || !res.code) {
            setGoogleLoading(false);
            setError(res.error_description || res.error || 'Connexion Google annulée');
            return;
          }
          setGoogleLoading(true);
          try {
            const complete = await fetchRedaction('/api/redaction/auth/google/code', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify({ code: res.code, remember }),
            });
            const data = (await complete.json()) as { error?: string };
            if (!complete.ok) {
              setGoogleLoading(false);
              setError(data.error ?? 'Connexion Google impossible');
              return;
            }
            window.location.assign('/');
            router.refresh();
          } catch {
            setGoogleLoading(false);
            setError('Erreur réseau pendant la connexion Google');
          }
        })();
      },
      error_callback: (err) => {
        setGoogleLoading(false);
        setError(googlePopupErrorMessage(err));
      },
    });
    client.requestCode();
  }

  async function requestWhatsAppCode(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setError('');
    setWaNotice('');
    setWaLoading(true);
    try {
      const res = await fetchRedaction('/api/redaction/auth/whatsapp/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ phone: waPhone }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        maskedPhone?: string;
      };
      if (!res.ok) {
        setError(data.error ?? 'Envoi du code WhatsApp impossible');
        return;
      }
      setWaMaskedPhone(data.maskedPhone ?? waPhone);
      setWaStep('code');
      setWaCode('');
      setWaCooldown(45);
      setWaNotice(`Code à 6 chiffres envoyé sur votre WhatsApp (${data.maskedPhone ?? waPhone}).`);
    } catch {
      setError('Erreur réseau pendant l’envoi du code WhatsApp');
    } finally {
      setWaLoading(false);
    }
  }

  async function verifyWhatsAppCode(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setWaLoading(true);
    try {
      const res = await fetchRedaction('/api/redaction/auth/whatsapp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ phone: waPhone, code: waCode, remember }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Code de confirmation invalide');
        return;
      }
      window.location.assign('/');
      router.refresh();
    } catch {
      setError('Erreur réseau pendant la vérification du code');
    } finally {
      setWaLoading(false);
    }
  }

  const busy = loading || googleLoading || waLoading || forgotLoading || twoFactorLoading;

  return (
    <div className={`wab-page-fade-in relative flex min-h-[100dvh] flex-col overflow-hidden ${LOGIN_HERO}`}>
      <div className="pointer-events-none absolute inset-0 opacity-[0.10]" style={{ backgroundImage: LOGIN_PATTERN }} aria-hidden />
      <div className="pointer-events-none absolute -left-24 -top-24 h-[26rem] w-[26rem] rounded-full bg-white/10 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -bottom-32 -right-24 h-[30rem] w-[30rem] rounded-full bg-[#0b1220]/50 blur-3xl" aria-hidden />

      <div className="absolute right-4 top-[max(0.75rem,env(safe-area-inset-top))] z-20">
        <ThemeToggle tone="inverse" />
      </div>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-10 max-sm:py-4 max-sm:pt-[max(2.5rem,env(safe-area-inset-top))] max-sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 lg:py-14">
        <div className="w-full max-w-[28rem]">
          <div className="mb-6 max-sm:mb-4 flex flex-col items-center text-center">
            <div className="relative flex h-24 w-24 max-sm:h-[4.25rem] max-sm:w-[4.25rem] items-center justify-center">
              <span aria-hidden="true" className="absolute inset-0 rounded-full bg-white shadow-lg shadow-black/20" />
              <SiteLogo variant="color" className="relative h-14 max-sm:h-10 w-auto max-w-none rounded-none sm:h-16" priority />
            </div>
            <h1 className="font-display mt-4 max-sm:mt-3 text-[1.75rem] max-sm:text-[1.4rem] font-bold leading-tight tracking-tight text-white sm:text-[2rem]">
              Bon retour !
            </h1>
            <p className="mt-1 text-xs font-medium text-white/80">
              Connectez-vous dans votre Espace.
            </p>
          </div>

          <div className="rounded-3xl border border-white/15 bg-card p-6 max-sm:p-4 shadow-[0_36px_80px_-40px_rgba(3,7,18,0.9)] sm:p-7">
            <h2 className="font-display mb-4 max-sm:mb-3 text-lg font-bold tracking-tight text-foreground sm:text-xl">
              {authMode === 'forgot'
                ? 'Mot de passe oublié'
                : twoFactorChallenge
                  ? 'Validation 2FA'
                  : 'Se connecter'}
            </h2>

            {error && (
              <div role="alert" className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-400">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>{error}</span>
              </div>
            )}

            {waNotice && !error && (
              <div role="status" className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-800 dark:text-emerald-300">
                <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>{waNotice}</span>
              </div>
            )}

            {twoFactorChallenge ? (
              <form onSubmit={handleTwoFactorSubmit} className="space-y-4">
                <div className="flex items-start gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-3.5 text-sm">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
                  <div>
                    <p className="font-semibold text-foreground">Vérification en deux étapes (2FA)</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Entrez le code à 6 chiffres de votre application d&apos;authentification ou un code de secours pour{' '}
                      <span className="font-semibold text-foreground">{twoFactorEmail}</span>.
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="twofactor-code" className="text-sm font-semibold text-foreground">
                    Code 2FA ou code de secours
                  </label>
                  <div className="relative">
                    <KeyRound className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                    <input
                      id="twofactor-code"
                      type="text"
                      autoComplete="one-time-code"
                      required
                      autoFocus
                      value={twoFactorCode}
                      onChange={(e) => setTwoFactorCode(e.target.value.toUpperCase().slice(0, 12))}
                      className="h-11 sm:h-12 w-full rounded-xl border border-border bg-background pl-10 pr-4 text-center text-base font-bold tracking-[0.25em] outline-none transition-colors placeholder:font-normal placeholder:tracking-normal placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/15"
                      placeholder="123456 ou XXXX-XXXX"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy || twoFactorCode.trim().length < 6}
                  className="flex h-11 sm:h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-[0_12px_28px_-14px_rgba(196,30,58,0.85)] transition hover:bg-primary/90 disabled:opacity-70"
                >
                  {twoFactorLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ShieldCheck className="h-4 w-4" aria-hidden />}
                  {twoFactorLoading ? 'Validation…' : 'Confirmer et accéder'}
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setTwoFactorChallenge('');
                    setTwoFactorCode('');
                    setError('');
                  }}
                  className="flex h-9 w-full items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                  Retour à la connexion
                </button>
              </form>
            ) : authMode === 'forgot' ? (
              forgotStep === 'email' ? (
                <form onSubmit={handleForgotRequest} className="space-y-3.5 max-sm:space-y-3">
                  <div className="space-y-1">
                    <label htmlFor="forgot-email" className="text-xs sm:text-sm font-semibold text-foreground">
                      Adresse e-mail du compte
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                      <input
                        id="forgot-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        className="h-11 sm:h-12 w-full rounded-xl border border-border bg-background pl-10 pr-4 text-sm sm:text-base outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/15"
                        placeholder="prenom@wab-infos.com"
                      />
                    </div>
                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                      Un code à 6 chiffres valable 15 minutes sera envoyé à votre adresse e-mail.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !forgotEmail.trim()}
                    className="flex h-11 sm:h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-[0_12px_28px_-14px_rgba(196,30,58,0.85)] transition hover:bg-primary/90 disabled:opacity-70"
                  >
                    {forgotLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <KeyRound className="h-4 w-4" aria-hidden />}
                    {forgotLoading ? 'Envoi…' : 'Envoyer le code de réinitialisation'}
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setAuthMode('email');
                      setError('');
                      setWaNotice('');
                    }}
                    className="flex h-9 w-full items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                    Retour à la connexion
                  </button>
                </form>
              ) : (
                <form onSubmit={handleForgotConfirm} className="space-y-3.5 max-sm:space-y-3">
                  <div className="space-y-1">
                    <label htmlFor="forgot-code" className="text-xs sm:text-sm font-semibold text-foreground">
                      Code à 6 chiffres reçu par e-mail
                    </label>
                    <input
                      id="forgot-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      required
                      value={forgotCode}
                      onChange={(e) => setForgotCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      className="h-11 sm:h-12 w-full rounded-xl border border-border bg-background px-4 text-center text-lg font-bold tracking-[0.35em] outline-none transition-colors focus:border-primary focus:ring-4 focus:ring-primary/15"
                      placeholder="000000"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="forgot-new-password" className="text-xs sm:text-sm font-semibold text-foreground">
                      Nouveau mot de passe
                    </label>
                    <input
                      id="forgot-new-password"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      required
                      value={forgotNewPassword}
                      onChange={(e) => setForgotNewPassword(e.target.value)}
                      className="h-11 sm:h-12 w-full rounded-xl border border-border bg-background px-4 text-sm sm:text-base outline-none transition-colors focus:border-primary focus:ring-4 focus:ring-primary/15"
                      placeholder="8 caractères minimum"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="forgot-confirm-password" className="text-xs sm:text-sm font-semibold text-foreground">
                      Confirmer le mot de passe
                    </label>
                    <input
                      id="forgot-confirm-password"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      required
                      value={forgotConfirmPassword}
                      onChange={(e) => setForgotConfirmPassword(e.target.value)}
                      className="h-11 sm:h-12 w-full rounded-xl border border-border bg-background px-4 text-sm sm:text-base outline-none transition-colors focus:border-primary focus:ring-4 focus:ring-primary/15"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy || forgotCode.length !== 6 || forgotNewPassword.length < 8}
                    className="flex h-11 sm:h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-[0_12px_28px_-14px_rgba(196,30,58,0.85)] transition hover:bg-primary/90 disabled:opacity-70"
                  >
                    {forgotLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
                    {forgotLoading ? 'Enregistrement…' : 'Réinitialiser le mot de passe'}
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setForgotStep('email');
                      setAuthMode('email');
                      setError('');
                      setWaNotice('');
                    }}
                    className="flex h-9 w-full items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                    Retour à la connexion
                  </button>
                </form>
              )
            ) : (
              <>
                {authMode === 'email' ? (
                  <form onSubmit={handleSubmit} className="space-y-3.5 max-sm:space-y-3">
                    <div className="space-y-1">
                      <label htmlFor="identifier" className="text-xs sm:text-sm font-semibold text-foreground">Adresse e-mail</label>
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                        <input
                          id="identifier"
                          type="email"
                          autoComplete="email"
                          required
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          className="h-11 sm:h-12 w-full rounded-xl border border-border bg-background pl-10 pr-4 text-sm sm:text-base outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/15"
                          placeholder="prenom@wab-infos.com"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="password" className="text-xs sm:text-sm font-semibold text-foreground">Mot de passe</label>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotEmail(identifier.trim());
                            setForgotStep('email');
                            setError('');
                            setWaNotice('');
                            setAuthMode('forgot');
                          }}
                          className="text-xs font-semibold text-primary hover:underline"
                        >
                          Mot de passe oublié ?
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                        <input
                          id="password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="h-11 sm:h-12 w-full rounded-xl border border-border bg-background pl-10 pr-12 text-sm sm:text-base outline-none transition-colors focus:border-primary focus:ring-4 focus:ring-primary/15"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                          className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                        </button>
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 py-0.5 text-xs sm:text-sm text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                        className="h-4 w-4 rounded border-border accent-primary"
                      />
                      Rester connecté sur cet appareil
                    </label>

                    <button
                      type="submit"
                      disabled={busy}
                      className="flex h-11 sm:h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-[0_12px_28px_-14px_rgba(196,30,58,0.85)] transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 disabled:opacity-70"
                    >
                      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <LogIn className="h-4 w-4" aria-hidden />}
                      {loading ? 'Connexion…' : 'Se connecter'}
                    </button>
                  </form>
                ) : waStep === 'phone' ? (
                  <form onSubmit={requestWhatsAppCode} className="space-y-3.5 max-sm:space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        <FlaticonWhatsAppIcon className="text-sm" />
                        Avec WhatsApp
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setAuthMode('email');
                          setError('');
                          setWaNotice('');
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                      >
                        <ArrowLeft className="h-3 w-3" aria-hidden />
                        E-mail
                      </button>
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="whatsapp-phone" className="text-xs sm:text-sm font-semibold text-foreground">
                        Numéro WhatsApp (fiche RH)
                      </label>
                      <div className="relative">
                        <Phone className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                        <input
                          id="whatsapp-phone"
                          type="tel"
                          autoComplete="tel"
                          required
                          value={waPhone}
                          onChange={(e) => setWaPhone(e.target.value)}
                          className="h-11 sm:h-12 w-full rounded-xl border border-border bg-background pl-10 pr-4 text-sm sm:text-base outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/15"
                          placeholder="+243991234567"
                        />
                      </div>
                      <p className="text-[11px] leading-relaxed text-muted-foreground">
                        Un code à 6 chiffres sera envoyé sur votre numéro WhatsApp enregistré dans Mon RH.
                      </p>
                    </div>

                    <button
                      type="submit"
                      disabled={busy || !waPhone.trim()}
                      className="flex h-11 sm:h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-[0_12px_28px_-14px_rgba(196,30,58,0.85)] transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 disabled:opacity-70"
                    >
                      {waLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FlaticonWhatsAppIcon className="text-base" />}
                      {waLoading ? 'Envoi du code…' : 'Recevoir le code sur WhatsApp'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={verifyWhatsAppCode} className="space-y-3.5 max-sm:space-y-3">
                    <div className="rounded-xl border border-border bg-muted/40 px-3.5 py-2 text-xs text-muted-foreground">
                      Destination : <span className="font-semibold text-foreground">{waMaskedPhone || waPhone}</span>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="whatsapp-code" className="text-xs sm:text-sm font-semibold text-foreground">
                        Code de confirmation (6 chiffres)
                      </label>
                      <input
                        id="whatsapp-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        required
                        value={waCode}
                        onChange={(e) => setWaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        className="h-11 sm:h-12 w-full rounded-xl border border-border bg-background px-4 text-center text-lg font-bold tracking-[0.35em] outline-none transition-colors placeholder:tracking-normal placeholder:font-normal placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/15"
                        placeholder="000000"
                      />
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 py-0.5 text-xs sm:text-sm text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                        className="h-4 w-4 rounded border-border accent-primary"
                      />
                      Rester connecté sur cet appareil
                    </label>

                    <button
                      type="submit"
                      disabled={busy || waCode.length !== 6}
                      className="flex h-11 sm:h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-[0_12px_28px_-14px_rgba(196,30,58,0.85)] transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 disabled:opacity-70"
                    >
                      {waLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <LogIn className="h-4 w-4" aria-hidden />}
                      {waLoading ? 'Vérification…' : 'Valider et se connecter'}
                    </button>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
                      <button
                        type="button"
                        disabled={busy || waCooldown > 0}
                        onClick={() => void requestWhatsAppCode()}
                        className="font-semibold text-primary hover:underline disabled:text-muted-foreground disabled:no-underline"
                      >
                        {waCooldown > 0 ? `Renvoyer dans ${waCooldown} s` : 'Renvoyer le code'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setWaStep('phone');
                          setWaCode('');
                          setError('');
                          setWaNotice('');
                        }}
                        className="text-muted-foreground hover:text-foreground hover:underline"
                      >
                        Changer de numéro
                      </button>
                    </div>
                  </form>
                )}

                <div className="my-4 max-sm:my-3 flex items-center gap-3 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  <span className="h-px flex-1 bg-border" />
                  accès rapide
                  <span className="h-px flex-1 bg-border" />
                </div>

                <div className="flex items-center gap-2">
                  {googleEnabled ? (
                    <button
                      type="button"
                      onClick={handleGoogleLogin}
                      disabled={busy}
                      className="flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-background px-2.5 text-xs font-semibold text-foreground shadow-sm transition-colors hover:border-primary/30 hover:bg-muted disabled:opacity-70 sm:text-sm"
                    >
                      {googleLoading ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden /> : <GoogleGlyph className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" />}
                      <span className="truncate">Continuer avec Google</span>
                    </button>
                  ) : null}

                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={authMode === 'whatsapp'}
                    onClick={() => {
                      setError('');
                      setWaNotice('');
                      setAuthMode((mode) => (mode === 'whatsapp' ? 'email' : 'whatsapp'));
                    }}
                    className={`flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors disabled:opacity-70 sm:text-sm ${
                      googleEnabled ? '' : 'flex-1'
                    } ${
                      authMode === 'whatsapp'
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-border bg-background text-emerald-600 shadow-sm hover:border-emerald-500/40 hover:bg-emerald-500/10 dark:text-emerald-400'
                    }`}
                  >
                    {authMode === 'whatsapp' ? (
                      <Mail className="h-4 w-4 shrink-0" aria-hidden />
                    ) : (
                      <FlaticonWhatsAppIcon className="shrink-0 text-base" />
                    )}
                    <span className="whitespace-nowrap">
                      {authMode === 'whatsapp' ? 'Avec E-mail' : 'Avec WhatsApp'}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>

          <footer className="mt-4 text-center text-xs font-medium text-white/80">
            <p>
              WAB Rédaction{appVersion ? ` · v${appVersion}` : ''}
            </p>
          </footer>

          <div className="mt-4">
            <PwaInstallBanner variant="redaction" placement="inline" />
          </div>
        </div>
      </main>
    </div>
  );
}
