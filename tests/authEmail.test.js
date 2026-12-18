import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('the app exposes only the two OAuth sign-in actions, including for legacy sessions', () => {
  const source = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');
  const gate = source('components/AuthGate.jsx');
  assert.match(gate, /auth\.loginWithGoogle/);
  assert.match(gate, /auth\.loginWithGitHub/);
  assert.doesNotMatch(gate, /<input|<form|verificationPending|验证邮件|等待邮箱|重置密码/);
  assert.doesNotMatch(source('lib/AuthContext.jsx'), /EmailAuthProvider|WithEmailAndPassword|sendEmailVerification|sendPasswordResetEmail|updatePassword/);
  assert.doesNotMatch(source('components/game/settings/SettingsDrawer.jsx'), /type="password"|addPassword|changePassword/);
});
