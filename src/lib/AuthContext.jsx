import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  GithubAuthProvider,
  GoogleAuthProvider,
  getRedirectResult,
  linkWithPopup,
  linkWithRedirect,
  onIdTokenChanged,
  reauthenticateWithPopup,
  reauthenticateWithRedirect,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  unlink,
} from 'firebase/auth';
import { appParams } from '@/lib/app-params';
import { AUTH_FEEDBACK_CODES, AUTH_NOTICE_CODES, mapFirebaseAuthError } from '@/lib/authErrors';
import { gameToken, isGameProvider, providerIds } from '@/lib/authProviders';
import { consumeCapturedAuthReturn } from '@/lib/authReturn';
import { firebaseAuthReady, firebasePublicConfig, isFirebaseConfigured } from '@/lib/firebase';
import { createSessionBootstrap, isRecentAuthTime } from '@/lib/authSession';
import { setAuthTokenProvider } from '@/lib/authToken';
import {
  AUTH_THROTTLE_ACTIONS,
  authThrottleRemaining,
  clearAuthThrottle,
  recordAuthRateLimit,
} from '@/lib/authThrottle';
import { requestAuthReadiness } from '@/lib/authReadiness';

const AuthContext = createContext(null);
const REDIRECT_ACTION_KEY = 'td_firebase_redirect_action';
const AUTH_RECOVERY_POLL_MS = 20_000;
const RECOVERABLE_AUTH_STATUSES = new Set([0, 408, 429, 500, 502, 503, 504]);

function feedbackError(code, cause) {
  const error = /** @type {Error & { feedbackCode?: string, httpStatus?: number, cause?: unknown }} */ (new Error(code));
  error.feedbackCode = code;
  error.cause = cause;
  return error;
}

function feedbackCodeFor(error, provider = '') {
  return error?.feedbackCode || mapFirebaseAuthError(error, provider);
}

function isRecoverableAuthFailure(code, error) {
  const status = Number(error?.httpStatus || error?.cause?.httpStatus) || 0;
  return code === AUTH_FEEDBACK_CODES.NETWORK
    || code === AUTH_FEEDBACK_CODES.BACKEND_NOT_READY
    || (status !== 0 && RECOVERABLE_AUTH_STATUSES.has(status));
}

function firebasePrincipal(user) {
  return user?.uid || '';
}

function requireThrottle(action) {
  const remaining = authThrottleRemaining(action);
  if (!remaining) return;
  throw Object.assign(feedbackError(AUTH_FEEDBACK_CODES.RATE_LIMITED), { remaining });
}

function rememberRedirectAction(action) {
  try { sessionStorage.setItem(REDIRECT_ACTION_KEY, action); } catch {
    throw feedbackError(AUTH_FEEDBACK_CODES.BROWSER_UNSUPPORTED);
  }
}

function consumeRedirectAction() {
  try {
    const action = sessionStorage.getItem(REDIRECT_ACTION_KEY) || '';
    sessionStorage.removeItem(REDIRECT_ACTION_KEY);
    return action;
  } catch {
    return '';
  }
}

function oauthProvider(id) {
  if (!isGameProvider(id)) throw feedbackError(AUTH_FEEDBACK_CODES.PROVIDER_NOT_ALLOWED);
  const provider = id === 'google.com' ? new GoogleAuthProvider() : new GithubAuthProvider();
  if (id === 'github.com') provider.addScope('user:email');
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

async function authorize(id, action, target, popup, redirect) {
  const provider = oauthProvider(id);
  try {
    return await popup(target, provider);
  } catch (error) {
    const code = feedbackCodeFor(error, id);
    if (code !== AUTH_FEEDBACK_CODES.POPUP_BLOCKED) throw feedbackError(code, error);
    rememberRedirectAction(id + '-' + action);
    try {
      await redirect(target, provider);
      return null;
    } catch (redirectError) {
      consumeRedirectAction();
      throw feedbackError(feedbackCodeFor(redirectError, id), redirectError);
    }
  }
}

async function readJson(response) {
  const text = await response.text();
  if (!text) return {};
  try { return JSON.parse(text); } catch { return {}; }
}

/**
 * @param {string} token
 * @param {{ signal?: AbortSignal }} [options]
 */
async function requestCloudflareSession(token, { signal } = {}) {
  const response = await fetch(`${appParams.serverUrl}/api/auth/session`, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    signal,
  });
  const payload = await readJson(response);
  if (!response.ok || !payload?.authenticated || !payload?.user) {
    const code = payload?.code || payload?.error || (response.status === 401 ? 'UNAUTHENTICATED' : 'AUTH_BACKEND_UNAVAILABLE');
    const feedbackCode = {
      AUTH_PROVIDER_NOT_ALLOWED: AUTH_FEEDBACK_CODES.PROVIDER_NOT_ALLOWED,
      FIREBASE_NOT_CONFIGURED: AUTH_FEEDBACK_CODES.CONFIG_MISSING,
      FIREBASE_PROFILE_CONFLICT: AUTH_FEEDBACK_CODES.PROFILE_CONFLICT,
      DATABASE_UNAVAILABLE: AUTH_FEEDBACK_CODES.BACKEND_NOT_READY,
      AUTH_BACKEND_NOT_READY: AUTH_FEEDBACK_CODES.BACKEND_NOT_READY,
    }[code] || (response.status === 401 ? AUTH_FEEDBACK_CODES.INVALID_CREDENTIAL : AUTH_FEEDBACK_CODES.NETWORK);
    const error = feedbackError(feedbackCode, payload);
    error.httpStatus = response.status;
    throw error;
  }
  return payload;
}

function requireConfigured(auth) {
  if (!auth) throw feedbackError(AUTH_FEEDBACK_CODES.CONFIG_MISSING);
  return auth;
}

export function AuthProvider({ children }) {
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [authChecked, setAuthChecked] = useState(false);
  const [authServiceError, setAuthServiceError] = useState('');
  const [authNotice, setAuthNotice] = useState(null);
  const [authBackendReady, setAuthBackendReady] = useState(false);
  const mountedRef = useRef(true);
  const authInstanceRef = useRef(null);
  // Token events invalidate readiness waits before a session bootstrap can start.
  const observationRef = useRef(0);
  const bootSequenceRef = useRef(0);
  const observedPrincipalRef = useRef('');
  const authCheckedRef = useRef(false);
  const authenticatedUidRef = useRef('');
  const sessionBootstrapRef = useRef(null);
  const sessionRetryUidRef = useRef('');
  const readinessPromiseRef = useRef(null);
  const authBackendReadyRef = useRef(false);
  if (!sessionBootstrapRef.current) sessionBootstrapRef.current = createSessionBootstrap(requestCloudflareSession);

  const ensureAuthBackend = useCallback(async () => {
    if (!isFirebaseConfigured) throw feedbackError(AUTH_FEEDBACK_CODES.CONFIG_MISSING);
    if (authBackendReadyRef.current) return true;
    if (readinessPromiseRef.current) return readinessPromiseRef.current;
    const request = requestAuthReadiness(appParams.serverUrl, firebasePublicConfig.projectId)
      .then(() => {
        if (mountedRef.current && readinessPromiseRef.current === request) {
          authBackendReadyRef.current = true;
          setAuthBackendReady(true);
          setAuthServiceError('');
        }
        return true;
      })
      .catch(error => {
        const code = error?.code === 'FIREBASE_PROJECT_MISMATCH'
          ? AUTH_FEEDBACK_CODES.BACKEND_MISMATCH
          : error?.code === 'AUTH_BACKEND_NOT_READY'
            ? AUTH_FEEDBACK_CODES.BACKEND_NOT_READY
            : AUTH_FEEDBACK_CODES.NETWORK;
        if (mountedRef.current && readinessPromiseRef.current === request) {
          setAuthBackendReady(false);
          setAuthServiceError(code);
        }
        throw feedbackError(code, error);
      })
      .finally(() => {
        if (readinessPromiseRef.current === request) readinessPromiseRef.current = null;
      });
    readinessPromiseRef.current = request;
    return request;
  }, []);

  const applyFirebaseUser = useCallback(async (nextUser, {
    forceRefresh = false,
    throwOnFailure = false,
  } = {}) => {
    const nextPrincipal = firebasePrincipal(nextUser);
    if (!mountedRef.current || !authInstanceRef.current
      || firebasePrincipal(authInstanceRef.current.currentUser) !== nextPrincipal) return null;
    if (observedPrincipalRef.current !== nextPrincipal || (nextPrincipal && forceRefresh)) {
      observedPrincipalRef.current = nextPrincipal;
      sessionBootstrapRef.current.clear();
    }
    const sequence = ++bootSequenceRef.current;
    const observation = observationRef.current;
    const isCurrent = () => mountedRef.current
      && sequence === bootSequenceRef.current && observation === observationRef.current
      && firebasePrincipal(authInstanceRef.current?.currentUser) === nextPrincipal;
    const previousUid = authenticatedUidRef.current;
    const preserveSession = Boolean(nextUser?.uid && previousUid === nextUser.uid);
    setFirebaseUser(nextUser || null);

    if (!nextUser) {
      authenticatedUidRef.current = '';
      sessionRetryUidRef.current = '';
      setUser(null);
      setIsAuthenticated(false);
      return null;
    }
    setAuthServiceError('');
    if (!preserveSession) {
      setUser(null);
      setIsAuthenticated(false);
    }
    try {
      const session = await sessionBootstrapRef.current.run({
        getIdToken: force => gameToken(nextUser, force),
      }, { forceRefresh });
      if (!isCurrent()) return null;
      if (session?.user?.id !== nextUser.uid) throw feedbackError(AUTH_FEEDBACK_CODES.BACKEND_MISMATCH);
      authenticatedUidRef.current = nextUser.uid;
      sessionRetryUidRef.current = '';
      setUser(session.user);
      setIsAuthenticated(true);
      return session.user;
    } catch (error) {
      if (!isCurrent()) return null;
      const code = error?.feedbackCode || (error?.code ? feedbackCodeFor(error) : AUTH_FEEDBACK_CODES.NETWORK);
      if (code === AUTH_FEEDBACK_CODES.PROVIDER_NOT_ALLOWED) {
        // Retire even a verified password session linked to a supported provider.
        // Clear local auth only. Never delete a Firebase user or a D1 profile.
        authenticatedUidRef.current = '';
        sessionRetryUidRef.current = '';
        setUser(null);
        setFirebaseUser(null);
        setIsAuthenticated(false);
        setAuthServiceError(code);
        try { await signOut(authInstanceRef.current); } catch { /* stay on the sign-in screen */ }
        return null;
      }
      const recoverable = isRecoverableAuthFailure(code, error);
      const keepCurrentSession = preserveSession && recoverable;
      sessionRetryUidRef.current = recoverable ? nextUser.uid : '';
      if (!keepCurrentSession) {
        authenticatedUidRef.current = '';
        setUser(null);
        setIsAuthenticated(false);
      } else {
        setAuthNotice({ kind: 'error', code });
      }
      setAuthServiceError(code);
      if (throwOnFailure) throw feedbackError(code, error);
      return null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    if (!isFirebaseConfigured) {
      setAuthServiceError(AUTH_FEEDBACK_CODES.CONFIG_MISSING);
      setAuthChecked(true);
      setIsLoadingAuth(false);
      return () => { mountedRef.current = false; };
    }

    let unsubscribe = () => {};
    const authReturn = consumeCapturedAuthReturn();
    const redirectAction = consumeRedirectAction();
    let authInstance = null;
    const retryAuth = () => {
      if (cancelled || !mountedRef.current) return;
      const current = authInstance?.currentUser;
      if (!current) {
        if (!authBackendReadyRef.current) void ensureAuthBackend().catch(() => {});
        return;
      }
      if (authBackendReadyRef.current && sessionRetryUidRef.current !== current.uid) return;
      const observation = observationRef.current;
      const principal = firebasePrincipal(current);
      const isCurrent = () => !cancelled && mountedRef.current
        && observation === observationRef.current
        && firebasePrincipal(authInstance?.currentUser) === principal;
      void ensureAuthBackend()
        .then(() => isCurrent() ? applyFirebaseUser(authInstance.currentUser) : null)
        .catch(() => {
          if (isCurrent()) sessionRetryUidRef.current = current.uid;
        });
    };
    window.addEventListener('online', retryAuth);
    window.addEventListener('focus', retryAuth);
    const recoveryTimer = window.setInterval(retryAuth, AUTH_RECOVERY_POLL_MS);
    void ensureAuthBackend().catch(() => {});
    void firebaseAuthReady().then(async auth => {
      if (!auth || cancelled || !mountedRef.current) return;
      authInstance = auth;
      authInstanceRef.current = auth;
      setAuthTokenProvider(async force => {
        const owner = auth.currentUser;
        if (!owner || owner.uid !== authenticatedUidRef.current) return '';
        const token = await gameToken(owner, force);
        return auth.currentUser === owner && owner.uid === authenticatedUidRef.current ? token : '';
      });
      try {
        const redirectResult = await getRedirectResult(auth);
        if (cancelled || !mountedRef.current) return;
        if (redirectAction && !redirectResult) {
          setAuthServiceError(AUTH_FEEDBACK_CODES.REDIRECT_INCOMPLETE);
        } else if (redirectResult && redirectAction.endsWith('-link')) {
          setAuthNotice({ kind: 'success', code: AUTH_NOTICE_CODES.PROVIDER_LINKED });
        } else if (redirectResult && redirectAction.endsWith('reauthenticate')) {
          setAuthNotice({ kind: 'success', code: AUTH_NOTICE_CODES.REAUTHENTICATED });
        }
      } catch (error) {
        if (cancelled || !mountedRef.current) return;
        const code = feedbackCodeFor(error, redirectAction);
        if (auth.currentUser) setAuthNotice({ kind: 'error', code });
        else setAuthServiceError(code);
      }
      if (authReturn.feedback) setAuthServiceError(authReturn.feedback);
      unsubscribe = onIdTokenChanged(auth, async nextUser => {
        if (cancelled || !mountedRef.current) return;
        const observation = ++observationRef.current;
        const principal = firebasePrincipal(nextUser);
        if (observedPrincipalRef.current !== principal) {
          observedPrincipalRef.current = principal;
          bootSequenceRef.current += 1;
          sessionBootstrapRef.current.clear();
        }
        const isCurrent = () => !cancelled && mountedRef.current
          && observation === observationRef.current
          && (auth.currentUser?.uid || '') === (nextUser?.uid || '');
        const shouldBlock = !authCheckedRef.current
          || Boolean(nextUser && authenticatedUidRef.current !== nextUser.uid);
        if (shouldBlock) setIsLoadingAuth(true);
        if (!nextUser) {
          await applyFirebaseUser(nextUser);
        } else {
          try {
            await ensureAuthBackend();
            if (!isCurrent()) return;
            await applyFirebaseUser(auth.currentUser);
          } catch (error) {
            if (isCurrent()) {
              const code = feedbackCodeFor(error);
              setFirebaseUser(nextUser);
              setAuthServiceError(code);
              sessionRetryUidRef.current = nextUser.uid;
              if (authenticatedUidRef.current !== nextUser.uid) {
                authenticatedUidRef.current = '';
                setUser(null);
                setIsAuthenticated(false);
              }
            }
          }
        }
        if (isCurrent()) {
          authCheckedRef.current = true;
          setAuthChecked(true);
          setIsLoadingAuth(false);
        }
      });
    }).catch(error => {
      if (!cancelled && mountedRef.current) {
        setAuthServiceError(feedbackCodeFor(error));
        authCheckedRef.current = true;
        setAuthChecked(true);
        setIsLoadingAuth(false);
      }
    });

    return () => {
      cancelled = true;
      mountedRef.current = false;
      authInstanceRef.current = null;
      observationRef.current += 1;
      bootSequenceRef.current += 1;
      readinessPromiseRef.current = null;
      window.clearInterval(recoveryTimer);
      window.removeEventListener('online', retryAuth);
      window.removeEventListener('focus', retryAuth);
      unsubscribe();
      sessionBootstrapRef.current.clear();
      setAuthTokenProvider(null);
    };
  }, [applyFirebaseUser, ensureAuthBackend]);

  const configuredAuth = useCallback(async () => {
    return requireConfigured(await firebaseAuthReady());
  }, []);

  const retryAuthBackend = useCallback(async () => {
    authBackendReadyRef.current = false;
    setAuthBackendReady(false);
    // A manual retry must be able to replace a still-pending readiness probe.
    // The old promise remains harmless: its completion handlers check their
    // request identity before changing the current readiness state.
    readinessPromiseRef.current = null;
    await ensureAuthBackend();
    const instance = await configuredAuth();
    const current = instance.currentUser;
    if (current) {
      await applyFirebaseUser(current, { forceRefresh: true, throwOnFailure: true });
    }
    return true;
  }, [applyFirebaseUser, configuredAuth, ensureAuthBackend]);

  const login = useCallback(async id => {
    const action = id === 'google.com' ? AUTH_THROTTLE_ACTIONS.GOOGLE_LOGIN : AUTH_THROTTLE_ACTIONS.GITHUB_LOGIN;
    requireThrottle(action);
    const instance = requireConfigured(authInstanceRef.current);
    if (!authBackendReadyRef.current) throw feedbackError(AUTH_FEEDBACK_CODES.BACKEND_NOT_READY);
    setAuthServiceError('');
    setAuthNotice(null);
    try {
      // Open directly from the click. The token observer alone owns bootstrap,
      // including after redirects and when Firebase changes users in another tab.
      const result = await authorize(id, 'login', instance, signInWithPopup, signInWithRedirect);
      if (result) clearAuthThrottle(action);
      return result?.user || null;
    } catch (error) {
      if (error?.feedbackCode === AUTH_FEEDBACK_CODES.RATE_LIMITED) recordAuthRateLimit(action);
      throw error;
    }
  }, []);

  const updateProvider = useCallback(async (id, link) => {
    if (!isGameProvider(id)) throw feedbackError(AUTH_FEEDBACK_CODES.PROVIDER_NOT_ALLOWED);
    const instance = requireConfigured(authInstanceRef.current);
    const current = instance.currentUser;
    if (!current || current.uid !== authenticatedUidRef.current) throw feedbackError(AUTH_FEEDBACK_CODES.INVALID_CREDENTIAL);
    const linked = providerIds(current);
    if (linked.includes(id) === link) return current;
    if (!link && linked.length <= 1) throw feedbackError(AUTH_FEEDBACK_CODES.LAST_PROVIDER);
    try {
      const token = await current.getIdTokenResult();
      if (current !== instance.currentUser || !isGameProvider(token.signInProvider)) {
        throw feedbackError(AUTH_FEEDBACK_CODES.INVALID_CREDENTIAL);
      }
      if (!isRecentAuthTime(token.authTime)) {
        const verified = await authorize(token.signInProvider, 'reauthenticate', current,
          reauthenticateWithPopup, reauthenticateWithRedirect);
        if (verified) setAuthNotice({ kind: 'success', code: AUTH_NOTICE_CODES.REAUTHENTICATED });
        return null;
      }
      if (link) {
        const result = await authorize(id, 'link', current, linkWithPopup, linkWithRedirect);
        if (!result) return null;
      } else {
        await unlink(current, id);
      }
      if (current !== instance.currentUser) return null;
      await applyFirebaseUser(current, { forceRefresh: true, throwOnFailure: true });
      return current;
    } catch (error) {
      throw feedbackError(feedbackCodeFor(error, id), error);
    }
  }, [applyFirebaseUser]);

  const logout = useCallback(async () => {
    const instance = await firebaseAuthReady();
    try {
      if (instance) await signOut(instance);
    } catch (error) {
      throw feedbackError(feedbackCodeFor(error), error);
    }
    observationRef.current += 1;
    bootSequenceRef.current += 1;
    observedPrincipalRef.current = '';
    sessionBootstrapRef.current.clear();
    authenticatedUidRef.current = '';
    sessionRetryUidRef.current = '';
    if (!mountedRef.current) return;
    setIsLoadingAuth(false);
    setFirebaseUser(null);
    setUser(null);
    setIsAuthenticated(false);
    setAuthChecked(true);
    setAuthServiceError('');
    setAuthNotice(null);
  }, []);

  const clearAuthNotice = useCallback(() => setAuthNotice(null), []);
  const getCooldownRemaining = useCallback(() => ({
    github: authThrottleRemaining(AUTH_THROTTLE_ACTIONS.GITHUB_LOGIN),
    google: authThrottleRemaining(AUTH_THROTTLE_ACTIONS.GOOGLE_LOGIN),
  }), []);

  const value = useMemo(() => ({
    user,
    firebaseUser,
    isAuthenticated,
    isLoadingAuth,
    authChecked,
    authBackend: isAuthenticated ? 'firebase-cloudflare' : null,
    authServiceError,
    authNotice,
    authBackendReady,
    firebaseConfigured: isFirebaseConfigured,
    providers: providerIds(firebaseUser),
    loginWithGoogle: () => login('google.com'),
    loginWithGitHub: () => login('github.com'),
    updateProvider,
    logout,
    clearAuthNotice,
    retryAuthBackend,
    cooldownRemaining: getCooldownRemaining,
  }), [
    authBackendReady, authChecked, authNotice, authServiceError, clearAuthNotice, firebaseUser,
    getCooldownRemaining, isAuthenticated, isLoadingAuth, login, logout, retryAuthBackend, updateProvider, user,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}
