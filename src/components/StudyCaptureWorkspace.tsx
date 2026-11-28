import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  Film,
  ImagePlus,
  Loader2,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  Scan,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ExtractionQueueItem, QuizFile, SourceType } from '../types';
import {
  captureFrameFromVideoElement,
  compressImageFile,
  extractKeyFramesFromVideoFile,
  loadImageUrlAsPayload,
  type CapturedImagePayload,
} from '../utils/mediaCapture';
import { formatMathAndChemistry } from '../utils/mathChemistryFormat';

const CAMERA_PERMISSION_GRANTED_KEY = 'studyquiz_camera_permission_granted';

const SUBJECT_OPTIONS = [
  'Physics',
  'Biology',
  'Chemistry',
  'Mathematics',
  'History',
  'Computer Science',
  'Geography',
  'Economics',
  'General',
];

const SAMPLE_STUDY_SHEETS = [
  {
    id: 'sample-bio',
    title: 'Chloroplast Photosynthesis Diagram',
    subject: 'Biology',
    imageUrl: '/src/assets/images/study_sample_photosynthesis_1795499823329.jpg',
    caption: 'Light reactions & Calvin cycle diagram',
  },
  {
    id: 'sample-phy',
    title: "Newton's Laws Inclined Plane Board",
    subject: 'Physics',
    imageUrl: '/src/assets/images/study_sample_physics_1795499791576.jpg',
    caption: 'Force vectors mg sinθ, N, and friction',
  },
];

interface StudyCaptureWorkspaceProps {
  activeQuiz: QuizFile | null;
  queue: ExtractionQueueItem[];
  isCapturingScreen: boolean;
  screenIntervalSec: number;
  cameraAutoScanIntervalSec: number;
  autoDetectChangesOnly: boolean;
  questionsPerCapture: number;
  initialFocusMode: 'screen' | 'camera' | 'photos' | null;
  onConsumeInitialFocusMode: () => void;
  lastCapturedPreview: string | null;
  captureError: string | null;
  onStartScreenCapture: (intervalSec: number, quizIdOverride?: string) => Promise<void>;
  onSnapScreenFrameNow: () => Promise<void>;
  onStopScreenCapture: () => void;
  onChangeScreenInterval: (sec: number) => void;
  onCreateOrUpdateSession: (input: {
    title: string;
    subject: string;
    sourceSummary?: string;
  }) => Promise<QuizFile>;
  onEnqueueExtraction: (payload: {
    quizId: string;
    sourceType: SourceType;
    sourceLabel: string;
    studyText?: string;
    images?: CapturedImagePayload[];
    questionCount?: number;
    manual?: boolean;
  }) => Promise<void>;
  onGoToQuiz: () => void;
  onDeleteQuestion: (questionId: string) => Promise<void>;
}

export function StudyCaptureWorkspace({
  activeQuiz,
  queue,
  isCapturingScreen,
  screenIntervalSec,
  cameraAutoScanIntervalSec,
  autoDetectChangesOnly,
  questionsPerCapture,
  initialFocusMode,
  onConsumeInitialFocusMode,
  lastCapturedPreview,
  captureError,
  onStartScreenCapture,
  onSnapScreenFrameNow,
  onStopScreenCapture,
  onChangeScreenInterval,
  onCreateOrUpdateSession,
  onEnqueueExtraction,
  onGoToQuiz,
  onDeleteQuestion,
}: StudyCaptureWorkspaceProps) {
  const [title, setTitle] = useState(activeQuiz?.title ?? '');
  const [subject, setSubject] = useState(activeQuiz?.subject ?? 'General');
  const [notesText, setNotesText] = useState('');
  const [stagedImages, setStagedImages] = useState<CapturedImagePayload[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isPreparingMedia, setIsPreparingMedia] = useState(false);

  // Manual Camera Scanner state (only scans when user taps "Scan It" to save API quota)
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraScanningNow, setCameraScanningNow] = useState(false);
  const [cameraScansCount, setCameraScansCount] = useState(0);
  const [lastCameraPreview, setLastCameraPreview] = useState<string | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraTargetQuizIdRef = useRef<string | null>(null);

  const [pomodoroSeconds, setPomodoroSeconds] = useState(25 * 60);
  const [pomodoroRunning, setPomodoroRunning] = useState(false);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const uploadSectionRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    setTitle(activeQuiz?.title ?? '');
    setSubject(activeQuiz?.subject ?? 'General');
  }, [activeQuiz?.id, activeQuiz?.title, activeQuiz?.subject]);

  useEffect(() => {
    if (!pomodoroRunning) return;
    const timer = window.setInterval(() => {
      setPomodoroSeconds((prev) => {
        if (prev <= 1) {
          setPomodoroRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pomodoroRunning]);

  const handleCloseCamera = useCallback(() => {
    cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    cameraStreamRef.current = null;
    setCameraScanningNow(false);
    setCameraOpen(false);
  }, []);

  useEffect(() => {
    let mounted = true;
    let statusObj: PermissionStatus | null = null;
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'camera' as PermissionName })
        .then((status) => {
          if (!mounted) return;
          statusObj = status;
          if (status.state === 'granted') {
            window.localStorage.setItem(CAMERA_PERMISSION_GRANTED_KEY, '1');
          } else if (status.state === 'denied') {
            window.localStorage.removeItem(CAMERA_PERMISSION_GRANTED_KEY);
          }
          status.onchange = () => {
            if (status.state === 'granted') {
              window.localStorage.setItem(CAMERA_PERMISSION_GRANTED_KEY, '1');
            } else if (status.state === 'denied') {
              window.localStorage.removeItem(CAMERA_PERMISSION_GRANTED_KEY);
            }
          };
        })
        .catch(() => {
          // Permissions API for camera not supported in all browsers; getUserMedia handles grant memory
        });
    }
    return () => {
      mounted = false;
      if (statusObj) statusObj.onchange = null;
      handleCloseCamera();
    };
  }, [handleCloseCamera]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const ensureActiveQuiz = useCallback(
    async (defaultTitle = 'New Study Session', sourceSummary = 'Study Session'): Promise<QuizFile> => {
      if (activeQuiz) return activeQuiz;
      return onCreateOrUpdateSession({
        title: title.trim() || defaultTitle,
        subject,
        sourceSummary,
      });
    },
    [activeQuiz, onCreateOrUpdateSession, subject, title]
  );

  const scanCameraFrameNow = useCallback(async () => {
    if (!cameraVideoRef.current || cameraScanningNow) return;
    setLocalError(null);
    setCameraScanningNow(true);
    try {
      const label = `Camera Page Scan #${cameraScansCount + 1} (${new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })})`;
      const frame = captureFrameFromVideoElement(cameraVideoRef.current, label);
      if (!frame) {
        setLocalError('Camera is still focusing. Hold steady for a moment and tap "Scan It" again.');
        return;
      }

      setLastCameraPreview(frame.previewUrl);
      setCameraScansCount((c) => c + 1);

      let targetId = cameraTargetQuizIdRef.current ?? activeQuiz?.id ?? null;
      if (!targetId) {
        const created = await ensureActiveQuiz('Camera Study Session', 'Camera Page Scan');
        targetId = created.id;
        cameraTargetQuizIdRef.current = created.id;
      }

      await onEnqueueExtraction({
        quizId: targetId,
        sourceType: 'camera',
        sourceLabel: label,
        images: [frame],
        questionCount: Math.min(4, questionsPerCapture),
        manual: true,
      });
    } finally {
      setCameraScanningNow(false);
    }
  }, [
    activeQuiz?.id,
    cameraScanningNow,
    cameraScansCount,
    ensureActiveQuiz,
    onEnqueueExtraction,
    questionsPerCapture,
  ]);

  const handleOpenCamera = useCallback(async () => {
    setLocalError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setLocalError(
        'Camera access is unavailable in this browser. You can upload book or note photos directly using Add Photos below.'
      );
      return;
    }

    // Reuse an already-live camera stream without re-requesting permissions
    if (cameraStreamRef.current && cameraStreamRef.current.active) {
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (cameraVideoRef.current && cameraStreamRef.current) {
          cameraVideoRef.current.srcObject = cameraStreamRef.current;
          void cameraVideoRef.current.play();
        }
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      window.localStorage.setItem(CAMERA_PERMISSION_GRANTED_KEY, '1');
      cameraStreamRef.current = stream;
      setCameraScansCount(0);
      setLastCameraPreview(null);
      setCameraOpen(true);

      const quiz = await ensureActiveQuiz('Camera Study Session', 'Camera Page Scan');
      cameraTargetQuizIdRef.current = quiz.id;

      requestAnimationFrame(() => {
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
          void cameraVideoRef.current.play();
        }
      });
    } catch (err) {
      const errName = err instanceof DOMException ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        window.localStorage.removeItem(CAMERA_PERMISSION_GRANTED_KEY);
      }
      setLocalError(
        'Camera permission was denied or no camera was detected. Use Add Photos below to upload pages from your gallery.'
      );
    }
  }, [ensureActiveQuiz]);

  // Auto-trigger requested mode when navigating from Home Quick Action cards
  useEffect(() => {
    if (!initialFocusMode) return;
    if (initialFocusMode === 'camera') {
      void handleOpenCamera();
    } else if (initialFocusMode === 'photos') {
      uploadSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    onConsumeInitialFocusMode();
  }, [initialFocusMode, handleOpenCamera, onConsumeInitialFocusMode]);

  const handlePhotoFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setLocalError(null);
    setIsPreparingMedia(true);
    try {
      const selected = Array.from(files).slice(0, 6);
      const compressed = await Promise.all(selected.map((f) => compressImageFile(f)));
      setStagedImages((prev) => [...prev, ...compressed].slice(0, 6));
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not read image files.');
    } finally {
      setIsPreparingMedia(false);
    }
  };

  const handleVideoFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    setLocalError(null);
    setIsPreparingMedia(true);
    try {
      const frames = await extractKeyFramesFromVideoFile(file, 5);
      if (frames.length === 0) {
        throw new Error('Could not extract readable frames from that video file.');
      }
      const quiz = await ensureActiveQuiz(file.name.replace(/\.[^.]+$/, ''), 'Lecture Video');
      void onEnqueueExtraction({
        quizId: quiz.id,
        sourceType: 'video',
        sourceLabel: `${file.name} (${frames.length} key frames)`,
        images: frames,
        questionCount: Math.max(4, questionsPerCapture),
        manual: true,
      });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to process video file.');
    } finally {
      setIsPreparingMedia(false);
    }
  };

  const handleUseSampleSheet = async (sample: (typeof SAMPLE_STUDY_SHEETS)[number]) => {
    setLocalError(null);
    setIsPreparingMedia(true);
    try {
      const payload = await loadImageUrlAsPayload(sample.imageUrl, sample.title);
      setStagedImages((prev) => [...prev, payload].slice(0, 6));
      if (!title.trim()) setTitle(sample.title);
      if (subject === 'General') setSubject(sample.subject);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to load sample diagram.');
    } finally {
      setIsPreparingMedia(false);
    }
  };

  const handleExtractSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (stagedImages.length === 0 && notesText.trim().length < 15) {
      setLocalError(
        'Attach at least 1 textbook photo / sample diagram, or paste at least 15 characters of study notes.'
      );
      return;
    }

    const imagesToSend = [...stagedImages];
    const textToSend = notesText.trim();
    const sourceType: SourceType = imagesToSend.length > 0 ? 'photo' : 'notes';
    const quiz = await ensureActiveQuiz(
      title.trim() || 'Photo Study Session',
      imagesToSend.length > 0 ? 'Gallery Photos' : 'Study Notes'
    );
    const label =
      imagesToSend.length > 0
        ? `${imagesToSend.length} study photo${imagesToSend.length > 1 ? 's' : ''}`
        : 'Study notes & transcript';

    setStagedImages([]);
    setNotesText('');

    void onEnqueueExtraction({
      quizId: quiz.id,
      sourceType,
      sourceLabel: label,
      images: imagesToSend,
      studyText: textToSend || undefined,
      questionCount: questionsPerCapture,
      manual: true,
    });
  };

  const handleStartLiveScreenClick = async () => {
    setLocalError(null);
    const quiz = await ensureActiveQuiz('Live Screen Study', 'Screen Cast');
    await onStartScreenCapture(screenIntervalSec, quiz.id);
  };

  const activeJobs = queue.filter((j) => j.status === 'queued' || j.status === 'analyzing');
  const recentJobs = queue.slice(0, 6);

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pt-4 pb-28 sm:px-6 lg:px-8 lg:pb-24">
      {/* Header + Pomodoro Focus Sprint */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white [text-wrap:balance]">
            {activeQuiz ? activeQuiz.title : 'Study Capture Workspace'}
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-indigo-200/75 sm:text-sm">
            Capture Screen Study, scan book pages on demand with Camera &ldquo;Scan It&rdquo;, or upload photos &amp; videos — AI extracts questions in the exact same language as your material.
          </p>
        </div>

        <div className="glass-card flex shrink-0 items-center gap-2 self-start rounded-2xl px-3 py-2">
          <Clock className="h-4 w-4 text-purple-400" aria-hidden="true" />
          <span
            aria-label="Focus timer"
            className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white"
          >
            {formatTimer(pomodoroSeconds)}
          </span>
          <button
            type="button"
            onClick={() => setPomodoroRunning((r) => !r)}
            aria-label={pomodoroRunning ? 'Pause focus timer' : 'Start focus timer'}
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-200 hover:text-slate-900 dark:text-indigo-200 dark:hover:bg-purple-900/50 dark:hover:text-white"
          >
            {pomodoroRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setPomodoroRunning(false);
              setPomodoroSeconds(25 * 60);
            }}
            aria-label="Reset focus timer to 25 minutes"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:text-indigo-300/70 dark:hover:bg-purple-900/50 dark:hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 3-Card Quick Capture Launcher: Screen Study | Camera Study | Upload Material */}
      <div className="mb-5 grid grid-cols-3 gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() =>
            isCapturingScreen ? onStopScreenCapture() : void handleStartLiveScreenClick()
          }
          className={`glass-card flex flex-col items-center justify-center rounded-2xl p-3 text-center transition-all hover:border-cyan-400/70 sm:p-4 ${
            isCapturingScreen ? 'border-cyan-400 ring-1 ring-cyan-400/50' : ''
          }`}
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-600/20 text-purple-500 dark:text-purple-300">
            <Monitor className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="mt-2 text-xs font-semibold text-slate-900 dark:text-white">
            {isCapturingScreen ? 'Stop Screen' : 'Screen Study'}
          </span>
          <span className="mt-0.5 text-[10px] text-slate-500 dark:text-indigo-200/70">
            {isCapturingScreen ? 'Capturing live' : 'Auto slide scan'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => (cameraOpen ? handleCloseCamera() : void handleOpenCamera())}
          className={`glass-card flex flex-col items-center justify-center rounded-2xl p-3 text-center transition-all hover:border-cyan-400/70 sm:p-4 ${
            cameraOpen ? 'border-cyan-400 ring-1 ring-cyan-400/50' : ''
          }`}
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 text-sky-500 dark:text-cyan-300">
            <Camera className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="mt-2 text-xs font-semibold text-slate-900 dark:text-white">
            {cameraOpen ? 'Close Camera' : 'Camera Study'}
          </span>
          <span className="mt-0.5 text-[10px] text-slate-500 dark:text-indigo-200/70">
            {cameraOpen ? 'Tap Scan It' : 'Books & notes'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => photoInputRef.current?.click()}
          className="glass-card flex flex-col items-center justify-center rounded-2xl p-3 text-center transition-all hover:border-emerald-400/70 sm:p-4"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-500 dark:text-emerald-300">
            <ImagePlus className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="mt-2 text-xs font-semibold text-slate-900 dark:text-white">
            Upload Material
          </span>
          <span className="mt-0.5 text-[10px] text-slate-500 dark:text-indigo-200/70">
            Photos &amp; videos
          </span>
        </button>
      </div>

      {/* Session Metadata Strip */}
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label
            htmlFor="session-title-input"
            className="mb-1 block text-xs font-medium text-slate-600 dark:text-indigo-200/80"
          >
            Quiz File Name
          </label>
          <input
            id="session-title-input"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => {
              if (activeQuiz && title.trim() && title.trim() !== activeQuiz.title) {
                void onCreateOrUpdateSession({ title: title.trim(), subject });
              }
            }}
            placeholder="e.g., Organic Chemistry Ch. 4"
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-purple-500 focus:outline-none dark:border-purple-500/25 dark:bg-[#120e34] dark:text-white"
          />
        </div>

        <div>
          <label
            htmlFor="session-subject-select"
            className="mb-1 block text-xs font-medium text-slate-600 dark:text-indigo-200/80"
          >
            Subject
          </label>
          <select
            id="session-subject-select"
            value={subject}
            onChange={(e) => {
              const nextSubj = e.target.value;
              setSubject(nextSubj);
              if (activeQuiz) {
                void onCreateOrUpdateSession({
                  title: title.trim() || activeQuiz.title,
                  subject: nextSubj,
                });
              }
            }}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-purple-500 focus:outline-none dark:border-purple-500/25 dark:bg-[#120e34] dark:text-white"
          >
            {SUBJECT_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Error Alert */}
      {(localError || captureError) && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{localError || captureError}</span>
        </div>
      )}

      {/* MANUAL CAMERA PAGE SCANNER PANEL ("Scan It" on demand — zero wasted API calls) */}
      {cameraOpen && (
        <section
          aria-label="Study with Camera page scanner"
          className="mb-6 overflow-hidden rounded-3xl border border-cyan-400/50 bg-[#0b0822] p-4 text-white shadow-[0_12px_32px_rgba(34,211,238,0.2)]"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Scan className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              <span className="text-xs font-semibold text-white">
                Camera Ready · Point at your page and tap &ldquo;Scan It&rdquo;
              </span>
              {cameraScansCount > 0 && (
                <span className="font-mono text-[11px] text-cyan-300">
                  · {cameraScansCount} page{cameraScansCount > 1 ? 's' : ''} scanned
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleCloseCamera}
              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
            >
              Close Camera
            </button>
          </div>
          <video
            ref={cameraVideoRef}
            playsInline
            muted
            className="max-h-72 w-full rounded-2xl bg-black object-contain"
          />
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              {lastCameraPreview && (
                <img
                  src={lastCameraPreview}
                  alt="Last scanned textbook page"
                  referrerPolicy="no-referrer"
                  className="h-11 w-16 shrink-0 rounded-lg border border-cyan-400/40 object-cover"
                />
              )}
              <p className="text-[11px] text-indigo-200/80">
                No automatic scanning runs in the background. Only the page in front of the camera when you tap <strong className="text-white">Scan It</strong> is sent to AI.
              </p>
            </div>
            <button
              type="button"
              disabled={cameraScanningNow}
              onClick={() => void scanCameraFrameNow()}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 via-purple-600 to-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-[0_0_24px_rgba(34,211,238,0.45)] transition-transform hover:scale-[1.02] active:scale-95 disabled:opacity-60 whitespace-nowrap"
            >
              {cameraScanningNow ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Scan className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{cameraScanningNow ? 'Scanning...' : 'Scan It'}</span>
            </button>
          </div>
        </section>
      )}

      {/* Primary Focal Panel: Background Screen / Lecture Capture */}
      <section
        aria-label="Live background study capture"
        className="glass-card mb-6 rounded-3xl p-5"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Monitor className="h-4 w-4 text-purple-500 dark:text-cyan-400" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Screen Study &amp; Background Lecture Capture
              </h2>
              {isCapturingScreen && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-600 dark:text-cyan-300">
                  <span className="h-2 w-2 rounded-full bg-cyan-400" />
                  Scanning every {screenIntervalSec}s
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-indigo-200/75">
              Share your YouTube class, coaching video, or PDF tab once. Only changed slides are sent to AI and saved as exam questions in the same language as the slide.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isCapturingScreen ? (
              <>
                <label htmlFor="capture-interval-select" className="sr-only">
                  Capture interval
                </label>
                <select
                  id="capture-interval-select"
                  value={screenIntervalSec}
                  onChange={(e) => onChangeScreenInterval(Number(e.target.value))}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 dark:border-purple-500/25 dark:bg-[#0d0a26] dark:text-indigo-100"
                >
                  <option value={10}>Every 10s</option>
                  <option value={15}>Every 15s</option>
                  <option value={20}>Every 20s</option>
                  <option value={30}>Every 30s</option>
                  <option value={60}>Every 60s</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleStartLiveScreenClick()}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:from-purple-500 hover:to-indigo-500 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Start Screen Study</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void onSnapScreenFrameNow()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap dark:border-purple-500/35 dark:bg-[#16123d] dark:text-white"
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Snap Now</span>
                </button>
                <button
                  type="button"
                  onClick={onStopScreenCapture}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap"
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Stop Capture</span>
                </button>
              </>
            )}
          </div>
        </div>

        {lastCapturedPreview && (
          <div className="mt-4 flex items-center gap-3 border-t border-slate-200/80 pt-3 dark:border-purple-500/20">
            <img
              src={lastCapturedPreview}
              alt="Latest captured study screen frame"
              referrerPolicy="no-referrer"
              className="h-14 w-24 rounded-lg border border-slate-200 object-cover dark:border-purple-500/30"
            />
            <div className="text-xs text-slate-600 dark:text-indigo-200/80">
              <p className="font-semibold text-slate-900 dark:text-white">
                Latest background frame captured
              </p>
              <p>Keep studying — new Hindi questions are appended automatically without duplicates.</p>
            </div>
          </div>
        )}
      </section>

      {/* Study Composer: Multi-Photo Gallery, Lecture Video & Notes */}
      <form
        ref={uploadSectionRef}
        onSubmit={(e) => void handleExtractSubmit(e)}
        className="glass-card mb-6 rounded-3xl p-4 sm:p-5"
      >
        <label htmlFor="study-notes-textarea" className="sr-only">
          Paste study notes, textbook text, or lecture transcript
        </label>
        <textarea
          id="study-notes-textarea"
          rows={4}
          value={notesText}
          onChange={(e) => setNotesText(e.target.value)}
          placeholder="Paste textbook paragraphs, handwritten note transcripts, or attach multiple gallery photos & lecture videos below to generate Hindi CBT questions..."
          className="w-full resize-y bg-transparent text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-indigo-300/50"
        />

        {stagedImages.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2.5 border-t border-slate-200/70 pt-3 dark:border-purple-500/20">
            {stagedImages.map((img, idx) => (
              <div
                key={`${img.label}-${idx}`}
                className="group relative h-20 w-28 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-purple-500/30 dark:bg-[#0d0a26]"
              >
                <img
                  src={img.previewUrl}
                  alt={img.label}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() =>
                    setStagedImages((prev) => prev.filter((_, itemIdx) => itemIdx !== idx))
                  }
                  aria-label={`Remove ${img.label}`}
                  className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-md bg-slate-900/80 text-white hover:bg-rose-600"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-3 dark:border-purple-500/20">
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="hidden"
              onChange={(e) => {
                void handlePhotoFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              disabled={isPreparingMedia}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap dark:text-indigo-100 dark:hover:bg-purple-900/40"
            >
              <ImagePlus className="h-4 w-4 text-emerald-500" aria-hidden="true" />
              <span>Add Photos (Multi)</span>
            </button>

            <input
              ref={videoInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              className="hidden"
              onChange={(e) => {
                void handleVideoFile(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => videoInputRef.current?.click()}
              disabled={isPreparingMedia}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap dark:text-indigo-100 dark:hover:bg-purple-900/40"
            >
              <Film className="h-4 w-4 text-purple-400" aria-hidden="true" />
              <span>Upload Video</span>
            </button>

            <button
              type="button"
              onClick={() => void handleOpenCamera()}
              disabled={isPreparingMedia}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap dark:text-indigo-100 dark:hover:bg-purple-900/40"
            >
              <Camera className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              <span>Scan with Camera</span>
            </button>
          </div>

          <button
            type="submit"
            disabled={isPreparingMedia}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-2.5 text-xs font-semibold text-white transition-all hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50 whitespace-nowrap"
          >
            {isPreparingMedia ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Extract Questions</span>
          </button>
        </div>
      </form>

      {/* Sample Study Diagrams */}
      <div className="mb-7">
        <p className="mb-2.5 text-xs font-semibold text-slate-500 dark:text-indigo-200/75">
          Try instant diagram OCR &amp; AI extraction with sample sheets
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {SAMPLE_STUDY_SHEETS.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => void handleUseSampleSheet(sample)}
              className="glass-card flex items-center gap-3 rounded-2xl p-2.5 text-left transition-all hover:border-purple-400/70"
            >
              <div className="h-14 w-20 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-[#0d0a26]">
                <img
                  src={sample.imageUrl}
                  alt={sample.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                  {sample.title}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-indigo-200/70">
                  {sample.subject} · {sample.caption}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Background Queue Status */}
      {recentJobs.length > 0 && (
        <section aria-label="Background extraction activity" className="mb-7">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-700 dark:text-indigo-200">
              Background Extraction Activity
            </h2>
            {activeJobs.length > 0 && (
              <span className="font-mono text-xs tabular-nums text-cyan-500 dark:text-cyan-300">
                {activeJobs.length} processing...
              </span>
            )}
          </div>
          <ul className="glass-card divide-y divide-slate-200/70 rounded-2xl dark:divide-purple-500/20">
            {recentJobs.map((job) => (
              <li key={job.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                <div className="flex min-w-0 items-center gap-2.5">
                  {job.status === 'analyzing' || job.status === 'queued' ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-cyan-400" aria-hidden="true" />
                  ) : job.status === 'done' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" aria-hidden="true" />
                  )}
                  <span className="truncate font-medium text-slate-800 dark:text-white">
                    {job.label}
                  </span>
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                  {job.status === 'done' && (job.modelLabel || job.modelUsed) && (
                    <span
                      title={job.modelUsed}
                      className="rounded-md border border-slate-200/80 bg-slate-100/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:border-purple-500/25 dark:bg-[#130f33] dark:text-cyan-300/90"
                    >
                      {job.modelLabel || job.modelUsed}
                    </span>
                  )}
                  <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-indigo-200/75">
                    {job.status === 'done'
                      ? `+${job.addedCount ?? 0} questions`
                      : job.status === 'error'
                        ? job.errorMessage ?? 'Failed'
                        : 'Extracting...'}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Collected Questions List */}
      <section aria-label="Collected questions in quiz file">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Extracted Questions ({activeQuiz?.questions.length ?? 0})
            </h2>
            <p className="text-xs text-slate-500 dark:text-indigo-200/75">
              Extracted questions match your study material&apos;s language and are ready for CBT practice.
            </p>
          </div>
          {activeQuiz && activeQuiz.questions.length > 0 && (
            <button
              type="button"
              onClick={onGoToQuiz}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:from-purple-500 hover:to-indigo-500 whitespace-nowrap"
            >
              <span>Launch CBT Quiz</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {!activeQuiz || activeQuiz.questions.length === 0 ? (
          <div className="glass-card rounded-3xl border-dashed px-6 py-10 text-center">
            <FileText className="mx-auto h-7 w-7 text-purple-400" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-white">
              No questions captured in this session yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-indigo-200/70">
              Start Screen Study, Camera Auto-Scan, drop textbook photos/videos, or paste study notes above.
            </p>
          </div>
        ) : (
          <ol className="glass-card divide-y divide-slate-200/70 rounded-3xl dark:divide-purple-500/20">
            {activeQuiz.questions.map((q, idx) => (
              <li
                key={q.id}
                className="flex items-start justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-slate-50/70 dark:hover:bg-purple-900/20"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-devanagari text-sm font-medium text-slate-900 dark:text-white">
                    <span className="mr-2 font-mono text-xs tabular-nums text-purple-400">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    {formatMathAndChemistry(q.question)}
                  </p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-indigo-200/70">
                    <span>{q.conceptTag}</span>
                    <span aria-hidden="true">·</span>
                    <span>{q.importance === 'high' ? 'Exam Important' : 'Core Concept'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{q.sourceLabel}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onDeleteQuestion(q.id)}
                  aria-label={`Delete question ${idx + 1}`}
                  className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
