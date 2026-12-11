'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Trash2,
} from 'lucide-react';

const formatDate = (iso) => {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
};

export default function ArchiveView({ headers, onUpdatePass, onNewInvoice }) {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [needsAuthRetry, setNeedsAuthRetry] = useState(false);
  const [inlinePass, setInlinePass] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const buildRequestHeaders = useCallback(() => {
    const fallbackPass =
      typeof window !== 'undefined' ? localStorage.getItem('pass') || '' : '';
    const xPass = headers?.['x-pass'] || fallbackPass;
    return {
      'Content-Type': 'application/json',
      ...(xPass ? { 'x-pass': xPass } : {}),
    };
  }, [headers]);

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    setError('');
    setNeedsAuthRetry(false);
    try {
      const res = await fetch('/api/invoice', {
        method: 'GET',
        headers: buildRequestHeaders(),
        credentials: 'include',
      });
      const data = await res.json();
      if (res.status === 401) {
        setNeedsAuthRetry(true);
        setError(data.error || 'Authentification requise pour charger les archives.');
        setInvoices([]);
        return;
      }
      if (!res.ok) {
        setError(data.error || 'Impossible de charger les archives.');
        setInvoices([]);
        return;
      }
      if (data.error && (!data.invoices || data.invoices.length === 0)) {
        setError(data.error);
      }
      setInvoices(Array.isArray(data.invoices) ? data.invoices : []);
    } catch {
      setError('Erreur réseau lors du chargement des archives.');
    } finally {
      setLoading(false);
    }
  }, [buildRequestHeaders]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  const handleInlineAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ password: inlinePass }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Mot de passe incorrect.');
        return;
      }
      onUpdatePass?.(inlinePass);
      setInlinePass('');
      setNeedsAuthRetry(false);
      await loadInvoices();
    } catch {
      setError('Erreur réseau lors de la vérification du mot de passe.');
    } finally {
      setAuthBusy(false);
    }
  };

  useEffect(() => {
    if (!confirmTarget) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !deletingId) {
        setConfirmTarget(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [confirmTarget, deletingId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return invoices;
    return invoices.filter((inv) => {
      const vendorMatch = (inv.vendor || '').toLowerCase().includes(q);
      const numberMatch = (inv.number || '').toLowerCase().includes(q);
      const phoneMatch = (inv.phones || []).some(
        (p) =>
          (p.name || '').toLowerCase().includes(q) ||
          (p.imei || '').toLowerCase().includes(q)
      );
      return vendorMatch || numberMatch || phoneMatch;
    });
  }, [invoices, query]);

  const handleShareLink = async (inv) => {
    if (!inv.pdf_url) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Facture ${inv.number} - ${inv.vendor}`,
          text: `Facture ${inv.number} (${inv.vendor})`,
          url: inv.pdf_url,
        });
        return;
      } catch {
        // Fallback to clipboard copy below
      }
    }
    try {
      await navigator.clipboard.writeText(inv.pdf_url);
      setCopiedId(inv.id);
      setTimeout(() => setCopiedId((prev) => (prev === inv.id ? null : prev)), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!confirmTarget) return;
    const target = confirmTarget;
    setDeletingId(target.id);
    setError('');
    setStatusMsg('');

    try {
      const res = await fetch('/api/invoice', {
        method: 'DELETE',
        headers: buildRequestHeaders(),
        credentials: 'include',
        body: JSON.stringify({ id: target.id }),
      });
      const data = await res.json();
      if (res.status === 401) {
        setConfirmTarget(null);
        setNeedsAuthRetry(true);
        setError(data.error || 'Authentification requise pour supprimer cette facture.');
        return;
      }
      if (!res.ok || data.error) {
        setError(data.error || 'Impossible de supprimer cette facture.');
        setConfirmTarget(null);
        return;
      }

      setInvoices((prev) => prev.filter((item) => item.id !== target.id));
      if (expandedId === target.id) setExpandedId(null);
      setConfirmTarget(null);

      if (data.driveDeleted) {
        setStatusMsg(`Facture ${target.number} supprimée de Supabase et Google Drive.`);
      } else {
        setStatusMsg(`Facture ${target.number} supprimée de Supabase.`);
      }
    } catch {
      setError('Erreur réseau lors de la suppression.');
      setConfirmTarget(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-base font-semibold text-slate-900">
            Archives des factures
          </h1>
          <p className="text-xs text-slate-500 tabular-nums">
            {filtered.length} facture{filtered.length > 1 ? 's' : ''} enregistrée
            {filtered.length > 1 ? 's' : ''} dans Supabase
          </p>
        </div>

        <div className="flex flex-1 items-center gap-2 sm:max-w-md">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher vendeur, N°, modèle ou IMEI..."
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <button
            type="button"
            onClick={loadInvoices}
            disabled={loading}
            className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
            title="Actualiser les archives"
            aria-label="Actualiser les archives"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{statusMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMsg('')}
            className="shrink-0 text-xs font-semibold underline opacity-80 hover:opacity-100"
          >
            Fermer
          </button>
        </div>
      )}

      {error && (
        <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <button
              type="button"
              onClick={loadInvoices}
              disabled={loading}
              className="min-h-[34px] rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              Réessayer
            </button>
          </div>
          {needsAuthRetry && (
            <form onSubmit={handleInlineAuthSubmit} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="password"
                value={inlinePass}
                onChange={(e) => setInlinePass(e.target.value)}
                placeholder="Saisir APP_PASSWORD pour déverrouiller les archives"
                className="min-h-[40px] flex-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={authBusy}
                className="min-h-[40px] rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {authBusy ? 'Vérification...' : 'Valider'}
              </button>
            </form>
          )}
        </div>
      )}

      {loading ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="divide-y divide-slate-100">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="flex items-center justify-between p-4">
                <div className="space-y-2">
                  <div className="h-4 w-40 animate-pulse rounded bg-slate-200" />
                  <div className="h-3 w-28 animate-pulse rounded bg-slate-100" />
                </div>
                <div className="h-8 w-24 animate-pulse rounded-lg bg-slate-100" />
              </div>
            ))}
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
            <Archive className="h-6 w-6" />
          </div>
          <h2 className="text-sm font-semibold text-slate-900">
            {query ? 'Aucun résultat trouvé' : 'Aucune facture archivée'}
          </h2>
          <p className="mt-1 max-w-sm text-xs text-slate-500">
            {query
              ? 'Essayez avec un autre nom de vendeur, numéro de bon ou IMEI.'
              : 'Créez et enregistrez votre premier bon pour le retrouver ici.'}
          </p>
          {!query && (
            <button
              type="button"
              onClick={onNewInvoice}
              className="mt-4 flex min-h-[42px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              <span>Créer un bon</span>
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {/* Desktop table header */}
          <div className="hidden border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-600 md:grid md:grid-cols-12 md:gap-4">
            <div className="col-span-4">Nom du vendeur</div>
            <div className="col-span-3">Date de création</div>
            <div className="col-span-2 text-right">Total</div>
            <div className="col-span-3 text-right">Actions</div>
          </div>

          <div className="divide-y divide-slate-100">
            {filtered.map((inv) => {
              const phones = inv.phones || [];
              const expanded = expandedId === inv.id;

              return (
                <div key={inv.id} className="transition-colors hover:bg-slate-50/60">
                  <div className="flex flex-col gap-3 p-4 md:grid md:grid-cols-12 md:items-center md:gap-4">
                    {/* Seller Name + Invoice number */}
                    <div className="min-w-0 md:col-span-4">
                      <div className="truncate text-sm font-semibold text-slate-900">
                        {inv.vendor || 'Vendeur inconnu'}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span className="font-mono-tabular font-medium text-slate-700">
                          {inv.number}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {phones.length} téléphone{phones.length > 1 ? 's' : ''}
                        </span>
                      </div>
                    </div>

                    {/* Creation Date */}
                    <div className="text-xs text-slate-600 tabular-nums md:col-span-3 md:text-sm">
                      <span className="mr-1.5 font-medium text-slate-400 md:hidden">
                        Date :
                      </span>
                      {formatDate(inv.created_at)}
                    </div>

                    {/* Total */}
                    <div className="flex items-center justify-between md:col-span-2 md:justify-end">
                      <span className="text-xs font-medium text-slate-400 md:hidden">
                        Total :
                      </span>
                      <span className="font-mono-tabular text-sm font-semibold text-slate-900">
                        {Number(inv.total || 0).toLocaleString('fr-FR')}
                      </span>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center justify-end gap-1.5 md:col-span-3">
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : inv.id)}
                        className="flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                      >
                        <span>Détails</span>
                        {expanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>

                      {inv.pdf_url && (
                        <>
                          <a
                            href={inv.pdf_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex min-h-[38px] items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>PDF</span>
                          </a>

                          <button
                            type="button"
                            onClick={() => handleShareLink(inv)}
                            className="flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                            title="Partager ou copier le lien"
                            aria-label="Partager"
                          >
                            {copiedId === inv.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                <span className="text-emerald-700">Copié</span>
                              </>
                            ) : (
                              <>
                                <Share2 className="h-3.5 w-3.5" />
                                <span className="sr-only sm:not-sr-only">Partager</span>
                              </>
                            )}
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => setConfirmTarget(inv)}
                        className="flex min-h-[38px] min-w-[38px] items-center justify-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 hover:text-red-700"
                        title="Supprimer cette facture"
                        aria-label={`Supprimer ${inv.number}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span className="sr-only lg:not-sr-only">Supprimer</span>
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3">
                      {phones.length > 0 ? (
                        <div className="overflow-x-auto">
                          <table className="w-full table-fixed text-left text-xs">
                            <thead>
                              <tr className="border-b border-slate-200 text-slate-500">
                                <th className="w-[46%] pb-2 pr-2 font-semibold">Nom</th>
                                <th className="w-[22%] pb-2 pr-2 text-right font-semibold">
                                  Prix
                                </th>
                                <th className="w-[32%] pb-2 pl-2 font-semibold">IMEI</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/70">
                              {phones.map((p) => (
                                <tr key={p.id}>
                                  <td className="py-2 pr-2 font-medium text-slate-800">
                                    {p.name}
                                  </td>
                                  <td className="font-mono-tabular py-2 pr-2 text-right text-slate-700">
                                    {Number(p.price || 0).toLocaleString('fr-FR')}
                                  </td>
                                  <td className="font-mono-tabular break-all py-2 pl-2 text-slate-600">
                                    {p.imei || '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500">
                          Aucun détail d’appareil disponible pour cette facture.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Confirmation modal to prevent accidental deletion taps on mobile */}
      {confirmTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmer la suppression"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900">
                  Supprimer la facture ?
                </h2>
                <p className="truncate text-xs text-slate-500">
                  {confirmTarget.vendor || 'Vendeur'} ·{' '}
                  <span className="font-mono-tabular">{confirmTarget.number}</span>
                </p>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-slate-600">
              Cette action supprimera définitivement l’enregistrement de Supabase
              {confirmTarget.pdf_url ? ' et tentera de supprimer le fichier PDF associé sur Google Drive' : ''}.
            </p>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                disabled={Boolean(deletingId)}
                className="flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirmed}
                disabled={Boolean(deletingId)}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-red-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
              >
                {deletingId === confirmTarget.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
                <span>{deletingId === confirmTarget.id ? 'Suppression...' : 'Supprimer'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
