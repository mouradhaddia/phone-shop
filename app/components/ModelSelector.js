'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Plus, Search, Smartphone, X } from 'lucide-react';
import { BRANDS, MODELS, brandOf } from '../../lib/models';

const CUSTOM_MODELS_KEY = 'phone_shop_custom_models';

export default function ModelSelector({ value, onChange }) {
  const [selectedBrand, setSelectedBrand] = useState('Tous');
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [customModels, setCustomModels] = useState([]);
  const [customMode, setCustomMode] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_MODELS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setCustomModels(parsed.filter((x) => typeof x === 'string' && x.trim()));
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const persistCustomModel = (modelName) => {
    const clean = (modelName || '').trim();
    if (!clean) return;
    setCustomModels((prev) => {
      if (prev.some((m) => m.toLowerCase() === clean.toLowerCase())) return prev;
      const next = [clean, ...prev].slice(0, 60);
      try {
        localStorage.setItem(CUSTOM_MODELS_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
      return next;
    });
  };

  const removeCustomModel = (modelName) => {
    setCustomModels((prev) => {
      const next = prev.filter((m) => m !== modelName);
      try {
        localStorage.setItem(CUSTOM_MODELS_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
      return next;
    });
  };

  const allEntries = useMemo(() => {
    const entries = [];
    for (const modelName of customModels) {
      entries.push({ brand: brandOf(modelName), name: modelName, isCustom: true });
    }
    for (const brand of BRANDS) {
      for (const modelName of MODELS[brand]) {
        entries.push({ brand, name: modelName, isCustom: false });
      }
    }
    return entries;
  }, [customModels]);

  const filteredModels = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allEntries.filter((entry) => {
      if (selectedBrand !== 'Tous' && entry.brand !== selectedBrand) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.brand.toLowerCase().includes(q)
      );
    });
  }, [allEntries, selectedBrand, query]);

  const handleSelectModel = (modelName) => {
    onChange(modelName);
    setQuery('');
    setDropdownOpen(false);
    setCustomMode(false);
  };

  const handleUseManual = () => {
    const candidate = (query || value || '').trim();
    if (candidate) {
      onChange(candidate);
      persistCustomModel(candidate);
    }
    setDropdownOpen(false);
    setCustomMode(true);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-slate-700">
          Marque & Modèle
        </label>
        <button
          type="button"
          onClick={() => {
            setCustomMode((v) => !v);
            setDropdownOpen(false);
          }}
          className="text-xs font-medium text-blue-600 hover:text-blue-700"
        >
          {customMode ? 'Choisir dans le catalogue' : '+ Saisie manuelle'}
        </button>
      </div>

      {/* Horizontal Brand Filter */}
      {!customMode && (
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
          {['Tous', ...BRANDS].map((brand) => {
            const active = selectedBrand === brand;
            return (
              <button
                key={brand}
                type="button"
                onClick={() => {
                  setSelectedBrand(brand);
                  setDropdownOpen(true);
                }}
                className={`min-h-[32px] shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {brand}
              </button>
            );
          })}
        </div>
      )}

      {customMode ? (
        <div className="space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Ex: Vivo X300 Ultra, POCO X8 Pro Max..."
              value={value}
              onChange={(e) => onChange(e.target.value)}
              className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            {value.trim() && (
              <button
                type="button"
                onClick={() => persistCustomModel(value.trim())}
                className="flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                title="Enregistrer ce modèle dans mes favoris locaux"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Mémoriser</span>
              </button>
            )}
          </div>
          {value.trim() && (
            <p className="text-xs text-slate-500">
              Marque détectée : <span className="font-medium text-slate-700">{brandOf(value)}</span>
            </p>
          )}
        </div>
      ) : (
        <div className="relative">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder={
                value
                  ? value
                  : `Rechercher un modèle (${selectedBrand === 'Tous' ? 'toutes marques' : selectedBrand})...`
              }
              value={dropdownOpen ? query : value}
              onFocus={() => {
                setDropdownOpen(true);
                setQuery('');
              }}
              onChange={(e) => {
                setDropdownOpen(true);
                setQuery(e.target.value);
                onChange(e.target.value);
              }}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            {(value || dropdownOpen) && (
              <button
                type="button"
                onClick={() => {
                  if (dropdownOpen) {
                    setDropdownOpen(false);
                    setQuery('');
                  } else {
                    onChange('');
                  }
                }}
                className="absolute right-2 flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Fermer ou effacer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {dropdownOpen && (
            <div className="mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
              {filteredModels.length === 0 ? (
                <div className="p-3 text-center">
                  <p className="text-xs text-slate-500">
                    Aucun modèle trouvé pour « {query || selectedBrand} ».
                  </p>
                  {query.trim() && (
                    <button
                      type="button"
                      onClick={handleUseManual}
                      className="mt-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Utiliser & enregistrer « {query.trim()} »</span>
                    </button>
                  )}
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {filteredModels.slice(0, 80).map((entry, idx) => {
                    const isSelected = value === entry.name;
                    return (
                      <li
                        key={`${entry.brand}-${entry.name}-${idx}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-slate-50"
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectModel(entry.name)}
                          className="flex min-h-[34px] flex-1 items-center justify-between gap-2 text-left"
                        >
                          <div className="flex items-center gap-2">
                            <Smartphone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span className="text-sm font-medium text-slate-900">
                              {entry.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {entry.isCustom && (
                              <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                                Perso
                              </span>
                            )}
                            <span className="text-xs text-slate-500">{entry.brand}</span>
                            {isSelected && <Check className="h-3.5 w-3.5 text-blue-600" />}
                          </div>
                        </button>
                        {entry.isCustom && (
                          <button
                            type="button"
                            onClick={() => removeCustomModel(entry.name)}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                            title="Retirer des favoris"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
