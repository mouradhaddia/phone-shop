export function isValidImeiLuhn(imei) {
  const digits = String(imei || '').replace(/\D/g, '');
  if (digits.length !== 15) return false;

  let sum = 0;
  for (let i = 0; i < 15; i += 1) {
    let digit = Number(digits[i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

export function extract15DigitCandidates(rawText = '', modelCandidates = []) {
  const seen = new Set();
  const candidates = [];

  const pushCandidate = (value) => {
    const clean = String(value || '').replace(/\D/g, '');
    if (clean.length !== 15 || seen.has(clean)) return;
    seen.add(clean);
    candidates.push({
      value: clean,
      luhnValid: isValidImeiLuhn(clean),
    });
  };

  if (Array.isArray(modelCandidates)) {
    for (const item of modelCandidates) {
      pushCandidate(item);
    }
  }

  // Extract standalone 15-digit blocks (allow spaces/hyphens inside the number)
  const text = String(rawText || '');
  const groupedMatches = text.match(/(?<!\d)(?:\d[\s-]?){14}\d(?!\d)/g) || [];
  for (const m of groupedMatches) {
    pushCandidate(m);
  }

  // Fallback contiguous 15-digit tokens
  const strictMatches = text.match(/(?<!\d)\d{15}(?!\d)/g) || [];
  for (const m of strictMatches) {
    pushCandidate(m);
  }

  // Prioritize Luhn-valid IMEIs first while preserving discovery order otherwise
  candidates.sort((a, b) => Number(b.luhnValid) - Number(a.luhnValid));
  return candidates;
}
