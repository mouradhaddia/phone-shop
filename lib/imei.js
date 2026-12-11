export function isValidImeiLuhn(imei) {
  const clean = String(imei || '').trim();
  if (!/^\d{15}$/.test(clean)) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let d = Number(clean[i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

export function extract15DigitCandidates(sources) {
  const list = Array.isArray(sources) ? sources : [sources];
  const seen = new Set();
  const candidates = [];

  const pushIf15 = (raw) => {
    const digits = String(raw || '').replace(/\D/g, '');
    if (digits.length === 15 && !seen.has(digits)) {
      seen.add(digits);
      candidates.push(digits);
    }
  };

  for (const src of list) {
    if (!src) continue;
    const text = String(src);

    // First check if the entire field (e.g. a single IMEI string with optional spaces/dashes) is 15 digits
    const trimmedDigits = text.replace(/[\s-]/g, '');
    if (/^\d{15}$/.test(trimmedDigits)) {
      pushIf15(trimmedDigits);
      continue;
    }

    // Extract contiguous 15-digit sequences or space/dash-grouped IMEI patterns
    const groupedMatches = text.match(/(?<!\d)(?:\d[\s-]?){14}\d(?!\d)/g) || [];
    for (const m of groupedMatches) {
      pushIf15(m);
    }

    const plainMatches = text.match(/\b\d{15}\b/g) || [];
    for (const m of plainMatches) {
      pushIf15(m);
    }
  }

  const annotated = candidates.map((value) => ({
    value,
    luhnValid: isValidImeiLuhn(value),
  }));

  // Prioritize Luhn-valid 15-digit IMEIs first while preserving discovery order within each tier
  annotated.sort((a, b) => Number(b.luhnValid) - Number(a.luhnValid));
  return annotated;
}
