import { Capacitor } from '@capacitor/core';
import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export function isNativeCapacitorApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

// Enable offline persistent local cache so Firestore works offline and on any connection (mobile data, Wi-Fi, Bluetooth tethering)
function initOfflineCapableFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

// CRITICAL: Pass firebaseConfig.firestoreDatabaseId so Firestore connects to the provisioned database
export const db = initOfflineCapableFirestore();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export const FIREBASE_CONSOLE_UPGRADE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
export const FIREBASE_AUTH_PROVIDERS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

export async function signInWithGooglePopup(): Promise<User> {
  if (isNativeCapacitorApp()) {
    throw new Error(
      'auth/capacitor-google-native-required: Google Sign-In popup is blocked inside Android APK WebView without native google-services.json + SHA-1. Please use Email & Password below (works 100% in the Android app) or sign in on Web.'
    );
  }
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signInWithEmailPassword(email: string, password: string): Promise<User> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function signUpWithEmailPassword(email: string, password: string): Promise<User> {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  try {
    await sendEmailVerification(result.user);
  } catch {
    // Non-fatal if verification email rate-limited; user can continue right away
  }
  return result.user;
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) return;
  await sendEmailVerification(auth.currentUser);
}

export async function reloadCurrentUser(): Promise<User | null> {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  return auth.currentUser;
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export function formatFirebaseAuthError(error: unknown): {
  message: string;
  needsConsoleEnable?: boolean;
} {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  if (raw.includes('auth/capacitor-google-native-required')) {
    return {
      message:
        'Inside the installed Android APK, use Email & Password (works directly with your Gmail address & password). Native Google One-Tap inside an APK requires linking your Android SHA-1 & google-services.json in Firebase.',
    };
  }
  const codeMatch = raw.match(/\((auth\/[a-z0-9-]+)\)/i);
  const code = codeMatch ? codeMatch[1].toLowerCase() : '';

  if (code === 'auth/operation-not-allowed' || raw.includes('PASSWORD_LOGIN_DISABLED')) {
    return {
      message:
        'Email & Password sign-in needs to be turned on once in your Firebase Console (Authentication → Sign-in method → Email/Password → Enable).',
      needsConsoleEnable: true,
    };
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return { message: 'Sign-in popup was closed before completing.' };
  }
  if (code === 'auth/popup-blocked') {
    return { message: 'Popup was blocked by your browser. Please allow popups for this site and try again.' };
  }
  if (code === 'auth/invalid-email') {
    return { message: 'Please enter a valid email address.' };
  }
  if (code === 'auth/weak-password') {
    return { message: 'Password must be at least 6 characters long.' };
  }
  if (code === 'auth/email-already-in-use') {
    return { message: 'An account with this email already exists. Switch to "Sign In" instead.' };
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return { message: 'Incorrect email or password. Double-check your details or create a new account.' };
  }
  if (code === 'auth/too-many-requests') {
    return { message: 'Too many attempts. Please wait a minute and try again.' };
  }
  if (code === 'auth/network-request-failed') {
    return { message: 'Network error. Please check your internet connection (Mobile Data / Wi-Fi) and try again.' };
  }
  return { message: raw || 'Unable to sign in right now. Please try again.' };
}

async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore currently in offline cache mode.');
    }
  }
}

void testConnection();
