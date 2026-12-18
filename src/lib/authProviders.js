// Only the provider of the current sign-in can authorize a game session.
// A linked identity alone does not prove that the player used it to sign in.
export const GAME_PROVIDERS = Object.freeze(['google.com', 'github.com']);

export function isGameProvider(provider) {
  return GAME_PROVIDERS.includes(provider);
}

export function hasGameProviderPolicy(config) {
  const providers = config?.allowed_providers;
  return config?.email_password === false && config?.google === true && config?.github === true
    && Array.isArray(providers) && providers.length === GAME_PROVIDERS.length
    && GAME_PROVIDERS.every(id => providers.includes(id));
}

export function providerIds(user) {
  return [...new Set((user?.providerData || []).map(item => item?.providerId).filter(isGameProvider))];
}

export async function gameToken(user, forceRefresh = false) {
  if (!user) return '';
  const result = await user.getIdTokenResult(Boolean(forceRefresh));
  if (!isGameProvider(result.signInProvider)) {
    throw Object.assign(new Error('AUTH_PROVIDER_NOT_ALLOWED'), {
      code: 'AUTH_PROVIDER_NOT_ALLOWED', httpStatus: 403,
    });
  }
  return result.token;
}
