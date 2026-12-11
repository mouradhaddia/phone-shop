import { google } from 'googleapis';
import { createClient } from '@supabase/supabase-js';
import { Readable } from 'stream';
import { buildInvoiceNames, getTodayDateString } from '../../../lib/invoiceName';
import { verifyAuthRequest } from '../../../lib/auth';

export const maxDuration = 60;

export async function GET(req) {
  const authCheck = verifyAuthRequest(req);
  if (!authCheck.ok) {
    return Response.json(
      { error: authCheck.error, invoices: [], unconfigured: Boolean(authCheck.unconfigured) },
      { status: authCheck.status }
    );
  }
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return Response.json({ invoices: [], error: 'Supabase non configuré' }, { status: 200 });
  }
  try {
    const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const { data, error } = await sb
      .from('invoices')
      .select('id, number, vendor, total, pdf_url, created_at, phones(id, brand, name, price, imei)')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw error;
    return Response.json({ invoices: data || [] });
  } catch (e) {
    return Response.json({ error: String(e.message || e), invoices: [] }, { status: 500 });
  }
}

export async function POST(req) {
  const authCheck = verifyAuthRequest(req);
  if (!authCheck.ok) {
    return Response.json({ error: authCheck.error }, { status: authCheck.status });
  }
  try {
    const { vendor, items, pdf, dateStr } = await req.json();
    const names = buildInvoiceNames(vendor, dateStr || getTodayDateString());
    const total = items.reduce((s, x) => s + (+x.price || 0), 0);

    const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

    // Ensure unique invoice number / sheet title when the same seller has multiple invoices on the same day
    let number = names.baseCode;
    const { data: existing } = await sb
      .from('invoices')
      .select('number')
      .like('number', `${names.baseCode}%`);
    if (existing && existing.length > 0) {
      const taken = new Set(existing.map((row) => row.number));
      if (taken.has(number)) {
        let suffix = 2;
        while (taken.has(`${names.baseCode}_${suffix}`)) {
          suffix += 1;
        }
        number = `${names.baseCode}_${suffix}`;
      }
    }

    const pdfFilename = `${number}.pdf`;

    const auth = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET
    );
    auth.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });

    const drive = google.drive({ version: 'v3', auth });
    const up = await drive.files.create({
      requestBody: {
        name: pdfFilename,
        parents: [process.env.DRIVE_FOLDER_ID],
      },
      media: {
        mimeType: 'application/pdf',
        body: Readable.from(Buffer.from(pdf, 'base64')),
      },
      fields: 'id,webViewLink',
    });
    await drive.permissions.create({
      fileId: up.data.id,
      requestBody: { role: 'reader', type: 'anyone' },
    });
    const link = up.data.webViewLink;

    const { data: inv, error } = await sb
      .from('invoices')
      .insert({ number, vendor: names.cleanVendor, total, pdf_url: link })
      .select()
      .single();
    if (error) throw error;
    await sb
      .from('phones')
      .insert(
        items.map((x) => ({
          invoice_id: inv.id,
          brand: x.brand,
          name: x.name,
          price: +x.price || 0,
          imei: x.imei,
        }))
      );

    const sh = google.sheets({ version: 'v4', auth });
    const meta = await sh.spreadsheets.get({
      spreadsheetId: process.env.SHEET_ID,
      fields: 'sheets.properties.title',
    });
    const existingTabs = new Set(
      (meta.data.sheets || []).map((s) => s.properties?.title).filter(Boolean)
    );
    let sheetTitle = number.slice(0, 100);
    if (existingTabs.has(sheetTitle)) {
      let tabIdx = 2;
      while (existingTabs.has(`${number.slice(0, 95)}_${tabIdx}`)) {
        tabIdx += 1;
      }
      sheetTitle = `${number.slice(0, 95)}_${tabIdx}`;
    }

    await sh.spreadsheets.batchUpdate({
      spreadsheetId: process.env.SHEET_ID,
      requestBody: { requests: [{ addSheet: { properties: { title: sheetTitle } } }] },
    });
    await sh.spreadsheets.values.update({
      spreadsheetId: process.env.SHEET_ID,
      range: `'${sheetTitle}'!A1`,
      valueInputOption: 'RAW',
      requestBody: {
        values: [
          ['Facture', number, 'Date', names.dateStr],
          ['Vendeur', names.cleanVendor, 'Total', total],
          ['Marque', 'Telephone', 'Prix', 'IMEI'],
          ...items.map((x) => [x.brand, x.name, +x.price || 0, x.imei || '']),
        ],
      },
    });

    return Response.json({ number, filename: pdfFilename, link });
  } catch (e) {
    return Response.json({ error: String(e.message || e) }, { status: 500 });
  }
}

function extractDriveFileId(url) {
  if (!url) return null;
  const str = String(url);
  const pathMatch = str.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (pathMatch) return pathMatch[1];
  const queryMatch = str.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (queryMatch) return queryMatch[1];
  return null;
}

export async function DELETE(req) {
  const authCheck = verifyAuthRequest(req);
  if (!authCheck.ok) {
    return Response.json({ error: authCheck.error }, { status: authCheck.status });
  }
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return Response.json({ error: 'Supabase non configuré' }, { status: 500 });
  }

  let id = new URL(req.url).searchParams.get('id');
  if (!id) {
    try {
      const body = await req.json();
      id = body?.id;
    } catch {
      // No JSON body
    }
  }
  if (!id) {
    return Response.json({ error: 'Identifiant de facture manquant.' }, { status: 400 });
  }

  try {
    const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

    const { data: inv, error: fetchError } = await sb
      .from('invoices')
      .select('id, number, pdf_url')
      .eq('id', id)
      .maybeSingle();
    if (fetchError) throw fetchError;

    let driveDeleted = false;
    let driveWarning = '';
    const fileId = extractDriveFileId(inv?.pdf_url);

    if (
      fileId &&
      process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GOOGLE_REFRESH_TOKEN
    ) {
      try {
        const auth = new google.auth.OAuth2(
          process.env.GOOGLE_CLIENT_ID,
          process.env.GOOGLE_CLIENT_SECRET
        );
        auth.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });
        const drive = google.drive({ version: 'v3', auth });
        await drive.files.delete({ fileId });
        driveDeleted = true;
      } catch (driveErr) {
        driveWarning = String(driveErr?.message || driveErr);
      }
    }

    const { error: deleteError } = await sb.from('invoices').delete().eq('id', id);
    if (deleteError) throw deleteError;

    return Response.json({ ok: true, id, driveDeleted, driveWarning });
  } catch (e) {
    return Response.json({ error: String(e.message || e) }, { status: 500 });
  }
}

