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
import { isValidImeiLuhn } from '../lib/imei';
import { buildInvoiceNames, getTodayDateString, sanitizeForPdfText } from '../lib/invoiceName';
import ModelSelector from './components/ModelSelector';
import CameraScannerModal, { resizeImageFileToBase64 } from './components/CameraScannerModal';
import ArchiveView from './components/ArchiveView';

const STORAGE_OPTIONS = ['64 Go', '128 Go', '256 Go', '512 Go', '1 To', '2 To'];

const parseQty = (value) => {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
};

export default function Home() {
  const [pass, setPass] = useState('');
  const [open, setOpen] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [activeTab, setActiveTab] = useState('invoice'); // 'invoice' | 'archive'

  const [vendor, setVendor] = useState('');
  const [form, setForm] = useState({ name: '', storage: '', price: '', qty: '1', imei: '' });
  const [items, setItems] = useState([]);
  const [editingIndex, setEditingIndex] = useState(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [detectedImeis, setDetectedImeis] = useState([]);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [notice, setNotice] = useState(null); // { type: 'error' | 'success' | 'info', text: string }
  const [done, setDone] = useState(null); // { number, filename, link, blob }

  const pcPhotoInputRef = useRef(null);
  const vendorInputRef = useRef(null);

  useEffect(() => {
    const savedPass = localStorage.getItem('pass') || '';
    setPass(savedPass);

    let cancelled = false;
    fetch('/api/auth', {
      method: 'GET',
      headers: savedPass ? { 'x-pass': savedPass } : {},
      credentials: 'include',
    })
      .then((res) => {
        if (!cancelled && res.ok) {
          setOpen(true);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const headers = useMemo(() => {
    const activePass =
      pass || (typeof window !== 'undefined' ? localStorage.getItem('pass') || '' : '');
    return {
      'Content-Type': 'application/json',
      ...(activePass ? { 'x-pass': activePass } : {}),
    };
  }, [pass]);

  const sorted = useMemo(
    () => [...items].sort((a, b) => a.brand.localeCompare(b.brand)),
    [items]
  );

  const total = useMemo(
    () => items.reduce((s, x) => s + (+x.price || 0) * parseQty(x.qty), 0),
    [items]
  );

  const totalUnits = useMemo(
    () => items.reduce((s, x) => s + parseQty(x.qty), 0),
    [items]
  );

  const invoiceNames = useMemo(
    () => buildInvoiceNames(vendor, getTodayDateString()),
    [vendor]
  );

  const resetDraft = () => {
    setItems([]);
    setVendor('');
    setForm({ name: '', storage: '', price: '', qty: '1', imei: '' });
    setDetectedImeis([]);
    setEditingIndex(null);
    setDone(null);
    setNotice(null);
    setActiveTab('invoice');
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthLoading(true);
    setLoginError('');
    setNotice(null);

    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ password: pass }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401) {
        setLoginError(data.error || 'Mot de passe incorrect.');
        return;
      }

      localStorage.setItem('pass', pass);
      setOpen(true);

      if (!res.ok && data.unconfigured) {
        setNotice({
          type: 'info',
          text: 'APP_PASSWORD n’est pas configuré côté serveur. Configurez les variables d’environnement pour activer la sauvegarde et les archives.',
        });
      }
    } catch {
      setLoginError('Erreur réseau lors de la connexion.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth', { method: 'DELETE', credentials: 'include' });
    } catch {
      // Ignore network errors on logout
    }
    setOpen(false);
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
      storage: (form.storage || '').trim(),
      price: form.price,
      qty: parseQty(form.qty),
      imei: form.imei.trim(),
      brand: brandOf(cleanName),
    };
    if (editingIndex === null) {
      setItems((prev) => [...prev, item]);
    } else {
      setItems((prev) => prev.map((x, idx) => (idx === editingIndex ? item : x)));
    }
    setForm({ name: '', storage: '', price: '', qty: '1', imei: '' });
    setDetectedImeis([]);
    setEditingIndex(null);
    setDone(null);
    setNotice(null);
  };

  const handleOcrCapture = async (base64Img) => {
    setOcrBusy(true);
    setDetectedImeis([]);
    setNotice({ type: 'info', text: 'Analyse Gemini Vision en cours...' });
    try {
      const res = await fetch('/api/ocr', {
        method: 'POST',
        headers,
        credentials: 'include',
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

      const imeisList = Array.isArray(data.imeis) ? data.imeis : [];
      setDetectedImeis(imeisList);

      setForm((prev) => ({
        ...prev,
        name: prev.name || data.name || '',
        price: prev.price || data.price || '',
        imei: data.imei || prev.imei,
      }));

      if (data.status === 'valid') {
        setNotice({
          type: 'success',
          text: data.message || `IMEI validé (Luhn) : ${data.imei}`,
        });
      } else if (data.status === 'unverified_luhn') {
        setNotice({
          type: 'info',
          text: data.message || `IMEI extrait (${data.imei}). Vérifiez les chiffres manuellement.`,
        });
      } else if (data.status === 'blurry') {
        setNotice({
          type: 'error',
          text: data.message || 'Photo floue : aucun chiffre deviné. Reprenez une photo nette.',
        });
      } else {
        setNotice({
          type: 'info',
          text: data.message || 'Aucun IMEI à 15 chiffres détecté. Réessayez ou saisissez manuellement.',
        });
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

  const makePdf = async (customTitle, customItems = sorted) => {
    const { jsPDF } = await import('jspdf');
    const autoTable = (await import('jspdf-autotable')).default;
    const doc = new jsPDF();
    const list = [...customItems].sort((a, b) => (a.brand || '').localeCompare(b.brand || ''));
    const listTotal = list.reduce((s, x) => s + (+x.price || 0) * parseQty(x.qty), 0);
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
      head: [['Marque', 'Telephone', 'Stockage', 'QTE', 'Prix', 'IMEI']],
      body: list.map((x) => {
        const qty = parseQty(x.qty);
        const lineTotal = (Number(x.price) || 0) * qty;
        return [
          sanitizeForPdfText(x.brand),
          sanitizeForPdfText(x.name),
          sanitizeForPdfText(x.storage || '-'),
          String(qty),
          String(lineTotal),
          sanitizeForPdfText(x.imei || '-'),
        ];
      }),
      foot: [['', '', '', 'Total', String(listTotal), '']],
    });
    return doc;
  };

  const getEffectiveItemsForAction = () => {
    if (items.length > 0) return items;
    const draftName = form.name.trim();
    if (!draftName) return [];
    const draftItem = {
      name: draftName,
      storage: (form.storage || '').trim(),
      price: form.price,
      qty: parseQty(form.qty),
      imei: form.imei.trim(),
      brand: brandOf(draftName),
    };
    setItems([draftItem]);
    setForm({ name: '', storage: '', price: '', qty: '1', imei: '' });
    setDetectedImeis([]);
    setEditingIndex(null);
    return [draftItem];
  };

  const handleSave = async () => {
    if (!vendor.trim()) {
      setNotice({ type: 'error', text: 'Veuillez saisir le nom du vendeur en haut avant d’enregistrer.' });
      vendorInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      vendorInputRef.current?.focus();
      return;
    }

    const effectiveItems = getEffectiveItemsForAction();
    if (effectiveItems.length === 0) {
      setNotice({ type: 'error', text: 'Ajoutez au moins un téléphone au bon avant d’enregistrer.' });
      return;
    }

    const sortedItems = [...effectiveItems].sort((a, b) =>
      (a.brand || '').localeCompare(b.brand || '')
    );

    setSaving(true);
    setNotice(null);
    try {
      const todayStr = getTodayDateString();
      const names = buildInvoiceNames(vendor, todayStr);
      const doc = await makePdf(names.title, sortedItems);
      const pdf = doc.output('datauristring').split(',')[1];
      const res = await fetch('/api/invoice', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          vendor: vendor.trim(),
          items: sortedItems,
          pdf,
          dateStr: todayStr,
        }),
      });
      const json = await res.json().catch(() => ({}));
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
    } catch (err) {
      setNotice({
        type: 'error',
        text: err?.message ? `Erreur lors de l’enregistrement : ${err.message}` : 'Erreur réseau lors de l’enregistrement.',
      });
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
    const effectiveItems = getEffectiveItemsForAction();
    if (effectiveItems.length === 0) {
      setNotice({ type: 'error', text: 'Ajoutez au moins un téléphone avant de partager.' });
      return;
    }
    setSharing(true);
    setNotice(null);
    try {
      let blob = done?.blob;
      const filename = done?.filename || invoiceNames.pdfFilename;
      if (!blob) {
        const doc = await makePdf(invoiceNames.title, effectiveItems);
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
              <h1 className="pattaya-regular text-2xl leading-tight text-slate-900">
                Ayoub Phone
              </h1>
            </div>
          </div>

          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
            Mot de passe boutique
          </label>
          <input
            type="password"
            placeholder="Saisir le mot de passe"
            value={pass}
            onChange={(e) => {
              setPass(e.target.value);
              if (loginError) setLoginError('');
            }}
            autoFocus
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />

          {loginError && (
            <p className="mt-2 text-xs font-medium text-red-600">{loginError}</p>
          )}

          <button
            type="submit"
            disabled={authLoading}
            className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
          >
            {authLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Lock className="h-4 w-4" />
            )}
            <span>{authLoading ? 'Vérification...' : 'Entrer'}</span>
          </button>
        </form>
      </main>
    );
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900">
      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-1.5 px-3 sm:gap-6 sm:px-6">
          <span className="pattaya-regular shrink-0 whitespace-nowrap text-lg leading-none text-slate-900 sm:text-2xl">
            Ayoub Phone
          </span>

          <nav className="flex min-w-0 items-center gap-0.5 rounded-xl bg-slate-100 p-1 sm:gap-1" aria-label="Navigation principale">
            <button
              type="button"
              onClick={() => setActiveTab('invoice')}
              className={`flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors sm:min-h-[36px] sm:gap-1.5 sm:px-3 sm:text-sm ${
                activeTab === 'invoice'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="hidden h-3.5 w-3.5 min-[400px]:block" />
              <span>Facturation</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('archive')}
              className={`flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors sm:min-h-[36px] sm:gap-1.5 sm:px-3 sm:text-sm ${
                activeTab === 'archive'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Archive className="hidden h-3.5 w-3.5 min-[400px]:block" />
              <span>Archive</span>
            </button>
          </nav>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={resetDraft}
              title="Nouveau bon"
              aria-label="Nouveau bon"
              className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-2 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 sm:min-h-[38px] sm:px-3.5"
            >
              <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              <span className="hidden sm:inline">Nouveau bon</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 sm:min-h-[38px] sm:min-w-[38px]"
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
            onUpdatePass={(newPass) => {
              setPass(newPass);
              localStorage.setItem('pass', newPass);
            }}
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
                  ref={vendorInputRef}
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
                        setForm({ name: '', storage: '', price: '', qty: '1', imei: '' });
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

                {/* Phone Storage Selector (64 Go -> 2 To) */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">
                      Stockage
                    </label>
                    {form.storage && (
                      <button
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, storage: '' }))}
                        className="text-[11px] font-medium text-slate-500 hover:text-slate-800"
                      >
                        Effacer
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                    {STORAGE_OPTIONS.map((opt) => {
                      const active = form.storage === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              storage: prev.storage === opt ? '' : opt,
                            }))
                          }
                          className={`font-mono-tabular min-h-[38px] rounded-xl border px-2 py-1.5 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Prix + QTE side-by-side */}
                <div className="grid grid-cols-12 gap-2.5">
                  <div className="col-span-7">
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Prix (unitaire)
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

                  <div className="col-span-5">
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      QTE
                    </label>
                    <div className="flex min-h-[44px] items-center overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20">
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            qty: String(Math.max(1, parseQty(prev.qty) - 1)),
                          }))
                        }
                        className="flex h-[42px] w-9 shrink-0 items-center justify-center bg-slate-50 text-base font-semibold text-slate-700 hover:bg-slate-100"
                        aria-label="Diminuer la quantité"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        step="1"
                        value={form.qty}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === '' || /^\d+$/.test(v)) {
                            setForm((prev) => ({ ...prev, qty: v }));
                          }
                        }}
                        onBlur={() =>
                          setForm((prev) => ({
                            ...prev,
                            qty: String(parseQty(prev.qty)),
                          }))
                        }
                        className="font-mono-tabular h-[42px] min-w-0 flex-1 bg-white px-1 text-center text-sm font-semibold text-slate-900 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            qty: String(parseQty(prev.qty) + 1),
                          }))
                        }
                        className="flex h-[42px] w-9 shrink-0 items-center justify-center bg-slate-50 text-base font-semibold text-slate-700 hover:bg-slate-100"
                        aria-label="Augmenter la quantité"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                {parseQty(form.qty) > 1 && Number(form.price) > 0 && (
                  <p className="font-mono-tabular -mt-2 text-xs font-medium text-blue-700">
                    Sous-total : {parseQty(form.qty)} × {Number(form.price).toLocaleString('fr-FR')} = {(parseQty(form.qty) * Number(form.price)).toLocaleString('fr-FR')}
                  </p>
                )}

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-700">
                      IMEI (optionnel)
                    </label>
                    {form.imei.trim() && (
                      <span
                        className={`text-[11px] font-medium tabular-nums ${
                          /^\d{15}$/.test(form.imei.trim())
                            ? isValidImeiLuhn(form.imei.trim())
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {/^\d{15}$/.test(form.imei.trim())
                          ? isValidImeiLuhn(form.imei.trim())
                            ? '15 chiffres · Luhn OK'
                            : '15 chiffres · Vérifier'
                          : `${form.imei.trim().replace(/\D/g, '').length}/15 chiffres`}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="15 chiffres"
                    value={form.imei}
                    onChange={(e) => setForm((prev) => ({ ...prev, imei: e.target.value }))}
                    className="font-mono-tabular min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>

                {detectedImeis.length > 1 && (
                  <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="text-xs font-semibold text-slate-700">
                      Plusieurs IMEI détectés (choisir ou modifier ci-dessus) :
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {detectedImeis.map((cand, idx) => {
                        const selected = form.imei.trim() === cand.value;
                        return (
                          <button
                            key={cand.value}
                            type="button"
                            onClick={() => setForm((prev) => ({ ...prev, imei: cand.value }))}
                            className={`font-mono-tabular min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                              selected
                                ? 'bg-blue-600 text-white'
                                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            IMEI {idx + 1}: {cand.value}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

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
                        {totalUnits} appareil{totalUnits > 1 ? 's' : ''}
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

                {/* 5-Column Table: Nom | Stockage | QTE | Prix | IMEI */}
                <div className="w-full overflow-x-hidden">
                  <table className="w-full table-fixed border-collapse text-left">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 sm:text-xs">
                        <th className="w-[28%] px-2 py-3 sm:px-3.5">Nom</th>
                        <th className="w-[15%] px-1 py-3 sm:px-2">Stockage</th>
                        <th className="w-[10%] px-1 py-3 text-center sm:px-2">QTE</th>
                        <th className="w-[17%] px-1 py-3 text-right sm:px-2">Prix</th>
                        <th className="w-[30%] px-2 py-3 sm:px-3.5">IMEI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                      {items.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                            Aucun téléphone ajouté. Utilisez le catalogue ou le scanner caméra à gauche.
                          </td>
                        </tr>
                      ) : (
                        items.map((item, idx) => {
                          const qty = parseQty(item.qty);
                          const unitPrice = Number(item.price) || 0;
                          const lineTotal = unitPrice * qty;
                          return (
                            <tr
                              key={`${item.name}-${idx}`}
                              className={`transition-colors ${
                                editingIndex === idx ? 'bg-blue-50/60' : 'hover:bg-slate-50/70'
                              }`}
                            >
                              {/* Column 1: Nom */}
                              <td className="px-2 py-3 align-middle sm:px-3.5">
                                <div className="break-words font-medium leading-snug text-slate-900">
                                  {item.name}
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-500 sm:text-xs">{item.brand}</div>
                              </td>

                              {/* Column 2: Stockage */}
                              <td className="font-mono-tabular whitespace-nowrap px-1 py-3 align-middle font-medium text-slate-700 sm:px-2">
                                {item.storage || '—'}
                              </td>

                              {/* Column 3: QTE */}
                              <td className="font-mono-tabular px-1 py-3 text-center align-middle font-semibold text-slate-900 sm:px-2">
                                {qty}
                              </td>

                              {/* Column 4: Prix (unitPrice * qty) */}
                              <td className="font-mono-tabular px-1 py-3 text-right align-middle text-slate-900 sm:px-2">
                                <div className="font-semibold">
                                  {lineTotal.toLocaleString('fr-FR')}
                                </div>
                                {qty > 1 && unitPrice > 0 && (
                                  <div className="text-[10px] text-slate-500">
                                    {qty}×{unitPrice.toLocaleString('fr-FR')}
                                  </div>
                                )}
                              </td>

                              {/* Column 5: IMEI + quick edit/delete */}
                              <td className="px-2 py-3 align-middle sm:px-3.5">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-mono-tabular min-w-0 flex-1 break-all text-[11px] text-slate-700 sm:text-xs">
                                    {item.imei || '—'}
                                  </span>
                                  <div className="flex shrink-0 items-center gap-0.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setForm({
                                          name: item.name,
                                          storage: item.storage || '',
                                          price: item.price,
                                          qty: String(qty),
                                          imei: item.imei,
                                        });
                                        setEditingIndex(idx);
                                      }}
                                      className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 sm:h-8 sm:w-8"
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
                                          setForm({ name: '', storage: '', price: '', qty: '1', imei: '' });
                                        }
                                        setDone(null);
                                      }}
                                      className="flex h-7 w-7 items-center justify-center rounded-lg text-red-500 transition-colors hover:bg-red-50 hover:text-red-700 sm:h-8 sm:w-8"
                                      title="Supprimer"
                                      aria-label={`Supprimer ${item.name}`}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Summary & 2 Primary Action Buttons (Save + Share) */}
                <div className="border-t border-slate-200 bg-slate-50/80 p-4 sm:p-5">
                  <div className="mb-4 flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-600">
                      Total ({totalUnits} téléphone{totalUnits > 1 ? 's' : ''})
                    </span>
                    <span className="font-mono-tabular text-base font-bold text-slate-900">
                      {total.toLocaleString('fr-FR')}
                    </span>
                  </div>

                  {notice && (
                    <div
                      className={`mb-3 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                        notice.type === 'error'
                          ? 'border-red-200 bg-red-50 text-red-900'
                          : notice.type === 'success'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : 'border-blue-200 bg-blue-50 text-blue-900'
                      }`}
                    >
                      <span>{notice.text}</span>
                      <button
                        type="button"
                        onClick={() => setNotice(null)}
                        className="shrink-0 underline opacity-80 hover:opacity-100"
                      >
                        Fermer
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={saving}
                      className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                        items.length === 0 && !form.name.trim() || !vendor.trim()
                          ? 'bg-blue-600/80 hover:bg-blue-600'
                          : 'bg-blue-600 hover:bg-blue-700'
                      }`}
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
                      disabled={sharing}
                      className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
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
