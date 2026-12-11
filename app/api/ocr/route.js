import { NextResponse } from 'next/server';
import { GoogleGenAI, Type } from '@google/genai';
import { verifyAuthRequest } from '../../../lib/auth';
import { extract15DigitCandidates, isValidImeiLuhn } from '../../../lib/imei';

const DEPRECATED_MODELS = [
  'gemini-1.5',
  'gemini-2.0',
  'gemini-2.5-flash-image',
];

function isAllowedModel(name) {
  if (!name) return false;
  const lower = String(name).trim().toLowerCase();
  return !DEPRECATED_MODELS.some((dep) => lower.includes(dep));
}

function getModelCandidates() {
  const raw = [
    process.env.GEMINI_MODEL,
    'gemini-4-hydrogen',
    process.env.GEMINI_FALLBACK_MODEL,
    'gemini-3.5-flash-lite',
  ];
  const seen = new Set();
  const list = [];
  for (const m of raw) {
    const clean = (m || '').trim();
    if (!clean || seen.has(clean) || !isAllowedModel(clean)) continue;
    seen.add(clean);
    list.push(clean);
  }
  return list;
}

const OCR_PROMPT = `You are inspecting a photograph of a smartphone screen (e.g. *#06# dialer, Settings > About Phone), a phone sticker, or a retail phone box label.

Your task is to extract:
1. Any visible 15-digit IMEI numbers (IMEI, IMEI1, IMEI2).
2. The smartphone model name if clearly printed (e.g., "iPhone 15 Pro", "Galaxy S24 Ultra", "Redmi Note 13 Pro").
3. The price if clearly printed.

CRITICAL RULES:
- NEVER guess, invent, or autocomplete blurry, obscured, or cut-off digits.
- Only include an IMEI if all 15 digits are clearly legible.
- If the image is too blurry, dark, or unreadable to verify all 15 digits with certainty, set "blurry" to true and return an empty "imeis" array.
- Return digits only (15 digits per IMEI, no spaces or hyphens).`;

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    imeis: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'List of clearly legible 15-digit IMEI numbers only.',
    },
    blurry: {
      type: Type.BOOLEAN,
      description: 'True if the photo is blurry or digits are unreadable.',
    },
    name: {
      type: Type.STRING,
      description: 'Smartphone model name if clearly visible, else empty string.',
    },
    price: {
      type: Type.STRING,
      description: 'Price digits if clearly visible, else empty string.',
    },
    notes: {
      type: Type.STRING,
      description: 'Short diagnostic note.',
    },
  },
  required: ['imeis', 'blurry'],
};

export async function POST(req) {
  const auth = verifyAuthRequest(req);
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error, unconfigured: Boolean(auth.unconfigured) },
      { status: auth.status }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: 'GEMINI_API_KEY non configuré côté serveur.' },
      { status: 500 }
    );
  }

  let body = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Requête JSON invalide.' }, { status: 400 });
  }

  const rawImg = String(body.img || '').trim();
  if (!rawImg) {
    return NextResponse.json({ error: 'Aucune image fournie.' }, { status: 400 });
  }

  let mimeType = 'image/jpeg';
  let base64Data = rawImg;
  const dataUrlMatch = rawImg.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1];
    base64Data = dataUrlMatch[2];
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const models = getModelCandidates();
  let lastError = null;

  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Data,
                },
              },
              { text: OCR_PROMPT },
            ],
          },
        ],
        config: {
          temperature: 0,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
        },
      });

      const text = response?.text || '';
      let parsed = {};
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { imeis: [], blurry: false };
      }

      const candidates = extract15DigitCandidates(
        `${text} ${parsed.notes || ''}`,
        parsed.imeis || []
      );
      const primary = candidates[0] || null;

      let status = 'none';
      let message = 'Aucun IMEI à 15 chiffres détecté. Réessayez ou saisissez manuellement.';

      if (primary) {
        if (isValidImeiLuhn(primary.value)) {
          status = 'valid';
          message =
            candidates.length > 1
              ? `${candidates.length} IMEI détectés (Luhn OK) : ${primary.value}`
              : `IMEI validé (Luhn OK) : ${primary.value}`;
        } else {
          status = 'unverified_luhn';
          message = `IMEI extrait (${primary.value}) mais contrôle Luhn non vérifié. Vérifiez les chiffres.`;
        }
      } else if (parsed.blurry) {
        status = 'blurry';
        message = 'Photo floue ou illisible : aucun chiffre deviné. Reprenez une photo nette.';
      }

      return NextResponse.json({
        imei: primary ? primary.value : '',
        imeis: candidates,
        name: String(parsed.name || '').trim(),
        price: String(parsed.price || '').replace(/[^\d.,]/g, '').trim(),
        blurry: Boolean(parsed.blurry),
        status,
        message,
        model,
      });
    } catch (err) {
      lastError = err;
    }
  }

  return NextResponse.json(
    {
      error:
        lastError?.message ||
        'Impossible de contacter Gemini Vision. Vérifiez GEMINI_API_KEY ou réessayez.',
    },
    { status: 502 }
  );
}
