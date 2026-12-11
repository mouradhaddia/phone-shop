'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, Smartphone, X } from 'lucide-react';
import { BRANDS, CATALOG } from '../../lib/models';

export default function ModelSelector({ value, onChange }) {
  const [selectedBrand, setSelectedBrand] = useState('Toutes');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handlePointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const filteredSections = useMemo(() => {
    const q = value.trim().toLowerCase();
    const source =
      selectedBrand === 'Toutes'
        ? CATALOG
        : CATALOG.filter((b) => b.brand === selectedBrand);

    const results = [];
    for (const brandGroup of source) {
      for (const series of brandGroup.series) {
        const matched = q
          ? series.models.filter(
              (m) =>
                m.toLowerCase().includes(q) ||
                brandGroup.brand.toLowerCase().includes(q) ||
                series.name.toLowerCase().includes(q)
            )
          : series.models;
        if (matched.length > 0) {
          results.push({
            brand: brandGroup.brand,
            series: series.name,
            models: matched,
          });
        }
      }
    }
    return results;
  }, [selectedBrand, value]);

  const totalMatches = useMemo(
    () => filteredSections.reduce((sum, sec) => sum + sec.models.length, 0),
    [filteredSections]
  );

  return (
    <div ref={containerRef} className="space-y-2.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold text-slate-700">
          Marque & Modèle
        </label>
        <span className="text-xs text-slate-500 tabular-nums">
          {totalMatches} modèle{totalMatches > 1 ? 's' : ''}
        </span>
      </div>

      {/* Horizontal brand filter bar */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => {
            setSelectedBrand('Toutes');
            setDropdownOpen(true);
          }}
          className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
            selectedBrand === 'Toutes'
              ? 'bg-slate-900 text-white'
              : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
          }`}
        >
          Toutes
        </button>
        {BRANDS.map((brand) => (
          <button
            key={brand}
            type="button"
            onClick={() => {
              setSelectedBrand(brand);
              setDropdownOpen(true);
            }}
            className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              selectedBrand === brand
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            {brand}
          </button>
        ))}
      </div>

      {/* Searchable model input + dropdown */}
      <div className="relative">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={value}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              onChange(e.target.value);
              setDropdownOpen(true);
            }}
            placeholder="Rechercher ou saisir un modèle (ex: iPhone 15 Pro, S24...)"
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-16 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
          <div className="absolute right-1.5 flex items-center gap-0.5">
            {value && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setDropdownOpen(true);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Effacer le modèle"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setDropdownOpen((o) => !o)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Afficher la liste des modèles"
            >
              <ChevronDown
                className={`h-4 w-4 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
        </div>

        {dropdownOpen && (
          <div className="absolute z-30 mt-1.5 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
            {filteredSections.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {filteredSections.map((section) => (
                  <div key={`${section.brand}-${section.series}`} className="py-1.5">
                    <div className="px-3 py-1 text-[11px] font-semibold text-slate-500">
                      {section.brand} · {section.series}
                    </div>
                    {section.models.map((model) => {
                      const active = value.trim().toLowerCase() === model.toLowerCase();
                      return (
                        <button
                          key={model}
                          type="button"
                          onClick={() => {
                            onChange(model);
                            setDropdownOpen(false);
                          }}
                          className={`flex min-h-[40px] w-full items-center justify-between px-3 py-2 text-left text-sm transition-colors ${
                            active
                              ? 'bg-blue-50 font-medium text-blue-700'
                              : 'text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          <span className="truncate">{model}</span>
                          {active && <Check className="h-4 w-4 shrink-0 text-blue-600" />}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-3 text-sm text-slate-600">
                <div className="flex items-center gap-2 text-slate-500">
                  <Smartphone className="h-4 w-4 shrink-0" />
                  <span>Aucun modèle prédéfini trouvé.</span>
                </div>
                {value.trim() && (
                  <button
                    type="button"
                    onClick={() => setDropdownOpen(false)}
                    className="mt-2 flex min-h-[40px] w-full items-center justify-center rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    Utiliser « {value.trim()} »
                  </button>
                )}
              </div>
            )}
            <div className="sticky bottom-0 border-t border-slate-100 bg-slate-50 px-3 py-1.5 text-right">
              <button
                type="button"
                onClick={() => setDropdownOpen(false)}
                className="text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Fermer la liste
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
