import React, { useMemo } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  Flame,
  ImagePlus,
  Layers,
  ListChecks,
  Play,
  Target,
} from 'lucide-react';
import type { QuizFile, StudyProfileStats } from '../types';
import { aggregateOverallAnalytics } from '../utils/quizLogic';
import { AiStudentRobotMascot, GoldenTrophyGraphic } from './MascotAndIcons';

interface HomeDashboardProps {
  quizzes: QuizFile[];
  stats: StudyProfileStats | null;
  onStartStudying: () => void;
  onOpenCameraStudy: () => void;
  onOpenAddPhotos: () => void;
  onOpenFlashcards: () => void;
  onOpenAnalytics: () => void;
  onOpenAllQuizzes: () => void;
  onSelectQuiz: (quizId: string) => void;
  onViewPerformance: (quizId: string) => void;
  onOpenAiChat: () => void;
}

function formatRelativeActivity(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 24 * 60 * 60 * 1000;
  const ts = date.getTime();
  if (ts >= startToday) return 'Today';
  if (ts >= startYesterday) return 'Yesterday';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function HomeDashboard({
  quizzes,
  stats,
  onStartStudying,
  onOpenCameraStudy,
  onOpenAddPhotos,
  onOpenFlashcards,
  onOpenAnalytics,
  onOpenAllQuizzes,
  onSelectQuiz,
  onViewPerformance,
  onOpenAiChat,
}: HomeDashboardProps) {
  // User's own quizzes for personal performance & recent activity
  const myQuizzes = useMemo(() => quizzes.filter((q) => !q.isCommunity), [quizzes]);

  // Analytics computed strictly from real saved attempts across quizzes
  const analytics = useMemo(() => aggregateOverallAnalytics(quizzes), [quizzes]);

  const recentQuizzes = useMemo(() => {
    const source = myQuizzes.length > 0 ? myQuizzes : quizzes;
    return [...source]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 3);
  }, [myQuizzes, quizzes]);

  const displayName = stats?.userName?.trim() || 'Student';
  const overallScore = analytics.averageScorePercent;
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (Math.min(100, Math.max(0, overallScore)) / 100) * circumference;

  const quickActions = [
    {
      id: 'camera',
      title: 'Study with Camera',
      subtitle: 'Tap Scan It',
      dotColor: 'bg-emerald-400',
      iconBg: 'from-sky-500/25 to-cyan-500/15 border-cyan-400/35 text-cyan-400',
      icon: Camera,
      onClick: onOpenCameraStudy,
    },
    {
      id: 'photos',
      title: 'Add Photos',
      subtitle: 'From Gallery',
      dotColor: 'bg-emerald-400',
      iconBg: 'from-emerald-500/25 to-green-500/15 border-emerald-400/35 text-emerald-400',
      icon: ImagePlus,
      onClick: onOpenAddPhotos,
    },
    {
      id: 'flashcards',
      title: 'Flashcards',
      subtitle: 'Quick Revision',
      dotColor: null,
      iconBg: 'from-fuchsia-500/25 to-amber-500/20 border-fuchsia-400/35 text-fuchsia-300',
      icon: Layers,
      onClick: onOpenFlashcards,
    },
    {
      id: 'analytics',
      title: 'My Analytics',
      subtitle: 'Track Progress',
      dotColor: 'bg-emerald-400',
      iconBg: 'from-violet-500/25 to-purple-500/15 border-violet-400/35 text-violet-300',
      icon: BarChart3,
      onClick: onOpenAnalytics,
    },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-3 pb-28 sm:px-6 lg:px-8 lg:pb-24">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* LEFT / PRIMARY COLUMN (Full width on mobile Android, 7 cols on desktop) */}
        <div className="space-y-4 lg:col-span-7">
          {/* HERO SECTION */}
          <section
            aria-label="Welcome hero"
            className="relative overflow-hidden rounded-3xl border border-purple-500/20 bg-gradient-to-br from-indigo-950/90 via-[#150e3c] to-[#0a0823] px-5 pt-5 pb-4 text-white shadow-[0_16px_44px_-16px_rgba(124,58,237,0.45)] sm:px-7 sm:py-6"
          >
            {/* Subtle Cosmic Light Beams */}
            <div
              className="pointer-events-none absolute -top-12 right-8 h-48 w-48 rounded-full bg-purple-600/30 blur-3xl"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute -bottom-12 left-1/3 h-40 w-40 rounded-full bg-cyan-500/20 blur-3xl"
              aria-hidden="true"
            />

            <div className="relative z-10 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-indigo-100/95 sm:text-base">
                  Hello {displayName}! <span aria-hidden="true">👋</span>
                </p>

                <h1 className="mt-1.5 font-display text-[28px] leading-[1.08] font-bold tracking-tight text-white sm:text-4xl [text-wrap:balance]">
                  Let&apos;s Learn{' '}
                  <span className="bg-gradient-to-r from-fuchsia-400 via-purple-400 to-cyan-300 bg-clip-text text-transparent">
                    Smarter
                  </span>{' '}
                  Today!
                </h1>

                <div className="mt-3 inline-block">
                  <p className="text-sm italic text-indigo-200/90 sm:text-base">
                    &ldquo;Small Steps... Big Success!&rdquo;
                  </p>
                  <svg
                    viewBox="0 0 180 12"
                    fill="none"
                    className="mt-0.5 h-2.5 w-36 sm:w-44"
                    aria-hidden="true"
                  >
                    <path
                      d="M4 9C56 2 128 2 174 6"
                      stroke="url(#hero-swoosh)"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                    <defs>
                      <linearGradient id="hero-swoosh" x1="4" y1="6" x2="174" y2="6" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#A855F7" stopOpacity="0.2" />
                        <stop offset="50%" stopColor="#D946EF" />
                        <stop offset="100%" stopColor="#38BDF8" />
                      </linearGradient>
                    </defs>
                  </svg>
                </div>
              </div>

              {/* Futuristic AI Student Robot Mascot — Interactive AI Chat Trigger */}
              <button
                type="button"
                onClick={onOpenAiChat}
                aria-label="Open StudyQuiz AI Chat"
                title="Tap to chat with StudyQuiz AI"
                className="shrink-0 cursor-pointer rounded-3xl border-0 bg-transparent p-0 transition-transform duration-150 hover:scale-[1.03] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
              >
                <AiStudentRobotMascot className="h-32 w-32 sm:h-44 sm:w-44" />
              </button>
            </div>
          </section>

          {/* START STUDYING GLOWING CTA CARD */}
          <button
            type="button"
            onClick={onStartStudying}
            className="start-studying-card group relative flex w-full items-center justify-between gap-3.5 overflow-hidden rounded-3xl px-4 py-4 text-left text-white transition-transform duration-150 hover:scale-[1.008] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 sm:px-5 sm:py-4.5"
          >
            {/* Cyan top edge shimmer */}
            <span
              className="pointer-events-none absolute top-0 right-12 h-[2px] w-32 bg-gradient-to-r from-transparent via-cyan-300 to-transparent opacity-90"
              aria-hidden="true"
            />

            <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
              {/* Glowing Play Ring */}
              <span className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-purple-950/60 ring-2 ring-fuchsia-300/80 shadow-[0_0_24px_rgba(192,132,252,0.8)] sm:h-16 sm:w-16">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-purple-500 to-indigo-600">
                  <Play className="ml-0.5 h-6 w-6 fill-white text-white" aria-hidden="true" />
                </span>
              </span>

              <div className="min-w-0">
                <h2 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
                  Start Studying
                </h2>
                <p className="mt-0.5 text-xs text-indigo-100/90 sm:text-sm">
                  Capture, Learn &amp; Get Quiz Instantly
                </p>
              </div>
            </div>

            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-2 text-xs font-semibold text-white backdrop-blur-sm transition-colors group-hover:bg-white/25 whitespace-nowrap">
              <span className="hidden sm:inline">Start Now</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </button>

          {/* FOUR QUICK ACTION CARDS */}
          <section aria-label="Quick study actions">
            <div className="grid grid-cols-4 gap-2 sm:gap-3">
              {quickActions.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.onClick}
                    className="glass-card group flex min-h-[116px] min-w-0 flex-col items-center justify-between overflow-hidden rounded-2xl px-1.5 py-3 text-center transition-all duration-150 hover:-translate-y-0.5 hover:border-purple-400/60 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-purple-500 sm:min-h-[132px] sm:px-3 sm:py-4"
                  >
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border bg-gradient-to-br transition-transform group-hover:scale-105 sm:h-12 sm:w-12 ${item.iconBg}`}
                    >
                      <Icon className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
                    </span>

                    <span className="mt-2 line-clamp-2 w-full text-[11px] font-semibold leading-tight text-slate-900 dark:text-white sm:text-xs">
                      {item.title}
                    </span>

                    <span className="mt-1 inline-flex max-w-full min-w-0 items-center justify-center gap-1 text-[9.5px] font-medium text-slate-500 dark:text-indigo-200/75 sm:text-[11px]">
                      {item.dotColor && (
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${item.dotColor}`}
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate">{item.subtitle}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* RIGHT / SECONDARY COLUMN (Stacks seamlessly on mobile, 5 cols on desktop) */}
        <div className="space-y-4 lg:col-span-5">
          {/* YOUR PERFORMANCE CARD (100% Real Aggregated Data) */}
          <section
            aria-label="Your performance summary"
            className="glass-card dark:performance-card-dark relative overflow-hidden rounded-3xl p-4 sm:p-5"
          >
            {/* Subtle rising arrow chart decoration on bottom-right */}
            <svg
              viewBox="0 0 120 80"
              fill="none"
              className="pointer-events-none absolute right-2 bottom-1 h-24 w-28 opacity-10 dark:opacity-15"
              aria-hidden="true"
            >
              <rect x="20" y="48" width="14" height="30" rx="3" fill="#8B5CF6" />
              <rect x="44" y="34" width="14" height="44" rx="3" fill="#A855F7" />
              <rect x="68" y="20" width="14" height="58" rx="3" fill="#7C3AED" />
              <path
                d="M14 54L48 30L64 38L102 10M102 10H86M102 10V24"
                stroke="#C084FC"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>

            <div className="relative z-10 flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white sm:text-lg">
                Your Performance
              </h2>
              <button
                type="button"
                onClick={onOpenAnalytics}
                className="inline-flex items-center gap-1 rounded-full bg-purple-600/90 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-purple-500 whitespace-nowrap"
              >
                <span>View Details</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="relative z-10 mt-3.5 flex items-center justify-between gap-3">
              {/* Golden Trophy */}
              <div className="shrink-0">
                <GoldenTrophyGraphic className="h-14 w-14 sm:h-16 sm:w-16" />
              </div>

              {/* Circular Progress Ring for Overall Score */}
              <div className="flex flex-col items-center">
                <div className="relative flex h-22 w-22 items-center justify-center sm:h-24 sm:w-24">
                  <svg className="h-full w-full -rotate-90" viewBox="0 0 88 88" aria-hidden="true">
                    <defs>
                      <linearGradient id="score-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#22D3EE" />
                        <stop offset="50%" stopColor="#34D399" />
                        <stop offset="100%" stopColor="#A855F7" />
                      </linearGradient>
                    </defs>
                    <circle
                      cx="44"
                      cy="44"
                      r={radius}
                      stroke="currentColor"
                      strokeWidth="7"
                      fill="none"
                      className="text-slate-200 dark:text-indigo-950/90"
                    />
                    <circle
                      cx="44"
                      cy="44"
                      r={radius}
                      stroke="url(#score-ring-grad)"
                      strokeWidth="7"
                      strokeLinecap="round"
                      fill="none"
                      strokeDasharray={circumference}
                      strokeDashoffset={dashOffset}
                      className="transition-all duration-500"
                    />
                  </svg>
                  <span className="absolute font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white sm:text-xl">
                    {overallScore}%
                  </span>
                </div>
                <span className="mt-1 text-[11px] font-medium text-slate-600 dark:text-indigo-200">
                  Overall Score
                </span>
              </div>

              {/* 3 Real Live Metrics */}
              <div className="space-y-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500 dark:text-emerald-400">
                    <ListChecks className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-mono text-sm font-bold leading-none tabular-nums text-slate-900 dark:text-white">
                      {analytics.totalQuizzesCompleted}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-indigo-200/75">
                      Quizzes
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-500/15 text-rose-500 dark:text-rose-400">
                    <Target className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-mono text-sm font-bold leading-none tabular-nums text-slate-900 dark:text-white">
                      {analytics.overallAccuracyPercent}%
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-indigo-200/75">
                      Accuracy
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500 dark:text-amber-400">
                    <Flame className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-mono text-sm font-bold leading-none tabular-nums text-slate-900 dark:text-white">
                      {stats?.streakDays ?? 0} Days
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-indigo-200/75">
                      Streak
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* RECENT QUIZZES PREVIEW CARD (Real Saved Quiz Files) */}
          <section
            aria-label="Recent quizzes preview"
            className="glass-card rounded-3xl p-4 sm:p-5"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-purple-500 dark:text-purple-400" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white sm:text-lg">
                  Recent Quizzes
                </h2>
              </div>
              <button
                type="button"
                onClick={onOpenAllQuizzes}
                className="inline-flex items-center gap-1 text-xs font-semibold text-purple-600 hover:text-purple-500 dark:text-purple-300 dark:hover:text-purple-200 whitespace-nowrap"
              >
                <span>See All</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {recentQuizzes.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 px-4 py-7 text-center dark:border-purple-500/30">
                <p className="text-xs font-medium text-slate-700 dark:text-indigo-100">
                  No quiz files generated yet
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-indigo-200/70">
                  Tap Start Studying or the central + button to capture your first Hindi quiz.
                </p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {recentQuizzes.map((quiz, idx) => {
                  const isAttempted =
                    quiz.attemptHistory.length > 0 || quiz.bestScorePercent !== null;
                  return (
                    <li
                      key={quiz.id}
                      className="group flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5 transition-all hover:border-purple-400/60 hover:bg-purple-50/40 dark:border-purple-500/20 dark:bg-[#141038]/85 dark:hover:border-purple-400/50 dark:hover:bg-[#1c164d]"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectQuiz(quiz.id)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span
                          className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                            idx % 2 === 0
                              ? 'bg-purple-600/20 text-purple-600 dark:bg-purple-500/25 dark:text-purple-300'
                              : 'bg-sky-500/20 text-sky-600 dark:bg-sky-500/25 dark:text-sky-300'
                          }`}
                        >
                          {idx % 2 === 0 ? (
                            <BookOpen className="h-5 w-5" aria-hidden="true" />
                          ) : (
                            <FileText className="h-5 w-5" aria-hidden="true" />
                          )}
                        </span>

                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {quiz.title}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-indigo-200/75">
                            <span>{formatRelativeActivity(quiz.updatedAt)}</span>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {quiz.questions.length} Questions
                            </span>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span>{quiz.subject}</span>
                          </p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {isAttempted ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onViewPerformance(quiz.id);
                            }}
                            aria-label={`View past performance for ${quiz.title}`}
                            title="Attempted · Click to view past performance"
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-white shadow-xs transition hover:scale-105 hover:bg-emerald-500"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{quiz.bestScorePercent ?? 0}%</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2.5 py-0.5 text-xs font-semibold text-white shadow-xs">
                            New
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectQuiz(quiz.id)}
                          aria-label={`Open ${quiz.title}`}
                          className="rounded-lg p-1 text-slate-400 transition-transform group-hover:translate-x-0.5 dark:text-indigo-300"
                        >
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
