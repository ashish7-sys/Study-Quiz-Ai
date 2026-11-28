import React from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  MinusCircle,
  Play,
  Target,
  TrendingUp,
  X,
  XCircle,
} from 'lucide-react';
import type { QuizFile } from '../types';

interface QuizPerformanceModalProps {
  quiz: QuizFile | null;
  onClose: () => void;
  onRetakeQuiz: (quizId: string) => void;
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs.toString().padStart(2, '0')}s`;
}

function formatAttemptDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recently';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function QuizPerformanceModal({
  quiz,
  onClose,
  onRetakeQuiz,
}: QuizPerformanceModalProps) {
  if (!quiz) return null;

  const attempts = quiz.attemptHistory ?? [];
  const latestAttempt = attempts[0] ?? null;
  const bestScore =
    quiz.bestScorePercent !== null
      ? quiz.bestScorePercent
      : attempts.length > 0
      ? Math.max(...attempts.map((a) => a.scorePercent))
      : 0;
  const avgAccuracy =
    attempts.length > 0
      ? Math.round(attempts.reduce((sum, a) => sum + a.accuracyPercent, 0) / attempts.length)
      : bestScore;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Past performance for ${quiz.title}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-card flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-emerald-400/35 bg-white shadow-2xl dark:bg-[#0e0a28]"
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-purple-500/25">
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Attempted Quiz · Past Performance
              </p>
              <h2 className="mt-0.5 truncate font-display text-lg font-bold text-slate-900 dark:text-white">
                {quiz.title}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-indigo-200/75">
                {quiz.subject} · {quiz.questions.length} Questions · {attempts.length || 1}{' '}
                {attempts.length === 1 ? 'Attempt' : 'Attempts'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close performance history"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-indigo-200 dark:hover:bg-purple-900/40 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Performance Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Top 4 KPI Summary Cards */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <Award className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Best Score</span>
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                {bestScore}%
              </p>
            </div>

            <div className="rounded-2xl border border-purple-500/25 bg-purple-500/10 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-purple-700 dark:text-purple-300">
                <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Latest Score</span>
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-purple-700 dark:text-purple-200">
                {latestAttempt ? `${latestAttempt.scorePercent}%` : `${bestScore}%`}
              </p>
            </div>

            <div className="rounded-2xl border border-cyan-500/25 bg-cyan-500/10 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                <Target className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Avg Accuracy</span>
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-cyan-700 dark:text-cyan-200">
                {avgAccuracy}%
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-100/80 p-3 dark:border-purple-500/25 dark:bg-[#141038]">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-indigo-200/80">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Total Attempts</span>
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {attempts.length || 1}
              </p>
            </div>
          </div>

          {/* Attempt History List */}
          <div>
            <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-indigo-300/75">
              Attempt History (Newest First)
            </h3>

            {attempts.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-purple-500/25 dark:bg-[#141038] dark:text-indigo-200/80">
                Best recorded score: <strong className="font-mono">{bestScore}%</strong>. Take this quiz again to record a detailed attempt-by-attempt breakdown.
              </div>
            ) : (
              <div className="space-y-3">
                {attempts.map((attempt, index) => {
                  const attemptNumber = attempts.length - index;
                  const scoreTone =
                    attempt.scorePercent >= 75
                      ? 'text-emerald-600 dark:text-emerald-400 border-emerald-500/35 bg-emerald-500/10'
                      : attempt.scorePercent >= 50
                      ? 'text-amber-600 dark:text-amber-300 border-amber-500/35 bg-amber-500/10'
                      : 'text-rose-600 dark:text-rose-300 border-rose-500/35 bg-rose-500/10';

                  return (
                    <div
                      key={attempt.id || `attempt-${index}`}
                      className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-purple-500/25 dark:bg-[#141038]/90"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                            Attempt #{attemptNumber}
                          </span>
                          {index === 0 && (
                            <span className="rounded-md bg-purple-600/15 px-2 py-0.5 text-[10px] font-bold uppercase text-purple-700 dark:bg-purple-500/25 dark:text-purple-200">
                              Latest
                            </span>
                          )}
                          <span className="rounded-md border border-slate-200 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:border-purple-500/30 dark:text-indigo-200/80">
                            {attempt.mode === 'exam' ? 'CBT Exam' : 'Practice'}
                          </span>
                        </div>

                        <span className="text-[11px] text-slate-500 dark:text-indigo-300/75">
                          {formatAttemptDate(attempt.completedAt)}
                        </span>
                      </div>

                      {/* Score, Counts & Time Strip */}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          <span
                            className={`rounded-xl border px-2.5 py-1 font-mono text-sm font-bold tabular-nums ${scoreTone}`}
                          >
                            {attempt.scorePercent}% ({attempt.correctCount}/{attempt.totalCount})
                          </span>

                          <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{attempt.correctCount} Correct</span>
                          </span>

                          <span className="inline-flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400">
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{attempt.wrongCount} Wrong</span>
                          </span>

                          <span className="inline-flex items-center gap-1 font-medium text-slate-500 dark:text-indigo-200/75">
                            <MinusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{attempt.skippedCount} Skipped</span>
                          </span>
                        </div>

                        <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-indigo-200/80">
                          <span className="font-mono tabular-nums">
                            Accuracy: <strong>{attempt.accuracyPercent}%</strong>
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Clock className="h-3.5 w-3.5 text-cyan-500" aria-hidden="true" />
                            <span>{formatDuration(attempt.durationSeconds)}</span>
                          </span>
                        </div>
                      </div>

                      {/* Topic Breakdown Bars */}
                      {attempt.topicBreakdown && attempt.topicBreakdown.length > 0 && (
                        <div className="mt-3 border-t border-slate-200/80 pt-2.5 dark:border-purple-500/20">
                          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-indigo-300/70">
                            Topic Performance
                          </p>
                          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                            {attempt.topicBreakdown.map((t) => {
                              const topicPct =
                                t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0;
                              return (
                                <div
                                  key={t.topic}
                                  className="flex items-center justify-between gap-2 rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] dark:bg-[#0d0a24]/80"
                                >
                                  <span className="truncate font-medium text-slate-700 dark:text-indigo-100">
                                    {t.topic}
                                  </span>
                                  <span
                                    className={`shrink-0 font-mono font-bold tabular-nums ${
                                      topicPct >= 75
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : topicPct >= 50
                                        ? 'text-amber-600 dark:text-amber-300'
                                        : 'text-rose-600 dark:text-rose-400'
                                    }`}
                                  >
                                    {t.correct}/{t.total} ({topicPct}%)
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/90 px-5 py-3.5 dark:border-purple-500/25 dark:bg-[#0a0720]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-purple-500/30 dark:bg-[#141038] dark:text-indigo-100 dark:hover:bg-purple-900/40"
          >
            Close
          </button>

          <button
            type="button"
            onClick={() => onRetakeQuiz(quiz.id)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-[0_6px_18px_rgba(124,58,237,0.4)] hover:from-purple-500 hover:to-indigo-500"
          >
            <Play className="h-3.5 w-3.5 fill-white" aria-hidden="true" />
            <span>Retake Quiz</span>
          </button>
        </div>
      </div>
    </div>
  );
}
