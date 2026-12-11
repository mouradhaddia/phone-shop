import { GoogleGenAI, Type } from '@google/genai';
import { extract15DigitCandidates } from '../../../lib/imei';
import { verifyAuthRequest } from '../../../lib/auth';

const DEPRECATED_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

function getModelCandidates() {
  const candidates = [];
  const add = (m) => {
    const clean = String(m || '').trim();
    if (!clean || DEPRECATED_MODELS.has(clean)) return;
    if (!candidates.includes(clean)) candidates.push(clean);
  };

  add(process.env.GEMINI_MODEL);
  add('gemini-4-hydrogen');
  add(process.env.GEMINI_FALLBACK_MODEL);
  add('gemini-3.5-flash-lite');

  return candidates;
}

const STRICT_IMEI_PROMPT = [
  'You are an optical IMEI and smartphone label reader.',
  'Inspect this photo of a phone screen (*#06#), phone back sticker, SIM tray, or retail box.',
  'Rules:',
  '1. Extract ONLY clearly readable 15-digit IMEI numbers (IMEI, IMEI1, IMEI2).',
  '2. NEVER guess, invent, or fill in blurry, obscured, or cut-off digits.',
  '3. If the image is too blurry or low-resolution to read all 15 digits with certainty, set blurry=true and return an empty imeis array.',
  '4. Extract the phone model name (name) and numeric price (price) ONLY if clearly visible; otherwise use empty string "".',
].join('\n');

export async function POST(req) {
  const authCheck = verifyAuthRequest(req);
  if (!authCheck.ok) {
    return Response.json({ error: authCheck.error }, { status: authCheck.status });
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

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const models = getModelCandidates();
  let response = null;
  let modelUsed = '';
  let lastError = null;

  for (const model of models) {
    try {
      response = await ai.models.generateContent({
        model,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType || 'image/jpeg',
                data: img,
              },
            },
            { text: STRICT_IMEI_PROMPT },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              imeis: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'All clearly readable 15-digit IMEI numbers (IMEI1, IMEI2). Empty if blurry.',
              },
              imei: {
                type: Type.STRING,
                description: 'Primary 15-digit IMEI if clearly readable, otherwise empty string.',
              },
              name: {
                type: Type.STRING,
                description: 'Smartphone model name if clearly visible, otherwise empty string.',
              },
              price: {
                type: Type.STRING,
                description: 'Numeric price if clearly visible, otherwise empty string.',
              },
              blurry: {
                type: Type.BOOLEAN,
                description: 'True if IMEI digits are blurry, obscured, or unreadable.',
              },
            },
            required: ['imeis', 'imei', 'name', 'price', 'blurry'],
          },
        },
      });
      modelUsed = model;
      break;
    } catch (err) {
      lastError = err;
      const msg = String(err?.message || err);
      const status = err?.status || err?.code;
      // Do not retry on invalid API key or auth errors
      if (
        status === 400 ||
        status === 401 ||
        status === 403 ||
        /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)
      ) {
        return Response.json(
          { error: 'Clé GEMINI_API_KEY invalide ou non autorisée. Vérifiez Settings > Secrets.' },
          { status: 403 }
        );
      }
      // Try next fallback model on 404/429/5xx
    }
  }

  if (!response) {
    const errMsg = String(lastError?.message || lastError || 'Erreur Gemini Vision');
    const isQuota = lastError?.status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(errMsg);
    return Response.json(
      {
        error: isQuota
          ? 'Quota Gemini dépassé (429). Réessayez dans un instant ou utilisez un modèle/clé avec quota.'
          : `Erreur Gemini Vision : ${errMsg}`,
      },
      { status: isQuota ? 429 : 500 }
    );
  }

  try {
    const rawText = (response.text ?? '{}').trim();
    const cleanedJson = rawText.replace(/^```json\s*|\s*```$/g, '').trim();
    const parsed = JSON.parse(cleanedJson || '{}');

    const candidates = extract15DigitCandidates([
      ...(Array.isArray(parsed.imeis) ? parsed.imeis : []),
      parsed.imei,
      rawText,
    ]);

    const primary = candidates[0] || null;
    const isBlurry = Boolean(parsed.blurry) && !primary;

    let status = 'not_found';
    let message =
      'Aucun IMEI à 15 chiffres détecté. Cadrez nettement l’étiquette ou l’écran *#06#, ou saisissez-le manuellement.';

    if (primary) {
      if (primary.luhnValid) {
        status = 'valid';
        message = `IMEI validé (Luhn) : ${primary.value}`;
      } else {
        status = 'unverified_luhn';
        message = `IMEI extrait (${primary.value}), mais contrôle Luhn non vérifié — vérifiez les chiffres avant d’ajouter.`;
      }
    } else if (isBlurry) {
      status = 'blurry';
      message =
        'Photo floue ou chiffres illisibles. Reprenez une photo plus nette (sans reflets) ou saisissez l’IMEI manuellement.';
    }

    return Response.json({
      imei: primary ? primary.value : '',
      luhnValid: primary ? primary.luhnValid : false,
      imeis: candidates,
      name: String(parsed.name || '').trim(),
      price:
        parsed.price !== undefined && parsed.price !== null
          ? String(parsed.price).trim()
          : '',
      blurry: isBlurry,
      status,
      message,
      modelUsed,
    });
  } catch {
    return Response.json(
      {
        imei: '',
        luhnValid: false,
        imeis: [],
        name: '',
        price: '',
        blurry: false,
        status: 'not_found',
        message: 'Réponse illisible de Gemini Vision. Réessayez ou saisissez l’IMEI manuellement.',
      },
      { status: 200 }
    );
  }
}
