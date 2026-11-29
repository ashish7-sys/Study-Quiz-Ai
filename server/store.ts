import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  QuizAttemptSummary,
  QuizFile,
  QuizQuestion,
  ReviewRating,
  SourceType,
  StudyProfileStats,
} from '../src/types.ts';
import {
  computeSpacedRepetition,
  deduplicateQuestions,
  evaluateCbtQuiz,
  normalizeQuestionKey,
} from '../src/utils/quizLogic.ts';

export interface AdminCredentialRecord {
  saltHex: string;
  hashHex: string;
  claimedAt: string;
}

export interface StudyDatabase {
  version: number;
  userName: string | null;
  studentClass: string | null;
  streakDays: number;
  lastStudyDate: string; // YYYY-MM-DD
  adminCredential: AdminCredentialRecord | null;
  settings: AppSettings;
  quizzes: QuizFile[];
  updatedAt: string;
}

const DB_SCHEMA_VERSION = 4;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'studyvault.db.json');

const LEGACY_SEEDED_QUIZ_IDS = new Set([
  'quiz-bio-photosynthesis',
  'quiz-phy-newton',
  'quiz-hist-freedom',
  'quiz-comm-chem-periodic',
  'quiz-comm-math-trig',
]);

export function getDeveloperEmail(): string {
  return process.env.DEVELOPER_EMAIL?.trim() || 'ashishkumar29032011@gmail.com';
}

export function getDefaultSettings(): AppSettings {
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

function createInitialDb(): StudyDatabase {
  const todayStr = new Date().toISOString().slice(0, 10);
  return {
    version: DB_SCHEMA_VERSION,
    userName: null,
    studentClass: null,
    streakDays: 0,
    lastStudyDate: todayStr,
    adminCredential: null,
    settings: getDefaultSettings(),
    quizzes: [],
    updatedAt: new Date().toISOString(),
  };
}

let cachedDb: StudyDatabase | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadDb(): StudyDatabase {
  if (cachedDb) return cachedDb;
  ensureDataDir();

  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as StudyDatabase;
      if (parsed && Array.isArray(parsed.quizzes)) {
        // Non-destructive upgrade: remove only legacy fake/seeded demo quizzes while preserving ALL user-created quizzes, userName, adminCredential, and settings
        let dirty = false;
        if ((parsed.version ?? 1) < DB_SCHEMA_VERSION) {
          parsed.version = DB_SCHEMA_VERSION;
          parsed.settings = { ...getDefaultSettings(), ...(parsed.settings ?? {}) };
          const beforeCount = parsed.quizzes.length;
          parsed.quizzes = parsed.quizzes.filter((q) => !LEGACY_SEEDED_QUIZ_IDS.has(q.id));
          if (parsed.quizzes.length !== beforeCount) {
            const hasAnyRealActivity = parsed.quizzes.some(
              (q) => q.questions.length > 0 || q.attemptHistory.length > 0
            );
            if (!hasAnyRealActivity) {
              parsed.streakDays = 0;
            }
          }
          for (const q of parsed.quizzes) {
            if (typeof q.isCommunity !== 'boolean') q.isCommunity = false;
            if (typeof q.isShared !== 'boolean') q.isShared = true;
            if (!q.authorName) q.authorName = parsed.userName || 'You';
          }
          dirty = true;
        }
        if (typeof parsed.userName === 'undefined') {
          parsed.userName = null;
          dirty = true;
        }
        if (typeof parsed.studentClass === 'undefined') {
          parsed.studentClass = null;
          dirty = true;
        }
        if (!parsed.settings) {
          parsed.settings = getDefaultSettings();
          dirty = true;
        } else {
          parsed.settings = { ...getDefaultSettings(), ...parsed.settings };
        }
        // Clean up any legacy duplicate "Weak Bank Generator" quizzes from My Quizzes
        const beforeWeakCleanup = parsed.quizzes.length;
        parsed.quizzes = parsed.quizzes.filter(
          (q) => !q.isWeakPractice && q.sourceSummary !== 'Weak Bank Generator'
        );
        if (parsed.quizzes.length !== beforeWeakCleanup) {
          dirty = true;
        }
        cachedDb = parsed;
        if (dirty) persistDb(cachedDb);
        return cachedDb;
      }
    } catch (err) {
      console.error('Failed to parse existing database file, recreating:', err);
    }
  }

  cachedDb = createInitialDb();
  persistDb(cachedDb);
  return cachedDb;
}

export function persistDb(db: StudyDatabase): void {
  ensureDataDir();
  db.updatedAt = new Date().toISOString();
  cachedDb = db;
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

function touchStudyStreak(db: StudyDatabase): void {
  const today = new Date().toISOString().slice(0, 10);
  if (db.streakDays <= 0) {
    db.streakDays = 1;
    db.lastStudyDate = today;
    return;
  }
  if (db.lastStudyDate === today) return;

  const prev = new Date(`${db.lastStudyDate}T00:00:00Z`).getTime();
  const curr = new Date(`${today}T00:00:00Z`).getTime();
  const diffDays = Math.round((curr - prev) / (24 * 60 * 60 * 1000));

  if (diffDays === 1) {
    db.streakDays += 1;
  } else {
    db.streakDays = 1;
  }
  db.lastStudyDate = today;
}

export function setUserName(name: string, studentClass?: string | null): StudyProfileStats {
  return setUserProfile({ userName: name, studentClass: studentClass ?? undefined });
}

export function setUserProfile(patch: {
  userName?: string;
  studentClass?: string;
}): StudyProfileStats {
  const db = loadDb();
  let changed = false;

  if (typeof patch.userName === 'string') {
    const cleaned = patch.userName.trim().slice(0, 60);
    if (cleaned) {
      db.userName = cleaned;
      for (const quiz of db.quizzes) {
        if (!quiz.isCommunity && (!quiz.authorName || quiz.authorName === 'You')) {
          quiz.authorName = cleaned;
        }
      }
      changed = true;
    }
  }

  if (typeof patch.studentClass === 'string') {
    const cleanedClass = patch.studentClass.trim().slice(0, 80);
    db.studentClass = cleanedClass || null;
    changed = true;
  }

  if (changed) {
    persistDb(db);
  }
  return getStudyProfileStats();
}

export function resetUserName(): StudyProfileStats {
  const db = loadDb();
  db.userName = null;
  db.studentClass = null;
  persistDb(db);
  return getStudyProfileStats();
}

export function getAppSettings(): AppSettings {
  return loadDb().settings;
}

export function updateAppSettings(patch: Partial<AppSettings>): AppSettings {
  const db = loadDb();
  const current = db.settings;
  const next: AppSettings = {
    ...current,
    theme: patch.theme === 'light' || patch.theme === 'dark' ? patch.theme : current.theme,
    aiModel:
      typeof patch.aiModel === 'string' && patch.aiModel.trim()
        ? patch.aiModel.trim().slice(0, 48)
        : current.aiModel,
    questionsPerCapture:
      typeof patch.questionsPerCapture === 'number' && Number.isFinite(patch.questionsPerCapture)
        ? Math.min(8, Math.max(2, Math.round(patch.questionsPerCapture)))
        : current.questionsPerCapture,
    captureIntervalSec:
      typeof patch.captureIntervalSec === 'number' && Number.isFinite(patch.captureIntervalSec)
        ? Math.min(120, Math.max(5, Math.round(patch.captureIntervalSec)))
        : current.captureIntervalSec,
    cameraAutoScanIntervalSec:
      typeof patch.cameraAutoScanIntervalSec === 'number' &&
      Number.isFinite(patch.cameraAutoScanIntervalSec)
        ? Math.min(30, Math.max(5, Math.round(patch.cameraAutoScanIntervalSec)))
        : Math.max(5, current.cameraAutoScanIntervalSec),
    autoDetectChangesOnly:
      typeof patch.autoDetectChangesOnly === 'boolean'
        ? patch.autoDetectChangesOnly
        : current.autoDetectChangesOnly,
    orbIdleTimeoutSec:
      typeof patch.orbIdleTimeoutSec === 'number' && Number.isFinite(patch.orbIdleTimeoutSec)
        ? Math.min(60, Math.max(2, Math.round(patch.orbIdleTimeoutSec)))
        : current.orbIdleTimeoutSec,
    orbIdleOpacity:
      typeof patch.orbIdleOpacity === 'number' && Number.isFinite(patch.orbIdleOpacity)
        ? Math.min(0.5, Math.max(0.05, Number(patch.orbIdleOpacity.toFixed(2))))
        : current.orbIdleOpacity,
    orbSize:
      patch.orbSize === 'sm' || patch.orbSize === 'md' || patch.orbSize === 'lg'
        ? patch.orbSize
        : current.orbSize,
    orbGlowEnabled:
      typeof patch.orbGlowEnabled === 'boolean' ? patch.orbGlowEnabled : current.orbGlowEnabled,
    notificationsEnabled:
      typeof patch.notificationsEnabled === 'boolean'
        ? patch.notificationsEnabled
        : current.notificationsEnabled,
    autoShareQuizzes:
      typeof patch.autoShareQuizzes === 'boolean'
        ? patch.autoShareQuizzes
        : current.autoShareQuizzes,
    aiRouter: patch.aiRouter
      ? {
          disabledPools: Array.isArray(patch.aiRouter.disabledPools)
            ? patch.aiRouter.disabledPools.filter(
                (p): p is NonNullable<AppSettings['aiRouter']>['disabledPools'][number] =>
                  p === 'vision_quiz' ||
                  p === 'text_high_quota' ||
                  p === 'live_unlimited' ||
                  p === 'embeddings' ||
                  p === 'tts_audio'
              )
            : (current.aiRouter?.disabledPools ?? []),
          disabledModelIds: Array.isArray(patch.aiRouter.disabledModelIds)
            ? patch.aiRouter.disabledModelIds
                .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
                .map((id) => id.trim().slice(0, 80))
                .slice(0, 100)
            : (current.aiRouter?.disabledModelIds ?? []),
          customModels: Array.isArray(patch.aiRouter.customModels)
            ? patch.aiRouter.customModels
                .filter(
                  (m) =>
                    m &&
                    typeof m.id === 'string' &&
                    m.id.trim().length >= 3 &&
                    (m.pool === 'vision_quiz' ||
                      m.pool === 'text_high_quota' ||
                      m.pool === 'live_unlimited' ||
                      m.pool === 'embeddings' ||
                      m.pool === 'tts_audio')
                )
                .map((m) => ({
                  id: m.id.trim().slice(0, 80),
                  label: (typeof m.label === 'string' && m.label.trim() ? m.label.trim() : m.id.trim()).slice(0, 80),
                  pool: m.pool,
                  quotaLabel:
                    typeof m.quotaLabel === 'string' && m.quotaLabel.trim()
                      ? m.quotaLabel.trim().slice(0, 60)
                      : 'Custom Free-Tier Model',
                  enabled: m.enabled !== false,
                }))
                .slice(0, 40)
            : (current.aiRouter?.customModels ?? []),
        }
      : (current.aiRouter ?? {
          disabledPools: [],
          disabledModelIds: [],
          customModels: [],
        }),
  };
  db.settings = next;
  persistDb(db);
  return next;
}

export function listQuizzes(): QuizFile[] {
  const db = loadDb();
  return [...db.quizzes].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export function getQuizById(id: string): QuizFile | undefined {
  const db = loadDb();
  return db.quizzes.find((q) => q.id === id);
}

export function createQuizFile(input: {
  id?: string;
  title: string;
  subject: string;
  language?: string;
  isShared?: boolean;
  isCommunity?: boolean;
  authorName?: string;
  sourceSummary?: string;
}): QuizFile {
  const db = loadDb();
  const now = new Date().toISOString();
  const safeCustomId =
    typeof input.id === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(input.id.trim())
      ? input.id.trim()
      : null;
  const quiz: QuizFile = {
    id: safeCustomId ?? `quiz-${crypto.randomBytes(6).toString('hex')}`,
    title: input.title.trim() || 'Untitled Study Session',
    subject: input.subject.trim() || 'General',
    language: input.language?.trim() || 'auto',
    pinned: false,
    captureCount: 0,
    questions: [],
    attemptHistory: [],
    bestScorePercent: null,
    authorName: input.authorName?.trim() || db.userName || 'You',
    isCommunity: Boolean(input.isCommunity),
    isShared: typeof input.isShared === 'boolean' ? input.isShared : db.settings.autoShareQuizzes,
    sourceSummary: input.sourceSummary?.trim() || 'Study Session',
    createdAt: now,
    updatedAt: now,
  };
  db.quizzes.unshift(quiz);
  touchStudyStreak(db);
  persistDb(db);
  return quiz;
}

function computeQuizContentFingerprint(questions: Array<{ question: string }>): string {
  if (!questions || questions.length === 0) return '';
  const canonical = questions
    .map((q) => normalizeQuestionKey(q.question))
    .filter(Boolean)
    .sort()
    .join('|');
  if (!canonical) return '';
  return crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 20);
}

function hasExistingSharedDuplicate(db: StudyDatabase, quizId: string, fingerprint: string): boolean {
  if (!fingerprint) return false;
  return db.quizzes.some((other) => {
    if (other.id === quizId) return false;
    if (!other.isShared && !other.isCommunity) return false;
    const otherFp = other.contentFingerprint || computeQuizContentFingerprint(other.questions);
    return otherFp === fingerprint;
  });
}

export function cloneQuizToMyLibrary(quizId: string): QuizFile | null {
  const db = loadDb();
  const source = db.quizzes.find((q) => q.id === quizId);
  if (!source) return null;
  const now = new Date().toISOString();
  const fp = source.contentFingerprint || computeQuizContentFingerprint(source.questions);

  // Prevent duplicating the same cloned quiz in My Quizzes
  const existingPersonalCopy = db.quizzes.find(
    (q) =>
      !q.isCommunity &&
      q.id !== source.id &&
      (q.contentFingerprint || computeQuizContentFingerprint(q.questions)) === fp &&
      fp.length > 0
  );
  if (existingPersonalCopy) {
    return existingPersonalCopy;
  }

  const cloned: QuizFile = {
    ...source,
    id: `quiz-${crypto.randomBytes(6).toString('hex')}`,
    title: `${source.title} (My Copy)`,
    pinned: false,
    isCommunity: false,
    // Cloned quizzes stay private so they never bounce duplicates back into Others' Quizzes
    isShared: false,
    sharedAt: null,
    contentFingerprint: fp,
    sourceSummary: "Saved from Others' Quizzes",
    authorName: db.userName || 'You',
    attemptHistory: [],
    bestScorePercent: null,
    questions: source.questions.map((q) => ({
      ...q,
      id: `q-${crypto.randomBytes(5).toString('hex')}`,
      attempts: 0,
      wrongCount: 0,
      skippedCount: 0,
      lastAnsweredCorrect: null,
      createdAt: now,
    })),
    createdAt: now,
    updatedAt: now,
  };
  db.quizzes.unshift(cloned);
  touchStudyStreak(db);
  persistDb(db);
  return cloned;
}

/**
 * Builds a transient Weak Practice CBT session using the ORIGINAL real question IDs.
 * It is NEVER saved into My Quizzes or Others' Quizzes, so practicing weak questions
 * never clutters the library or duplicates questions in the Weak Bank.
 */
export function buildTransientWeakPracticeQuiz(questionIds: string[]): QuizFile | null {
  const db = loadDb();
  const wanted = new Set(questionIds);
  const picked: QuizQuestion[] = [];
  const seenIds = new Set<string>();
  const subjects = new Set<string>();

  for (const quiz of db.quizzes) {
    if (quiz.isCommunity || quiz.isWeakPractice) continue;
    for (const q of quiz.questions) {
      if (wanted.has(q.id) && !seenIds.has(q.id)) {
        seenIds.add(q.id);
        picked.push(q);
        subjects.add(quiz.subject);
      }
    }
  }

  if (picked.length === 0) return null;

  const now = new Date().toISOString();
  const primarySubject = subjects.size === 1 ? Array.from(subjects)[0] : 'Mixed Revision';
  return {
    id: `weak-session-${crypto.randomBytes(5).toString('hex')}`,
    title: `Weak Bank Practice (${picked.length} Qs)`,
    subject: primarySubject,
    language: 'auto',
    pinned: false,
    captureCount: 0,
    authorName: db.userName || 'You',
    isCommunity: false,
    isShared: false,
    sharedAt: null,
    isWeakPractice: true,
    sourceSummary: 'Weak Bank Practice Session',
    questions: picked,
    attemptHistory: [],
    bestScorePercent: null,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Records a completed transient Weak Practice CBT session directly against the original
 * source questions in db.quizzes. Every correctly solved question is marked mastered
 * (lastAnsweredCorrect = true, skippedCount = 0) and automatically cleared from Weak Bank.
 */
export function recordWeakPracticeAttempt(payload: {
  questionIds: string[];
  durationSeconds: number;
  answers: Array<{ questionId: string; selectedIndex: number }>;
}): {
  quizzes: QuizFile[];
  attempt: QuizAttemptSummary;
  masteredCount: number;
  stats: StudyProfileStats;
} | null {
  const db = loadDb();
  const wantedSet = new Set(payload.questionIds);
  const selectedMap: Record<string, number> = {};
  for (const ans of payload.answers) {
    selectedMap[ans.questionId] = ans.selectedIndex;
    wantedSet.add(ans.questionId);
  }

  const matchedQuestions: QuizQuestion[] = [];
  const subjects = new Set<string>();
  let masteredCount = 0;
  const now = new Date().toISOString();

  for (const quiz of db.quizzes) {
    if (quiz.isCommunity || quiz.isWeakPractice) continue;
    let quizTouched = false;
    for (const q of quiz.questions) {
      if (!wantedSet.has(q.id)) continue;
      matchedQuestions.push(q);
      subjects.add(quiz.subject);
      quizTouched = true;

      if (selectedMap[q.id] === undefined) {
        q.skippedCount = (q.skippedCount ?? 0) + 1;
        continue;
      }
      const isCorrect = selectedMap[q.id] === q.correctIndex;
      q.attempts += 1;
      q.lastAnsweredCorrect = isCorrect;
      if (isCorrect) {
        q.skippedCount = 0;
        masteredCount += 1;
      } else {
        q.wrongCount += 1;
      }
    }
    if (quizTouched) {
      quiz.updatedAt = now;
    }
  }

  if (matchedQuestions.length === 0) return null;

  const primarySubject = subjects.size === 1 ? Array.from(subjects)[0] : 'Mixed Revision';
  const evaluation = evaluateCbtQuiz(matchedQuestions, selectedMap, primarySubject);
  const attempt: QuizAttemptSummary = {
    id: `att-${crypto.randomBytes(5).toString('hex')}`,
    mode: 'practice',
    correctCount: evaluation.correctCount,
    wrongCount: evaluation.wrongCount,
    skippedCount: evaluation.skippedCount,
    totalCount: evaluation.totalCount,
    scorePercent: evaluation.scorePercent,
    accuracyPercent: evaluation.accuracyPercent,
    durationSeconds: Math.max(1, Math.round(payload.durationSeconds)),
    completedAt: now,
    topicBreakdown: evaluation.topicBreakdown,
  };

  touchStudyStreak(db);
  persistDb(db);
  return {
    quizzes: db.quizzes,
    attempt,
    masteredCount,
    stats: getStudyProfileStats(),
  };
}

export function updateQuizMeta(
  id: string,
  patch: Partial<Pick<QuizFile, 'title' | 'subject' | 'pinned' | 'isShared'>>
): QuizFile | null {
  const db = loadDb();
  const quiz = db.quizzes.find((q) => q.id === id);
  if (!quiz) return null;

  if (typeof patch.title === 'string' && patch.title.trim()) {
    quiz.title = patch.title.trim().slice(0, 120);
  }
  if (typeof patch.subject === 'string' && patch.subject.trim()) {
    quiz.subject = patch.subject.trim().slice(0, 60);
  }
  if (typeof patch.pinned === 'boolean') {
    quiz.pinned = patch.pinned;
  }
  if (typeof patch.isShared === 'boolean') {
    if (patch.isShared) {
      const fp = quiz.contentFingerprint || computeQuizContentFingerprint(quiz.questions);
      quiz.contentFingerprint = fp;
      // Guarantee single-time sharing: never publish an identical duplicate into Others' Quizzes
      if (!hasExistingSharedDuplicate(db, quiz.id, fp)) {
        quiz.isShared = true;
        if (!quiz.sharedAt) quiz.sharedAt = new Date().toISOString();
      } else {
        quiz.isShared = false;
      }
    } else {
      quiz.isShared = false;
    }
  }
  quiz.updatedAt = new Date().toISOString();
  persistDb(db);
  return quiz;
}

export function deleteQuizFile(id: string): boolean {
  const db = loadDb();
  const idx = db.quizzes.findIndex((q) => q.id === id);
  if (idx === -1) return false;
  db.quizzes.splice(idx, 1);
  persistDb(db);
  return true;
}

export interface IncomingQuestionDraft {
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  hint: string;
  importance: 'high' | 'medium';
  conceptTag: string;
  sourceLabel: string;
  sourceType: SourceType;
  flashcardFront: string;
  flashcardBack: string;
}

export function appendExtractedQuestions(
  quizId: string,
  drafts: IncomingQuestionDraft[],
  suggestedTitle?: string
): { quiz: QuizFile; addedQuestions: QuizQuestion[] } | null {
  const db = loadDb();
  const quiz = db.quizzes.find((q) => q.id === quizId);
  if (!quiz) return null;

  const uniqueDrafts = deduplicateQuestions(quiz.questions, drafts);
  const now = new Date().toISOString();

  const addedQuestions: QuizQuestion[] = uniqueDrafts.map((d) => ({
    id: `q-${crypto.randomBytes(5).toString('hex')}`,
    question: d.question.trim(),
    options: d.options,
    correctIndex: Math.min(3, Math.max(0, Math.round(d.correctIndex))),
    explanation: d.explanation.trim(),
    hint: d.hint.trim(),
    importance: d.importance === 'high' ? 'high' : 'medium',
    conceptTag: d.conceptTag.trim() || quiz.subject,
    sourceLabel: d.sourceLabel.trim() || 'Captured Study Frame',
    sourceType: d.sourceType,
    flashcardFront: d.flashcardFront.trim() || d.question.trim(),
    flashcardBack: d.flashcardBack.trim() || d.options[d.correctIndex] || d.explanation.trim(),
    bookmarked: false,
    attempts: 0,
    wrongCount: 0,
    skippedCount: 0,
    lastAnsweredCorrect: null,
    spacedRepetition: {
      intervalDays: 1,
      easeFactor: 2.5,
      repetitions: 0,
      nextReviewAt: now,
    },
    createdAt: now,
  }));

  quiz.questions.push(...addedQuestions);
  quiz.captureCount += 1;
  quiz.contentFingerprint = computeQuizContentFingerprint(quiz.questions);
  if (quiz.isShared) {
    if (hasExistingSharedDuplicate(db, quiz.id, quiz.contentFingerprint)) {
      quiz.isShared = false;
    } else if (!quiz.sharedAt) {
      quiz.sharedAt = now;
    }
  }
  if (
    suggestedTitle &&
    suggestedTitle.trim() &&
    (quiz.title === 'Untitled Study Session' ||
      quiz.title.startsWith('New Study Session') ||
      quiz.title.startsWith('Live Screen Study') ||
      quiz.title.startsWith('Camera Study Session'))
  ) {
    quiz.title = suggestedTitle.trim().slice(0, 120);
  }
  quiz.updatedAt = now;
  touchStudyStreak(db);
  persistDb(db);

  return { quiz, addedQuestions };
}

export function recordQuizAttempt(
  quizId: string,
  payload: {
    mode: 'practice' | 'exam';
    durationSeconds: number;
    answers: Array<{ questionId: string; selectedIndex: number }>;
  }
): { quiz: QuizFile; attempt: QuizAttemptSummary } | null {
  const db = loadDb();
  const quiz = db.quizzes.find((q) => q.id === quizId);
  if (!quiz) return null;

  const selectedMap: Record<string, number> = {};
  for (const ans of payload.answers) {
    selectedMap[ans.questionId] = ans.selectedIndex;
  }

  const evaluation = evaluateCbtQuiz(quiz.questions, selectedMap, quiz.subject);

  for (const q of quiz.questions) {
    if (selectedMap[q.id] === undefined) {
      q.skippedCount = (q.skippedCount ?? 0) + 1;
      continue;
    }
    const isCorrect = selectedMap[q.id] === q.correctIndex;
    q.attempts += 1;
    q.lastAnsweredCorrect = isCorrect;
    if (isCorrect) {
      // Mastered on latest attempt -> clear skipped status so Weak Bank removes it
      q.skippedCount = 0;
    } else {
      q.wrongCount += 1;
    }
  }

  const attempt: QuizAttemptSummary = {
    id: `att-${crypto.randomBytes(5).toString('hex')}`,
    mode: payload.mode,
    correctCount: evaluation.correctCount,
    wrongCount: evaluation.wrongCount,
    skippedCount: evaluation.skippedCount,
    totalCount: evaluation.totalCount,
    scorePercent: evaluation.scorePercent,
    accuracyPercent: evaluation.accuracyPercent,
    durationSeconds: Math.max(1, Math.round(payload.durationSeconds)),
    completedAt: new Date().toISOString(),
    topicBreakdown: evaluation.topicBreakdown,
  };

  quiz.attemptHistory.unshift(attempt);
  quiz.attemptHistory = quiz.attemptHistory.slice(0, 30);
  if (quiz.bestScorePercent === null || evaluation.scorePercent > quiz.bestScorePercent) {
    quiz.bestScorePercent = evaluation.scorePercent;
  }
  quiz.updatedAt = new Date().toISOString();
  touchStudyStreak(db);
  persistDb(db);
  return { quiz, attempt };
}

export function updateQuestionState(
  questionId: string,
  patch: {
    bookmarked?: boolean;
    reviewRating?: ReviewRating;
    answeredCorrect?: boolean;
  }
): { quizId: string; question: QuizQuestion } | null {
  const db = loadDb();
  for (const quiz of db.quizzes) {
    const q = quiz.questions.find((item) => item.id === questionId);
    if (!q) continue;

    if (typeof patch.bookmarked === 'boolean') {
      q.bookmarked = patch.bookmarked;
    }
    if (patch.reviewRating) {
      q.spacedRepetition = computeSpacedRepetition(q.spacedRepetition, patch.reviewRating);
    }
    if (typeof patch.answeredCorrect === 'boolean') {
      q.attempts += 1;
      q.lastAnsweredCorrect = patch.answeredCorrect;
      if (patch.answeredCorrect) {
        // Solving a weak question correctly clears it from Weak Bank
        q.skippedCount = 0;
      } else {
        q.wrongCount += 1;
      }
    }
    quiz.updatedAt = new Date().toISOString();
    touchStudyStreak(db);
    persistDb(db);
    return { quizId: quiz.id, question: q };
  }
  return null;
}

export function deleteQuestionById(questionId: string): boolean {
  const db = loadDb();
  for (const quiz of db.quizzes) {
    const idx = quiz.questions.findIndex((item) => item.id === questionId);
    if (idx !== -1) {
      quiz.questions.splice(idx, 1);
      quiz.updatedAt = new Date().toISOString();
      persistDb(db);
      return true;
    }
  }
  return false;
}

export function getStudyProfileStats(): StudyProfileStats {
  const db = loadDb();
  const nowMs = Date.now();
  let totalQuestions = 0;
  let weakQuestionsCount = 0;
  let dueForReviewCount = 0;
  let myQuizzesCount = 0;
  let othersQuizzesCount = 0;

  for (const quiz of db.quizzes) {
    if (quiz.isWeakPractice || quiz.sourceSummary === 'Weak Bank Generator') continue;
    if (quiz.isCommunity) {
      othersQuizzesCount += 1;
    } else {
      myQuizzesCount += 1;
    }
    totalQuestions += quiz.questions.length;
    for (const q of quiz.questions) {
      if (!quiz.isCommunity) {
        const isCurrentlyWeak =
          q.lastAnsweredCorrect === false ||
          ((q.skippedCount ?? 0) > 0 && q.lastAnsweredCorrect !== true);
        if (isCurrentlyWeak) {
          weakQuestionsCount += 1;
        }
      }
      if (new Date(q.spacedRepetition.nextReviewAt).getTime() <= nowMs) {
        dueForReviewCount += 1;
      }
    }
  }

  return {
    userName: db.userName,
    studentClass: db.studentClass ?? null,
    streakDays: db.streakDays,
    totalQuizzes: db.quizzes.length,
    myQuizzesCount,
    othersQuizzesCount,
    totalQuestions,
    weakQuestionsCount,
    dueForReviewCount,
    developerEmail: getDeveloperEmail(),
  };
}

export function getAdminStorageStats() {
  const db = loadDb();
  let questionsCount = 0;
  let attemptsCount = 0;
  for (const quiz of db.quizzes) {
    questionsCount += quiz.questions.length;
    attemptsCount += quiz.attemptHistory.length;
  }
  let dbSizeBytes = 0;
  try {
    if (fs.existsSync(DB_FILE)) {
      dbSizeBytes = fs.statSync(DB_FILE).size;
    }
  } catch {
    dbSizeBytes = 0;
  }

  return {
    quizFilesCount: db.quizzes.length,
    questionsCount,
    attemptsCount,
    dbSizeBytes,
    lastUpdatedAt: db.updatedAt,
  };
}

export function resetToSeedData(): StudyDatabase {
  const db = loadDb();
  const preservedAdmin = db.adminCredential;
  const preservedName = db.userName;
  const preservedSettings = db.settings;
  const fresh = createInitialDb();
  fresh.adminCredential = preservedAdmin;
  fresh.userName = preservedName;
  fresh.settings = preservedSettings;
  persistDb(fresh);
  return fresh;
}

export function clearAllQuizzes(): StudyDatabase {
  const db = loadDb();
  db.quizzes = [];
  persistDb(db);
  return db;
}

export function getDbSnapshotForExport() {
  const db = loadDb();
  return {
    exportedAt: new Date().toISOString(),
    userName: db.userName,
    developerEmail: getDeveloperEmail(),
    streakDays: db.streakDays,
    settings: db.settings,
    quizzes: db.quizzes,
  };
}

export function restoreFromBackupSnapshot(payload: unknown): {
  ok: boolean;
  error?: string;
  quizzes?: QuizFile[];
  stats?: StudyProfileStats;
  settings?: AppSettings;
} {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, error: 'Invalid backup file format.' };
  }
  const obj = payload as Record<string, unknown>;
  if (!Array.isArray(obj.quizzes)) {
    return { ok: false, error: 'Backup file is missing a valid quizzes array.' };
  }

  const sanitized: QuizFile[] = [];
  for (const item of obj.quizzes.slice(0, 200)) {
    if (
      item &&
      typeof item === 'object' &&
      typeof (item as QuizFile).id === 'string' &&
      typeof (item as QuizFile).title === 'string' &&
      Array.isArray((item as QuizFile).questions)
    ) {
      sanitized.push(item as QuizFile);
    }
  }

  const db = loadDb();
  db.quizzes = sanitized;
  if (typeof obj.userName === 'string' && obj.userName.trim()) {
    db.userName = obj.userName.trim().slice(0, 60);
  }
  if (typeof obj.streakDays === 'number' && Number.isFinite(obj.streakDays)) {
    db.streakDays = Math.max(1, Math.round(obj.streakDays));
  }
  if (obj.settings && typeof obj.settings === 'object') {
    db.settings = { ...getDefaultSettings(), ...(obj.settings as Partial<AppSettings>) };
  }
  persistDb(db);
  return {
    ok: true,
    quizzes: listQuizzes(),
    stats: getStudyProfileStats(),
    settings: db.settings,
  };
}
