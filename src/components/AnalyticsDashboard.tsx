import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  Flame,
  Play,
  Target,
  TrendingUp,
} from 'lucide-react';
import type { QuizFile, StudyProfileStats } from '../types';
import { aggregateOverallAnalytics } from '../utils/quizLogic';
import { PerformanceTrendChart } from './AnalyticsCharts';

interface AnalyticsDashboardProps {
  quizzes: QuizFile[];
  stats: StudyProfileStats | null;
  onPracticeWeakTopics: () => void;
  onOpenQuiz: (quizId: string) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function AnalyticsDashboard({
  quizzes,
  stats,
  onPracticeWeakTopics,
  onOpenQuiz,
}: AnalyticsDashboardProps) {
  const analytics = useMemo(() => aggregateOverallAnalytics(quizzes), [quizzes]);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pb-24">
      {/* Header */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Performance Dashboard{stats?.userName ? ` · ${stats.userName}` : ''}
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-50">
            My Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Track your quiz accuracy, strong and weak topics, and score progression across all saved quiz files.
          </p>
        </div>

        <button
          type="button"
          onClick={onPracticeWeakTopics}
          className="inline-flex items-center gap-2 self-start rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap"
        >
          <Target className="h-4 w-4" aria-hidden="true" />
          <span>Practice Weak Topics</span>
        </button>
      </div>

      {/* Overall Performance Overview (5 KPIs) */}
      <section
        aria-label="Overall performance overview"
        className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
      >
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-medium">Quizzes Completed</span>
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {analytics.totalQuizzesCompleted}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-medium">Average Score</span>
            <TrendingUp className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {analytics.averageScorePercent}%
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-medium">Overall Accuracy</span>
            <Target className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {analytics.overallAccuracyPercent}%
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-medium">Questions Practiced</span>
            <BookOpen className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {analytics.totalQuestionsPracticed}
          </p>
        </div>

        <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-4 sm:col-span-1 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-medium">Study Streak</span>
            <Flame className="h-4 w-4 text-amber-500" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {stats?.streakDays ?? 1}d
          </p>
        </div>
      </section>

      {/* Strong vs Weak Subjects / Topics (2-Column Grid) */}
      <section className="mb-6 grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Strong Topics (>= 75%) */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                Strong Subjects &amp; Topics
              </h2>
            </div>
            <span className="font-mono text-xs text-emerald-700 dark:text-emerald-400">
              &ge; 75% Accuracy
            </span>
          </div>

          {analytics.strongTopics.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Score 75% or higher on topics to build your mastered strengths list.
            </p>
          ) : (
            <ul className="space-y-3">
              {analytics.strongTopics.map((topic) => (
                <li key={`${topic.subject}-${topic.name}`} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {topic.name}{' '}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        · {topic.subject}
                      </span>
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {topic.accuracyPercent}% ({topic.correct}/{topic.attempted})
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500"
                      style={{ width: `${topic.accuracyPercent}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Weak Topics (< 60%) */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                Weak Subjects &amp; Topics
              </h2>
            </div>
            <span className="font-mono text-xs text-red-600 dark:text-red-400">
              &lt; 60% Accuracy
            </span>
          </div>

          {analytics.weakTopics.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Great job — no weak topics below 60% right now.
            </p>
          ) : (
            <>
              <ul className="space-y-3">
                {analytics.weakTopics.map((topic) => (
                  <li key={`${topic.subject}-${topic.name}`} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {topic.name}{' '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          · {topic.subject}
                        </span>
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-red-600 dark:text-red-400">
                        {topic.accuracyPercent}% ({topic.correct}/{topic.attempted})
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-red-500"
                        style={{ width: `${Math.max(6, topic.accuracyPercent)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>

              <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onPracticeWeakTopics}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Practice Weak Topics Now</span>
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Performance Trend Chart */}
      <section
        aria-label="Score and accuracy trend chart"
        className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="mb-4">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
            Performance Trend Chart
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Score % and Accuracy % progression across your recent completed tests
          </p>
        </div>
        <PerformanceTrendChart points={analytics.trendPoints} />
      </section>

      {/* Recent Quiz History Table */}
      <section
        aria-label="Recent quiz history table"
        className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
            Recent Quiz History
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Completed CBT test attempts sorted from most recent
          </p>
        </div>

        {analytics.recentHistory.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No completed quiz attempts recorded yet. Select any quiz file from the sidebar to begin.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <th className="px-5 py-3 font-medium">Quiz File</th>
                  <th className="px-4 py-3 font-medium">Subject</th>
                  <th className="px-4 py-3 text-right font-medium">Score</th>
                  <th className="px-4 py-3 text-right font-medium">Accuracy</th>
                  <th className="px-4 py-3 text-right font-medium">Time Taken</th>
                  <th className="px-4 py-3 text-right font-medium">Date</th>
                  <th className="px-5 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {analytics.recentHistory.map((row) => (
                  <tr
                    key={row.attemptId}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">
                      {row.quizTitle}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      {row.subject}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {row.correctCount}/{row.totalCount} ({row.scorePercent}%)
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      <span
                        className={
                          row.accuracyPercent >= 75
                            ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                            : row.accuracyPercent < 60
                              ? 'font-semibold text-red-600 dark:text-red-400'
                              : 'text-slate-700 dark:text-slate-300'
                        }
                      >
                        {row.accuracyPercent}%
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatDuration(row.durationSeconds)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatShortDate(row.completedAt)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenQuiz(row.quizId)}
                        className="rounded-md px-2.5 py-1 font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/60 whitespace-nowrap"
                      >
                        Retake
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
