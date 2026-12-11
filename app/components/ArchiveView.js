'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  Share2,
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

export default function ArchiveView({ headers, onAuthError, onNewInvoice }) {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/invoice', {
        method: 'GET',
        headers,
      });
      const data = await res.json();
      if (res.status === 401) {
        onAuthError?.();
        setError('Mot de passe invalide. Veuillez vous reconnecter.');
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
  }, [headers, onAuthError]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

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

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {error}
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
                    <div className="flex flex-wrap items-center justify-end gap-2 md:col-span-3">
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
    </div>
  );
}
