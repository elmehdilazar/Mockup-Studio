import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const SCOPES = [DRIVE_FILE_SCOPE] as const;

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

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleIdentityAccounts {
  oauth2?: {
    initTokenClient: (config: {
      client_id: string;
      scope: string;
      callback: (response: GisTokenResponse) => void;
      error_callback?: (error: { type?: string; message?: string }) => void;
    }) => GisTokenClient;
    revoke?: (token: string, done?: () => void) => void;
  };
}

declare global {
  interface Window {
    google?: {
      accounts?: GoogleIdentityAccounts;
    };
  }
}

export interface DriveAuthSnapshot {
  user: User | null;
  authReady: boolean;
  hasDriveToken: boolean;
  tokenExpiresAt: number | null;
  tokenSource: 'firebase-popup' | 'gis-popup' | null;
  oauthClientIdConfigured: boolean;
  oauthMode: 'native-ai-studio' | 'manual-env-client-id' | 'firebase-only';
  firestoreConnected: boolean | null;
  firestoreError: string | null;
}

const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const db: Firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth: Auth = getAuth(app);

// Strictly in-memory Drive OAuth access token cache (NEVER written to localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let cachedDriveTokenExpiresAt: number | null = null;
let cachedTokenSource: 'firebase-popup' | 'gis-popup' | null = null;
let isSigningIn = false;
let firestoreConnectedState: boolean | null = null;
let firestoreConnectionError: string | null = null;
let gisScriptPromise: Promise<void> | null = null;

const authStateListeners = new Set<(snapshot: DriveAuthSnapshot) => void>();

export function resolveGoogleOAuthClientId(): {
  clientId: string | null;
  oauthMode: 'native-ai-studio' | 'manual-env-client-id' | 'firebase-only';
} {
  const manualEnvClientId =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env?.VITE_GOOGLE_CLIENT_ID === 'string' &&
    import.meta.env.VITE_GOOGLE_CLIENT_ID.trim().length > 0
      ? import.meta.env.VITE_GOOGLE_CLIENT_ID.trim()
      : null;

  if (manualEnvClientId) {
    return { clientId: manualEnvClientId, oauthMode: 'manual-env-client-id' };
  }

  const nativeClientId =
    typeof (firebaseConfig as { oAuthClientId?: unknown }).oAuthClientId === 'string' &&
    (firebaseConfig as { oAuthClientId: string }).oAuthClientId.trim().length > 0
      ? (firebaseConfig as { oAuthClientId: string }).oAuthClientId.trim()
      : null;

  if (nativeClientId) {
    return { clientId: nativeClientId, oauthMode: 'native-ai-studio' };
  }

  return { clientId: null, oauthMode: 'firebase-only' };
}

export function getFirebaseProjectInfo() {
  return {
    projectId: firebaseConfig.projectId,
    firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
    ...resolveGoogleOAuthClientId(),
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
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    firestoreConnectedState = true;
    firestoreConnectionError = null;
    emitAuthSnapshot();
    return true;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      firestoreConnectedState = false;
      firestoreConnectionError = 'Unable to reach Cloud Firestore (client is offline).';
      console.error('Please check your Firebase configuration.');
      emitAuthSnapshot();
      return false;
    }
    // Permission denied on /test/connection confirms live round-trip connectivity to Firestore.
    firestoreConnectedState = true;
    firestoreConnectionError = null;
    emitAuthSnapshot();
    return true;
  }
}

export function getDriveAuthSnapshot(): DriveAuthSnapshot {
  const { clientId, oauthMode } = resolveGoogleOAuthClientId();
  const hasValidToken = Boolean(
    cachedDriveAccessToken &&
      (!cachedDriveTokenExpiresAt || Date.now() < cachedDriveTokenExpiresAt - 60_000)
  );
  return {
    user: auth.currentUser,
    authReady: authInitialized,
    hasDriveToken: hasValidToken,
    tokenExpiresAt: hasValidToken ? cachedDriveTokenExpiresAt : null,
    tokenSource: hasValidToken ? cachedTokenSource : null,
    oauthClientIdConfigured: Boolean(clientId),
    oauthMode,
    firestoreConnected: firestoreConnectedState,
    firestoreError: firestoreConnectionError,
  };
}

function emitAuthSnapshot() {
  const snap = getDriveAuthSnapshot();
  authStateListeners.forEach((listener) => {
    try {
      listener(snap);
    } catch {
      // Isolate subscriber errors
    }
  });
}

let authInitialized = false;
let authUnsubscribe: (() => void) | null = null;

export function initFirebaseAuth(): () => void {
  if (!authUnsubscribe) {
    authUnsubscribe = onAuthStateChanged(auth, (user) => {
      authInitialized = true;
      if (!user) {
        cachedDriveAccessToken = null;
        cachedDriveTokenExpiresAt = null;
        cachedTokenSource = null;
      } else if (!cachedDriveAccessToken && !isSigningIn) {
        cachedDriveTokenExpiresAt = null;
        cachedTokenSource = null;
      }
      emitAuthSnapshot();
    });
  }
  return authUnsubscribe;
}

export function subscribeDriveAuth(listener: (snapshot: DriveAuthSnapshot) => void): () => void {
  initFirebaseAuth();
  authStateListeners.add(listener);
  listener(getDriveAuthSnapshot());
  return () => {
    authStateListeners.delete(listener);
  };
}

/**
 * Waits for Firebase Authentication initialization to settle before reading `auth.currentUser`.
 */
export async function waitForFirebaseAuthReady(): Promise<User | null> {
  initFirebaseAuth();
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
    authInitialized = true;
    return auth.currentUser;
  }
  if (authInitialized) return auth.currentUser;
  return await new Promise<User | null>((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => {
      authInitialized = true;
      unsub();
      resolve(user);
    });
  });
}

/**
 * Ensures Firebase Auth has finished initializing and returns the verified Google user.
 */
export async function requireVerifiedFirebaseUser(): Promise<User> {
  const user = await waitForFirebaseAuthReady();
  if (!user || !user.uid) {
    throw new Error('Sign in with Google first to access cloud storage.');
  }
  if (!user.emailVerified) {
    throw new Error(
      'Your Google account email is not verified. Verified Google authentication is required for Cloud Firestore sync.'
    );
  }
  return user;
}

export function getCachedDriveAccessToken(): string | null {
  if (!cachedDriveAccessToken) return null;
  if (cachedDriveTokenExpiresAt && Date.now() >= cachedDriveTokenExpiresAt - 60_000) {
    cachedDriveAccessToken = null;
    cachedDriveTokenExpiresAt = null;
    cachedTokenSource = null;
    emitAuthSnapshot();
    return null;
  }
  return cachedDriveAccessToken;
}

export function invalidateCachedDriveAccessToken(): void {
  cachedDriveAccessToken = null;
  cachedDriveTokenExpiresAt = null;
  cachedTokenSource = null;
  emitAuthSnapshot();
}

function createGoogleProvider(forceConsent = false): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  SCOPES.forEach((scope) => provider.addScope(scope));
  provider.setCustomParameters(
    forceConsent ? { prompt: 'consent select_account' } : { prompt: 'select_account' }
  );
  return provider;
}

function loadGisScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Identity Services requires a browser environment.'));
  }
  if (window.google?.accounts?.oauth2?.initTokenClient) {
    return Promise.resolve();
  }
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Failed to load Google Identity Services script.')),
        { once: true }
      );
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptPromise = null;
      reject(new Error('Failed to load Google Identity Services script.'));
    };
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

/**
 * Client-side popup token request using Google Identity Services (no Client Secret required).
 * Uses VITE_GOOGLE_CLIENT_ID when provided or falls back to the native AI Studio oAuthClientId.
 */
export async function requestDriveTokenViaGisPopup(
  prompt: '' | 'consent' | 'select_account' = ''
): Promise<string> {
  const { clientId } = resolveGoogleOAuthClientId();
  if (!clientId) {
    throw new Error(
      'No Google OAuth Client ID is configured. Set VITE_GOOGLE_CLIENT_ID or enable native Google Drive integration.'
    );
  }
  await loadGisScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2?.initTokenClient) {
    throw new Error('Google Identity Services OAuth2 client is unavailable in this browser.');
  }

  return await new Promise<string>((resolve, reject) => {
    const tokenClient = oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_FILE_SCOPE,
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(
            new Error(
              response.error_description ||
                response.error ||
                'Google Drive authorization did not return an access token.'
            )
          );
          return;
        }
        const expiresInSec =
          typeof response.expires_in === 'number' && response.expires_in > 0
            ? response.expires_in
            : 3500;
        cachedDriveAccessToken = response.access_token;
        cachedDriveTokenExpiresAt = Date.now() + expiresInSec * 1000;
        cachedTokenSource = 'gis-popup';
        emitAuthSnapshot();
        resolve(response.access_token);
      },
      error_callback: (err) => {
        reject(new Error(err.message || err.type || 'Google Drive popup authorization failed.'));
      },
    });
    tokenClient.requestAccessToken({ prompt });
  });
}

/**
 * Connects Google Account (Firebase Auth) and obtains an in-memory Google Drive access token
 * scoped strictly to https://www.googleapis.com/auth/drive.file.
 */
export async function connectGoogleDrive(options?: {
  forceConsent?: boolean;
}): Promise<{ user: User; accessToken: string }> {
  initFirebaseAuth();
  try {
    isSigningIn = true;
    const provider = createGoogleProvider(Boolean(options?.forceConsent));
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    let accessToken = credential?.accessToken || null;
    let source: 'firebase-popup' | 'gis-popup' = 'firebase-popup';

    if (!accessToken) {
      // Fallback to GIS client-side popup token client when Firebase credential omits OAuth token
      accessToken = await requestDriveTokenViaGisPopup(options?.forceConsent ? 'consent' : '');
      source = 'gis-popup';
    }

    cachedDriveAccessToken = accessToken;
    cachedDriveTokenExpiresAt = Date.now() + 55 * 60 * 1000;
    cachedTokenSource = source;
    emitAuthSnapshot();
    return { user: result.user, accessToken };
  } finally {
    isSigningIn = false;
  }
}

/**
 * Ensures an unexpired Google Drive access token is available in memory.
 * If expired or cleared on page refresh, re-authorizes via GIS popup or Firebase popup.
 */
export async function ensureValidDriveAccessToken(interactive = true): Promise<string> {
  const existingToken = getCachedDriveAccessToken();
  if (existingToken) return existingToken;
  if (!interactive) {
    throw new Error('Google Drive session expired. Click "Connect Google Drive" to refresh access.');
  }

  // If already signed in to Firebase, try fast GIS popup first, then fall back to Firebase popup
  if (auth.currentUser) {
    const { clientId } = resolveGoogleOAuthClientId();
    if (clientId) {
      try {
        return await requestDriveTokenViaGisPopup('');
      } catch {
        // Fall through to Firebase signInWithPopup re-auth
      }
    }
  }

  const { accessToken } = await connectGoogleDrive({ forceConsent: false });
  return accessToken;
}

/**
 * Disconnects Google Drive, revokes the cached access token when supported,
 * clears in-memory credentials, and signs out of Firebase Auth.
 */
export async function disconnectGoogleDrive(): Promise<void> {
  const tokenToRevoke = cachedDriveAccessToken;
  cachedDriveAccessToken = null;
  cachedDriveTokenExpiresAt = null;
  cachedTokenSource = null;

  if (tokenToRevoke) {
    try {
      if (window.google?.accounts?.oauth2?.revoke) {
        await new Promise<void>((resolve) => {
          window.google!.accounts!.oauth2!.revoke!(tokenToRevoke, () => resolve());
        });
      } else {
        await fetch(
          `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tokenToRevoke)}`,
          { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
        ).catch(() => {});
      }
    } catch {
      // Ignore network revocation failures when offline
    }
  }

  await signOut(auth);
  emitAuthSnapshot();
}
