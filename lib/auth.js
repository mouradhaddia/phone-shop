import crypto from 'crypto';

export const AUTH_COOKIE_NAME = 'phone_shop_session';

function sha256Buffer(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest();
}

function makeSessionToken(password) {
  return crypto
    .createHmac('sha256', String(password))
    .update('phone-shop-auth-v1')
    .digest('hex');
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function verifyPasswordValue(candidate, expected) {
  if (!expected) return false;
  if (typeof candidate !== 'string' || candidate.length === 0) return false;
  return crypto.timingSafeEqual(sha256Buffer(candidate), sha256Buffer(expected));
}

export function verifyAuthRequest(req) {
  const expected = process.env.APP_PASSWORD;
  if (!expected) {
    return {
      ok: false,
      status: 500,
      error: 'APP_PASSWORD non configuré côté serveur.',
      unconfigured: true,
    };
  }

  const headerPass = req.headers.get('x-pass');
  if (headerPass && verifyPasswordValue(headerPass, expected)) {
    return { ok: true };
  }

  const cookies = parseCookies(req.headers.get('cookie'));
  const sessionCookie = cookies[AUTH_COOKIE_NAME];
  const expectedToken = makeSessionToken(expected);
  if (
    sessionCookie &&
    sessionCookie.length === expectedToken.length &&
    crypto.timingSafeEqual(Buffer.from(sessionCookie), Buffer.from(expectedToken))
  ) {
    return { ok: true };
  }

  return {
    ok: false,
    status: 401,
    error: 'Mot de passe incorrect ou session expirée.',
  };
}

export function buildSessionCookieHeader(req, password) {
  const token = makeSessionToken(password);
  const proto = req.headers.get('x-forwarded-proto') || '';
  const isHttps = proto.includes('https') || req.url.startsWith('https://');
  const attrs = [
    `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'Max-Age=604800',
    isHttps ? 'SameSite=None; Secure' : 'SameSite=Lax',
  ];
  return attrs.join('; ');
}

export function buildClearSessionCookieHeader(req) {
  const proto = req.headers.get('x-forwarded-proto') || '';
  const isHttps = proto.includes('https') || req.url.startsWith('https://');
  const attrs = [
    `${AUTH_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None; Secure' : 'SameSite=Lax',
  ];
  return attrs.join('; ');
}
