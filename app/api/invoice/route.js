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
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      return NextResponse.json(
        { error: error.message || 'Erreur Supabase lors du chargement des archives.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ invoices: data || [] });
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

  const total = items.reduce((sum, item) => sum + (Number(item?.price) || 0), 0);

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
  let driveLink = null;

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
      driveLink = uploadRes?.data?.webViewLink || null;
    } catch (err) {
      return NextResponse.json(
        { error: `Erreur Google Drive : ${err?.message || 'Upload impossible'}` },
        { status: 500 }
      );
    }
  }

  // 2. Insert record in Supabase
  let savedRecord = null;
  try {
    const { data: inserted, error: insertError } = await supabase
      .from('invoices')
      .insert([
        {
          number: names.baseFilename,
          vendor,
          items,
          total,
          drive_id: driveId,
          drive_link: driveLink,
        },
      ])
      .select()
      .single();

    if (insertError) {
      return NextResponse.json(
        { error: `Erreur Supabase : ${insertError.message}` },
        { status: 500 }
      );
    }
    savedRecord = inserted;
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
      const rows = items.map((item) => [
        timestamp,
        names.baseFilename,
        vendor,
        item.brand || '',
        item.name || '',
        Number(item.price) || 0,
        item.imei || '',
        total,
        driveLink || '',
      ]);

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
    link: driveLink,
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

  if (!id) {
    try {
      const body = await req.json();
      id = String(body.id || '').trim();
      driveId = String(body.drive_id || driveId || '').trim();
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
        .select('drive_id')
        .eq('id', id)
        .maybeSingle();
      if (existing?.drive_id) {
        driveId = existing.drive_id;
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
