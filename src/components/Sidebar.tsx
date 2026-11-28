import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Bookmark,
  Check,
  CheckCircle2,
  Database,
  FileText,
  Home,
  Layers,
  Moon,
  Pencil,
  Pin,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { QuizFile, StudyProfileStats, WorkspaceTab } from '../types';
import { groupQuizzesByDate } from '../utils/quizLogic';
import { StudyQuizLogoMark } from './MascotAndIcons';

interface SidebarProps {
  quizzes: QuizFile[];
  activeQuizId: string | null;
  activeTab: WorkspaceTab;
  stats: StudyProfileStats | null;
  isDark: boolean;
  isOpenMobile: boolean;
  isCapturingLive: boolean;
  onCloseMobile: () => void;
  onGoHome: () => void;
  onNewSession: () => void;
  onSelectQuiz: (quizId: string) => void;
  onViewPerformance: (quizId: string) => void;
  onOpenMyQuizzes: () => void;
  onOpenAnalytics: () => void;
  onOpenWeakBank: () => void;
  onOpenFlashcards: () => void;
  onOpenSettings: () => void;
  onRenameQuiz: (quizId: string, newTitle: string) => Promise<void>;
  onTogglePinQuiz: (quizId: string, pinned: boolean) => Promise<void>;
  onDeleteQuiz: (quizId: string) => Promise<void>;
  onToggleTheme: () => void;
  onOpenAdminVault: () => void;
}

function formatShortUpdated(iso: string): string {
  const date = new Date(iso);
  const diffMin = Math.round((Date.now() - date.getTime()) / 60000);
  if (diffMin < 1) return 'now';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function Sidebar({
  quizzes,
  activeQuizId,
  activeTab,
  stats,
  isDark,
  isOpenMobile,
  isCapturingLive,
  onCloseMobile,
  onGoHome,
  onNewSession,
  onSelectQuiz,
  onViewPerformance,
  onOpenMyQuizzes,
  onOpenAnalytics,
  onOpenWeakBank,
  onOpenFlashcards,
  onOpenSettings,
  onRenameQuiz,
  onTogglePinQuiz,
  onDeleteQuiz,
  onToggleTheme,
  onOpenAdminVault,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // User's own saved quiz files in the history sidebar
  const myQuizzes = useMemo(() => quizzes.filter((q) => !q.isCommunity), [quizzes]);

  const subjects = useMemo(() => {
    const unique = new Set<string>();
    myQuizzes.forEach((q) => {
      if (q.subject) unique.add(q.subject);
    });
    return ['All', ...Array.from(unique).sort()];
  }, [myQuizzes]);

  const filteredQuizzes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return myQuizzes.filter((quiz) => {
      if (subjectFilter !== 'All' && quiz.subject !== subjectFilter) return false;
      if (!query) return true;
      return (
        quiz.title.toLowerCase().includes(query) ||
        quiz.subject.toLowerCase().includes(query) ||
        quiz.questions.some((item) => item.question.toLowerCase().includes(query))
      );
    });
  }, [myQuizzes, searchQuery, subjectFilter]);

  const groupedSections = useMemo(() => groupQuizzesByDate(filteredQuizzes), [filteredQuizzes]);

  const startRename = (quiz: QuizFile, e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmDeleteId(null);
    setEditingId(quiz.id);
    setDraftTitle(quiz.title);
  };

  const commitRename = async (quizId: string) => {
    const trimmed = draftTitle.trim();
    setEditingId(null);
    if (trimmed) {
      await onRenameQuiz(quizId, trimmed);
    }
  };

  const sidebarContent = (
    <aside
      aria-label="Quiz Files History"
      className="flex h-full w-[276px] shrink-0 flex-col border-r border-slate-200 bg-slate-50/95 text-slate-900 dark:border-purple-500/20 dark:bg-[#0b0822] dark:text-slate-100"
    >
      {/* Top Brand + New Study Session */}
      <div className="flex flex-col gap-3 px-4 pt-4 pb-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onGoHome();
              onCloseMobile();
            }}
            className="flex items-center gap-2 text-left"
          >
            <StudyQuizLogoMark className="h-8 w-8 shrink-0" />
            <div className="leading-tight">
              <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                StudyQuiz{' '}
                <span className="bg-gradient-to-r from-fuchsia-400 to-cyan-400 bg-clip-text text-transparent">
                  AI
                </span>
              </span>
              <p className="text-[10px] leading-snug font-medium text-slate-500 dark:text-indigo-200/70">
                Study Smart · Score High
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close quiz history sidebar"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 lg:hidden dark:text-indigo-200/75 dark:hover:bg-purple-900/40 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onNewSession();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_6px_20px_rgba(124,58,237,0.4)] transition-all hover:from-purple-500 hover:to-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-500 whitespace-nowrap"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>New Study Session</span>
        </button>

        {/* Search & Subject Filter */}
        <div className="space-y-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <label htmlFor="sidebar-quiz-search" className="sr-only">
              Search quiz files
            </label>
            <input
              id="sidebar-quiz-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search quiz files..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-purple-500 focus:outline-none dark:border-purple-500/25 dark:bg-[#130f35] dark:text-white dark:placeholder:text-indigo-300/50"
            />
          </div>

          {subjects.length > 2 && (
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {subjects.map((subject) => (
                <button
                  key={subject}
                  type="button"
                  onClick={() => setSubjectFilter(subject)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    subjectFilter === subject
                      ? 'bg-purple-600 text-white'
                      : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-indigo-200/75 dark:hover:bg-purple-900/40 dark:hover:text-white'
                  }`}
                >
                  {subject}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Dedicated Navigation Shortcuts */}
      <div className="space-y-0.5 px-3 pb-2.5">
        <button
          type="button"
          onClick={() => {
            onGoHome();
            onCloseMobile();
          }}
          className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors ${
            activeTab === 'home'
              ? 'bg-purple-50 text-purple-700 dark:bg-purple-600/25 dark:text-purple-200'
              : 'text-slate-700 hover:bg-slate-200/60 dark:text-indigo-100/80 dark:hover:bg-purple-900/30'
          }`}
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            <Home className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Home Dashboard</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenMyQuizzes();
            onCloseMobile();
          }}
          className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors ${
            activeTab === 'quizzes'
              ? 'bg-purple-50 text-purple-700 dark:bg-purple-600/25 dark:text-purple-200'
              : 'text-slate-700 hover:bg-slate-200/60 dark:text-indigo-100/80 dark:hover:bg-purple-900/30'
          }`}
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>My &amp; Others&apos; Quizzes</span>
          </span>
          <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-indigo-300/70">
            {quizzes.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenAnalytics();
            onCloseMobile();
          }}
          className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors ${
            activeTab === 'analytics'
              ? 'bg-purple-50 text-purple-700 dark:bg-purple-600/25 dark:text-purple-200'
              : 'text-slate-700 hover:bg-slate-200/60 dark:text-indigo-100/80 dark:hover:bg-purple-900/30'
          }`}
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            <BarChart3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>My Analytics</span>
          </span>
          <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-indigo-300/70">
            Dashboard
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenWeakBank();
            onCloseMobile();
          }}
          className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors ${
            activeTab === 'weak'
              ? 'bg-purple-50 text-purple-700 dark:bg-purple-600/25 dark:text-purple-200'
              : 'text-slate-700 hover:bg-slate-200/60 dark:text-indigo-100/80 dark:hover:bg-purple-900/30'
          }`}
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            <Bookmark className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Weak &amp; Saved Bank</span>
          </span>
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-indigo-300/70">
            {stats?.weakQuestionsCount ?? 0}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenFlashcards();
            onCloseMobile();
          }}
          className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors ${
            activeTab === 'flashcards'
              ? 'bg-purple-50 text-purple-700 dark:bg-purple-600/25 dark:text-purple-200'
              : 'text-slate-700 hover:bg-slate-200/60 dark:text-indigo-100/80 dark:hover:bg-purple-900/30'
          }`}
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Flashcards</span>
          </span>
        </button>
      </div>

      <div className="mx-4 border-t border-slate-200/80 dark:border-purple-500/20" />

      {/* Quiz Files History List */}
      <nav aria-label="Saved Quiz Files" className="flex-1 overflow-y-auto px-3 py-3">
        {groupedSections.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-xs font-medium text-slate-600 dark:text-indigo-200">
              {searchQuery ? 'No matching quiz files' : 'No quiz files yet'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-indigo-300/65">
              {searchQuery
                ? 'Try a different topic or clear your search.'
                : 'Start a study session to build your first quiz file.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedSections.map((section) => (
              <div key={section.label}>
                <p className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 dark:text-indigo-300/60">
                  {section.label}
                </p>
                <ul className="space-y-1">
                  {section.items.map((quiz) => {
                    const isActive =
                      activeQuizId === quiz.id &&
                      (activeTab === 'quiz' || activeTab === 'capture' || activeTab === 'flashcards');
                    const isEditing = editingId === quiz.id;
                    const isConfirmingDelete = confirmDeleteId === quiz.id;

                    return (
                      <li key={quiz.id} className="group relative">
                        {isEditing ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void commitRename(quiz.id);
                            }}
                            className="flex items-center gap-1 rounded-xl border border-purple-500 bg-white px-2.5 py-1.5 dark:bg-[#130f35]"
                          >
                            <input
                              type="text"
                              value={draftTitle}
                              onChange={(e) => setDraftTitle(e.target.value)}
                              aria-label={`Rename quiz ${quiz.title}`}
                              autoFocus
                              className="w-full bg-transparent text-xs font-medium text-slate-900 focus:outline-none dark:text-white"
                            />
                            <button
                              type="submit"
                              aria-label="Save quiz title"
                              className="rounded-lg p-1 text-purple-600 hover:bg-purple-50 dark:text-purple-300 dark:hover:bg-purple-900/50"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          </form>
                        ) : isConfirmingDelete ? (
                          <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-50 px-2.5 py-2 text-[11px] dark:bg-rose-950/50">
                            <span className="truncate font-medium text-rose-700 dark:text-rose-200">
                              Delete quiz?
                            </span>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  void onDeleteQuiz(quiz.id);
                                }}
                                className="rounded-md bg-rose-600 px-2 py-0.5 font-semibold text-white hover:bg-rose-500"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-md px-1.5 py-0.5 text-slate-600 dark:text-indigo-200"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div
                            className={`flex items-start justify-between gap-1 rounded-xl transition-colors ${
                              isActive
                                ? 'bg-purple-100/80 text-slate-950 dark:bg-purple-600/30 dark:text-white'
                                : 'text-slate-700 hover:bg-slate-200/50 dark:text-indigo-100/85 dark:hover:bg-purple-900/30'
                            }`}
                          >
                            {(quiz.attemptHistory.length > 0 || quiz.bestScorePercent !== null) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onViewPerformance(quiz.id);
                                  onCloseMobile();
                                }}
                                aria-label={`View past performance for ${quiz.title}`}
                                title="Attempted · Click to view past performance"
                                className="mt-2 ml-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 transition-transform hover:scale-110 hover:bg-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-400"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                onSelectQuiz(quiz.id);
                                onCloseMobile();
                              }}
                              className="min-w-0 flex-1 rounded-xl px-2.5 py-2 text-left focus-visible:outline-2 focus-visible:outline-purple-500"
                            >
                              <div className="flex items-center gap-1.5">
                                {isActive && isCapturingLive && (
                                  <span
                                    aria-label="Live capture active"
                                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400"
                                  />
                                )}
                                <p className="truncate text-xs font-medium leading-snug">
                                  {quiz.title}
                                </p>
                              </div>
                              <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-500 dark:text-indigo-300/65">
                                <span className="truncate">{quiz.subject}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums whitespace-nowrap">
                                  {quiz.questions.length} Qs
                                </span>
                                {quiz.bestScorePercent !== null && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                      {quiz.bestScorePercent}%
                                    </span>
                                  </>
                                )}
                                <span aria-hidden="true">·</span>
                                <span className="whitespace-nowrap">
                                  {formatShortUpdated(quiz.updatedAt)}
                                </span>
                              </p>
                            </button>

                            {/* Quick Hover/Focus Actions */}
                            <div className="flex shrink-0 items-center pr-1 pt-1.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void onTogglePinQuiz(quiz.id, !quiz.pinned);
                                }}
                                aria-label={
                                  quiz.pinned ? `Unpin '${quiz.title}'` : `Pin '${quiz.title}'`
                                }
                                title={quiz.pinned ? 'Unpin' : 'Pin'}
                                className={`rounded p-1 hover:bg-slate-300/60 dark:hover:bg-purple-800/60 ${
                                  quiz.pinned
                                    ? 'text-purple-600 dark:text-purple-300'
                                    : 'text-slate-500 dark:text-indigo-300/70'
                                }`}
                              >
                                <Pin className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => startRename(quiz, e)}
                                aria-label={`Rename '${quiz.title}'`}
                                title="Rename"
                                className="rounded p-1 text-slate-500 hover:bg-slate-300/60 hover:text-slate-900 dark:text-indigo-300/70 dark:hover:bg-purple-800/60 dark:hover:text-white"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeleteId(quiz.id);
                                }}
                                aria-label={`Delete '${quiz.title}'`}
                                title="Delete"
                                className="rounded p-1 text-slate-500 hover:bg-rose-100 hover:text-rose-600 dark:text-indigo-300/70 dark:hover:bg-rose-950 dark:hover:text-rose-300"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </nav>

      {/* Bottom Student Progress & Backend Controls */}
      <div className="border-t border-slate-200 px-4 py-3 dark:border-purple-500/20">
        {stats && (
          <div className="mb-3 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-indigo-200/75">
            <span className="truncate font-semibold text-slate-900 dark:text-white">
              {stats.userName ? stats.userName : `${stats.streakDays}d streak`}
            </span>
            <span className="shrink-0 font-mono tabular-nums">
              {stats.streakDays}d · {stats.totalQuestions} Qs
            </span>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onOpenAdminVault();
              onCloseMobile();
            }}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap dark:border-purple-500/25 dark:bg-[#130f35] dark:text-indigo-100 dark:hover:bg-purple-900/40"
          >
            <Database className="h-3.5 w-3.5 shrink-0 text-purple-400" aria-hidden="true" />
            <span>Backend Vault</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              onCloseMobile();
            }}
            aria-label="Open Settings"
            title="Settings"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 dark:border-purple-500/25 dark:bg-[#130f35] dark:text-indigo-100 dark:hover:bg-purple-900/40"
          >
            <Settings className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Light mode' : 'Dark mode'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 dark:border-purple-500/25 dark:bg-[#130f35] dark:text-indigo-100 dark:hover:bg-purple-900/40"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden h-full lg:block">{sidebarContent}</div>

      {isOpenMobile && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
