import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { APK_INSTALL_WAIT_MS, APK_SNOOZE_MS, apkBannerStamp, isApkBannerTemporarilyHidden } from '../apps/redaction/src/lib/redaction/apk-update-banner.ts';

test('bandeau APK : Plus tard revient sous 24 h, une nouvelle version réapparaît immédiatement', () => {
  const now = Date.UTC(2026, 10, 4, 9);
  const dismissed = apkBannerStamp(25, now);
  assert.equal(isApkBannerTemporarilyHidden(25, dismissed, APK_SNOOZE_MS, now + 1000), true);
  assert.equal(isApkBannerTemporarilyHidden(26, dismissed, APK_SNOOZE_MS, now + 1000), false);
  assert.equal(isApkBannerTemporarilyHidden(25, dismissed, APK_SNOOZE_MS, now + APK_SNOOZE_MS), false);
});

test('bandeau APK : installation abandonnée réapparaît après une heure, ancien stockage ignoré', () => {
  const now = Date.UTC(2026, 10, 4, 9);
  assert.equal(isApkBannerTemporarilyHidden(25, apkBannerStamp(25, now), APK_INSTALL_WAIT_MS, now + APK_INSTALL_WAIT_MS - 1), true);
  assert.equal(isApkBannerTemporarilyHidden(25, apkBannerStamp(25, now), APK_INSTALL_WAIT_MS, now + APK_INSTALL_WAIT_MS), false);
  assert.equal(isApkBannerTemporarilyHidden(25, '25', APK_SNOOZE_MS, now), false);
  assert.equal(isApkBannerTemporarilyHidden(25, '{', APK_SNOOZE_MS, now), false);
});

test('mise à jour APK in-app sans quitter l’application, barre animée 1 à 100 % et déclencheur profil', async () => {
  const [banner, profileVersion, updateMgr, redactionManifest] = await Promise.all([
    readFile(new URL('../apps/redaction/src/components/pwa/native-app-update.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../apps/redaction/src/components/redaction/profile-app-version.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../apps/reader-android/android/app/src/main/java/com/wabinfos/app/UpdateManager.java', import.meta.url), 'utf8'),
    readFile(new URL('../apps/reader-android/android/app/src/redaction/AndroidManifest.xml', import.meta.url), 'utf8'),
  ]);
  assert.match(banner, /usesNativeAndroidUpdateBridge\(\)/);
  assert.match(banner, /supportsDirectInAppApkInstall\(/);
  assert.match(banner, /downloadAndInstallApkUpdate\(/);
  assert.match(banner, /wab-apk-download-progress/);
  assert.match(banner, /wab-apk-installing/);
  assert.match(banner, /wab-apk-download-error/);
  assert.match(banner, /wab-open-apk-update/);
  assert.match(banner, /transition-\[width\] duration-300/);
  assert.doesNotMatch(banner, /is\.gd\/kxlt0S/);
  assert.match(profileVersion, /wab-open-apk-update/);
  assert.match(updateMgr, /resetProgress\(\)/);
  assert.match(updateMgr, /reportDownloadError\(/);
  assert.match(redactionManifest, /REQUEST_INSTALL_PACKAGES/);
});
