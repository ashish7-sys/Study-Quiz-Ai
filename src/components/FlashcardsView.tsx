import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  RotateCw,
  RefreshCw,
} from 'lucide-react';
import type { QuizFile, QuizQuestion, ReviewRating } from '../types';
import { formatMathAndChemistry } from '../utils/mathChemistryFormat';

interface FlashcardsViewProps {
  quizzes: QuizFile[];
  activeQuizId: string | null;
  onRateFlashcard: (questionId: string, rating: ReviewRating) => Promise<void>;
  onBackToCapture: () => void;
}

interface FlashcardDeckItem {
  quizTitle: string;
  subject: string;
  question: QuizQuestion;
}

function classifyCardType(q: QuizQuestion): string {
  const txt = `${q.flashcardFront} ${q.flashcardBack}`;
  if (/[=θ²³√μ·]|सूत्र|formula/i.test(txt)) return 'Formula';
  if (q.wrongCount >= 2 || q.importance === 'high') return 'Difficult Concept';
  return 'Key Definition';
}

export function FlashcardsView({
  quizzes,
  activeQuizId,
  onRateFlashcard,
  onBackToCapture,
}: FlashcardsViewProps) {
  const decks = useMemo(() => quizzes.filter((q) => q.questions.length > 0), [quizzes]);

  const [selectedDeckId, setSelectedDeckId] = useState<string>(() => {
    if (activeQuizId && quizzes.some((q) => q.id === activeQuizId && q.questions.length > 0)) {
      return activeQuizId;
    }
    return 'all';
  });
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [savingRating, setSavingRating] = useState(false);

  const effectiveDeckId = useMemo(() => {
    if (selectedDeckId === 'all') return 'all';
    return decks.some((q) => q.id === selectedDeckId) ? selectedDeckId : 'all';
  }, [decks, selectedDeckId]);

  const cards = useMemo<FlashcardDeckItem[]>(() => {
    const source =
      effectiveDeckId === 'all' ? decks : decks.filter((q) => q.id === effectiveDeckId);
    const list: FlashcardDeckItem[] = [];
    for (const quiz of source) {
      for (const question of quiz.questions) {
        list.push({ quizTitle: quiz.title, subject: quiz.subject, question });
      }
    }
    return list;
  }, [decks, effectiveDeckId]);

  useEffect(() => {
    setIndex(0);
    setFlipped(false);
  }, [selectedDeckId]);

  if (cards.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 pt-12 pb-28 text-center">
        <Layers className="mx-auto h-10 w-10 text-purple-400" aria-hidden="true" />
        <h1 className="mt-3 font-display text-xl font-bold text-slate-900 dark:text-white">
          No flashcards available yet
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-indigo-200/75">
          Questions captured from your screen, camera, or study photos automatically turn into interactive Hindi flashcards here.
        </p>
        <button
          type="button"
          onClick={onBackToCapture}
          className="mt-5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:from-purple-500 hover:to-indigo-500"
        >
          Open Study Capture
        </button>
      </div>
    );
  }

  const current = cards[index] ?? cards[0];
  const card = current.question;
  const cardCategory = classifyCardType(card);
  const isKnown = card.spacedRepetition.repetitions >= 1 && card.spacedRepetition.intervalDays >= 2;

  const handleRate = async (rating: ReviewRating) => {
    setSavingRating(true);
    try {
      await onRateFlashcard(card.id, rating);
      setFlipped(false);
      setIndex((prev) => (prev + 1) % cards.length);
    } finally {
      setSavingRating(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-4 pb-28 sm:px-6 lg:pb-24">
      {/* Header & Deck Switcher */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Flashcards
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-indigo-200/75">
            Active recall definitions, formulas, and difficult concepts in Hindi with 3D flip revision.
          </p>
        </div>

        <div>
          <label htmlFor="flashcard-deck-select" className="sr-only">
            Choose flashcard deck
          </label>
          <select
            id="flashcard-deck-select"
            value={effectiveDeckId}
            onChange={(e) => setSelectedDeckId(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-purple-500 focus:outline-none sm:w-56 dark:border-purple-500/30 dark:bg-[#130f35] dark:text-white"
          >
            <option value="all">All Saved Decks ({decks.reduce((s, d) => s + d.questions.length, 0)} cards)</option>
            {decks.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title} ({d.questions.length})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Card Meta Strip */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-indigo-200/75">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            Card {index + 1} / {cards.length}
          </span>
          <span aria-hidden="true">·</span>
          <span>{current.subject}</span>
          <span aria-hidden="true">·</span>
          <span>{card.conceptTag}</span>
          <span aria-hidden="true">·</span>
          <span className="font-medium text-purple-600 dark:text-purple-300">{cardCategory}</span>
        </div>
        <span className="font-mono tabular-nums">
          {isKnown ? 'Marked Known' : 'Needs Revision'} · {card.spacedRepetition.intervalDays}d
        </span>
      </div>

      {/* 3D Animated Flip Card */}
      <div className="perspective-1000">
        <button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          aria-label={flipped ? 'Flip flashcard to question side' : 'Flip flashcard to reveal answer'}
          className="relative block min-h-[290px] w-full text-center focus-visible:outline-2 focus-visible:outline-purple-500"
        >
          <div
            className={`preserve-3d relative min-h-[290px] w-full transition-transform duration-500 ${
              flipped ? 'rotate-y-180' : ''
            }`}
          >
            {/* FRONT FACE */}
            <div className="backface-hidden glass-card absolute inset-0 flex flex-col items-center justify-center rounded-3xl p-6 sm:p-8">
              <p className="text-xs font-semibold text-purple-600 dark:text-cyan-300">
                {cardCategory} · Tap card to flip
              </p>
              <p className="font-devanagari mt-4 max-w-xl text-xl font-bold leading-snug text-slate-900 dark:text-white sm:text-2xl">
                {formatMathAndChemistry(card.flashcardFront)}
              </p>
              <p className="mt-4 text-xs text-slate-500 dark:text-indigo-200/70">
                From: {current.quizTitle}
              </p>
              <span className="mt-6 inline-flex items-center gap-1.5 text-xs font-semibold text-purple-600 dark:text-purple-300">
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tap to reveal Hindi answer</span>
              </span>
            </div>

            {/* BACK FACE */}
            <div className="backface-hidden rotate-y-180 glass-card dark:performance-card-dark absolute inset-0 flex flex-col items-center justify-center rounded-3xl p-6 sm:p-8">
              <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-300">
                Answer &amp; Explanation
              </p>
              <p className="font-devanagari mt-3 max-w-xl text-lg font-bold leading-snug text-slate-900 dark:text-white sm:text-xl">
                {formatMathAndChemistry(card.flashcardBack)}
              </p>
              <p className="font-devanagari mt-3 max-w-lg text-xs leading-relaxed text-slate-600 dark:text-indigo-100/85 sm:text-sm">
                {formatMathAndChemistry(card.explanation)}
              </p>
              <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-600 dark:text-cyan-300">
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tap to flip back</span>
              </span>
            </div>
          </div>
        </button>
      </div>

      {/* Navigation & Mark as Known / Need Revision Controls */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setFlipped(false);
              setIndex((prev) => (prev - 1 + cards.length) % cards.length);
            }}
            aria-label="Previous flashcard"
            className="glass-card flex h-11 w-11 items-center justify-center rounded-xl text-slate-700 hover:border-purple-400 dark:text-white"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setFlipped(false);
              setIndex((prev) => (prev + 1) % cards.length);
            }}
            aria-label="Next flashcard"
            className="glass-card flex h-11 w-11 items-center justify-center rounded-xl text-slate-700 hover:border-purple-400 dark:text-white"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center">
          <button
            type="button"
            disabled={savingRating}
            onClick={() => void handleRate('again')}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-500/25 disabled:opacity-50 whitespace-nowrap dark:text-rose-200"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Need Revision</span>
          </button>
          <button
            type="button"
            disabled={savingRating}
            onClick={() => void handleRate('easy')}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap"
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Mark as Known</span>
          </button>
        </div>
      </div>
    </div>
  );
}
