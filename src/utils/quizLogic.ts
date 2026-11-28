import type {
  CbtQuestionStatus,
  QuizFile,
  QuizQuestion,
  QuestionFilter,
  ReviewRating,
  SpacedRepetitionState,
  TopicAttemptBreakdown,
} from '../types';

export function normalizeQuestionKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function tokenSet(text: string): Set<string> {
  return new Set(
    normalizeQuestionKey(text)
      .split(' ')
      .filter((w) => w.length > 1)
  );
}

function jaccardSimilarity(a: string, b: string): number {
  const setA = tokenSet(a);
  const setB = tokenSet(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Deduplicates incoming extracted questions against existing ones
 * using exact normalized text match and high Jaccard overlap (>= 0.72).
 */
export function deduplicateQuestions<T extends { question: string }>(
  existing: Pick<QuizQuestion, 'question'>[],
  incoming: T[]
): T[] {
  const existingKeys = new Set(existing.map((q) => normalizeQuestionKey(q.question)));
  const acceptedTexts = existing.map((q) => q.question);
  const unique: T[] = [];

  for (const candidate of incoming) {
    const key = normalizeQuestionKey(candidate.question);
    if (!key || existingKeys.has(key)) continue;

    const isNearDuplicate = acceptedTexts.some(
      (prev) => jaccardSimilarity(prev, candidate.question) >= 0.72
    );
    if (isNearDuplicate) continue;

    existingKeys.add(key);
    acceptedTexts.push(candidate.question);
    unique.push(candidate);
  }

  return unique;
}

export interface CbtEvaluationResult {
  score: number;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  attemptedCount: number;
  totalCount: number;
  scorePercent: number;
  accuracyPercent: number;
  gradeLabel: 'Excellent' | 'Very Good' | 'Good' | 'Average' | 'Needs Improvement';
  weakQuestionIds: string[];
  topicBreakdown: TopicAttemptBreakdown[];
}

export function getPerformanceGrade(
  scorePercent: number
): CbtEvaluationResult['gradeLabel'] {
  if (scorePercent >= 90) return 'Excellent';
  if (scorePercent >= 75) return 'Very Good';
  if (scorePercent >= 60) return 'Good';
  if (scorePercent >= 40) return 'Average';
  return 'Needs Improvement';
}

/**
 * Evaluates a CBT quiz attempt (+1 for correct, 0 for wrong/skipped)
 * and builds per-topic breakdown for charts & analytics.
 */
export function evaluateCbtQuiz(
  questions: QuizQuestion[],
  selectedAnswers: Record<string, number>,
  quizSubject: string
): CbtEvaluationResult {
  let correctCount = 0;
  let wrongCount = 0;
  let skippedCount = 0;
  const weakQuestionIds: string[] = [];
  const topicMap = new Map<string, TopicAttemptBreakdown>();

  for (const q of questions) {
    const topicName = q.conceptTag || quizSubject || 'General';
    if (!topicMap.has(topicName)) {
      topicMap.set(topicName, {
        topic: topicName,
        subject: quizSubject || 'General',
        correct: 0,
        wrong: 0,
        skipped: 0,
        total: 0,
      });
    }
    const bucket = topicMap.get(topicName)!;
    bucket.total += 1;

    const selected = selectedAnswers[q.id];
    if (selected === undefined) {
      skippedCount += 1;
      bucket.skipped += 1;
    } else if (selected === q.correctIndex) {
      correctCount += 1;
      bucket.correct += 1;
    } else {
      wrongCount += 1;
      bucket.wrong += 1;
      weakQuestionIds.push(q.id);
    }
  }

  const attemptedCount = correctCount + wrongCount;
  const totalCount = questions.length;
  const scorePercent = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
  const accuracyPercent =
    attemptedCount > 0 ? Math.round((correctCount / attemptedCount) * 100) : 0;

  return {
    score: correctCount,
    correctCount,
    wrongCount,
    skippedCount,
    attemptedCount,
    totalCount,
    scorePercent,
    accuracyPercent,
    gradeLabel: getPerformanceGrade(scorePercent),
    weakQuestionIds,
    topicBreakdown: Array.from(topicMap.values()),
  };
}

/**
 * Determines the NTA-style 5-state palette status for a question.
 */
export function getCbtQuestionStatus(
  questionId: string,
  answers: Record<string, number>,
  markedIds: Set<string>,
  visitedIds: Set<string>
): CbtQuestionStatus {
  const isAnswered = answers[questionId] !== undefined;
  const isMarked = markedIds.has(questionId);
  const isVisited = visitedIds.has(questionId);

  if (isAnswered && isMarked) return 'answered_marked';
  if (isAnswered) return 'answered';
  if (isMarked) return 'marked';
  if (isVisited) return 'not_answered';
  return 'not_visited';
}

export interface CbtStatusCounts {
  answered: number;
  notAnswered: number;
  marked: number;
  answeredMarked: number;
  notVisited: number;
  totalAnswered: number;
  totalMarked: number;
  totalUnanswered: number;
}

export function computeCbtStatusCounts(
  questions: QuizQuestion[],
  answers: Record<string, number>,
  markedIds: Set<string>,
  visitedIds: Set<string>
): CbtStatusCounts {
  const counts: CbtStatusCounts = {
    answered: 0,
    notAnswered: 0,
    marked: 0,
    answeredMarked: 0,
    notVisited: 0,
    totalAnswered: 0,
    totalMarked: 0,
    totalUnanswered: 0,
  };

  for (const q of questions) {
    const status = getCbtQuestionStatus(q.id, answers, markedIds, visitedIds);
    if (status === 'answered') {
      counts.answered += 1;
      counts.totalAnswered += 1;
    } else if (status === 'answered_marked') {
      counts.answeredMarked += 1;
      counts.totalAnswered += 1;
      counts.totalMarked += 1;
    } else if (status === 'marked') {
      counts.marked += 1;
      counts.totalMarked += 1;
      counts.totalUnanswered += 1;
    } else if (status === 'not_answered') {
      counts.notAnswered += 1;
      counts.totalUnanswered += 1;
    } else {
      counts.notVisited += 1;
      counts.totalUnanswered += 1;
    }
  }

  return counts;
}

export interface SubjectTopicPerformance {
  name: string;
  subject: string;
  correct: number;
  wrong: number;
  attempted: number;
  accuracyPercent: number;
}

export interface RecentAttemptRow {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  subject: string;
  correctCount: number;
  totalCount: number;
  scorePercent: number;
  accuracyPercent: number;
  durationSeconds: number;
  completedAt: string;
}

export interface OverallAnalyticsSummary {
  totalQuizzesCompleted: number;
  averageScorePercent: number;
  overallAccuracyPercent: number;
  totalQuestionsPracticed: number;
  strongTopics: SubjectTopicPerformance[];
  weakTopics: SubjectTopicPerformance[];
  allTopics: SubjectTopicPerformance[];
  trendPoints: Array<{
    label: string;
    quizTitle: string;
    scorePercent: number;
    accuracyPercent: number;
    completedAt: string;
  }>;
  recentHistory: RecentAttemptRow[];
}

/**
 * Aggregates cross-quiz analytics for the "My Analytics" dashboard.
 */
export function aggregateOverallAnalytics(quizzes: QuizFile[]): OverallAnalyticsSummary {
  const recentHistory: RecentAttemptRow[] = [];
  let totalScoreSum = 0;
  let totalCorrectAcrossAttempts = 0;
  let totalAttemptedAcrossAttempts = 0;

  // Build topic-level accuracy from question stats & attempt breakdowns
  const topicPerfMap = new Map<
    string,
    { name: string; subject: string; correct: number; wrong: number }
  >();

  for (const quiz of quizzes) {
    for (const q of quiz.questions) {
      if (q.attempts <= 0) continue;
      const correct = Math.max(0, q.attempts - q.wrongCount);
      const wrong = q.wrongCount;
      const key = `${quiz.subject}::${q.conceptTag || quiz.subject}`;
      const existing = topicPerfMap.get(key) ?? {
        name: q.conceptTag || quiz.subject,
        subject: quiz.subject,
        correct: 0,
        wrong: 0,
      };
      existing.correct += correct;
      existing.wrong += wrong;
      topicPerfMap.set(key, existing);
    }

    for (const att of quiz.attemptHistory) {
      const scorePct =
        typeof att.scorePercent === 'number'
          ? att.scorePercent
          : att.totalCount > 0
            ? Math.round((att.correctCount / att.totalCount) * 100)
            : 0;
      const wrongCount =
        typeof att.wrongCount === 'number'
          ? att.wrongCount
          : Math.max(0, att.totalCount - att.correctCount - (att.skippedCount ?? 0));
      const attempted = att.correctCount + wrongCount;

      totalScoreSum += scorePct;
      totalCorrectAcrossAttempts += att.correctCount;
      totalAttemptedAcrossAttempts += attempted;

      recentHistory.push({
        attemptId: att.id,
        quizId: quiz.id,
        quizTitle: quiz.title,
        subject: quiz.subject,
        correctCount: att.correctCount,
        totalCount: att.totalCount,
        scorePercent: scorePct,
        accuracyPercent: att.accuracyPercent,
        durationSeconds: att.durationSeconds,
        completedAt: att.completedAt,
      });
    }
  }

  recentHistory.sort(
    (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
  );

  const totalQuizzesCompleted = recentHistory.length;
  const averageScorePercent =
    totalQuizzesCompleted > 0 ? Math.round(totalScoreSum / totalQuizzesCompleted) : 0;
  const overallAccuracyPercent =
    totalAttemptedAcrossAttempts > 0
      ? Math.round((totalCorrectAcrossAttempts / totalAttemptedAcrossAttempts) * 100)
      : 0;

  const totalQuestionsPracticed = quizzes.reduce(
    (sum, quiz) => sum + quiz.questions.reduce((qSum, q) => qSum + q.attempts, 0),
    0
  );

  const allTopics: SubjectTopicPerformance[] = Array.from(topicPerfMap.values())
    .map((entry) => {
      const attempted = entry.correct + entry.wrong;
      const accuracyPercent = attempted > 0 ? Math.round((entry.correct / attempted) * 100) : 0;
      return {
        name: entry.name,
        subject: entry.subject,
        correct: entry.correct,
        wrong: entry.wrong,
        attempted,
        accuracyPercent,
      };
    })
    .filter((t) => t.attempted > 0);

  const strongTopics = allTopics
    .filter((t) => t.accuracyPercent >= 75)
    .sort((a, b) => b.accuracyPercent - a.accuracyPercent || b.attempted - a.attempted);

  const weakTopics = allTopics
    .filter((t) => t.accuracyPercent < 60)
    .sort((a, b) => a.accuracyPercent - b.accuracyPercent || b.wrong - a.wrong);

  const trendPoints = [...recentHistory]
    .slice(0, 10)
    .reverse()
    .map((row, idx) => ({
      label: `T${idx + 1}`,
      quizTitle: row.quizTitle,
      scorePercent: row.scorePercent,
      accuracyPercent: row.accuracyPercent,
      completedAt: row.completedAt,
    }));

  return {
    totalQuizzesCompleted,
    averageScorePercent,
    overallAccuracyPercent,
    totalQuestionsPracticed,
    strongTopics,
    weakTopics,
    allTopics,
    trendPoints,
    recentHistory,
  };
}

/**
 * SM-2 inspired spaced repetition scheduler for active recall flashcards.
 */
export function computeSpacedRepetition(
  current: SpacedRepetitionState,
  rating: ReviewRating,
  nowDate: Date = new Date()
): SpacedRepetitionState {
  let { intervalDays, easeFactor, repetitions } = current;

  if (rating === 'again') {
    repetitions = 0;
    intervalDays = 1;
    easeFactor = Math.max(1.3, Number((easeFactor - 0.2).toFixed(2)));
  } else if (rating === 'good') {
    repetitions += 1;
    if (repetitions === 1) {
      intervalDays = 1;
    } else if (repetitions === 2) {
      intervalDays = 4;
    } else {
      intervalDays = Math.max(1, Math.round(intervalDays * easeFactor));
    }
  } else {
    repetitions += 1;
    easeFactor = Math.min(2.8, Number((easeFactor + 0.15).toFixed(2)));
    if (repetitions === 1) {
      intervalDays = 3;
    } else {
      intervalDays = Math.max(4, Math.round(intervalDays * easeFactor * 1.25));
    }
  }

  const next = new Date(nowDate.getTime() + intervalDays * 24 * 60 * 60 * 1000);
  return {
    intervalDays,
    easeFactor,
    repetitions,
    nextReviewAt: next.toISOString(),
  };
}

export interface GroupedQuizSection {
  label: 'Pinned' | 'Today' | 'Yesterday' | 'Previous 7 Days' | 'Older';
  items: QuizFile[];
}

export function groupQuizzesByDate(
  quizzes: QuizFile[],
  now: Date = new Date()
): GroupedQuizSection[] {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDayMs = 24 * 60 * 60 * 1000;
  const startOfYesterday = startOfToday - oneDayMs;
  const startOfWeek = startOfToday - 7 * oneDayMs;

  const pinned: QuizFile[] = [];
  const today: QuizFile[] = [];
  const yesterday: QuizFile[] = [];
  const week: QuizFile[] = [];
  const older: QuizFile[] = [];

  const sorted = [...quizzes].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  for (const quiz of sorted) {
    if (quiz.pinned) {
      pinned.push(quiz);
      continue;
    }
    const ts = new Date(quiz.updatedAt).getTime();
    if (ts >= startOfToday) {
      today.push(quiz);
    } else if (ts >= startOfYesterday) {
      yesterday.push(quiz);
    } else if (ts >= startOfWeek) {
      week.push(quiz);
    } else {
      older.push(quiz);
    }
  }

  const sections: GroupedQuizSection[] = [];
  if (pinned.length > 0) sections.push({ label: 'Pinned', items: pinned });
  if (today.length > 0) sections.push({ label: 'Today', items: today });
  if (yesterday.length > 0) sections.push({ label: 'Yesterday', items: yesterday });
  if (week.length > 0) sections.push({ label: 'Previous 7 Days', items: week });
  if (older.length > 0) sections.push({ label: 'Older', items: older });
  return sections;
}

export function filterQuizQuestions(
  questions: QuizQuestion[],
  filter: QuestionFilter
): QuizQuestion[] {
  switch (filter) {
    case 'important':
      return questions.filter((q) => q.importance === 'high');
    case 'weak':
      return questions.filter((q) => q.wrongCount > 0 || q.lastAnsweredCorrect === false);
    case 'unanswered':
      return questions.filter((q) => q.attempts === 0);
    case 'bookmarked':
      return questions.filter((q) => q.bookmarked);
    case 'all':
    default:
      return questions;
  }
}

export function exportQuizToMarkdown(quiz: QuizFile): string {
  const lines: string[] = [
    `# ${quiz.title}`,
    `Subject: ${quiz.subject} | Questions: ${quiz.questions.length} | Content Language: Hindi (Devanagari)`,
    '',
  ];

  quiz.questions.forEach((q, idx) => {
    const letters = ['A', 'B', 'C', 'D'];
    lines.push(`## Q${idx + 1}. ${q.question}`);
    if (q.importance === 'high') {
      lines.push(`*Exam Important · Topic: ${q.conceptTag}*`);
    }
    lines.push('');
    q.options.forEach((opt, i) => {
      lines.push(`- **${letters[i]}.** ${opt}`);
    });
    lines.push('');
    lines.push(`**Answer:** ${letters[q.correctIndex]}. ${q.options[q.correctIndex]}`);
    lines.push(`**Explanation:** ${q.explanation}`);
    lines.push('');
  });

  return lines.join('\n');
}
