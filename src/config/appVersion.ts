export const APP_VERSION_NAME = '1.1.0';
export const APP_VERSION_CODE = 2;

export const GITHUB_REPO_OWNER = 'ashish7-sys';
export const GITHUB_REPO_NAME = 'Study-Quiz-Ai';

export const GITHUB_LATEST_RELEASE_API_URL = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;
export const REMOTE_VERSION_MANIFEST_URL = `https://raw.githubusercontent.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/main/public/version.json`;
export const DEFAULT_APK_DOWNLOAD_URL = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest/download/StudyQuiz-AI-signed.apk`;
export const DEFAULT_RELEASE_PAGE_URL = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;
export const DEFAULT_PRODUCTION_API_URL = 'https://studyquiz-ai-api.onrender.com';

/**
 * Normalizes version tags like "v1.2.3", "1.2", or "1.2.3-beta" into numeric tuples.
 */
export function parseSemver(version: string): number[] {
  const cleaned = String(version || '')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0]
    .split('+')[0];
  if (!cleaned) return [0, 0, 0];
  return cleaned
    .split('.')
    .map((part) => {
      const n = Number.parseInt(part.replace(/[^0-9]/g, ''), 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    })
    .slice(0, 4);
}

/**
 * Returns > 0 if versionA > versionB, < 0 if versionA < versionB, 0 if equal.
 */
export function compareSemver(versionA: string, versionB: string): number {
  const a = parseSemver(versionA);
  const b = parseSemver(versionB);
  const maxLen = Math.max(a.length, b.length, 3);
  for (let i = 0; i < maxLen; i += 1) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    if (va !== vb) return va - vb;
  }
  return 0;
}

export function isRemoteVersionNewer(
  installed: { versionName: string; versionCode: number },
  remote: { versionName: string; versionCode?: number }
): boolean {
  const semverDiff = compareSemver(remote.versionName, installed.versionName);
  if (semverDiff > 0) return true;
  if (semverDiff < 0) return false;
  if (
    typeof remote.versionCode === 'number' &&
    remote.versionCode > 0 &&
    installed.versionCode > 0
  ) {
    return remote.versionCode > installed.versionCode;
  }
  return false;
}
