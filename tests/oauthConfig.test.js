import test from 'node:test';
import assert from 'node:assert/strict';
import { checkOAuth } from '../scripts/check-oauth.mjs';

const env = {
  VITE_FIREBASE_API_KEY: 'test-public-key',
  VITE_FIREBASE_APP_ID: '1:456:web:abc',
  VITE_FIREBASE_AUTH_DOMAIN: 'example.firebaseapp.com',
};
const hosts = ['localhost', 'game.example'];

function stub(override) {
  const calls = [];
  const run = () => checkOAuth(env, hosts, async (url, options) => {
    assert.equal(url.origin, 'https://identitytoolkit.googleapis.com');
    assert.equal(options.redirect, 'error');
    const data = options.body && JSON.parse(options.body);
    calls.push(data?.providerId || 'project');
    const modified = override?.(data?.providerId);
    if (modified) return modified;
    if (!data) return Response.json({ projectId: '456', authorizedDomains: hosts });
    assert.equal(data.identifier, undefined);
    assert.equal(options.method, 'POST');
    assert.equal(data.continueUri, 'https://example.firebaseapp.com/__/auth/handler');
    const host = data.providerId === 'google.com' ? 'accounts.google.com' : 'github.com';
    return Response.json({
      providerId: data.providerId,
      authUri: 'https://' + host + '/authorize?client_id=public&redirect_uri=' + encodeURIComponent(data.continueUri),
    });
  });
  return { run, calls };
}

test('deployment checks authorized domains and both OAuth callbacks without signing in', async () => {
  const check = stub();
  await check.run();
  assert.deepEqual(check.calls, ['project', 'google.com', 'github.com']);
});

test('disabled providers, wrong client configuration and cross-project callback URLs fail without leaking payloads', async () => {
  for (const id of ['google.com', 'github.com']) {
    const disabled = stub(pid => pid === id && Response.json({ error: { message: 'OPERATION_NOT_ALLOWED private' } }, { status: 400 }));
    await assert.rejects(disabled.run(), e => e.message === id + ' is disabled in Firebase.');
    const wrong = stub(pid => pid === id && Response.json({
      providerId: id, authUri: 'https://' + (id === 'google.com' ? 'accounts.google.com' : 'github.com')
        + '/authorize?client_id=abc&redirect_uri=https://other.invalid&state=private',
    }));
    await assert.rejects(wrong.run(), e => !e.message.includes('private') && e.message.includes('callback'));
  }
  await assert.rejects(stub(() => Response.json({ projectId: '456', authorizedDomains: ['localhost'] })).run(), /hostname/);
  await assert.rejects(stub(() => Response.json({ projectId: '999' })).run(), /project number/);
  await assert.rejects(stub(() => { throw new Error('key=private'); }).run(), e => !e.message.includes('private'));
});
