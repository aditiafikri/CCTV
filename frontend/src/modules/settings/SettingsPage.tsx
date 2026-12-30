import React, { useEffect, useState } from 'react';
import { Settings, Save } from 'lucide-react';
import { api, getApiError } from '@/services/api';
import { Button, Card } from '@/components/ui';
import { useToast } from '@/components/ui/ToastProvider';

export const SettingsPage: React.FC = () => {
  const toast = useToast();
  const [jenisMasalah, setJenisMasalah] = useState('');
  const [jenisPelanggaran, setJenisPelanggaran] = useState('');
  const [resultPelanggaran, setResultPelanggaran] = useState('');
  const [company, setCompany] = useState({ namaPerusahaan: '', namaSingkat: '', alamat: '', telepon: '', email: '' });

  const loadAll = async () => {
    try {
      const sRes = await api.get<{ map: Record<string, unknown> }>('/settings');
      const m = sRes.data.map;
      if (Array.isArray(m.jenis_masalah_cctv)) setJenisMasalah((m.jenis_masalah_cctv as string[]).join('\n'));
      if (Array.isArray(m.jenis_pelanggaran)) setJenisPelanggaran((m.jenis_pelanggaran as string[]).join('\n'));
      if (Array.isArray(m.result_pelanggaran)) setResultPelanggaran((m.result_pelanggaran as string[]).join('\n'));
      if (m.company_profile) setCompany(m.company_profile as typeof company);
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const saveListSetting = async (key: string, text: string, category: string) => {
    const arr = text.split('\n').map((s) => s.trim()).filter(Boolean);
    try {
      await api.put(`/settings/${key}`, { value: arr, category });
      toast.success(`Pengaturan "${key}" berhasil disimpan.`);
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const saveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put('/settings/company_profile', { value: company, category: 'general' });
      toast.success('Profil perusahaan berhasil diperbarui.');
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-extrabold text-tam-brown-900">Pengaturan Sistem &amp; Master Referensi</h2>
        <p className="text-xs text-tam-muted">
          Kelola profil perusahaan, daftar jenis masalah CCTV, jenis pelanggaran, dan hasil tindak lanjut.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-4 space-y-3 lg:col-span-2">
          <div className="flex items-center gap-2 font-bold text-sm text-tam-brown-900">
            <Settings className="h-4 w-4 text-tam-bronze" /> Profil Perusahaan
          </div>
          <form onSubmit={saveCompany} className="space-y-2.5 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <div>
                <label className="tam-label">Nama Resmi Perusahaan</label>
                <input
                  value={company.namaPerusahaan}
                  onChange={(e) => setCompany({ ...company, namaPerusahaan: e.target.value })}
                  className="tam-input"
                />
              </div>
              <div>
                <label className="tam-label">Alamat</label>
                <input
                  value={company.alamat}
                  onChange={(e) => setCompany({ ...company, alamat: e.target.value })}
                  className="tam-input"
                />
              </div>
              <div>
                <label className="tam-label">Telepon</label>
                <input
                  value={company.telepon}
                  onChange={(e) => setCompany({ ...company, telepon: e.target.value })}
                  className="tam-input"
                />
              </div>
              <div>
                <label className="tam-label">Email</label>
                <input
                  value={company.email}
                  onChange={(e) => setCompany({ ...company, email: e.target.value })}
                  className="tam-input"
                />
              </div>
            </div>
            <Button type="submit" variant="primary" size="sm">
              <Save className="h-3.5 w-3.5" /> Simpan Profil
            </Button>
          </form>
        </Card>

        <Card className="p-4 space-y-2.5">
          <h3 className="font-bold text-sm text-tam-brown-900">Pilihan Jenis Masalah CCTV (1 per baris)</h3>
          <textarea
            rows={9}
            value={jenisMasalah}
            onChange={(e) => setJenisMasalah(e.target.value)}
            className="tam-input font-mono text-xs"
          />
          <Button variant="primary" size="sm" onClick={() => saveListSetting('jenis_masalah_cctv', jenisMasalah, 'maintenance')}>
            <Save className="h-3.5 w-3.5" /> Simpan Jenis Masalah
          </Button>
        </Card>

        <Card className="p-4 space-y-2.5">
          <h3 className="font-bold text-sm text-tam-brown-900">Pilihan Jenis Pelanggaran (1 per baris)</h3>
          <textarea
            rows={4}
            value={jenisPelanggaran}
            onChange={(e) => setJenisPelanggaran(e.target.value)}
            className="tam-input font-mono text-xs"
          />
          <Button variant="primary" size="sm" onClick={() => saveListSetting('jenis_pelanggaran', jenisPelanggaran, 'pelanggaran')}>
            <Save className="h-3.5 w-3.5" /> Simpan Jenis Pelanggaran
          </Button>
          <h3 className="font-bold text-sm text-tam-brown-900 pt-2">Pilihan Result Tindak Lanjut (1 per baris)</h3>
          <textarea
            rows={3}
            value={resultPelanggaran}
            onChange={(e) => setResultPelanggaran(e.target.value)}
            className="tam-input font-mono text-xs"
          />
          <Button variant="primary" size="sm" onClick={() => saveListSetting('result_pelanggaran', resultPelanggaran, 'pelanggaran')}>
            <Save className="h-3.5 w-3.5" /> Simpan Result
          </Button>
        </Card>
      </div>
    </div>
  );
};
