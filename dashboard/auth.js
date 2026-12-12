// One shared desk login. The password stays in the environment, never in the browser.
const crypto = require('crypto');

const COOKIE = 'desk_session';
const MAX_AGE = 60 * 60 * 24 * 30;

function digest(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest();
}

function same(left, right) {
  return crypto.timingSafeEqual(digest(left), digest(right));
}

function configured(env) {
  return Boolean(env.DESK_USER && env.DESK_PASSWORD && String(env.DESK_PASSWORD).length >= 8);
}

function check(env, username, password) {
  if (!configured(env)) return false;
  const userOk = same(env.DESK_USER, String(username || '').trim());
  const passOk = same(env.DESK_PASSWORD, String(password || ''));
  return userOk && passOk;
}

function signature(env, exp) {
  return crypto.createHmac('sha256', String(env.DESK_PASSWORD)).update(`${env.DESK_USER}.${exp}`).digest('hex');
}

function token(env) {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  return `${exp}.${signature(env, exp)}`;
}

function readCookie(header) {
  for (const part of String(header || '').split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === COOKIE) return decodeURIComponent(rest.join('='));
  }
  return '';
}

function sessionOk(header, env) {
  if (!configured(env)) return false;
  const value = readCookie(header);
  const match = value.match(/^(\d+)\.([a-f0-9]{64})$/);
  if (!match) return false;
  const exp = Number(match[1]);
  const now = Math.floor(Date.now() / 1000);
  if (!exp || exp < now || exp > now + MAX_AGE + 60) return false;
  const expected = signature(env, exp);
  const given = Buffer.from(match[2], 'hex');
  const wanted = Buffer.from(expected, 'hex');
  return given.length === wanted.length && crypto.timingSafeEqual(given, wanted);
}

function cookieHeader(value, secure) {
  const flags = ['HttpOnly', 'Path=/', 'SameSite=Lax'];
  if (secure) flags.push('Secure');
  if (!value) return `${COOKIE}=; ${flags.join('; ')}; Max-Age=0`;
  return `${COOKIE}=${value}; ${flags.join('; ')}; Max-Age=${MAX_AGE}`;
}

function secureRequest(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  return proto === 'https';
}

module.exports = {
  COOKIE,
  MAX_AGE,
  configured,
  check,
  token,
  sessionOk,
  cookieHeader,
  secureRequest,
};
