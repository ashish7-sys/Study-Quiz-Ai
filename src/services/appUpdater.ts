import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import {
  APP_VERSION_CODE,
  APP_VERSION_NAME,
  DEFAULT_APK_DOWNLOAD_URL,
  DEFAULT_RELEASE_PAGE_URL,
  GITHUB_LATEST_RELEASE_API_URL,
  REMOTE_VERSION_MANIFEST_URL,
  compareSemver,
  isRemoteVersionNewer,
} from '../config/appVersion';
import { setDiscoveredApiBaseUrl } from './api';

export interface InstalledAppVersion {
  versionName: string;
  versionCode: number;
  packageName: string;
  platform: 'android-native' | 'web';
}

export interface AppUpdateReleaseInfo {
  versionName: string;
  versionCode?: number;
  apkUrl: string;
  releasePageUrl: string;
  publishedAt?: string;
  forceUpdate: boolean;
  releaseNotes: string[];
  source: 'github-release' | 'version-manifest' | 'merged';
}

export interface UpdateCheckResult {
  updateAvailable: boolean;
  installed: InstalledAppVersion;
  latest: AppUpdateReleaseInfo | null;
  checkedAt: string;
  offline: boolean;
}

export interface UpdateDownloadProgress {
  stage: 'permission' | 'connecting' | 'downloading' | 'installing' | 'done';
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
}

interface AppUpdaterPluginInterface {
  getAppVersion(): Promise<{ versionName: string; versionCode: number; packageName: string }>;
  canRequestPackageInstalls(): Promise<{ granted: boolean }>;
  requestInstallPermission(): Promise<{ granted: boolean }>;
  downloadAndInstallApk(options: { url: string }): Promise<{
    installedTriggered: boolean;
    sizeBytes: number;
    filePath: string;
  }>;
  openExternalUrl(options: { url: string }): Promise<{ opened: boolean }>;
  addListener(
    eventName: 'updateDownloadProgress',
    listenerFunc: (event: UpdateDownloadProgress) => void
  ): Promise<PluginListenerHandle>;
}

const AppUpdaterNative = registerPlugin<AppUpdaterPluginInterface>('AppUpdater');

export function isNativeAndroidUpdaterAvailable(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function getInstalledAppVersion(): Promise<InstalledAppVersion> {
  if (isNativeAndroidUpdaterAvailable()) {
    try {
      const info = await AppUpdaterNative.getAppVersion();
      return {
        versionName: String(info.versionName || APP_VERSION_NAME),
        versionCode: Number(info.versionCode) || APP_VERSION_CODE,
        packageName: info.packageName || 'com.studyquiz.ai',
        platform: 'android-native',
      };
    } catch {
      return {
        versionName: APP_VERSION_NAME,
        versionCode: APP_VERSION_CODE,
        packageName: 'com.studyquiz.ai',
        platform: 'android-native',
      };
    }
  }
  return {
    versionName: APP_VERSION_NAME,
    versionCode: APP_VERSION_CODE,
    packageName: 'com.studyquiz.ai',
    platform: 'web',
  };
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8000): Promise<T | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubLatestReleasePayload {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
}

interface RemoteVersionManifestPayload {
  versionName?: string;
  versionCode?: number;
  apkUrl?: string;
  releasePageUrl?: string;
  apiBaseUrl?: string;
  publishedAt?: string;
  forceUpdate?: boolean;
  releaseNotes?: string[] | string;
}

function parseReleaseNotesLines(raw: string[] | string | undefined): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((line) => String(line).replace(/^[-*•]\s*/, '').trim())
      .filter(Boolean)
      .slice(0, 6);
  }
  if (typeof raw === 'string') {
    return raw
      .split(/\r?\n/)
      .map((line) => line.replace(/^#+\s*/, '').replace(/^[-*•]\s*/, '').trim())
      .filter((line) => line.length >= 4)
      .slice(0, 6);
  }
  return [];
}

function normalizeHttpsUrl(url: unknown, fallback: string): string {
  const s = typeof url === 'string' ? url.trim() : '';
  return s.startsWith('https://') ? s : fallback;
}

function parseGitHubRelease(data: GitHubLatestReleasePayload | null): AppUpdateReleaseInfo | null {
  if (!data || data.draft || data.prerelease) return null;
  const rawVersion = String(data.tag_name || data.name || '').trim();
  const versionName = rawVersion.replace(/^v/i, '').trim();
  if (!versionName || !/\d/.test(versionName)) return null;

  const assets = Array.isArray(data.assets) ? data.assets : [];
  const apkAsset =
    assets.find(
      (a) =>
        typeof a.name === 'string' &&
        a.name.toLowerCase().endsWith('.apk') &&
        typeof a.browser_download_url === 'string' &&
        a.browser_download_url.startsWith('https://')
    ) ?? null;

  const apkUrl = normalizeHttpsUrl(apkAsset?.browser_download_url, DEFAULT_APK_DOWNLOAD_URL);
  const releasePageUrl = normalizeHttpsUrl(data.html_url, DEFAULT_RELEASE_PAGE_URL);
  const releaseNotes = parseReleaseNotesLines(data.body);

  return {
    versionName,
    apkUrl,
    releasePageUrl,
    publishedAt: data.published_at,
    forceUpdate: false,
    releaseNotes:
      releaseNotes.length > 0
        ? releaseNotes
        : ['Performance improvements, latest fixes, and new StudyQuiz AI features.'],
    source: 'github-release',
  };
}

function parseVersionManifest(data: RemoteVersionManifestPayload | null): AppUpdateReleaseInfo | null {
  if (!data || typeof data.versionName !== 'string') return null;
  const versionName = data.versionName.replace(/^v/i, '').trim();
  if (!versionName || !/\d/.test(versionName)) return null;

  const versionCode =
    typeof data.versionCode === 'number' && Number.isFinite(data.versionCode) && data.versionCode > 0
      ? Math.floor(data.versionCode)
      : undefined;

  const releaseNotes = parseReleaseNotesLines(data.releaseNotes);

  return {
    versionName,
    versionCode,
    apkUrl: normalizeHttpsUrl(data.apkUrl, DEFAULT_APK_DOWNLOAD_URL),
    releasePageUrl: normalizeHttpsUrl(data.releasePageUrl, DEFAULT_RELEASE_PAGE_URL),
    publishedAt: typeof data.publishedAt === 'string' ? data.publishedAt : undefined,
    forceUpdate: Boolean(data.forceUpdate),
    releaseNotes:
      releaseNotes.length > 0
        ? releaseNotes
        : ['Bug fixes, smoother performance, and the latest StudyQuiz AI improvements.'],
    source: 'version-manifest',
  };
}

function pickBestCandidate(
  gh: AppUpdateReleaseInfo | null,
  manifest: AppUpdateReleaseInfo | null
): AppUpdateReleaseInfo | null {
  if (!gh && !manifest) return null;
  if (gh && !manifest) return gh;
  if (!gh && manifest) return manifest;
  if (!gh || !manifest) return null;

  const cmp = compareSemver(gh.versionName, manifest.versionName);
  if (cmp > 0) {
    return gh;
  }
  if (cmp < 0) {
    return manifest;
  }
  // Same semantic version: merge GitHub Release direct APK URL with manifest versionCode/forceUpdate/notes
  return {
    versionName: manifest.versionName,
    versionCode: manifest.versionCode,
    apkUrl: gh.apkUrl !== DEFAULT_APK_DOWNLOAD_URL ? gh.apkUrl : manifest.apkUrl,
    releasePageUrl: gh.releasePageUrl || manifest.releasePageUrl,
    publishedAt: gh.publishedAt || manifest.publishedAt,
    forceUpdate: manifest.forceUpdate,
    releaseNotes: manifest.releaseNotes.length > 0 ? manifest.releaseNotes : gh.releaseNotes,
    source: 'merged',
  };
}

export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  const installed = await getInstalledAppVersion();
  const checkedAt = new Date().toISOString();

  const cacheBust = `t=${Date.now()}`;
  const [ghRes, manifestRes] = await Promise.all([
    fetchJsonWithTimeout<GitHubLatestReleasePayload>(GITHUB_LATEST_RELEASE_API_URL, 8000),
    fetchJsonWithTimeout<RemoteVersionManifestPayload>(`${REMOTE_VERSION_MANIFEST_URL}?${cacheBust}`, 8000),
  ]);

  if (manifestRes && typeof manifestRes.apiBaseUrl === 'string' && manifestRes.apiBaseUrl.trim()) {
    setDiscoveredApiBaseUrl(manifestRes.apiBaseUrl);
  }

  const ghCandidate = parseGitHubRelease(ghRes);
  const manifestCandidate = parseVersionManifest(manifestRes);

  if (!ghCandidate && !manifestCandidate) {
    return {
      updateAvailable: false,
      installed,
      latest: null,
      checkedAt,
      offline: true,
    };
  }

  const best = pickBestCandidate(ghCandidate, manifestCandidate);
  const updateAvailable = best ? isRemoteVersionNewer(installed, best) : false;

  return {
    updateAvailable,
    installed,
    latest: best,
    checkedAt,
    offline: false,
  };
}

export async function downloadAndInstallUpdate(
  release: AppUpdateReleaseInfo,
  onProgress?: (progress: UpdateDownloadProgress) => void
): Promise<{ mode: 'android-installer' | 'web-download' }> {
  const apkUrl = normalizeHttpsUrl(release.apkUrl, DEFAULT_APK_DOWNLOAD_URL);

  if (!isNativeAndroidUpdaterAvailable()) {
    onProgress?.({ stage: 'downloading', percent: 100, downloadedBytes: 0, totalBytes: 0 });
    const link = document.createElement('a');
    link.href = apkUrl;
    link.setAttribute('download', `StudyQuiz-AI-v${release.versionName}.apk`);
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
    onProgress?.({ stage: 'done', percent: 100, downloadedBytes: 0, totalBytes: 0 });
    return { mode: 'web-download' };
  }

  // Step 1: Ensure Android "Install unknown apps" permission is granted
  const permCheck = await AppUpdaterNative.canRequestPackageInstalls();
  if (!permCheck.granted) {
    onProgress?.({ stage: 'permission', percent: 0, downloadedBytes: 0, totalBytes: -1 });
    const requested = await AppUpdaterNative.requestInstallPermission();
    if (!requested.granted) {
      throw new Error(
        'Please enable "Allow from this source" in Android Install Unknown Apps settings, then tap Update Now again.'
      );
    }
  }

  // Step 2: Subscribe to live native download progress and download + open Android PackageInstaller
  let listenerHandle: PluginListenerHandle | null = null;
  try {
    listenerHandle = await AppUpdaterNative.addListener('updateDownloadProgress', (evt) => {
      onProgress?.(evt);
    });
  } catch {
    listenerHandle = null;
  }

  try {
    onProgress?.({ stage: 'connecting', percent: 0, downloadedBytes: 0, totalBytes: -1 });
    await AppUpdaterNative.downloadAndInstallApk({ url: apkUrl });
    onProgress?.({ stage: 'done', percent: 100, downloadedBytes: 0, totalBytes: 0 });
    return { mode: 'android-installer' };
  } finally {
    if (listenerHandle) {
      await listenerHandle.remove().catch(() => {});
    }
  }
}

export async function openUpdateInExternalBrowser(url: string): Promise<void> {
  const safeUrl = normalizeHttpsUrl(url, DEFAULT_RELEASE_PAGE_URL);
  if (isNativeAndroidUpdaterAvailable()) {
    await AppUpdaterNative.openExternalUrl({ url: safeUrl });
    return;
  }
  const link = document.createElement('a');
  link.href = safeUrl;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();
}
