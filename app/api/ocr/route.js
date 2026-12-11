export async function POST(req) {
  if (req.headers.get('x-pass') !== process.env.APP_PASSWORD) {
    return Response.json({ error: 'auth' }, { status: 401 });
  }

  if (!process.env.GEMINI_API_KEY) {
    return Response.json(
      { error: 'GEMINI_API_KEY non configurée côté serveur.' },
      { status: 500 }
    );
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Requête JSON invalide.' }, { status: 400 });
  }

  const { img, mimeType } = body || {};
  if (!img) {
    return Response.json({ error: 'Aucune image reçue.' }, { status: 400 });
  }

  try {
    const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: 'Extract from this phone photo/box/screen: imei (15 digits), name (phone model if visible), price (number if visible). Return JSON {"imei":"","name":"","price":""}, empty string if unknown.',
                },
                {
                  inline_data: {
                    mime_type: mimeType || 'image/jpeg',
                    data: img,
                  },
                },
              ],
            },
          ],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    );

    const j = await r.json();
    if (!r.ok || j?.error) {
      return Response.json(
        { error: j?.error?.message || `Erreur Gemini Vision (${r.status})` },
        { status: r.status || 500 }
      );
    }

    const rawText = j?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleanedJson = rawText.replace(/^```json\s*|\s*```$/g, '').trim();
    const parsed = JSON.parse(cleanedJson || '{}');
    const rawImei = String(parsed.imei || '').trim();
    const digitsOnly = rawImei.replace(/\D/g, '');
    const normalizedImei = digitsOnly.length === 15 ? digitsOnly : rawImei;

    return Response.json({
      imei: normalizedImei,
      name: String(parsed.name || '').trim(),
      price: parsed.price !== undefined && parsed.price !== null ? String(parsed.price).trim() : '',
    });
  } catch (e) {
    return Response.json(
      { error: String(e?.message || 'Impossible d’analyser l’image avec Gemini Vision.') },
      { status: 500 }
    );
  }
}
