const { promisify } = require('node:util');
const crypto = require('node:crypto');

const scrypt = promisify(crypto.scrypt);
const PASSWORD_BYTES = 64;

function normalizeUsername(value) {
  return String(value || '').trim().toLowerCase();
}

function validateEmail(value) {
  const email = normalizeUsername(value);
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email)) {
    return { error: 'Enter a valid email address.' };
  }
  return { email };
}

function validateUsername(value) {
  const username = normalizeUsername(value);
  if (username.length < 3 || username.length > 64 || !/^[\p{L}\p{M}\p{N}._-][\p{L}\p{M}\p{N} ._-]{1,62}[\p{L}\p{M}\p{N}._-]$/u.test(username)) {
    return { error: 'Username must be 3–64 characters and use letters, numbers, spaces, dots, underscores, or hyphens.' };
  }
  return { username };
}

function validatePassword(value, minimumLength = 12) {
  if (typeof value !== 'string' || value.length < minimumLength || value.length > 256) {
    return { error: `Password must be between ${minimumLength} and 256 characters.` };
  }
  return { password: value };
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derivedKey = await scrypt(password, salt, PASSWORD_BYTES, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${salt.toString('base64')}$${derivedKey.toString('base64')}`;
}

async function verifyPassword(password, encodedHash) {
  if (typeof encodedHash !== 'string') return false;
  const [algorithm, saltValue, hashValue] = encodedHash.split('$');
  if (algorithm !== 'scrypt' || !saltValue || !hashValue) return false;
  try {
    const salt = Buffer.from(saltValue, 'base64');
    const expected = Buffer.from(hashValue, 'base64');
    if (salt.length !== 16 || expected.length !== PASSWORD_BYTES) return false;
    const actual = await scrypt(password, salt, expected.length, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

module.exports = { hashPassword, normalizeUsername, validateEmail, validatePassword, validateUsername, verifyPassword };
