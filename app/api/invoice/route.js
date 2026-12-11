import { google } from 'googleapis';
import { createClient } from '@supabase/supabase-js';
import { Readable } from 'stream';

export const maxDuration = 60;

export async function GET(req) {
  if (req.headers.get('x-pass') !== process.env.APP_PASSWORD) {
    return Response.json({ error: 'auth' }, { status: 401 });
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
  if (req.headers.get('x-pass') !== process.env.APP_PASSWORD) {
    return Response.json({ error: 'auth' }, { status: 401 });
  }
  try {
    const { vendor, items, pdf } = await req.json();
    const number = 'F' + Date.now().toString().slice(-8);
    const total = items.reduce((s, x) => s + (+x.price || 0), 0);

    const auth = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET
    );
    auth.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });

    const drive = google.drive({ version: 'v3', auth });
    const up = await drive.files.create({
      requestBody: {
        name: `${number}-${vendor}.pdf`,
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

    const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const { data: inv, error } = await sb
      .from('invoices')
      .insert({ number, vendor, total, pdf_url: link })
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
    await sh.spreadsheets.batchUpdate({
      spreadsheetId: process.env.SHEET_ID,
      requestBody: { requests: [{ addSheet: { properties: { title: number } } }] },
    });
    await sh.spreadsheets.values.update({
      spreadsheetId: process.env.SHEET_ID,
      range: `${number}!A1`,
      valueInputOption: 'RAW',
      requestBody: {
        values: [
          ['Vendeur', vendor, 'Total', total],
          ['Marque', 'Telephone', 'Prix', 'IMEI'],
          ...items.map((x) => [x.brand, x.name, +x.price || 0, x.imei || '']),
        ],
      },
    });

    return Response.json({ number, link });
  } catch (e) {
    return Response.json({ error: String(e.message || e) }, { status: 500 });
  }
}
