import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Play,
  TrendingDown,
  XCircle,
} from 'lucide-react';
import type { QuizFile, QuizQuestion } from '../types';
import { formatMathAndChemistry } from '../utils/mathChemistryFormat';

interface WeakBankItem {
  quizId: string;
  quizTitle: string;
  subject: string;
  chapterName: string;
  question: QuizQuestion;
  reasons: string[];
  wrongCount: number;
  skippedCount: number;
  attempts: number;
}

interface WeakChapterGroup {
  chapterKey: string;
  chapterTitle: string;
  quizId: string;
  subject: string;
  topics: string[];
  accuracyPercent: number;
  totalQuestionsInChapter: number;
  weakItems: WeakBankItem[];
  incorrectCount: number;
  skippedCount: number;
}

interface WeakSubjectGroup {
  subject: string;
  accuracyPercent: number;
  totalAttemptedQuestions: number;
  totalWeakQuestions: number;
  incorrectCount: number;
  skippedCount: number;
  chapters: WeakChapterGroup[];
  severity: 'critical' | 'moderate' | 'review';
}

interface WeakBankViewProps {
  quizzes: QuizFile[];
  onToggleBookmark: (questionId: string, bookmarked: boolean) => Promise<void>;
  onMarkPracticeAnswer: (questionId: string, answeredCorrect: boolean) => Promise<void>;
  onOpenQuiz: (quizId: string) => void;
  onGenerateWeakPracticeQuiz: (questionIds: string[]) => Promise<void>;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export function WeakBankView({
  quizzes,
  onToggleBookmark,
  onMarkPracticeAnswer,
  onOpenQuiz,
  onGenerateWeakPracticeQuiz,
}: WeakBankViewProps) {
  const [filterKind, setFilterKind] = useState<
    'all' | 'incorrect' | 'skipped' | 'difficult' | 'bookmarked'
  >('all');
  const [selectedMap, setSelectedMap] = useState<Record<string, number>>({});
  const [deselectedIds, setDeselectedIds] = useState<Set<string>>(() => new Set());
  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>({});
  const [expandedChapters, setExpandedChapters] = useState<Record<string, boolean>>({});
  const [generatingScope, setGeneratingScope] = useState<string | null>(null);
  const [justMasteredIds, setJustMasteredIds] = useState<Set<string>>(() => new Set());

  // Build performance-driven hierarchy: Weak Subjects -> Weak Chapters -> Weak Questions
  const { subjectGroups, allFilteredItems, totalWeakChapters } = useMemo(() => {
    // 1. Track real subject-level and chapter-level performance across all questions in user's quizzes
    const subjectStats = new Map<
      string,
      { totalAttempts: number; totalWrong: number; totalSkipped: number }
    >();
    const chapterStats = new Map<
      string,
      {
        quizId: string;
        chapterTitle: string;
        subject: string;
        totalQuestions: number;
        totalAttempts: number;
        totalWrong: number;
        totalSkipped: number;
        topics: Set<string>;
      }
    >();

    const weakItemsBySubject = new Map<string, Map<string, WeakBankItem[]>>();
    const allFiltered: WeakBankItem[] = [];

    const seenQuestionIds = new Set<string>();

    for (const quiz of quizzes) {
      if (quiz.isCommunity || quiz.isWeakPractice || quiz.sourceSummary === 'Weak Bank Generator') {
        continue;
      }
      const subject = (quiz.subject || 'General').trim();
      const chapterKey = `${subject}::${quiz.id}`;
      const chapterTitle = quiz.title.trim() || 'Untitled Chapter';

      const sStat = subjectStats.get(subject) ?? {
        totalAttempts: 0,
        totalWrong: 0,
        totalSkipped: 0,
      };
      const cStat = chapterStats.get(chapterKey) ?? {
        quizId: quiz.id,
        chapterTitle,
        subject,
        totalQuestions: quiz.questions.length,
        totalAttempts: 0,
        totalWrong: 0,
        totalSkipped: 0,
        topics: new Set<string>(),
      };

      for (const question of quiz.questions) {
        if (seenQuestionIds.has(question.id)) continue;
        seenQuestionIds.add(question.id);

        const attempts = question.attempts ?? 0;
        const wrongCount = question.wrongCount ?? 0;
        const skippedCount = question.skippedCount ?? 0;

        sStat.totalAttempts += attempts;
        sStat.totalWrong += wrongCount;
        sStat.totalSkipped += skippedCount;

        cStat.totalAttempts += attempts;
        cStat.totalWrong += wrongCount;
        cStat.totalSkipped += skippedCount;
        if (question.conceptTag) cStat.topics.add(question.conceptTag);

        // Once the student solves a weak question correctly (lastAnsweredCorrect === true),
        // it is mastered and automatically cleared from Weak Bank!
        const isJustMastered = justMasteredIds.has(question.id);
        const isIncorrect = question.lastAnsweredCorrect === false;
        const isSkipped = skippedCount > 0 && question.lastAnsweredCorrect !== true;
        const isDifficult = wrongCount >= 2 && question.lastAnsweredCorrect !== true;
        const isSaved = question.bookmarked;

        const reasons: string[] = [];
        if (isJustMastered) {
          reasons.push('Mastered · Clearing...');
        } else {
          if (isIncorrect) reasons.push(`Incorrect ${Math.max(1, wrongCount)}x`);
          if (isSkipped) reasons.push(`Skipped ${skippedCount}x`);
          if (isDifficult) reasons.push('Difficult');
          if (isSaved) reasons.push('Saved');
        }

        if (filterKind === 'incorrect' && !isIncorrect && !isJustMastered) continue;
        if (filterKind === 'skipped' && !isSkipped && !isJustMastered) continue;
        if (filterKind === 'difficult' && !isDifficult && !isJustMastered) continue;
        if (filterKind === 'bookmarked' && !isSaved) continue;
        if (filterKind === 'all' && !isIncorrect && !isSkipped && !isDifficult && !isJustMastered) {
          continue;
        }

        const item: WeakBankItem = {
          quizId: quiz.id,
          quizTitle: chapterTitle,
          subject,
          chapterName: question.conceptTag || chapterTitle,
          question,
          reasons,
          wrongCount,
          skippedCount,
          attempts,
        };

        allFiltered.push(item);

        let chapterMap = weakItemsBySubject.get(subject);
        if (!chapterMap) {
          chapterMap = new Map<string, WeakBankItem[]>();
          weakItemsBySubject.set(subject, chapterMap);
        }
        const list = chapterMap.get(chapterKey) ?? [];
        list.push(item);
        chapterMap.set(chapterKey, list);
      }

      subjectStats.set(subject, sStat);
      chapterStats.set(chapterKey, cStat);
    }

    const groups: WeakSubjectGroup[] = [];
    let chapterCounter = 0;

    for (const [subject, chapterMap] of weakItemsBySubject.entries()) {
      const sStat = subjectStats.get(subject) ?? {
        totalAttempts: 0,
        totalWrong: 0,
        totalSkipped: 0,
      };
      const totalTried = Math.max(sStat.totalAttempts, sStat.totalWrong);
      const subjectAccuracy =
        totalTried > 0
          ? Math.max(0, Math.round(((totalTried - sStat.totalWrong) / totalTried) * 100))
          : 0;

      const chapters: WeakChapterGroup[] = [];
      let subjWeakCount = 0;
      let subjIncorrect = 0;
      let subjSkipped = 0;

      for (const [chapterKey, weakItems] of chapterMap.entries()) {
        const cStat = chapterStats.get(chapterKey);
        const cTried = Math.max(cStat?.totalAttempts ?? 0, cStat?.totalWrong ?? 0);
        const chapterAccuracy =
          cTried > 0
            ? Math.max(0, Math.round(((cTried - (cStat?.totalWrong ?? 0)) / cTried) * 100))
            : 0;

        // Sort weakest questions first inside chapter (highest wrong + skipped)
        const sortedItems = [...weakItems].sort(
          (a, b) =>
            b.wrongCount * 2 + b.skippedCount - (a.wrongCount * 2 + a.skippedCount)
        );

        const chIncorrect = sortedItems.filter(
          (i) => i.wrongCount > 0 || i.question.lastAnsweredCorrect === false
        ).length;
        const chSkipped = sortedItems.filter((i) => i.skippedCount > 0).length;

        subjWeakCount += sortedItems.length;
        subjIncorrect += chIncorrect;
        subjSkipped += chSkipped;
        chapterCounter += 1;

        chapters.push({
          chapterKey,
          chapterTitle: cStat?.chapterTitle ?? sortedItems[0].quizTitle,
          quizId: cStat?.quizId ?? sortedItems[0].quizId,
          subject,
          topics: Array.from(cStat?.topics ?? []),
          accuracyPercent: chapterAccuracy,
          totalQuestionsInChapter: cStat?.totalQuestions ?? sortedItems.length,
          weakItems: sortedItems,
          incorrectCount: chIncorrect,
          skippedCount: chSkipped,
        });
      }

      // Sort weakest chapters first (lowest accuracy, then most weak questions)
      chapters.sort(
        (a, b) => a.accuracyPercent - b.accuracyPercent || b.weakItems.length - a.weakItems.length
      );

      const severity: 'critical' | 'moderate' | 'review' =
        subjectAccuracy < 60 && subjIncorrect > 0
          ? 'critical'
          : subjectAccuracy < 80 && subjIncorrect > 0
            ? 'moderate'
            : 'review';

      groups.push({
        subject,
        accuracyPercent: subjectAccuracy,
        totalAttemptedQuestions: sStat.totalAttempts,
        totalWeakQuestions: subjWeakCount,
        incorrectCount: subjIncorrect,
        skippedCount: subjSkipped,
        chapters,
        severity,
      });
    }

    // Sort weakest subjects first based on performance analysis
    groups.sort(
      (a, b) =>
        a.accuracyPercent - b.accuracyPercent ||
        b.incorrectCount - a.incorrectCount ||
        b.totalWeakQuestions - a.totalWeakQuestions
    );

    return {
      subjectGroups: groups,
      allFilteredItems: allFiltered,
      totalWeakChapters: chapterCounter,
    };
  }, [quizzes, filterKind, justMasteredIds]);

  const selectedIdsForQuiz = useMemo(
    () => allFilteredItems.map((i) => i.question.id).filter((id) => !deselectedIds.has(id)),
    [allFilteredItems, deselectedIds]
  );

  const isSubjectExpanded = (subject: string, idx: number) =>
    expandedSubjects[subject] !== undefined ? expandedSubjects[subject] : idx === 0;

  const isChapterExpanded = (chapterKey: string, subjectIdx: number, chapterIdx: number) =>
    expandedChapters[chapterKey] !== undefined
      ? expandedChapters[chapterKey]
      : subjectIdx === 0 && chapterIdx === 0;

  const toggleSubject = (subject: string, idx: number) => {
    setExpandedSubjects((prev) => ({
      ...prev,
      [subject]: !isSubjectExpanded(subject, idx),
    }));
  };

  const toggleChapter = (chapterKey: string, subjectIdx: number, chapterIdx: number) => {
    setExpandedChapters((prev) => ({
      ...prev,
      [chapterKey]: !isChapterExpanded(chapterKey, subjectIdx, chapterIdx),
    }));
  };

  const toggleSelectForQuiz = (id: string) => {
    setDeselectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleQuickCheck = async (item: WeakBankItem, optionIdx: number) => {
    if (selectedMap[item.question.id] !== undefined) return;
    setSelectedMap((prev) => ({ ...prev, [item.question.id]: optionIdx }));
    const correct = optionIdx === item.question.correctIndex;
    if (correct) {
      setJustMasteredIds((prev) => new Set(prev).add(item.question.id));
    }
    await onMarkPracticeAnswer(item.question.id, correct);
    if (correct) {
      window.setTimeout(() => {
        setJustMasteredIds((prev) => {
          const next = new Set(prev);
          next.delete(item.question.id);
          return next;
        });
        setSelectedMap((prev) => {
          const next = { ...prev };
          delete next[item.question.id];
          return next;
        });
      }, 1200);
    }
  };

  const handleLaunchPractice = async (scopeKey: string, questionIds: string[]) => {
    if (questionIds.length === 0) return;
    setGeneratingScope(scopeKey);
    try {
      await onGenerateWeakPracticeQuiz(questionIds);
    } finally {
      setGeneratingScope(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pt-4 pb-28 sm:px-6 lg:px-8 lg:pb-24">
      {/* Header */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Weak Bank
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-indigo-200/75 sm:text-sm">
            Organized automatically from your CBT performance analysis: Weak Subjects → Weak Chapters → Weak Questions.
          </p>
        </div>

        <button
          type="button"
          disabled={selectedIdsForQuiz.length === 0 || generatingScope !== null}
          onClick={() => void handleLaunchPractice('all', selectedIdsForQuiz)}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 self-start rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-[0_6px_20px_rgba(124,58,237,0.4)] hover:from-purple-500 hover:to-indigo-500 disabled:opacity-45 whitespace-nowrap"
        >
          <Play className="h-3.5 w-3.5 fill-white" aria-hidden="true" />
          <span>
            {generatingScope === 'all'
              ? 'Generating Quiz...'
              : `Practice Weak Questions (${selectedIdsForQuiz.length})`}
          </span>
        </button>
      </div>

      {/* Hierarchy Performance Summary Strip */}
      <div className="mb-5 grid grid-cols-3 gap-2.5 sm:gap-3">
        <div className="glass-card rounded-2xl p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-indigo-200/75">
            Weak Subjects
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-rose-500 dark:text-rose-400">
            {subjectGroups.length}
          </p>
        </div>
        <div className="glass-card rounded-2xl p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-indigo-200/75">
            Weak Chapters
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-500 dark:text-amber-400">
            {totalWeakChapters}
          </p>
        </div>
        <div className="glass-card rounded-2xl p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-indigo-200/75">
            Weak Questions
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-purple-600 dark:text-purple-300">
            {allFilteredItems.length}
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="mb-5 flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'all', label: 'All Weak' },
            { id: 'incorrect', label: 'Incorrect' },
            { id: 'skipped', label: 'Skipped' },
            { id: 'difficult', label: 'Difficult' },
            { id: 'bookmarked', label: 'Saved' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterKind(tab.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              filterKind === tab.id
                ? 'bg-purple-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:border-purple-400 dark:border-purple-500/25 dark:bg-[#130f35] dark:text-indigo-200/80 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Hierarchical Tree: Weak Subjects -> Weak Chapters -> Weak Questions */}
      {subjectGroups.length === 0 ? (
        <div className="glass-card rounded-3xl border-dashed px-6 py-14 text-center">
          <TrendingDown
            className="mx-auto h-9 w-9 text-purple-400/80"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-white">
            No weak subjects or chapters detected yet
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-indigo-200/70">
            Capture study material and attempt CBT quizzes. Based on your real performance analysis, your weak subjects, weak chapters inside them, and missed/skipped Hindi questions will automatically appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {subjectGroups.map((subjectGroup, subjectIdx) => {
            const openSubject = isSubjectExpanded(subjectGroup.subject, subjectIdx);
            const subjectQuestionIds = subjectGroup.chapters.flatMap((c) =>
              c.weakItems.map((i) => i.question.id)
            );
            const severityBadge =
              subjectGroup.severity === 'critical'
                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30'
                : subjectGroup.severity === 'moderate'
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
                  : 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border-purple-500/30';
            const severityLabel =
              subjectGroup.severity === 'critical'
                ? 'Needs Focus'
                : subjectGroup.severity === 'moderate'
                  ? 'Improving'
                  : 'Saved Review';

            return (
              <section
                key={subjectGroup.subject}
                aria-label={`Weak subject ${subjectGroup.subject}`}
                className="glass-card overflow-hidden rounded-3xl"
              >
                {/* LEVEL 1: WEAK SUBJECT HEADER */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                  <button
                    type="button"
                    onClick={() => toggleSubject(subjectGroup.subject, subjectIdx)}
                    aria-expanded={openSubject}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/15 text-rose-500 dark:text-rose-400">
                      <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white sm:text-lg">
                          {subjectGroup.subject}
                        </h2>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${severityBadge}`}
                        >
                          {severityLabel}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-indigo-200/75">
                        <span className="font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-300">
                          {subjectGroup.accuracyPercent}% Accuracy
                        </span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>
                          {subjectGroup.chapters.length}{' '}
                          {subjectGroup.chapters.length === 1 ? 'Weak Chapter' : 'Weak Chapters'}
                        </span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{subjectGroup.totalWeakQuestions} Weak Qs</span>
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={generatingScope !== null}
                      onClick={() =>
                        void handleLaunchPractice(
                          `subj:${subjectGroup.subject}`,
                          subjectQuestionIds
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/35 bg-purple-600/15 px-3 py-2 text-xs font-semibold text-purple-700 hover:bg-purple-600/25 disabled:opacity-50 dark:text-purple-200 whitespace-nowrap"
                    >
                      <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                      <span>
                        {generatingScope === `subj:${subjectGroup.subject}`
                          ? 'Starting...'
                          : 'Practice Subject'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSubject(subjectGroup.subject, subjectIdx)}
                      aria-label={openSubject ? 'Collapse subject' : 'Expand subject'}
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-indigo-200 dark:hover:bg-purple-900/40"
                    >
                      {openSubject ? (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {/* LEVEL 2: WEAK CHAPTERS INSIDE THIS SUBJECT */}
                {openSubject && (
                  <div className="space-y-3 border-t border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4 dark:border-purple-500/20 dark:bg-[#09071d]/55">
                    {subjectGroup.chapters.map((chapter, chapterIdx) => {
                      const openChapter = isChapterExpanded(
                        chapter.chapterKey,
                        subjectIdx,
                        chapterIdx
                      );
                      const chapterQuestionIds = chapter.weakItems.map((i) => i.question.id);

                      return (
                        <div
                          key={chapter.chapterKey}
                          className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white dark:border-purple-500/25 dark:bg-[#110d2e]/95"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5">
                            <button
                              type="button"
                              onClick={() =>
                                toggleChapter(chapter.chapterKey, subjectIdx, chapterIdx)
                              }
                              aria-expanded={openChapter}
                              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                            >
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300">
                                {openChapter ? (
                                  <FolderOpen className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                                  {chapter.chapterTitle}
                                </h3>
                                <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-indigo-200/75">
                                  <span className="font-mono font-semibold tabular-nums text-amber-600 dark:text-amber-300">
                                    {chapter.accuracyPercent}% Accuracy
                                  </span>
                                  <span className="mx-1.5" aria-hidden="true">·</span>
                                  <span>{chapter.weakItems.length} Weak Qs</span>
                                  {chapter.topics.length > 0 && (
                                    <>
                                      <span className="mx-1.5" aria-hidden="true">·</span>
                                      <span>{chapter.topics.slice(0, 2).join(', ')}</span>
                                    </>
                                  )}
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={generatingScope !== null}
                                onClick={() =>
                                  void handleLaunchPractice(
                                    `chap:${chapter.chapterKey}`,
                                    chapterQuestionIds
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-purple-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-purple-500 disabled:opacity-50 whitespace-nowrap"
                              >
                                <Play className="h-3 w-3 fill-white" aria-hidden="true" />
                                <span>
                                  {generatingScope === `chap:${chapter.chapterKey}`
                                    ? 'Starting...'
                                    : 'Practice Chapter'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  toggleChapter(chapter.chapterKey, subjectIdx, chapterIdx)
                                }
                                aria-label={openChapter ? 'Collapse chapter' : 'Expand chapter'}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-indigo-200 dark:hover:bg-purple-900/40"
                              >
                                {openChapter ? (
                                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                                )}
                              </button>
                            </div>
                          </div>

                          {/* LEVEL 3: WEAK QUESTIONS INSIDE THIS CHAPTER */}
                          {openChapter && (
                            <div className="space-y-3 border-t border-slate-200/75 p-3.5 dark:border-purple-500/20">
                              {chapter.weakItems.map((item) => {
                                const picked = selectedMap[item.question.id];
                                const revealed = picked !== undefined;
                                const isChecked = !deselectedIds.has(item.question.id);

                                return (
                                  <article
                                    key={item.question.id}
                                    className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 sm:p-4 dark:border-purple-500/20 dark:bg-[#0b0822]"
                                  >
                                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-indigo-200/75">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700 dark:text-indigo-100">
                                          <input
                                            type="checkbox"
                                            checked={isChecked}
                                            onChange={() =>
                                              toggleSelectForQuiz(item.question.id)
                                            }
                                            aria-label="Include question in Practice Weak Questions quiz"
                                            className="h-4 w-4 accent-purple-500"
                                          />
                                          <span className="sr-only">
                                            Include in practice quiz
                                          </span>
                                        </label>
                                        <span className="font-semibold text-purple-600 dark:text-cyan-300">
                                          {item.question.conceptTag}
                                        </span>
                                        {item.reasons.length > 0 && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span className="font-mono text-[11px] text-rose-600 dark:text-rose-300">
                                              {item.reasons.join(' / ')}
                                            </span>
                                          </>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => onOpenQuiz(item.quizId)}
                                          className="text-[11px] font-medium text-slate-500 hover:text-purple-600 hover:underline dark:text-indigo-200/75 dark:hover:text-cyan-300"
                                        >
                                          Open Quiz
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void onToggleBookmark(
                                              item.question.id,
                                              !item.question.bookmarked
                                            )
                                          }
                                          aria-label={
                                            item.question.bookmarked
                                              ? 'Remove from saved bank'
                                              : 'Save question'
                                          }
                                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium ${
                                            item.question.bookmarked
                                              ? 'text-purple-600 dark:text-purple-300'
                                              : 'text-slate-500 hover:text-slate-900 dark:text-indigo-200/70 dark:hover:text-white'
                                          }`}
                                        >
                                          <Bookmark
                                            className={`h-3.5 w-3.5 ${
                                              item.question.bookmarked ? 'fill-current' : ''
                                            }`}
                                          />
                                          <span>
                                            {item.question.bookmarked ? 'Saved' : 'Save'}
                                          </span>
                                        </button>
                                      </div>
                                    </div>

                                    <h4 className="font-devanagari text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
                                      {formatMathAndChemistry(item.question.question)}
                                    </h4>

                                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                                      {item.question.options.map((opt, idx) => {
                                        const isCorrect = idx === item.question.correctIndex;
                                        const isPicked = picked === idx;
                                        let cls =
                                          'border-slate-200 bg-white text-slate-800 hover:border-purple-400 dark:border-purple-500/25 dark:bg-[#130f35] dark:text-indigo-100';
                                        if (revealed) {
                                          if (isCorrect) {
                                            cls =
                                              'border-emerald-500 bg-emerald-50 text-emerald-950 dark:border-emerald-500/70 dark:bg-emerald-950/40 dark:text-emerald-100';
                                          } else if (isPicked) {
                                            cls =
                                              'border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-500/70 dark:bg-rose-950/40 dark:text-rose-100';
                                          }
                                        }

                                        return (
                                          <button
                                            key={`${item.question.id}-wk-${idx}`}
                                            type="button"
                                            onClick={() => void handleQuickCheck(item, idx)}
                                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs transition-colors ${cls}`}
                                          >
                                            <span className="font-devanagari">
                                              <span className="mr-1.5 font-mono font-semibold">
                                                {OPTION_LETTERS[idx]}.
                                              </span>
                                              {formatMathAndChemistry(opt)}
                                            </span>
                                            {revealed && isCorrect && (
                                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                                            )}
                                            {revealed && isPicked && !isCorrect && (
                                              <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                                            )}
                                          </button>
                                        );
                                      })}
                                    </div>

                                    {revealed && (
                                      <p className="font-devanagari mt-3 text-xs leading-relaxed text-slate-600 dark:text-indigo-200/80">
                                        {formatMathAndChemistry(item.question.explanation)}
                                      </p>
                                    )}
                                  </article>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
