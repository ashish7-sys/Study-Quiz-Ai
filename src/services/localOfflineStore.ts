import type {
  AppSettings,
  QuizAttemptSummary,
  QuizFile,
  QuizQuestion,
  ReviewRating,
  StudyProfileStats,
} from '../types';
import { computeSpacedRepetition, evaluateCbtQuiz } from '../utils/quizLogic';

const OFFLINE_DB_KEY = 'studyquiz_offline_db_v1';

export interface LocalOfflineDb {
  version: number;
  userName: string | null;
  studentClass: string | null;
  streakDays: number;
  lastStudyDate: string;
  settings: AppSettings;
  quizzes: QuizFile[];
  updatedAt: string;
}

export function getDefaultOfflineSettings(): AppSettings {
  return {
    theme: 'dark',
    aiModel: 'auto-multi-model-router',
    questionsPerCapture: 4,
    captureIntervalSec: 5,
    cameraAutoScanIntervalSec: 8,
    autoDetectChangesOnly: true,
    orbIdleTimeoutSec: 5,
    orbIdleOpacity: 0.1,
    orbSize: 'md',
    orbGlowEnabled: true,
    notificationsEnabled: true,
    autoShareQuizzes: true,
    aiRouter: {
      disabledPools: [],
      disabledModelIds: [],
      customModels: [],
    },
  };
}

function createInitialLocalDb(): LocalOfflineDb {
  const today = new Date().toISOString().slice(0, 10);
  const savedName =
    typeof window !== 'undefined'
      ? window.localStorage.getItem('studyvault_user_name')?.trim() || null
      : null;
  const savedClass =
    typeof window !== 'undefined'
      ? window.localStorage.getItem('studyvault_user_class')?.trim() || null
      : null;

  return {
    version: 1,
    userName: savedName,
    studentClass: savedClass,
    streakDays: 0,
    lastStudyDate: today,
    settings: getDefaultOfflineSettings(),
    quizzes: [],
    updatedAt: new Date().toISOString(),
  };
}

export function loadLocalDb(): LocalOfflineDb {
  if (typeof window === 'undefined') return createInitialLocalDb();
  try {
    const raw = window.localStorage.getItem(OFFLINE_DB_KEY);
    if (!raw) {
      const initial = createInitialLocalDb();
      saveLocalDb(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<LocalOfflineDb>;
    return {
      version: 1,
      userName:
        typeof parsed.userName === 'string' && parsed.userName.trim()
          ? parsed.userName.trim()
          : window.localStorage.getItem('studyvault_user_name')?.trim() || null,
      studentClass:
        typeof parsed.studentClass === 'string' && parsed.studentClass.trim()
          ? parsed.studentClass.trim()
          : window.localStorage.getItem('studyvault_user_class')?.trim() || null,
      streakDays: typeof parsed.streakDays === 'number' ? parsed.streakDays : 0,
      lastStudyDate:
        typeof parsed.lastStudyDate === 'string' && parsed.lastStudyDate
          ? parsed.lastStudyDate
          : new Date().toISOString().slice(0, 10),
      settings: {
        ...getDefaultOfflineSettings(),
        ...(parsed.settings ?? {}),
      },
      quizzes: Array.isArray(parsed.quizzes) ? parsed.quizzes : [],
      updatedAt:
        typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return createInitialLocalDb();
  }
}

export function saveLocalDb(db: LocalOfflineDb): void {
  if (typeof window === 'undefined') return;
  try {
    db.updatedAt = new Date().toISOString();
    window.localStorage.setItem(OFFLINE_DB_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function syncServerSnapshotToLocal(payload: {
  quizzes?: QuizFile[];
  stats?: StudyProfileStats;
  settings?: AppSettings;
}): void {
  const db = loadLocalDb();
  if (payload.stats) {
    if (payload.stats.userName) db.userName = payload.stats.userName;
    if (payload.stats.studentClass) db.studentClass = payload.stats.studentClass;
    if (typeof payload.stats.streakDays === 'number') {
      db.streakDays = Math.max(db.streakDays, payload.stats.streakDays);
    }
  }
  if (payload.settings) {
    db.settings = { ...db.settings, ...payload.settings };
  }
  if (Array.isArray(payload.quizzes)) {
    const merged = new Map<string, QuizFile>();
    for (const q of db.quizzes) merged.set(q.id, q);
    for (const q of payload.quizzes) {
      const existing = merged.get(q.id);
      if (
        !existing ||
        new Date(q.updatedAt).getTime() >= new Date(existing.updatedAt).getTime()
      ) {
        merged.set(q.id, q);
      }
    }
    db.quizzes = Array.from(merged.values()).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }
  saveLocalDb(db);
}

function touchLocalStreak(db: LocalOfflineDb): void {
  const today = new Date().toISOString().slice(0, 10);
  if (db.streakDays <= 0) {
    db.streakDays = 1;
    db.lastStudyDate = today;
    return;
  }
  if (db.lastStudyDate === today) return;
  const prevMs = new Date(`${db.lastStudyDate}T00:00:00Z`).getTime();
  const todayMs = new Date(`${today}T00:00:00Z`).getTime();
  const diffDays = Math.round((todayMs - prevMs) / 86_400_000);
  db.streakDays = diffDays === 1 ? db.streakDays + 1 : 1;
  db.lastStudyDate = today;
}

export function computeLocalStats(db: LocalOfflineDb): StudyProfileStats {
  const nowMs = Date.now();
  const ownQuizzes = db.quizzes.filter(
    (q) =>
      !q.isCommunity &&
      !q.isWeakPractice &&
      q.sourceSummary !== 'Weak Bank Generator' &&
      q.sourceSummary !== 'Weak Bank Practice Session'
  );
  const othersQuizzes = db.quizzes.filter(
    (q) =>
      Boolean(q.isCommunity) &&
      !q.isWeakPractice &&
      q.sourceSummary !== 'Weak Bank Generator' &&
      q.sourceSummary !== 'Weak Bank Practice Session'
  );
  let totalQuestions = 0;
  let weakQuestionsCount = 0;
  let dueForReviewCount = 0;

  for (const quiz of ownQuizzes) {
    for (const q of quiz.questions) {
      totalQuestions += 1;
      const isWeak =
        q.lastAnsweredCorrect === false ||
        ((q.skippedCount ?? 0) > 0 && q.lastAnsweredCorrect !== true);
      if (isWeak) weakQuestionsCount += 1;
      if (new Date(q.spacedRepetition.nextReviewAt).getTime() <= nowMs) {
        dueForReviewCount += 1;
      }
    }
  }

  return {
    userName: db.userName,
    studentClass: db.studentClass,
    streakDays: db.streakDays,
    totalQuizzes: ownQuizzes.length + othersQuizzes.length,
    myQuizzesCount: ownQuizzes.length,
    othersQuizzesCount: othersQuizzes.length,
    totalQuestions,
    weakQuestionsCount,
    dueForReviewCount,
    developerEmail: 'support@studyquiz.ai',
  };
}

export const localOfflineStore = {
  listQuizzes(): { quizzes: QuizFile[]; stats: StudyProfileStats; settings: AppSettings } {
    const db = loadLocalDb();
    return {
      quizzes: db.quizzes,
      stats: computeLocalStats(db),
      settings: db.settings,
    };
  },

  saveUserProfile(payload: { userName?: string; studentClass?: string }): {
    stats: StudyProfileStats;
  } {
    const db = loadLocalDb();
    if (typeof payload.userName === 'string' && payload.userName.trim()) {
      db.userName = payload.userName.trim().slice(0, 60);
    }
    if (typeof payload.studentClass === 'string') {
      db.studentClass = payload.studentClass.trim().slice(0, 60) || 'All Classes';
    }
    saveLocalDb(db);
    return { stats: computeLocalStats(db) };
  },

  resetUserName(): { stats: StudyProfileStats } {
    const db = loadLocalDb();
    db.userName = null;
    db.studentClass = null;
    saveLocalDb(db);
    return { stats: computeLocalStats(db) };
  },

  updateSettings(patch: Partial<AppSettings>): { settings: AppSettings } {
    const db = loadLocalDb();
    db.settings = { ...db.settings, ...patch };
    saveLocalDb(db);
    return { settings: db.settings };
  },

  createQuiz(payload: {
    title: string;
    subject: string;
    isShared?: boolean;
    sourceSummary?: string;
  }): { quiz: QuizFile; stats: StudyProfileStats } {
    const db = loadLocalDb();
    const now = new Date().toISOString();
    const quiz: QuizFile = {
      id: `quiz-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title: payload.title.trim() || 'Untitled Study Session',
      subject: payload.subject.trim() || 'General',
      language: 'auto',
      pinned: false,
      captureCount: 0,
      authorName: db.userName || 'You',
      isCommunity: false,
      isShared: payload.isShared ?? db.settings.autoShareQuizzes,
      sharedAt: null,
      sourceSummary: payload.sourceSummary || 'Study Session',
      questions: [],
      attemptHistory: [],
      bestScorePercent: null,
      createdAt: now,
      updatedAt: now,
    };
    db.quizzes = [quiz, ...db.quizzes];
    saveLocalDb(db);
    return { quiz, stats: computeLocalStats(db) };
  },

  updateQuiz(
    id: string,
    patch: Partial<Pick<QuizFile, 'title' | 'subject' | 'pinned' | 'isShared'>>
  ): { quiz: QuizFile; stats: StudyProfileStats } {
    const db = loadLocalDb();
    const idx = db.quizzes.findIndex((q) => q.id === id);
    if (idx === -1) {
      throw new Error('Quiz not found in local storage.');
    }
    const existing = db.quizzes[idx];
    const updated: QuizFile = {
      ...existing,
      ...(patch.title !== undefined ? { title: patch.title.trim() || existing.title } : {}),
      ...(patch.subject !== undefined ? { subject: patch.subject.trim() || existing.subject } : {}),
      ...(patch.pinned !== undefined ? { pinned: Boolean(patch.pinned) } : {}),
      ...(patch.isShared !== undefined
        ? {
            isShared: Boolean(patch.isShared),
            sharedAt: patch.isShared ? existing.sharedAt || new Date().toISOString() : null,
          }
        : {}),
      updatedAt: new Date().toISOString(),
    };
    db.quizzes[idx] = updated;
    saveLocalDb(db);
    return { quiz: updated, stats: computeLocalStats(db) };
  },

  deleteQuiz(id: string): { deleted: boolean; stats: StudyProfileStats } {
    const db = loadLocalDb();
    db.quizzes = db.quizzes.filter((q) => q.id !== id);
    saveLocalDb(db);
    return { deleted: true, stats: computeLocalStats(db) };
  },

  cloneQuiz(quizId: string): { quiz: QuizFile; stats: StudyProfileStats } {
    const db = loadLocalDb();
    const src = db.quizzes.find((q) => q.id === quizId);
    if (!src) throw new Error('Quiz not found.');
    const now = new Date().toISOString();
    const cloned: QuizFile = {
      ...src,
      id: `quiz-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title: `${src.title} (My Copy)`,
      pinned: false,
      isCommunity: false,
      isShared: false,
      sharedAt: null,
      authorName: db.userName || 'You',
      attemptHistory: [],
      bestScorePercent: null,
      questions: src.questions.map((q, i) => ({
        ...q,
        id: `q-${Date.now().toString(36)}-${i}`,
        attempts: 0,
        wrongCount: 0,
        skippedCount: 0,
        lastAnsweredCorrect: null,
        bookmarked: false,
        createdAt: now,
      })),
      createdAt: now,
      updatedAt: now,
    };
    db.quizzes = [cloned, ...db.quizzes];
    saveLocalDb(db);
    return { quiz: cloned, stats: computeLocalStats(db) };
  },

  recordAttempt(
    quizId: string,
    payload: {
      mode: 'practice' | 'exam';
      durationSeconds: number;
      answers: Array<{ questionId: string; selectedIndex: number }>;
    }
  ): { quiz: QuizFile; attempt: QuizAttemptSummary; stats: StudyProfileStats } {
    const db = loadLocalDb();
    const idx = db.quizzes.findIndex((q) => q.id === quizId);
    if (idx === -1) throw new Error('Quiz not found.');
    const quiz = db.quizzes[idx];
    const selectedMap: Record<string, number> = {};
    for (const a of payload.answers) selectedMap[a.questionId] = a.selectedIndex;

    const evalRes = evaluateCbtQuiz(quiz.questions, selectedMap, quiz.subject);
    const now = new Date().toISOString();
    const attempt: QuizAttemptSummary = {
      id: `att-${Date.now().toString(36)}`,
      mode: payload.mode,
      correctCount: evalRes.correctCount,
      wrongCount: evalRes.wrongCount,
      skippedCount: evalRes.skippedCount,
      totalCount: evalRes.totalCount,
      scorePercent: evalRes.scorePercent,
      accuracyPercent: evalRes.accuracyPercent,
      durationSeconds: Math.max(1, Math.round(payload.durationSeconds)),
      completedAt: now,
      topicBreakdown: evalRes.topicBreakdown,
    };

    const nextQuestions = quiz.questions.map((q) => {
      const sel = selectedMap[q.id];
      if (sel === undefined) {
        return { ...q, skippedCount: (q.skippedCount ?? 0) + 1 };
      }
      const isCorrect = sel === q.correctIndex;
      return {
        ...q,
        attempts: q.attempts + 1,
        lastAnsweredCorrect: isCorrect,
        skippedCount: isCorrect ? 0 : q.skippedCount,
        wrongCount: isCorrect ? q.wrongCount : q.wrongCount + 1,
      };
    });

    const updatedQuiz: QuizFile = {
      ...quiz,
      questions: nextQuestions,
      attemptHistory: [attempt, ...quiz.attemptHistory].slice(0, 50),
      bestScorePercent:
        quiz.bestScorePercent === null
          ? evalRes.scorePercent
          : Math.max(quiz.bestScorePercent, evalRes.scorePercent),
      updatedAt: now,
    };
    db.quizzes[idx] = updatedQuiz;
    touchLocalStreak(db);
    saveLocalDb(db);
    return { quiz: updatedQuiz, attempt, stats: computeLocalStats(db) };
  },

  submitWeakPracticeAttempt(payload: {
    questionIds: string[];
    durationSeconds: number;
    answers: Array<{ questionId: string; selectedIndex: number }>;
  }): {
    quizzes: QuizFile[];
    attempt: QuizAttemptSummary;
    masteredCount: number;
    stats: StudyProfileStats;
  } {
    const db = loadLocalDb();
    const wanted = new Set(payload.questionIds);
    const selectedMap: Record<string, number> = {};
    for (const a of payload.answers) selectedMap[a.questionId] = a.selectedIndex;

    const practiced: QuizQuestion[] = [];
    let masteredCount = 0;
    const now = new Date().toISOString();

    db.quizzes = db.quizzes.map((qz) => {
      if (qz.isCommunity || qz.isWeakPractice) return qz;
      let touched = false;
      const nextQuestions = qz.questions.map((q) => {
        if (!wanted.has(q.id)) return q;
        touched = true;
        practiced.push(q);
        const sel = selectedMap[q.id];
        if (sel === undefined) {
          return { ...q, skippedCount: (q.skippedCount ?? 0) + 1 };
        }
        const isCorrect = sel === q.correctIndex;
        if (isCorrect) masteredCount += 1;
        return {
          ...q,
          attempts: q.attempts + 1,
          lastAnsweredCorrect: isCorrect,
          skippedCount: isCorrect ? 0 : q.skippedCount,
          wrongCount: isCorrect ? q.wrongCount : q.wrongCount + 1,
        };
      });
      return touched ? { ...qz, questions: nextQuestions, updatedAt: now } : qz;
    });

    const evalRes = evaluateCbtQuiz(practiced, selectedMap, 'Weak Bank Practice');
    const attempt: QuizAttemptSummary = {
      id: `att-${Date.now().toString(36)}`,
      mode: 'practice',
      correctCount: evalRes.correctCount,
      wrongCount: evalRes.wrongCount,
      skippedCount: evalRes.skippedCount,
      totalCount: evalRes.totalCount,
      scorePercent: evalRes.scorePercent,
      accuracyPercent: evalRes.accuracyPercent,
      durationSeconds: Math.max(1, Math.round(payload.durationSeconds)),
      completedAt: now,
      topicBreakdown: evalRes.topicBreakdown,
    };

    touchLocalStreak(db);
    saveLocalDb(db);
    return {
      quizzes: db.quizzes,
      attempt,
      masteredCount,
      stats: computeLocalStats(db),
    };
  },

  updateQuestion(
    questionId: string,
    patch: {
      bookmarked?: boolean;
      reviewRating?: ReviewRating;
      answeredCorrect?: boolean;
    }
  ): { quizId: string; question: QuizQuestion; stats: StudyProfileStats } {
    const db = loadLocalDb();
    let matchedQuizId = '';
    let updatedQ: QuizQuestion | null = null;
    const now = new Date().toISOString();

    db.quizzes = db.quizzes.map((qz) => {
      const idx = qz.questions.findIndex((q) => q.id === questionId);
      if (idx === -1) return qz;
      matchedQuizId = qz.id;
      const prev = qz.questions[idx];
      const next: QuizQuestion = {
        ...prev,
        ...(patch.bookmarked !== undefined ? { bookmarked: patch.bookmarked } : {}),
        ...(patch.reviewRating !== undefined
          ? { spacedRepetition: computeSpacedRepetition(prev.spacedRepetition, patch.reviewRating) }
          : {}),
        ...(patch.answeredCorrect !== undefined
          ? {
              attempts: prev.attempts + 1,
              lastAnsweredCorrect: patch.answeredCorrect,
              skippedCount: patch.answeredCorrect ? 0 : prev.skippedCount,
              wrongCount: patch.answeredCorrect ? prev.wrongCount : prev.wrongCount + 1,
            }
          : {}),
      };
      updatedQ = next;
      const nextQuestions = [...qz.questions];
      nextQuestions[idx] = next;
      return { ...qz, questions: nextQuestions, updatedAt: now };
    });

    if (!updatedQ) throw new Error('Question not found.');
    saveLocalDb(db);
    return { quizId: matchedQuizId, question: updatedQ, stats: computeLocalStats(db) };
  },

  deleteQuestion(questionId: string): { deleted: boolean; stats: StudyProfileStats } {
    const db = loadLocalDb();
    const now = new Date().toISOString();
    db.quizzes = db.quizzes.map((qz) => {
      const filtered = qz.questions.filter((q) => q.id !== questionId);
      return filtered.length === qz.questions.length ? qz : { ...qz, questions: filtered, updatedAt: now };
    });
    saveLocalDb(db);
    return { deleted: true, stats: computeLocalStats(db) };
  },

  downloadBackup(): Record<string, unknown> {
    return loadLocalDb() as unknown as Record<string, unknown>;
  },

  restoreBackup(payload: unknown): {
    quizzes: QuizFile[];
    stats: StudyProfileStats;
    settings: AppSettings;
  } {
    const raw = (payload && typeof payload === 'object' ? payload : {}) as Partial<LocalOfflineDb>;
    const current = loadLocalDb();
    const restored: LocalOfflineDb = {
      ...current,
      userName: typeof raw.userName === 'string' ? raw.userName : current.userName,
      studentClass: typeof raw.studentClass === 'string' ? raw.studentClass : current.studentClass,
      streakDays: typeof raw.streakDays === 'number' ? raw.streakDays : current.streakDays,
      settings: raw.settings ? { ...current.settings, ...raw.settings } : current.settings,
      quizzes: Array.isArray(raw.quizzes) ? raw.quizzes : current.quizzes,
      updatedAt: new Date().toISOString(),
    };
    saveLocalDb(restored);
    return {
      quizzes: restored.quizzes,
      stats: computeLocalStats(restored),
      settings: restored.settings,
    };
  },
};
