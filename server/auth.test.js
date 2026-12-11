const test = require('node:test');
const assert = require('node:assert/strict');
const { hashPassword, normalizeUsername, validateEmail, validatePassword, validateUsername, verifyPassword } = require('./auth');

test('normalizes and validates usernames', () => {
  assert.equal(normalizeUsername('  Owner.Admin '), 'owner.admin');
  assert.deepEqual(validateUsername('team_1'), { username: 'team_1' });
  assert.deepEqual(validateUsername('John Doe'), { username: 'john doe' });
  assert.deepEqual(validateUsername('మధు'), { username: 'మధు' });
  assert.ok(validateUsername('x').error);
});

test('password validation enforces minimum and maximum lengths', () => {
  assert.deepEqual(validatePassword('a-secure-passphrase'), { password: 'a-secure-passphrase' });
  assert.ok(validatePassword('short').error);
  assert.ok(validatePassword('x'.repeat(257)).error);
});

test('validates and normalizes customer email addresses', () => {
  assert.deepEqual(validateEmail(' Customer+1@Example.COM '), { email:'customer+1@example.com' });
  assert.ok(validateEmail('not-an-email').error);
});

test('password hashes are salted and verify only the matching secret', async () => {
  const password = 'correct horse battery staple';
  const firstHash = await hashPassword(password);
  const secondHash = await hashPassword(password);
  assert.notEqual(firstHash, secondHash);
  assert.equal(await verifyPassword(password, firstHash), true);
  assert.equal(await verifyPassword('incorrect password', firstHash), false);
  assert.equal(await verifyPassword(password, 'invalid-hash'), false);
});
