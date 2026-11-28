import React from 'react';
import { AlertTriangle, FileText, Home, Plus, Settings, Sparkles, Square } from 'lucide-react';
import type { WorkspaceTab } from '../types';

interface BottomNavProps {
  activeTab: WorkspaceTab;
  weakCount: number;
  isFinderActive: boolean;
  showTooltip: boolean;
  onDismissTooltip: () => void;
  onSelectHome: () => void;
  onSelectQuizzes: () => void;
  onTriggerQuestionFinder: () => void;
  onSelectWeakBank: () => void;
  onSelectSettings: () => void;
}

export function BottomNav({
  activeTab,
  weakCount,
  isFinderActive,
  showTooltip,
  onDismissTooltip,
  onSelectHome,
  onSelectQuizzes,
  onTriggerQuestionFinder,
  onSelectWeakBank,
  onSelectSettings,
}: BottomNavProps) {
  return (
    <nav
      aria-label="Primary bottom navigation"
      className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200/80 bg-white/92 backdrop-blur-xl dark:border-purple-500/25 dark:bg-[#0b0822]/92 lg:left-[276px]"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      {/* Contextual Floating Tooltip above Central Plus Button */}
      {showTooltip && activeTab === 'home' && !isFinderActive && (
        <div className="pointer-events-auto absolute -top-14 left-1/2 z-20 -translate-x-1/2">
          <button
            type="button"
            onClick={() => {
              onDismissTooltip();
              onTriggerQuestionFinder();
            }}
            className="relative flex items-center gap-1.5 rounded-2xl border border-purple-400/50 bg-[#1a1247]/95 px-3.5 py-2 text-[11px] font-medium text-indigo-100 shadow-[0_8px_24px_rgba(124,58,237,0.5)] backdrop-blur-md whitespace-nowrap hover:border-cyan-300/70"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-fuchsia-400" aria-hidden="true" />
            <span>Tap to find questions while you study!</span>
            <span
              className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-r border-b border-purple-400/50 bg-[#1a1247]"
              aria-hidden="true"
            />
          </button>
        </div>
      )}

      <div className="mx-auto grid h-16 max-w-2xl grid-cols-5 items-center px-1.5 sm:px-4">
        {/* 1. Home */}
        <button
          type="button"
          onClick={onSelectHome}
          aria-current={activeTab === 'home' ? 'page' : undefined}
          className={`flex min-h-[48px] flex-col items-center justify-center rounded-2xl px-2 py-1 transition-all ${
            activeTab === 'home'
              ? 'bg-gradient-to-b from-purple-600/25 to-indigo-600/30 text-purple-700 shadow-[inset_0_1px_0_rgba(192,132,252,0.4)] dark:from-purple-600/45 dark:to-indigo-600/35 dark:text-white'
              : 'text-slate-500 hover:text-slate-900 dark:text-indigo-200/70 dark:hover:text-white'
          }`}
        >
          <Home className="h-5 w-5" aria-hidden="true" />
          <span className="mt-0.5 text-[10px] font-semibold tracking-tight whitespace-nowrap">
            Home
          </span>
        </button>

        {/* 2. My Quizzes */}
        <button
          type="button"
          onClick={onSelectQuizzes}
          aria-current={activeTab === 'quizzes' ? 'page' : undefined}
          className={`flex min-h-[48px] flex-col items-center justify-center rounded-2xl px-2 py-1 transition-all ${
            activeTab === 'quizzes'
              ? 'bg-gradient-to-b from-purple-600/25 to-indigo-600/30 text-purple-700 shadow-[inset_0_1px_0_rgba(192,132,252,0.4)] dark:from-purple-600/45 dark:to-indigo-600/35 dark:text-white'
              : 'text-slate-500 hover:text-slate-900 dark:text-indigo-200/70 dark:hover:text-white'
          }`}
        >
          <FileText className="h-5 w-5" aria-hidden="true" />
          <span className="mt-0.5 text-[10px] font-semibold tracking-tight whitespace-nowrap">
            My Quizzes
          </span>
        </button>

        {/* 3. CENTRAL LARGE GLOWING PLUS (+) — AI QUESTION FINDER */}
        <div className="relative flex items-center justify-center">
          <button
            type="button"
            onClick={() => {
              onDismissTooltip();
              onTriggerQuestionFinder();
            }}
            aria-label={
              isFinderActive
                ? 'Stop Floating AI Question Finder'
                : 'Activate Floating AI Question Finder'
            }
            title={
              isFinderActive
                ? 'AI Question Finder Active — Tap to control'
                : 'Activate Floating AI Question Finder'
            }
            className="group relative -mt-7 flex h-15 w-15 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            {/* Outer Neon Ring */}
            <span
              className={`absolute -inset-1 rounded-full orb-neon-ring opacity-90 blur-[1px] ${
                isFinderActive ? 'animate-spin-neon' : ''
              }`}
              aria-hidden="true"
            />
            <span
              className="absolute inset-0 rounded-full bg-slate-50 dark:bg-[#0b0822]"
              aria-hidden="true"
            />
            <span
              className={`relative flex h-13 w-13 items-center justify-center rounded-full text-white shadow-[0_0_24px_rgba(139,92,246,0.8)] transition-transform duration-150 group-hover:scale-105 group-active:scale-95 ${
                isFinderActive
                  ? 'bg-gradient-to-br from-rose-500 via-fuchsia-600 to-purple-700'
                  : 'bg-gradient-to-br from-fuchsia-500 via-purple-600 to-indigo-600'
              }`}
            >
              {isFinderActive ? (
                <Square className="h-5 w-5 fill-white" aria-hidden="true" />
              ) : (
                <Plus className="h-7 w-7 stroke-[2.75]" aria-hidden="true" />
              )}
            </span>
          </button>
        </div>

        {/* 4. Weak Bank */}
        <button
          type="button"
          onClick={onSelectWeakBank}
          aria-current={activeTab === 'weak' ? 'page' : undefined}
          className={`relative flex min-h-[48px] flex-col items-center justify-center rounded-2xl px-2 py-1 transition-all ${
            activeTab === 'weak'
              ? 'bg-gradient-to-b from-purple-600/25 to-indigo-600/30 text-purple-700 shadow-[inset_0_1px_0_rgba(192,132,252,0.4)] dark:from-purple-600/45 dark:to-indigo-600/35 dark:text-white'
              : 'text-slate-500 hover:text-slate-900 dark:text-indigo-200/70 dark:hover:text-white'
          }`}
        >
          <div className="relative">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            {weakCount > 0 && (
              <span className="absolute -top-1 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[9px] font-bold text-white">
                {weakCount > 99 ? '99+' : weakCount}
              </span>
            )}
          </div>
          <span className="mt-0.5 text-[10px] font-semibold tracking-tight whitespace-nowrap">
            Weak Bank
          </span>
        </button>

        {/* 5. Settings */}
        <button
          type="button"
          onClick={onSelectSettings}
          aria-current={activeTab === 'settings' ? 'page' : undefined}
          className={`flex min-h-[48px] flex-col items-center justify-center rounded-2xl px-2 py-1 transition-all ${
            activeTab === 'settings'
              ? 'bg-gradient-to-b from-purple-600/25 to-indigo-600/30 text-purple-700 shadow-[inset_0_1px_0_rgba(192,132,252,0.4)] dark:from-purple-600/45 dark:to-indigo-600/35 dark:text-white'
              : 'text-slate-500 hover:text-slate-900 dark:text-indigo-200/70 dark:hover:text-white'
          }`}
        >
          <Settings className="h-5 w-5" aria-hidden="true" />
          <span className="mt-0.5 text-[10px] font-semibold tracking-tight whitespace-nowrap">
            Settings
          </span>
        </button>
      </div>
    </nav>
  );
}
