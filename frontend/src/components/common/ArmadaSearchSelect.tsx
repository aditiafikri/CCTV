import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { Armada } from '@/types';

interface ArmadaSearchSelectProps {
  armadas: Armada[];
  value: string;
  onChange: (armada: Armada | null) => void;
  placeholder?: string;
}

export const ArmadaSearchSelect: React.FC<ArmadaSearchSelectProps> = ({
  armadas,
  value,
  onChange,
  placeholder = '-- Cari & Pilih Armada --',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [dropdownRect, setDropdownRect] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = useMemo(
    () => armadas.find((a) => String(a.id) === String(value)) || null,
    [armadas, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return armadas;
    return armadas.filter((a) => {
      const hay = [
        a.platNomor,
        a.namaArmada,
        a.namaSopir || '',
        a.jenisTrayek,
        a.kelas?.kodeSeri || '',
        a.kelas?.kategoriKelas || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [armadas, query]);

  const updatePosition = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const preferredHeight = 290;
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(160, Math.min(preferredHeight, openUpward ? spaceAbove : spaceBelow));
    const top = openUpward ? Math.max(8, rect.top - Math.min(preferredHeight, maxHeight) - 4) : rect.bottom + 4;
    setDropdownRect({
      top,
      left: Math.max(8, rect.left),
      width: Math.min(rect.width, window.innerWidth - 16),
      maxHeight,
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    setHighlightIdx(0);
    setTimeout(() => searchInputRef.current?.focus(), 10);

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !containerRef.current?.contains(target) &&
        !dropdownRef.current?.contains(target)
      ) {
        setOpen(false);
        setQuery('');
      }
    };
    const onResizeOrScroll = () => updatePosition();
    const onCaptureEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        setQuery('');
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onCaptureEscape, true);
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onCaptureEscape, true);
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
    };
  }, [open]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLButtonElement>(`[data-idx="${highlightIdx}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [highlightIdx, open]);

  const handleSelect = (arm: Armada) => {
    onChange(arm);
    setOpen(false);
    setQuery('');
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(null);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setQuery('');
      triggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((prev) => Math.min(prev + 1, Math.max(0, filtered.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[highlightIdx];
      if (target) handleSelect(target);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`tam-input flex items-center justify-between gap-2 text-left cursor-pointer ${
          open ? 'ring-2 ring-tam-gold/40 border-tam-gold' : ''
        }`}
      >
        <span className="truncate flex-1 min-w-0">
          {selected ? (
            <span className="text-tam-brown-900">
              <strong className="font-bold">{selected.platNomor}</strong> — {selected.namaArmada}{' '}
              <span className="text-tam-muted font-medium">({selected.jenisTrayek})</span>
            </span>
          ) : (
            <span className="text-stone-400">{placeholder}</span>
          )}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {selected && (
            <span
              role="button"
              tabIndex={-1}
              onClick={handleClear}
              title="Hapus pilihan armada"
              className="rounded p-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 text-tam-muted transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {open &&
        dropdownRect &&
        createPortal(
          <div
            ref={dropdownRef}
            style={{
              position: 'fixed',
              top: dropdownRect.top,
              left: dropdownRect.left,
              width: dropdownRect.width,
              maxHeight: dropdownRect.maxHeight,
              zIndex: 9999,
            }}
            className="flex flex-col rounded-xl border border-tam-sand bg-white shadow-2xl overflow-hidden"
          >
            <div className="p-2 border-b border-tam-sand/80 bg-tam-canvas/60 shrink-0">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-tam-muted" />
                <input
                  ref={searchInputRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ketik plat nomor, nama armada, sopir, AKDP/AKAP..."
                  className="w-full rounded-lg border border-tam-sand bg-white pl-8 pr-7 py-1.5 text-xs text-tam-brown-900 placeholder:text-stone-400 focus:border-tam-gold focus:outline-none focus:ring-2 focus:ring-tam-gold/25"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      searchInputRef.current?.focus();
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                    title="Hapus pencarian"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div ref={listRef} className="overflow-y-auto divide-y divide-tam-sand/50 p-1">
              {filtered.length === 0 ? (
                <div className="py-6 text-center text-xs text-tam-muted">
                  Armada &ldquo;{query}&rdquo; tidak ditemukan.
                </div>
              ) : (
                filtered.map((a, idx) => {
                  const isActive = String(a.id) === String(value);
                  const isHighlighted = idx === highlightIdx;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      data-idx={idx}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      onClick={() => handleSelect(a)}
                      className={`w-full rounded-lg px-2.5 py-2 text-left flex items-center justify-between gap-2 transition ${
                        isActive
                          ? 'bg-tam-gold-soft/80 text-tam-brown-900'
                          : isHighlighted
                          ? 'bg-tam-canvas text-tam-brown-900'
                          : 'hover:bg-tam-canvas text-stone-800'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap text-xs">
                          <span className="font-extrabold text-tam-brown-900">{a.platNomor}</span>
                          <span className="text-stone-600 truncate">— {a.namaArmada}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold ${
                              a.jenisTrayek === 'AKAP'
                                ? 'bg-tam-brown-900 text-tam-gold-light'
                                : 'bg-amber-100 text-tam-brown-900 border border-amber-300'
                            }`}
                          >
                            {a.jenisTrayek}
                          </span>
                          {a.jenisTrayek === 'AKAP' && a.kelas?.kodeSeri && (
                            <span
                              style={{ backgroundColor: a.kelas.warnaBadge || '#57534E' }}
                              className="rounded px-1.5 py-0.5 text-[9.5px] font-bold text-white"
                            >
                              {a.kelas.kodeSeri}
                            </span>
                          )}
                        </div>
                        {a.namaSopir && (
                          <div className="text-[10.5px] text-tam-muted mt-0.5">
                            Sopir: <span className="font-medium text-stone-700">{a.namaSopir}</span>
                          </div>
                        )}
                      </div>
                      {isActive && <Check className="h-4 w-4 text-tam-bronze shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
