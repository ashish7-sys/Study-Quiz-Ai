import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import {
  claimFirstRunAdminPassword,
  createAdminSession,
  extractBearerToken,
  isAdminAuthenticated,
  isConfiguredViaEnv,
  isSetupRequired,
  revokeAdminSession,
  verifyAdminPassword,
} from './server/auth.ts';
import {
  chatWithStudyAiRouter,
  clearAllModelCooldowns,
  explainQuestionDoubtWithGemini,
  explainQuestionFullWithRouter,
  extractQuestionsWithGemini,
  getAiRouterStatusSnapshot,
  isDisallowedModelId,
  synthesizeHindiSpeechWithRouter,
  type StudyImageInput,
} from './server/gemini.ts';
import {
  appendExtractedQuestions,
  buildTransientWeakPracticeQuiz,
  clearAllQuizzes,
  cloneQuizToMyLibrary,
  createQuizFile,
  deleteQuestionById,
  deleteQuizFile,
  getAdminStorageStats,
  getAppSettings,
  getDbSnapshotForExport,
  getDeveloperEmail,
  getQuizById,
  getStudyProfileStats,
  listQuizzes,
  recordQuizAttempt,
  recordWeakPracticeAttempt,
  resetToSeedData,
  resetUserName,
  restoreFromBackupSnapshot,
  setUserProfile,
  updateAppSettings,
  updateQuestionState,
  updateQuizMeta,
} from './server/store.ts';
import type { ReviewRating, SourceType } from './src/types.ts';

const PORT = Number(process.env.PORT || 3000);
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_SOURCES = new Set<SourceType>(['screen', 'video', 'photo', 'camera', 'notes']);
const AUTO_CAPTURE_COOLDOWN_MS = 4_500;
let lastAutoCaptureAtMs = 0;

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 503, message: raw };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('403') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Gemini API key was rejected. Please verify your API key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Free-tier AI rate limit reached briefly. Please wait a few seconds and try again.',
    };
  }
  return { status: 500, message: raw || 'Unexpected server error.' };
}

function requireAdmin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  if (!isAdminAuthenticated(req)) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16mb' }));

  const isAllowedOrigin = (origin: string): boolean => {
    if (origin === process.env.APP_URL) return true;
    return /^(https?:\/\/localhost(:\d+)?|capacitor:\/\/localhost|ionic:\/\/localhost)$/i.test(
      origin
    );
  };

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isAllowedOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
      res.setHeader('Access-Control-Max-Age', '86400');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // --- Health, Profile & Settings ---
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, developerEmail: getDeveloperEmail() });
  });

  app.get('/api/stats', (_req, res) => {
    res.json(getStudyProfileStats());
  });

  app.patch('/api/profile', (req, res) => {
    const rawName = typeof req.body?.userName === 'string' ? req.body.userName.trim() : undefined;
    const rawClass =
      typeof req.body?.studentClass === 'string' ? req.body.studentClass.trim() : undefined;
    if (rawName !== undefined && rawName.length < 1 && rawClass === undefined) {
      res.status(400).json({ error: 'Please enter a valid name or class.' });
      return;
    }
    const stats = setUserProfile({
      userName: rawName,
      studentClass: rawClass,
    });
    res.json({ stats });
  });

  app.delete('/api/profile', (_req, res) => {
    const stats = resetUserName();
    res.json({ stats });
  });

  app.get('/api/settings', (_req, res) => {
    res.json({ settings: getAppSettings() });
  });

  app.patch('/api/settings', (req, res) => {
    const body = req.body ?? {};
    const settings = updateAppSettings(body);
    res.json({ settings });
  });

  // --- Student Data Backup & Restore ---
  app.get('/api/backup', (_req, res) => {
    res.json(getDbSnapshotForExport());
  });

  app.post('/api/backup/restore', (req, res) => {
    const result = restoreFromBackupSnapshot(req.body);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      quizzes: result.quizzes,
      stats: result.stats,
      settings: result.settings,
    });
  });

  // --- Quiz Files CRUD ---
  app.get('/api/quizzes', (_req, res) => {
    res.json({
      quizzes: listQuizzes(),
      stats: getStudyProfileStats(),
      settings: getAppSettings(),
    });
  });

  app.get('/api/quizzes/:id', (req, res) => {
    const quiz = getQuizById(req.params.id);
    if (!quiz) {
      res.status(404).json({ error: 'Quiz file not found.' });
      return;
    }
    res.json({ quiz });
  });

  app.post('/api/quizzes', (req, res) => {
    const body = req.body ?? {};
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 60) : 'General';
    const isShared = typeof body.isShared === 'boolean' ? body.isShared : undefined;
    const sourceSummary =
      typeof body.sourceSummary === 'string' ? body.sourceSummary.trim().slice(0, 80) : undefined;

    const quiz = createQuizFile({
      title: title || 'New Study Session',
      subject: subject || 'General',
      isShared,
      sourceSummary,
    });
    res.status(201).json({ quiz, stats: getStudyProfileStats() });
  });

  // Build a transient Weak Practice CBT session (NOT saved to My Quizzes or Others' Quizzes)
  app.post('/api/quizzes/weak-practice', (req, res) => {
    const questionIds = Array.isArray(req.body?.questionIds)
      ? req.body.questionIds.filter((id: unknown): id is string => typeof id === 'string')
      : [];
    if (questionIds.length === 0) {
      res.status(400).json({ error: 'Select at least one weak question to start Weak Bank practice.' });
      return;
    }
    const quiz = buildTransientWeakPracticeQuiz(questionIds);
    if (!quiz) {
      res.status(404).json({ error: 'No matching weak questions found.' });
      return;
    }
    res.json({ quiz, stats: getStudyProfileStats() });
  });

  // Submit a transient Weak Practice CBT session: clears mastered questions from Weak Bank directly
  app.post('/api/weak-bank/practice-submit', (req, res) => {
    const body = req.body ?? {};
    const questionIds = Array.isArray(body.questionIds)
      ? body.questionIds.filter((id: unknown): id is string => typeof id === 'string')
      : [];
    const durationSeconds =
      typeof body.durationSeconds === 'number' && Number.isFinite(body.durationSeconds)
        ? body.durationSeconds
        : 60;
    const answers = Array.isArray(body.answers)
      ? body.answers.filter(
          (a: unknown): a is { questionId: string; selectedIndex: number } =>
            Boolean(a) &&
            typeof (a as { questionId?: unknown }).questionId === 'string' &&
            typeof (a as { selectedIndex?: unknown }).selectedIndex === 'number'
        )
      : [];

    const result = recordWeakPracticeAttempt({ questionIds, durationSeconds, answers });
    if (!result) {
      res.status(404).json({ error: 'No matching source questions found for Weak Bank update.' });
      return;
    }
    res.json(result);
  });

  // Clone an Others' Quiz into My Quizzes
  app.post('/api/quizzes/:id/clone', (req, res) => {
    const quiz = cloneQuizToMyLibrary(req.params.id);
    if (!quiz) {
      res.status(404).json({ error: 'Source quiz file not found.' });
      return;
    }
    res.status(201).json({ quiz, stats: getStudyProfileStats() });
  });

  app.patch('/api/quizzes/:id', (req, res) => {
    const body = req.body ?? {};
    const updated = updateQuizMeta(req.params.id, {
      title: typeof body.title === 'string' ? body.title : undefined,
      subject: typeof body.subject === 'string' ? body.subject : undefined,
      pinned: typeof body.pinned === 'boolean' ? body.pinned : undefined,
      isShared: typeof body.isShared === 'boolean' ? body.isShared : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Quiz file not found.' });
      return;
    }
    res.json({ quiz: updated, stats: getStudyProfileStats() });
  });

  app.delete('/api/quizzes/:id', (req, res) => {
    const deleted = deleteQuizFile(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Quiz file not found.' });
      return;
    }
    res.json({ deleted: true, stats: getStudyProfileStats() });
  });

  // --- Background AI Extraction Route (Always generates Hindi Devanagari quiz content) ---
  app.post('/api/quizzes/:id/extract', async (req, res) => {
    try {
      const body = req.body ?? {};
      let quiz = getQuizById(req.params.id);
      if (!quiz) {
        // Auto-bootstrap quizzes created offline on installed Android APKs or after serverless cold restarts
        const fallbackTitle =
          typeof body.quizTitle === 'string' && body.quizTitle.trim()
            ? body.quizTitle.trim().slice(0, 120)
            : 'Live Study Session';
        const fallbackSubject =
          typeof body.quizSubject === 'string' && body.quizSubject.trim()
            ? body.quizSubject.trim().slice(0, 60)
            : 'General';
        quiz = createQuizFile({
          id: req.params.id,
          title: fallbackTitle,
          subject: fallbackSubject,
          sourceSummary: 'Mobile Study Capture',
        });
      }

      const sourceType: SourceType = ALLOWED_SOURCES.has(body.sourceType)
        ? body.sourceType
        : 'photo';
      const isAutoCapture =
        (sourceType === 'screen' || sourceType === 'camera') && body.manual !== true;

      if (isAutoCapture) {
        const now = Date.now();
        const elapsed = now - lastAutoCaptureAtMs;
        if (elapsed < AUTO_CAPTURE_COOLDOWN_MS) {
          const waitSec = Math.ceil((AUTO_CAPTURE_COOLDOWN_MS - elapsed) / 1000);
          res.status(429).json({
            error: `Auto-capture cooldown active (${waitSec}s remaining) to protect free-tier RPM.`,
          });
          return;
        }
        lastAutoCaptureAtMs = now;
      }

      const studyText = typeof body.studyText === 'string' ? body.studyText.trim() : '';
      const sourceLabel =
        typeof body.sourceLabel === 'string' ? body.sourceLabel.trim().slice(0, 80) : undefined;
      const defaultCount = getAppSettings().questionsPerCapture;
      const questionCount =
        typeof body.questionCount === 'number' && Number.isFinite(body.questionCount)
          ? Math.min(100, Math.max(1, Math.round(body.questionCount)))
          : defaultCount;

      const rawImages = Array.isArray(body.images) ? body.images : [];
      const sanitizedImages: StudyImageInput[] = [];
      for (const item of rawImages.slice(0, 6)) {
        if (
          item &&
          typeof item.data === 'string' &&
          item.data.length > 20 &&
          typeof item.mimeType === 'string' &&
          ALLOWED_MIME_TYPES.has(item.mimeType)
        ) {
          sanitizedImages.push({
            mimeType: item.mimeType as StudyImageInput['mimeType'],
            data: item.data,
            label: typeof item.label === 'string' ? item.label.slice(0, 80) : undefined,
          });
        }
      }

      if (sanitizedImages.length === 0 && studyText.length < 15) {
        res.status(400).json({
          error:
            'Please provide at least one study image/video frame or paste at least 15 characters of study notes.',
        });
        return;
      }

      const clientExistingQuestions = Array.isArray(body.existingQuestions)
        ? body.existingQuestions
            .filter((q: unknown): q is string => typeof q === 'string' && q.trim().length > 0)
            .slice(0, 120)
        : [];
      const mergedExistingQuestions = Array.from(
        new Set([...quiz.questions.map((q) => q.question), ...clientExistingQuestions])
      );

      const profileStats = getStudyProfileStats();
      const extracted = await extractQuestionsWithGemini({
        subject: quiz.subject,
        topicHint: quiz.title,
        sourceType,
        sourceLabel,
        studyText,
        images: sanitizedImages,
        existingQuestions: mergedExistingQuestions,
        questionCount,
        studentClass: profileStats.studentClass,
      });

      const appended = appendExtractedQuestions(
        quiz.id,
        extracted.questions,
        extracted.suggestedTitle
      );
      if (!appended) {
        res.status(404).json({ error: 'Quiz file disappeared while saving.' });
        return;
      }

      if (quiz.subject === 'General' && extracted.detectedSubject) {
        updateQuizMeta(quiz.id, { subject: extracted.detectedSubject });
      }

      const refreshedQuiz = getQuizById(quiz.id) ?? appended.quiz;
      res.json({
        quiz: refreshedQuiz,
        addedQuestions: appended.addedQuestions,
        summary: extracted.summary,
        modelUsed: extracted.modelUsed,
        modelLabel: extracted.modelLabel,
        poolUsed: extracted.poolUsed,
        stats: getStudyProfileStats(),
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // --- Record Completed CBT Quiz Attempt ---
  app.post('/api/quizzes/:id/attempt', (req, res) => {
    const body = req.body ?? {};
    const mode = body.mode === 'practice' ? 'practice' : 'exam';
    const durationSeconds =
      typeof body.durationSeconds === 'number' && Number.isFinite(body.durationSeconds)
        ? body.durationSeconds
        : 60;
    const answers = Array.isArray(body.answers)
      ? body.answers.filter(
          (a: unknown): a is { questionId: string; selectedIndex: number } =>
            Boolean(a) &&
            typeof (a as { questionId?: unknown }).questionId === 'string' &&
            typeof (a as { selectedIndex?: unknown }).selectedIndex === 'number'
        )
      : [];

    const result = recordQuizAttempt(req.params.id, {
      mode,
      durationSeconds,
      answers,
    });
    if (!result) {
      res.status(404).json({ error: 'Quiz file not found.' });
      return;
    }

    res.json({
      quiz: result.quiz,
      attempt: result.attempt,
      stats: getStudyProfileStats(),
    });
  });

  // --- Update Single Question ---
  app.patch('/api/questions/:questionId', (req, res) => {
    const body = req.body ?? {};
    const validRatings = new Set<ReviewRating>(['again', 'good', 'easy']);
    const updated = updateQuestionState(req.params.questionId, {
      bookmarked: typeof body.bookmarked === 'boolean' ? body.bookmarked : undefined,
      reviewRating: validRatings.has(body.reviewRating) ? body.reviewRating : undefined,
      answeredCorrect: typeof body.answeredCorrect === 'boolean' ? body.answeredCorrect : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    res.json({
      quizId: updated.quizId,
      question: updated.question,
      stats: getStudyProfileStats(),
    });
  });

  app.delete('/api/questions/:questionId', (req, res) => {
    const removed = deleteQuestionById(req.params.questionId);
    if (!removed) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    res.json({ deleted: true, stats: getStudyProfileStats() });
  });

  // --- Full StudyQuiz AI Chatbot Route (Doubts, Photos & Instant Quiz Creation) ---
  app.post('/api/chat', async (req, res) => {
    try {
      const body = req.body ?? {};
      const rawMessages = Array.isArray(body.messages) ? body.messages : [];
      const sanitizedMessages = rawMessages
        .slice(-14)
        .filter(
          (m: unknown): m is { role: 'user' | 'assistant'; text: string } =>
            Boolean(m) &&
            ((m as { role?: unknown }).role === 'user' ||
              (m as { role?: unknown }).role === 'assistant') &&
            typeof (m as { text?: unknown }).text === 'string' &&
            (m as { text: string }).text.trim().length > 0
        )
        .map((m: { role: 'user' | 'assistant'; text: string }) => ({
          role: m.role,
          text: m.text.trim().slice(0, 4000),
        }));

      const rawImages = Array.isArray(body.images) ? body.images : [];
      const sanitizedImages: StudyImageInput[] = [];
      for (const item of rawImages.slice(0, 4)) {
        if (
          item &&
          typeof item.data === 'string' &&
          item.data.length > 20 &&
          typeof item.mimeType === 'string' &&
          ALLOWED_MIME_TYPES.has(item.mimeType)
        ) {
          sanitizedImages.push({
            mimeType: item.mimeType as StudyImageInput['mimeType'],
            data: item.data,
            label: typeof item.label === 'string' ? item.label.slice(0, 80) : undefined,
          });
        }
      }

      if (sanitizedMessages.length === 0 && sanitizedImages.length === 0) {
        res.status(400).json({ error: 'Please send a message or attach at least one image.' });
        return;
      }

      const settings = getAppSettings();
      const stats = getStudyProfileStats();
      const forceQuiz = body.forceQuiz === true;
      const questionCount =
        typeof body.questionCount === 'number' && Number.isFinite(body.questionCount)
          ? Math.min(200, Math.max(1, Math.round(body.questionCount)))
          : undefined;

      const chatResult = await chatWithStudyAiRouter({
        messages: sanitizedMessages,
        images: sanitizedImages,
        forceQuiz,
        questionCount,
        userName: stats.userName,
        studentClass: stats.studentClass,
      });

      if (
        chatResult.mode === 'quiz' &&
        chatResult.extracted &&
        chatResult.extracted.questions.length > 0
      ) {
        const created = createQuizFile({
          title: chatResult.extracted.suggestedTitle || 'AI Chat Study Quiz',
          subject: chatResult.extracted.detectedSubject || 'General',
          language: chatResult.extracted.detectedLanguage || 'auto',
          isShared: settings.autoShareQuizzes,
          sourceSummary: sanitizedImages.length > 0 ? 'AI Chat · Photo Quiz' : 'StudyQuiz AI Chat',
        });

        appendExtractedQuestions(
          created.id,
          chatResult.extracted.questions,
          chatResult.extracted.suggestedTitle
        );

        const refreshedQuiz = getQuizById(created.id) ?? created;
        res.json({
          mode: 'quiz',
          reply: chatResult.reply,
          createdQuiz: refreshedQuiz,
          stats: getStudyProfileStats(),
          modelUsed: chatResult.modelUsed,
          modelLabel: chatResult.modelLabel,
          poolUsed: chatResult.poolUsed,
        });
        return;
      }

      res.json({
        mode: 'chat',
        reply: chatResult.reply,
        createdQuiz: null,
        modelUsed: chatResult.modelUsed,
        modelLabel: chatResult.modelLabel,
        poolUsed: chatResult.poolUsed,
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // --- Post-Quiz "Full Explain" Doubt Solver (Pool C Live API -> Pool B Gemma 4 -> Pool A) ---
  app.post('/api/explain-question', async (req, res) => {
    try {
      const body = req.body ?? {};
      const question = typeof body.question === 'string' ? body.question.trim() : '';
      const options = Array.isArray(body.options) ? body.options.map(String).slice(0, 4) : [];
      const correctOptionText =
        typeof body.correctOptionText === 'string'
          ? body.correctOptionText.trim()
          : typeof body.correctOption === 'string'
            ? body.correctOption.trim()
            : '';

      if (!question || options.length < 2 || !correctOptionText) {
        res.status(400).json({
          error: 'Question text, options, and correct answer are required for Full Explain.',
        });
        return;
      }

      const profileStats = getStudyProfileStats();
      const result = await explainQuestionFullWithRouter({
        question,
        options,
        selectedOptionIndex:
          typeof body.selectedOptionIndex === 'number' ? body.selectedOptionIndex : null,
        selectedOptionText:
          typeof body.selectedOptionText === 'string' ? body.selectedOptionText.trim() : undefined,
        correctIndex: typeof body.correctIndex === 'number' ? body.correctIndex : undefined,
        correctOptionText,
        subject: typeof body.subject === 'string' ? body.subject.trim() : undefined,
        conceptTag: typeof body.conceptTag === 'string' ? body.conceptTag.trim() : undefined,
        existingExplanation:
          typeof body.existingExplanation === 'string' ? body.existingExplanation.trim() : undefined,
        studentClass: profileStats.studentClass,
      });

      res.json(result);
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // --- AI Tutor Inline Doubt Solver (Source-Language Explanation) ---
  app.post('/api/tutor/explain', async (req, res) => {
    try {
      const body = req.body ?? {};
      const question = typeof body.question === 'string' ? body.question.trim() : '';
      const options = Array.isArray(body.options) ? body.options.map(String).slice(0, 4) : [];
      const correctOption = typeof body.correctOption === 'string' ? body.correctOption.trim() : '';
      const explanation = typeof body.explanation === 'string' ? body.explanation.trim() : '';
      const userDoubt = typeof body.userDoubt === 'string' ? body.userDoubt.trim() : '';

      if (!question || !userDoubt) {
        res.status(400).json({ error: 'Question context and your doubt are required.' });
        return;
      }

      const profileStats = getStudyProfileStats();
      const result = await explainQuestionDoubtWithGemini({
        question,
        options,
        correctOption,
        explanation,
        userDoubt: userDoubt.slice(0, 500),
        studentClass: profileStats.studentClass,
      });

      res.json(result);
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // --- Optional Pool E: Hindi Audio Read-Aloud (TTS) ---
  app.post('/api/tts/speak', async (req, res) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!text) {
        res.status(400).json({ error: 'Text is required for Hindi audio read-aloud.' });
        return;
      }
      const audio = await synthesizeHindiSpeechWithRouter(text);
      res.json(audio);
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // --- Extensible AI Multi-Model Router Status & Configuration ---
  app.get('/api/ai/models', (_req, res) => {
    res.json({
      pools: getAiRouterStatusSnapshot(),
      settings: getAppSettings(),
    });
  });

  app.patch('/api/ai/models', (req, res) => {
    const body = req.body ?? {};
    if (body.clearCooldowns === true) {
      clearAllModelCooldowns();
    }

    if (body.aiRouter && typeof body.aiRouter === 'object') {
      const customModels = Array.isArray(body.aiRouter.customModels)
        ? body.aiRouter.customModels
        : undefined;
      if (customModels) {
        const blocked = customModels.find(
          (m: { id?: unknown }) => typeof m?.id === 'string' && isDisallowedModelId(m.id)
        );
        if (blocked) {
          res.status(400).json({
            error: `Model "${blocked.id}" is a 0/0 paid-only or deprecated model and cannot be added to the free-tier router.`,
          });
          return;
        }
      }
      updateAppSettings({ aiRouter: body.aiRouter });
    }

    res.json({
      pools: getAiRouterStatusSnapshot(),
      settings: getAppSettings(),
    });
  });

  // --- Backend Admin Vault Routes ---
  app.get('/api/admin/status', (req, res) => {
    res.json({
      configuredViaEnv: isConfiguredViaEnv(),
      setupRequired: isSetupRequired(),
      authenticated: isAdminAuthenticated(req),
      developerEmail: getDeveloperEmail(),
      stats: getAdminStorageStats(),
    });
  });

  app.post('/api/admin/setup', (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = claimFirstRunAdminPassword(password);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const token = createAdminSession();
    res.status(201).json({
      token,
      authenticated: true,
      setupRequired: false,
      stats: getAdminStorageStats(),
    });
  });

  app.post('/api/admin/login', (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Password is required.' });
      return;
    }
    if (isSetupRequired()) {
      res.status(409).json({
        error: 'Admin password has not been configured yet. Complete first-run setup.',
      });
      return;
    }
    if (!verifyAdminPassword(password)) {
      res.status(401).json({ error: 'Incorrect backend admin password.' });
      return;
    }
    const token = createAdminSession();
    res.json({
      token,
      authenticated: true,
      stats: getAdminStorageStats(),
    });
  });

  app.post('/api/admin/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) revokeAdminSession(token);
    res.json({ ok: true });
  });

  app.get('/api/admin/export', requireAdmin, (_req, res) => {
    res.json(getDbSnapshotForExport());
  });

  app.post('/api/admin/reset-seed', requireAdmin, (_req, res) => {
    resetToSeedData();
    res.json({
      quizzes: listQuizzes(),
      stats: getStudyProfileStats(),
      adminStats: getAdminStorageStats(),
    });
  });

  app.post('/api/admin/clear-all', requireAdmin, (_req, res) => {
    clearAllQuizzes();
    res.json({
      quizzes: [],
      stats: getStudyProfileStats(),
      adminStats: getAdminStorageStats(),
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StudyQuiz AI full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start StudyQuiz AI server:', err);
  process.exit(1);
});
