// Blocks the public desk link. Keep the signature in sync with auth.js.
const COOKIE = 'desk_session';
const MAX_AGE = 60 * 60 * 24 * 30;

function publicPath(pathname) {
  if (pathname === '/login' || pathname === '/login.html') return true;
  if (pathname === '/privacy' || pathname === '/privacy.html') return true;
  if (pathname === '/terms' || pathname === '/terms.html') return true;
  if (pathname === '/styles.css' || pathname === '/manifest.webmanifest') return true;
  if (pathname.startsWith('/icons/')) return true;
  if (pathname === '/api/login' || pathname === '/api/logout') return true;
  return false;
}

function readCookie(header) {
  for (const part of String(header || '').split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === COOKIE) return decodeURIComponent(rest.join('='));
  }
  return '';
}

function safeEqual(left, right) {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

async function signature(password, user, exp) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(password)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const raw = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${user}.${exp}`));
  return [...new Uint8Array(raw)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function sessionOk(request) {
  const user = process.env.DESK_USER;
  const password = process.env.DESK_PASSWORD;
  if (!user || !password || String(password).length < 8) return false;
  const match = readCookie(request.headers.get('cookie')).match(/^(\d+)\.([a-f0-9]{64})$/);
  if (!match) return false;
  const exp = Number(match[1]);
  const now = Math.floor(Date.now() / 1000);
  if (!exp || exp < now || exp > now + MAX_AGE + 60) return false;
  const expected = await signature(password, user, exp);
  return safeEqual(match[2], expected);
}

export default async function middleware(request) {
  const url = new URL(request.url);
  const ok = await sessionOk(request);
  if (url.pathname === '/login' || url.pathname === '/login.html') {
    if (ok) return Response.redirect(new URL('/', request.url), 302);
    return;
  }
  if (publicPath(url.pathname) || ok) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/app.js' || url.pathname === '/sw.js') {
    return new Response(JSON.stringify({ error: 'Sign in required' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  return new Response(null, { headers: { 'x-middleware-rewrite': '/login.html' } });
}
