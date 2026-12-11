export function getTodayDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sanitizeForFilename(text, fallback = 'Vendeur') {
  const raw = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');
  return (raw || fallback).slice(0, 50);
}

export function sanitizeForPdfText(text) {
  return String(text || '')
    .normalize('NFC')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildInvoiceNames(vendor, dateStr = getTodayDateString()) {
  const cleanVendor = sanitizeForPdfText(vendor) || 'Vendeur';
  const safeVendor = sanitizeForFilename(vendor, 'Vendeur');
  const baseCode = `Facture_${safeVendor}_${dateStr}`;
  return {
    dateStr,
    cleanVendor,
    safeVendor,
    baseCode,
    title: `Facture - ${cleanVendor} - ${dateStr}`,
    pdfFilename: `${baseCode}.pdf`,
  };
}
