import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  Lock,
  LogOut,
  Mail,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { AdminStatusResponse, QuizFile, StudyProfileStats } from '../types';
import { api } from '../services/api';

interface AdminVaultModalProps {
  open: boolean;
  adminToken: string | null;
  onClose: () => void;
  onSetAdminToken: (token: string | null) => void;
  onDatabaseChanged: (quizzes: QuizFile[], stats: StudyProfileStats) => void;
}

export function AdminVaultModal({
  open,
  adminToken,
  onClose,
  onSetAdminToken,
  onDatabaseChanged,
}: AdminVaultModalProps) {
  const [status, setStatus] = useState<AdminStatusResponse | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNotice(null);
    setPassword('');
    setConfirmPassword('');
    void api
      .getAdminStatus(adminToken)
      .then((res) => {
        setStatus(res);
        if (!res.authenticated && adminToken) {
          onSetAdminToken(null);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to reach backend vault.');
      });
  }, [open, adminToken]);

  if (!open) return null;

  const handleClaimSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.trim().length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.setupAdminPassword(password);
      onSetAdminToken(res.token);
      setPassword('');
      setConfirmPassword('');
      setNotice('Backend admin password saved securely on the server.');
      const refreshed = await api.getAdminStatus(res.token);
      setStatus(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!password) {
      setError('Enter your backend admin password.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.loginAdmin(password);
      onSetAdminToken(res.token);
      setPassword('');
      setNotice('Backend Vault unlocked.');
      const refreshed = await api.getAdminStatus(res.token);
      setStatus(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    if (adminToken) {
      await api.logoutAdmin(adminToken).catch(() => {});
    }
    onSetAdminToken(null);
    setNotice('Vault locked.');
    const refreshed = await api.getAdminStatus(null).catch(() => null);
    if (refreshed) setStatus(refreshed);
  };

  const handleExportBackup = async () => {
    if (!adminToken) return;
    setError(null);
    try {
      const data = await api.exportDatabase(adminToken);
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `studyvault-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice('Full database JSON backup downloaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const handleResetSeed = async () => {
    if (!adminToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.resetSeedDatabase(adminToken);
      onDatabaseChanged(res.quizzes, res.stats);
      setStatus((prev) => (prev ? { ...prev, stats: res.adminStats } : prev));
      setNotice('Sample quiz files restored in backend database.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleClearAll = async () => {
    if (!adminToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.clearAllDatabase(adminToken);
      onDatabaseChanged(res.quizzes, res.stats);
      setStatus((prev) => (prev ? { ...prev, stats: res.adminStats } : prev));
      setNotice('All quiz files cleared from backend database.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clear failed.');
    } finally {
      setLoading(false);
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    return `${(bytes / 1024).toFixed(1)} KB`;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="backend-vault-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100">
              <Database className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="backend-vault-title"
                className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50"
              >
                Backend Vault &amp; Developer Info
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Express server storage &amp; protected database controls
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Backend Vault modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Developer Contact & Live DB Summary */}
        {status && (
          <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                Developer Contact
              </span>
              <a
                href={`mailto:${status.developerEmail}`}
                className="font-mono font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                {status.developerEmail}
              </a>
            </div>
            <div className="grid grid-cols-3 gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Quiz Files</p>
                <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {status.stats.quizFilesCount}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Questions</p>
                <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {status.stats.questionsCount}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Storage</p>
                <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatBytes(status.stats.dbSizeBytes)}
                </p>
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* Auth / First-Run Setup / Unlocked Controls */}
        {status && !status.authenticated ? (
          status.setupRequired ? (
            <form onSubmit={(e) => void handleClaimSetup(e)} className="mt-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <ShieldCheck className="h-4 w-4 text-blue-600" aria-hidden="true" />
                <span>First-Run Backend Admin Password Setup</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Set your backend admin password once (hashed securely on the server) or configure{' '}
                <code className="font-mono text-[11px]">ADMIN_PASSWORD</code> in Settings &gt; Secrets.
              </p>
              <div>
                <label
                  htmlFor="admin-setup-password"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Choose Admin Password
                </label>
                <input
                  id="admin-setup-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="admin-setup-confirm"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Confirm Admin Password
                </label>
                <input
                  id="admin-setup-confirm"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                Save Admin Password &amp; Unlock Vault
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleLogin(e)} className="mt-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Lock className="h-4 w-4 text-slate-500" aria-hidden="true" />
                <span>Unlock Protected Backend Controls</span>
              </div>
              <div>
                <label
                  htmlFor="admin-login-password"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Backend Admin Password
                </label>
                <input
                  id="admin-login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                Unlock Backend Vault
              </button>
            </form>
          )
        ) : status?.authenticated ? (
          <div className="mt-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4" />
                Vault Unlocked
              </span>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Lock Vault</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => void handleExportBackup()}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export JSON Backup</span>
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleResetSeed()}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Restore Sample Quizzes</span>
              </button>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleClearAll()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear All Stored Quiz Files</span>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
