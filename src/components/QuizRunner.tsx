import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  Flag,
  LayoutGrid,
  Loader2,
  Send,
  X,
} from 'lucide-react';
import type { CbtQuestionStatus, QuizAttemptSummary, QuizFile } from '../types';
import { computeCbtStatusCounts, getCbtQuestionStatus } from '../utils/quizLogic';
import { formatMathAndChemistry } from '../utils/mathChemistryFormat';
import { QuizResultAnalysis } from './QuizResultAnalysis';

interface QuizRunnerProps {
  quiz: QuizFile;
  userName: string | null;
  onToggleBookmark: (questionId: string, bookmarked: boolean) => Promise<void>;
  onRecordAttempt: (payload: {
    mode: 'practice' | 'exam';
    durationSeconds: number;
    answers: Array<{ questionId: string; selectedIndex: number }>;
  }) => Promise<QuizAttemptSummary | null>;
  onBackToCapture: () => void;
  onBackToQuizzes: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

type PaletteFilter = 'all' | 'marked' | 'unanswered' | 'topic';

const FONT_SIZE_STEPS = [
  { label: 'Compact', question: 'text-base sm:text-lg', option: 'text-sm' },
  { label: 'Default', question: 'text-lg sm:text-xl', option: 'text-sm sm:text-base' },
  { label: 'Large', question: 'text-xl sm:text-2xl', option: 'text-base sm:text-lg' },
  { label: 'Extra Large', question: 'text-2xl sm:text-[26px]', option: 'text-lg sm:text-xl' },
] as const;

function formatClock(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function QuizRunner({
  quiz,
  userName,
  onToggleBookmark,
  onRecordAttempt,
  onBackToCapture,
  onBackToQuizzes,
}: QuizRunnerProps) {
  const totalExamSeconds = useMemo(
    () => Math.max(15, quiz.questions.length * 2) * 60,
    [quiz.questions.length]
  );

  const [timerMode, setTimerMode] = useState<'timed' | 'untimed'>('timed');
  const [remainingSeconds, setRemainingSeconds] = useState<number>(totalExamSeconds);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [markedIds, setMarkedIds] = useState<Set<string>>(() => new Set());
  const [visitedIds, setVisitedIds] = useState<Set<string>>(() =>
    quiz.questions[0] ? new Set([quiz.questions[0].id]) : new Set()
  );

  const [fontStep, setFontStep] = useState<number>(1);
  const [paletteFilter, setPaletteFilter] = useState<PaletteFilter>('all');
  const [selectedTopicFilter, setSelectedTopicFilter] = useState<string>('all');
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState<boolean>(false);

  const [submitModalOpen, setSubmitModalOpen] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitted, setSubmitted] = useState<boolean>(false);
  const [finalDurationSec, setFinalDurationSec] = useState<number>(0);

  const startedAtRef = useRef<number>(Date.now());
  const submittedRef = useRef<boolean>(false);

  // Reset exam cleanly whenever quiz file changes
  useEffect(() => {
    const initialSec = Math.max(15, quiz.questions.length * 2) * 60;
    setCurrentIndex(0);
    setAnswers({});
    setMarkedIds(new Set());
    setVisitedIds(quiz.questions[0] ? new Set([quiz.questions[0].id]) : new Set());
    setRemainingSeconds(initialSec);
    setElapsedSeconds(0);
    setPaletteFilter('all');
    setSelectedTopicFilter('all');
    setSubmitModalOpen(false);
    setSubmitted(false);
    submittedRef.current = false;
    startedAtRef.current = Date.now();
  }, [quiz.id, quiz.questions.length]);

  const currentQuestion = quiz.questions[currentIndex];

  // Mark current question as visited whenever index changes
  useEffect(() => {
    if (!currentQuestion) return;
    setVisitedIds((prev) => {
      if (prev.has(currentQuestion.id)) return prev;
      const next = new Set(prev);
      next.add(currentQuestion.id);
      return next;
    });
  }, [currentQuestion?.id]);

  const handleFinalSubmit = useCallback(async () => {
    if (submittedRef.current || quiz.questions.length === 0) return;
    submittedRef.current = true;
    setSubmitModalOpen(false);
    setSubmitting(true);

    const duration = Math.max(1, Math.floor((Date.now() - startedAtRef.current) / 1000));
    setFinalDurationSec(duration);

    try {
      const payloadAnswers = Object.entries(answers).map(([questionId, selectedIndex]) => ({
        questionId,
        selectedIndex,
      }));
      await onRecordAttempt({
        mode: timerMode === 'timed' ? 'exam' : 'practice',
        durationSeconds: duration,
        answers: payloadAnswers,
      });
      setSubmitted(true);
    } catch {
      submittedRef.current = false;
    } finally {
      setSubmitting(false);
    }
  }, [answers, onRecordAttempt, quiz.questions.length, timerMode]);

  // Live countdown / elapsed timer with auto-submit at 00:00 in Timed mode
  useEffect(() => {
    if (submitted || quiz.questions.length === 0) return;

    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
      if (timerMode === 'timed') {
        setRemainingSeconds((prev) => {
          if (prev <= 1) {
            window.clearInterval(interval);
            void handleFinalSubmit();
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [submitted, quiz.questions.length, timerMode, handleFinalSubmit]);

  // Keyboard shortcuts: 1-4 select option, Left/Right navigate Previous/Next
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (submitted || submitModalOpen || !currentQuestion) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key >= '1' && e.key <= '4') {
        const optionIdx = Number(e.key) - 1;
        setAnswers((prev) => ({ ...prev, [currentQuestion.id]: optionIdx }));
      } else if (e.key === 'ArrowRight' && currentIndex < quiz.questions.length - 1) {
        setCurrentIndex((i) => i + 1);
      } else if (e.key === 'ArrowLeft' && currentIndex > 0) {
        setCurrentIndex((i) => i - 1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [submitted, submitModalOpen, currentQuestion, currentIndex, quiz.questions.length]);

  const statusCounts = useMemo(
    () => computeCbtStatusCounts(quiz.questions, answers, markedIds, visitedIds),
    [quiz.questions, answers, markedIds, visitedIds]
  );

  const uniqueTopics = useMemo(() => {
    const set = new Set<string>();
    quiz.questions.forEach((q) => {
      if (q.conceptTag) set.add(q.conceptTag);
    });
    return Array.from(set);
  }, [quiz.questions]);

  const paletteItems = useMemo(() => {
    return quiz.questions
      .map((q, idx) => ({
        question: q,
        index: idx,
        status: getCbtQuestionStatus(q.id, answers, markedIds, visitedIds),
      }))
      .filter((item) => {
        if (paletteFilter === 'marked') {
          return item.status === 'marked' || item.status === 'answered_marked';
        }
        if (paletteFilter === 'unanswered') {
          return item.status === 'not_answered' || item.status === 'not_visited' || item.status === 'marked';
        }
        if (paletteFilter === 'topic' && selectedTopicFilter !== 'all') {
          return item.question.conceptTag === selectedTopicFilter;
        }
        return true;
      });
  }, [quiz.questions, answers, markedIds, visitedIds, paletteFilter, selectedTopicFilter]);

  const handleSelectOption = (idx: number) => {
    if (!currentQuestion) return;
    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: idx }));
  };

  const handleClearResponse = () => {
    if (!currentQuestion) return;
    setAnswers((prev) => {
      const next = { ...prev };
      delete next[currentQuestion.id];
      return next;
    });
  };

  const handleMarkForReviewAndNext = () => {
    if (!currentQuestion) return;
    setMarkedIds((prev) => {
      const next = new Set(prev);
      next.add(currentQuestion.id);
      return next;
    });
    if (currentIndex < quiz.questions.length - 1) {
      setCurrentIndex((i) => i + 1);
    }
  };

  const handleSaveAndNext = () => {
    if (!currentQuestion) return;
    // Remove review flag if user explicitly clicks Save & Next
    setMarkedIds((prev) => {
      if (!prev.has(currentQuestion.id)) return prev;
      const next = new Set(prev);
      next.delete(currentQuestion.id);
      return next;
    });
    if (currentIndex < quiz.questions.length - 1) {
      setCurrentIndex((i) => i + 1);
    } else {
      setSubmitModalOpen(true);
    }
  };

  const handleRetake = () => {
    setAnswers({});
    setMarkedIds(new Set());
    setVisitedIds(quiz.questions[0] ? new Set([quiz.questions[0].id]) : new Set());
    setCurrentIndex(0);
    setRemainingSeconds(totalExamSeconds);
    setElapsedSeconds(0);
    setSubmitted(false);
    submittedRef.current = false;
    startedAtRef.current = Date.now();
  };

  if (quiz.questions.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
          This quiz file has no questions yet
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Capture a lecture screen, upload textbook photos or videos, or paste notes to generate Hindi exam questions automatically.
        </p>
        <button
          type="button"
          onClick={onBackToCapture}
          className="mt-5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Open Study Capture
        </button>
      </div>
    );
  }

  if (submitted) {
    return (
      <QuizResultAnalysis
        quiz={quiz}
        answers={answers}
        durationSeconds={finalDurationSec}
        userName={userName}
        onRetakeQuiz={handleRetake}
        onBackToQuizzes={onBackToQuizzes}
      />
    );
  }

  const fontStyle = FONT_SIZE_STEPS[fontStep];
  const isRedTimer = timerMode === 'timed' && remainingSeconds < 5 * 60;
  const isAmberTimer = timerMode === 'timed' && !isRedTimer && remainingSeconds < 10 * 60;

  const timerColorClass = isRedTimer
    ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300'
    : isAmberTimer
      ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
      : 'border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';

  const getPaletteButtonClasses = (status: CbtQuestionStatus, isCurrent: boolean) => {
    const ring = isCurrent
      ? 'ring-2 ring-blue-600 ring-offset-2 ring-offset-white dark:ring-blue-400 dark:ring-offset-slate-900'
      : '';
    switch (status) {
      case 'answered':
        return `bg-emerald-600 text-white hover:bg-emerald-700 ${ring}`;
      case 'not_answered':
        return `bg-red-500 text-white hover:bg-red-600 ${ring}`;
      case 'marked':
      case 'answered_marked':
        return `bg-purple-600 text-white hover:bg-purple-700 ${ring}`;
      case 'not_visited':
      default:
        return `bg-slate-200 text-slate-700 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 ${ring}`;
    }
  };

  const paletteContent = (
    <div className="flex h-full flex-col bg-slate-50/70 dark:bg-slate-900/70">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Question Palette
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Click any number to jump directly
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMobilePaletteOpen(false)}
          aria-label="Close question palette"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Live 5-State Color-Coded Counters */}
      <div className="grid grid-cols-2 gap-2 border-b border-slate-200 px-4 py-3 text-[11px] dark:border-slate-800">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-emerald-600 font-mono text-xs font-semibold tabular-nums text-white">
            {statusCounts.answered}
          </span>
          <span className="text-slate-700 dark:text-slate-300">Answered</span>
        </div>

        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-red-500 font-mono text-xs font-semibold tabular-nums text-white">
            {statusCounts.notAnswered}
          </span>
          <span className="text-slate-700 dark:text-slate-300">Not Answered</span>
        </div>

        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-purple-600 font-mono text-xs font-semibold tabular-nums text-white">
            {statusCounts.marked}
          </span>
          <span className="text-slate-700 dark:text-slate-300">Marked</span>
        </div>

        <div className="flex items-center gap-2">
          <span className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-purple-600 font-mono text-xs font-semibold tabular-nums text-white">
            {statusCounts.answeredMarked}
            <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border border-white bg-emerald-500 dark:border-slate-900" />
          </span>
          <span className="leading-tight text-slate-700 dark:text-slate-300">
            Ans &amp; Marked
          </span>
        </div>

        <div className="col-span-2 flex items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-200 font-mono text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {statusCounts.notVisited}
          </span>
          <span className="text-slate-700 dark:text-slate-300">Not Visited</span>
        </div>
      </div>

      {/* Filter Pills: All, Topic/Subject, Marked, Unanswered */}
      <div className="space-y-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'topic', label: 'Topic' },
              { id: 'marked', label: 'Marked' },
              { id: 'unanswered', label: 'Unanswered' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setPaletteFilter(f.id);
                if (f.id === 'topic' && selectedTopicFilter === 'all' && uniqueTopics[0]) {
                  setSelectedTopicFilter(uniqueTopics[0]);
                }
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                paletteFilter === f.id
                  ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 dark:bg-slate-950 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {paletteFilter === 'topic' && uniqueTopics.length > 0 && (
          <div>
            <label htmlFor="palette-topic-select" className="sr-only">
              Select topic filter
            </label>
            <select
              id="palette-topic-select"
              value={selectedTopicFilter}
              onChange={(e) => setSelectedTopicFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="all">All Topics ({quiz.subject})</option>
              {uniqueTopics.map((topic) => (
                <option key={topic} value={topic}>
                  {topic}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Clickable Numbered Question Grid */}
      <div className="flex-1 overflow-y-auto p-4">
        {paletteItems.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No questions match this filter.
          </p>
        ) : (
          <div className="grid grid-cols-5 gap-2">
            {paletteItems.map(({ question, index, status }) => {
              const isCurrent = index === currentIndex;
              return (
                <button
                  key={question.id}
                  type="button"
                  onClick={() => {
                    setCurrentIndex(index);
                    setMobilePaletteOpen(false);
                  }}
                  aria-label={`Jump to question ${index + 1}, status ${status.replace('_', ' ')}`}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`relative flex h-10 items-center justify-center rounded-lg font-mono text-xs font-semibold tabular-nums transition-colors ${getPaletteButtonClasses(
                    status,
                    isCurrent
                  )}`}
                >
                  {index + 1}
                  {status === 'answered_marked' && (
                    <span
                      aria-hidden="true"
                      className="absolute right-1 bottom-1 h-2 w-2 rounded-full border border-white bg-emerald-400"
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-full flex-col bg-white dark:bg-slate-950">
      {/* Top Sticky NTA / Board Exam Header */}
      <div className="sticky top-0 z-20 flex flex-col gap-2 border-b border-slate-200 bg-white/95 px-3 py-2 backdrop-blur-xs sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:px-6 sm:py-2.5 dark:border-slate-800 dark:bg-slate-950/95">
        {/* Row 1 on mobile: Quiz Title + Attempt Counter + Mobile Submit Test */}
        <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start sm:gap-3">
          <h1 className="truncate font-display text-sm font-semibold text-slate-900 sm:text-base dark:text-slate-50 max-w-[220px] sm:max-w-[280px]">
            {quiz.title}
          </h1>
          <span className="hidden font-mono text-xs font-medium tabular-nums text-slate-600 md:inline dark:text-slate-300">
            Answered: {statusCounts.totalAnswered} / {quiz.questions.length}
          </span>
          <button
            type="button"
            onClick={() => setSubmitModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap sm:hidden"
          >
            <Send className="h-3 w-3" aria-hidden="true" />
            <span>Submit Test</span>
          </button>
        </div>

        {/* Row 2 on mobile / Right cluster on desktop: Timer Toggle + Live Clock + A-/A+ + Palette + Desktop Submit */}
        <div className="flex items-center justify-between gap-1.5 sm:justify-end sm:gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Compact Timed / Untimed Toggle */}
            <div
              role="group"
              aria-label="Timer mode"
              className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900"
            >
              <button
                type="button"
                onClick={() => setTimerMode('timed')}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  timerMode === 'timed'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Timed
              </button>
              <button
                type="button"
                onClick={() => setTimerMode('untimed')}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  timerMode === 'untimed'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Untimed
              </button>
            </div>

            {/* Live Countdown / Elapsed Clock */}
            <div
              aria-label={timerMode === 'timed' ? 'Time remaining' : 'Time elapsed'}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-xs font-semibold tabular-nums sm:gap-1.5 sm:px-2.5 sm:py-1.5 ${timerColorClass}`}
            >
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {timerMode === 'timed' ? formatClock(remainingSeconds) : formatClock(elapsedSeconds)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Font Size Controls A- / A+ */}
            <div
              role="group"
              aria-label="Question text font size"
              className="flex items-center rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
            >
              <button
                type="button"
                onClick={() => setFontStep((s) => Math.max(0, s - 1))}
                disabled={fontStep === 0}
                aria-label="Decrease question font size"
                className="rounded-l-lg px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 sm:py-1.5 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                A-
              </button>
              <button
                type="button"
                onClick={() => setFontStep((s) => Math.min(FONT_SIZE_STEPS.length - 1, s + 1))}
                disabled={fontStep === FONT_SIZE_STEPS.length - 1}
                aria-label="Increase question font size"
                className="rounded-r-lg border-l border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 sm:py-1.5 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                A+
              </button>
            </div>

            {/* Mobile Question Palette Toggle */}
            <button
              type="button"
              onClick={() => setMobilePaletteOpen(true)}
              aria-label="Open question palette"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 lg:hidden whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Palette</span>
            </button>

            {/* Desktop Green Submit Test Button */}
            <button
              type="button"
              onClick={() => setSubmitModalOpen(true)}
              className="hidden items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap sm:inline-flex"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Submit Test</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2-Column CBT Body */}
      <div className="flex flex-1 flex-col lg:flex-row">
        {/* Left / Center Main Question Stage */}
        <div className="flex min-w-0 flex-1 flex-col justify-between px-4 py-6 sm:px-8">
          {currentQuestion && (
            <div className="mx-auto w-full max-w-3xl">
              {/* Meta Bar: Question X / N, Subject/Topic Badge, Marking Scheme */}
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3.5 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                    Question {currentIndex + 1} / {quiz.questions.length}
                  </span>
                  <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-medium text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                    {quiz.subject} · {currentQuestion.conceptTag}
                  </span>
                  {markedIds.has(currentQuestion.id) && (
                    <span className="font-medium text-purple-700 dark:text-purple-400">
                      Marked for Review
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      Correct: +1
                    </span>
                    <span className="mx-1.5 text-slate-300 dark:text-slate-700">|</span>
                    <span>Wrong: 0</span>
                  </span>

                  <button
                    type="button"
                    onClick={() =>
                      void onToggleBookmark(currentQuestion.id, !currentQuestion.bookmarked)
                    }
                    aria-label={
                      currentQuestion.bookmarked ? 'Remove bookmark' : 'Bookmark question'
                    }
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                      currentQuestion.bookmarked
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Bookmark
                      className={`h-3.5 w-3.5 ${currentQuestion.bookmarked ? 'fill-current' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{currentQuestion.bookmarked ? 'Saved' : 'Save'}</span>
                  </button>
                </div>
              </div>

              {/* Hindi Question Text (Devanagari Typography) */}
              <h2
                className={`font-devanagari font-semibold text-slate-900 dark:text-slate-50 ${fontStyle.question}`}
              >
                {formatMathAndChemistry(currentQuestion.question)}
              </h2>

              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Source: {currentQuestion.sourceLabel}
              </p>

              {/* 4 Full-Width Clickable Hindi Option Cards (A, B, C, D) */}
              <div
                className="mt-6 space-y-3"
                role="radiogroup"
                aria-label="Select one answer option"
              >
                {currentQuestion.options.map((opt, idx) => {
                  const isSelected = answers[currentQuestion.id] === idx;
                  return (
                    <button
                      key={`${currentQuestion.id}-opt-${idx}`}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => handleSelectOption(idx)}
                      className={`flex w-full items-start gap-3.5 rounded-xl border px-4 py-3.5 text-left transition-colors ${
                        isSelected
                          ? 'border-blue-600 bg-blue-50/80 text-slate-950 shadow-xs dark:border-blue-500 dark:bg-blue-950/50 dark:text-white'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-blue-400 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-blue-500/70 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold ${
                          isSelected
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {OPTION_LETTERS[idx]}
                      </span>
                      <span className={`font-devanagari flex-1 ${fontStyle.option}`}>
                        {formatMathAndChemistry(opt)}
                      </span>
                      {isSelected && (
                        <CheckCircle2
                          className="mt-1 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <p className="mt-4 hidden text-[11px] text-slate-400 sm:block dark:text-slate-500">
                Keyboard shortcuts: Press <kbd className="font-mono font-semibold">1–4</kbd> to
                select option · <kbd className="font-mono font-semibold">← / →</kbd> for Previous /
                Next question.
              </p>
            </div>
          )}

          {/* Bottom CBT Action Bar */}
          <div className="mx-auto mt-8 flex w-full max-w-3xl flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                disabled={currentIndex === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Previous</span>
              </button>

              <button
                type="button"
                onClick={handleClearResponse}
                disabled={!currentQuestion || answers[currentQuestion.id] === undefined}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear Response</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleMarkForReviewAndNext}
                className="inline-flex items-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50 px-3.5 py-2 text-xs font-medium text-purple-700 hover:bg-purple-100 whitespace-nowrap dark:border-purple-800 dark:bg-purple-950/50 dark:text-purple-300 dark:hover:bg-purple-950"
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mark for Review &amp; Next</span>
              </button>

              <button
                type="button"
                onClick={handleSaveAndNext}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
              >
                <span>
                  {currentIndex < quiz.questions.length - 1 ? 'Save & Next' : 'Save & Review Submit'}
                </span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Right Desktop Question Palette Column */}
        <aside
          aria-label="Question navigation palette"
          className="hidden w-[300px] shrink-0 border-l border-slate-200 lg:block dark:border-slate-800"
        >
          {paletteContent}
        </aside>
      </div>

      {/* Mobile Question Palette Slide-Over Drawer */}
      {mobilePaletteOpen && (
        <div className="fixed inset-0 z-40 flex justify-end lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[1px]"
            onClick={() => setMobilePaletteOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-[300px] max-w-[85vw] border-l border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
            {paletteContent}
          </div>
        </div>
      )}

      {/* In-Page Submit Confirmation Modal */}
      {submitModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <h2
              id="submit-confirm-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50"
            >
              Submit Test?
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Review your attempt summary before finalizing. You will immediately see your score report and detailed Hindi explanations.
            </p>

            <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/60">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Total Questions</p>
                <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">
                  {quiz.questions.length}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Answered</p>
                <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {statusCounts.totalAnswered}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Marked for Review</p>
                <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-purple-700 dark:text-purple-400">
                  {statusCounts.totalMarked}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Unanswered</p>
                <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-red-600 dark:text-red-400">
                  {statusCounts.totalUnanswered}
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setSubmitModalOpen(false)}
                disabled={submitting}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Continue Test
              </button>
              <button
                type="button"
                onClick={() => void handleFinalSubmit()}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Final Submit</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
