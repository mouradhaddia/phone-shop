export function getTodayDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sanitizeForFilename(value, fallback = 'Vendeur') {
  const normalized = String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s_-]/g, ' ')
    .trim()
    .replace(/[\s]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '');

  return normalized || fallback;
}

export function sanitizeForPdfText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildInvoiceNames(vendor, dateStr = getTodayDateString(), suffix = '') {
  const cleanVendorTitle = String(vendor || '').trim() || 'Vendeur';
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))
    ? String(dateStr)
    : getTodayDateString();
  const cleanVendorFile = sanitizeForFilename(cleanVendorTitle, 'Vendeur');
  const suffixPart = suffix ? `_${suffix}` : '';

  const baseFilename = `Facture_${cleanVendorFile}_${cleanDate}${suffixPart}`;
  const title = `Facture - ${cleanVendorTitle} - ${cleanDate}${suffix ? ` (${suffix})` : ''}`;

  return {
    title,
    baseFilename,
    pdfFilename: `${baseFilename}.pdf`,
    dateStr: cleanDate,
    vendorClean: cleanVendorFile,
  };
}
