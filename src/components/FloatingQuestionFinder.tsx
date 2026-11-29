import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  Camera,
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  Info,
  Layers,
  Monitor,
  Pause,
  Play,
  Scan,
  ShieldCheck,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type { AppSettings } from '../types';
import { isNativeCapacitorApp } from '../firebase';
import { isNativeAndroidOverlayAvailable } from '../services/nativeFloatingOverlay';

export interface FloatingScanStatusBarProps {
  isCapturing: boolean;
  isPaused: boolean;
  isAnalyzing: boolean;
  extractedCount: number;
  capturedSlidesCount?: number;
  skippedUnchangedCount: number;
  pendingSlidesCount?: number;
  activeQuizTitle: string | null;
  captureIntervalSec: number;
  onMinimizeToStudyApp?: () => Promise<void>;
  onProcessPendingSlides?: () => Promise<void>;
  onClearPendingSlides?: () => Promise<void>;
  onToggleOrbActive: () => void;
  onRemoveOrbAndStop: () => void;
  onOpenActiveQuiz: () => void;
  onOpenServerSettings?: () => void;
}

export function FloatingScanStatusBar({
  isCapturing,
  isPaused,
  isAnalyzing,
  extractedCount,
  capturedSlidesCount = 0,
  skippedUnchangedCount,
  pendingSlidesCount = 0,
  activeQuizTitle,
  captureIntervalSec,
  onMinimizeToStudyApp,
  onProcessPendingSlides,
  onClearPendingSlides,
  onToggleOrbActive,
  onRemoveOrbAndStop,
  onOpenActiveQuiz,
  onOpenServerSettings,
}: FloatingScanStatusBarProps) {
  if (!isCapturing && pendingSlidesCount <= 0) return null;

  const nativeAndroidOverlay = isNativeAndroidOverlayAvailable();
  const isActivelyAutoScanning = isCapturing && !isPaused;

  return (
    <div className="shrink-0 px-3 pt-2.5 sm:px-6">
      <div
        role="status"
        aria-live="polite"
        className="mx-auto flex max-w-4xl flex-col gap-2 rounded-2xl border border-cyan-400/45 bg-[#0d0a2a]/95 px-3.5 py-2.5 text-xs text-white shadow-[0_10px_28px_rgba(34,211,238,0.2)] backdrop-blur-xl"
      >
        {isCapturing && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="relative flex h-3 w-3 shrink-0">
                {isActivelyAutoScanning && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400 opacity-75" />
                )}
                <span
                  className={`relative inline-flex h-3 w-3 rounded-full ${
                    isActivelyAutoScanning ? 'bg-cyan-400' : 'bg-amber-400'
                  }`}
                />
              </span>
              <div className="min-w-0">
                <p className="truncate font-semibold text-white">
                  {isActivelyAutoScanning
                    ? nativeAndroidOverlay
                      ? `Auto-Scanning Over Other Apps (every ${Math.max(5, captureIntervalSec)}s)`
                      : `Auto-Scanning Screen (every ${Math.max(5, captureIntervalSec)}s)`
                    : 'Auto-Scan Paused · Tap Orb to Resume'}
                  {activeQuizTitle ? ` · ${activeQuizTitle}` : ''}
                </p>
                <p className="truncate text-[11px] text-indigo-200/80">
                  {isAnalyzing
                    ? 'Extracting new Hindi MCQs automatically...'
                    : nativeAndroidOverlay
                      ? `${extractedCount} Hindi Qs auto-saved · ${capturedSlidesCount} changed slides · ${skippedUnchangedCount} unchanged skipped`
                      : `${extractedCount} Hindi Qs auto-saved · ${skippedUnchangedCount} unchanged frames skipped`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap shrink-0 items-center gap-1.5">
              {nativeAndroidOverlay && onMinimizeToStudyApp && (
                <button
                  type="button"
                  onClick={() => void onMinimizeToStudyApp()}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-cyan-500 whitespace-nowrap"
                >
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  <span>Go to YouTube</span>
                </button>
              )}
              <button
                type="button"
                onClick={onToggleOrbActive}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap ${
                  isActivelyAutoScanning
                    ? 'border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                    : 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                }`}
              >
                {isActivelyAutoScanning ? (
                  <>
                    <Pause className="h-3 w-3" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3" aria-hidden="true" />
                    <span>Resume</span>
                  </>
                )}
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

        {/* Queued Offline / Background Slides Ready for AI Extraction */}
        {pendingSlidesCount > 0 && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 ${
              isCapturing ? 'border-t border-cyan-400/25 pt-2' : ''
            }`}
          >
            <p className="min-w-0 flex-1 text-[11px] leading-snug text-amber-200">
              <span className="font-bold">
                {pendingSlidesCount} auto-captured slide{pendingSlidesCount > 1 ? 's' : ''}
              </span>{' '}
              queued from background study — ready to extract Hindi MCQs &amp; auto-clear.
            </p>
            <div className="flex shrink-0 items-center gap-1.5">
              {onProcessPendingSlides && (
                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => void onProcessPendingSlides()}
                  className="rounded-lg bg-purple-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-purple-500 disabled:opacity-50 whitespace-nowrap"
                >
                  {isAnalyzing ? 'Extracting...' : 'Extract Now'}
                </button>
              )}
              {onClearPendingSlides && (
                <button
                  type="button"
                  onClick={() => void onClearPendingSlides()}
                  className="rounded-lg border border-slate-500/40 px-2 py-1 text-[11px] text-slate-300 hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface FloatingQuestionFinderProps {
  orbVisible: boolean;
  isCapturing: boolean;
  isPaused: boolean;
  isAnalyzing: boolean;
  extractedCount: number;
  capturedSlidesCount?: number;
  skippedUnchangedCount: number;
  pendingSlidesCount?: number;
  nativeOverlayGranted?: boolean;
  activeQuizTitle: string | null;
  settings: AppSettings;
  permissionSheetOpen: boolean;
  captureError: string | null;
  onClosePermissionSheet: () => void;
  onRequestBrowserScreenCapture: () => Promise<void>;
  onRequestNativeOverlayPermission?: () => Promise<void>;
  onStartNativeOverlaySession?: () => Promise<void>;
  onMinimizeToStudyApp?: () => Promise<void>;
  onProcessPendingSlides?: () => Promise<void>;
  onClearPendingSlides?: () => Promise<void>;
  onSwitchToCameraAutoScan: () => void;
  onSwitchToPhotoUpload: () => void;
  onToggleOrbActive: () => void;
  onRemoveOrbAndStop: () => void;
  onOpenActiveQuiz: () => void;
}

export function FloatingQuestionFinder({
  orbVisible,
  isCapturing,
  isPaused,
  isAnalyzing,
  extractedCount,
  capturedSlidesCount = 0,
  skippedUnchangedCount,
  pendingSlidesCount = 0,
  nativeOverlayGranted = false,
  activeQuizTitle,
  settings,
  permissionSheetOpen,
  captureError,
  onClosePermissionSheet,
  onRequestBrowserScreenCapture,
  onRequestNativeOverlayPermission,
  onStartNativeOverlaySession,
  onMinimizeToStudyApp,
  onProcessPendingSlides,
  onClearPendingSlides,
  onSwitchToCameraAutoScan,
  onSwitchToPhotoUpload,
  onToggleOrbActive,
  onRemoveOrbAndStop,
  onOpenActiveQuiz,
}: FloatingQuestionFinderProps) {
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
  const [savedPulse, setSavedPulse] = useState(false);
  const prevExtractedRef = useRef<number>(extractedCount);

  const dragStartRef = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);

  const idleTimerRef = useRef<number | null>(null);

  // Subtle gentle pulse on the orb whenever new questions are auto-saved (no intrusive popups)
  useEffect(() => {
    if (extractedCount > prevExtractedRef.current) {
      setSavedPulse(true);
      const timer = window.setTimeout(() => setSavedPulse(false), 950);
      prevExtractedRef.current = extractedCount;
      return () => window.clearTimeout(timer);
    }
    prevExtractedRef.current = extractedCount;
  }, [extractedCount]);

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

  // Idle Transparency Engine: fade opacity from 100% -> 10% (settings.orbIdleOpacity)
  // after settings.orbIdleTimeoutSec without touch; restore to 100% on any touch/interaction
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
  const nativeAndroidOverlay = isNativeAndroidOverlayAvailable();
  const supportsDisplayMedia =
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getDisplayMedia === 'function' &&
    !isNativeCapacitorApp();

  const isActivelyAutoScanning = isCapturing && !isPaused;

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
      // STRICT ORB CONTROL: Single tap ONLY pauses / resumes automatic scanning (NEVER manual screenshot)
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

  const orbOpacity = isDragging ? 1 : isIdle ? settings.orbIdleOpacity : 1;

  return (
    <>

      {/* DRAG-TO-REMOVE DISMISSAL TARGET */}
      {orbVisible && isDragging && !(nativeAndroidOverlay && isCapturing) && (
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
              ? 'Release to stop session, save quiz & remove orb'
              : 'Drag this ball down to stop & remove it'}
          </span>
        </div>
      )}

      {/* MOVABLE FLOATING AI ORB (100% Automatic Continuous Scanning — Tap to Pause/Resume, Drag Down to Dismiss) */}
      {orbVisible && !(nativeAndroidOverlay && isCapturing) && (
        <div
          style={{
            transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
            opacity: orbOpacity,
          }}
          className="fixed top-0 left-0 z-50 transition-opacity duration-500"
        >
          <button
            type="button"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            aria-label={
              isActivelyAutoScanning
                ? `Floating AI Orb auto-scanning (${extractedCount} questions saved). Tap to pause or drag down to stop.`
                : `Floating AI Orb paused (${extractedCount} questions saved). Tap to resume auto-scanning or drag down to stop.`
            }
            style={{ width: orbPx, height: orbPx, touchAction: 'none' }}
            className={`relative flex cursor-grab items-center justify-center rounded-full transition-transform duration-300 active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
              savedPulse ? 'scale-110' : 'scale-100'
            }`}
          >
            {/* Gentle Pulse Halo when a new question is auto-saved */}
            {savedPulse && (
              <span
                className="pointer-events-none absolute -inset-2.5 animate-ping rounded-full bg-emerald-400/45"
                aria-hidden="true"
              />
            )}

            {/* Rotating Neon Ring ONLY while actively auto-scanning; static dimmed ring when paused */}
            {isActivelyAutoScanning && settings.orbGlowEnabled ? (
              <span
                className={`animate-spin-neon orb-neon-ring absolute -inset-1 rounded-full p-[3px] ${
                  savedPulse
                    ? 'shadow-[0_0_30px_rgba(16,185,129,0.9)]'
                    : 'shadow-[0_0_24px_rgba(168,85,247,0.85)]'
                }`}
                aria-hidden="true"
              >
                <span className="block h-full w-full rounded-full bg-[#0b0822]" />
              </span>
            ) : (
              <span
                className="absolute -inset-0.5 rounded-full border border-slate-500/60 bg-slate-900/80"
                aria-hidden="true"
              />
            )}

            {/* Inner Orb Core */}
            <span
              className={`relative flex h-full w-full items-center justify-center rounded-full transition-colors ${
                isActivelyAutoScanning
                  ? savedPulse
                    ? 'bg-gradient-to-br from-emerald-800 via-teal-900 to-[#0e0a2e] text-emerald-300'
                    : 'bg-gradient-to-br from-indigo-900 via-purple-900 to-[#0e0a2e] text-cyan-300'
                  : 'bg-slate-800/95 text-slate-400'
              }`}
            >
              {isActivelyAutoScanning ? (
                <Scan className="h-6 w-6" aria-hidden="true" />
              ) : (
                <Pause className="h-5 w-5" aria-hidden="true" />
              )}
            </span>

            {/* Tiny Subtle Badge showing total questions found so far */}
            {extractedCount > 0 && (
              <span
                className={`pointer-events-none absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold text-white shadow-md ring-2 ring-[#0b0822] ${
                  savedPulse ? 'bg-emerald-500' : 'bg-cyan-500'
                }`}
              >
                {extractedCount > 99 ? '99+' : extractedCount}
              </span>
            )}
          </button>
        </div>
      )}

      {/* PERMISSION & PLATFORM CAPABILITY MODAL (Honest Desktop vs Native Android vs Mobile Browser) */}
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
                    Auto AI Question Finder
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-indigo-200/75">
                    Hands-Free Continuous Scanning · Every {Math.max(5, settings.captureIntervalSec)}s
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
                  <span>
                    {nativeAndroidOverlay
                      ? '100% Automatic Background Scanning Over YouTube'
                      : '100% Automatic Continuous Background Scanning'}
                  </span>
                </div>
                <p className="leading-relaxed text-slate-600 dark:text-indigo-200/80">
                  No manual tapping needed. Every{' '}
                  <span className="font-mono font-semibold">
                    {Math.max(5, settings.captureIntervalSec)}s
                  </span>
                  , StudyQuiz AI checks for slide changes, skips unchanged screens automatically, and
                  extracts unique Hindi MCQs straight into your quiz. Tap the orb to{' '}
                  <strong className="text-slate-900 dark:text-white">pause/resume</strong>, or drag it
                  down to stop. Fades to{' '}
                  <span className="font-mono font-semibold">
                    {Math.round(settings.orbIdleOpacity * 100)}%
                  </span>{' '}
                  after {settings.orbIdleTimeoutSec}s idle.
                </p>
              </div>

              {/* Primary Launch Action: Native Android System Overlay OR Desktop Browser Stream OR Honest Mobile Browser Notice */}
              {nativeAndroidOverlay ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs dark:border-purple-500/25 dark:bg-[#0e0a29]">
                    <div className="flex items-center gap-2 min-w-0">
                      {nativeOverlayGranted ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Layers className="h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          1. Display Over Other Apps
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-indigo-200/75">
                          {nativeOverlayGranted
                            ? 'Allowed (remembered permanently)'
                            : 'One-time permission to float over YouTube & PDFs'}
                        </p>
                      </div>
                    </div>
                    {!nativeOverlayGranted && onRequestNativeOverlayPermission && (
                      <button
                        type="button"
                        onClick={() => void onRequestNativeOverlayPermission()}
                        className="shrink-0 rounded-xl bg-cyan-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-cyan-500"
                      >
                        Allow Now
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={!nativeOverlayGranted && Boolean(onRequestNativeOverlayPermission)}
                    onClick={() => {
                      if (onStartNativeOverlaySession) {
                        void onStartNativeOverlaySession();
                      }
                    }}
                    className="start-studying-card flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-45"
                  >
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {isCapturing
                        ? 'Auto-Scanning Orb Already Active'
                        : '2. Start Auto-Scanning Orb Over YouTube'}
                    </span>
                  </button>

                  {isCapturing && onMinimizeToStudyApp && (
                    <button
                      type="button"
                      onClick={() => {
                        onClosePermissionSheet();
                        void onMinimizeToStudyApp();
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-4 py-2.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      <span>Minimize App &amp; Study on YouTube</span>
                    </button>
                  )}
                </div>
              ) : supportsDisplayMedia ? (
                <button
                  type="button"
                  onClick={() => void onRequestBrowserScreenCapture()}
                  className="start-studying-card flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-semibold text-white transition-transform active:scale-[0.98]"
                >
                  <Monitor className="h-4 w-4" aria-hidden="true" />
                  <span>Grant Screen Permission &amp; Start Auto-Scan</span>
                </button>
              ) : (
                <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold">
                    <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Mobile Browser Technical Boundary</span>
                  </div>
                  <p className="leading-relaxed">
                    Mobile web browsers do not expose background screen capture over other apps.
                    Continuous background auto-scanning works automatically in{' '}
                    <strong>Desktop Browsers</strong> (via screen/tab stream) and in the{' '}
                    <strong>installed StudyQuiz AI Android APK</strong> (via native MediaProjection).
                    In this mobile browser, use Camera Auto-Scan or Add Photos below.
                  </p>
                </div>
              )}

              {/* Instant Supported Capture Modes */}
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
