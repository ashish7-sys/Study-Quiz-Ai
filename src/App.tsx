import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { AlertCircle, Bell, Check, Cloud, Loader2, Menu, X } from 'lucide-react';
import type {
  AiChatMessage,
  AppSettings,
  ExtractionQueueItem,
  NotificationItem,
  QuizAttemptSummary,
  QuizFile,
  ReviewRating,
  SourceType,
  StudyProfileStats,
  WorkspaceTab,
} from './types';
import { api } from './services/api';
import { auth, signOutFirebase } from './firebase';
import {
  computeQuizFingerprintId,
  deleteMyQuizFromCloud,
  ensureCloudUserProfile,
  publishSharedQuizOnceToCloud,
  subscribeCloudMyQuizzes,
  subscribeCloudSharedQuizzes,
  syncMyQuizToCloud,
  unpublishSharedQuizFromCloud,
} from './services/firestoreSync';
import { computeSpacedRepetition, evaluateCbtQuiz } from './utils/quizLogic';
import {
  captureFrameFromVideoElement,
  computeFrameChangeScore,
  type CapturedImagePayload,
} from './utils/mediaCapture';
import { Sidebar } from './components/Sidebar';
import { HomeDashboard } from './components/HomeDashboard';
import { BottomNav } from './components/BottomNav';
import { FloatingQuestionFinder } from './components/FloatingQuestionFinder';
import { MyQuizzesView } from './components/MyQuizzesView';
import { StudyCaptureWorkspace } from './components/StudyCaptureWorkspace';
import { QuizRunner } from './components/QuizRunner';
import { FlashcardsView } from './components/FlashcardsView';
import { WeakBankView } from './components/WeakBankView';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import { SettingsView } from './components/SettingsView';
import { AdminVaultModal } from './components/AdminVaultModal';
import { FirstRunNameModal } from './components/FirstRunNameModal';
import { StudyQuizLogoMark } from './components/MascotAndIcons';
import { AiStudyChatView } from './components/AiStudyChatView';
import { QuizPerformanceModal } from './components/QuizPerformanceModal';
import { AuthWelcomeScreen } from './components/AuthWelcomeScreen';

const USER_NAME_STORAGE_KEY = 'studyvault_user_name';
const USER_CLASS_STORAGE_KEY = 'studyvault_user_class';
const PROFILE_ONBOARDED_PREFIX = 'studyquiz_profile_onboarded_';
const TOOLTIP_DISMISSED_KEY = 'studyquiz_finder_tooltip_dismissed';
const FINDER_PERMISSION_GRANTED_KEY = 'studyquiz_finder_permission_granted';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  aiModel: 'gemini-3.5-flash-lite',
  questionsPerCapture: 4,
  captureIntervalSec: 20,
  cameraAutoScanIntervalSec: 8,
  autoDetectChangesOnly: true,
  orbIdleTimeoutSec: 5,
  orbIdleOpacity: 0.1,
  orbSize: 'md',
  orbGlowEnabled: true,
  notificationsEnabled: true,
  autoShareQuizzes: true,
};

export default function App() {
  const [quizzes, setQuizzes] = useState<QuizFile[]>([]);
  const [stats, setStats] = useState<StudyProfileStats | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Firebase Auth & Real-Time Firestore Cloud Sync state
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  // Session-only skip flags (intentionally NOT persisted to localStorage so login appears again next open)
  const [skippedAuthThisSession, setSkippedAuthThisSession] = useState(false);
  const [bypassUnverifiedThisSession, setBypassUnverifiedThisSession] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudMyQuizzes, setCloudMyQuizzes] = useState<QuizFile[]>([]);
  const [cloudSharedQuizzes, setCloudSharedQuizzes] = useState<QuizFile[]>([]);
  const cloudMigratedUidRef = useRef<string | null>(null);

  const isCloudAuthenticated = Boolean(firebaseUser && firebaseUser.emailVerified);

  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);
  // Past Performance Modal target quiz ID (opened by clicking an attempted quiz's green tick mark)
  const [performanceQuizId, setPerformanceQuizId] = useState<string | null>(null);
  // Transient Weak Bank practice CBT session (never saved to My Quizzes or Others' Quizzes)
  const [ephemeralWeakQuiz, setEphemeralWeakQuiz] = useState<QuizFile | null>(null);
  // Launch onto the futuristic mobile-first Home Page
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('home');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Capture focus mode passed from Home Quick Actions (Camera / Photos / Screen)
  const [captureInitialFocus, setCaptureInitialFocus] = useState<'screen' | 'camera' | 'photos' | null>(
    null
  );

  // One-time onboarding name modal
  const [showNameModal, setShowNameModal] = useState(false);

  // Notifications popover
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([
    {
      id: 'notif-welcome',
      title: 'Hindi CBT Engine Ready',
      message: 'Tap the central + button anytime to activate the Floating AI Question Finder.',
      timestamp: new Date().toISOString(),
      read: false,
    },
  ]);

  // Admin vault modal (token kept strictly in React memory)
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  // Background extraction queue
  const [queue, setQueue] = useState<ExtractionQueueItem[]>([]);

  // Gemini-style AI Study Chat state (preserved across tab switches)
  const [chatMessages, setChatMessages] = useState<AiChatMessage[]>([]);

  // Floating AI Question Finder & Live Screen Capture State
  const [orbVisible, setOrbVisible] = useState(false);
  const [finderPermissionOpen, setFinderPermissionOpen] = useState(false);
  const [showFinderTooltip, setShowFinderTooltip] = useState(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem(TOOLTIP_DISMISSED_KEY) !== '1';
  });
  const [isCapturingScreen, setIsCapturingScreen] = useState(false);
  const [captureTargetQuizId, setCaptureTargetQuizId] = useState<string | null>(null);
  const [lastCapturedPreview, setLastCapturedPreview] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [finderExtractedCount, setFinderExtractedCount] = useState(0);
  const [finderSkippedUnchanged, setFinderSkippedUnchanged] = useState(0);

  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenTimerRef = useRef<number | null>(null);
  const frameCounterRef = useRef<number>(0);
  const lastScreenFingerprintRef = useRef<number[] | null>(null);
  const lastAutoScreenCaptureAtRef = useRef<number>(0);
  const isDark = settings.theme === 'dark';

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  const pushNotification = useCallback(
    (title: string, message: string, quizId?: string) => {
      if (!settings.notificationsEnabled) return;
      setNotifications((prev) => [
        {
          id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          title,
          message,
          timestamp: new Date().toISOString(),
          read: false,
          quizId,
        },
        ...prev.slice(0, 14),
      ]);
    },
    [settings.notificationsEnabled]
  );

  const fetchInitialData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.listQuizzes();
      setQuizzes(data.quizzes);
      setStats(data.stats);
      if (data.settings) {
        setSettings(data.settings);
      }

      const savedLocalName = window.localStorage.getItem(USER_NAME_STORAGE_KEY)?.trim() || '';
      const savedLocalClass = window.localStorage.getItem(USER_CLASS_STORAGE_KEY)?.trim() || '';
      const serverName = data.stats.userName?.trim() || '';
      const serverClass = data.stats.studentClass?.trim() || '';
      const params = new URLSearchParams(window.location.search);
      const autostart = params.get('autostart') === '1';

      if (serverName) {
        window.localStorage.setItem(USER_NAME_STORAGE_KEY, serverName);
        if (serverClass) {
          window.localStorage.setItem(USER_CLASS_STORAGE_KEY, serverClass);
          setShowNameModal(false);
        } else if (savedLocalClass) {
          setShowNameModal(false);
          void api
            .saveUserProfile({ studentClass: savedLocalClass })
            .then((res) => setStats(res.stats))
            .catch(() => {});
        } else {
          // Existing user has name saved, don't nag again unless they want to set class in Settings
          setShowNameModal(false);
        }
      } else if (savedLocalName) {
        setShowNameModal(false);
        void api
          .saveUserProfile({
            userName: savedLocalName,
            ...(savedLocalClass ? { studentClass: savedLocalClass } : {}),
          })
          .then((res) => setStats(res.stats))
          .catch(() => {});
      } else if (!autostart) {
        setShowNameModal(true);
      }

      if (data.quizzes.length > 0) {
        const firstOwn = data.quizzes.find((q) => !q.isCommunity) ?? data.quizzes[0];
        setActiveQuizId((prev) =>
          prev && data.quizzes.some((q) => q.id === prev) ? prev : firstOwn.id
        );
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load quiz library from backend.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchInitialData();
  }, [fetchInitialData]);

  useEffect(() => {
    return () => {
      if (screenTimerRef.current !== null) {
        window.clearInterval(screenTimerRef.current);
      }
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Listen to Firebase Auth state changes
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setCloudMyQuizzes([]);
        setCloudSharedQuizzes([]);
        cloudMigratedUidRef.current = null;
      }
    });
    return () => unsub();
  }, []);

  // Attach real-time Firestore listeners ONLY when auth is ready and email is verified
  useEffect(() => {
    if (!authReady || !isCloudAuthenticated || !firebaseUser) return;
    let cancelled = false;
    let unsubMine: (() => void) | null = null;
    let unsubShared: (() => void) | null = null;

    const initCloud = async () => {
      setCloudSyncing(true);
      setCloudError(null);
      try {
        const alreadyOnboarded =
          window.localStorage.getItem(`${PROFILE_ONBOARDED_PREFIX}${firebaseUser.uid}`) === '1';
        const cloudProfile = await ensureCloudUserProfile(firebaseUser, {
          userName: stats?.userName || firebaseUser.displayName,
          studentClass: stats?.studentClass || 'All Classes',
          streakDays: stats?.streakDays ?? 1,
          theme: settings.theme,
          autoShareQuizzes: settings.autoShareQuizzes,
        });
        if (cancelled) return;

        if (cloudProfile.isNewProfile && !alreadyOnboarded) {
          // Brand-new login: ask for Name & optional Class once right after signing in
          setShowNameModal(true);
        } else if (cloudProfile.userName) {
          // Returning cloud user: restore saved Name & Class quietly without re-asking
          window.localStorage.setItem(`${PROFILE_ONBOARDED_PREFIX}${firebaseUser.uid}`, '1');
          window.localStorage.setItem(USER_NAME_STORAGE_KEY, cloudProfile.userName);
          if (cloudProfile.studentClass) {
            window.localStorage.setItem(USER_CLASS_STORAGE_KEY, cloudProfile.studentClass);
          }
          if (cloudProfile.userName !== stats?.userName) {
            void api
              .saveUserProfile({
                userName: cloudProfile.userName,
                studentClass: cloudProfile.studentClass,
              })
              .then((r) => setStats(r.stats))
              .catch(() => {});
          }
          setShowNameModal(false);
        }

        unsubMine = subscribeCloudMyQuizzes(
          firebaseUser,
          (items) => {
            if (!cancelled) setCloudMyQuizzes(items);
          },
          (err) => {
            if (!cancelled) setCloudError(err.message);
          }
        );

        unsubShared = subscribeCloudSharedQuizzes(
          firebaseUser,
          (items) => {
            if (!cancelled) setCloudSharedQuizzes(items);
          },
          (err) => {
            if (!cancelled) setCloudError(err.message);
          }
        );
      } catch (err) {
        if (!cancelled) {
          setCloudError(
            err instanceof Error ? err.message : 'Unable to sync with Firebase Firestore.'
          );
        }
      } finally {
        if (!cancelled) setCloudSyncing(false);
      }
    };

    void initCloud();

    return () => {
      cancelled = true;
      unsubMine?.();
      unsubShared?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, isCloudAuthenticated, firebaseUser?.uid]);

  // One-time migration: push existing local AI-generated quizzes up to Firestore on verified sign-in
  useEffect(() => {
    if (!authReady || !isCloudAuthenticated || !firebaseUser || loading) return;
    if (cloudMigratedUidRef.current === firebaseUser.uid) return;
    cloudMigratedUidRef.current = firebaseUser.uid;

    const localOwnQuizzes = quizzes.filter(
      (q) =>
        !q.isCommunity &&
        !q.isWeakPractice &&
        q.sourceSummary !== 'Weak Bank Generator' &&
        q.questions.length > 0
    );
    if (localOwnQuizzes.length === 0) return;

    void (async () => {
      try {
        await ensureCloudUserProfile(firebaseUser, {
          userName: stats?.userName || firebaseUser.displayName,
          studentClass: stats?.studentClass || 'All Classes',
          streakDays: stats?.streakDays ?? 1,
          theme: settings.theme,
          autoShareQuizzes: settings.autoShareQuizzes,
        });
        for (const q of localOwnQuizzes) {
          await syncMyQuizToCloud(firebaseUser, q, {
            userName: stats?.userName,
            studentClass: stats?.studentClass,
          });
          if (q.isShared) {
            await publishSharedQuizOnceToCloud(
              firebaseUser,
              q,
              stats?.studentClass || 'All Classes',
              stats?.userName
            );
          }
        }
      } catch (err) {
        console.warn('Initial cloud quiz migration warning:', err);
      }
    })();
  }, [authReady, isCloudAuthenticated, firebaseUser, loading, quizzes, settings.autoShareQuizzes, settings.theme, stats?.streakDays, stats?.studentClass, stats?.userName]);

  // Merge cloud & local quizzes cleanly so My Quizzes and multi-user Others' Quizzes stay in sync
  const mergedQuizzes = useMemo<QuizFile[]>(() => {
    if (!isCloudAuthenticated) return quizzes;

    const myMap = new Map<string, QuizFile>();
    for (const q of cloudMyQuizzes) {
      myMap.set(q.id, q);
    }
    for (const q of quizzes) {
      if (q.isCommunity || q.isWeakPractice || q.sourceSummary === 'Weak Bank Generator') continue;
      const existing = myMap.get(q.id);
      if (
        !existing ||
        new Date(q.updatedAt).getTime() > new Date(existing.updatedAt).getTime()
      ) {
        myMap.set(q.id, q);
      }
    }

    const myList = Array.from(myMap.values()).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );

    const sharedSeen = new Set<string>();
    const communityList: QuizFile[] = [];
    for (const q of cloudSharedQuizzes) {
      const key = q.contentFingerprint || q.id;
      if (sharedSeen.has(key)) continue;
      sharedSeen.add(key);
      communityList.push(q);
    }
    for (const q of quizzes) {
      if (!q.isCommunity) continue;
      const key = q.contentFingerprint || q.id;
      if (sharedSeen.has(key)) continue;
      sharedSeen.add(key);
      communityList.push(q);
    }

    return [...myList, ...communityList];
  }, [cloudMyQuizzes, cloudSharedQuizzes, isCloudAuthenticated, quizzes]);

  // Recompute live dashboard/Weak Bank stats across merged cloud + local personal quizzes
  const effectiveStats = useMemo<StudyProfileStats | null>(() => {
    if (!stats) return null;
    if (!isCloudAuthenticated) return stats;
    const nowMs = Date.now();
    const own = mergedQuizzes.filter((q) => !q.isCommunity && !q.isWeakPractice);
    let totalQuestions = 0;
    let weakQuestionsCount = 0;
    let bookmarkedCount = 0;
    let masteredCount = 0;
    let dueFlashcardsCount = 0;
    let totalAttempts = 0;

    for (const quiz of own) {
      totalAttempts += quiz.attemptHistory.length;
      for (const q of quiz.questions) {
        totalQuestions += 1;
        if (q.bookmarked) bookmarkedCount += 1;
        const isWeak =
          q.lastAnsweredCorrect === false ||
          ((q.skippedCount ?? 0) > 0 && q.lastAnsweredCorrect !== true);
        if (isWeak) weakQuestionsCount += 1;
        if (q.lastAnsweredCorrect === true && q.attempts > 0) masteredCount += 1;
        if (new Date(q.spacedRepetition.nextReviewAt).getTime() <= nowMs) {
          dueFlashcardsCount += 1;
        }
      }
    }

    return {
      ...stats,
      userName: stats.userName || firebaseUser?.displayName || null,
      totalQuizzes: own.length,
      totalQuestions,
      weakQuestionsCount,
      bookmarkedCount,
      masteredCount,
      dueFlashcardsCount,
      totalAttempts,
    };
  }, [firebaseUser?.displayName, isCloudAuthenticated, mergedQuizzes, stats]);

  const pushQuizToCloud = useCallback(
    async (quiz: QuizFile, publishIfShared = true) => {
      if (!isCloudAuthenticated || !firebaseUser || quiz.isCommunity || quiz.isWeakPractice) return;
      try {
        await ensureCloudUserProfile(firebaseUser, {
          userName: stats?.userName || firebaseUser.displayName,
          studentClass: stats?.studentClass || 'All Classes',
          streakDays: stats?.streakDays ?? 1,
          theme: settings.theme,
          autoShareQuizzes: settings.autoShareQuizzes,
        });
        await syncMyQuizToCloud(firebaseUser, quiz, {
          userName: stats?.userName,
          studentClass: stats?.studentClass,
        });
        if (publishIfShared && quiz.isShared && quiz.questions.length > 0) {
          await publishSharedQuizOnceToCloud(
            firebaseUser,
            quiz,
            stats?.studentClass || 'All Classes',
            stats?.userName
          );
        }
      } catch (err) {
        setCloudError(
          err instanceof Error ? err.message : 'Cloud sync failed for this quiz.'
        );
      }
    },
    [firebaseUser, isCloudAuthenticated, settings.autoShareQuizzes, settings.theme, stats?.streakDays, stats?.studentClass, stats?.userName]
  );

  const handleAuthComplete = useCallback(
    (user: FirebaseUser) => {
      setFirebaseUser(user);
      setSkippedAuthThisSession(false);
      if (user.emailVerified) {
        setBypassUnverifiedThisSession(false);
        pushNotification(
          'Cloud Sync Connected',
          `Signed in as ${user.displayName || user.email}. My Quizzes & Others' Quizzes are saved in the cloud.`
        );
      }
      const alreadyOnboarded =
        window.localStorage.getItem(`${PROFILE_ONBOARDED_PREFIX}${user.uid}`) === '1';
      const savedLocalName = window.localStorage.getItem(USER_NAME_STORAGE_KEY)?.trim() || '';
      if (!alreadyOnboarded && !savedLocalName) {
        setShowNameModal(true);
      }
    },
    [pushNotification]
  );

  const handleSignOutGoogle = useCallback(async () => {
    setCloudSyncing(true);
    setCloudError(null);
    try {
      await signOutFirebase();
      setSkippedAuthThisSession(false);
      setBypassUnverifiedThisSession(false);
      pushNotification('Signed Out', 'You have signed out safely.');
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Could not sign out.');
    } finally {
      setCloudSyncing(false);
    }
  }, [pushNotification]);

  const activeQuiz = useMemo(
    () => mergedQuizzes.find((q) => q.id === activeQuizId) ?? null,
    [mergedQuizzes, activeQuizId]
  );

  const upsertQuizInState = useCallback((updated: QuizFile) => {
    setQuizzes((prev) => {
      const exists = prev.some((q) => q.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev
        .map((q) => (q.id === updated.id ? updated : q))
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    });
  }, []);

  const handleSaveProfile = async (name: string, studentClass: string) => {
    const normalizedClass = studentClass.trim() || 'All Classes';
    const res = await api.saveUserProfile({ userName: name, studentClass: normalizedClass });
    window.localStorage.setItem(USER_NAME_STORAGE_KEY, name);
    window.localStorage.setItem(USER_CLASS_STORAGE_KEY, normalizedClass);
    if (firebaseUser) {
      window.localStorage.setItem(`${PROFILE_ONBOARDED_PREFIX}${firebaseUser.uid}`, '1');
    }
    setStats(res.stats);
    setShowNameModal(false);
    if (isCloudAuthenticated && firebaseUser) {
      void ensureCloudUserProfile(firebaseUser, {
        userName: name,
        studentClass: normalizedClass,
        streakDays: res.stats.streakDays,
        theme: settings.theme,
        autoShareQuizzes: settings.autoShareQuizzes,
      }).catch((err) => setCloudError(err instanceof Error ? err.message : 'Cloud profile sync failed.'));
    }
  };

  const handleResetProfile = async () => {
    const res = await api.resetUserName();
    window.localStorage.removeItem(USER_NAME_STORAGE_KEY);
    window.localStorage.removeItem(USER_CLASS_STORAGE_KEY);
    if (firebaseUser) {
      window.localStorage.removeItem(`${PROFILE_ONBOARDED_PREFIX}${firebaseUser.uid}`);
    }
    setStats(res.stats);
    setShowNameModal(true);
  };

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const nextMerged = { ...settings, ...patch };
    setSettings(nextMerged);
    try {
      const res = await api.updateSettings(patch);
      setSettings(res.settings);
    } catch {
      // keep optimistic state if transient failure
    }
    if (
      isCloudAuthenticated &&
      firebaseUser &&
      (patch.theme !== undefined || patch.autoShareQuizzes !== undefined)
    ) {
      void ensureCloudUserProfile(firebaseUser, {
        userName: stats?.userName || firebaseUser.displayName,
        studentClass: stats?.studentClass || 'All Classes',
        theme: nextMerged.theme,
        autoShareQuizzes: nextMerged.autoShareQuizzes,
      }).catch(() => {});
    }
  };

  const handleToggleTheme = () => {
    void handleUpdateSettings({ theme: isDark ? 'light' : 'dark' });
  };

  const handleEnqueueExtraction = useCallback(
    async (payload: {
      quizId: string;
      sourceType: SourceType;
      sourceLabel: string;
      studyText?: string;
      images?: CapturedImagePayload[];
      questionCount?: number;
      manual?: boolean;
    }) => {
      const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setQueue((prev) => [
        {
          id: jobId,
          label: payload.sourceLabel,
          sourceType: payload.sourceType,
          status: 'analyzing',
          timestamp: new Date().toISOString(),
        },
        ...prev,
      ]);

      try {
        const res = await api.extractQuestions(payload.quizId, {
          sourceType: payload.sourceType,
          sourceLabel: payload.sourceLabel,
          studyText: payload.studyText,
          questionCount: payload.questionCount ?? settings.questionsPerCapture,
          manual: payload.manual,
          images: payload.images?.map((img) => ({
            mimeType: img.mimeType,
            data: img.data,
            label: img.label,
          })),
        });

        upsertQuizInState(res.quiz);
        setStats(res.stats);
        void pushQuizToCloud(res.quiz, true);
        if (payload.sourceType === 'screen') {
          setFinderExtractedCount((c) => c + res.addedQuestions.length);
        }
        setQueue((prev) =>
          prev.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  status: 'done',
                  addedCount: res.addedQuestions.length,
                  modelUsed: res.modelUsed,
                  modelLabel: res.modelLabel,
                }
              : j
          )
        );
        if (res.addedQuestions.length > 0) {
          pushNotification(
            `+${res.addedQuestions.length} Questions Saved`,
            `Added to "${res.quiz.title}" from ${payload.sourceLabel}${
              res.modelLabel ? ` via ${res.modelLabel}` : ''
            }.`,
            res.quiz.id
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Extraction failed.';
        setQueue((prev) =>
          prev.map((j) => (j.id === jobId ? { ...j, status: 'error', errorMessage: msg } : j))
        );
        setCaptureError(msg);
      }
    },
    [pushNotification, pushQuizToCloud, settings.questionsPerCapture, upsertQuizInState]
  );

  const stopScreenCapture = useCallback((keepOrbVisible = false) => {
    if (screenTimerRef.current !== null) {
      window.clearInterval(screenTimerRef.current);
      screenTimerRef.current = null;
    }
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = null;
    }
    lastScreenFingerprintRef.current = null;
    setIsCapturingScreen(false);
    if (!keepOrbVisible) {
      setOrbVisible(false);
      setCaptureTargetQuizId(null);
    }
  }, []);

  const snapCurrentScreenFrame = useCallback(
    async (explicitQuizId?: string, force = false) => {
      const video = screenVideoRef.current;
      const targetId = explicitQuizId ?? captureTargetQuizId ?? activeQuizId;
      if (!video || !targetId) return;

      // Minimum 5-second cooldown between automatic screen captures so free-tier RPM is never flooded
      const nowMs = Date.now();
      if (!force && nowMs - lastAutoScreenCaptureAtRef.current < 5000) {
        return;
      }

      frameCounterRef.current += 1;
      const nowTime = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      const label = `Screen Capture #${frameCounterRef.current} (${nowTime})`;
      const frame = captureFrameFromVideoElement(video, label);
      if (!frame) return;

      // Smart change detection: skip sending unchanged frames to save API calls & prevent duplicates
      if (!force && settings.autoDetectChangesOnly) {
        const changeScore = computeFrameChangeScore(
          lastScreenFingerprintRef.current,
          frame.fingerprint
        );
        if (changeScore < 0.065) {
          setFinderSkippedUnchanged((c) => c + 1);
          return;
        }
      }

      if (!force) {
        lastAutoScreenCaptureAtRef.current = nowMs;
      }
      lastScreenFingerprintRef.current = frame.fingerprint ?? null;
      setLastCapturedPreview(frame.previewUrl);
      await handleEnqueueExtraction({
        quizId: targetId,
        sourceType: 'screen',
        sourceLabel: label,
        images: [frame],
        questionCount: Math.min(4, settings.questionsPerCapture),
        manual: force,
      });
    },
    [
      activeQuizId,
      captureTargetQuizId,
      handleEnqueueExtraction,
      settings.autoDetectChangesOnly,
      settings.questionsPerCapture,
    ]
  );

  const startScreenCapture = useCallback(
    async (intervalSec: number, quizIdOverride?: string) => {
      setCaptureError(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        setCaptureError(
          'Live browser screen sharing is not available in this mobile browser. Use Camera Auto-Scan or Add Photos to extract Hindi questions.'
        );
        setFinderPermissionOpen(true);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 5, max: 15 } },
          audio: false,
        });

        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.srcObject = stream;
        await video.play();

        let targetId = quizIdOverride ?? captureTargetQuizId ?? activeQuizId;
        if (!targetId) {
          const created = await api.createQuiz({
            title: `Live Screen Study · ${new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}`,
            subject: 'General',
            isShared: settings.autoShareQuizzes,
            sourceSummary: 'Screen Cast · AI Finder',
          });
          upsertQuizInState(created.quiz);
          setStats(created.stats);
          setActiveQuizId(created.quiz.id);
          targetId = created.quiz.id;
        }

        screenStreamRef.current = stream;
        screenVideoRef.current = video;
        frameCounterRef.current = 0;
        lastScreenFingerprintRef.current = null;
        setFinderExtractedCount(0);
        setFinderSkippedUnchanged(0);

        setCaptureTargetQuizId(targetId);
        setIsCapturingScreen(true);
        setOrbVisible(true);
        setFinderPermissionOpen(false);
        window.localStorage.setItem(FINDER_PERMISSION_GRANTED_KEY, '1');

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          videoTrack.onended = () => {
            stopScreenCapture(false);
          };
        }

        window.setTimeout(() => {
          void snapCurrentScreenFrame(targetId ?? undefined, true);
        }, 1800);

        screenTimerRef.current = window.setInterval(() => {
          void snapCurrentScreenFrame(targetId ?? undefined, false);
        }, Math.max(8, intervalSec) * 1000);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('denied')) {
          setCaptureError(
            'Screen capture permission was cancelled. Grant permission to start finding questions, or use Camera Auto-Scan / Add Photos.'
          );
        } else {
          setCaptureError(
            'Could not start browser screen sharing here. You can still use Camera Auto-Scan, Add Photos, or Upload Video.'
          );
        }
        setFinderPermissionOpen(true);
      }
    },
    [
      activeQuizId,
      captureTargetQuizId,
      settings.autoShareQuizzes,
      snapCurrentScreenFrame,
      stopScreenCapture,
      upsertQuizInState,
    ]
  );

  const launchFinderWithoutRepeatPrompt = useCallback(() => {
    const alreadyGranted =
      window.localStorage.getItem(FINDER_PERMISSION_GRANTED_KEY) === '1';
    if (!alreadyGranted) {
      setFinderPermissionOpen(true);
      return;
    }
    if (typeof navigator.mediaDevices?.getDisplayMedia === 'function') {
      void startScreenCapture(settings.captureIntervalSec);
    } else {
      setCaptureInitialFocus('camera');
      setActiveTab('capture');
    }
  }, [settings.captureIntervalSec, startScreenCapture]);

  // Triggered by the central glowing Plus (+) button in BottomNav
  const handleCentralPlusButton = () => {
    setCaptureError(null);
    if (isCapturingScreen) {
      stopScreenCapture(false);
      return;
    }
    launchFinderWithoutRepeatPrompt();
  };

  // Triggered when tapping the Floating AI Orb itself
  const handleToggleOrbActive = () => {
    if (isCapturingScreen) {
      // Stop detection & keep orb visible in inactive state (no rotating glow)
      stopScreenCapture(true);
    } else {
      launchFinderWithoutRepeatPrompt();
    }
  };

  const handleNewSession = () => {
    setEphemeralWeakQuiz(null);
    setActiveQuizId(null);
    setActiveTab('capture');
    setCaptureError(null);
  };

  // Direct Quiz Launch: clicking any saved quiz file opens CBT Quiz directly
  const handleSelectQuiz = (quizId: string) => {
    setEphemeralWeakQuiz(null);
    setActiveQuizId(quizId);
    const chosen = mergedQuizzes.find((q) => q.id === quizId);
    if (chosen && chosen.questions.length > 0) {
      setActiveTab('quiz');
    } else {
      setActiveTab('capture');
    }
  };

  const handleCreateOrUpdateSession = async (input: {
    title: string;
    subject: string;
    sourceSummary?: string;
  }): Promise<QuizFile> => {
    if (activeQuiz && !activeQuiz.isCommunity) {
      const res = await api.updateQuiz(activeQuiz.id, {
        title: input.title,
        subject: input.subject,
      });
      upsertQuizInState(res.quiz);
      setStats(res.stats);
      void pushQuizToCloud(res.quiz, false);
      return res.quiz;
    }
    const res = await api.createQuiz({
      title: input.title,
      subject: input.subject,
      isShared: settings.autoShareQuizzes,
      sourceSummary: input.sourceSummary ?? 'Study Session',
    });
    upsertQuizInState(res.quiz);
    setStats(res.stats);
    setActiveQuizId(res.quiz.id);
    void pushQuizToCloud(res.quiz, false);
    return res.quiz;
  };

  const handleRenameQuiz = async (quizId: string, newTitle: string) => {
    const existing = mergedQuizzes.find((q) => q.id === quizId);
    try {
      const res = await api.updateQuiz(quizId, { title: newTitle });
      upsertQuizInState(res.quiz);
      setStats(res.stats);
      void pushQuizToCloud(res.quiz, false);
    } catch {
      if (existing && isCloudAuthenticated && firebaseUser) {
        const updated = { ...existing, title: newTitle, updatedAt: new Date().toISOString() };
        setCloudMyQuizzes((prev) => prev.map((q) => (q.id === quizId ? updated : q)));
        void pushQuizToCloud(updated, false);
      }
    }
  };

  const handleTogglePinQuiz = async (quizId: string, pinned: boolean) => {
    const existing = mergedQuizzes.find((q) => q.id === quizId);
    try {
      const res = await api.updateQuiz(quizId, { pinned });
      upsertQuizInState(res.quiz);
      setStats(res.stats);
      void pushQuizToCloud(res.quiz, false);
    } catch {
      if (existing && isCloudAuthenticated && firebaseUser) {
        const updated = { ...existing, pinned, updatedAt: new Date().toISOString() };
        setCloudMyQuizzes((prev) => prev.map((q) => (q.id === quizId ? updated : q)));
        void pushQuizToCloud(updated, false);
      }
    }
  };

  const handleToggleShareQuiz = async (quizId: string, isShared: boolean) => {
    const existing = mergedQuizzes.find((q) => q.id === quizId);
    let updatedQuiz: QuizFile | null = null;
    try {
      const res = await api.updateQuiz(quizId, { isShared });
      upsertQuizInState(res.quiz);
      setStats(res.stats);
      updatedQuiz = res.quiz;
    } catch {
      if (existing) {
        updatedQuiz = {
          ...existing,
          isShared,
          sharedAt: isShared ? existing.sharedAt || new Date().toISOString() : null,
          updatedAt: new Date().toISOString(),
        };
        setCloudMyQuizzes((prev) => prev.map((q) => (q.id === quizId ? updatedQuiz! : q)));
      }
    }
    if (updatedQuiz && isCloudAuthenticated && firebaseUser) {
      void pushQuizToCloud(updatedQuiz, isShared);
      if (!isShared) {
        void unpublishSharedQuizFromCloud(firebaseUser, updatedQuiz).catch(() => {});
      }
    }
  };

  const handleDeleteQuiz = async (quizId: string) => {
    const existing = mergedQuizzes.find((q) => q.id === quizId);
    try {
      const res = await api.deleteQuiz(quizId);
      setStats(res.stats);
    } catch {
      // Cloud-only quiz may not exist in local JSON
    }
    setQuizzes((prev) => {
      const next = prev.filter((q) => q.id !== quizId);
      if (activeQuizId === quizId) {
        setActiveQuizId(next[0]?.id ?? null);
      }
      return next;
    });
    if (isCloudAuthenticated && firebaseUser) {
      setCloudMyQuizzes((prev) => prev.filter((q) => q.id !== quizId));
      void deleteMyQuizFromCloud(firebaseUser, quizId).catch(() => {});
      if (existing && existing.isShared) {
        void unpublishSharedQuizFromCloud(firebaseUser, existing).catch(() => {});
      }
    }
  };

  const handleCloneCommunityQuiz = async (quizId: string) => {
    const localMatch = quizzes.find((q) => q.id === quizId);
    if (localMatch) {
      const res = await api.cloneQuiz(quizId);
      upsertQuizInState(res.quiz);
      setStats(res.stats);
      void pushQuizToCloud(res.quiz, false);
      pushNotification(
        'Quiz Saved to My Quizzes',
        `"${res.quiz.title}" has been copied into your personal library.`,
        res.quiz.id
      );
      return;
    }

    // Clone a cloud multi-user shared quiz directly into the student's private My Quizzes
    const cloudSource = cloudSharedQuizzes.find((q) => q.id === quizId);
    if (!cloudSource || !isCloudAuthenticated || !firebaseUser) return;

    const fp = computeQuizFingerprintId(cloudSource);
    const alreadyOwned = mergedQuizzes.find(
      (q) => !q.isCommunity && computeQuizFingerprintId(q) === fp && fp.length > 0
    );
    if (alreadyOwned) {
      pushNotification(
        'Already in My Quizzes',
        `"${alreadyOwned.title}" is already saved in your personal library.`,
        alreadyOwned.id
      );
      return;
    }

    const now = new Date().toISOString();
    const cloned: QuizFile = {
      ...cloudSource,
      id: `quiz-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title: `${cloudSource.title} (My Copy)`,
      pinned: false,
      isCommunity: false,
      isShared: false,
      sharedAt: null,
      contentFingerprint: fp,
      sourceSummary: "Saved from Others' Quizzes",
      authorName: stats?.userName || firebaseUser.displayName || 'You',
      attemptHistory: [],
      bestScorePercent: null,
      questions: cloudSource.questions.map((q, idx) => ({
        ...q,
        id: `q-${Date.now().toString(36)}-${idx}`,
        attempts: 0,
        wrongCount: 0,
        skippedCount: 0,
        lastAnsweredCorrect: null,
        bookmarked: false,
        createdAt: now,
      })),
      createdAt: now,
      updatedAt: now,
    };
    setCloudMyQuizzes((prev) => [cloned, ...prev]);
    void pushQuizToCloud(cloned, false);
    pushNotification(
      'Quiz Saved to My Quizzes',
      `"${cloned.title}" has been saved privately to your cloud library.`,
      cloned.id
    );
  };

  const handleGenerateWeakPracticeQuiz = async (questionIds: string[]) => {
    // Build transient Weak Practice CBT session from merged cloud + local personal quizzes
    const wanted = new Set(questionIds);
    const picked: QuizFile['questions'] = [];
    const seenIds = new Set<string>();
    const subjects = new Set<string>();

    for (const quiz of mergedQuizzes) {
      if (quiz.isCommunity || quiz.isWeakPractice) continue;
      for (const q of quiz.questions) {
        if (wanted.has(q.id) && !seenIds.has(q.id)) {
          seenIds.add(q.id);
          picked.push(q);
          subjects.add(quiz.subject);
        }
      }
    }

    if (picked.length === 0) return;

    const now = new Date().toISOString();
    const transientQuiz: QuizFile = {
      id: `weak-session-${Date.now().toString(36)}`,
      title: `Weak Bank Practice (${picked.length} Qs)`,
      subject: subjects.size === 1 ? Array.from(subjects)[0] : 'Mixed Revision',
      language: 'auto',
      pinned: false,
      captureCount: 0,
      authorName: stats?.userName || 'You',
      isCommunity: false,
      isShared: false,
      sharedAt: null,
      isWeakPractice: true,
      sourceSummary: 'Weak Bank Practice Session',
      questions: picked,
      attemptHistory: [],
      bestScorePercent: null,
      createdAt: now,
      updatedAt: now,
    };

    // Keep Weak Practice transient so it NEVER pollutes My Quizzes or duplicates Weak Bank questions
    setEphemeralWeakQuiz(transientQuiz);
    setActiveTab('quiz');
    pushNotification(
      'Weak Bank Practice Ready',
      `Practicing ${transientQuiz.questions.length} weak questions — solved ones will clear automatically.`
    );
  };

  const syncQuestionChangeToCloud = useCallback(
    (
      questionId: string,
      updater: (q: QuizFile['questions'][number]) => QuizFile['questions'][number]
    ) => {
      if (!isCloudAuthenticated || !firebaseUser) return;
      const target = mergedQuizzes.find(
        (qz) => !qz.isCommunity && qz.questions.some((q) => q.id === questionId)
      );
      if (!target) return;
      const updatedQuiz: QuizFile = {
        ...target,
        questions: target.questions.map((q) => (q.id === questionId ? updater(q) : q)),
        updatedAt: new Date().toISOString(),
      };
      setCloudMyQuizzes((prev) => prev.map((qz) => (qz.id === updatedQuiz.id ? updatedQuiz : qz)));
      void pushQuizToCloud(updatedQuiz, false);
    },
    [firebaseUser, isCloudAuthenticated, mergedQuizzes, pushQuizToCloud]
  );

  const handleToggleBookmark = async (questionId: string, bookmarked: boolean) => {
    try {
      const res = await api.updateQuestion(questionId, { bookmarked });
      setQuizzes((prev) =>
        prev.map((quiz) =>
          quiz.id === res.quizId
            ? {
                ...quiz,
                questions: quiz.questions.map((q) => (q.id === questionId ? res.question : q)),
              }
            : quiz
        )
      );
      setStats(res.stats);
    } catch {
      // Cloud-only quiz question
    }
    syncQuestionChangeToCloud(questionId, (q) => ({ ...q, bookmarked }));
  };

  const handleRateFlashcard = async (questionId: string, rating: ReviewRating) => {
    try {
      const res = await api.updateQuestion(questionId, { reviewRating: rating });
      setQuizzes((prev) =>
        prev.map((quiz) =>
          quiz.id === res.quizId
            ? {
                ...quiz,
                questions: quiz.questions.map((q) => (q.id === questionId ? res.question : q)),
              }
            : quiz
        )
      );
      setStats(res.stats);
    } catch {
      // Cloud-only quiz question
    }
    syncQuestionChangeToCloud(questionId, (q) => ({
      ...q,
      spacedRepetition: computeSpacedRepetition(q.spacedRepetition, rating),
    }));
  };

  const handleMarkPracticeAnswer = async (questionId: string, answeredCorrect: boolean) => {
    try {
      const res = await api.updateQuestion(questionId, { answeredCorrect });
      setQuizzes((prev) =>
        prev.map((quiz) =>
          quiz.id === res.quizId
            ? {
                ...quiz,
                questions: quiz.questions.map((q) => (q.id === questionId ? res.question : q)),
              }
            : quiz
        )
      );
      setStats(res.stats);
    } catch {
      // Cloud-only quiz question
    }
    syncQuestionChangeToCloud(questionId, (q) => ({
      ...q,
      attempts: q.attempts + 1,
      lastAnsweredCorrect: answeredCorrect,
      skippedCount: answeredCorrect ? 0 : q.skippedCount,
      wrongCount: answeredCorrect ? q.wrongCount : q.wrongCount + 1,
    }));
  };

  const handleDeleteQuestion = async (questionId: string) => {
    const parentQuiz = mergedQuizzes.find(
      (qz) => !qz.isCommunity && qz.questions.some((q) => q.id === questionId)
    );
    try {
      const res = await api.deleteQuestion(questionId);
      setQuizzes((prev) =>
        prev.map((quiz) => ({
          ...quiz,
          questions: quiz.questions.filter((q) => q.id !== questionId),
        }))
      );
      setStats(res.stats);
    } catch {
      // Cloud-only quiz question
    }
    if (parentQuiz && isCloudAuthenticated && firebaseUser) {
      const updatedQuiz: QuizFile = {
        ...parentQuiz,
        questions: parentQuiz.questions.filter((q) => q.id !== questionId),
        updatedAt: new Date().toISOString(),
      };
      setCloudMyQuizzes((prev) => prev.map((qz) => (qz.id === updatedQuiz.id ? updatedQuiz : qz)));
      void pushQuizToCloud(updatedQuiz, false);
    }
  };

  const handleRecordAttempt = async (payload: {
    mode: 'practice' | 'exam';
    durationSeconds: number;
    answers: Array<{ questionId: string; selectedIndex: number }>;
  }) => {
    if (ephemeralWeakQuiz) {
      const selectedMap: Record<string, number> = {};
      for (const a of payload.answers) selectedMap[a.questionId] = a.selectedIndex;
      const wanted = new Set(ephemeralWeakQuiz.questions.map((q) => q.id));

      let backendAttempt: QuizAttemptSummary | null = null;
      let masteredCount = 0;

      try {
        const res = await api.submitWeakPracticeAttempt({
          questionIds: ephemeralWeakQuiz.questions.map((q) => q.id),
          durationSeconds: payload.durationSeconds,
          answers: payload.answers,
        });
        setQuizzes(res.quizzes);
        setStats(res.stats);
        backendAttempt = res.attempt;
        masteredCount = res.masteredCount;
      } catch {
        // Weak questions may come solely from cloud quizzes
      }

      // Also update & sync every touched personal quiz in Firebase Cloud so mastery clears everywhere
      if (isCloudAuthenticated && firebaseUser) {
        const now = new Date().toISOString();
        let cloudMastered = 0;
        const touchedCloud: QuizFile[] = [];
        const updatedAll = mergedQuizzes.map((qz) => {
          if (qz.isCommunity || qz.isWeakPractice) return qz;
          let touched = false;
          const nextQuestions = qz.questions.map((q) => {
            if (!wanted.has(q.id)) return q;
            touched = true;
            const sel = selectedMap[q.id];
            if (sel === undefined) {
              return { ...q, skippedCount: (q.skippedCount ?? 0) + 1 };
            }
            const isCorrect = sel === q.correctIndex;
            if (isCorrect) cloudMastered += 1;
            return {
              ...q,
              attempts: q.attempts + 1,
              lastAnsweredCorrect: isCorrect,
              skippedCount: isCorrect ? 0 : q.skippedCount,
              wrongCount: isCorrect ? q.wrongCount : q.wrongCount + 1,
            };
          });
          if (!touched) return qz;
          const nextQuiz: QuizFile = { ...qz, questions: nextQuestions, updatedAt: now };
          touchedCloud.push(nextQuiz);
          return nextQuiz;
        });

        if (touchedCloud.length > 0) {
          setCloudMyQuizzes(updatedAll.filter((qz) => !qz.isCommunity && !qz.isWeakPractice));
          for (const qz of touchedCloud) {
            void pushQuizToCloud(qz, false);
          }
        }
        if (masteredCount === 0) masteredCount = cloudMastered;
      }

      const evalRes = evaluateCbtQuiz(
        ephemeralWeakQuiz.questions,
        selectedMap,
        ephemeralWeakQuiz.subject
      );
      const finalAttempt: QuizAttemptSummary = backendAttempt ?? {
        id: `att-${Date.now().toString(36)}`,
        mode: 'practice',
        correctCount: evalRes.correctCount,
        wrongCount: evalRes.wrongCount,
        skippedCount: evalRes.skippedCount,
        totalCount: evalRes.totalCount,
        scorePercent: evalRes.scorePercent,
        accuracyPercent: evalRes.accuracyPercent,
        durationSeconds: Math.max(1, Math.round(payload.durationSeconds)),
        completedAt: new Date().toISOString(),
        topicBreakdown: evalRes.topicBreakdown,
      };

      pushNotification(
        `Weak Practice Completed · ${masteredCount} Cleared`,
        masteredCount > 0
          ? `Solved ${masteredCount}/${finalAttempt.totalCount} correctly — removed from Weak Bank!`
          : `Scored ${finalAttempt.correctCount}/${finalAttempt.totalCount} in Weak Bank practice.`
      );
      return finalAttempt;
    }

    if (!activeQuiz) return null;

    // Try local backend first; if cloud-only quiz (or community quiz), evaluate & sync cleanly!
    const existsLocally = quizzes.some((q) => q.id === activeQuiz.id);
    if (existsLocally) {
      const res = await api.recordAttempt(activeQuiz.id, payload);
      upsertQuizInState(res.quiz);
      setStats(res.stats);
      // Sync updated attempt history & Weak Bank flags back to cloud (without re-sharing duplicates!)
      void pushQuizToCloud(res.quiz, false);
      pushNotification(
        `Quiz Completed · ${res.attempt.scorePercent}%`,
        `Scored ${res.attempt.correctCount}/${res.attempt.totalCount} in "${res.quiz.title}".`,
        res.quiz.id
      );
      return res.attempt;
    }

    // Cloud-only quiz attempt evaluation & persistence
    const selectedMap: Record<string, number> = {};
    for (const a of payload.answers) selectedMap[a.questionId] = a.selectedIndex;
    const evaluation = evaluateCbtQuiz(activeQuiz.questions, selectedMap, activeQuiz.subject);
    const now = new Date().toISOString();
    const attempt: QuizAttemptSummary = {
      id: `att-${Date.now().toString(36)}`,
      mode: payload.mode,
      correctCount: evaluation.correctCount,
      wrongCount: evaluation.wrongCount,
      skippedCount: evaluation.skippedCount,
      totalCount: evaluation.totalCount,
      scorePercent: evaluation.scorePercent,
      accuracyPercent: evaluation.accuracyPercent,
      durationSeconds: Math.max(1, Math.round(payload.durationSeconds)),
      completedAt: now,
      topicBreakdown: evaluation.topicBreakdown,
    };

    if (!activeQuiz.isCommunity && isCloudAuthenticated && firebaseUser) {
      const nextQuestions = activeQuiz.questions.map((q) => {
        const sel = selectedMap[q.id];
        if (sel === undefined) {
          return { ...q, skippedCount: (q.skippedCount ?? 0) + 1 };
        }
        const isCorrect = sel === q.correctIndex;
        return {
          ...q,
          attempts: q.attempts + 1,
          lastAnsweredCorrect: isCorrect,
          skippedCount: isCorrect ? 0 : q.skippedCount,
          wrongCount: isCorrect ? q.wrongCount : q.wrongCount + 1,
        };
      });
      const updatedQuiz: QuizFile = {
        ...activeQuiz,
        questions: nextQuestions,
        attemptHistory: [attempt, ...activeQuiz.attemptHistory].slice(0, 50),
        bestScorePercent:
          activeQuiz.bestScorePercent === null
            ? evaluation.scorePercent
            : Math.max(activeQuiz.bestScorePercent, evaluation.scorePercent),
        updatedAt: now,
      };
      setCloudMyQuizzes((prev) => prev.map((q) => (q.id === updatedQuiz.id ? updatedQuiz : q)));
      void pushQuizToCloud(updatedQuiz, false);
    }

    pushNotification(
      `Quiz Completed · ${attempt.scorePercent}%`,
      `Scored ${attempt.correctCount}/${attempt.totalCount} in "${activeQuiz.title}".`,
      activeQuiz.id
    );
    return attempt;
  };

  const handleDownloadBackup = async () => {
    const data = await api.downloadBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `studyquiz-ai-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreBackupFile = async (file: File) => {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const res = await api.restoreBackup(parsed);
    setQuizzes(res.quizzes);
    setStats(res.stats);
    if (res.settings) setSettings(res.settings);
  };

  const unreadCount = notifications.filter((n) => !n.read).length;
  const activeJobsCount = queue.filter(
    (j) => j.status === 'queued' || j.status === 'analyzing'
  ).length;
  const userInitial = (
    effectiveStats?.userName?.trim()?.[0] ||
    firebaseUser?.displayName?.trim()?.[0] ||
    'A'
  ).toUpperCase();
  const captureQuizTitle =
    mergedQuizzes.find((q) => q.id === captureTargetQuizId)?.title ?? activeQuiz?.title ?? null;

  // Wait briefly for Firebase Auth state before deciding whether to show the startup Login page
  if (!authReady) {
    return (
      <div className="cosmic-canvas flex h-screen w-screen flex-col items-center justify-center gap-3 text-slate-900 dark:text-white">
        <StudyQuizLogoMark className="h-14 w-14 animate-pulse shadow-[0_0_24px_rgba(168,85,247,0.5)]" />
        <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-indigo-200/80">
          <Loader2 className="h-4 w-4 animate-spin text-purple-500" />
          <span>Loading StudyQuiz AI...</span>
        </div>
      </div>
    );
  }

  // Startup Login Screen FIRST whenever not signed in (reappears on next launch if user chose "Skip for now")
  if (!firebaseUser && !skippedAuthThisSession) {
    return (
      <AuthWelcomeScreen
        onAuthenticated={handleAuthComplete}
        onSkipForNow={() => setSkippedAuthThisSession(true)}
      />
    );
  }

  // Newly created Email/Password account verification gate (with option to continue locally)
  if (firebaseUser && !firebaseUser.emailVerified && !bypassUnverifiedThisSession) {
    return (
      <AuthWelcomeScreen
        unverifiedUser={firebaseUser}
        onAuthenticated={handleAuthComplete}
        onSkipForNow={() => setBypassUnverifiedThisSession(true)}
        onContinueUnverified={() => {
          setBypassUnverifiedThisSession(true);
          const alreadyOnboarded =
            window.localStorage.getItem(`${PROFILE_ONBOARDED_PREFIX}${firebaseUser.uid}`) === '1';
          const savedLocalName = window.localStorage.getItem(USER_NAME_STORAGE_KEY)?.trim() || '';
          if (!alreadyOnboarded && !savedLocalName) {
            setShowNameModal(true);
          }
        }}
      />
    );
  }

  return (
    <div className="cosmic-canvas flex h-screen w-screen overflow-hidden text-slate-900 dark:text-slate-100">
      {/* Left ChatGPT / Gemini-style Slide-Out History Sidebar */}
      <Sidebar
        quizzes={mergedQuizzes}
        activeQuizId={activeQuizId}
        activeTab={activeTab}
        stats={effectiveStats}
        isDark={isDark}
        isOpenMobile={mobileSidebarOpen}
        isCapturingLive={isCapturingScreen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onGoHome={() => setActiveTab('home')}
        onNewSession={handleNewSession}
        onSelectQuiz={handleSelectQuiz}
        onViewPerformance={(id) => setPerformanceQuizId(id)}
        onOpenMyQuizzes={() => setActiveTab('quizzes')}
        onOpenAnalytics={() => setActiveTab('analytics')}
        onOpenWeakBank={() => setActiveTab('weak')}
        onOpenFlashcards={() => setActiveTab('flashcards')}
        onOpenSettings={() => setActiveTab('settings')}
        onRenameQuiz={handleRenameQuiz}
        onTogglePinQuiz={handleTogglePinQuiz}
        onDeleteQuiz={handleDeleteQuiz}
        onToggleTheme={handleToggleTheme}
        onOpenAdminVault={() => setAdminModalOpen(true)}
      />

      {/* Right Main Workspace */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* TOP HEADER (Matches Reference Image: Hamburger + StudyQuiz AI Brand + Notification Bell + Profile Avatar — NO Pro Button) */}
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/85 px-3.5 backdrop-blur-xl sm:px-6 dark:border-purple-500/20 dark:bg-[#09071d]/85">
          {/* Left: Hamburger + StudyQuiz AI Branding */}
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open quiz history sidebar"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 lg:hidden dark:text-white dark:hover:bg-purple-900/40"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="flex min-w-0 items-center gap-2 text-left"
            >
              <StudyQuizLogoMark className="h-8 w-8 shrink-0 lg:hidden" />
              <div className="min-w-0 leading-tight">
                <p className="truncate font-display text-base font-bold tracking-tight text-slate-900 dark:text-white sm:text-lg">
                  StudyQuiz{' '}
                  <span className="bg-gradient-to-r from-fuchsia-400 to-cyan-400 bg-clip-text text-transparent">
                    AI
                  </span>
                </p>
                <p className="truncate text-[10px] leading-snug font-medium text-slate-500 dark:text-indigo-200/75">
                  Study Smart · Score High
                </p>
              </div>
            </button>
          </div>

          {/* Right: Quiet Synced badge (when signed in only — zero login prompts) + Notification Bell + User Profile Avatar */}
          <div className="relative flex shrink-0 items-center gap-2">
            {isCloudAuthenticated && firebaseUser && (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                title={`Cloud Synced · ${firebaseUser.email || firebaseUser.displayName}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-200"
              >
                <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Synced</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setNotificationsOpen((o) => !o);
                setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
              }}
              aria-label="Open notifications"
              className="relative flex h-10 w-10 items-center justify-center rounded-full text-slate-700 transition-colors hover:bg-slate-100 dark:text-indigo-100 dark:hover:bg-purple-900/40"
            >
              <Bell className="h-5 w-5" aria-hidden="true" />
              {unreadCount > 0 && (
                <span
                  aria-label={`${unreadCount} unread notifications`}
                  className="absolute top-2 right-2 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#09071d]"
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              aria-label={`Profile settings for ${effectiveStats?.userName || 'Student'}`}
              title={
                effectiveStats?.userName ? `${effectiveStats.userName} · Settings` : 'Profile & Settings'
              }
              className="flex h-10 w-10 items-center justify-center rounded-full border border-purple-400/50 bg-gradient-to-br from-purple-600 to-indigo-600 font-display text-sm font-bold text-white shadow-[0_0_16px_rgba(139,92,246,0.5)] transition-transform hover:scale-105"
            >
              {userInitial}
            </button>

            {/* Real Interactive Notifications Popover */}
            {notificationsOpen && (
              <div
                role="dialog"
                aria-label="Notifications"
                className="glass-card absolute top-12 right-0 z-50 w-76 overflow-hidden rounded-2xl shadow-2xl sm:w-84"
              >
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-purple-500/20">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Notifications
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-purple-600 dark:text-cyan-300"
                    >
                      <Check className="h-3 w-3" />
                      <span>Read all</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNotificationsOpen(false)}
                      aria-label="Close notifications"
                      className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:text-indigo-200 dark:hover:bg-purple-900/40"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <ul className="max-h-72 divide-y divide-slate-200/70 overflow-y-auto dark:divide-purple-500/15">
                  {notifications.map((n) => (
                    <li key={n.id} className="px-4 py-3 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setNotificationsOpen(false);
                          if (n.quizId) handleSelectQuiz(n.quizId);
                        }}
                        className="w-full text-left"
                      >
                        <p className="font-semibold text-slate-900 dark:text-white">{n.title}</p>
                        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-indigo-200/75">
                          {n.message}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </header>

        {/* Scrollable Workspace Viewport */}
        <main
          className={`flex-1 overflow-x-hidden ${
            activeTab === 'chat' ? 'overflow-hidden' : 'overflow-y-auto'
          }`}
        >
          {loading ? (
            <div className="mx-auto max-w-3xl space-y-4 px-5 py-10">
              <div className="h-36 w-full animate-pulse rounded-3xl bg-slate-200 dark:bg-purple-950/50" />
              <div className="h-20 w-full animate-pulse rounded-3xl bg-slate-200 dark:bg-purple-950/40" />
              <div className="grid grid-cols-4 gap-2.5">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-28 animate-pulse rounded-2xl bg-slate-200 dark:bg-purple-950/40"
                  />
                ))}
              </div>
            </div>
          ) : loadError ? (
            <div className="mx-auto max-w-lg px-6 py-16 text-center">
              <AlertCircle className="mx-auto h-8 w-8 text-rose-500" />
              <h2 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">
                Could not connect to backend
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-indigo-200/75">{loadError}</p>
              <button
                type="button"
                onClick={() => void fetchInitialData()}
                className="mt-4 rounded-xl bg-purple-600 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-500"
              >
                Retry Connection
              </button>
            </div>
          ) : activeTab === 'home' ? (
            <HomeDashboard
              quizzes={mergedQuizzes}
              stats={effectiveStats}
              onStartStudying={() => {
                setCaptureInitialFocus('screen');
                setActiveTab('capture');
              }}
              onOpenCameraStudy={() => {
                setCaptureInitialFocus('camera');
                setActiveTab('capture');
              }}
              onOpenAddPhotos={() => {
                setCaptureInitialFocus('photos');
                setActiveTab('capture');
              }}
              onOpenFlashcards={() => setActiveTab('flashcards')}
              onOpenAnalytics={() => setActiveTab('analytics')}
              onOpenAllQuizzes={() => setActiveTab('quizzes')}
              onSelectQuiz={handleSelectQuiz}
              onViewPerformance={(id) => setPerformanceQuizId(id)}
              onOpenAiChat={() => setActiveTab('chat')}
            />
          ) : activeTab === 'chat' ? (
            <AiStudyChatView
              userName={effectiveStats?.userName ?? null}
              messages={chatMessages}
              onSetMessages={setChatMessages}
              onQuizCreated={(createdQuiz, nextStats) => {
                upsertQuizInState(createdQuiz);
                if (nextStats) setStats(nextStats);
                void pushQuizToCloud(createdQuiz, true);
                pushNotification(
                  `AI Chat Quiz Created · ${createdQuiz.questions.length} Qs`,
                  `"${createdQuiz.title}" saved to My Quizzes${createdQuiz.isShared ? " & Others' Quizzes" : ''}.`,
                  createdQuiz.id
                );
              }}
              onOpenQuiz={handleSelectQuiz}
              onBackHome={() => setActiveTab('home')}
            />
          ) : activeTab === 'quizzes' ? (
            <MyQuizzesView
              quizzes={mergedQuizzes}
              autoShareEnabled={settings.autoShareQuizzes}
              onSelectQuiz={handleSelectQuiz}
              onViewPerformance={(id) => setPerformanceQuizId(id)}
              onNewSession={handleNewSession}
              onRenameQuiz={handleRenameQuiz}
              onTogglePinQuiz={handleTogglePinQuiz}
              onToggleShareQuiz={handleToggleShareQuiz}
              onDeleteQuiz={handleDeleteQuiz}
              onCloneCommunityQuiz={handleCloneCommunityQuiz}
            />
          ) : activeTab === 'analytics' ? (
            <AnalyticsDashboard
              quizzes={mergedQuizzes}
              stats={effectiveStats}
              onPracticeWeakTopics={() => setActiveTab('weak')}
              onOpenQuiz={handleSelectQuiz}
            />
          ) : activeTab === 'weak' ? (
            <WeakBankView
              quizzes={mergedQuizzes}
              onToggleBookmark={handleToggleBookmark}
              onMarkPracticeAnswer={handleMarkPracticeAnswer}
              onOpenQuiz={handleSelectQuiz}
              onGenerateWeakPracticeQuiz={handleGenerateWeakPracticeQuiz}
            />
          ) : activeTab === 'settings' ? (
            <SettingsView
              settings={settings}
              stats={effectiveStats}
              cloudUser={firebaseUser}
              cloudSyncing={cloudSyncing}
              cloudError={cloudError}
              onSignOutGoogle={handleSignOutGoogle}
              onUpdateSettings={handleUpdateSettings}
              onUpdateUserProfile={handleSaveProfile}
              onResetProfile={handleResetProfile}
              onDownloadBackup={handleDownloadBackup}
              onRestoreBackupFile={handleRestoreBackupFile}
              onOpenAdminVault={() => setAdminModalOpen(true)}
              onTestFloatingOrb={() => {
                setOrbVisible(true);
                launchFinderWithoutRepeatPrompt();
              }}
            />
          ) : activeTab === 'quiz' && (ephemeralWeakQuiz || activeQuiz) ? (
            <QuizRunner
              quiz={(ephemeralWeakQuiz ?? activeQuiz)!}
              userName={effectiveStats?.userName ?? null}
              onToggleBookmark={handleToggleBookmark}
              onRecordAttempt={handleRecordAttempt}
              onBackToCapture={() => {
                setEphemeralWeakQuiz(null);
                setActiveTab('capture');
              }}
              onBackToQuizzes={() => {
                const wasWeak = Boolean(ephemeralWeakQuiz);
                setEphemeralWeakQuiz(null);
                setActiveTab(wasWeak ? 'weak' : 'quizzes');
              }}
            />
          ) : activeTab === 'flashcards' ? (
            <FlashcardsView
              quizzes={mergedQuizzes}
              activeQuizId={activeQuizId}
              onRateFlashcard={handleRateFlashcard}
              onBackToCapture={() => setActiveTab('capture')}
            />
          ) : (
            <StudyCaptureWorkspace
              activeQuiz={activeQuiz && !activeQuiz.isCommunity ? activeQuiz : null}
              queue={queue}
              isCapturingScreen={isCapturingScreen}
              screenIntervalSec={settings.captureIntervalSec}
              cameraAutoScanIntervalSec={settings.cameraAutoScanIntervalSec}
              autoDetectChangesOnly={settings.autoDetectChangesOnly}
              questionsPerCapture={settings.questionsPerCapture}
              initialFocusMode={captureInitialFocus}
              onConsumeInitialFocusMode={() => setCaptureInitialFocus(null)}
              lastCapturedPreview={lastCapturedPreview}
              captureError={captureError}
              onStartScreenCapture={startScreenCapture}
              onSnapScreenFrameNow={() => snapCurrentScreenFrame(undefined, true)}
              onStopScreenCapture={() => stopScreenCapture(false)}
              onChangeScreenInterval={(sec) =>
                void handleUpdateSettings({ captureIntervalSec: sec })
              }
              onCreateOrUpdateSession={handleCreateOrUpdateSession}
              onEnqueueExtraction={handleEnqueueExtraction}
              onGoToQuiz={() => setActiveTab('quiz')}
              onDeleteQuestion={handleDeleteQuestion}
            />
          )}
        </main>

        {/* FIXED BOTTOM NAVIGATION BAR (Hidden during active CBT exam or full-screen AI Chat) */}
        {activeTab !== 'quiz' && activeTab !== 'chat' && (
          <BottomNav
            activeTab={activeTab}
            weakCount={effectiveStats?.weakQuestionsCount ?? 0}
            isFinderActive={isCapturingScreen}
            showTooltip={showFinderTooltip}
            onDismissTooltip={() => {
              setShowFinderTooltip(false);
              window.localStorage.setItem(TOOLTIP_DISMISSED_KEY, '1');
            }}
            onSelectHome={() => setActiveTab('home')}
            onSelectQuizzes={() => setActiveTab('quizzes')}
            onTriggerQuestionFinder={handleCentralPlusButton}
            onSelectWeakBank={() => setActiveTab('weak')}
            onSelectSettings={() => setActiveTab('settings')}
          />
        )}
      </div>

      {/* FLOATING AI QUESTION FINDER ORB + PERSISTENT CAPTURE BANNER + PERMISSION SHEET */}
      <FloatingQuestionFinder
        orbVisible={orbVisible}
        isCapturing={isCapturingScreen}
        isAnalyzing={activeJobsCount > 0}
        extractedCount={finderExtractedCount}
        skippedUnchangedCount={finderSkippedUnchanged}
        activeQuizTitle={captureQuizTitle}
        settings={settings}
        permissionSheetOpen={finderPermissionOpen}
        captureError={captureError}
        onClosePermissionSheet={() => setFinderPermissionOpen(false)}
        onRequestBrowserScreenCapture={() => startScreenCapture(settings.captureIntervalSec)}
        onSwitchToCameraAutoScan={() => {
          window.localStorage.setItem(FINDER_PERMISSION_GRANTED_KEY, '1');
          setCaptureInitialFocus('camera');
          setActiveTab('capture');
        }}
        onSwitchToPhotoUpload={() => {
          window.localStorage.setItem(FINDER_PERMISSION_GRANTED_KEY, '1');
          setCaptureInitialFocus('photos');
          setActiveTab('capture');
        }}
        onSnapNow={() => snapCurrentScreenFrame(undefined, true)}
        onToggleOrbActive={handleToggleOrbActive}
        onRemoveOrbAndStop={() => stopScreenCapture(false)}
        onOpenActiveQuiz={() => {
          if (captureTargetQuizId) {
            handleSelectQuiz(captureTargetQuizId);
          } else if (activeQuizId) {
            handleSelectQuiz(activeQuizId);
          }
        }}
      />

      {/* One-Time Post-Login Name & Optional Class Onboarding Modal */}
      <FirstRunNameModal
        open={showNameModal}
        initialName={stats?.userName || firebaseUser?.displayName || ''}
        initialClass={stats?.studentClass === 'All Classes' ? '' : (stats?.studentClass ?? '')}
        onSubmitProfile={handleSaveProfile}
      />

      {/* Past Performance Viewer Modal (Triggered by clicking attempted quiz tick mark) */}
      <QuizPerformanceModal
        quiz={mergedQuizzes.find((q) => q.id === performanceQuizId) ?? null}
        onClose={() => setPerformanceQuizId(null)}
        onRetakeQuiz={(id) => {
          setPerformanceQuizId(null);
          handleSelectQuiz(id);
        }}
      />

      {/* Backend Vault & Admin Modal */}
      <AdminVaultModal
        open={adminModalOpen}
        adminToken={adminToken}
        onClose={() => setAdminModalOpen(false)}
        onSetAdminToken={setAdminToken}
        onDatabaseChanged={(nextQuizzes, nextStats) => {
          setQuizzes(nextQuizzes);
          setStats(nextStats);
          setActiveQuizId(nextQuizzes[0]?.id ?? null);
        }}
      />
    </div>
  );
}
