import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { StudyQuizLogoMark } from './MascotAndIcons';
import {
  downloadAndInstallUpdate,
  isNativeAndroidUpdaterAvailable,
  openUpdateInExternalBrowser,
  type AppUpdateReleaseInfo,
  type UpdateDownloadProgress,
} from '../services/appUpdater';

interface AppUpdateModalProps {
  open: boolean;
  currentVersionName: string;
  release: AppUpdateReleaseInfo | null;
  onClose: () => void;
}

function formatMegabytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0.0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AppUpdateModal({
  open,
  currentVersionName,
  release,
  onClose,
}: AppUpdateModalProps) {
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<UpdateDownloadProgress | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [installerLaunched, setInstallerLaunched] = useState(false);

  useEffect(() => {
    if (!open) {
      setInstalling(false);
      setProgress(null);
      setErrorMessage(null);
      setInstallerLaunched(false);
    }
  }, [open, release?.versionName]);

  if (!open || !release) return null;

  const isNativeAndroid = isNativeAndroidUpdaterAvailable();
  const canDismiss = !release.forceUpdate && !installing;

  const handleStartUpdate = async () => {
    setInstalling(true);
    setErrorMessage(null);
    setInstallerLaunched(false);
    setProgress({
      stage: 'connecting',
      percent: 0,
      downloadedBytes: 0,
      totalBytes: -1,
    });
    try {
      const result = await downloadAndInstallUpdate(release, (next) => {
        setProgress(next);
      });
      setInstallerLaunched(true);
      if (result.mode === 'web-download') {
        setProgress({ stage: 'done', percent: 100, downloadedBytes: 0, totalBytes: 0 });
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not download the update right now. Check your internet connection and retry.'
      );
    } finally {
      setInstalling(false);
    }
  };

  const progressStageLabel = (() => {
    if (!progress) return '';
    switch (progress.stage) {
      case 'permission':
        return 'Allow "Install unknown apps" in Android Settings...';
      case 'connecting':
        return 'Connecting to StudyQuiz AI release server...';
      case 'downloading':
        if (progress.totalBytes > 0) {
          return `Downloading v${release.versionName} · ${formatMegabytes(
            progress.downloadedBytes
          )} / ${formatMegabytes(progress.totalBytes)} (${progress.percent}%)`;
        }
        return `Downloading v${release.versionName} · ${formatMegabytes(progress.downloadedBytes)}`;
      case 'installing':
        return 'Opening Android Installer — tap "Update" to finish...';
      case 'done':
        return isNativeAndroid
          ? 'Android installer opened! Tap "Update" on the system prompt.'
          : 'Download started! Install the APK file to update StudyQuiz AI.';
      default:
        return 'Preparing update...';
    }
  })();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-update-modal-title"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-[#060414]/80 p-4 backdrop-blur-md"
    >
      <div className="glass-card relative w-full max-w-md overflow-hidden rounded-3xl border border-purple-500/40 bg-white shadow-[0_24px_70px_-18px_rgba(124,58,237,0.65)] dark:bg-[#100b2a]">
        {/* Top Glow Bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-fuchsia-500 via-purple-500 to-cyan-400" />

        {canDismiss && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close update popup"
            className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-indigo-200/80 dark:hover:bg-purple-900/50 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        <div className="p-6">
          {/* Header with real logo.png */}
          <div className="flex items-center gap-3.5">
            <StudyQuizLogoMark className="h-14 w-14 shrink-0" />
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-purple-600 dark:text-cyan-300">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New Update Available</span>
              </div>
              <h2
                id="app-update-modal-title"
                className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white"
              >
                StudyQuiz AI v{release.versionName}
              </h2>
              <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-indigo-200/75">
                Current: v{currentVersionName} → Latest: v{release.versionName}
              </p>
            </div>
          </div>

          {/* Release notes */}
          <div className="mt-5 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-purple-500/25 dark:bg-[#0b0820]">
            <p className="text-xs font-bold text-slate-900 dark:text-white">What&apos;s New</p>
            <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-600 dark:text-indigo-100/85">
              {release.releaseNotes.map((note, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Safe In-Place Update Assurance */}
          <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500 dark:text-indigo-200/75">
            <ShieldCheck
              className="h-4 w-4 shrink-0 text-cyan-500 dark:text-cyan-400"
              aria-hidden="true"
            />
            <span>
              Your saved quizzes, Weak Bank, and profile stay safe during update.
            </span>
          </div>

          {/* Live Download & Install Progress */}
          {progress && (installing || installerLaunched) && (
            <div className="mt-4 rounded-2xl border border-cyan-500/30 bg-cyan-500/10 p-3.5">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-cyan-800 dark:text-cyan-200">
                <span className="truncate">{progressStageLabel}</span>
                {progress.percent > 0 && (
                  <span className="shrink-0 font-mono tabular-nums">{progress.percent}%</span>
                )}
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-purple-950/90">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 via-purple-500 to-cyan-400 transition-all duration-200"
                  style={{
                    width: `${
                      progress.stage === 'connecting' || progress.stage === 'permission'
                        ? 15
                        : Math.max(8, progress.percent)
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Error state with direct fallback */}
          {errorMessage && (
            <div
              role="alert"
              className="mt-4 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-700 dark:text-rose-200"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{errorMessage}</p>
                  <button
                    type="button"
                    onClick={() => void openUpdateInExternalBrowser(release.releasePageUrl)}
                    className="mt-2 inline-flex items-center gap-1 font-semibold text-cyan-700 underline hover:text-cyan-600 dark:text-cyan-300"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Open Release Download Page</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row-reverse">
            <button
              type="button"
              disabled={installing}
              onClick={() => void handleStartUpdate()}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-fuchsia-600 via-purple-600 to-cyan-500 px-5 py-3 text-sm font-bold text-white shadow-[0_10px_28px_-8px_rgba(168,85,247,0.75)] transition hover:brightness-110 disabled:opacity-60"
            >
              {installing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>{progress?.stage === 'installing' ? 'Installing...' : 'Updating...'}</span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>{installerLaunched ? 'Install Again' : 'Update Now'}</span>
                </>
              )}
            </button>

            {canDismiss && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-purple-500/30 dark:bg-[#17113b] dark:text-indigo-100 dark:hover:bg-purple-900/40"
              >
                Later
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
