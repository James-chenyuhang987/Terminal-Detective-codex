export const AUTH_FEEDBACK_CODES = Object.freeze({
  CONFIG_MISSING: 'config_missing',
  INVALID_CREDENTIAL: 'invalid_credential',
  RATE_LIMITED: 'rate_limited',
  GITHUB_CANCELLED: 'github_cancelled',
  GOOGLE_CANCELLED: 'google_cancelled',
  ACCOUNT_EXISTS: 'account_exists',
  POPUP_BLOCKED: 'popup_blocked',
  REDIRECT_INCOMPLETE: 'redirect_incomplete',
  NETWORK: 'network',
  DOMAIN_UNAUTHORIZED: 'domain_unauthorized',
  PROVIDER_DISABLED: 'provider_disabled',
  PROVIDER_NOT_ALLOWED: 'provider_not_allowed',
  BROWSER_UNSUPPORTED: 'browser_unsupported',
  BACKEND_MISMATCH: 'backend_mismatch',
  RECENT_LOGIN_REQUIRED: 'recent_login_required',
  LAST_PROVIDER: 'last_provider',
  PROFILE_CONFLICT: 'profile_conflict',
  ACCOUNT_DISABLED: 'account_disabled',
  BACKEND_NOT_READY: 'backend_not_ready',
  UNKNOWN: 'unknown',
});

export const AUTH_NOTICE_CODES = Object.freeze({
  PROVIDER_LINKED: 'provider_linked',
  REAUTHENTICATED: 'reauthenticated',
});

export function mapFirebaseAuthError(error, provider = '') {
  const code = String(error?.code || '').toLowerCase();
  if (code === 'auth_provider_not_allowed') return AUTH_FEEDBACK_CODES.PROVIDER_NOT_ALLOWED;
  if (code.includes('configuration-not-found') || code.includes('invalid-api-key')) return AUTH_FEEDBACK_CODES.CONFIG_MISSING;
  if (code.includes('invalid-credential') || code.includes('user-not-found') || code.includes('user-mismatch') || code.includes('user-token-expired') || code.includes('invalid-user-token')) return AUTH_FEEDBACK_CODES.INVALID_CREDENTIAL;
  if (code.includes('user-disabled')) return AUTH_FEEDBACK_CODES.ACCOUNT_DISABLED;
  if (code.includes('too-many-requests') || code.includes('quota-exceeded')) return AUTH_FEEDBACK_CODES.RATE_LIMITED;
  if (code.includes('popup-closed-by-user') || code.includes('cancelled-popup-request') || code.includes('redirect-cancelled') || code.includes('user-cancelled')) {
    return provider.startsWith('google') ? AUTH_FEEDBACK_CODES.GOOGLE_CANCELLED : AUTH_FEEDBACK_CODES.GITHUB_CANCELLED;
  }
  if (code.includes('account-exists-with-different-credential') || code.includes('credential-already-in-use') || code.includes('email-already-in-use')) return AUTH_FEEDBACK_CODES.ACCOUNT_EXISTS;
  if (code.includes('popup-blocked')) return AUTH_FEEDBACK_CODES.POPUP_BLOCKED;
  if (code.includes('network-request-failed') || code.includes('internal-error') || code.includes('timeout') || error?.name === 'AbortError') return AUTH_FEEDBACK_CODES.NETWORK;
  if (code.includes('unauthorized-domain') || code.includes('app-not-authorized') || code.includes('invalid-continue-uri') || code.includes('missing-continue-uri')) return AUTH_FEEDBACK_CODES.DOMAIN_UNAUTHORIZED;
  if (code.includes('operation-not-allowed') || code.includes('invalid-oauth-client-id') || code.includes('provider-disabled')) return AUTH_FEEDBACK_CODES.PROVIDER_DISABLED;
  if (code.includes('web-storage-unsupported') || code.includes('operation-not-supported-in-this-environment')) return AUTH_FEEDBACK_CODES.BROWSER_UNSUPPORTED;
  if (code.includes('requires-recent-login')) return AUTH_FEEDBACK_CODES.RECENT_LOGIN_REQUIRED;
  return AUTH_FEEDBACK_CODES.UNKNOWN;
}

export function authRedirectFeedback(params = {}) {
  const code = String(params.error_code || params.code || '').toLowerCase();
  const error = String(params.error || '').toLowerCase();
  const description = String(params.error_description || '').toLowerCase();
  const combined = `${code} ${error} ${description}`;
  const provider = String(params.auth || params.provider || '').toLowerCase();
  if (!combined.trim()) return '';
  if (combined.includes('too_many') || combined.includes('too-many') || combined.includes('rate') || combined.includes('quota')) return AUTH_FEEDBACK_CODES.RATE_LIMITED;
  if (combined.includes('operation-not-allowed') || combined.includes('provider-disabled')) return AUTH_FEEDBACK_CODES.PROVIDER_DISABLED;
  if (combined.includes('access_denied') || combined.includes('cancel')) {
    return provider.includes('google') ? AUTH_FEEDBACK_CODES.GOOGLE_CANCELLED : AUTH_FEEDBACK_CODES.GITHUB_CANCELLED;
  }
  if (combined.includes('unauthorized') || combined.includes('redirect') || combined.includes('configuration')) return AUTH_FEEDBACK_CODES.DOMAIN_UNAUTHORIZED;
  return AUTH_FEEDBACK_CODES.UNKNOWN;
}
