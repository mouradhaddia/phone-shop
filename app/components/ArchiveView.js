'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  User,
} from 'lucide-react';

export default function ArchiveView({ headers, onUpdatePass, onNewInvoice }) {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [needsAuth, setNeedsAuth] = useState(false);
  const [inlinePass, setInlinePass] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const loadArchive = useCallback(async () => {
    setLoading(true);
    setError('');
    setNeedsAuth(false);
    try {
      const res = await fetch('/api/invoice', {
        method: 'GET',
        headers,
        credentials: 'include',
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setNeedsAuth(true);
        setError(json.error || 'Session expirée. Saisissez le mot de passe pour charger les archives.');
        return;
      }
      if (!res.ok || json.error) {
        setError(json.error || 'Impossible de charger les factures archivées.');
        return;
      }
      setInvoices(Array.isArray(json.invoices) ? json.invoices : []);
    } catch {
      setError('Erreur réseau lors du chargement des archives.');
    } finally {
      setLoading(false);
    }
  }, [headers]);

  useEffect(() => {
    loadArchive();
  }, [loadArchive]);

  const handleInlineUnlock = async (e) => {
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Mot de passe incorrect.');
        return;
      }
      onUpdatePass?.(inlinePass);
      setInlinePass('');
      setNeedsAuth(false);
    } catch {
      setError('Erreur réseau lors de la vérification.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleDelete = async (inv) => {
    setDeletingId(inv.id);
    setError('');
    try {
      const res = await fetch(`/api/invoice?id=${encodeURIComponent(inv.id)}`, {
        method: 'DELETE',
        headers,
        credentials: 'include',
        body: JSON.stringify({ id: inv.id, drive_id: inv.drive_id || '' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.error) {
        setError(json.error || 'Échec de la suppression.');
        return;
      }
      setInvoices((prev) => prev.filter((item) => item.id !== inv.id));
      setConfirmDelete(null);
    } catch {
      setError('Erreur réseau lors de la suppression.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleShareArchiveItem = async (inv) => {
    const title = inv.number || 'Facture';
    if (navigator.share && inv.drive_link) {
      try {
        await navigator.share({
          title,
          text: `${title} - ${inv.vendor || ''}`,
          url: inv.drive_link,
        });
        return;
      } catch {
        // Ignore user cancel
      }
    }
    if (inv.drive_link && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(inv.drive_link).catch(() => {});
      setError('');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return invoices;
    return invoices.filter((inv) => {
      const itemsText = Array.isArray(inv.items)
        ? inv.items.map((x) => `${x.name || ''} ${x.storage || ''} ${x.imei || ''}`).join(' ')
        : '';
      return `${inv.number || ''} ${inv.vendor || ''} ${itemsText}`
        .toLowerCase()
        .includes(q);
    });
  }, [invoices, search]);

  return (
    <div className="space-y-4">
      {/* Header & Search */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Archives des factures
          </h2>
          <p className="text-xs text-slate-500">
            {invoices.length} facture{invoices.length > 1 ? 's' : ''} enregistrée{invoices.length > 1 ? 's' : ''}
          </p>
        </div>

        <div className="flex flex-1 items-center gap-2 sm:max-w-md">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Rechercher vendeur, facture, IMEI..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={loadArchive}
            disabled={loading}
            className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            title="Actualiser"
            aria-label="Actualiser les archives"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Inline Error / Re-auth Banner (Never logs user out) */}
      {error && (
        <div className="space-y-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <button
              type="button"
              onClick={loadArchive}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-semibold text-red-800 hover:bg-red-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Réessayer</span>
            </button>
          </div>

          {needsAuth && (
            <form onSubmit={handleInlineUnlock} className="flex flex-wrap gap-2">
              <input
                type="password"
                placeholder="Mot de passe boutique"
                value={inlinePass}
                onChange={(e) => setInlinePass(e.target.value)}
                className="min-h-[40px] flex-1 rounded-xl border border-red-200 bg-white px-3 text-sm text-slate-900 focus:outline-none"
              />
              <button
                type="submit"
                disabled={authBusy}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>{authBusy ? 'Vérification...' : 'Déverrouiller'}</span>
              </button>
            </form>
          )}
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="flex min-h-[200px] items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          <span>Chargement des factures...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <FileText className="h-8 w-8 text-slate-300" />
          <p className="text-sm text-slate-600">
            {search ? 'Aucune facture ne correspond à votre recherche.' : 'Aucune facture archivée pour le moment.'}
          </p>
          <button
            type="button"
            onClick={onNewInvoice}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            <span>Créer un bon</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((inv) => {
            const isExpanded = expandedId === inv.id;
            const items = Array.isArray(inv.items) ? inv.items : [];
            const totalUnits = items.reduce(
              (sum, x) => sum + Math.max(1, parseInt(x?.qty, 10) || 1),
              0
            );
            const createdLabel = inv.created_at
              ? new Date(inv.created_at).toLocaleDateString('fr-FR', {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'Date inconnue';

            return (
              <div
                key={inv.id || inv.number}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
              >
                <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular truncate text-sm font-semibold text-slate-900">
                        {inv.number || 'Facture'}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 tabular-nums">
                        {totalUnits} appareil{totalUnits > 1 ? 's' : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3.5 w-3.5" />
                        <span>{inv.vendor || 'Vendeur'}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        <span>{createdLabel}</span>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                    <div className="font-mono-tabular mr-2 text-base font-bold text-slate-900">
                      {(Number(inv.total) || 0).toLocaleString('fr-FR')}
                    </div>

                    {inv.drive_link && (
                      <>
                        <a
                          href={inv.drive_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>PDF Drive</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleShareArchiveItem(inv)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          title="Partager"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : inv.id)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <span>Détails</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setConfirmDelete(inv)}
                      disabled={deletingId === inv.id}
                      className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-50"
                      title="Supprimer cette facture"
                      aria-label={`Supprimer ${inv.number}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/70">
                    <table className="w-full table-fixed border-collapse text-left text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                          <th className="w-[30%] px-2.5 py-2.5 sm:px-4">Nom</th>
                          <th className="w-[15%] px-1 py-2.5 sm:px-2">Stockage</th>
                          <th className="w-[10%] px-1 py-2.5 text-center sm:px-2">QTE</th>
                          <th className="w-[18%] px-1.5 py-2.5 text-right sm:px-2">Prix</th>
                          <th className="w-[27%] px-2.5 py-2.5 sm:px-4">IMEI</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {items.map((item, idx) => {
                          const qty = Math.max(1, parseInt(item?.qty, 10) || 1);
                          const unitPrice = Number(item?.price) || 0;
                          const lineTotal = unitPrice * qty;
                          return (
                            <tr key={`${inv.id}-${idx}`}>
                              <td className="break-words px-2.5 py-2.5 font-medium text-slate-800 sm:px-4">
                                {item.name}
                              </td>
                              <td className="font-mono-tabular whitespace-nowrap px-1 py-2.5 text-slate-700 sm:px-2">
                                {item.storage || '—'}
                              </td>
                              <td className="font-mono-tabular px-1 py-2.5 text-center font-semibold text-slate-800 sm:px-2">
                                {qty}
                              </td>
                              <td className="font-mono-tabular px-1.5 py-2.5 text-right text-slate-800 sm:px-2">
                                <div className="font-semibold">
                                  {lineTotal.toLocaleString('fr-FR')}
                                </div>
                                {qty > 1 && unitPrice > 0 && (
                                  <div className="text-[10px] text-slate-500">
                                    {qty}×{unitPrice.toLocaleString('fr-FR')}
                                  </div>
                                )}
                              </td>
                              <td className="font-mono-tabular break-all px-2.5 py-2.5 text-slate-600 sm:px-4">
                                {item.imei || '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">
              Supprimer cette facture ?
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              La facture <span className="font-mono-tabular font-semibold">{confirmDelete.number}</span> sera supprimée de Supabase et de Google Drive (si liée).
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                disabled={deletingId === confirmDelete.id}
                className="min-h-[40px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => handleDelete(confirmDelete)}
                disabled={deletingId === confirmDelete.id}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deletingId === confirmDelete.id && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                <span>Supprimer</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
