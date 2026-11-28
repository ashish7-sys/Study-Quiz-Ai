import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Globe,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import type { QuizFile } from '../types';

interface MyQuizzesViewProps {
  quizzes: QuizFile[];
  autoShareEnabled: boolean;
  onSelectQuiz: (quizId: string) => void;
  onViewPerformance: (quizId: string) => void;
  onNewSession: () => void;
  onRenameQuiz: (quizId: string, newTitle: string) => Promise<void>;
  onTogglePinQuiz: (quizId: string, pinned: boolean) => Promise<void>;
  onToggleShareQuiz: (quizId: string, isShared: boolean) => Promise<void>;
  onDeleteQuiz: (quizId: string) => Promise<void>;
  onCloneCommunityQuiz: (quizId: string) => Promise<void>;
}

function formatUpdatedLabel(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const diffMin = Math.round((now.getTime() - date.getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function MyQuizzesView({
  quizzes,
  autoShareEnabled,
  onSelectQuiz,
  onViewPerformance,
  onNewSession,
  onRenameQuiz,
  onTogglePinQuiz,
  onToggleShareQuiz,
  onDeleteQuiz,
  onCloneCommunityQuiz,
}: MyQuizzesViewProps) {
  // Automatically select "My Quizzes" tab by default as requested
  const [scopeTab, setScopeTab] = useState<'mine' | 'others'>('mine');
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [cloningId, setCloningId] = useState<string | null>(null);

  // Strictly show AI-generated personal quizzes (Camera, Photos, Screen Study, Orb, AI Chat) — never Weak Bank practice sessions
  const myQuizzes = useMemo(
    () =>
      quizzes.filter(
        (q) =>
          !q.isCommunity &&
          !q.isWeakPractice &&
          q.sourceSummary !== 'Weak Bank Generator' &&
          q.sourceSummary !== 'Weak Bank Practice Session'
      ),
    [quizzes]
  );

  // Deduplicate shared quizzes so no duplicate is ever counted or displayed more than once
  const communityOnly = useMemo(() => {
    const seen = new Set<string>();
    return quizzes.filter((q) => {
      if (!q.isCommunity) return false;
      const key = q.contentFingerprint || q.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [quizzes]);

  const othersQuizzes = useMemo(() => {
    const seen = new Set<string>();
    return quizzes.filter((q) => {
      if (!q.isCommunity && !q.isShared) return false;
      const key = q.contentFingerprint || q.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [quizzes]);

  const activePool = scopeTab === 'mine' ? myQuizzes : communityOnly;

  const subjects = useMemo(() => {
    const set = new Set<string>();
    activePool.forEach((q) => {
      if (q.subject) set.add(q.subject);
    });
    return ['All', ...Array.from(set).sort()];
  }, [activePool]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activePool
      .filter((item) => {
        if (subjectFilter !== 'All' && item.subject !== subjectFilter) return false;
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.subject.toLowerCase().includes(q) ||
          (item.authorName ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [activePool, searchQuery, subjectFilter]);

  const handleCommitRename = async (quizId: string) => {
    const trimmed = draftTitle.trim();
    setEditingId(null);
    if (trimmed) {
      await onRenameQuiz(quizId, trimmed);
    }
  };

  const handleClone = async (quizId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCloningId(quizId);
    try {
      await onCloneCommunityQuiz(quizId);
      setScopeTab('mine');
    } finally {
      setCloningId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-4 pb-28 sm:px-6 lg:px-8 lg:pb-24">
      {/* Page Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Quiz Library
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-indigo-200/75 sm:text-sm">
            Click any quiz file to open the Hindi CBT Exam interface directly.
          </p>
        </div>

        <button
          type="button"
          onClick={onNewSession}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-[0_6px_20px_rgba(124,58,237,0.4)] hover:from-purple-500 hover:to-indigo-500 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>New Study Session</span>
        </button>
      </div>

      {/* TWO PRIMARY SWITCHER BUTTONS BELOW HEADER: "My Quizzes" (auto-selected) & "Others' Quizzes" */}
      <div
        role="tablist"
        aria-label="Quiz library scope"
        className="mb-4 grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-slate-100 p-1.5 dark:border-purple-500/25 dark:bg-[#100c2e]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={scopeTab === 'mine'}
          onClick={() => {
            setScopeTab('mine');
            setSubjectFilter('All');
          }}
          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-all sm:text-sm ${
            scopeTab === 'mine'
              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-[0_4px_16px_rgba(124,58,237,0.45)]'
              : 'text-slate-600 hover:text-slate-900 dark:text-indigo-200/75 dark:hover:text-white'
          }`}
        >
          <User className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>My Quizzes</span>
          <span className="font-mono text-xs tabular-nums opacity-85">({myQuizzes.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={scopeTab === 'others'}
          onClick={() => {
            setScopeTab('others');
            setSubjectFilter('All');
          }}
          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-all sm:text-sm ${
            scopeTab === 'others'
              ? 'bg-gradient-to-r from-cyan-600 to-indigo-600 text-white shadow-[0_4px_16px_rgba(6,182,212,0.4)]'
              : 'text-slate-600 hover:text-slate-900 dark:text-indigo-200/75 dark:hover:text-white'
          }`}
        >
          <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Others&apos; Quizzes</span>
          <span className="font-mono text-xs tabular-nums opacity-85">
            ({communityOnly.length})
          </span>
        </button>
      </div>

      {/* Community Sharing Info Strip */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/70 px-3.5 py-2.5 text-xs text-slate-600 dark:border-purple-500/20 dark:bg-[#141038]/75 dark:text-indigo-200/80">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 shrink-0 text-cyan-500" aria-hidden="true" />
          <span>
              {scopeTab === 'mine'
              ? autoShareEnabled
                ? 'Every AI-generated quiz (Camera, Photos, Screen Study, Orb & AI Chat) appears once here and is shared once to Others\' Quizzes — retaking a quiz never creates duplicates.'
                : 'Auto-sharing is OFF: Your AI-generated quizzes stay private unless you share them.'
              : `Explore unique quizzes shared once by learners during study sessions (${othersQuizzes.length} shared).`}
          </span>
        </div>
      </div>

      {/* Search & Subject Filters */}
      <div className="mb-5 space-y-2.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <label htmlFor="my-quizzes-search" className="sr-only">
            Search quizzes
          </label>
          <input
            id="my-quizzes-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              scopeTab === 'mine'
                ? 'Search your quiz files or subjects...'
                : 'Search others\' quizzes by topic, subject, or creator...'
            }
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-purple-500 focus:outline-none dark:border-purple-500/25 dark:bg-[#120e34] dark:text-white dark:placeholder:text-indigo-300/50"
          />
        </div>

        {subjects.length > 2 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {subjects.map((subj) => (
              <button
                key={subj}
                type="button"
                onClick={() => setSubjectFilter(subj)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  subjectFilter === subj
                    ? 'bg-purple-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-purple-400 dark:border-purple-500/25 dark:bg-[#141038] dark:text-indigo-200/80 dark:hover:text-white'
                }`}
              >
                {subj}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Quiz Cards Grid */}
      {filtered.length === 0 ? (
        <div className="glass-card rounded-3xl px-6 py-12 text-center">
          <BookOpen className="mx-auto h-8 w-8 text-purple-400" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
            {scopeTab === 'mine' ? 'No matching quizzes in My Quizzes' : 'No community quizzes found'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-indigo-200/70">
            {scopeTab === 'mine'
              ? 'Start a study session or tap the central + AI Question Finder to generate a Hindi quiz.'
              : 'Try clearing your search filter to see all shared student quizzes.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filtered.map((quiz) => {
            const isEditing = editingId === quiz.id;
            const isDeleting = confirmDeleteId === quiz.id;

            return (
              <article
                key={quiz.id}
                className="glass-card group flex flex-col justify-between rounded-2xl p-4 transition-all hover:border-purple-400/60"
              >
                <div>
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleCommitRename(quiz.id);
                      }}
                      className="mb-2 flex items-center gap-2 rounded-xl border border-purple-500 bg-white px-3 py-1.5 dark:bg-[#0b0822]"
                    >
                      <input
                        type="text"
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        autoFocus
                        aria-label="Edit quiz file name"
                        className="w-full bg-transparent text-sm font-semibold text-slate-900 focus:outline-none dark:text-white"
                      />
                      <button
                        type="submit"
                        aria-label="Save quiz name"
                        className="rounded-lg bg-purple-600 p-1.5 text-white hover:bg-purple-500"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-start gap-2">
                        {(quiz.attemptHistory.length > 0 || quiz.bestScorePercent !== null) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onViewPerformance(quiz.id);
                            }}
                            aria-label={`View past performance for ${quiz.title}`}
                            title="Attempted · Click to view past performance"
                            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 ring-1 ring-emerald-500/40 transition-transform hover:scale-110 hover:bg-emerald-500/25 dark:bg-emerald-500/20 dark:text-emerald-400"
                          >
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectQuiz(quiz.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            {quiz.pinned && (
                              <Pin className="h-3.5 w-3.5 shrink-0 text-purple-400" aria-hidden="true" />
                            )}
                            <h2 className="truncate font-display text-base font-bold text-slate-900 group-hover:text-purple-600 dark:text-white dark:group-hover:text-purple-300">
                              {quiz.title}
                            </h2>
                          </div>
                          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-indigo-200/75">
                            <span>{quiz.subject}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {quiz.questions.length} Qs
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{formatUpdatedLabel(quiz.updatedAt)}</span>
                          </p>
                        </button>
                      </div>

                      {quiz.attemptHistory.length > 0 || quiz.bestScorePercent !== null ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onViewPerformance(quiz.id);
                          }}
                          title="View past performance"
                          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-white transition hover:bg-emerald-500"
                        >
                          <Check className="h-3.5 w-3.5 stroke-[2.75]" aria-hidden="true" />
                          <span>{quiz.bestScorePercent ?? 0}%</span>
                        </button>
                      ) : (
                        <span className="shrink-0 rounded-full bg-blue-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                          New
                        </span>
                      )}
                    </div>
                  )}

                  {/* Creator / Source info */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-indigo-200/70">
                    {scopeTab === 'others' ? (
                      <>
                        <span className="font-medium text-cyan-600 dark:text-cyan-300">
                          Created by {quiz.authorName || 'Student'}
                        </span>
                        {quiz.sourceSummary && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{quiz.sourceSummary}</span>
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        <span>{quiz.sourceSummary || 'Saved Quiz File'}</span>
                        <span aria-hidden="true">·</span>
                        <span className={quiz.isShared ? 'text-cyan-600 dark:text-cyan-300' : ''}>
                          {quiz.isShared ? 'Shared with Others' : 'Private'}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Card Footer Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3 dark:border-purple-500/20">
                  {scopeTab === 'mine' ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void onTogglePinQuiz(quiz.id, !quiz.pinned)}
                        aria-label={quiz.pinned ? 'Unpin quiz' : 'Pin quiz'}
                        title={quiz.pinned ? 'Unpin' : 'Pin'}
                        className={`rounded-lg p-2 text-xs hover:bg-slate-100 dark:hover:bg-purple-900/40 ${
                          quiz.pinned
                            ? 'text-purple-600 dark:text-purple-300'
                            : 'text-slate-500 dark:text-indigo-200/70'
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(quiz.id);
                          setDraftTitle(quiz.title);
                        }}
                        aria-label={`Rename ${quiz.title}`}
                        title="Rename"
                        className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-indigo-200/70 dark:hover:bg-purple-900/40 dark:hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onToggleShareQuiz(quiz.id, !quiz.isShared)}
                        aria-label={quiz.isShared ? 'Make quiz private' : 'Share to Others Quizzes'}
                        title={quiz.isShared ? 'Visible in Others\' Quizzes' : 'Share with Others'}
                        className={`rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-purple-900/40 ${
                          quiz.isShared
                            ? 'text-cyan-600 dark:text-cyan-300'
                            : 'text-slate-500 dark:text-indigo-200/70'
                        }`}
                      >
                        <Globe className="h-3.5 w-3.5" />
                      </button>

                      {isDeleting ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void onDeleteQuiz(quiz.id);
                            }}
                            className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-100 dark:text-indigo-200"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(quiz.id)}
                          aria-label={`Delete ${quiz.title}`}
                          title="Delete"
                          className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-indigo-200/70 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={cloningId === quiz.id}
                      onClick={(e) => void handleClone(quiz.id, e)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-purple-400 hover:text-purple-600 disabled:opacity-50 dark:border-purple-500/30 dark:text-indigo-200 dark:hover:border-cyan-400 dark:hover:text-cyan-300"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{cloningId === quiz.id ? 'Saving...' : 'Save to My Quizzes'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onSelectQuiz(quiz.id)}
                    className="inline-flex items-center gap-1 rounded-xl bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-500 whitespace-nowrap"
                  >
                    <span>Start CBT Quiz</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
