'use client';

import { fetchRedaction, redactionPublicPath } from '@/lib/redaction/public-path';
import { resetInactivityLockOnLogin } from '@/components/redaction/app-inactivity-lock';
import { useEditorKeyboardInset } from '@/lib/redaction/use-editor-keyboard-inset';
import {
  checkForApkUpdate,
  getInstalledAppVersion,
} from '@wab-infos/shared/capacitor-app-update';
import {
  getAndroidWebViewBridge,
  isNativeCapacitorApp,
  isNativeCapacitorFromUserAgent,
  isNativeRedactionAppFromUserAgent,
} from '@wab-infos/shared';
import { isStandalonePwa } from '@/lib/pwa/detect';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogIn,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { SiteLogo } from '@/components/brand/site-logo';
import { PwaInstallBanner } from '@/components/pwa/pwa-install-banner';
import { FlaticonWhatsAppIcon } from '@/components/ui/flaticon-social';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { isGoogleAuthEnabled } from '@/lib/redaction/config';

type AndroidGoogleBridge = {
  signInWithGoogle: (remember: boolean) => void;
  setEdgeToEdge?: (enabled: boolean) => void;
  setStatusBarColor?: (colorHex: string) => void;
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

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://wab-infos.com').replace(/\/$/, '');

const REDACTION_APK_DOWNLOAD_URL =
  process.env.NEXT_PUBLIC_REDACTION_ANDROID_APK_URL ||
  `${SITE_URL}/downloads/wab-redaction.apk?latest=1`;

const LOGIN_HERO = 'wab-hero-gradient bg-gradient-to-br from-[#c41e3a] via-[#7f1d3a] to-[#1d3557]';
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
  const [mounted, setMounted] = useState(false);
  const [inNativeApp, setInNativeApp] = useState(false);
  const [apkUpdateAvailable, setApkUpdateAvailable] = useState(false);
  const { keyboardInset } = useEditorKeyboardInset(true);
  const keyboardOpen = keyboardInset > 40;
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
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverscroll = body.style.overscrollBehavior;
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overscrollBehavior = 'none';
    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const hasBridge = Boolean(getAndroidWebViewBridge()?.getAppVersionJson);
    const native =
      isNativeRedactionAppFromUserAgent() ||
      isNativeCapacitorFromUserAgent() ||
      hasBridge;
    const standalone = isStandalonePwa();
    setInNativeApp(native || standalone);
    setMounted(true);

    const checkUpdate = async (confirmedNative: boolean) => {
      if (!confirmedNative) return;
      try {
        const manifestUrl = `${window.location.origin}${redactionPublicPath('/api/redaction/apk-version')}`;
        const result = await checkForApkUpdate({
          siteUrl: SITE_URL,
          versionManifestUrl: manifestUrl,
        });
        if (active && result.updateAvailable && result.apkDownloadUrl) {
          setApkUpdateAvailable(true);
        }
      } catch {
        return;
      }
    };

    if (native) {
      void checkUpdate(true);
    } else {
      void isNativeCapacitorApp().then((isCap) => {
        if (!active || !isCap) return;
        setInNativeApp(true);
        void checkUpdate(true);
      });
    }

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const bridge = (window as GoogleIdentityWindow).AndroidBridge;
    try {
      bridge?.setEdgeToEdge?.(true);
    } catch {
      return;
    }
    return () => {
      try {
        bridge?.setEdgeToEdge?.(false);
      } catch {
        return;
      }
    };
  }, []);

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

  const handleFieldFocus = (event: React.FocusEvent<HTMLInputElement>) => {
    const el = event.currentTarget;
    window.setTimeout(() => {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 120);
  };

  const busy = loading || googleLoading || waLoading || forgotLoading || twoFactorLoading;

  const headingTitle =
    authMode === 'forgot'
      ? 'Mot de passe oublié'
      : twoFactorChallenge
        ? 'Vérification 2FA'
        : 'Bon retour !';
  const headingSubtitle =
    authMode === 'forgot'
      ? 'Recevez un code à 6 chiffres par e-mail.'
      : twoFactorChallenge
        ? 'Entrez votre code de sécurité.'
        : 'Connectez-vous dans votre Espace.';

  return (
    <div className="wab-page-fade-in relative flex h-[100dvh] flex-col overflow-hidden overscroll-none bg-card">
      <div className={`pointer-events-none fixed inset-0 hidden sm:block ${LOGIN_HERO}`} aria-hidden />
      <div
        className="pointer-events-none fixed inset-0 hidden opacity-[0.10] sm:block"
        style={{
          backgroundImage: LOGIN_PATTERN,
          maskImage: 'linear-gradient(to bottom, transparent 0%, rgba(0, 0, 0, 0.85) 20%, black 100%)',
          WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, rgba(0, 0, 0, 0.85) 20%, black 100%)',
        }}
        aria-hidden
      />
      <div className="pointer-events-none fixed -left-24 -top-24 hidden h-[26rem] w-[26rem] rounded-full bg-white/10 blur-3xl sm:block" aria-hidden />
      <div className="pointer-events-none fixed -bottom-32 -right-24 hidden h-[30rem] w-[30rem] rounded-full bg-[#0b1220]/50 blur-3xl sm:block" aria-hidden />

      <div className="absolute right-4 top-[max(0.75rem,var(--wab-safe-top,env(safe-area-inset-top)))] z-30">
        {mounted && inNativeApp && apkUpdateAvailable ? (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('wab-open-apk-update'))}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3 text-xs font-semibold text-white shadow-sm backdrop-blur-md transition hover:bg-white/25 active:scale-95 sm:hidden"
          >
            <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>Mise à jour disponible</span>
          </button>
        ) : mounted && !inNativeApp ? (
          <a
            href={REDACTION_APK_DOWNLOAD_URL}
            download
            aria-label="Télécharger l'application Android (APK)"
            title="Télécharger l'application Android (APK)"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-white backdrop-blur-md transition hover:bg-white/25 active:scale-95 sm:hidden"
          >
            <Download className="h-5 w-5" aria-hidden />
          </a>
        ) : null}
        <div className="hidden sm:block">
          <ThemeToggle tone="inverse" />
        </div>
      </div>

      <main className="relative z-10 flex min-h-0 flex-1 flex-col sm:items-center sm:justify-center sm:px-6 sm:py-4">
        <div className={`relative shrink-0 overflow-hidden text-white sm:hidden ${LOGIN_HERO}`}>
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.10]"
            style={{
              backgroundImage: LOGIN_PATTERN,
              maskImage: 'linear-gradient(to bottom, transparent 0%, rgba(0, 0, 0, 0.85) 22%, black 100%)',
              WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, rgba(0, 0, 0, 0.85) 22%, black 100%)',
            }}
            aria-hidden
          />
          <div className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/15 blur-2xl" aria-hidden />
          <div className="pointer-events-none absolute right-0 top-5 h-16 w-28 rounded-l-full bg-white/15" aria-hidden />

          <div
            className={`relative z-10 px-6 transition-all duration-200 ${
              keyboardOpen
                ? 'pb-1 pt-[max(0.75rem,var(--wab-safe-top,env(safe-area-inset-top)))]'
                : 'pb-2 pt-[max(1.75rem,calc(var(--wab-safe-top,env(safe-area-inset-top))+0.75rem))]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <div
                className={`relative flex shrink-0 items-center justify-center transition-all duration-200 ${
                  keyboardOpen ? 'h-9 w-9' : 'h-11 w-11'
                }`}
              >
                <span aria-hidden="true" className="absolute inset-0 rounded-full bg-white shadow-md shadow-black/20" />
                <SiteLogo
                  variant="color"
                  className={`relative w-auto max-w-none rounded-none transition-all duration-200 ${
                    keyboardOpen ? 'h-5.5' : 'h-7'
                  }`}
                  priority
                />
              </div>
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-white/85">
                WAB Rédaction
              </span>
            </div>

            <h1
              className={`font-display font-bold tracking-tight text-white transition-all duration-200 ${
                keyboardOpen ? 'mt-1.5 text-xl' : 'mt-3 text-[1.85rem] leading-tight'
              }`}
            >
              {headingTitle}
            </h1>
            {!keyboardOpen && (
              <p className="mt-1 text-xs text-white/85">
                {headingSubtitle}
              </p>
            )}
          </div>

          <svg
            viewBox="0 0 375 76"
            preserveAspectRatio="none"
            aria-hidden="true"
            className={`relative z-10 -mb-px block w-full text-card transition-all duration-200 ${
              keyboardOpen ? 'h-6' : 'h-14'
            }`}
          >
            <path fill="currentColor" d="M0,26 C85,84 210,74 375,6 L375,76 L0,76 Z" />
          </svg>
        </div>

        <header className="hidden flex-col items-center pb-3 text-center sm:flex">
          <div className="relative flex h-12 w-12 items-center justify-center">
            <span aria-hidden="true" className="absolute inset-0 rounded-full bg-white shadow-lg shadow-black/25" />
            <SiteLogo variant="color" className="relative h-7 w-auto max-w-none rounded-none" priority />
          </div>
          <p className="mt-1.5 text-sm font-bold tracking-wide text-white">
            WAB Rédaction
          </p>
        </header>

        <div
          style={keyboardOpen ? { paddingBottom: `${keyboardInset + 12}px` } : undefined}
          className={`flex min-h-0 flex-1 flex-col bg-card px-6 pb-[max(1rem,var(--wab-safe-bottom,env(safe-area-inset-bottom)))] pt-2 transition-[padding] duration-200 sm:mx-auto sm:w-full sm:max-w-[24rem] sm:flex-none sm:overflow-visible sm:rounded-3xl sm:border sm:border-white/15 sm:px-6 sm:py-5 sm:shadow-[0_36px_80px_-40px_rgba(3,7,18,0.9)] ${
            keyboardOpen ? 'overflow-y-auto overscroll-contain' : 'overflow-hidden'
          }`}
        >
          <div className="mb-4 hidden text-center sm:block">
            <p className="font-display text-xl font-bold tracking-tight text-foreground">
              {headingTitle}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {headingSubtitle}
            </p>
          </div>

          {error && (
            <div role="alert" className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-400 sm:mb-3.5 sm:py-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>{error}</span>
            </div>
          )}

          {waNotice && !error && (
            <div role="status" className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300 sm:mb-3.5 sm:py-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>{waNotice}</span>
            </div>
          )}

          {twoFactorChallenge ? (
            <form onSubmit={handleTwoFactorSubmit} className="space-y-5 sm:space-y-3">
              <div className="flex items-start gap-2.5 rounded-xl border border-primary/20 bg-primary/5 p-3.5 text-xs sm:p-3">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                <div>
                  <p className="font-semibold text-foreground">Vérification en deux étapes (2FA)</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Entrez le code à 6 chiffres pour{' '}
                    <span className="font-semibold text-foreground">{twoFactorEmail}</span>.
                  </p>
                </div>
              </div>

              <div className="group relative rounded-xl border border-border bg-card transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                <label
                  htmlFor="twofactor-code"
                  className="pointer-events-none absolute -top-2 left-3 bg-card px-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground transition-colors group-focus-within:text-primary"
                >
                  Code 2FA ou secours
                </label>
                <input
                  id="twofactor-code"
                  type="text"
                  autoComplete="one-time-code"
                  required
                  autoFocus
                  value={twoFactorCode}
                  onFocus={handleFieldFocus}
                  onChange={(e) => setTwoFactorCode(e.target.value.toUpperCase().slice(0, 12))}
                  className="h-[3.25rem] w-full rounded-xl bg-transparent px-4 text-center text-base font-bold tracking-[0.25em] text-foreground outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-muted-foreground/60 sm:h-10 sm:px-3.5"
                  placeholder="123456 ou XXXX-XXXX"
                />
              </div>

              <button
                type="submit"
                disabled={busy || twoFactorCode.trim().length < 6}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-full wab-hero-gradient text-sm font-semibold text-white shadow-lg shadow-primary/25 transition hover:brightness-105 disabled:opacity-70 sm:h-10"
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
                className="flex h-9 w-full items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground sm:h-8"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                Retour à la connexion
              </button>
            </form>
          ) : authMode === 'forgot' ? (
            forgotStep === 'email' ? (
              <form onSubmit={handleForgotRequest} className="space-y-5 sm:space-y-3">
                <div className="group relative rounded-xl border border-border bg-card transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                  <label
                    htmlFor="forgot-email"
                    className="pointer-events-none absolute -top-2 left-3 bg-card px-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground transition-colors group-focus-within:text-primary"
                  >
                    Adresse e-mail
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={forgotEmail}
                    onFocus={handleFieldFocus}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    className="h-[3.25rem] w-full rounded-xl bg-transparent px-4 text-[15px] font-medium text-foreground outline-none placeholder:text-muted-foreground/55 sm:h-10 sm:px-3.5 sm:text-sm"
                    placeholder="prenom@wab-infos.com"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy || !forgotEmail.trim()}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-full wab-hero-gradient text-sm font-semibold text-white shadow-lg shadow-primary/25 transition hover:brightness-105 disabled:opacity-70 sm:h-10"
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
                  className="flex h-9 w-full items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground sm:h-8"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                  Retour à la connexion
                </button>
              </form>
            ) : (
              <form onSubmit={handleForgotConfirm} className="space-y-4 sm:space-y-3">
                <div className="group relative rounded-xl border border-border bg-card transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                  <label
                    htmlFor="forgot-code"
                    className="pointer-events-none absolute -top-2 left-3 bg-card px-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground transition-colors group-focus-within:text-primary"
                  >
                    Code (6 chiffres)
                  </label>
                  <input
                    id="forgot-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    value={forgotCode}
                    onFocus={handleFieldFocus}
                    onChange={(e) => setForgotCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="h-[3.25rem] w-full rounded-xl bg-transparent px-4 text-center text-lg font-bold tracking-[0.35em] text-foreground outline-none sm:h-10 sm:px-3.5"
                    placeholder="000000"
                  />
                </div>

                <div className="group relative rounded-xl border border-border bg-card transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                  <label
                    htmlFor="forgot-new-password"
                    className="pointer-events-none absolute -top-2 left-3 bg-card px-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground transition-colors group-focus-within:text-primary"
                  >
                    Nouveau mot de passe
                  </label>
                  <input
                    id="forgot-new-password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    value={forgotNewPassword}
                    onFocus={handleFieldFocus}
                    onChange={(e) => setForgotNewPassword(e.target.value)}
                    className="h-[3.25rem] w-full rounded-xl bg-transparent px-4 text-[15px] font-medium text-foreground outline-none placeholder:text-muted-foreground/55 sm:h-10 sm:px-3.5 sm:text-sm"
                    placeholder="8 caractères minimum"
                  />
                </div>

                <div className="group relative rounded-xl border border-border bg-card transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                  <label
                    htmlFor="forgot-confirm-password"
                    className="pointer-events-none absolute -top-2 left-3 bg-card px-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground transition-colors group-focus-within:text-primary"
                  >
                    Confirmer mot de passe
                  </label>
                  <input
                    id="forgot-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    value={forgotConfirmPassword}
                    onFocus={handleFieldFocus}
                    onChange={(e) => setForgotConfirmPassword(e.target.value)}
                    className="h-[3.25rem] w-full rounded-xl bg-transparent px-4 text-[15px] font-medium text-foreground outline-none sm:h-10 sm:px-3.5 sm:text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy || forgotCode.length !== 6 || forgotNewPassword.length < 8}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-full wab-hero-gradient text-sm font-semibold text-white shadow-lg shadow-primary/25 transition hover:brightness-105 disabled:opacity-70 sm:h-10"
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
                  className="flex h-9 w-full items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground sm:h-8"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                  Retour à la connexion
                </button>
              </form>
            )
          ) : (
            <>
              {authMode === 'email' ? (
                <form onSubmit={handleSubmit} className="space-y-5 sm:space-y-3">
                  <div className="group relative rounded-xl border border-border bg-card transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                    <label
                      htmlFor="identifier"
                      className="pointer-events-none absolute -top-2 left-3 bg-card px-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground transition-colors group-focus-within:text-primary"
                    >
                      Adresse e-mail
                    </label>
                    <input
                      id="identifier"
                      type="email"
                      autoComplete="email"
                      required
                      value={identifier}
                      onFocus={handleFieldFocus}
                      onChange={(e) => setIdentifier(e.target.value)}
                      className="h-[3.25rem] w-full rounded-xl bg-transparent px-4 text-[15px] font-medium text-foreground outline-none placeholder:text-muted-foreground/55 sm:h-10 sm:px-3.5 sm:text-sm"
                      placeholder="prenom@wab-infos.com"
                    />
                  </div>

                  <div className="group relative rounded-xl border border-border bg-card transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                    <label
                      htmlFor="password"
                      className="pointer-events-none absolute -top-2 left-3 bg-card px-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground transition-colors group-focus-within:text-primary"
                    >
                      Mot de passe
                    </label>
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onFocus={handleFieldFocus}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-[3.25rem] w-full rounded-xl bg-transparent pl-4 pr-12 text-[15px] font-medium text-foreground outline-none placeholder:text-muted-foreground/55 sm:h-10 sm:pl-3.5 sm:pr-11 sm:text-sm"
                      placeholder="••••••••"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                      className="absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:h-9 sm:w-9"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 px-0.5 text-[13px] sm:text-xs">
                    <label className="flex cursor-pointer items-center gap-2 text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                        className="h-4 w-4 rounded border-border accent-primary sm:h-3.5 sm:w-3.5"
                      />
                      Rester connecté
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotEmail(identifier.trim());
                        setForgotStep('email');
                        setError('');
                        setWaNotice('');
                        setAuthMode('forgot');
                      }}
                      className="font-semibold text-primary hover:underline"
                    >
                      Mot de passe oublié ?
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-full wab-hero-gradient text-sm font-semibold text-white shadow-lg shadow-primary/25 transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 disabled:opacity-70 sm:h-10"
                  >
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <LogIn className="h-4 w-4" aria-hidden />}
                    {loading ? 'Connexion…' : 'Se connecter'}
                  </button>
                </form>
              ) : waStep === 'phone' ? (
                <form onSubmit={requestWhatsAppCode} className="space-y-5 sm:space-y-3">
                  <div className="flex items-center justify-between gap-2 px-0.5">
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

                  <div className="group relative rounded-xl border border-border bg-card transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                    <label
                      htmlFor="whatsapp-phone"
                      className="pointer-events-none absolute -top-2 left-3 bg-card px-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground transition-colors group-focus-within:text-primary"
                    >
                      Numéro WhatsApp (RH)
                    </label>
                    <input
                      id="whatsapp-phone"
                      type="tel"
                      autoComplete="tel"
                      required
                      value={waPhone}
                      onFocus={handleFieldFocus}
                      onChange={(e) => setWaPhone(e.target.value)}
                      className="h-[3.25rem] w-full rounded-xl bg-transparent px-4 text-[15px] font-medium text-foreground outline-none placeholder:text-muted-foreground/55 sm:h-10 sm:px-3.5 sm:text-sm"
                      placeholder="+243991234567"
                    />
                  </div>
                  <p className="px-0.5 text-xs leading-snug text-muted-foreground sm:text-[11px]">
                    Un code à 6 chiffres sera envoyé sur votre numéro WhatsApp enregistré dans Mon RH.
                  </p>

                  <button
                    type="submit"
                    disabled={busy || !waPhone.trim()}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-full wab-hero-gradient text-sm font-semibold text-white shadow-lg shadow-primary/25 transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 disabled:opacity-70 sm:h-10"
                  >
                    {waLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FlaticonWhatsAppIcon className="text-base" />}
                    {waLoading ? 'Envoi du code…' : 'Recevoir le code sur WhatsApp'}
                  </button>
                </form>
              ) : (
                <form onSubmit={verifyWhatsAppCode} className="space-y-4 sm:space-y-3">
                  <div className="rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground sm:py-2">
                    Destination : <span className="font-semibold text-foreground">{waMaskedPhone || waPhone}</span>
                  </div>

                  <div className="group relative rounded-xl border border-border bg-card transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                    <label
                      htmlFor="whatsapp-code"
                      className="pointer-events-none absolute -top-2 left-3 bg-card px-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground transition-colors group-focus-within:text-primary"
                    >
                      Code WhatsApp (6 chiffres)
                    </label>
                    <input
                      id="whatsapp-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      required
                      value={waCode}
                      onFocus={handleFieldFocus}
                      onChange={(e) => setWaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      className="h-[3.25rem] w-full rounded-xl bg-transparent px-4 text-center text-lg font-bold tracking-[0.35em] text-foreground outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-muted-foreground/60 sm:h-10 sm:px-3.5"
                      placeholder="000000"
                    />
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 px-0.5 text-[13px] text-muted-foreground sm:text-xs">
                    <input
                      type="checkbox"
                      checked={remember}
                      onChange={(e) => setRemember(e.target.checked)}
                      className="h-4 w-4 rounded border-border accent-primary sm:h-3.5 sm:w-3.5"
                    />
                    Rester connecté
                  </label>

                  <button
                    type="submit"
                    disabled={busy || waCode.length !== 6}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-full wab-hero-gradient text-sm font-semibold text-white shadow-lg shadow-primary/25 transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 disabled:opacity-70 sm:h-10"
                  >
                    {waLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <LogIn className="h-4 w-4" aria-hidden />}
                    {waLoading ? 'Vérification…' : 'Valider et se connecter'}
                  </button>

                  <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs">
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

              <div className="my-6 flex items-center gap-3 text-xs font-medium text-muted-foreground sm:my-3.5">
                <span className="h-px flex-1 bg-border" />
                Ou se connecter avec
                <span className="h-px flex-1 bg-border" />
              </div>

              <div className={googleEnabled ? 'grid grid-cols-2 gap-3.5 sm:gap-3' : 'grid grid-cols-1'}>
                {googleEnabled ? (
                  <button
                    type="button"
                    aria-label="Continuer avec Google"
                    onClick={handleGoogleLogin}
                    disabled={busy}
                    className="flex h-12 items-center justify-center gap-2 rounded-full border border-border bg-background px-3 text-sm font-semibold text-foreground transition-colors hover:border-primary/35 hover:bg-muted disabled:opacity-70 sm:h-10"
                  >
                    {googleLoading ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden /> : <GoogleGlyph className="h-4 w-4 shrink-0" />}
                    <span>Google</span>
                  </button>
                ) : null}

                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={authMode === 'whatsapp'}
                  aria-label={authMode === 'whatsapp' ? 'Se connecter avec E-mail' : 'Avec WhatsApp'}
                  onClick={() => {
                    setError('');
                    setWaNotice('');
                    setAuthMode((mode) => (mode === 'whatsapp' ? 'email' : 'whatsapp'));
                  }}
                  className={`flex h-12 items-center justify-center gap-2 rounded-full border px-3 text-sm font-semibold transition-colors disabled:opacity-70 sm:h-10 ${
                    authMode === 'whatsapp'
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'border-border bg-background text-emerald-600 hover:border-emerald-500/40 hover:bg-emerald-500/10 dark:text-emerald-400'
                  }`}
                >
                  {authMode === 'whatsapp' ? (
                    <Mail className="h-4 w-4 shrink-0" aria-hidden />
                  ) : (
                    <FlaticonWhatsAppIcon className="shrink-0 text-base" />
                  )}
                  <span>{authMode === 'whatsapp' ? 'E-mail' : 'WhatsApp'}</span>
                </button>
              </div>
            </>
          )}

          <footer className={`mt-auto pt-4 text-center text-[11px] font-medium text-muted-foreground sm:mt-4 sm:pt-0 ${keyboardOpen ? 'hidden sm:block' : ''}`}>
            <p>WAB Rédaction{appVersion ? ` · v${appVersion}` : ''}</p>
          </footer>
        </div>

        <div className="hidden sm:block">
          <PwaInstallBanner variant="redaction" placement="fixed" />
        </div>
      </main>
    </div>
  );
}
