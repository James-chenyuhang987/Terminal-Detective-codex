import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AUTH_FEEDBACK_CODES,
  authRedirectFeedback,
  mapFirebaseAuthError,
} from '../src/lib/authErrors.js';
import { gameToken, providerIds } from '../src/lib/authProviders.js';
import { isRecentAuthTime } from '../src/lib/authSession.js';

test('the current sign-in method is checked independently of linked identities on every refresh', async () => {
  const user = {
    providerData: [{ providerId: 'google.com' }],
    getIdTokenResult: async force => ({ token: 'token', signInProvider: force ? 'password' : 'google.com' }),
  };
  assert.equal(await gameToken(user), 'token');
  await assert.rejects(gameToken(user, true), e => e.code === 'AUTH_PROVIDER_NOT_ALLOWED' && e.httpStatus === 403);
  assert.equal(await gameToken(null), '');
});

test('Firebase errors map to stable player-facing categories', () => {
  assert.equal(mapFirebaseAuthError({ code: 'auth/invalid-credential' }), AUTH_FEEDBACK_CODES.INVALID_CREDENTIAL);
  assert.equal(mapFirebaseAuthError({ code: 'auth/email-already-in-use' }), AUTH_FEEDBACK_CODES.ACCOUNT_EXISTS);
  assert.equal(mapFirebaseAuthError({ code: 'auth/too-many-requests' }), AUTH_FEEDBACK_CODES.RATE_LIMITED);
  assert.equal(mapFirebaseAuthError({ code: 'auth/popup-closed-by-user' }), AUTH_FEEDBACK_CODES.GITHUB_CANCELLED);
  assert.equal(mapFirebaseAuthError({ code: 'auth/account-exists-with-different-credential' }), AUTH_FEEDBACK_CODES.ACCOUNT_EXISTS);
  assert.equal(mapFirebaseAuthError({ code: 'auth/popup-closed-by-user' }, 'google.com'), AUTH_FEEDBACK_CODES.GOOGLE_CANCELLED);
  assert.equal(mapFirebaseAuthError({ code: 'auth/user-mismatch' }), AUTH_FEEDBACK_CODES.INVALID_CREDENTIAL);
  assert.equal(mapFirebaseAuthError({ name: 'AbortError' }), AUTH_FEEDBACK_CODES.NETWORK);
  assert.equal(mapFirebaseAuthError({ code: 'auth/unauthorized-domain' }), AUTH_FEEDBACK_CODES.DOMAIN_UNAUTHORIZED);
  assert.equal(mapFirebaseAuthError({ code: 'auth/operation-not-allowed' }), AUTH_FEEDBACK_CODES.PROVIDER_DISABLED);
  assert.equal(mapFirebaseAuthError({ code: 'auth/web-storage-unsupported' }), AUTH_FEEDBACK_CODES.BROWSER_UNSUPPORTED);
});

test('redirect errors are reduced to safe feedback categories', () => {
  assert.equal(authRedirectFeedback({ error: 'access_denied' }), AUTH_FEEDBACK_CODES.GITHUB_CANCELLED);
  assert.equal(authRedirectFeedback({ auth: 'google-login', error: 'access_denied' }), AUTH_FEEDBACK_CODES.GOOGLE_CANCELLED);
  assert.equal(authRedirectFeedback({ error_code: 'too_many_attempts' }), AUTH_FEEDBACK_CODES.RATE_LIMITED);
  assert.equal(authRedirectFeedback({ error_code: 'auth/too-many-requests' }), AUTH_FEEDBACK_CODES.RATE_LIMITED);
  assert.equal(authRedirectFeedback({ error_description: 'unauthorized redirect domain' }), AUTH_FEEDBACK_CODES.DOMAIN_UNAUTHORIZED);
  assert.equal(authRedirectFeedback({ error_description: 'auth/operation-not-allowed' }), AUTH_FEEDBACK_CODES.PROVIDER_DISABLED);
  assert.equal(authRedirectFeedback({}), '');
});

test('recent authentication accepts only a bounded, non-future timestamp', () => {
  const now = Date.parse('2026-08-31T12:00:00.000Z');
  assert.equal(isRecentAuthTime('2026-08-31T11:56:00.000Z', now), true);
  assert.equal(isRecentAuthTime('2026-08-31T11:54:59.000Z', now), false);
  assert.equal(isRecentAuthTime('2026-08-31T12:00:59.000Z', now), true);
  assert.equal(isRecentAuthTime('2026-08-31T12:01:01.000Z', now), false);
  assert.equal(isRecentAuthTime('not-a-date', now), false);
});

test('provider helpers deduplicate Firebase identities', () => {
  const user = { providerData: [
    { providerId: 'password' },
    { providerId: 'github.com' },
    { providerId: 'github.com' },
  ] };
  assert.deepEqual(providerIds(user), ['github.com']);
  assert.deepEqual(providerIds({ providerData: [{ providerId: 'google.com' }, { providerId: 'phone' }] }), ['google.com']);
  assert.deepEqual(providerIds(null), []);
});
