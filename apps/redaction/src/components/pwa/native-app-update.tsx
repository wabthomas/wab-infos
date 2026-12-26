'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  checkForApkUpdate,
  downloadAndInstallApkUpdate,
  supportsDirectInAppApkInstall,
  usesNativeAndroidUpdateBridge,
  type AppUpdateCheckResult,
} from '@wab-infos/shared/capacitor-app-update';
import {
  getAndroidWebViewBridge,
  isNativeCapacitorFromUserAgent,
  isNativeRedactionAppFromUserAgent,
} from '@wab-infos/shared';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  Smartphone,
  X,
} from 'lucide-react';
import { redactionPublicPath } from '@/lib/redaction/public-path';
import {
  APK_INSTALL_WAIT_MS,
  APK_SNOOZE_MS,
  apkBannerStamp,
  isApkBannerTemporarilyHidden,
} from '@/lib/redaction/apk-update-banner';

type UpdateState = 'idle' | 'checking' | 'available' | 'downloading' | 'installing' | 'error';
const SNOOZE_KEY = 'wab-redaction-apk-snoozed-v1';
const INSTALL_STARTED_KEY = 'wab-redaction-apk-install-started-v1';

function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* L'APK reste utilisable même sans stockage local. */
  }
}

/** N'apparaît que dans l'APK, après comparaison du code installé avec le manifeste officiel. */
export function NativeAppUpdate({ siteUrl }: { siteUrl: string }) {
  const [state, setState] = useState<UpdateState>('idle');
  const [check, setCheck] = useState<AppUpdateCheckResult | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const checking = useRef(false);
  const installing = useRef(false);
  const hasRealProgress = useRef(false);
  const creepTimer = useRef<number | null>(null);
  const installResetTimer = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (creepTimer.current !== null) {
      window.clearInterval(creepTimer.current);
      creepTimer.current = null;
    }
    if (installResetTimer.current !== null) {
      window.clearTimeout(installResetTimer.current);
      installResetTimer.current = null;
    }
  }, []);

  const isNativeRedactionApk = useCallback(() => {
    return (
      isNativeRedactionAppFromUserAgent() ||
      (!isNativeCapacitorFromUserAgent() && Boolean(getAndroidWebViewBridge()?.getAppVersionJson))
    );
  }, []);

  const runCheck = useCallback(
    async (ignoreHideWindow = false): Promise<AppUpdateCheckResult | null> => {
      if (!isNativeRedactionApk() || checking.current || installing.current) return null;
      checking.current = true;
      setState((previous) => (previous === 'idle' ? 'checking' : previous));
      try {
        const manifestUrl = `${window.location.origin}${redactionPublicPath('/api/redaction/apk-version')}`;
        const result = await checkForApkUpdate({ siteUrl, versionManifestUrl: manifestUrl });
        if (installing.current) return result;
        setCheck(result);
        if (!result.updateAvailable || !result.remote || !result.apkDownloadUrl) {
          setState('idle');
          return result;
        }
        const code = result.remote.versionCode;
        if (result.installed && result.installed.versionCode >= code) {
          writeLocal(INSTALL_STARTED_KEY, null);
          writeLocal(SNOOZE_KEY, null);
          setState('idle');
          return result;
        }
        if (
          !ignoreHideWindow &&
          (isApkBannerTemporarilyHidden(code, readLocal(SNOOZE_KEY), APK_SNOOZE_MS) ||
            isApkBannerTemporarilyHidden(code, readLocal(INSTALL_STARTED_KEY), APK_INSTALL_WAIT_MS))
        ) {
          setState('idle');
          return result;
        }
        setState('available');
        return result;
      } catch {
        setState('idle');
        return null;
      } finally {
        checking.current = false;
      }
    },
    [isNativeRedactionApk, siteUrl],
  );

  const startInAppUpdate = useCallback(
    async (targetCheck?: AppUpdateCheckResult | null) => {
      const currentCheck = targetCheck ?? check;
      if (!currentCheck?.remote || !currentCheck.apkDownloadUrl || installing.current) return;

      writeLocal(INSTALL_STARTED_KEY, apkBannerStamp(currentCheck.remote.versionCode));
      setError('');

      const bridge = getAndroidWebViewBridge();
      const canInstallDirectly =
        !usesNativeAndroidUpdateBridge() ||
        supportsDirectInAppApkInstall(currentCheck.installed?.versionCode);

      if (usesNativeAndroidUpdateBridge() && canInstallDirectly) {
        clearTimers();
        installing.current = true;
        hasRealProgress.current = false;
        setProgress(1);
        setState('downloading');

        creepTimer.current = window.setInterval(() => {
          if (hasRealProgress.current) return;
          setProgress((prev) => (prev < 8 ? prev + 1 : prev));
        }, 350);

        try {
          window.dispatchEvent(
            new CustomEvent('wab-apk-update-started', {
              detail: { versionCode: currentCheck.remote.versionCode },
            }),
          );
          await downloadAndInstallApkUpdate(currentCheck.apkDownloadUrl, (pct) => {
            hasRealProgress.current = true;
            const next = Math.max(1, Math.min(100, Math.round(pct)));
            setProgress((prev) => Math.max(prev, next));
          });
        } catch (cause) {
          clearTimers();
          installing.current = false;
          writeLocal(INSTALL_STARTED_KEY, null);
          setError(
            cause instanceof Error
              ? cause.message
              : 'Téléchargement de la mise à jour impossible. Réessayez.',
          );
          setState('error');
        }
        return;
      }

      try {
        clearTimers();
        installing.current = true;
        setProgress(1);
        setState('downloading');
        await new Promise<void>((resolve) => {
          let pct = 1;
          const timer = window.setInterval(() => {
            pct = Math.min(100, pct + 18);
            setProgress(pct);
            if (pct >= 100) {
              window.clearInterval(timer);
              resolve();
            }
          }, 90);
        });
        setState('installing');
        if (bridge?.openExternalUrl) bridge.openExternalUrl(currentCheck.apkDownloadUrl);
        else window.open(currentCheck.apkDownloadUrl, '_blank', 'noopener,noreferrer');
        installResetTimer.current = window.setTimeout(() => {
          installing.current = false;
          setState('idle');
        }, 2500);
      } catch (cause) {
        clearTimers();
        installing.current = false;
        writeLocal(INSTALL_STARTED_KEY, null);
        setError(
          cause instanceof Error ? cause.message : 'Ouverture du navigateur impossible. Réessayez.',
        );
        setState('error');
      }
    },
    [check, clearTimers],
  );

  useEffect(() => {
    void runCheck();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void runCheck();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [runCheck]);

  useEffect(() => {
    const onProgress = (event: Event) => {
      const detail = (event as CustomEvent<{ percent?: number }>).detail;
      if (typeof detail?.percent !== 'number') return;
      hasRealProgress.current = true;
      installing.current = true;
      if (creepTimer.current !== null) {
        window.clearInterval(creepTimer.current);
        creepTimer.current = null;
      }
      const next = Math.max(1, Math.min(100, Math.round(detail.percent)));
      setState((prev) => (prev === 'installing' ? prev : 'downloading'));
      setProgress((prev) => Math.max(prev, next));
    };

    const onInstalling = () => {
      clearTimers();
      hasRealProgress.current = true;
      installing.current = true;
      setProgress(100);
      setState('installing');
      installResetTimer.current = window.setTimeout(() => {
        installing.current = false;
      }, 6000);
    };

    const onDownloadError = (event: Event) => {
      clearTimers();
      installing.current = false;
      writeLocal(INSTALL_STARTED_KEY, null);
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      setError(detail?.message || 'Téléchargement de la mise à jour interrompu. Réessayez.');
      setState('error');
    };

    const onOpenTrigger = () => {
      void (async () => {
        if (installing.current) return;
        const fresh = check?.updateAvailable && check.apkDownloadUrl ? check : await runCheck(true);
        if (fresh?.updateAvailable && fresh.apkDownloadUrl) {
          await startInAppUpdate(fresh);
        }
      })();
    };

    window.addEventListener('wab-apk-download-progress', onProgress);
    window.addEventListener('wab-apk-installing', onInstalling);
    window.addEventListener('wab-apk-download-error', onDownloadError);
    window.addEventListener('wab-open-apk-update', onOpenTrigger);
    return () => {
      clearTimers();
      window.removeEventListener('wab-apk-download-progress', onProgress);
      window.removeEventListener('wab-apk-installing', onInstalling);
      window.removeEventListener('wab-apk-download-error', onDownloadError);
      window.removeEventListener('wab-open-apk-update', onOpenTrigger);
    };
  }, [check, clearTimers, runCheck, startInAppUpdate]);

  function dismiss() {
    clearTimers();
    installing.current = false;
    if (check?.remote) writeLocal(SNOOZE_KEY, apkBannerStamp(check.remote.versionCode));
    setState('idle');
    setError('');
  }

  if (state === 'idle' || state === 'checking' || !check?.remote) return null;
  const current = check.installed?.versionName ?? '—';
  const latest = check.remote.versionName;
  const displayProgress = state === 'installing' ? 100 : Math.max(1, progress);

  return (
    <aside
      role="region"
      aria-label="Mise à jour APK Rédaction"
      aria-live="polite"
      className="fixed inset-x-0 bottom-0 z-[95] px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:px-5"
    >
      <div className="mx-auto max-w-3xl overflow-hidden rounded-2xl border border-[#b8d3eb] bg-white text-[#123655] shadow-[0_14px_50px_rgba(4,36,73,0.3)] dark:border-[#4a688b] dark:bg-[#14243c] dark:text-white">
        <div className="h-1 bg-gradient-to-r from-[#0a447e] via-[#1676bc] to-[#ef008c]" />
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap sm:px-5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0c4b87]/10 text-[#0c4b87] dark:bg-white/10 dark:text-white">
            {state === 'downloading' ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
            ) : state === 'installing' ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" aria-hidden />
            ) : (
              <Smartphone className="h-5 w-5" aria-hidden />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">
              {state === 'downloading'
                ? 'Téléchargement de la mise à jour…'
                : state === 'installing'
                  ? 'Mise à jour prête à installer'
                  : 'Mise à jour APK Rédaction disponible'}
            </p>
            <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              Version {current} <ArrowRight className="h-3.5 w-3.5" aria-hidden /> {latest}
            </p>
            {check.remote.releaseNotes && state === 'available' && (
              <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                {check.remote.releaseNotes}
              </p>
            )}
          </div>
          {state === 'available' && (
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void startInAppUpdate()}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#0b4e8b] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#083e71] active:scale-[0.98]"
              >
                <Download className="h-4 w-4" aria-hidden />
                Mettre à jour
              </button>
              <button
                type="button"
                onClick={dismiss}
                aria-label="Plus tard : rappeler demain"
                title="Plus tard"
                className="rounded-full p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          {state === 'error' && (
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void startInAppUpdate()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#0b4e8b] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#083e71]"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                Réessayer
              </button>
              <button
                type="button"
                onClick={dismiss}
                aria-label="Fermer"
                className="rounded-full p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {(state === 'downloading' || state === 'installing') && (
          <div className="px-4 pb-3.5 sm:px-5">
            <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
              <span>
                {state === 'installing'
                  ? 'Ouverture de l’écran d’installation APK…'
                  : 'Téléchargement en cours dans l’application…'}
              </span>
              <span className="tabular-nums text-[#0b4e8b] dark:text-sky-300">
                {displayProgress}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuemin={1}
              aria-valuemax={100}
              aria-valuenow={displayProgress}
              aria-label="Téléchargement de l'APK"
              className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
            >
              <div
                className={`h-full rounded-full bg-gradient-to-r from-[#0a447e] via-[#1676bc] to-[#ef008c] transition-[width] duration-300 ease-out ${
                  state === 'installing' ? 'animate-pulse' : ''
                }`}
                style={{ width: `${displayProgress}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="px-4 pb-3 text-xs font-medium text-red-700 dark:text-red-300 sm:px-5">
            {error}
          </p>
        )}
      </div>
    </aside>
  );
}
