import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { isNativeCapacitorFromUserAgent } from './capacitor-detect';

export type InstalledAppVersion = {
  versionCode: number;
  versionName: string;
};

export type RemoteApkVersion = {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  releaseNotes?: string;
  releasedAt?: string;
};

export type AppUpdateCheckResult = {
  updateAvailable: boolean;
  installed: InstalledAppVersion | null;
  remote: RemoteApkVersion | null;
  apkDownloadUrl: string | null;
};

interface AppUpdatePlugin {
  getAppVersion(): Promise<InstalledAppVersion>;
  downloadAndInstall(options: { url: string }): Promise<void>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (event: { progress: number }) => void
  ): Promise<PluginListenerHandle>;
}

type AndroidUpdateBridge = {
  getAppVersionJson?: () => string;
  downloadAndInstallApkUpdate?: (url: string) => void;
  canInstallPackagesInApp?: () => boolean;
  showToast?: (message: string) => void;
  isInstalledFromPlayStore?: () => boolean;
  checkForAppUpdate?: () => void;
};

let appUpdatePlugin: AppUpdatePlugin | null = null;

function getAppUpdatePlugin(): AppUpdatePlugin {
  if (!appUpdatePlugin) {
    appUpdatePlugin = registerPlugin<AppUpdatePlugin>('AppUpdate');
  }
  return appUpdatePlugin;
}

function getAndroidUpdateBridge(): AndroidUpdateBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as Window & { AndroidBridge?: AndroidUpdateBridge }).AndroidBridge;
}

const APK_UPDATE_DISMISS_KEY = 'wab-apk-update-dismissed-code';

export function resolveApkAssetUrl(baseUrl: string, assetPath: string): string {
  const base = baseUrl.replace(/\/$/, '');
  if (/^https?:\/\//i.test(assetPath)) return assetPath;
  const path = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  return `${base}${path}`;
}

export async function getInstalledAppVersion(): Promise<InstalledAppVersion | null> {
  const bridge = getAndroidUpdateBridge();
  if (bridge?.getAppVersionJson) {
    try {
      const parsed = JSON.parse(bridge.getAppVersionJson()) as Partial<InstalledAppVersion>;
      if (typeof parsed.versionCode === 'number') {
        return {
          versionCode: parsed.versionCode,
          versionName: parsed.versionName ?? String(parsed.versionCode),
        };
      }
    } catch {
      // Repli Capacitor ci-dessous.
    }
  }

  if (!isNativeCapacitorFromUserAgent()) return null;
  try {
    return await getAppUpdatePlugin().getAppVersion();
  } catch {
    return null;
  }
}

export async function fetchRemoteApkVersion(versionUrl: string): Promise<RemoteApkVersion | null> {
  try {
    const res = await fetch(versionUrl, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<RemoteApkVersion>;
    if (typeof data.versionCode !== 'number' || !data.apkUrl) return null;
    return {
      versionCode: data.versionCode,
      versionName: data.versionName ?? String(data.versionCode),
      apkUrl: data.apkUrl,
      releaseNotes: data.releaseNotes,
      releasedAt: data.releasedAt,
    };
  } catch {
    return null;
  }
}

export function isApkUpdateDismissed(versionCode: number): boolean {
  if (typeof localStorage === 'undefined') return false;
  return localStorage.getItem(APK_UPDATE_DISMISS_KEY) === String(versionCode);
}

export function dismissApkUpdate(versionCode: number): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(APK_UPDATE_DISMISS_KEY, String(versionCode));
}

export async function checkForApkUpdate(options: {
  siteUrl: string;
  versionManifestUrl: string;
}): Promise<AppUpdateCheckResult> {
  const installed = await getInstalledAppVersion();
  const manifestUrl = resolveApkAssetUrl(options.siteUrl, options.versionManifestUrl);
  const remote = await fetchRemoteApkVersion(manifestUrl);

  if (!installed || !remote) {
    return {
      updateAvailable: false,
      installed,
      remote,
      apkDownloadUrl: null,
    };
  }

  const apkDownloadUrl = resolveApkAssetUrl(
    remote.apkUrl.startsWith('/downloads/') ? 'https://wab-infos.com' : options.siteUrl,
    remote.apkUrl
  );
  const cacheBustedUrl = apkDownloadUrl.includes('v=')
    ? apkDownloadUrl
    : `${apkDownloadUrl}${apkDownloadUrl.includes('?') ? '&' : '?'}v=${remote.versionCode}`;
  const updateAvailable = remote.versionCode > installed.versionCode;

  return {
    updateAvailable,
    installed,
    remote,
    apkDownloadUrl: cacheBustedUrl,
  };
}

export async function downloadAndInstallApkUpdate(
  apkUrl: string,
  onProgress?: (progress: number) => void
): Promise<void> {
  const bridge = getAndroidUpdateBridge();
  if (bridge?.downloadAndInstallApkUpdate) {
    if (prefersPlayStoreAppUpdate()) {
      bridge.checkForAppUpdate?.();
    } else {
      bridge.downloadAndInstallApkUpdate(apkUrl);
    }
    return;
  }

  let listener: PluginListenerHandle | undefined;
  if (onProgress) {
    listener = await getAppUpdatePlugin().addListener('downloadProgress', (event) => {
      onProgress(event.progress);
    });
  }

  try {
    await getAppUpdatePlugin().downloadAndInstall({ url: apkUrl });
  } finally {
    await listener?.remove();
  }
}

export function usesNativeAndroidUpdateBridge(): boolean {
  return Boolean(getAndroidUpdateBridge()?.downloadAndInstallApkUpdate);
}

/**
 * Les APK Rédaction < v25 (1.0.24) n’avaient pas REQUEST_INSTALL_PACKAGES dans leur AndroidManifest :
 * l’installation in-app y était refusée par Android. À partir de v25 (ou via canInstallPackagesInApp),
 * l’installation directe dans l’app est active.
 */
export function supportsDirectInAppApkInstall(installedVersionCode?: number): boolean {
  const bridge = getAndroidUpdateBridge();
  if (!bridge?.downloadAndInstallApkUpdate) return false;
  if (typeof bridge.canInstallPackagesInApp === 'function') {
    try {
      return Boolean(bridge.canInstallPackagesInApp());
    } catch {
      return false;
    }
  }
  return typeof installedVersionCode === 'number' && installedVersionCode >= 25;
}

export function prefersPlayStoreAppUpdate(): boolean {
  const bridge = getAndroidUpdateBridge();
  if (!bridge?.isInstalledFromPlayStore) return false;
  try {
    return bridge.isInstalledFromPlayStore();
  } catch {
    return false;
  }
}

export function triggerNativeAppUpdateCheck(): void {
  getAndroidUpdateBridge()?.checkForAppUpdate?.();
}

export function showNativeAndroidToast(message: string): void {
  const bridge = getAndroidUpdateBridge();
  if (bridge?.showToast) {
    bridge.showToast(message);
  }
}
