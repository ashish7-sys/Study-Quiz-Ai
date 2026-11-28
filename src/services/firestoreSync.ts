import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { QuizAttemptSummary, QuizFile, QuizQuestion } from '../types';

// Blueprint constants synchronized verbatim with firebase-blueprint.json & firestore.rules
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const MAX_QUESTIONS = 220;
const MAX_ATTEMPTS = 50;

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  if (cleaned.length >= 1 && VALID_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}-${Date.now().toString(36)}`;
}

function clampString(raw: unknown, maxLen: number, fallback: string): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  const safe = s.length > 0 ? s : fallback;
  return safe.slice(0, maxLen);
}

function clampOptionalString(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function clampNumber(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, raw));
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val.trim()) return val;
  return new Date().toISOString();
}

/**
 * Deterministic client-side fingerprint matching ^[a-zA-Z0-9_-]+$ so the exact same
 * quiz maps to the exact same document ID in /sharedQuizzes/{fingerprintId}.
 */
export function computeQuizFingerprintId(quiz: Pick<QuizFile, 'contentFingerprint' | 'questions'>): string {
  if (
    typeof quiz.contentFingerprint === 'string' &&
    quiz.contentFingerprint.length >= 8 &&
    VALID_ID_REGEX.test(quiz.contentFingerprint)
  ) {
    return quiz.contentFingerprint.startsWith('fp_')
      ? quiz.contentFingerprint.slice(0, 64)
      : `fp_${quiz.contentFingerprint}`.slice(0, 64);
  }
  const canonical = (quiz.questions ?? [])
    .map((q) =>
      String(q.question || '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim()
    )
    .filter(Boolean)
    .sort()
    .join('|');
  if (!canonical) return '';

  // Dual 32-bit FNV-1a hash -> 16-char deterministic hex fingerprint
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex = `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
  return `fp_${hex}`;
}

function sanitizeQuestionForCloud(q: QuizQuestion, stripPersonalStats: boolean): Record<string, unknown> {
  const opts = Array.isArray(q.options) ? q.options.slice(0, 4) : ['', '', '', ''];
  while (opts.length < 4) opts.push('');
  const safeOpts: [string, string, string, string] = [
    clampOptionalString(opts[0], 400),
    clampOptionalString(opts[1], 400),
    clampOptionalString(opts[2], 400),
    clampOptionalString(opts[3], 400),
  ];

  return {
    id: sanitizeId(q.id || `q-${Math.random().toString(36).slice(2, 8)}`, 'q'),
    question: clampString(q.question, 1200, 'Question'),
    options: safeOpts,
    correctIndex: clampNumber(q.correctIndex, 0, 3, 0),
    explanation: clampOptionalString(q.explanation, 2400),
    hint: clampOptionalString(q.hint, 500),
    importance: q.importance === 'high' ? 'high' : 'medium',
    conceptTag: clampString(q.conceptTag, 80, 'General'),
    sourceLabel: clampString(q.sourceLabel, 100, 'AI Quiz'),
    sourceType: q.sourceType || 'notes',
    flashcardFront: clampOptionalString(q.flashcardFront || q.question, 800),
    flashcardBack: clampOptionalString(q.flashcardBack || safeOpts[0], 1200),
    bookmarked: stripPersonalStats ? false : Boolean(q.bookmarked),
    attempts: stripPersonalStats ? 0 : clampNumber(q.attempts, 0, 10000, 0),
    wrongCount: stripPersonalStats ? 0 : clampNumber(q.wrongCount, 0, 10000, 0),
    skippedCount: stripPersonalStats ? 0 : clampNumber(q.skippedCount, 0, 10000, 0),
    lastAnsweredCorrect:
      stripPersonalStats
        ? null
        : typeof q.lastAnsweredCorrect === 'boolean'
        ? q.lastAnsweredCorrect
        : null,
    spacedRepetition: stripPersonalStats
      ? {
          intervalDays: 1,
          easeFactor: 2.5,
          repetitions: 0,
          nextReviewAt: new Date().toISOString(),
        }
      : {
          intervalDays: clampNumber(q.spacedRepetition?.intervalDays, 1, 3650, 1),
          easeFactor: clampNumber(q.spacedRepetition?.easeFactor, 1.3, 4.0, 2.5),
          repetitions: clampNumber(q.spacedRepetition?.repetitions, 0, 5000, 0),
          nextReviewAt: clampString(q.spacedRepetition?.nextReviewAt, 64, new Date().toISOString()),
        },
    createdAt: clampString(q.createdAt, 64, new Date().toISOString()),
  };
}

function sanitizeAttemptForCloud(a: QuizAttemptSummary): Record<string, unknown> {
  return {
    id: sanitizeId(a.id || `att-${Date.now().toString(36)}`, 'att'),
    mode: a.mode === 'exam' ? 'exam' : 'practice',
    correctCount: clampNumber(a.correctCount, 0, 500, 0),
    wrongCount: clampNumber(a.wrongCount, 0, 500, 0),
    skippedCount: clampNumber(a.skippedCount, 0, 500, 0),
    totalCount: clampNumber(a.totalCount, 0, 500, 0),
    scorePercent: clampNumber(a.scorePercent, 0, 100, 0),
    accuracyPercent: clampNumber(a.accuracyPercent, 0, 100, 0),
    durationSeconds: clampNumber(a.durationSeconds, 0, 86400, 1),
    completedAt: clampString(a.completedAt, 64, new Date().toISOString()),
    topicBreakdown: Array.isArray(a.topicBreakdown) ? a.topicBreakdown.slice(0, 30) : [],
  };
}

export interface CloudUserProfileData {
  uid: string;
  userName: string;
  studentClass: string;
  streakDays: number;
  lastStudyDate: string;
  theme: 'dark' | 'light';
  autoShareQuizzes: boolean;
  isNewProfile?: boolean;
}

/**
 * Ensures /users/{uid} exists (required by Master Gate before writing subcollection quizzes)
 * and syncs student profile/settings cleanly.
 */
export async function ensureCloudUserProfile(
  user: User,
  input: {
    userName?: string | null;
    studentClass?: string | null;
    streakDays?: number;
    lastStudyDate?: string | null;
    theme?: 'dark' | 'light';
    autoShareQuizzes?: boolean;
  }
): Promise<CloudUserProfileData> {
  const uid = sanitizeId(user.uid, 'user');
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  const fallbackName = clampString(
    input.userName || user.displayName || user.email?.split('@')[0],
    60,
    'Student'
  );
  const fallbackClass = clampString(input.studentClass, 60, 'Class 10');
  const today = new Date().toISOString().slice(0, 10);

  if (!snap.exists()) {
    const resolvedTheme: 'dark' | 'light' = input.theme === 'light' ? 'light' : 'dark';
    const payload = {
      uid,
      userName: fallbackName,
      studentClass: fallbackClass,
      streakDays: clampNumber(input.streakDays, 0, 10000, 1),
      lastStudyDate: clampOptionalString(input.lastStudyDate || today, 32),
      theme: resolvedTheme,
      autoShareQuizzes: input.autoShareQuizzes !== false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(ref, payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
    return {
      uid: payload.uid,
      userName: payload.userName,
      studentClass: payload.studentClass,
      streakDays: payload.streakDays,
      lastStudyDate: payload.lastStudyDate,
      theme: payload.theme,
      autoShareQuizzes: payload.autoShareQuizzes,
      isNewProfile: true,
    };
  }

  const existing = snap.data();
  const nextProfile: CloudUserProfileData = {
    uid,
    userName: clampString(input.userName || existing.userName || fallbackName, 60, 'Student'),
    studentClass: clampString(input.studentClass || existing.studentClass || fallbackClass, 60, 'Class 10'),
    streakDays: Math.max(
      clampNumber(existing.streakDays, 0, 10000, 1),
      clampNumber(input.streakDays, 0, 10000, 1)
    ),
    lastStudyDate: clampOptionalString(input.lastStudyDate || existing.lastStudyDate || today, 32),
    theme:
      input.theme === 'light' || input.theme === 'dark'
        ? input.theme
        : existing.theme === 'light'
        ? 'light'
        : 'dark',
    autoShareQuizzes:
      typeof input.autoShareQuizzes === 'boolean'
        ? input.autoShareQuizzes
        : Boolean(existing.autoShareQuizzes),
  };

  try {
    await updateDoc(ref, {
      userName: nextProfile.userName,
      studentClass: nextProfile.studentClass,
      streakDays: nextProfile.streakDays,
      lastStudyDate: nextProfile.lastStudyDate,
      theme: nextProfile.theme,
      autoShareQuizzes: nextProfile.autoShareQuizzes,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  return { ...nextProfile, isNewProfile: false };
}

/**
 * Syncs a personal AI-generated quiz to /users/{uid}/quizzes/{quizId}.
 * Never syncs transient Weak Bank practice sessions or community-owned quizzes.
 */
export async function syncMyQuizToCloud(
  user: User,
  quiz: QuizFile,
  profileFallback?: { userName?: string | null; studentClass?: string | null }
): Promise<void> {
  if (quiz.isCommunity || quiz.isWeakPractice || quiz.sourceSummary === 'Weak Bank Generator') {
    return;
  }

  const uid = sanitizeId(user.uid, 'user');
  const quizId = sanitizeId(quiz.id, 'quiz');
  const path = `users/${uid}/quizzes/${quizId}`;
  const ref = doc(db, 'users', uid, 'quizzes', quizId);

  const fp = computeQuizFingerprintId(quiz);
  const questions = (quiz.questions ?? [])
    .slice(0, MAX_QUESTIONS)
    .map((q) => sanitizeQuestionForCloud(q, false));
  const attempts = (quiz.attemptHistory ?? [])
    .slice(0, MAX_ATTEMPTS)
    .map((a) => sanitizeAttemptForCloud(a));

  const authorName = clampString(
    quiz.authorName && quiz.authorName !== 'You'
      ? quiz.authorName
      : profileFallback?.userName || user.displayName || 'Student',
    60,
    'Student'
  );

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (!snap.exists()) {
    const createPayload = {
      id: quizId,
      ownerId: uid,
      title: clampString(quiz.title, 140, 'Untitled Study Session'),
      subject: clampString(quiz.subject, 80, 'General'),
      language: clampString(quiz.language, 40, 'auto'),
      pinned: Boolean(quiz.pinned),
      captureCount: clampNumber(quiz.captureCount, 0, 5000, 0),
      authorName,
      isShared: Boolean(quiz.isShared),
      sharedAt: clampOptionalString(quiz.sharedAt ?? '', 64),
      contentFingerprint: fp.slice(0, 64),
      sourceSummary: clampString(quiz.sourceSummary, 120, 'AI Study Quiz'),
      bestScorePercent:
        typeof quiz.bestScorePercent === 'number'
          ? clampNumber(quiz.bestScorePercent, 0, 100, 0)
          : -1,
      questions,
      attemptHistory: attempts,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(ref, createPayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  } else {
    const updatePayload = {
      title: clampString(quiz.title, 140, 'Untitled Study Session'),
      subject: clampString(quiz.subject, 80, 'General'),
      language: clampString(quiz.language, 40, 'auto'),
      captureCount: clampNumber(quiz.captureCount, 0, 5000, 0),
      isShared: Boolean(quiz.isShared),
      sharedAt: clampOptionalString(quiz.sharedAt ?? '', 64),
      contentFingerprint: fp.slice(0, 64),
      bestScorePercent:
        typeof quiz.bestScorePercent === 'number'
          ? clampNumber(quiz.bestScorePercent, 0, 100, 0)
          : -1,
      questions,
      attemptHistory: attempts,
      updatedAt: serverTimestamp(),
    };
    try {
      await updateDoc(ref, updatePayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    // If pinned changed, run Action 1 metadata update cleanly
    if (Boolean(snap.data().pinned) !== Boolean(quiz.pinned)) {
      try {
        await updateDoc(ref, {
          pinned: Boolean(quiz.pinned),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    }
  }
}

/**
 * Publishes an AI-generated quiz to multi-user Others' Quizzes (/sharedQuizzes/{fingerprintId})
 * AT MOST ONCE. If an identical quiz fingerprint already exists, this is a no-op!
 */
export async function publishSharedQuizOnceToCloud(
  user: User,
  quiz: QuizFile,
  studentClass: string,
  displayName?: string | null
): Promise<boolean> {
  if (
    quiz.isCommunity ||
    quiz.isWeakPractice ||
    !quiz.isShared ||
    !Array.isArray(quiz.questions) ||
    quiz.questions.length === 0
  ) {
    return false;
  }

  const fp = computeQuizFingerprintId(quiz);
  if (!fp || fp.length < 8) return false;

  const uid = sanitizeId(user.uid, 'user');
  const fingerprintId = sanitizeId(fp, 'fp');
  const path = `sharedQuizzes/${fingerprintId}`;
  const ref = doc(db, 'sharedQuizzes', fingerprintId);

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  // Single-share guarantee: never re-publish the same quiz twice into Others' Quizzes
  if (existingSnap.exists()) {
    return false;
  }

  const sanitizedQuestions = quiz.questions
    .slice(0, MAX_QUESTIONS)
    .map((q) => sanitizeQuestionForCloud(q, true));

  const payload = {
    id: fingerprintId,
    sourceQuizId: sanitizeId(quiz.id, 'quiz'),
    authorId: uid,
    authorName: clampString(
      displayName || (quiz.authorName !== 'You' ? quiz.authorName : '') || user.displayName,
      60,
      'Student'
    ),
    studentClass: clampString(studentClass, 60, 'Class 10'),
    title: clampString(quiz.title, 140, 'Shared Study Quiz'),
    subject: clampString(quiz.subject, 80, 'General'),
    language: clampString(quiz.language, 40, 'auto'),
    contentFingerprint: fingerprintId,
    sourceSummary: clampString(quiz.sourceSummary, 120, 'AI Study Quiz'),
    visibility: 'public' as const,
    questionCount: sanitizedQuestions.length,
    questions: sanitizedQuestions,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function unpublishSharedQuizFromCloud(user: User, quiz: QuizFile): Promise<void> {
  const fp = computeQuizFingerprintId(quiz);
  if (!fp || fp.length < 8) return;

  const fingerprintId = sanitizeId(fp, 'fp');
  const path = `sharedQuizzes/${fingerprintId}`;
  const ref = doc(db, 'sharedQuizzes', fingerprintId);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (!snap.exists()) return;
  if (snap.data().authorId !== user.uid) return;

  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteMyQuizFromCloud(user: User, quizId: string): Promise<void> {
  const uid = sanitizeId(user.uid, 'user');
  const safeQuizId = sanitizeId(quizId, 'quiz');
  const path = `users/${uid}/quizzes/${safeQuizId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'quizzes', safeQuizId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeCloudMyQuizzes(
  user: User,
  onQuizzes: (quizzes: QuizFile[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const uid = sanitizeId(user.uid, 'user');
  const path = `users/${uid}/quizzes`;
  const q = query(collection(db, 'users', uid, 'quizzes'), where('ownerId', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: QuizFile[] = snapshot.docs.map((d) => {
        const data = d.data();
        const bestRaw = typeof data.bestScorePercent === 'number' ? data.bestScorePercent : -1;
        return {
          id: String(data.id || d.id),
          title: String(data.title || 'Untitled Study Session'),
          subject: String(data.subject || 'General'),
          language: String(data.language || 'auto'),
          pinned: Boolean(data.pinned),
          captureCount: typeof data.captureCount === 'number' ? data.captureCount : 0,
          questions: Array.isArray(data.questions) ? (data.questions as QuizQuestion[]) : [],
          attemptHistory: Array.isArray(data.attemptHistory)
            ? (data.attemptHistory as QuizAttemptSummary[])
            : [],
          bestScorePercent: bestRaw >= 0 ? bestRaw : null,
          authorName: String(data.authorName || user.displayName || 'You'),
          isCommunity: false,
          isShared: Boolean(data.isShared),
          sharedAt: typeof data.sharedAt === 'string' && data.sharedAt ? data.sharedAt : null,
          contentFingerprint:
            typeof data.contentFingerprint === 'string' ? data.contentFingerprint : undefined,
          sourceSummary: String(data.sourceSummary || 'AI Study Quiz'),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      onQuizzes(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export function subscribeCloudSharedQuizzes(
  user: User,
  onQuizzes: (quizzes: QuizFile[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'sharedQuizzes';
  const q = query(
    collection(db, 'sharedQuizzes'),
    where('visibility', '==', 'public'),
    limit(80)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: QuizFile[] = snapshot.docs.map((d) => {
        const data = d.data();
        const isOwn = data.authorId === user.uid;
        return {
          id: String(data.id || d.id),
          title: String(data.title || 'Shared Quiz'),
          subject: String(data.subject || 'General'),
          language: String(data.language || 'auto'),
          pinned: false,
          captureCount: 1,
          questions: Array.isArray(data.questions) ? (data.questions as QuizQuestion[]) : [],
          attemptHistory: [],
          bestScorePercent: null,
          authorName: isOwn
            ? `${String(data.authorName || user.displayName || 'You')} (You)`
            : String(data.authorName || 'Student'),
          isCommunity: true,
          isShared: true,
          sharedAt: toIsoString(data.createdAt),
          contentFingerprint: String(data.contentFingerprint || d.id),
          sourceSummary: `${String(data.studentClass || 'All Classes')} · ${String(
            data.sourceSummary || 'Community Quiz'
          )}`,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      onQuizzes(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}
