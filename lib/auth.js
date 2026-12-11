import crypto from 'crypto';

export const SESSION_COOKIE_NAME = 'phone_shop_session';

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function computeSessionToken(secret) {
  return crypto
    .createHmac('sha256', String(secret))
    .update('phone-shop-auth-v1')
    .digest('hex');
}

function readCookieFromHeader(req, name) {
  if (req?.cookies?.get) {
    const c = req.cookies.get(name);
    if (c?.value) return c.value;
  }
  const cookieHeader = req?.headers?.get?.('cookie') || '';
  if (!cookieHeader) return '';
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return '';
}

export function verifyAuthRequest(req) {
  const expected = process.env.APP_PASSWORD;
  if (!expected) {
    return {
      ok: false,
      status: 500,
      unconfigured: true,
      error: 'APP_PASSWORD non configuré côté serveur.',
    };
  }

  const headerPass = req?.headers?.get?.('x-pass') || '';
  if (headerPass && safeEqual(headerPass, expected)) {
    return { ok: true };
  }

  const cookieToken = readCookieFromHeader(req, SESSION_COOKIE_NAME);
  const expectedToken = computeSessionToken(expected);
  if (cookieToken && safeEqual(cookieToken, expectedToken)) {
    return { ok: true };
  }

  return {
    ok: false,
    status: 401,
    error: 'Mot de passe incorrect ou session expirée.',
  };
}

export function getCookieOptions(req) {
  const proto = req?.headers?.get?.('x-forwarded-proto') || '';
  const url = req?.url || '';
  const isHttps = proto === 'https' || url.startsWith('https://');
  return {
    httpOnly: true,
    path: '/',
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    maxAge: 60 * 60 * 24 * 30,
  };
}
