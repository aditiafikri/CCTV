import React, { useEffect, useState } from 'react';
import { History, Search } from 'lucide-react';
import { api, getApiError } from '@/services/api';
import { ActivityLog, PaginatedResponse } from '@/types';
import { Card, Button, Pagination, Badge } from '@/components/ui';
import { useToast } from '@/components/ui/ToastProvider';
import { formatDateTime } from '@/utils/format';

export const ActivityLogsPage: React.FC = () => {
  const toast = useToast();
  const [rows, setRows] = useState<ActivityLog[]>([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.get<PaginatedResponse<ActivityLog>>('/activity-logs', {
        params: {
          page,
          limit: 20,
          search: search.trim() || undefined,
          module: moduleFilter || undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        },
      });
      setRows(res.data.data);
      setMeta(res.data.meta);
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [page, moduleFilter]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-extrabold text-tam-brown-900">Log Aktivitas & Audit Trail</h2>
        <p className="text-xs text-tam-muted">Catatan seluruh aktivitas login, input, edit, hapus, upload bukti, arsip maintenance & revoke link.</p>
      </div>

      <Card className="p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-tam-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (setPage(1), loadData())} placeholder="Cari pengguna, deskripsi, ID entitas..." className="tam-input pl-9" />
          </div>
          <select value={moduleFilter} onChange={(e) => { setModuleFilter(e.target.value); setPage(1); }} className="tam-input">
            <option value="">Semua Modul</option>
            <option value="auth">Auth</option>
            <option value="armada">Armada</option>
            <option value="katalog_kelas">Katalog Kelas</option>
            <option value="report_penumpang">Report Penumpang</option>
            <option value="maintenance_cctv">Maintenance CCTV</option>
            <option value="pelanggaran">Pelanggaran</option>
            <option value="bukti_cctv">Bukti CCTV</option>
            <option value="users">Users</option>
            <option value="settings">Settings</option>
          </select>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="tam-input" />
          <div className="flex gap-2">
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="tam-input flex-1" />
            <Button variant="primary" size="sm" onClick={() => { setPage(1); loadData(); }}>Filter</Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-tam-canvas text-tam-brown-800">
              <tr>
                <th className="px-3 py-2 text-left">Waktu</th>
                <th className="px-3 py-2 text-left">Pengguna</th>
                <th className="px-3 py-2 text-left">Modul</th>
                <th className="px-3 py-2 text-left">Aksi</th>
                <th className="px-3 py-2 text-left">Deskripsi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-tam-sand/70">
              {loading ? (
                <tr><td colSpan={5} className="py-8 text-center text-tam-muted">Memuat log...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-tam-muted"><History className="h-5 w-5 mx-auto mb-1 opacity-50" />Tidak ada log ditemukan.</td></tr>
              ) : (
                rows.map((l) => (
                  <tr key={l.id}>
                    <td className="px-3 py-2 whitespace-nowrap text-tam-muted">{formatDateTime(l.createdAt)}</td>
                    <td className="px-3 py-2">
                      <div className="font-bold text-tam-brown-900">{l.userNama}</div>
                      <div className="text-[10px] text-tam-muted">{l.userRole || '-'}</div>
                    </td>
                    <td className="px-3 py-2"><Badge variant="gold">{l.module}</Badge></td>
                    <td className="px-3 py-2 font-mono text-[11px] font-semibold">{l.action}</td>
                    <td className="px-3 py-2 text-stone-700">{l.description}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPageChange={setPage} />
      </Card>
    </div>
  );
};
