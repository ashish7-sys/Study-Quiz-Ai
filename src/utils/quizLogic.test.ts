import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateOverallAnalytics,
  computeCbtStatusCounts,
  computeSpacedRepetition,
  deduplicateQuestions,
  evaluateCbtQuiz,
  exportQuizToMarkdown,
  filterQuizQuestions,
  getCbtQuestionStatus,
  groupQuizzesByDate,
} from './quizLogic';
import type { QuizFile, QuizQuestion } from '../types';

function makeQuestion(overrides: Partial<QuizQuestion> = {}): QuizQuestion {
  return {
    id: overrides.id ?? 'q-1',
    question:
      overrides.question ??
      'प्रकाश संश्लेषण की प्रकाश-आधारित अभिक्रिया क्लोरोप्लास्ट के किस भाग में होती है?',
    options: overrides.options ?? [
      'स्ट्रोमा में',
      'थायलाकोइड झिल्ली (ग्रेना) में',
      'बाहरी झिल्ली में',
      'कोशिकाद्रव्य में',
    ],
    correctIndex: overrides.correctIndex ?? 1,
    explanation:
      overrides.explanation ??
      'क्लोरोफिल थायलाकोइड झिल्ली में स्थित होता है जहाँ प्रकाश अभिक्रिया होती है।',
    hint: overrides.hint ?? 'क्लोरोप्लास्ट के हरे सिक्कों जैसे ढेर के बारे में सोचें।',
    importance: overrides.importance ?? 'high',
    conceptTag: overrides.conceptTag ?? 'Photosynthesis',
    sourceLabel: overrides.sourceLabel ?? 'Diagram 1',
    sourceType: overrides.sourceType ?? 'photo',
    flashcardFront: overrides.flashcardFront ?? 'प्रकाश अभिक्रिया का स्थान',
    flashcardBack: overrides.flashcardBack ?? 'थायलाकोइड झिल्ली (ग्रेना)',
    bookmarked: overrides.bookmarked ?? false,
    attempts: overrides.attempts ?? 0,
    wrongCount: overrides.wrongCount ?? 0,
    lastAnsweredCorrect: overrides.lastAnsweredCorrect ?? null,
    spacedRepetition: overrides.spacedRepetition ?? {
      intervalDays: 1,
      easeFactor: 2.5,
      repetitions: 0,
      nextReviewAt: '2026-11-23T00:00:00.000Z',
    },
    createdAt: overrides.createdAt ?? '2026-11-23T10:00:00.000Z',
  };
}

test('deduplicateQuestions filters exact and near-duplicate Hindi questions', () => {
  const existing = [
    { question: 'प्रकाश संश्लेषण की प्रकाश आधारित अभिक्रिया क्लोरोप्लास्ट में कहाँ होती है?' },
  ];
  const incoming = [
    { question: 'प्रकाश संश्लेषण की प्रकाश-आधारित अभिक्रिया क्लोरोप्लास्ट में कहाँ होती है?' },
    { question: 'जल के प्रकाश अपघटन में कौन सी गैस मुक्त होती है?' },
    { question: 'जल के प्रकाश अपघटन में कौन सी गैस मुक्त होती है?' },
  ];

  const unique = deduplicateQuestions(existing, incoming);
  assert.equal(unique.length, 1);
  assert.equal(unique[0].question, 'जल के प्रकाश अपघटन में कौन सी गैस मुक्त होती है?');
});

test('getCbtQuestionStatus and computeCbtStatusCounts track all 5 NTA states', () => {
  const qs = [
    makeQuestion({ id: 'q1' }),
    makeQuestion({ id: 'q2' }),
    makeQuestion({ id: 'q3' }),
    makeQuestion({ id: 'q4' }),
    makeQuestion({ id: 'q5' }),
  ];

  const answers: Record<string, number> = { q1: 1, q4: 2 };
  const marked = new Set<string>(['q3', 'q4']);
  const visited = new Set<string>(['q1', 'q2', 'q3', 'q4']);

  assert.equal(getCbtQuestionStatus('q1', answers, marked, visited), 'answered');
  assert.equal(getCbtQuestionStatus('q2', answers, marked, visited), 'not_answered');
  assert.equal(getCbtQuestionStatus('q3', answers, marked, visited), 'marked');
  assert.equal(getCbtQuestionStatus('q4', answers, marked, visited), 'answered_marked');
  assert.equal(getCbtQuestionStatus('q5', answers, marked, visited), 'not_visited');

  const counts = computeCbtStatusCounts(qs, answers, marked, visited);
  assert.equal(counts.answered, 1);
  assert.equal(counts.notAnswered, 1);
  assert.equal(counts.marked, 1);
  assert.equal(counts.answeredMarked, 1);
  assert.equal(counts.notVisited, 1);
  assert.equal(counts.totalAnswered, 2);
  assert.equal(counts.totalMarked, 2);
  assert.equal(counts.totalUnanswered, 3);
});

test('evaluateCbtQuiz calculates score, accuracy, grade, and topic breakdown', () => {
  const q1 = makeQuestion({ id: 'q1', correctIndex: 1, conceptTag: 'Light Reactions' });
  const q2 = makeQuestion({ id: 'q2', correctIndex: 2, conceptTag: 'Light Reactions' });
  const q3 = makeQuestion({ id: 'q3', correctIndex: 0, conceptTag: 'Calvin Cycle' });

  const evalResult = evaluateCbtQuiz([q1, q2, q3], { q1: 1, q2: 0 }, 'Biology');
  assert.equal(evalResult.score, 1);
  assert.equal(evalResult.correctCount, 1);
  assert.equal(evalResult.wrongCount, 1);
  assert.equal(evalResult.skippedCount, 1);
  assert.equal(evalResult.scorePercent, 33);
  assert.equal(evalResult.accuracyPercent, 50);
  assert.equal(evalResult.gradeLabel, 'Needs Improvement');
  assert.deepEqual(evalResult.weakQuestionIds, ['q2']);
  assert.equal(evalResult.topicBreakdown.length, 2);
});

test('aggregateOverallAnalytics ranks strong (>=75%) and weak (<60%) topics accurately', () => {
  const quizzes: QuizFile[] = [
    {
      id: 'qz-1',
      title: 'Biology Test',
      subject: 'Biology',
      language: 'hindi',
      pinned: false,
      captureCount: 2,
      bestScorePercent: 80,
      createdAt: '2026-11-20T10:00:00.000Z',
      updatedAt: '2026-11-23T10:00:00.000Z',
      questions: [
        makeQuestion({ id: 'b1', conceptTag: 'Light Reactions', attempts: 4, wrongCount: 0 }),
        makeQuestion({ id: 'b2', conceptTag: 'Calvin Cycle', attempts: 4, wrongCount: 3 }),
      ],
      attemptHistory: [
        {
          id: 'a1',
          mode: 'exam',
          correctCount: 4,
          wrongCount: 1,
          skippedCount: 0,
          totalCount: 5,
          scorePercent: 80,
          accuracyPercent: 80,
          durationSeconds: 180,
          completedAt: '2026-11-23T10:00:00.000Z',
        },
      ],
    },
  ];

  const summary = aggregateOverallAnalytics(quizzes);
  assert.equal(summary.totalQuizzesCompleted, 1);
  assert.equal(summary.averageScorePercent, 80);
  assert.equal(summary.overallAccuracyPercent, 80);
  assert.equal(summary.totalQuestionsPracticed, 8);
  assert.equal(summary.strongTopics.length, 1);
  assert.equal(summary.strongTopics[0].name, 'Light Reactions');
  assert.equal(summary.weakTopics.length, 1);
  assert.equal(summary.weakTopics[0].name, 'Calvin Cycle');
});

test('computeSpacedRepetition adjusts interval and ease factor properly', () => {
  const base = {
    intervalDays: 1,
    easeFactor: 2.5,
    repetitions: 0,
    nextReviewAt: '2026-11-23T00:00:00.000Z',
  };
  const now = new Date('2026-11-23T12:00:00.000Z');

  const afterGood1 = computeSpacedRepetition(base, 'good', now);
  assert.equal(afterGood1.repetitions, 1);
  assert.equal(afterGood1.intervalDays, 1);

  const afterGood2 = computeSpacedRepetition(afterGood1, 'good', now);
  assert.equal(afterGood2.repetitions, 2);
  assert.equal(afterGood2.intervalDays, 4);

  const afterAgain = computeSpacedRepetition(afterGood2, 'again', now);
  assert.equal(afterAgain.repetitions, 0);
  assert.equal(afterAgain.intervalDays, 1);
  assert.equal(afterAgain.easeFactor, 2.3);
});

test('groupQuizzesByDate and filterQuizQuestions work accurately', () => {
  const now = new Date('2026-11-23T18:00:00.000Z');
  const makeQuiz = (id: string, updatedAt: string, pinned = false): QuizFile => ({
    id,
    title: id,
    subject: 'Physics',
    language: 'hindi',
    pinned,
    captureCount: 2,
    questions: [],
    attemptHistory: [],
    bestScorePercent: null,
    createdAt: updatedAt,
    updatedAt,
  });

  const sections = groupQuizzesByDate(
    [
      makeQuiz('q-old', '2026-11-01T10:00:00.000Z'),
      makeQuiz('q-today', '2026-11-23T14:00:00.000Z'),
      makeQuiz('q-pin', '2026-11-02T10:00:00.000Z', true),
    ],
    now
  );

  assert.deepEqual(
    sections.map((s) => s.label),
    ['Pinned', 'Today', 'Older']
  );

  const qs = [
    makeQuestion({ id: 'a', importance: 'high', attempts: 1, wrongCount: 1, lastAnsweredCorrect: false }),
    makeQuestion({ id: 'b', importance: 'medium', attempts: 0, bookmarked: true }),
  ];
  assert.deepEqual(filterQuizQuestions(qs, 'weak').map((q) => q.id), ['a']);
  assert.deepEqual(filterQuizQuestions(qs, 'bookmarked').map((q) => q.id), ['b']);

  const md = exportQuizToMarkdown({
    ...makeQuiz('qz-md', '2026-11-23T14:00:00.000Z'),
    title: 'Chloroplast Quiz',
    questions: [makeQuestion()],
  });
  assert.match(md, /# Chloroplast Quiz/);
  assert.match(md, /थायलाकोइड झिल्ली/);
});
