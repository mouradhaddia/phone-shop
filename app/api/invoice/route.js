import { Readable } from 'stream';
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { google } from 'googleapis';
import { verifyAuthRequest } from '../../../lib/auth';
import { buildInvoiceNames, getTodayDateString } from '../../../lib/invoiceName';

function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

function getGoogleAuth() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) return null;
  const oauth2 = new google.auth.OAuth2(clientId, clientSecret);
  oauth2.setCredentials({ refresh_token: refreshToken });
  return oauth2;
}

function extractDriveFileId(urlOrId) {
  const raw = String(urlOrId || '').trim();
  if (!raw) return null;
  const byPath = raw.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (byPath) return byPath[1];
  const byQuery = raw.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (byQuery) return byQuery[1];
  if (!raw.includes('/') && raw.length >= 10) return raw;
  return null;
}

const STORAGE_SUFFIX_RE = /\s+\((64\s*Go|128\s*Go|256\s*Go|512\s*Go|1\s*To|2\s*To)\)$/i;
const QTY_SUFFIX_RE = /\s+\[x(\d+)\]$/i;

function parseQty(value) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

function normalizePhoneItem(phone) {
  let cleanName = String(phone?.name || '').trim();
  let qty = phone?.qty !== undefined && phone?.qty !== null ? parseQty(phone.qty) : null;
  let storage = String(phone?.storage || '').trim();

  const qtyMatch = cleanName.match(QTY_SUFFIX_RE);
  if (qtyMatch) {
    if (qty === null) qty = parseQty(qtyMatch[1]);
    cleanName = cleanName.replace(QTY_SUFFIX_RE, '').trim();
  }

  const storageMatch = cleanName.match(STORAGE_SUFFIX_RE);
  if (storageMatch) {
    if (!storage) storage = storageMatch[1].replace(/\s+/g, ' ');
    cleanName = cleanName.replace(STORAGE_SUFFIX_RE, '').trim();
  }

  return {
    ...phone,
    name: cleanName,
    storage,
    qty: qty ?? 1,
  };
}

export async function GET(req) {
  const auth = verifyAuthRequest(req);
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error, unconfigured: Boolean(auth.unconfigured) },
      { status: auth.status }
    );
  }

  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json(
      { error: 'Variables SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY non configurées.' },
      { status: 500 }
    );
  }

  try {
    const { data, error } = await supabase
      .from('invoices')
      .select('id, number, vendor, total, pdf_url, created_at, phones(*)')
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      return NextResponse.json(
        { error: error.message || 'Erreur Supabase lors du chargement des archives.' },
        { status: 500 }
      );
    }

    const invoices = (data || []).map((inv) => ({
      id: inv.id,
      number: inv.number,
      vendor: inv.vendor,
      total: inv.total,
      pdf_url: inv.pdf_url || null,
      drive_link: inv.pdf_url || null,
      drive_id: extractDriveFileId(inv.pdf_url),
      created_at: inv.created_at,
      items: Array.isArray(inv.phones) ? inv.phones.map(normalizePhoneItem) : [],
    }));

    return NextResponse.json({ invoices });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Erreur serveur lors de la lecture des archives.' },
      { status: 500 }
    );
  }
}

export async function POST(req) {
  const auth = verifyAuthRequest(req);
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error, unconfigured: Boolean(auth.unconfigured) },
      { status: auth.status }
    );
  }

  let body = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide.' }, { status: 400 });
  }

  const vendor = String(body.vendor || '').trim();
  const items = Array.isArray(body.items) ? body.items : [];
  const pdfBase64 = String(body.pdf || '').trim();
  const dateStr = String(body.dateStr || getTodayDateString()).trim();

  if (!vendor) {
    return NextResponse.json({ error: 'Nom du vendeur requis.' }, { status: 400 });
  }
  if (items.length === 0) {
    return NextResponse.json({ error: 'Au moins un téléphone requis.' }, { status: 400 });
  }
  if (!pdfBase64) {
    return NextResponse.json({ error: 'PDF manquant.' }, { status: 400 });
  }

  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json(
      { error: 'Variables SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY non configurées.' },
      { status: 500 }
    );
  }

  const total = items.reduce(
    (sum, item) => sum + (Number(item?.price) || 0) * parseQty(item?.qty),
    0
  );

  // Build clean invoice name and resolve same-day collision with _2, _3...
  let names = buildInvoiceNames(vendor, dateStr);
  try {
    const { data: existing } = await supabase
      .from('invoices')
      .select('number')
      .ilike('number', `${names.baseFilename}%`);

    if (existing && existing.length > 0) {
      const taken = new Set(existing.map((r) => String(r.number || '').toLowerCase()));
      if (taken.has(names.baseFilename.toLowerCase())) {
        let counter = 2;
        while (taken.has(`${names.baseFilename}_${counter}`.toLowerCase())) {
          counter += 1;
        }
        names = buildInvoiceNames(vendor, dateStr, String(counter));
      }
    }
  } catch {
    // Non-fatal; proceed with primary name
  }

  const googleAuth = getGoogleAuth();
  let driveId = null;
  let pdfUrl = null;

  // 1. Upload PDF to Google Drive
  if (googleAuth && process.env.DRIVE_FOLDER_ID) {
    try {
      const drive = google.drive({ version: 'v3', auth: googleAuth });
      const pdfBuffer = Buffer.from(pdfBase64, 'base64');
      const uploadRes = await drive.files.create({
        requestBody: {
          name: names.pdfFilename,
          parents: [process.env.DRIVE_FOLDER_ID],
          mimeType: 'application/pdf',
        },
        media: {
          mimeType: 'application/pdf',
          body: Readable.from(pdfBuffer),
        },
        fields: 'id, webViewLink',
        supportsAllDrives: true,
      });

      driveId = uploadRes?.data?.id || null;
      pdfUrl =
        uploadRes?.data?.webViewLink ||
        (driveId ? `https://drive.google.com/file/d/${driveId}/view` : null);

      if (driveId) {
        try {
          await drive.permissions.create({
            fileId: driveId,
            requestBody: { role: 'reader', type: 'anyone' },
            supportsAllDrives: true,
          });
        } catch {
          // Non-fatal if Drive sharing policy restricts public link
        }
      }
    } catch (err) {
      return NextResponse.json(
        { error: `Erreur Google Drive : ${err?.message || 'Upload impossible'}` },
        { status: 500 }
      );
    }
  }

  // 2. Insert invoice and linked phone rows in Supabase (matches supabase.sql schema)
  let savedRecord = null;
  try {
    const { data: inserted, error: insertError } = await supabase
      .from('invoices')
      .insert({
        number: names.baseFilename,
        vendor,
        total,
        pdf_url: pdfUrl,
      })
      .select('id, number, vendor, total, pdf_url, created_at')
      .single();

    if (insertError) {
      return NextResponse.json(
        { error: `Erreur Supabase : ${insertError.message}` },
        { status: 500 }
      );
    }
    savedRecord = inserted;

    const phoneRowsFull = items.map((item) => ({
      invoice_id: inserted.id,
      brand: String(item?.brand || '').trim(),
      name: String(item?.name || '').trim(),
      storage: String(item?.storage || '').trim(),
      qty: parseQty(item?.qty),
      price: Number(item?.price) || 0,
      imei: String(item?.imei || '').trim(),
    }));

    let { error: phonesError } = await supabase
      .from('phones')
      .insert(phoneRowsFull);

    // Fallback 1: storage column exists, qty column missing
    if (
      phonesError &&
      /\bqty\b/i.test(phonesError.message || '') &&
      /(column|schema cache)/i.test(phonesError.message || '')
    ) {
      const rowsWithoutQty = items.map((item) => {
        const cleanName = String(item?.name || '').trim();
        const qty = parseQty(item?.qty);
        return {
          invoice_id: inserted.id,
          brand: String(item?.brand || '').trim(),
          name: qty > 1 ? `${cleanName} [x${qty}]` : cleanName,
          storage: String(item?.storage || '').trim(),
          price: Number(item?.price) || 0,
          imei: String(item?.imei || '').trim(),
        };
      });
      const retry1 = await supabase.from('phones').insert(rowsWithoutQty);
      phonesError = retry1.error;
    }

    // Fallback 2: neither storage nor qty columns exist yet in legacy Supabase table
    if (
      phonesError &&
      /(storage|\bqty\b)/i.test(phonesError.message || '') &&
      /(column|schema cache)/i.test(phonesError.message || '')
    ) {
      const legacyPhoneRows = items.map((item) => {
        const cleanName = String(item?.name || '').trim();
        const cleanStorage = String(item?.storage || '').trim();
        const qty = parseQty(item?.qty);
        const withStorage = cleanStorage ? `${cleanName} (${cleanStorage})` : cleanName;
        return {
          invoice_id: inserted.id,
          brand: String(item?.brand || '').trim(),
          name: qty > 1 ? `${withStorage} [x${qty}]` : withStorage,
          price: Number(item?.price) || 0,
          imei: String(item?.imei || '').trim(),
        };
      });
      const retry2 = await supabase.from('phones').insert(legacyPhoneRows);
      phonesError = retry2.error;
    }

    if (phonesError) {
      return NextResponse.json(
        { error: `Erreur Supabase (phones) : ${phonesError.message}` },
        { status: 500 }
      );
    }
  } catch (err) {
    return NextResponse.json(
      { error: `Erreur Supabase : ${err?.message || 'Insertion échouée'}` },
      { status: 500 }
    );
  }

  // 3. Log rows to Google Sheets (best-effort; do not roll back saved invoice if sheet fails)
  let sheetWarning = null;
  if (googleAuth && process.env.SHEET_ID) {
    try {
      const sheets = google.sheets({ version: 'v4', auth: googleAuth });
      const sheetMeta = await sheets.spreadsheets.get({
        spreadsheetId: process.env.SHEET_ID,
      });
      const firstSheetTitle =
        sheetMeta?.data?.sheets?.[0]?.properties?.title || 'Sheet1';

      const timestamp = new Date().toISOString();
      const rows = items.map((item) => {
        const qty = parseQty(item?.qty);
        const unitPrice = Number(item?.price) || 0;
        return [
          timestamp,
          names.baseFilename,
          vendor,
          item.brand || '',
          item.name || '',
          item.storage || '',
          qty,
          unitPrice * qty,
          item.imei || '',
          total,
          pdfUrl || '',
        ];
      });

      await sheets.spreadsheets.values.append({
        spreadsheetId: process.env.SHEET_ID,
        range: `${firstSheetTitle}!A1`,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values: rows },
      });
    } catch (err) {
      sheetWarning = err?.message || 'Google Sheets sync warning';
    }
  }

  return NextResponse.json({
    ok: true,
    id: savedRecord?.id || null,
    number: names.baseFilename,
    filename: names.pdfFilename,
    title: names.title,
    link: pdfUrl,
    pdf_url: pdfUrl,
    drive_id: driveId,
    total,
    sheetWarning,
  });
}

export async function DELETE(req) {
  const auth = verifyAuthRequest(req);
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error, unconfigured: Boolean(auth.unconfigured) },
      { status: auth.status }
    );
  }

  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json(
      { error: 'Variables SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY non configurées.' },
      { status: 500 }
    );
  }

  const url = new URL(req.url);
  let id = url.searchParams.get('id') || '';
  let driveId = url.searchParams.get('drive_id') || '';

  if (!id || !driveId) {
    try {
      const body = await req.json();
      if (!id) id = String(body.id || '').trim();
      if (!driveId) driveId = String(body.drive_id || '').trim();
    } catch {
      // Ignore invalid/empty body
    }
  }

  if (!id) {
    return NextResponse.json({ error: 'Identifiant de facture manquant.' }, { status: 400 });
  }

  try {
    if (!driveId) {
      const { data: existing } = await supabase
        .from('invoices')
        .select('id, pdf_url')
        .eq('id', id)
        .maybeSingle();
      if (existing?.pdf_url) {
        driveId = extractDriveFileId(existing.pdf_url) || '';
      }
    }

    // Best-effort delete on Google Drive
    const googleAuth = getGoogleAuth();
    if (googleAuth && driveId) {
      try {
        const drive = google.drive({ version: 'v3', auth: googleAuth });
        await drive.files.delete({
          fileId: driveId,
          supportsAllDrives: true,
        });
      } catch {
        // Ignore if file already removed from Drive
      }
    }

    // Deleting from invoices cascades to phones (on delete cascade)
    const { error: deleteError } = await supabase
      .from('invoices')
      .delete()
      .eq('id', id);

    if (deleteError) {
      return NextResponse.json(
        { error: deleteError.message || 'Erreur lors de la suppression Supabase.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Erreur serveur lors de la suppression.' },
      { status: 500 }
    );
  }
}
