import { pathToFileURL } from 'node:url';
import { loadEnv } from 'vite';
import { GAME_PROVIDERS } from '../src/lib/authProviders.js';
import { checkCloudflareRelease } from './check-cloudflare-release.mjs';

const base = 'https://identitytoolkit.googleapis.com/v1/';
const providerOrigins = { 'google.com': 'https://accounts.google.com', 'github.com': 'https://github.com' };

// Firebase returns session IDs and state in authorization URLs. Inspect only
// the public protocol fields in memory and never log requests, bodies or URLs.
async function request(apiKey, label, payload, fetchImpl) {
  const endpoint = new URL(payload ? './accounts:createAuthUri' : 'projects', base);
  endpoint.searchParams.set('key', apiKey);
  for (let attempt = 0; attempt < 2; attempt++) {
    let response;
    let body;
    try {
      response = await fetchImpl(endpoint, {
        method: payload ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(10_000),
        ...(payload && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
      });
      body = await response.json();
    } catch {
      if (!attempt) continue;
      throw new Error(label + ' could not reach Firebase.');
    }
    if (response.ok) return body;
    if (!attempt && response.status >= 500) continue;
    const disabled = body?.error?.message?.startsWith('OPERATION_NOT_ALLOWED');
    throw new Error(label + (disabled ? ' is disabled in Firebase.' : ' failed the Firebase configuration check.'));
  }
}

export async function checkOAuth(env, hosts, fetchImpl = fetch) {
  const { VITE_FIREBASE_APP_ID: appId, VITE_FIREBASE_API_KEY: key, VITE_FIREBASE_AUTH_DOMAIN: domain } = env;
  const project = await request(key, 'Project', null, fetchImpl);
  if (String(project?.projectId) !== appId.split(':')[1]) throw new Error('Firebase project number and Web App ID differ.');
  if (!Array.isArray(project.authorizedDomains) || hosts.some(host => !project.authorizedDomains.includes(host))) {
    throw new Error('A game hostname is missing from Firebase authorized domains.');
  }
  const continueUri = 'https://' + domain + '/__/auth/handler';
  for (const providerId of GAME_PROVIDERS) {
    const response = await request(key, providerId, {
      providerId, continueUri, oauthScope: providerId === 'google.com' ? 'email profile' : 'user:email',
    }, fetchImpl);
    const uri = URL.canParse(response?.authUri) ? new URL(response.authUri) : null;
    if (response?.providerId !== providerId || uri?.origin !== providerOrigins[providerId]
      || !uri.searchParams.get('client_id') || uri.searchParams.get('redirect_uri') !== continueUri) {
      throw new Error(providerId + ' returned an unexpected OAuth authorization endpoint or callback.');
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const release = await checkCloudflareRelease();
  const hosts = ['localhost', 'terminal-detective-codex.terminal-detective.workers.dev',
    ...release.allowedOrigins.map(origin => new URL(origin).hostname)];
  await checkOAuth(loadEnv('production', process.cwd(), 'VITE_'), hosts);
  console.log('Firebase accepted Google and GitHub authorization requests. Game domains and callbacks match.');
}
