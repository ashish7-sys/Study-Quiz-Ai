import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  Camera,
  ImagePlus,
  Info,
  Loader2,
  Monitor,
  Scan,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react';
import type { AppSettings } from '../types';

interface FloatingQuestionFinderProps {
  orbVisible: boolean;
  isCapturing: boolean;
  isAnalyzing: boolean;
  extractedCount: number;
  skippedUnchangedCount: number;
  activeQuizTitle: string | null;
  settings: AppSettings;
  permissionSheetOpen: boolean;
  captureError: string | null;
  onClosePermissionSheet: () => void;
  onRequestBrowserScreenCapture: () => Promise<void>;
  onSwitchToCameraAutoScan: () => void;
  onSwitchToPhotoUpload: () => void;
  onSnapNow: () => Promise<void>;
  onToggleOrbActive: () => void;
  onRemoveOrbAndStop: () => void;
  onOpenActiveQuiz: () => void;
}

export function FloatingQuestionFinder({
  orbVisible,
  isCapturing,
  isAnalyzing,
  extractedCount,
  skippedUnchangedCount,
  activeQuizTitle,
  settings,
  permissionSheetOpen,
  captureError,
  onClosePermissionSheet,
  onRequestBrowserScreenCapture,
  onSwitchToCameraAutoScan,
  onSwitchToPhotoUpload,
  onSnapNow,
  onToggleOrbActive,
  onRemoveOrbAndStop,
  onOpenActiveQuiz,
}: FloatingQuestionFinderProps) {
  // Position in viewport pixels (default bottom-right above bottom nav, matching reference image)
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 300, y: 580 };
    return {
      x: Math.max(16, window.innerWidth - 78),
      y: Math.max(96, window.innerHeight - 168),
    };
  });

  const [isDragging, setIsDragging] = useState(false);
  const [inDismissZone, setInDismissZone] = useState(false);
  const [isIdle, setIsIdle] = useState(false);

  const dragStartRef = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);

  const idleTimerRef = useRef<number | null>(null);

  // Keep orb inside viewport on resize
  useEffect(() => {
    const handleResize = () => {
      setPos((prev) => ({
        x: Math.min(Math.max(12, prev.x), Math.max(12, window.innerWidth - 72)),
        y: Math.min(Math.max(76, prev.y), Math.max(76, window.innerHeight - 140)),
      }));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Idle Transparency Engine: reduce opacity from 100% -> settings.orbIdleOpacity (default 10%)
  // after settings.orbIdleTimeoutSec without touch/pointer interaction; restore to 100% on any touch
  useEffect(() => {
    if (!orbVisible) {
      setIsIdle(false);
      return;
    }

    const timeoutMs = Math.max(2, settings.orbIdleTimeoutSec) * 1000;

    const resetIdleTimer = () => {
      setIsIdle(false);
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
      idleTimerRef.current = window.setTimeout(() => {
        setIsIdle(true);
      }, timeoutMs);
    };

    resetIdleTimer();
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'touchstart', 'keydown'];
    events.forEach((evt) => window.addEventListener(evt, resetIdleTimer, { passive: true }));

    return () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
      events.forEach((evt) => window.removeEventListener(evt, resetIdleTimer));
    };
  }, [orbVisible, settings.orbIdleTimeoutSec]);

  const orbPx = settings.orbSize === 'sm' ? 50 : settings.orbSize === 'lg' ? 66 : 58;

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsIdle(false);
    setIsDragging(true);
    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startX: pos.x,
      startY: pos.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.pointerX;
    const dy = e.clientY - start.pointerY;
    if (Math.hypot(dx, dy) > 7) {
      start.moved = true;
    }
    if (!start.moved) return;

    const nextX = Math.min(Math.max(8, start.startX + dx), window.innerWidth - orbPx - 8);
    const nextY = Math.min(Math.max(64, start.startY + dy), window.innerHeight - orbPx - 16);
    setPos({ x: nextX, y: nextY });

    // Bottom dismissal zone check (bottom 150px of viewport)
    const dismissThreshold = window.innerHeight - 155;
    setInDismissZone(nextY + orbPx / 2 >= dismissThreshold);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }

    if (start && !start.moved) {
      // Pure tap toggles active question detection
      setIsDragging(false);
      setInDismissZone(false);
      onToggleOrbActive();
      return;
    }

    if (inDismissZone) {
      setIsDragging(false);
      setInDismissZone(false);
      onRemoveOrbAndStop();
      return;
    }

    setIsDragging(false);
    setInDismissZone(false);
  };

  const supportsDisplayMedia =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);

  const orbOpacity = isDragging ? 1 : isIdle ? settings.orbIdleOpacity : 1;

  return (
    <>
      {/* PERSISTENT FOREGROUND CAPTURE NOTIFICATION BANNER (Safety Requirement) */}
      {isCapturing && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-14 right-3 left-3 z-40 mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2 rounded-2xl border border-cyan-400/50 bg-[#0d0a2a]/95 px-3.5 py-2.5 text-xs text-white shadow-[0_12px_32px_rgba(34,211,238,0.28)] backdrop-blur-xl lg:left-[292px]"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="relative flex h-3 w-3 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400 opacity-75" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-cyan-400" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-semibold text-white">
                AI Question Finder Active
                {activeQuizTitle ? ` · ${activeQuizTitle}` : ''}
              </p>
              <p className="truncate text-[11px] text-indigo-200/80">
                {isAnalyzing
                  ? 'Analyzing new educational content in Hindi...'
                  : `${extractedCount} Hindi Qs saved · ${skippedUnchangedCount} unchanged frames skipped`}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void onSnapNow()}
              disabled={isAnalyzing}
              className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50 whitespace-nowrap"
            >
              {isAnalyzing ? 'Scanning...' : 'Scan Now'}
            </button>
            {extractedCount > 0 && (
              <button
                type="button"
                onClick={onOpenActiveQuiz}
                className="rounded-lg bg-purple-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-purple-500 whitespace-nowrap"
              >
                Open Quiz
              </button>
            )}
            <button
              type="button"
              onClick={onRemoveOrbAndStop}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-500 whitespace-nowrap"
            >
              <Square className="h-3 w-3 fill-white" aria-hidden="true" />
              <span>Stop</span>
            </button>
          </div>
        </div>
      )}

      {/* DRAG-TO-REMOVE DISMISSAL TARGET (Visible when dragging or orb active) */}
      {orbVisible && isDragging && (
        <div
          aria-live="polite"
          className={`fixed right-4 bottom-20 left-4 z-40 mx-auto flex max-w-sm items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-xs font-medium transition-all lg:left-[292px] ${
            inDismissZone
              ? 'scale-105 border-rose-400 bg-rose-950/90 text-rose-100 shadow-[0_0_28px_rgba(244,63,94,0.6)]'
              : 'border-purple-400/45 bg-[#120d36]/90 text-indigo-100 backdrop-blur-md'
          }`}
        >
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-full ${
              inDismissZone ? 'bg-rose-500 text-white' : 'bg-purple-600/40 text-purple-200'
            }`}
          >
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>
            {inDismissZone
              ? 'Release to remove Floating Orb & stop session'
              : 'Drag this ball down to remove it'}
          </span>
        </div>
      )}

      {/* MOVABLE FLOATING AI QUESTION FINDER ORB */}
      {orbVisible && (
        <div
          style={{
            transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
            opacity: orbOpacity,
          }}
          className="fixed top-0 left-0 z-50 transition-opacity duration-500"
        >
          {/* Floating Live Status Tag ("AI is finding questions...") when active */}
          {isCapturing && !isDragging && (
            <div className="pointer-events-none absolute -top-12 right-0 flex items-center gap-1.5 rounded-xl border border-purple-400/50 bg-[#140e3c]/95 px-2.5 py-1.5 text-[11px] font-medium text-indigo-100 shadow-lg backdrop-blur-md whitespace-nowrap">
              {isAnalyzing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" aria-hidden="true" />
              ) : (
                <span className="h-2 w-2 rounded-full bg-cyan-400" aria-hidden="true" />
              )}
              <span>AI is finding questions...</span>
            </div>
          )}

          <button
            type="button"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            aria-label={
              isCapturing
                ? 'Floating AI Question Finder active. Tap to pause or drag down to remove.'
                : 'Floating AI Question Finder paused. Tap to resume or drag down to remove.'
            }
            style={{ width: orbPx, height: orbPx, touchAction: 'none' }}
            className="relative flex cursor-grab items-center justify-center rounded-full active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
          >
            {/* Active State: Thin rotating neon ring ONLY when active & glow enabled */}
            {isCapturing && settings.orbGlowEnabled ? (
              <span
                className="animate-spin-neon orb-neon-ring absolute -inset-1 rounded-full p-[3px] shadow-[0_0_24px_rgba(168,85,247,0.85)]"
                aria-hidden="true"
              >
                <span className="block h-full w-full rounded-full bg-[#0b0822]" />
              </span>
            ) : (
              /* Inactive State: No rotating glow */
              <span
                className="absolute -inset-0.5 rounded-full border border-slate-500/50 bg-slate-900/70"
                aria-hidden="true"
              />
            )}

            {/* Inner Orb Core */}
            <span
              className={`relative flex h-full w-full items-center justify-center rounded-full transition-colors ${
                isCapturing
                  ? 'bg-gradient-to-br from-indigo-900 via-purple-900 to-[#0e0a2e] text-cyan-300'
                  : 'bg-slate-800/95 text-slate-300'
              }`}
            >
              <Scan className="h-6 w-6" aria-hidden="true" />
            </span>
          </button>
        </div>
      )}

      {/* PERMISSION & PLATFORM CAPABILITY MODAL (Honest Android vs Browser Separation) */}
      {permissionSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="finder-sheet-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-3 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-purple-500/35 bg-white text-slate-900 shadow-2xl dark:bg-[#110d32] dark:text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-purple-500/20">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 to-cyan-500 text-white">
                  <Scan className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="finder-sheet-title" className="font-display text-base font-bold">
                    AI Question Finder
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-indigo-200/75">
                    Floating Orb · Change-Aware Hindi Extraction
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClosePermissionSheet}
                aria-label="Close AI Question Finder dialog"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-indigo-200 dark:hover:bg-purple-900/50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              {captureError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{captureError}</span>
                </div>
              )}

              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-purple-500/25 dark:bg-[#0a0720]">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                  <ShieldCheck className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                  <span>Permission-First Safe Capture</span>
                </div>
                <p className="leading-relaxed text-slate-600 dark:text-indigo-200/80">
                  StudyQuiz AI never captures your screen without explicit permission. While active,
                  a persistent Stop notification bar stays visible, only changed frames are sent to
                  the backend AI, and the movable orb dims to{' '}
                  <span className="font-mono font-semibold">
                    {Math.round(settings.orbIdleOpacity * 100)}%
                  </span>{' '}
                  after {settings.orbIdleTimeoutSec}s of idle time.
                </p>
              </div>

              {/* Primary Browser Screen Capture Action */}
              {supportsDisplayMedia ? (
                <button
                  type="button"
                  onClick={() => void onRequestBrowserScreenCapture()}
                  className="start-studying-card flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-semibold text-white transition-transform active:scale-[0.98]"
                >
                  <Monitor className="h-4 w-4" aria-hidden="true" />
                  <span>Grant Screen Permission &amp; Launch Orb</span>
                </button>
              ) : (
                <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Android Browser Screen-Capture Limitation</span>
                  </div>
                  <p className="mt-1 leading-relaxed">
                    Mobile web browsers do not allow background screen capture over other Android
                    apps. Cross-app floating overlay capture requires a native Android build using{' '}
                    <span className="font-mono">MediaProjection</span>,{' '}
                    <span className="font-mono">ForegroundService</span>, and{' '}
                    <span className="font-mono">SYSTEM_ALERT_WINDOW</span>. On this device, use
                    Camera Auto-Scan or Gallery Photos below for real AI extraction!
                  </p>
                </div>
              )}

              {/* Honest Android Native Note even on Desktop */}
              {supportsDisplayMedia && (
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-indigo-200/65">
                  Browser capture works across permitted tabs and windows here. For drawing an
                  overlay over other Android apps in the background, a native Android wrapper using
                  MediaProjection + ForegroundService is required.
                </p>
              )}

              {/* Instant Supported Alternatives */}
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onClosePermissionSheet();
                    onSwitchToCameraAutoScan();
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 hover:border-cyan-400 dark:border-purple-500/30 dark:bg-[#191348] dark:text-white"
                >
                  <Camera className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                  <span>Camera Auto-Scan</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClosePermissionSheet();
                    onSwitchToPhotoUpload();
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 hover:border-emerald-400 dark:border-purple-500/30 dark:bg-[#191348] dark:text-white"
                >
                  <ImagePlus className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>Add Photos</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
