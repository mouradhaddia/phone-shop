import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  verifyAuthRequest,
  verifyPasswordValue,
} from '../../../lib/auth';

export async function GET(req) {
  const auth = verifyAuthRequest(req);
  if (!auth.ok) {
    return Response.json(
      { ok: false, error: auth.error, unconfigured: Boolean(auth.unconfigured) },
      { status: auth.status }
    );
  }
  return Response.json({ ok: true });
}

export async function POST(req) {
  const expected = process.env.APP_PASSWORD;
  if (!expected) {
    return Response.json(
      {
        ok: false,
        error: 'APP_PASSWORD non configuré côté serveur.',
        unconfigured: true,
      },
      { status: 500 }
    );
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: 'Requête invalide.' }, { status: 400 });
  }

  const candidate = String(body?.password ?? '');
  if (!verifyPasswordValue(candidate, expected)) {
    return Response.json(
      { ok: false, error: 'Mot de passe incorrect.' },
      { status: 401 }
    );
  }

  return Response.json(
    { ok: true },
    {
      status: 200,
      headers: {
        'Set-Cookie': buildSessionCookieHeader(req, expected),
      },
    }
  );
}

export async function DELETE(req) {
  return Response.json(
    { ok: true },
    {
      status: 200,
      headers: {
        'Set-Cookie': buildClearSessionCookieHeader(req),
      },
    }
  );
}
