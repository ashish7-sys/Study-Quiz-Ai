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

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '') || '';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const resolvedUrl = url.startsWith('http://') || url.startsWith('https://') ? url : `${API_BASE_URL}${url}`;
  const res = await fetch(resolvedUrl, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof data?.error === 'string' && data.error.trim()
        ? data.error
        : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export const api = {
  listQuizzes(): Promise<{
    quizzes: QuizFile[];
    stats: StudyProfileStats;
    settings: AppSettings;
  }> {
    return requestJson('/api/quizzes');
  },

  saveUserName(userName: string, studentClass?: string): Promise<{ stats: StudyProfileStats }> {
    return requestJson('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify({ userName, ...(studentClass !== undefined ? { studentClass } : {}) }),
    });
  },

  saveUserProfile(payload: {
    userName?: string;
    studentClass?: string;
  }): Promise<{ stats: StudyProfileStats }> {
    return requestJson('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  resetUserName(): Promise<{ stats: StudyProfileStats }> {
    return requestJson('/api/profile', {
      method: 'DELETE',
    });
  },

  updateSettings(patch: Partial<AppSettings>): Promise<{ settings: AppSettings }> {
    return requestJson('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  downloadBackup(): Promise<Record<string, unknown>> {
    return requestJson('/api/backup');
  },

  restoreBackup(payload: unknown): Promise<{
    quizzes: QuizFile[];
    stats: StudyProfileStats;
    settings: AppSettings;
  }> {
    return requestJson('/api/backup/restore', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createQuiz(payload: {
    title: string;
    subject: string;
    isShared?: boolean;
    sourceSummary?: string;
  }): Promise<{ quiz: QuizFile; stats: StudyProfileStats }> {
    return requestJson('/api/quizzes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createWeakPracticeQuiz(
    questionIds: string[]
  ): Promise<{ quiz: QuizFile; stats: StudyProfileStats }> {
    return requestJson('/api/quizzes/weak-practice', {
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
    return requestJson('/api/weak-bank/practice-submit', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  cloneQuiz(quizId: string): Promise<{ quiz: QuizFile; stats: StudyProfileStats }> {
    return requestJson(`/api/quizzes/${encodeURIComponent(quizId)}/clone`, {
      method: 'POST',
    });
  },

  updateQuiz(
    id: string,
    patch: Partial<Pick<QuizFile, 'title' | 'subject' | 'pinned' | 'isShared'>>
  ): Promise<{ quiz: QuizFile; stats: StudyProfileStats }> {
    return requestJson(`/api/quizzes/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteQuiz(id: string): Promise<{ deleted: boolean; stats: StudyProfileStats }> {
    return requestJson(`/api/quizzes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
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
    return requestJson(`/api/quizzes/${encodeURIComponent(quizId)}/extract`, {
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
    return requestJson(`/api/quizzes/${encodeURIComponent(quizId)}/attempt`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateQuestion(
    questionId: string,
    patch: {
      bookmarked?: boolean;
      reviewRating?: ReviewRating;
      answeredCorrect?: boolean;
    }
  ): Promise<{ quizId: string; question: QuizQuestion; stats: StudyProfileStats }> {
    return requestJson(`/api/questions/${encodeURIComponent(questionId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteQuestion(questionId: string): Promise<{ deleted: boolean; stats: StudyProfileStats }> {
    return requestJson(`/api/questions/${encodeURIComponent(questionId)}`, {
      method: 'DELETE',
    });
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
    return requestJson('/api/explain-question', {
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
    return requestJson('/api/tutor/explain', {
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
    return requestJson('/api/tts/speak', {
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
    return requestJson('/api/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getAiModels(): Promise<{
    pools: import('../types').AiPoolRuntimeInfo[];
    settings: AppSettings;
  }> {
    return requestJson('/api/ai/models');
  },

  updateAiModels(payload: {
    aiRouter?: import('../types').AiRouterSettings;
    clearCooldowns?: boolean;
  }): Promise<{
    pools: import('../types').AiPoolRuntimeInfo[];
    settings: AppSettings;
  }> {
    return requestJson('/api/ai/models', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  getAdminStatus(token?: string | null): Promise<AdminStatusResponse> {
    return requestJson('/api/admin/status', {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
  },

  setupAdminPassword(password: string): Promise<{
    token: string;
    authenticated: boolean;
    setupRequired: boolean;
    stats: AdminStatusResponse['stats'];
  }> {
    return requestJson('/api/admin/setup', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  loginAdmin(password: string): Promise<{
    token: string;
    authenticated: boolean;
    stats: AdminStatusResponse['stats'];
  }> {
    return requestJson('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  logoutAdmin(token: string): Promise<{ ok: boolean }> {
    return requestJson('/api/admin/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  exportDatabase(token: string): Promise<Record<string, unknown>> {
    return requestJson('/api/admin/export', {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  resetSeedDatabase(token: string): Promise<{
    quizzes: QuizFile[];
    stats: StudyProfileStats;
    adminStats: AdminStatusResponse['stats'];
  }> {
    return requestJson('/api/admin/reset-seed', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  clearAllDatabase(token: string): Promise<{
    quizzes: QuizFile[];
    stats: StudyProfileStats;
    adminStats: AdminStatusResponse['stats'];
  }> {
    return requestJson('/api/admin/clear-all', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  },
};
