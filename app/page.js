'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Camera,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Save,
  Share2,
  Smartphone,
  Trash2,
  User,
} from 'lucide-react';
import { brandOf } from '../lib/models';
import { buildInvoiceNames, getTodayDateString, sanitizeForPdfText } from '../lib/invoiceName';
import ModelSelector from './components/ModelSelector';
import CameraScannerModal, { resizeImageFileToBase64 } from './components/CameraScannerModal';
import ArchiveView from './components/ArchiveView';

export default function Home() {
  const [pass, setPass] = useState('');
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('invoice'); // 'invoice' | 'archive'

  const [vendor, setVendor] = useState('');
  const [form, setForm] = useState({ name: '', price: '', imei: '' });
  const [items, setItems] = useState([]);
  const [editingIndex, setEditingIndex] = useState(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [notice, setNotice] = useState(null); // { type: 'error' | 'success' | 'info', text: string }
  const [done, setDone] = useState(null); // { number, filename, link, blob }

  const pcPhotoInputRef = useRef(null);

  useEffect(() => {
    const savedPass = localStorage.getItem('pass') || '';
    setPass(savedPass);
  }, []);

  const headers = useMemo(
    () => ({ 'Content-Type': 'application/json', 'x-pass': pass }),
    [pass]
  );

  const sorted = useMemo(
    () => [...items].sort((a, b) => a.brand.localeCompare(b.brand)),
    [items]
  );

  const total = useMemo(
    () => items.reduce((s, x) => s + (+x.price || 0), 0),
    [items]
  );

  const invoiceNames = useMemo(
    () => buildInvoiceNames(vendor, getTodayDateString()),
    [vendor]
  );

  const resetDraft = () => {
    setItems([]);
    setVendor('');
    setForm({ name: '', price: '', imei: '' });
    setEditingIndex(null);
    setDone(null);
    setNotice(null);
    setActiveTab('invoice');
  };

  const handleLogin = (e) => {
    e.preventDefault();
    localStorage.setItem('pass', pass);
    setNotice(null);
    setOpen(true);
  };

  const addOrUpdateItem = (e) => {
    e?.preventDefault();
    const cleanName = form.name.trim();
    if (!cleanName) {
      setNotice({ type: 'error', text: 'Veuillez sélectionner ou saisir un modèle de téléphone.' });
      return;
    }
    const item = {
      name: cleanName,
      price: form.price,
      imei: form.imei.trim(),
      brand: brandOf(cleanName),
    };
    if (editingIndex === null) {
      setItems((prev) => [...prev, item]);
    } else {
      setItems((prev) => prev.map((x, idx) => (idx === editingIndex ? item : x)));
    }
    setForm({ name: '', price: '', imei: '' });
    setEditingIndex(null);
    setDone(null);
    setNotice(null);
  };

  const handleOcrCapture = async (base64Img) => {
    setOcrBusy(true);
    setNotice({ type: 'info', text: 'Analyse Gemini Vision en cours...' });
    try {
      const res = await fetch('/api/ocr', {
        method: 'POST',
        headers,
        body: JSON.stringify({ img: base64Img }),
      });
      const data = await res.json();
      if (res.status === 401) {
        setNotice({
          type: 'error',
          text: 'Mot de passe incorrect. Vérifiez votre accès.',
        });
        return;
      }
      if (!res.ok || data.error) {
        setNotice({
          type: 'error',
          text: data.error || 'Échec de l’analyse Gemini Vision. Réessayez ou saisissez l’IMEI manuellement.',
        });
        return;
      }
      if (!data.imei && !data.name && !data.price) {
        setNotice({
          type: 'info',
          text: 'Aucun IMEI détecté sur cette image. Réessayez avec une photo plus nette ou saisissez l’IMEI manuellement.',
        });
      } else {
        setForm((prev) => ({
          name: prev.name || data.name || '',
          price: prev.price || data.price || '',
          imei: data.imei || prev.imei,
        }));
        if (data.imei) {
          setNotice({ type: 'success', text: `IMEI extrait avec succès : ${data.imei}` });
        } else {
          setNotice({
            type: 'info',
            text: 'Modèle ou prix détecté, mais aucun IMEI à 15 chiffres trouvé. Complétez l’IMEI manuellement ou réessayez.',
          });
        }
      }
    } catch {
      setNotice({ type: 'error', text: 'Erreur réseau lors de la lecture Gemini Vision.' });
    } finally {
      setOcrBusy(false);
    }
  };

  const handlePcPhotoSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const base64 = await resizeImageFileToBase64(file);
      await handleOcrCapture(base64);
    } catch {
      setNotice({ type: 'error', text: 'Impossible de charger cette photo.' });
    }
  };

  const makePdf = async (customTitle) => {
    const { jsPDF } = await import('jspdf');
    const autoTable = (await import('jspdf-autotable')).default;
    const doc = new jsPDF();
    const titleText = sanitizeForPdfText(customTitle || invoiceNames.title);
    const dateLine = sanitizeForPdfText(
      `Date : ${new Date().toLocaleString('fr-FR')}`
    );

    doc.setFontSize(15);
    doc.text(titleText, 14, 16);
    doc.setFontSize(10);
    doc.text(dateLine, 14, 23);

    autoTable(doc, {
      startY: 29,
      head: [['Marque', 'Telephone', 'Prix', 'IMEI']],
      body: sorted.map((x) => [
        sanitizeForPdfText(x.brand),
        sanitizeForPdfText(x.name),
        String(x.price || '0'),
        sanitizeForPdfText(x.imei || '-'),
      ]),
      foot: [['', 'Total', String(total), '']],
    });
    return doc;
  };

  const handleSave = async () => {
    if (!vendor.trim()) {
      setNotice({ type: 'error', text: 'Veuillez saisir le nom du vendeur avant d’enregistrer.' });
      return;
    }
    if (items.length === 0) {
      setNotice({ type: 'error', text: 'Ajoutez au moins un téléphone au bon.' });
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      const todayStr = getTodayDateString();
      const names = buildInvoiceNames(vendor, todayStr);
      const doc = await makePdf(names.title);
      const pdf = doc.output('datauristring').split(',')[1];
      const res = await fetch('/api/invoice', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          vendor: vendor.trim(),
          items: sorted,
          pdf,
          dateStr: todayStr,
        }),
      });
      const json = await res.json();
      if (res.status === 401) {
        setNotice({ type: 'error', text: 'Mot de passe invalide (APP_PASSWORD).' });
        return;
      }
      if (!res.ok || json.error) {
        setNotice({ type: 'error', text: json.error || 'Échec de l’enregistrement.' });
        return;
      }
      const filename = json.filename || `${json.number}.pdf`;
      setDone({ ...json, filename, blob: doc.output('blob') });
      setNotice({
        type: 'success',
        text: `Facture ${filename} enregistrée sur Drive, Sheets et Supabase.`,
      });
    } catch {
      setNotice({ type: 'error', text: 'Erreur réseau lors de l’enregistrement.' });
    } finally {
      setSaving(false);
    }
  };

  const triggerPdfDownload = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleShare = async () => {
    if (items.length === 0) {
      setNotice({ type: 'error', text: 'Ajoutez au moins un téléphone avant de partager.' });
      return;
    }
    setSharing(true);
    setNotice(null);
    try {
      let blob = done?.blob;
      const filename = done?.filename || invoiceNames.pdfFilename;
      if (!blob) {
        const doc = await makePdf(invoiceNames.title);
        blob = doc.output('blob');
      }
      const file = new File([blob], filename, { type: 'application/pdf' });

      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: filename.replace(/\.pdf$/i, ''),
          text: done?.link ? `${invoiceNames.title} : ${done.link}` : invoiceNames.title,
        });
        return;
      }

      if (navigator.share && done?.link) {
        await navigator.share({
          title: done.number,
          text: invoiceNames.title,
          url: done.link,
        });
        return;
      }

      triggerPdfDownload(blob, filename);
      setNotice({
        type: 'info',
        text: done?.link
          ? `PDF ${filename} téléchargé. Utilisez les liens Drive ou WhatsApp ci-dessous pour partager.`
          : `PDF ${filename} téléchargé sur votre appareil.`,
      });
    } catch {
      // User cancelled native share sheet or share unavailable
    } finally {
      setSharing(false);
    }
  };

  if (!open) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                Phone Shop
              </h1>
              <p className="text-xs text-slate-500">
                Facturation & Scan IMEI
              </p>
            </div>
          </div>

          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
            Mot de passe boutique
          </label>
          <input
            type="password"
            placeholder="Saisir le mot de passe"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            autoFocus
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />

          <button
            type="submit"
            className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
          >
            <Lock className="h-4 w-4" />
            <span>Entrer</span>
          </button>
        </form>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-8 sm:px-6">
          <span className="shrink-0 whitespace-nowrap text-base font-bold tracking-tight text-slate-900 sm:text-lg">
            Phone Shop
          </span>

          <nav className="flex items-center gap-1 rounded-xl bg-slate-100 p-1" aria-label="Navigation principale">
            <button
              type="button"
              onClick={() => setActiveTab('invoice')}
              className={`flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors sm:px-3 sm:text-sm ${
                activeTab === 'invoice'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Facturation</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('archive')}
              className={`flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors sm:px-3 sm:text-sm ${
                activeTab === 'archive'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Archive className="h-3.5 w-3.5" />
              <span>Archive</span>
            </button>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={resetDraft}
              className="flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 sm:px-3.5"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Nouveau bon</span>
              <span className="sm:hidden">Nouveau</span>
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              title="Verrouiller / Changer de mot de passe"
              aria-label="Verrouiller"
            >
              <Lock className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-6">
        {notice && (
          <div
            className={`mb-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              notice.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-900'
                : notice.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-blue-200 bg-blue-50 text-blue-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />}
              {ocrBusy && notice.type === 'info' && (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-600" />
              )}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="shrink-0 text-xs font-semibold underline opacity-80 hover:opacity-100"
            >
              Fermer
            </button>
          </div>
        )}

        {activeTab === 'archive' ? (
          <ArchiveView
            headers={headers}
            onAuthError={() => setOpen(false)}
            onNewInvoice={resetDraft}
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
            {/* Left Column: Seller & Phone Entry */}
            <section className="space-y-4 lg:col-span-5">
              {/* Seller Card */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <User className="h-3.5 w-3.5 text-slate-500" />
                  <span>Nom du vendeur</span>
                </label>
                <input
                  type="text"
                  placeholder="Ex: Karim, Boutique Centre..."
                  value={vendor}
                  onChange={(e) => {
                    setVendor(e.target.value);
                    setDone(null);
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                {vendor.trim() && (
                  <p className="mt-2 truncate text-xs text-slate-500">
                    Nom du fichier : <span className="font-mono-tabular text-slate-700">{invoiceNames.pdfFilename}</span>
                  </p>
                )}
              </div>

              {/* Add Phone Card */}
              <form
                onSubmit={addOrUpdateItem}
                className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h2 className="text-sm font-semibold text-slate-900">
                    {editingIndex === null ? 'Ajouter un téléphone' : 'Modifier la ligne'}
                  </h2>
                  {editingIndex !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingIndex(null);
                        setForm({ name: '', price: '', imei: '' });
                      }}
                      className="text-xs font-medium text-slate-500 hover:text-slate-900"
                    >
                      Annuler
                    </button>
                  )}
                </div>

                <ModelSelector
                  value={form.name}
                  onChange={(name) => setForm((prev) => ({ ...prev, name }))}
                />

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Prix
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      placeholder="0.00"
                      value={form.price}
                      onChange={(e) => setForm((prev) => ({ ...prev, price: e.target.value }))}
                      className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      IMEI (optionnel)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="15 chiffres"
                      value={form.imei}
                      onChange={(e) => setForm((prev) => ({ ...prev, imei: e.target.value }))}
                      className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                </div>

                {/* Primary Live Camera Capture + Secondary PC Photo Test */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setCameraOpen(true)}
                    disabled={ocrBusy}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-700 transition-colors hover:bg-blue-100 disabled:opacity-60"
                  >
                    {ocrBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Camera className="h-4 w-4" />
                    )}
                    <span>
                      {ocrBusy ? 'Extraction IMEI en cours...' : 'Scanner IMEI (Caméra)'}
                    </span>
                  </button>

                  <input
                    ref={pcPhotoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePcPhotoSelected}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => pcPhotoInputRef.current?.click()}
                    disabled={ocrBusy}
                    className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-60"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>Tester avec une photo (PC)</span>
                  </button>
                </div>

                <button
                  type="submit"
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
                >
                  <Plus className="h-4 w-4" />
                  <span>
                    {editingIndex === null ? 'Ajouter au bon' : 'Enregistrer la modification'}
                  </span>
                </button>
              </form>
            </section>

            {/* Right Column: 3-Column Table + Save / Share Actions */}
            <section className="lg:col-span-7">
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-5">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      {vendor.trim() ? invoiceNames.title : 'Récapitulatif du bon'}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {vendor.trim() ? `Vendeur : ${vendor.trim()}` : 'Vendeur non renseigné'}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {items.length} appareil{items.length > 1 ? 's' : ''}
                      </span>
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] font-medium text-slate-500">Total</div>
                    <div className="font-mono-tabular text-lg font-bold text-slate-900">
                      {total.toLocaleString('fr-FR')}
                    </div>
                  </div>
                </div>

                {/* 3-Column Table: Nom | Prix | IMEI */}
                <div className="w-full overflow-x-hidden">
                  <table className="w-full table-fixed border-collapse text-left">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <th className="w-[42%] px-3 py-3 sm:px-5">Nom</th>
                        <th className="w-[20%] px-2 py-3 text-right sm:px-3">Prix</th>
                        <th className="w-[38%] px-3 py-3 sm:px-5">IMEI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {items.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="px-4 py-10 text-center text-sm text-slate-500">
                            Aucun téléphone ajouté. Utilisez le catalogue ou le scanner caméra à gauche.
                          </td>
                        </tr>
                      ) : (
                        items.map((item, idx) => (
                          <tr
                            key={`${item.name}-${idx}`}
                            className={`transition-colors ${
                              editingIndex === idx ? 'bg-blue-50/60' : 'hover:bg-slate-50/70'
                            }`}
                          >
                            {/* Column 1: Nom */}
                            <td className="px-3 py-3 align-middle sm:px-5">
                              <div className="break-words font-medium leading-snug text-slate-900">
                                {item.name}
                              </div>
                              <div className="mt-0.5 text-xs text-slate-500">{item.brand}</div>
                            </td>

                            {/* Column 2: Prix */}
                            <td className="font-mono-tabular px-2 py-3 text-right align-middle font-semibold text-slate-900 sm:px-3">
                              {item.price !== '' && item.price !== undefined
                                ? Number(item.price).toLocaleString('fr-FR')
                                : '0'}
                            </td>

                            {/* Column 3: IMEI + quick edit/delete */}
                            <td className="px-3 py-3 align-middle sm:px-5">
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-mono-tabular min-w-0 flex-1 break-all text-xs text-slate-700 sm:text-sm">
                                  {item.imei || '—'}
                                </span>
                                <div className="flex shrink-0 items-center gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setForm({
                                        name: item.name,
                                        price: item.price,
                                        imei: item.imei,
                                      });
                                      setEditingIndex(idx);
                                    }}
                                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                                    title="Modifier"
                                    aria-label={`Modifier ${item.name}`}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setItems((prev) => prev.filter((_, j) => j !== idx));
                                      if (editingIndex === idx) {
                                        setEditingIndex(null);
                                        setForm({ name: '', price: '', imei: '' });
                                      }
                                      setDone(null);
                                    }}
                                    className="flex h-9 w-9 items-center justify-center rounded-lg text-red-500 transition-colors hover:bg-red-50 hover:text-red-700"
                                    title="Supprimer"
                                    aria-label={`Supprimer ${item.name}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Summary & 2 Primary Action Buttons (Save + Share) */}
                <div className="border-t border-slate-200 bg-slate-50/80 p-4 sm:p-5">
                  <div className="mb-4 flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-600">
                      Total ({items.length} téléphone{items.length > 1 ? 's' : ''})
                    </span>
                    <span className="font-mono-tabular text-base font-bold text-slate-900">
                      {total.toLocaleString('fr-FR')}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={saving || items.length === 0 || !vendor.trim()}
                      className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {saving ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      <span>{saving ? 'Enregistrement...' : 'Save (Enregistrer)'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleShare}
                      disabled={sharing || items.length === 0}
                      className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Share2 className="h-4 w-4" />
                      <span>{sharing ? 'Préparation...' : 'Share (Partager)'}</span>
                    </button>
                  </div>

                  {done && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
                      <div className="flex items-center gap-2 font-medium">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                        <span>
                          Facture <span className="font-mono-tabular font-semibold">{done.filename}</span> créée
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => triggerPdfDownload(done.blob, done.filename)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 font-medium text-emerald-900 hover:bg-emerald-100"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Télécharger PDF</span>
                        </button>
                        {done.link && (
                          <>
                            <a
                              href={done.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 font-medium text-white hover:bg-emerald-800"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>Ouvrir sur Drive</span>
                            </a>
                            <a
                              href={`https://wa.me/?text=${encodeURIComponent(`${done.number} : ${done.link}`)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 font-medium text-emerald-900 hover:bg-emerald-100"
                            >
                              <span>WhatsApp</span>
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      <CameraScannerModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={handleOcrCapture}
      />
    </div>
  );
}
