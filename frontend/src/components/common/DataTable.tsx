import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  flexRender,
  ColumnDef,
  SortingState,
} from '@tanstack/react-table';
import { ArrowUpDown } from 'lucide-react';
import { EmptyState, Skeleton } from '@/components/ui';
import { api } from '@/services/api';

interface DataTableProps<T> {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  loading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyIcon?: React.ReactNode;
}

export function DataTable<T>({
  data,
  columns,
  loading = false,
  emptyTitle = 'Belum ada data',
  emptyDescription = 'Coba ubah filter pencarian atau tambahkan data baru.',
  emptyIcon,
}: DataTableProps<T>) {
  const [sorting, setSorting] = useState<SortingState>([]);

  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (loading) {
    return (
      <div className="space-y-2.5 py-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }

  if (!data.length) {
    return <EmptyState icon={emptyIcon} title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
      <table className="w-full min-w-[700px] border-collapse text-left text-xs">
        <thead>
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id} className="border-b border-tam-sand bg-tam-canvas/80">
              {hg.headers.map((header) => (
                <th
                  key={header.id}
                  onClick={header.column.getCanSort() ? header.column.getToggleSortingHandler() : undefined}
                  className={`px-3 py-2.5 font-bold text-tam-brown-800 uppercase tracking-wide text-[10px] whitespace-nowrap ${
                    header.column.getCanSort() ? 'cursor-pointer select-none hover:text-tam-bronze' : ''
                  }`}
                >
                  <div className="inline-flex items-center gap-1">
                    {flexRender(header.column.columnDef.header, header.getContext())}
                    {header.column.getCanSort() && <ArrowUpDown className="h-3 w-3 opacity-40" />}
                  </div>
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody className="divide-y divide-tam-sand/70">
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id} className="hover:bg-tam-gold-soft/35 transition-colors">
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id} className="px-3 py-2.5 text-stone-700 align-middle">
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const GlobalSearchModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onNavigate: (path: string) => void;
}> = ({ open, onClose, onNavigate }) => {
  const [q, setQ] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<{
    armada: { id: number; platNomor: string; namaArmada: string; jenisTrayek: string }[];
    reports: { id: number; nomorReport: string; jenisTrayek: string; namaSopir: string; isBackupArmada?: boolean; backupArmadaLabel?: string | null; armada?: { platNomor: string } | null }[];
    maintenance: { id: number; nomorLaporan: string; jenisTrayek: string; jenisMasalah: string; armada: { platNomor: string } }[];
    pelanggaran: { id: number; nomorLaporan: string; jenisTrayek: string; jenisPelanggaran: string; armada: { platNomor: string } }[];
    bukti: { id: number; kodeBukti: string; judul: string; armada: { platNomor: string } }[];
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    if (q.trim().length < 2) {
      setResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.get('/search', {
          params: { q: q.trim(), startDate: startDate || undefined, endDate: endDate || undefined },
        });
        setResults(res.data);
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [q, startDate, endDate, open]);

  if (!open) return null;

  const go = (path: string) => {
    onNavigate(path);
    onClose();
  };

  return createPortal(
    <div
      className="tam-backdrop-enter fixed inset-0 z-[90] flex items-start justify-center bg-tam-brown-950/60 pt-16 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tam-modal-enter w-full max-w-2xl rounded-2xl bg-white border border-tam-sand shadow-elevated overflow-hidden">
        <div className="p-4 border-b border-tam-sand space-y-2.5">
          <div className="flex items-center gap-2">
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari plat nomor, nama armada, sopir, rute, nomor laporan, ID bukti..."
              className="tam-input"
            />
            <button onClick={onClose} className="text-xs font-semibold text-stone-500 hover:text-stone-800 px-2 py-1">
              ESC
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-tam-muted">Filter Tanggal:</span>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="tam-input w-auto py-1 text-xs" />
            <span className="text-tam-muted">s/d</span>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="tam-input w-auto py-1 text-xs" />
          </div>
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-4 space-y-4">
          {loading && <p className="text-xs text-tam-muted text-center py-6">Mencari data...</p>}
          {!loading && q.trim().length < 2 && (
            <p className="text-xs text-tam-muted text-center py-6">Ketik minimal 2 karakter untuk mencari lintas modul.</p>
          )}
          {!loading && results && (
            <>
              {results.armada.length > 0 && (
                <div>
                  <h4 className="text-[10px] font-bold uppercase text-tam-bronze mb-1.5">Master Armada</h4>
                  {results.armada.map((a) => (
                    <button key={a.id} onClick={() => go(`/armada?tab=${a.jenisTrayek}`)} className="w-full text-left px-3 py-2 rounded-lg hover:bg-tam-gold-soft/50 text-xs flex justify-between">
                      <span><strong>{a.platNomor}</strong> — {a.namaArmada}</span>
                      <span className="text-tam-muted">{a.jenisTrayek}</span>
                    </button>
                  ))}
                </div>
              )}
              {results.reports.length > 0 && (
                <div>
                  <h4 className="text-[10px] font-bold uppercase text-tam-bronze mb-1.5">Report Penumpang</h4>
                  {results.reports.map((r) => (
                    <button key={r.id} onClick={() => go(`/report-penumpang?tab=${r.jenisTrayek}`)} className="w-full text-left px-3 py-2 rounded-lg hover:bg-tam-gold-soft/50 text-xs flex justify-between">
                      <span><strong>{r.nomorReport}</strong> — {r.armada?.platNomor || r.backupArmadaLabel || 'BACKUP'} ({r.namaSopir})</span>
                      <span className="text-tam-muted">{r.jenisTrayek}</span>
                    </button>
                  ))}
                </div>
              )}
              {results.maintenance.length > 0 && (
                <div>
                  <h4 className="text-[10px] font-bold uppercase text-tam-bronze mb-1.5">Maintenance CCTV</h4>
                  {results.maintenance.map((m) => (
                    <button key={m.id} onClick={() => go(`/maintenance-cctv?tab=${m.jenisTrayek}`)} className="w-full text-left px-3 py-2 rounded-lg hover:bg-tam-gold-soft/50 text-xs flex justify-between">
                      <span><strong>{m.nomorLaporan}</strong> — {m.armada.platNomor} ({m.jenisMasalah})</span>
                      <span className="text-tam-muted">{m.jenisTrayek}</span>
                    </button>
                  ))}
                </div>
              )}
              {results.pelanggaran.length > 0 && (
                <div>
                  <h4 className="text-[10px] font-bold uppercase text-tam-bronze mb-1.5">Rekap Pelanggaran</h4>
                  {results.pelanggaran.map((p) => (
                    <button key={p.id} onClick={() => go(`/pelanggaran?tab=${p.jenisTrayek}`)} className="w-full text-left px-3 py-2 rounded-lg hover:bg-tam-gold-soft/50 text-xs flex justify-between">
                      <span><strong>{p.nomorLaporan}</strong> — {p.armada.platNomor} ({p.jenisPelanggaran})</span>
                      <span className="text-tam-muted">{p.jenisTrayek}</span>
                    </button>
                  ))}
                </div>
              )}
              {results.bukti.length > 0 && (
                <div>
                  <h4 className="text-[10px] font-bold uppercase text-tam-bronze mb-1.5">Bukti CCTV</h4>
                  {results.bukti.map((b) => (
                    <button key={b.id} onClick={() => go('/bukti-cctv')} className="w-full text-left px-3 py-2 rounded-lg hover:bg-tam-gold-soft/50 text-xs flex justify-between">
                      <span><strong>{b.kodeBukti}</strong> — {b.judul}</span>
                      <span className="text-tam-muted">{b.armada.platNomor}</span>
                    </button>
                  ))}
                </div>
              )}
              {results.armada.length +
                results.reports.length +
                results.maintenance.length +
                results.pelanggaran.length +
                results.bukti.length ===
                0 && <p className="text-xs text-tam-muted text-center py-6">Tidak ditemukan hasil untuk "{q}".</p>}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
