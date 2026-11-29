import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  Bell,
  BookOpen,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Cloud,
  Cpu,
  Database,
  Download,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Scan,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import type {
  AiPoolRuntimeInfo,
  AiRouterSettings,
  AppSettings,
  ModelPoolId,
  StudyProfileStats,
} from '../types';
import {
  api,
  getActiveApiBaseUrl,
  testApiServerConnection,
} from '../services/api';
import { DEFAULT_PRODUCTION_API_URL } from '../config/appVersion';
import { LearnAboutModal } from './LearnAboutModal';

interface SettingsViewProps {
  settings: AppSettings;
  stats: StudyProfileStats | null;
  cloudUser: FirebaseUser | null;
  cloudSyncing: boolean;
  cloudError: string | null;
  onSignOutGoogle: () => Promise<void>;
  onResendVerification?: () => Promise<void>;
  onCheckEmailVerified?: () => Promise<boolean>;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onUpdateUserProfile: (name: string, studentClass: string) => Promise<void>;
  onResetProfile: () => Promise<void>;
  onDownloadBackup: () => Promise<void>;
  onRestoreBackupFile: (file: File) => Promise<void>;
  onOpenAdminVault: () => void;
  onTestFloatingOrb: () => void;
  appVersionName: string;
  checkingForUpdate: boolean;
  updateStatusMessage: string | null;
  onCheckForUpdates: () => Promise<void>;
}

export function SettingsView({
  settings,
  stats,
  cloudUser,
  cloudSyncing,
  cloudError,
  onSignOutGoogle,
  onResendVerification,
  onCheckEmailVerified,
  onUpdateSettings,
  onUpdateUserProfile,
  onResetProfile,
  onDownloadBackup,
  onRestoreBackupFile,
  onOpenAdminVault,
  onTestFloatingOrb,
  appVersionName,
  checkingForUpdate,
  updateStatusMessage,
  onCheckForUpdates,
}: SettingsViewProps) {
  const [nameInput, setNameInput] = useState(
    () => stats?.userName?.trim() || cloudUser?.displayName?.trim() || 'Student'
  );
  const [classInput, setClassInput] = useState(
    () => stats?.studentClass?.trim() || 'Class 10 (Board Exam)'
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [confirmResetProfile, setConfirmResetProfile] = useState(false);
  const [showLearnModal, setShowLearnModal] = useState(false);
  const [showAdvancedAddModel, setShowAdvancedAddModel] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  // Sync profile inputs whenever stats load or change
  useEffect(() => {
    if (stats?.userName?.trim()) {
      setNameInput(stats.userName.trim());
    }
    if (stats?.studentClass?.trim()) {
      setClassInput(stats.studentClass.trim());
    }
  }, [stats?.userName, stats?.studentClass]);

  // Extensible Multi-Model AI Router state
  const [pools, setPools] = useState<AiPoolRuntimeInfo[]>([]);
  const [routerLoading, setRouterLoading] = useState(false);
  const [routerSaving, setRouterSaving] = useState(false);
  const [expandedPools, setExpandedPools] = useState<Record<string, boolean>>({
    vision_quiz: true,
    live_unlimited: false,
    text_high_quota: false,
    embeddings: false,
    tts_audio: false,
  });
  const [customModelId, setCustomModelId] = useState('gemini-3.5-flash-lite');
  const [customModelLabel, setCustomModelLabel] = useState('Gemini 3.5 Flash Lite');
  const [customModelPool, setCustomModelPool] = useState<ModelPoolId>('vision_quiz');
  const activeCloudBackendUrl = getActiveApiBaseUrl() || DEFAULT_PRODUCTION_API_URL;
  const [testingApiServer, setTestingApiServer] = useState(false);
  const [apiServerConnected, setApiServerConnected] = useState<boolean | null>(null);

  const fetchAiRouterState = useCallback(async () => {
    setRouterLoading(true);
    try {
      const res = await api.getAiModels();
      setPools(res.pools);
    } catch {
      // Offline or local-only mode: keep pools empty cleanly without showing an error banner
      setPools([]);
    } finally {
      setRouterLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAiRouterState();
  }, [fetchAiRouterState]);

  const getCurrentRouterConfig = (): AiRouterSettings => ({
    disabledPools: [...(settings.aiRouter?.disabledPools ?? [])],
    disabledModelIds: [...(settings.aiRouter?.disabledModelIds ?? [])],
    customModels: [...(settings.aiRouter?.customModels ?? [])],
  });

  const saveAiRouterConfig = async (nextConfig: AiRouterSettings, successMsg: string) => {
    setRouterSaving(true);
    setErrorMessage(null);
    try {
      const res = await api.updateAiModels({ aiRouter: nextConfig });
      setPools(res.pools);
      await onUpdateSettings({ aiRouter: res.settings.aiRouter });
      flashStatus(successMsg);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not update AI model configuration.'
      );
    } finally {
      setRouterSaving(false);
    }
  };

  const handleTogglePool = async (poolId: ModelPoolId, currentlyEnabled: boolean) => {
    const cfg = getCurrentRouterConfig();
    const disabled = new Set(cfg.disabledPools);
    if (currentlyEnabled) {
      disabled.add(poolId);
    } else {
      disabled.delete(poolId);
    }
    await saveAiRouterConfig(
      { ...cfg, disabledPools: Array.from(disabled) },
      currentlyEnabled ? 'Model pool paused.' : 'Model pool enabled.'
    );
  };

  const handleToggleModel = async (modelId: string, currentlyEnabled: boolean) => {
    const cfg = getCurrentRouterConfig();
    const disabled = new Set(cfg.disabledModelIds);
    if (currentlyEnabled) {
      disabled.add(modelId);
    } else {
      disabled.delete(modelId);
    }
    const updatedCustom = cfg.customModels.map((m) =>
      m.id === modelId ? { ...m, enabled: !currentlyEnabled } : m
    );
    await saveAiRouterConfig(
      {
        ...cfg,
        disabledModelIds: Array.from(disabled),
        customModels: updatedCustom,
      },
      currentlyEnabled ? `Disabled ${modelId}.` : `Enabled ${modelId}.`
    );
  };

  const handleAddCustomModel = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedId = customModelId.trim();
    if (!trimmedId) return;
    const cfg = getCurrentRouterConfig();
    if (cfg.customModels.some((m) => m.id.toLowerCase() === trimmedId.toLowerCase())) {
      setErrorMessage(`Model "${trimmedId}" is already in your custom list.`);
      return;
    }
    const nextEntry = {
      id: trimmedId,
      label: customModelLabel.trim() || trimmedId,
      pool: customModelPool,
      quotaLabel: 'Custom Free-Tier',
      enabled: true,
    };
    await saveAiRouterConfig(
      { ...cfg, customModels: [...cfg.customModels, nextEntry] },
      `Added custom model "${nextEntry.label}".`
    );
    setCustomModelId('');
    setCustomModelLabel('');
    setExpandedPools((prev) => ({ ...prev, [customModelPool]: true }));
  };

  const handleRemoveCustomModel = async (modelId: string) => {
    const cfg = getCurrentRouterConfig();
    await saveAiRouterConfig(
      {
        ...cfg,
        customModels: cfg.customModels.filter((m) => m.id !== modelId),
        disabledModelIds: cfg.disabledModelIds.filter((id) => id !== modelId),
      },
      `Removed custom model "${modelId}".`
    );
  };

  const handleResetCooldowns = async () => {
    setRouterSaving(true);
    setErrorMessage(null);
    try {
      const res = await api.updateAiModels({ clearCooldowns: true });
      setPools(res.pools);
      flashStatus('All model cooldown timers cleared.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to clear cooldowns.');
    } finally {
      setRouterSaving(false);
    }
  };

  const flashStatus = (msg: string) => {
    setErrorMessage(null);
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage(null), 3500);
  };

  const handleTestCloudBackend = async () => {
    setErrorMessage(null);
    setTestingApiServer(true);
    try {
      const check = await testApiServerConnection(getActiveApiBaseUrl());
      if (check.ok) {
        setApiServerConnected(true);
        flashStatus(`StudyQuiz AI Cloud Backend is online (${check.latencyMs}ms).`);
        void fetchAiRouterState();
      } else {
        setApiServerConnected(false);
        setErrorMessage(
          check.error || 'Cloud server is waking up — please tap Test Connection again in a few seconds.'
        );
      }
    } finally {
      setTestingApiServer(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    const trimmedClass = classInput.trim();
    if (!trimmed) return;
    setSavingName(true);
    try {
      await onUpdateUserProfile(trimmed, trimmedClass);
      flashStatus('Profile name & class updated successfully.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingName(false);
    }
  };

  const handleRestoreChange = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      await onRestoreBackupFile(files[0]);
      flashStatus('Backup restored successfully.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not restore backup file.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pt-4 pb-28 sm:px-6 lg:px-8 lg:pb-24">
      <div className="mb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h1>
        <p className="mt-1 text-xs text-slate-600 dark:text-indigo-200/75 sm:text-sm">
          Customize your profile, AI quiz generator, capture intervals, floating orb behavior, theme, and data backups.
        </p>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="mb-4 flex items-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mb-4 rounded-2xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-200"
        >
          {errorMessage}
        </div>
      )}

      <div className="space-y-4">
        {/* 0. Connected Cloud Account (Shown ONLY when signed in — zero login nags if skipped) */}
        {cloudUser && (
          <section className="glass-card rounded-3xl border border-cyan-500/30 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-500 dark:text-emerald-300">
                  <Cloud className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Cloud Account Connected
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-indigo-200/80">
                    Signed in as{' '}
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {cloudUser.displayName || cloudUser.email}
                    </span>{' '}
                    ({cloudUser.email}).{' '}
                    {cloudUser.emailVerified
                      ? "Your My Quizzes, scores, Weak Bank mastery, and Others' Quizzes sync live with Firebase Cloud."
                      : 'Verify your email link to enable live cloud sync across devices.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={cloudSyncing}
                onClick={() => void onSignOutGoogle()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-purple-500/30 dark:bg-[#120d2f] dark:text-indigo-100 dark:hover:bg-purple-900/40"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>

            {!cloudUser.emailVerified && onResendVerification && onCheckEmailVerified && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3 dark:border-purple-500/20">
                <button
                  type="button"
                  onClick={() => {
                    void onCheckEmailVerified().then((ok) => {
                      if (ok) flashStatus('Email verified! Firebase Cloud Sync is now active.');
                      else flashStatus('Not verified yet — click the link in your inbox first.');
                    });
                  }}
                  className="rounded-lg bg-cyan-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-cyan-500"
                >
                  I&apos;ve Verified
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void onResendVerification()
                      .then(() => flashStatus(`Verification email sent to ${cloudUser.email}.`))
                      .catch((e) => setErrorMessage(e instanceof Error ? e.message : 'Could not send email.'));
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-purple-500/30 dark:bg-[#120d2f] dark:text-indigo-100"
                >
                  Resend Verification Email
                </button>
              </div>
            )}

            {cloudError && (
              <p className="mt-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-300">
                {cloudError}
              </p>
            )}
          </section>
        )}

        {/* 1. Profile Settings */}
        <section className="glass-card rounded-3xl p-5">
          <div className="mb-4 flex items-center gap-2.5">
            <User className="h-4 w-4 text-purple-500 dark:text-purple-400" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Profile Settings
            </h2>
          </div>

          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="settings-name-input"
                  className="mb-1 block text-xs font-medium text-slate-600 dark:text-indigo-200/80"
                >
                  Your Display Name
                </label>
                <input
                  id="settings-name-input"
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-purple-500 focus:outline-none dark:border-purple-500/25 dark:bg-[#0d0a26] dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-class-input"
                  className="mb-1 block text-xs font-medium text-slate-600 dark:text-indigo-200/80"
                >
                  Class / Board / Target Exam
                </label>
                <input
                  id="settings-class-input"
                  type="text"
                  value={classInput}
                  onChange={(e) => setClassInput(e.target.value)}
                  placeholder="e.g., Class 10 (Bihar Board), JEE Advanced"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-purple-500 focus:outline-none dark:border-purple-500/25 dark:bg-[#0d0a26] dark:text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-500 dark:text-indigo-200/70">
                AI prioritizes your class syllabus for accuracy while still answering questions from any class or exam.
              </p>
              <button
                type="submit"
                disabled={savingName || !nameInput.trim()}
                className="rounded-xl bg-purple-600 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-50 whitespace-nowrap"
              >
                {savingName ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3.5 text-xs dark:border-purple-500/20">
            <span className="text-slate-500 dark:text-indigo-200/70">
              Your name is asked only once on first launch unless you explicitly reset your profile.
            </span>
            {confirmResetProfile ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmResetProfile(false);
                    void onResetProfile();
                  }}
                  className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetProfile(false)}
                  className="rounded-lg px-2.5 py-1.5 text-xs text-slate-500 dark:text-indigo-200"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmResetProfile(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-rose-400 hover:text-rose-600 dark:border-purple-500/30 dark:text-indigo-200 dark:hover:text-rose-300"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset Profile</span>
              </button>
            )}
          </div>
        </section>

        {/* 2. AI Model Configuration & Extensible Multi-Model Router */}
        <section className="glass-card rounded-3xl p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Cpu className="h-4 w-4 text-cyan-500 dark:text-cyan-400" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                AI Model Configuration &amp; Router
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void fetchAiRouterState()}
                disabled={routerLoading || routerSaving}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-cyan-400 disabled:opacity-50 dark:border-purple-500/30 dark:bg-[#0d0a26] dark:text-indigo-200"
              >
                <RefreshCw
                  className={`h-3 w-3 ${routerLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => void handleResetCooldowns()}
                disabled={routerSaving}
                className="inline-flex items-center gap-1 rounded-xl bg-purple-600/20 px-2.5 py-1.5 text-[11px] font-semibold text-purple-600 hover:bg-purple-600/30 disabled:opacity-50 dark:text-purple-200"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset Cooldowns</span>
              </button>
            </div>
          </div>

          <div className="space-y-4 text-xs">
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-purple-500/20 dark:bg-[#0d0a26]">
              <p className="font-semibold text-slate-900 dark:text-white">
                Extensible 5-Pool Free-Tier Router · Automatic 60s Cooldown Fallback
              </p>
              <p className="mt-1 text-slate-500 dark:text-indigo-200/75">
                Routes Vision Quiz Extraction, High-Quota Text, Live Unlimited Full Explain, Embeddings, and Hindi Audio across free-tier models in priority order. If any model hits rate limits or high demand, it enters a 60s cooldown and fails over immediately. Paid/0-quota models are blocked automatically.
              </p>
            </div>

            {/* Pre-Configured StudyQuiz AI Cloud Backend (Zero user setup needed) */}
            <div className="rounded-2xl border border-cyan-500/30 bg-slate-50/70 p-3.5 dark:border-cyan-500/30 dark:bg-[#0d0a26]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      StudyQuiz AI Cloud Engine
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      <span>{apiServerConnected === false ? 'Waking Up' : 'Pre-Connected'}</span>
                    </span>
                  </div>
                  <p className="mt-1 truncate font-mono text-[10px] text-slate-500 dark:text-cyan-300/80">
                    {activeCloudBackendUrl}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={testingApiServer}
                  onClick={() => void handleTestCloudBackend()}
                  className="rounded-xl bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-60 whitespace-nowrap"
                >
                  {testingApiServer ? 'Testing...' : 'Test Connection'}
                </button>
              </div>
              <p className="mt-2 text-[11px] text-slate-500 dark:text-indigo-200/75">
                Pre-configured for Floating Ball 5s Dual-AI scanning (Pool A + Unlimited Live API) and StudyQuiz AI Chat. Saved quizzes, CBT exams, flashcards, and Weak Bank work 100% offline.
              </p>
            </div>

            {/* Pools Accordion */}
            <div className="space-y-2.5">
              {pools.map((pool) => {
                const isExpanded = Boolean(expandedPools[pool.id]);
                const enabledCount = pool.models.filter((m) => m.enabled).length;
                const coolingCount = pool.models.filter((m) => m.cooldownRemainingSec > 0).length;
                return (
                  <div
                    key={pool.id}
                    className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white/80 dark:border-purple-500/25 dark:bg-[#0d0a26]"
                  >
                    <div className="flex items-center justify-between gap-3 px-3.5 py-3">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPools((prev) => ({ ...prev, [pool.id]: !isExpanded }))
                        }
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {pool.name}
                            </span>
                            <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-cyan-300/80">
                              {enabledCount}/{pool.models.length} active
                            </span>
                            {coolingCount > 0 && (
                              <span className="font-mono text-[10px] tabular-nums text-amber-600 dark:text-amber-300">
                                · {coolingCount} cooling
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-indigo-200/70">
                            {pool.description}
                          </p>
                        </div>
                      </button>

                      <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-indigo-200">
                        <input
                          type="checkbox"
                          checked={pool.enabled}
                          disabled={routerSaving}
                          onChange={() => void handleTogglePool(pool.id, pool.enabled)}
                          className="h-4 w-4 accent-purple-500"
                        />
                        <span>{pool.enabled ? 'On' : 'Off'}</span>
                      </label>
                    </div>

                    {isExpanded && (
                      <ul className="divide-y divide-slate-200/70 border-t border-slate-200/70 dark:divide-purple-500/15 dark:border-purple-500/20">
                        {pool.models.map((m, idx) => (
                          <li
                            key={`${pool.id}-${m.id}`}
                            className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-[11px]"
                          >
                            <div className="flex min-w-0 flex-1 items-start gap-2.5">
                              <input
                                type="checkbox"
                                checked={m.enabled}
                                disabled={routerSaving || !pool.enabled}
                                aria-label={`Toggle ${m.label}`}
                                onChange={() => void handleToggleModel(m.id, m.enabled)}
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-cyan-500"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono text-[10px] text-slate-400">
                                    #{idx + 1}
                                  </span>
                                  <span className="font-semibold text-slate-800 dark:text-white">
                                    {m.label}
                                  </span>
                                  <span className="font-mono text-[10px] text-slate-500 dark:text-indigo-300/70">
                                    ({m.id})
                                  </span>
                                  {m.isCustom && (
                                    <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-600 dark:text-cyan-300">
                                      Custom
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 text-[10px] text-slate-500 dark:text-indigo-200/65">
                                  {m.quotaLabel} · {m.role}
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              {m.cooldownRemainingSec > 0 ? (
                                <span
                                  title={m.lastError ?? 'Temporarily cooling down'}
                                  className="font-mono text-[10px] font-semibold tabular-nums text-amber-600 dark:text-amber-300"
                                >
                                  Cooldown {m.cooldownRemainingSec}s
                                </span>
                              ) : (
                                <span className="font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  {m.enabled && pool.enabled ? 'Ready' : 'Paused'}
                                </span>
                              )}

                              {m.isCustom && (
                                <button
                                  type="button"
                                  disabled={routerSaving}
                                  onClick={() => void handleRemoveCustomModel(m.id)}
                                  aria-label={`Remove custom model ${m.id}`}
                                  className="rounded-lg p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Collapsible Advanced: Add Custom Free-Tier Model (hidden by default so Settings has zero empty fields) */}
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 dark:border-purple-500/25 dark:bg-[#0d0a26]/80">
              <button
                type="button"
                onClick={() => setShowAdvancedAddModel((prev) => !prev)}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 dark:text-indigo-100"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Plus className="h-3.5 w-3.5 text-purple-500" aria-hidden="true" />
                  <span>Advanced: Add Custom Free-Tier Model</span>
                </span>
                {showAdvancedAddModel ? (
                  <ChevronUp className="h-4 w-4 text-slate-400" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
                )}
              </button>

              {showAdvancedAddModel && (
                <form
                  onSubmit={(e) => void handleAddCustomModel(e)}
                  className="border-t border-slate-200/70 p-3.5 dark:border-purple-500/20"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                    <input
                      type="text"
                      value={customModelId}
                      onChange={(e) => setCustomModelId(e.target.value)}
                      placeholder="gemini-3.5-flash-lite"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-purple-500 focus:outline-none dark:border-purple-500/25 dark:bg-[#130f33] dark:text-white sm:col-span-2"
                    />
                    <input
                      type="text"
                      value={customModelLabel}
                      onChange={(e) => setCustomModelLabel(e.target.value)}
                      placeholder="Gemini 3.5 Flash Lite"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-purple-500 focus:outline-none dark:border-purple-500/25 dark:bg-[#130f33] dark:text-white"
                    />
                    <select
                      value={customModelPool}
                      onChange={(e) => setCustomModelPool(e.target.value as ModelPoolId)}
                      aria-label="Target model pool"
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-900 dark:border-purple-500/25 dark:bg-[#130f33] dark:text-white"
                    >
                      <option value="vision_quiz">Pool A: Vision &amp; Quiz</option>
                      <option value="text_high_quota">Pool B: High-Quota Text</option>
                      <option value="live_unlimited">Pool C: Live API</option>
                      <option value="embeddings">Pool D: Embeddings</option>
                      <option value="tts_audio">Pool E: Hindi Audio TTS</option>
                    </select>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-indigo-200/70">
                      Zero-quota paid models are automatically rejected for safety.
                    </span>
                    <button
                      type="submit"
                      disabled={routerSaving || !customModelId.trim()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add Model</span>
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="questions-per-capture" className="font-medium text-slate-700 dark:text-indigo-100">
                  Questions generated per capture batch
                </label>
                <span className="font-mono font-bold tabular-nums text-purple-600 dark:text-purple-300">
                  {settings.questionsPerCapture} Qs
                </span>
              </div>
              <input
                id="questions-per-capture"
                type="range"
                min={2}
                max={8}
                step={1}
                value={settings.questionsPerCapture}
                onChange={(e) =>
                  void onUpdateSettings({ questionsPerCapture: Number(e.target.value) })
                }
                className="w-full accent-purple-500"
              />
            </div>
          </div>
        </section>

        {/* 3. Capture & Camera Settings */}
        <section className="glass-card rounded-3xl p-5">
          <div className="mb-4 flex items-center gap-2.5">
            <Camera className="h-4 w-4 text-sky-500 dark:text-sky-400" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Screen &amp; Camera Capture Settings
            </h2>
          </div>

          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="capture-interval-setting" className="mb-1.5 block font-medium text-slate-700 dark:text-indigo-100">
                  Screen Study Scan Interval
                </label>
                <select
                  id="capture-interval-setting"
                  value={settings.captureIntervalSec}
                  onChange={(e) =>
                    void onUpdateSettings({ captureIntervalSec: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 dark:border-purple-500/25 dark:bg-[#0d0a26] dark:text-white"
                >
                  <option value={5}>Every 5 seconds (Recommended · Dual AI)</option>
                  <option value={6}>Every 6 seconds</option>
                  <option value={10}>Every 10 seconds</option>
                  <option value={15}>Every 15 seconds</option>
                  <option value={20}>Every 20 seconds</option>
                  <option value={30}>Every 30 seconds</option>
                </select>
              </div>

              <div>
                <label htmlFor="camera-interval-setting" className="mb-1.5 block font-medium text-slate-700 dark:text-indigo-100">
                  Camera Auto-Scan Interval
                </label>
                <select
                  id="camera-interval-setting"
                  value={settings.cameraAutoScanIntervalSec}
                  onChange={(e) =>
                    void onUpdateSettings({ cameraAutoScanIntervalSec: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 dark:border-purple-500/25 dark:bg-[#0d0a26] dark:text-white"
                >
                  <option value={5}>Every 5 seconds</option>
                  <option value={8}>Every 8 seconds (Recommended)</option>
                  <option value={12}>Every 12 seconds</option>
                  <option value={20}>Every 20 seconds</option>
                </select>
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-purple-500/20 dark:bg-[#0d0a26]">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  Only send changed slides/pages to AI
                </p>
                <p className="mt-0.5 text-slate-500 dark:text-indigo-200/75">
                  Skips static unchanged frames automatically to avoid duplicate questions and save AI quota.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.autoDetectChangesOnly}
                onChange={(e) =>
                  void onUpdateSettings({ autoDetectChangesOnly: e.target.checked })
                }
                className="h-4 w-4 accent-purple-500"
              />
            </label>
          </div>
        </section>

        {/* 4. Floating AI Orb Customization */}
        <section className="glass-card rounded-3xl p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Scan className="h-4 w-4 text-fuchsia-500 dark:text-fuchsia-400" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Floating AI Question Finder Orb
              </h2>
            </div>
            <button
              type="button"
              onClick={onTestFloatingOrb}
              className="rounded-xl bg-purple-600/20 px-3 py-1.5 text-xs font-semibold text-purple-600 hover:bg-purple-600/30 dark:text-purple-300"
            >
              Launch / Preview Orb
            </button>
          </div>

          <div className="space-y-4 text-xs">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="orb-idle-timeout" className="font-medium text-slate-700 dark:text-indigo-100">
                  Idle Opacity Timeout (fades to {Math.round(settings.orbIdleOpacity * 100)}% after no touch)
                </label>
                <span className="font-mono font-bold tabular-nums text-cyan-600 dark:text-cyan-300">
                  {settings.orbIdleTimeoutSec}s
                </span>
              </div>
              <input
                id="orb-idle-timeout"
                type="range"
                min={2}
                max={30}
                step={1}
                value={settings.orbIdleTimeoutSec}
                onChange={(e) =>
                  void onUpdateSettings({ orbIdleTimeoutSec: Number(e.target.value) })
                }
                className="w-full accent-cyan-500"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1.5 font-medium text-slate-700 dark:text-indigo-100">Orb Size</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['sm', 'md', 'lg'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => void onUpdateSettings({ orbSize: sz })}
                      className={`rounded-xl py-2 text-xs font-semibold capitalize transition-colors ${
                        settings.orbSize === sz
                          ? 'bg-purple-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-600 dark:border-purple-500/25 dark:bg-[#0d0a26] dark:text-indigo-200'
                      }`}
                    >
                      {sz === 'sm' ? 'Small' : sz === 'md' ? 'Medium' : 'Large'}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-purple-500/20 dark:bg-[#0d0a26]">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Rotating Neon Ring Glow
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-indigo-200/70">
                    Active state visual ring
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.orbGlowEnabled}
                  onChange={(e) => void onUpdateSettings({ orbGlowEnabled: e.target.checked })}
                  className="h-4 w-4 accent-purple-500"
                />
              </label>
            </div>
          </div>
        </section>

        {/* 5. Theme, Notifications & Privacy */}
        <section className="glass-card rounded-3xl p-5">
          <div className="mb-4 flex items-center gap-2.5">
            <Shield className="h-4 w-4 text-emerald-500 dark:text-emerald-400" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Appearance, Notifications &amp; Privacy
            </h2>
          </div>

          <div className="space-y-3 text-xs">
            {/* Theme Selector */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-purple-500/20 dark:bg-[#0d0a26]">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">App Theme</p>
                <p className="text-slate-500 dark:text-indigo-200/75">
                  Futuristic Midnight Dark (recommended) or Daylight Light
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void onUpdateSettings({ theme: 'dark' })}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-semibold ${
                    settings.theme === 'dark'
                      ? 'bg-purple-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 dark:border-purple-500/25 dark:bg-transparent dark:text-indigo-200'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Dark</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onUpdateSettings({ theme: 'light' })}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-semibold ${
                    settings.theme === 'light'
                      ? 'bg-purple-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 dark:border-purple-500/25 dark:bg-transparent dark:text-indigo-200'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Light</span>
                </button>
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-purple-500/20 dark:bg-[#0d0a26]">
              <div className="flex items-start gap-2.5">
                <Bell className="mt-0.5 h-4 w-4 shrink-0 text-purple-400" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Study &amp; Extraction Notifications
                  </p>
                  <p className="text-slate-500 dark:text-indigo-200/75">
                    Show alerts when new Hindi questions are added to your quiz files.
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.notificationsEnabled}
                onChange={(e) =>
                  void onUpdateSettings({ notificationsEnabled: e.target.checked })
                }
                className="h-4 w-4 accent-purple-500"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-purple-500/20 dark:bg-[#0d0a26]">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  Share generated quizzes in &ldquo;Others&apos; Quizzes&rdquo;
                </p>
                <p className="text-slate-500 dark:text-indigo-200/75">
                  When ON, quizzes you generate via screen casting or camera can also help other learners.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.autoShareQuizzes}
                onChange={(e) => void onUpdateSettings({ autoShareQuizzes: e.target.checked })}
                className="h-4 w-4 accent-purple-500"
              />
            </label>
          </div>
        </section>

        {/* 6. Data Backup, Restore & Backend Vault */}
        <section className="glass-card rounded-3xl p-5">
          <div className="mb-4 flex items-center gap-2.5">
            <Database className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Data Backup, Restore &amp; Backend Vault
            </h2>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void onDownloadBackup()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:border-purple-400 dark:border-purple-500/30 dark:bg-[#0d0a26] dark:text-white"
            >
              <Download className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              <span>Download JSON Backup</span>
            </button>

            <input
              ref={restoreInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                void handleRestoreChange(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => restoreInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:border-emerald-400 dark:border-purple-500/30 dark:bg-[#0d0a26] dark:text-white"
            >
              <Upload className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span>Restore from Backup</span>
            </button>

            <button
              type="button"
              onClick={onOpenAdminVault}
              className="inline-flex items-center gap-2 rounded-xl bg-purple-600/20 px-4 py-2.5 text-xs font-semibold text-purple-600 hover:bg-purple-600/30 dark:text-purple-200"
            >
              <Database className="h-4 w-4" aria-hidden="true" />
              <span>Open Backend Vault</span>
            </button>
          </div>

          <p className="mt-4 text-xs text-slate-500 dark:text-indigo-200/65">
            Developer Contact:{' '}
            <a
              href={`mailto:${stats?.developerEmail ?? 'ashishkumar29032011@gmail.com'}`}
              className="font-medium text-purple-600 hover:underline dark:text-purple-300"
            >
              {stats?.developerEmail ?? 'ashishkumar29032011@gmail.com'}
            </a>
          </p>
        </section>

        {/* 6.5 App Version & Auto-Updates */}
        <section className="glass-card rounded-3xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-300">
                <Download className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  App Version &amp; Auto-Updates
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-indigo-200/80">
                  Installed version:{' '}
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    v{appVersionName}
                  </span>
                  {' · '}Automatically checks for new releases when you open the app.
                </p>
                {updateStatusMessage && (
                  <p className="mt-1.5 text-xs font-medium text-cyan-700 dark:text-cyan-300">
                    {updateStatusMessage}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={checkingForUpdate}
              onClick={() => void onCheckForUpdates()}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-110 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${checkingForUpdate ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{checkingForUpdate ? 'Checking...' : 'Check for Updates'}</span>
            </button>
          </div>
        </section>

        {/* 7. Bottom Button: Learn about StudyQuiz AI */}
        <section>
          <button
            type="button"
            onClick={() => setShowLearnModal(true)}
            className="glass-card group flex w-full items-center justify-between gap-4 rounded-3xl border border-purple-500/35 bg-gradient-to-r from-purple-600/15 via-indigo-600/10 to-cyan-500/15 p-5 text-left transition-all hover:border-cyan-400/60 hover:shadow-[0_12px_32px_-12px_rgba(34,211,238,0.45)]"
          >
            <div className="flex items-center gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-500 via-purple-600 to-cyan-500 text-white shadow-[0_0_22px_rgba(168,85,247,0.5)]">
                <BookOpen className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-purple-600 dark:text-cyan-300">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Complete Feature Guide</span>
                </span>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Learn about StudyQuiz AI
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-indigo-200/75">
                  Step-by-step walkthrough of AI Chat, Camera Scan, Floating Finder, CBT Tests, Full Explain &amp; Weak Bank.
                </p>
              </div>
            </div>
            <ChevronRight
              className="h-5 w-5 shrink-0 text-purple-500 transition-transform group-hover:translate-x-1 dark:text-cyan-300"
              aria-hidden="true"
            />
          </button>
        </section>
      </div>

      <LearnAboutModal open={showLearnModal} onClose={() => setShowLearnModal(false)} />
    </div>
  );
}
