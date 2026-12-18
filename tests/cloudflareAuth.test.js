import test from 'node:test';
import assert from 'node:assert/strict';
import { exportJWK, generateKeyPair, importJWK, SignJWT } from 'jose';

import {
  authInternals,
  firebaseAuthConfigured,
  verifyFirebaseToken,
} from '../cloudflare/worker/auth.js';
import { authorityDB } from './cloudflareAuthorityDB.js';
import { profileInternals } from '../cloudflare/worker/profile.js';

const PROJECT_ID = 'terminal-detective-test';
const NOW = 1_800_000_000;

async function signedToken(overrides = {}, signingKey = null) {
  const pair = signingKey || await generateKeyPair('RS256');
  const publicJwk = await exportJWK(pair.publicKey);
  const publicKey = await importJWK(publicJwk, 'RS256');
  const payload = {
    aud: PROJECT_ID,
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    sub: 'firebase-user-123',
    email: 'detective@example.com',
    email_verified: true,
    iat: NOW - 30,
    auth_time: NOW - 60,
    exp: NOW + 3600,
    firebase: { sign_in_provider: 'google.com', identities: { 'google.com': ['123'] } },
    ...overrides,
  };
  const token = await new SignJWT(payload)
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .sign(pair.privateKey);
  return { token, publicKey, pair };
}

test('Firebase bearer extraction accepts one well-formed token only', () => {
  assert.equal(authInternals.extractBearer(new Request('https://game.example', {
    headers: { Authorization: 'Bearer abc.def.ghi' },
  })), 'abc.def.ghi');
  assert.equal(authInternals.extractBearer(new Request('https://game.example')), '');
  assert.equal(authInternals.extractBearer(new Request('https://game.example', {
    headers: { Authorization: 'Basic abc' },
  })), '');
});

test('Firebase configuration rejects deployment placeholders', () => {
  assert.equal(firebaseAuthConfigured({ FIREBASE_PROJECT_ID: PROJECT_ID }), true);
  assert.equal(firebaseAuthConfigured({ FIREBASE_PROJECT_ID: '' }), false);
  assert.equal(firebaseAuthConfigured({ FIREBASE_PROJECT_ID: 'REPLACE_WITH_FIREBASE_PROJECT_ID' }), false);
  assert.equal(firebaseAuthConfigured({ FIREBASE_PROJECT_ID: 'bad project id' }), false);
  assert.equal(firebaseAuthConfigured({ FIREBASE_PROJECT_ID: 'a' }), false);
});

test('Firebase token verification enforces signature and required claims', async () => {
  const valid = await signedToken();
  const options = {
    currentDate: new Date(NOW * 1000),
    nowSeconds: NOW,
    keyResolver: async kid => {
      assert.equal(kid, 'test-key');
      return valid.publicKey;
    },
  };
  const claims = await verifyFirebaseToken(valid.token, { FIREBASE_PROJECT_ID: PROJECT_ID }, options);
  assert.equal(claims.sub, 'firebase-user-123');

  const wrongAudience = await signedToken({ aud: 'other-project' });
  await assert.rejects(
    verifyFirebaseToken(wrongAudience.token, { FIREBASE_PROJECT_ID: PROJECT_ID }, {
      ...options, keyResolver: async () => wrongAudience.publicKey,
    }),
    error => error.code === 'INVALID_FIREBASE_TOKEN',
  );

  const wrongIssuer = await signedToken({ iss: 'https://securetoken.google.com/other-project' });
  await assert.rejects(
    verifyFirebaseToken(wrongIssuer.token, { FIREBASE_PROJECT_ID: PROJECT_ID }, {
      ...options, keyResolver: async () => wrongIssuer.publicKey,
    }),
    error => error.code === 'INVALID_FIREBASE_TOKEN',
  );

  for (const provider of ['password', 'custom', 'anonymous', 'phone', 'facebook.com', '', undefined]) {
    const denied = await signedToken({
      firebase: { sign_in_provider: provider, identities: { 'github.com': ['1'], 'google.com': ['2'] } },
    }, valid.pair);
    await assert.rejects(
      verifyFirebaseToken(denied.token, { FIREBASE_PROJECT_ID: PROJECT_ID }, options),
      error => error.code === 'AUTH_PROVIDER_NOT_ALLOWED' && error.status === 403,
    );
  }

  const expired = await signedToken({ exp: NOW - 1 });
  await assert.rejects(
    verifyFirebaseToken(expired.token, { FIREBASE_PROJECT_ID: PROJECT_ID }, {
      ...options, keyResolver: async () => expired.publicKey,
    }),
    error => error.code === 'TOKEN_EXPIRED',
  );

  const attacker = await signedToken();
  await assert.rejects(
    verifyFirebaseToken(attacker.token, { FIREBASE_PROJECT_ID: PROJECT_ID }, options),
    error => error.code === 'INVALID_FIREBASE_TOKEN',
  );
});

test('Firebase claims reject missing identity fields and future authentication times', () => {
  const claims = {
    aud: PROJECT_ID,
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    sub: 'firebase-user-123',
    email: 'detective@example.com',
    email_verified: true,
    iat: NOW - 30,
    auth_time: NOW - 60,
    exp: NOW + 3600,
  };
  assert.throws(
    () => authInternals.validateClaims({ ...claims, sub: '' }, PROJECT_ID, NOW),
    error => error.code === 'INVALID_FIREBASE_TOKEN',
  );
  assert.throws(
    () => authInternals.validateClaims({ ...claims, email: null }, PROJECT_ID, NOW),
    error => error.code === 'AUTH_PROVIDER_NOT_ALLOWED' && error.status === 403,
  );
  assert.throws(
    () => authInternals.validateClaims({ ...claims, iat: NOW + 301 }, PROJECT_ID, NOW),
    error => error.code === 'INVALID_FIREBASE_TOKEN',
  );
  assert.throws(
    () => authInternals.validateClaims({ ...claims, auth_time: NOW + 301 }, PROJECT_ID, NOW),
    error => error.code === 'INVALID_FIREBASE_TOKEN',
  );
  assert.throws(
    () => authInternals.validateClaims({ ...claims, iat: NOW + 300, auth_time: NOW + 301 }, PROJECT_ID, NOW),
    error => error.code === 'INVALID_FIREBASE_TOKEN',
  );
  assert.throws(
    () => authInternals.validateClaims({ ...claims, iat: 0 }, PROJECT_ID, NOW),
    error => error.code === 'INVALID_FIREBASE_TOKEN',
  );
  assert.throws(
    () => authInternals.validateClaims({ ...claims, auth_time: claims.iat + 301 }, PROJECT_ID, NOW),
    error => error.code === 'INVALID_FIREBASE_TOKEN',
  );
  assert.throws(
    () => authInternals.validateClaims({
      ...claims,
      iat: NOW + 100,
      exp: NOW + 100,
    }, PROJECT_ID, NOW),
    error => error.code === 'INVALID_FIREBASE_TOKEN',
  );
});

test('Firebase providers expose only supported sign-in methods', () => {
  assert.deepEqual(authInternals.firebaseProviders({
    firebase: {
      sign_in_provider: 'github.com',
      identities: { email: ['detective@example.com'], 'github.com': ['1'], 'google.com': ['2'] },
    },
  }), ['github.com', 'google.com']);
  assert.deepEqual(authInternals.firebaseProviders({
    firebase: {
      sign_in_provider: 'password',
      identities: { email: ['detective@example.com'] },
    },
  }), []);
  assert.equal(authInternals.cacheMaxAge('public, max-age=120, must-revalidate'), 120);
  assert.equal(authInternals.cacheMaxAge(''), 3600);
});

test('OAuth accounts without a verified email keep separate private storage keys and honest session metadata', async () => {
  const DB = authorityDB();
  const env = { DB, FIREBASE_PROJECT_ID: PROJECT_ID };
  const pair = await generateKeyPair('RS256');
  const options = { currentDate: new Date(NOW * 1000), nowSeconds: NOW, keyResolver: async () => pair.publicKey };
  const oldProfile = DB.profile();
  for (const [sub, email, email_verified] of [['CaseA', undefined, undefined], ['casea', 'detective@example.com', false]]) {
    const { token } = await signedToken({
      sub, email, email_verified, firebase: { sign_in_provider: 'github.com', identities: { 'github.com': [sub] } },
    }, pair);
    const claims = await verifyFirebaseToken(token, env, options);
    const account = await authInternals.upsertFirebaseUser(env, claims);
    assert.equal(account.email, null);
    assert.equal(account.email_verified, false);
    assert.equal(account.sign_in_provider, 'github.com');
    assert.doesNotMatch(JSON.stringify(account), /uid:|detective@example/);
    assert.equal(DB.profile(sub).user_id, sub);
    const stored = DB.sqlite.prepare('SELECT email, email_verified FROM users WHERE id = ?').get(sub);
    assert.match(stored.email, /^uid:[a-f0-9]+$/);
    assert.equal(stored.email_verified, 0);
  }
  assert.deepEqual(DB.profile(), oldProfile);
  const { token } = await signedToken({
    sub: 'CaseA', email: 'new@example.com',
    firebase: { sign_in_provider: 'google.com', identities: { 'github.com': ['CaseA'], 'google.com': ['2'] } },
  }, pair);
  const before = DB.profile('CaseA');
  const updated = await authInternals.upsertFirebaseUser(env, await verifyFirebaseToken(token, env, options));
  assert.equal(updated.email_verified, true);
  assert.deepEqual(updated.auth_providers, ['github.com', 'google.com']);
  assert.deepEqual(DB.profile('CaseA'), before);
  assert.equal(DB.count('users'), 4);
  assert.equal(DB.sqlite.prepare('SELECT email_verified FROM users WHERE id = ?').get('CaseA').email_verified, 1);
  DB.sqlite.close();
});

test('a matching verified address never grants a second UID access to the first profile', async () => {
  const DB = authorityDB({ gold: 50 });
  const existing = DB.profile();
  await assert.rejects(authInternals.upsertFirebaseUser({ DB }, {
    sub: 'other', email: 'Detective@example.com', email_verified: true, firebase: { sign_in_provider: 'github.com' },
  }), error => error.status === 409 && error.code === 'FIREBASE_PROFILE_CONFLICT');
  assert.equal(DB.profile('other'), undefined);
  assert.deepEqual(DB.profile(), existing);
  DB.sqlite.close();
});

test('Google signing key refresh is shared and unknown key refreshes are throttled', async () => {
  authInternals.resetKeyCache();
  let fetches = 0;
  let imports = 0;
  const fetchKeys = async () => {
    fetches += 1;
    return new Response(JSON.stringify({ known: 'certificate' }), {
      headers: { 'cache-control': 'public, max-age=120' },
    });
  };
  const importCertificate = async certificate => {
    imports += 1;
    assert.equal(certificate, 'certificate');
    return { type: 'public-key' };
  };

  const [first, second] = await Promise.all([
    authInternals.firebaseKey('known', fetchKeys, importCertificate),
    authInternals.firebaseKey('known', fetchKeys, importCertificate),
  ]);
  assert.equal(first, second);
  assert.equal(fetches, 1);
  assert.equal(imports, 1);

  await assert.rejects(
    authInternals.firebaseKey('missing', fetchKeys, importCertificate),
    error => error.code === 'INVALID_FIREBASE_TOKEN',
  );
  await assert.rejects(
    authInternals.firebaseKey('another-missing', fetchKeys, importCertificate),
    error => error.code === 'INVALID_FIREBASE_TOKEN',
  );
  assert.equal(fetches, 1);
});

test('Google signing key failures use a short shared retry backoff', async () => {
  authInternals.resetKeyCache();
  let fetches = 0;
  const unavailable = async () => {
    fetches += 1;
    throw new Error('metadata offline');
  };

  const failures = await Promise.allSettled([
    authInternals.firebaseKey('missing-a', unavailable, async () => null),
    authInternals.firebaseKey('missing-b', unavailable, async () => null),
  ]);
  for (const failure of failures) {
    assert.equal(failure.status, 'rejected');
    assert.equal(failure.reason.code, 'FIREBASE_KEYS_UNAVAILABLE');
    assert.equal(failure.reason.status, 503);
  }
  await assert.rejects(
    authInternals.firebaseKey('missing-c', unavailable, async () => null),
    error => error.code === 'FIREBASE_KEYS_UNAVAILABLE' && error.status === 503,
  );
  assert.equal(fetches, 2);
});

test('Google signing key timeout covers a stalled successful response body', async () => {
  authInternals.resetKeyCache();
  let fetches = 0;
  const stalledBody = async () => {
    fetches += 1;
    return {
      ok: true,
      status: 200,
      headers: new Headers({ 'cache-control': 'public, max-age=120' }),
      json: () => new Promise(() => {}),
    };
  };

  await assert.rejects(
    authInternals.firebaseKey('missing', stalledBody, async () => null, 5),
    error => error.code === 'FIREBASE_KEYS_UNAVAILABLE' && error.status === 503,
  );
  assert.equal(fetches, 2);
});

test('unknown signing keys share refreshes and failures do not start the long throttle', async () => {
  authInternals.resetKeyCache();
  const realNow = Date.now;
  let now = 1_800_000_000_000;
  let fetches = 0;
  Date.now = () => now;
  const unavailable = async () => {
    fetches += 1;
    throw new Error('metadata offline');
  };
  try {
    const failures = await Promise.allSettled([
      authInternals.firebaseKey('rotated-a', unavailable, async () => null),
      authInternals.firebaseKey('rotated-b', unavailable, async () => null),
    ]);
    assert.deepEqual(failures.map(item => item.status), ['rejected', 'rejected']);
    assert.equal(fetches, 2);

    now += 6_000;
    await assert.rejects(
      authInternals.firebaseKey('rotated-c', unavailable, async () => null),
      error => error.code === 'FIREBASE_KEYS_UNAVAILABLE',
    );
    assert.equal(fetches, 4);
  } finally {
    Date.now = realNow;
    authInternals.resetKeyCache();
  }
});

test('Firebase user bootstrap is idempotent for concurrent first requests', async () => {
  const users = new Map();
  const profiles = new Set();
  let batches = 0;
  const DB = {
    prepare(sql) {
      return {
        sql,
        args: [],
        bind(...args) { this.args = args; return this; },
        async first() { return null; },
      };
    },
    async batch(statements) {
      batches += 1;
      for (const statement of statements) {
        if (statement.sql.includes('INSERT INTO users')) users.set(statement.args[0], statement.args[1]);
        if (statement.sql.includes('INSERT INTO profiles')) profiles.add(statement.args[0]);
      }
    },
  };
  const claims = {
    sub: 'firebase-user-123',
    email: 'Detective@Example.com',
    name: 'Detective',
    picture: 'https://example.com/avatar.png',
    email_verified: true, firebase: { sign_in_provider: 'google.com', identities: { 'google.com': ['123'] } },
  };

  const [first, second] = await Promise.all([
    authInternals.upsertFirebaseUser({ DB }, claims),
    authInternals.upsertFirebaseUser({ DB }, claims),
  ]);
  assert.deepEqual(first, second);
  assert.equal(first.email, 'detective@example.com');
  assert.equal(users.size, 1);
  assert.equal(profiles.size, 1);
  assert.equal(batches, 2);
});

test('Firebase user bootstrap repairs a missing profile atomically for existing users', async () => {
  let profilePresent = false;
  let batches = 0;
  let batchStatements = 0;
  const DB = {
    prepare(sql) {
      const statement = {
        sql,
        args: [],
        bind(...args) { this.args = args; return this; },
        async first() {
          if (sql.includes('SELECT id, email, email_verified, display_name, avatar_url FROM users')) {
            return {
              id: 'firebase-user-123', email: 'detective@example.com', email_verified: 1,
              display_name: 'Old name', avatar_url: null,
            };
          }
          return null;
        },
        async run() {
          if (sql.includes('INSERT INTO profiles')) profilePresent = true;
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
    async batch(statements) {
      batches += 1;
      batchStatements = statements.length;
      profilePresent = statements.some(statement => statement.sql.includes('INSERT INTO profiles'));
    },
  };
  const claims = {
    sub: 'firebase-user-123', email: 'detective@example.com', name: 'Detective',
    email_verified: true, firebase: { sign_in_provider: 'google.com', identities: { 'google.com': ['123'] } },
  };

  const user = await authInternals.upsertFirebaseUser({ DB }, claims);
  assert.equal(user.id, 'firebase-user-123');
  assert.equal(profilePresent, true);
  assert.equal(batches, 1);
  assert.equal(batchStatements, 2);
});

test('Firebase user bootstrap distinguishes identity conflicts from database outages', async () => {
  const previousConsoleError = console.error;
  console.error = () => {};
  const claims = {
    sub: 'firebase-user-123',
    email: 'detective@example.com',
    email_verified: true, firebase: { sign_in_provider: 'google.com', identities: { 'google.com': ['123'] } },
  };
  const failingDB = message => ({
    prepare(sql) {
      return {
        sql,
        bind() { return this; },
        async first() { return null; },
      };
    },
    async batch() { throw new Error(message); },
  });

  try {
    await assert.rejects(
      authInternals.upsertFirebaseUser({ DB: failingDB('UNIQUE constraint failed: users.email') }, claims),
      error => error.code === 'FIREBASE_PROFILE_CONFLICT' && error.status === 409,
    );
    await assert.rejects(
      authInternals.upsertFirebaseUser({ DB: failingDB('D1 unavailable') }, claims),
      error => error.code === 'DATABASE_UNAVAILABLE' && error.status === 503,
    );
  } finally {
    console.error = previousConsoleError;
  }
});

test('legacy profile patches fail closed for all fields', () => {
  assert.equal(profileInternals.cleanPatch({ gold: 500, detective_name: 'Nova' }), null);
  assert.equal(profileInternals.cleanPatch({ id: 'forged', gold: 500 }), null);
  assert.equal(profileInternals.cleanPatch([]), null);
  assert.equal(profileInternals.cleanPatch({ gold: Number.POSITIVE_INFINITY }), null);
  assert.equal(profileInternals.cleanPatch({ inventory: Array.from({ length: 4097 }) }), null);

  const polluted = JSON.parse('{"inventory":{"__proto__":{"isAdmin":true}}}');
  assert.equal(profileInternals.cleanPatch(polluted), null);
  assert.equal(profileInternals.cleanPatch({ inventory: [{ user_id: 'other-player' }] }), null);
  assert.equal({}.isAdmin, undefined);
});

test('profile storage rejects corrupt JSON and validates idempotency operation ids', async () => {
  assert.throws(
    () => profileInternals.parseProfile('{"gold":'),
    error => error.code === 'PROFILE_DATA_CORRUPT' && error.status === 500,
  );
  assert.throws(
    () => profileInternals.parseProfile('[]'),
    error => error.code === 'PROFILE_DATA_CORRUPT' && error.status === 500,
  );
  assert.deepEqual(profileInternals.parseProfile('{"gold":10}'), { gold: 10 });
  assert.equal(profileInternals.validOperationId('op-1234567890123456'), true);
  assert.equal(profileInternals.validOperationId('short'), false);
  assert.equal(await profileInternals.patchHash({ gold: 10 }), await profileInternals.patchHash({ gold: 10 }));
  assert.notEqual(await profileInternals.patchHash({ gold: 10 }), await profileInternals.patchHash({ gold: 11 }));
});
