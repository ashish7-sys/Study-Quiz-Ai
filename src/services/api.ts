import type {
  AdminStatusResponse,
  AppSettings,
  QuizAttemptSummary,
  QuizFile,
  QuizQuestion,
  ReviewRating,
  SourceType,
  StudyProfileStats,
} from '../types';
import { isNativeCapacitorApp } from '../firebase';
import { localOfflineStore, syncServerSnapshotToLocal } from './localOfflineStore';

const CUSTOM_API_URL_KEY = 'studyquiz_custom_api_url';
const ENV_API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '') || '';

let backendOfflineUntilMs = 0;

export function getActiveApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const custom = window.localStorage.getItem(CUSTOM_API_URL_KEY)?.trim().replace(/\/+$/, '');
    if (custom) return custom;
  }
  return ENV_API_BASE_URL;
}

export function setCustomApiBaseUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const cleaned = url.trim().replace(/\/+$/, '');
  if (cleaned) {
    window.localStorage.setItem(CUSTOM_API_URL_KEY, cleaned);
  } else {
    window.localStorage.removeItem(CUSTOM_API_URL_KEY);
  }
  backendOfflineUntilMs = 0;
}

function canReachExpressBackend(): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  if (Date.now() < backendOfflineUntilMs) {
    return false;
  }
  // Inside installed Capacitor Android APK (https://localhost), there is NO local Express server
  // unless an explicit public backend URL is configured.
  if (isNativeCapacitorApp() && !getActiveApiBaseUrl()) {
    return false;
  }
  return true;
}

function markBackendTemporarilyOffline(): void {
  backendOfflineUntilMs = Date.now() + 20_000;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init?: RequestInit,
  timeoutMs = 4500
): Promise<T> {
  const baseUrl = getActiveApiBaseUrl();
  const resolvedUrl =
    url.startsWith('http://') || url.startsWith('https://') ? url : `${baseUrl}${url}`;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(resolvedUrl, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error(`Non-JSON response (${res.status})`);
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const message =
        typeof data?.error === 'string' && data.error.trim()
          ? data.error
          : `Request failed (${res.status})`;
      throw new Error(message);
    }
    return data as T;
  } finally {
    window.clearTimeout(timer);
  }
}

async function requestAiJson<T>(url: string, init?: RequestInit): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'You are offline. Turn on Mobile Data, Wi-Fi, or Bluetooth internet to use AI features — all saved quizzes, CBT exams, flashcards, and Weak Bank still work offline!'
    );
  }
  if (isNativeCapacitorApp() && !getActiveApiBaseUrl()) {
    throw new Error(
      'AI server URL is not configured in this APK yet. Open Settings → AI Server URL to connect your backend, or use offline Quizzes, CBT Exams, Flashcards & Weak Bank anytime.'
    );
  }
  try {
    return await fetchJsonWithTimeout<T>(url, init, 45_000);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (
      msg.includes('Failed to fetch') ||
      msg.includes('NetworkError') ||
      msg.includes('AbortError') ||
      msg.includes('Non-JSON response')
    ) {
      throw new Error(
        'Could not reach the AI server right now. Check your internet connection (Mobile Data / Wi-Fi) or server URL in Settings.'
      );
    }
    throw err;
  }
}

async function withLocalFallback<T>(
  remoteCall: () => Promise<T>,
  localCall: () => T,
  onRemoteSuccess?: (data: T) => void
): Promise<T> {
  if (!canReachExpressBackend()) {
    return localCall();
  }
  try {
    const data = await remoteCall();
    onRemoteSuccess?.(data);
    return data;
  } catch {
    markBackendTemporarilyOffline();
    return localCall();
  }
}

export const api = {
  listQuizzes(): Promise<{
    quizzes: QuizFile[];
    stats: StudyProfileStats;
    settings: AppSettings;
  }> {
    return withLocalFallback(
      () =>
        fetchJsonWithTimeout<{
          quizzes: QuizFile[];
          stats: StudyProfileStats;
          settings: AppSettings;
        }>('/api/quizzes'),
      () => localOfflineStore.listQuizzes(),
      (data) => syncServerSnapshotToLocal(data)
    );
  },

  saveUserName(userName: string, studentClass?: string): Promise<{ stats: StudyProfileStats }> {
    const payload = { userName, ...(studentClass !== undefined ? { studentClass } : {}) };
    const localRes = localOfflineStore.saveUserProfile(payload);
    return withLocalFallback(
      () =>
        fetchJsonWithTimeout<{ stats: StudyProfileStats }>('/api/profile', {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }),
      () => localRes,
      (data) => syncServerSnapshotToLocal({ stats: data.stats })
    );
  },

  saveUserProfile(payload: {
    userName?: string;
    studentClass?: string;
  }): Promise<{ stats: StudyProfileStats }> {
    // Always persist locally FIRST so profile save works offline & never fails with "Failed to fetch"
    const localRes = localOfflineStore.saveUserProfile(payload);
    return withLocalFallback(
      () =>
        fetchJsonWithTimeout<{ stats: StudyProfileStats }>('/api/profile', {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }),
      () => localRes,
      (data) => syncServerSnapshotToLocal({ stats: data.stats })
    );
  },

  resetUserName(): Promise<{ stats: StudyProfileStats }> {
    const localRes = localOfflineStore.resetUserName();
    return withLocalFallback(
      () =>
        fetchJsonWithTimeout<{ stats: StudyProfileStats }>('/api/profile', {
          method: 'DELETE',
        }),
      () => localRes
    );
  },

  updateSettings(patch: Partial<AppSettings>): Promise<{ settings: AppSettings }> {
    const localRes = localOfflineStore.updateSettings(patch);
    return withLocalFallback(
      () =>
        fetchJsonWithTimeout<{ settings: AppSettings }>('/api/settings', {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }),
      () => localRes,
      (data) => syncServerSnapshotToLocal({ settings: data.settings })
    );
  },

  downloadBackup(): Promise<Record<string, unknown>> {
    return withLocalFallback(
      () => fetchJsonWithTimeout<Record<string, unknown>>('/api/backup'),
      () => localOfflineStore.downloadBackup()
    );
  },

  restoreBackup(payload: unknown): Promise<{
    quizzes: QuizFile[];
    stats: StudyProfileStats;
    settings: AppSettings;
  }> {
    return withLocalFallback(
      () =>
        fetchJsonWithTimeout<{
          quizzes: QuizFile[];
          stats: StudyProfileStats;
          settings: AppSettings;
        }>('/api/backup/restore', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localOfflineStore.restoreBackup(payload),
      (data) => syncServerSnapshotToLocal(data)
    );
  },

  createQuiz(payload: {
    title: string;
    subject: string;
    isShared?: boolean;
    sourceSummary?: string;
  }): Promise<{ quiz: QuizFile; stats: StudyProfileStats }> {
    return withLocalFallback(
      () =>
        fetchJsonWithTimeout<{ quiz: QuizFile; stats: StudyProfileStats }>('/api/quizzes', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localOfflineStore.createQuiz(payload),
      (data) => syncServerSnapshotToLocal({ quizzes: [data.quiz], stats: data.stats })
    );
  },

  createWeakPracticeQuiz(
    questionIds: string[]
  ): Promise<{ quiz: QuizFile; stats: StudyProfileStats }> {
    return fetchJsonWithTimeout('/api/quizzes/weak-practice', {
      method: 'POST',
      body: JSON.stringify({ questionIds }),
    });
  },

  submitWeakPracticeAttempt(payload: {
    questionIds: string[];
    durationSeconds: number;
    answers: Array<{ questionId: string; selectedIndex: number }>;
  }): Promise<{
    quizzes: QuizFile[];
    attempt: QuizAttemptSummary;
    masteredCount: number;
    stats: StudyProfileStats;
  }> {
    return withLocalFallback(
      () =>
        fetchJsonWithTimeout<{
          quizzes: QuizFile[];
          attempt: QuizAttemptSummary;
          masteredCount: number;
          stats: StudyProfileStats;
        }>('/api/weak-bank/practice-submit', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localOfflineStore.submitWeakPracticeAttempt(payload),
      (data) => syncServerSnapshotToLocal({ quizzes: data.quizzes, stats: data.stats })
    );
  },

  cloneQuiz(quizId: string): Promise<{ quiz: QuizFile; stats: StudyProfileStats }> {
    return withLocalFallback(
      () =>
        fetchJsonWithTimeout<{ quiz: QuizFile; stats: StudyProfileStats }>(
          `/api/quizzes/${encodeURIComponent(quizId)}/clone`,
          { method: 'POST' }
        ),
      () => localOfflineStore.cloneQuiz(quizId),
      (data) => syncServerSnapshotToLocal({ quizzes: [data.quiz], stats: data.stats })
    );
  },

  updateQuiz(
    id: string,
    patch: Partial<Pick<QuizFile, 'title' | 'subject' | 'pinned' | 'isShared'>>
  ): Promise<{ quiz: QuizFile; stats: StudyProfileStats }> {
    return withLocalFallback(
      () =>
        fetchJsonWithTimeout<{ quiz: QuizFile; stats: StudyProfileStats }>(
          `/api/quizzes/${encodeURIComponent(id)}`,
          {
            method: 'PATCH',
            body: JSON.stringify(patch),
          }
        ),
      () => localOfflineStore.updateQuiz(id, patch),
      (data) => syncServerSnapshotToLocal({ quizzes: [data.quiz], stats: data.stats })
    );
  },

  deleteQuiz(id: string): Promise<{ deleted: boolean; stats: StudyProfileStats }> {
    const localRes = localOfflineStore.deleteQuiz(id);
    return withLocalFallback(
      () =>
        fetchJsonWithTimeout<{ deleted: boolean; stats: StudyProfileStats }>(
          `/api/quizzes/${encodeURIComponent(id)}`,
          { method: 'DELETE' }
        ),
      () => localRes
    );
  },

  extractQuestions(
    quizId: string,
    payload: {
      sourceType: SourceType;
      sourceLabel?: string;
      studyText?: string;
      questionCount?: number;
      manual?: boolean;
      images?: Array<{
        mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
        data: string;
        label?: string;
      }>;
    }
  ): Promise<{
    quiz: QuizFile;
    addedQuestions: QuizQuestion[];
    summary: string;
    modelUsed?: string;
    modelLabel?: string;
    poolUsed?: string;
    stats: StudyProfileStats;
  }> {
    return requestAiJson(`/api/quizzes/${encodeURIComponent(quizId)}/extract`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  recordAttempt(
    quizId: string,
    payload: {
      mode: 'practice' | 'exam';
      durationSeconds: number;
      answers: Array<{ questionId: string; selectedIndex: number }>;
    }
  ): Promise<{
    quiz: QuizFile;
    attempt: QuizAttemptSummary;
    stats: StudyProfileStats;
  }> {
    return withLocalFallback(
      () =>
        fetchJsonWithTimeout<{
          quiz: QuizFile;
          attempt: QuizAttemptSummary;
          stats: StudyProfileStats;
        }>(`/api/quizzes/${encodeURIComponent(quizId)}/attempt`, {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localOfflineStore.recordAttempt(quizId, payload),
      (data) => syncServerSnapshotToLocal({ quizzes: [data.quiz], stats: data.stats })
    );
  },

  updateQuestion(
    questionId: string,
    patch: {
      bookmarked?: boolean;
      reviewRating?: ReviewRating;
      answeredCorrect?: boolean;
    }
  ): Promise<{ quizId: string; question: QuizQuestion; stats: StudyProfileStats }> {
    return withLocalFallback(
      () =>
        fetchJsonWithTimeout<{ quizId: string; question: QuizQuestion; stats: StudyProfileStats }>(
          `/api/questions/${encodeURIComponent(questionId)}`,
          {
            method: 'PATCH',
            body: JSON.stringify(patch),
          }
        ),
      () => localOfflineStore.updateQuestion(questionId, patch)
    );
  },

  deleteQuestion(questionId: string): Promise<{ deleted: boolean; stats: StudyProfileStats }> {
    return withLocalFallback(
      () =>
        fetchJsonWithTimeout<{ deleted: boolean; stats: StudyProfileStats }>(
          `/api/questions/${encodeURIComponent(questionId)}`,
          { method: 'DELETE' }
        ),
      () => localOfflineStore.deleteQuestion(questionId)
    );
  },

  explainQuestionFull(payload: {
    question: string;
    options: string[];
    selectedOptionIndex: number | null;
    selectedOptionText: string;
    correctIndex: number;
    correctOptionText: string;
    subject?: string;
    conceptTag?: string;
    existingExplanation?: string;
  }): Promise<{
    explanation: string;
    modelUsed: string;
    modelLabel: string;
    poolUsed: string;
  }> {
    return requestAiJson('/api/explain-question', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  askTutor(payload: {
    question: string;
    options: string[];
    correctOption: string;
    explanation: string;
    userDoubt: string;
  }): Promise<{ answer: string; modelUsed?: string; modelLabel?: string; poolUsed?: string }> {
    return requestAiJson('/api/tutor/explain', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  speakHindiAudio(text: string): Promise<{
    audioBase64: string;
    mimeType: string;
    modelUsed: string;
    modelLabel: string;
  }> {
    return requestAiJson('/api/tts/speak', {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
  },

  sendAiChat(payload: {
    messages: Array<{ role: 'user' | 'assistant'; text: string }>;
    images?: Array<{
      mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
      data: string;
      label?: string;
    }>;
    forceQuiz?: boolean;
    questionCount?: number;
  }): Promise<{
    mode: 'chat' | 'quiz';
    reply: string;
    createdQuiz: QuizFile | null;
    stats?: StudyProfileStats;
    modelUsed: string;
    modelLabel: string;
    poolUsed: string;
  }> {
    return requestAiJson('/api/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getAiModels(): Promise<{
    pools: import('../types').AiPoolRuntimeInfo[];
    settings: AppSettings;
  }> {
    return withLocalFallback(
      () =>
        fetchJsonWithTimeout<{
          pools: import('../types').AiPoolRuntimeInfo[];
          settings: AppSettings;
        }>('/api/ai/models'),
      () => ({
        pools: [],
        settings: localOfflineStore.listQuizzes().settings,
      })
    );
  },

  updateAiModels(payload: {
    aiRouter?: import('../types').AiRouterSettings;
    clearCooldowns?: boolean;
  }): Promise<{
    pools: import('../types').AiPoolRuntimeInfo[];
    settings: AppSettings;
  }> {
    return withLocalFallback(
      () =>
        fetchJsonWithTimeout<{
          pools: import('../types').AiPoolRuntimeInfo[];
          settings: AppSettings;
        }>('/api/ai/models', {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }),
      () => ({
        pools: [],
        settings: localOfflineStore.updateSettings(
          payload.aiRouter ? { aiRouter: payload.aiRouter } : {}
        ).settings,
      })
    );
  },

  getAdminStatus(token?: string | null): Promise<AdminStatusResponse> {
    return fetchJsonWithTimeout('/api/admin/status', {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
  },

  setupAdminPassword(password: string): Promise<{
    token: string;
    authenticated: boolean;
    setupRequired: boolean;
    stats: AdminStatusResponse['stats'];
  }> {
    return fetchJsonWithTimeout('/api/admin/setup', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  loginAdmin(password: string): Promise<{
    token: string;
    authenticated: boolean;
    stats: AdminStatusResponse['stats'];
  }> {
    return fetchJsonWithTimeout('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  logoutAdmin(token: string): Promise<{ ok: boolean }> {
    return fetchJsonWithTimeout('/api/admin/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  exportDatabase(token: string): Promise<Record<string, unknown>> {
    return fetchJsonWithTimeout('/api/admin/export', {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  resetSeedDatabase(token: string): Promise<{
    quizzes: QuizFile[];
    stats: StudyProfileStats;
    adminStats: AdminStatusResponse['stats'];
  }> {
    return fetchJsonWithTimeout('/api/admin/reset-seed', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  clearAllDatabase(token: string): Promise<{
    quizzes: QuizFile[];
    stats: StudyProfileStats;
    adminStats: AdminStatusResponse['stats'];
  }> {
    return fetchJsonWithTimeout('/api/admin/clear-all', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  },
};
