import { NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  computeSessionToken,
  getCookieOptions,
  verifyAuthRequest,
} from '../../../lib/auth';

export async function GET(req) {
  const auth = verifyAuthRequest(req);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, unconfigured: Boolean(auth.unconfigured), error: auth.error },
      { status: auth.status }
    );
  }
  return NextResponse.json({ ok: true });
}

export async function POST(req) {
  const expected = process.env.APP_PASSWORD;
  if (!expected) {
    return NextResponse.json(
      {
        ok: false,
        unconfigured: true,
        error: 'APP_PASSWORD non configuré côté serveur.',
      },
      { status: 500 }
    );
  }

  let body = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const password = String(body.password || req.headers.get('x-pass') || '');
  if (!password || password !== expected) {
    return NextResponse.json(
      { ok: false, error: 'Mot de passe incorrect.' },
      { status: 401 }
    );
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(
    SESSION_COOKIE_NAME,
    computeSessionToken(expected),
    getCookieOptions(req)
  );
  return res;
}

export async function DELETE(req) {
  const res = NextResponse.json({ ok: true });
  const opts = getCookieOptions(req);
  res.cookies.set(SESSION_COOKIE_NAME, '', { ...opts, maxAge: 0 });
  return res;
}
