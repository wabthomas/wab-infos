'use client';

import { fetchRedaction } from '@/lib/redaction/public-path';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  Mail,
  Newspaper,
  ShieldCheck,
} from 'lucide-react';
import { siteConfig } from '@/config/site';
import { SiteLogo } from '@/components/brand/site-logo';
import { PwaInstallBanner } from '@/components/pwa/pwa-install-banner';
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

/** Rouge « Rédaction » : rouge de la charte → bordeaux → bleu nuit, motif de points discret. */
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

/** Précharge script GIS + client_id pour que requestCode() reste dans le clic. */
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
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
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
    let cancelled = false;
    fetchRedaction('/api/redaction/auth/me', { credentials: 'same-origin' })
      .then((res) => {
        if (!cancelled && res.ok) router.replace('/');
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
    if (!googleEnabled) return;
    void prefetchGoogleLogin().catch(() => undefined);
  }, [googleEnabled]);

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

      let data: { error?: string } = {};
      try {
        data = (await res.json()) as { error?: string };
      } catch {
        setError('Réponse serveur invalide');
        return;
      }

      if (!res.ok) {
        setError(data.error ?? 'Connexion impossible');
        return;
      }

      router.replace('/');
      router.refresh();
    } catch {
      setError('Erreur réseau');
    } finally {
      setLoading(false);
    }
  }

  function handleGoogleLogin() {
    setError('');
    setGoogleLoading(true);
    try {
      window.sessionStorage.setItem('redaction_google_remember', remember ? '1' : '0');
    } catch {
      // ignore
    }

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
            router.replace('/');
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

  const busy = loading || googleLoading;

  return (
    <div className="relative flex min-h-[100dvh] flex-col bg-background lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-20 lg:hidden">
        <ThemeToggle tone="inverse" />
      </div>

      <aside className={`relative hidden overflow-hidden text-white lg:flex lg:flex-col lg:justify-between ${LOGIN_HERO}`}>
        <div className="pointer-events-none absolute inset-0 opacity-[0.14]" style={{ backgroundImage: LOGIN_PATTERN }} aria-hidden />
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-[#0b1220]/40 blur-3xl" aria-hidden />

        <div className="relative z-10 flex items-center gap-3 p-10 xl:p-14">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/25 backdrop-blur">
            <SiteLogo variant="mono" className="h-9 w-auto" priority />
          </span>
          <span className="h-9 w-px bg-white/25" aria-hidden />
          <span className="text-[11px] font-bold uppercase tracking-[0.28em] text-white/75">Rédaction</span>
        </div>

        <div className="relative z-10 px-10 xl:px-14">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[11px] font-semibold tracking-wide text-white/85 ring-1 ring-white/20 backdrop-blur">
            <Newspaper className="h-3.5 w-3.5" aria-hidden />
            Espace de publication
          </p>
          <h1 className="font-display mt-6 max-w-lg text-[2.6rem] font-bold leading-[1.08] tracking-tight xl:text-[3.1rem]">
            Votre rédaction, à portée de main.
          </h1>
          <p className="mt-5 max-w-md text-[0.95rem] leading-relaxed text-white/75">
            Rédigez, planifiez et diffusez les articles de {siteConfig.name}. Suivez vos
            prestations et votre espace RH depuis le même endroit.
          </p>
          <ul className="mt-8 space-y-2.5 text-sm text-white/80">
            {['Publication planifiée et modération', 'Notifications de la rédaction', 'Espace collaborateur et RH'].map((item) => (
              <li key={item} className="flex items-center gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20">
                  <Check className="h-4 w-4" aria-hidden />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative z-10 flex items-center justify-between gap-4 border-t border-white/15 p-10 text-xs text-white/60 xl:p-14">
          <span>© {new Date().getFullYear()} {siteConfig.name}</span>
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="h-4 w-4" aria-hidden />
            Accès réservé à la rédaction
          </span>
        </div>
      </aside>

      <div className="relative flex flex-1 flex-col lg:items-center lg:justify-center lg:px-10 lg:py-12">
        <div className={`relative overflow-hidden rounded-b-[2rem] px-5 pb-16 pt-[max(1.25rem,env(safe-area-inset-top))] text-white shadow-lg lg:hidden ${LOGIN_HERO}`}>
          <div className="pointer-events-none absolute inset-0 opacity-[0.12]" style={{ backgroundImage: LOGIN_PATTERN }} aria-hidden />
          <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-3xl" aria-hidden />
          <div className="relative z-10">
            <SiteLogo variant="mono" className="h-14 w-auto" priority />
            <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.22em] text-white/70">Espace rédaction</p>
            <h1 className="font-display mt-2 text-[1.65rem] font-bold leading-tight">Connexion à la rédaction</h1>
            <p className="mt-2 text-sm leading-relaxed text-white/75">Publiez et pilotez l’actualité depuis votre mobile.</p>
          </div>
        </div>

        <div className="relative z-10 -mt-10 px-5 lg:mt-0 lg:px-0">
          <div className="mx-auto w-full max-w-[26.5rem] rounded-3xl border border-border/80 bg-card p-6 shadow-[0_24px_60px_-30px_rgba(15,23,42,0.45)] sm:p-7 lg:p-8 lg:shadow-[0_30px_70px_-40px_rgba(15,23,42,0.55)]">
            <div className="mb-6 hidden items-start justify-between gap-4 lg:flex">
              <div>
                <h2 className="font-display text-[1.6rem] font-bold tracking-tight">Connexion</h2>
                <p className="mt-1.5 text-sm text-muted-foreground">Accédez à votre espace de publication.</p>
              </div>
              <ThemeToggle />
            </div>

            {error && (
              <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-400">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>{error}</span>
              </div>
            )}

            {googleEnabled ? (
              <>
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={busy}
                  className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-border bg-background text-sm font-semibold text-foreground shadow-sm transition-colors hover:border-primary/30 hover:bg-muted disabled:opacity-70"
                >
                  {googleLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <GoogleGlyph className="h-5 w-5" />}
                  Continuer avec Google
                </button>

                <div className="my-5 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  <span className="h-px flex-1 bg-border" />
                  ou avec un e-mail
                  <span className="h-px flex-1 bg-border" />
                </div>
              </>
            ) : null}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="identifier" className="text-sm font-semibold">Adresse e-mail</label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <input
                    id="identifier"
                    type="email"
                    autoComplete="email"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="h-12 w-full rounded-xl border border-border bg-background pl-10 pr-4 text-base outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/15"
                    placeholder="prenom@wab-infos.com"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="password" className="text-sm font-semibold">Mot de passe</label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-12 w-full rounded-xl border border-border bg-background pl-10 pr-12 text-base outline-none transition-colors focus:border-primary focus:ring-4 focus:ring-primary/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    className="absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                  </button>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 py-0.5 text-sm text-muted-foreground">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="h-[1.1rem] w-[1.1rem] rounded border-border accent-primary"
                />
                Rester connecté sur cet appareil
              </label>

              <button
                type="submit"
                disabled={busy}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-[0_12px_28px_-14px_rgba(196,30,58,0.85)] transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 disabled:opacity-70"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <LogIn className="h-4 w-4" aria-hidden />}
                {loading ? 'Connexion…' : 'Se connecter'}
              </button>
            </form>

            <p className="mt-6 text-center text-xs leading-relaxed text-muted-foreground">
              Même e-mail que votre compte de{' '}
              <a href={`${siteConfig.cmsUrl}/admin`} className="font-semibold text-primary underline-offset-2 hover:underline">
                l’admin CMS
              </a>
              . Mot de passe oublié ? Contactez un administrateur.
            </p>
          </div>

          <div className="mx-auto mt-5 flex w-full max-w-[26.5rem] flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
            <a href={siteConfig.url} className="inline-flex items-center gap-1.5 font-medium transition-colors hover:text-foreground">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              Retour au site
            </a>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
              Connexion sécurisée
            </span>
          </div>

          <div className="mx-auto mt-5 w-full max-w-[26.5rem]">
            <PwaInstallBanner variant="redaction" placement="inline" />
          </div>
        </div>
      </div>
    </div>
  );
}
