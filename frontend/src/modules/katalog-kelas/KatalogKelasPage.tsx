import React, { useEffect, useState } from 'react';
import { Award, Plus, Pencil, Trash2, Users, CheckCircle2 } from 'lucide-react';
import { api, getApiError } from '@/services/api';
import { KatalogKelas } from '@/types';
import { Button, Card, Modal, Badge, ConfirmDialog, EmptyState, Skeleton } from '@/components/ui';
import { SeriBadge } from '@/components/common/Badges';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuth } from '@/hooks/useAuth';

export const KatalogKelasPage: React.FC<{ embedded?: boolean; onChanged?: () => void }> = ({
  embedded = false,
  onChanged,
}) => {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState<KatalogKelas[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<KatalogKelas | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<KatalogKelas | null>(null);

  const [form, setForm] = useState({
    kodeSeri: '',
    namaSeri: '',
    kategoriKelas: '',
    jumlahSeat: 30,
    konfigurasiSeat: '2:2',
    fasilitasText: 'AC, USB Charging, Entertainment',
    deskripsi: '',
    warnaBadge: '#9A6B3F',
    isActive: true,
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.get<{ data: KatalogKelas[] }>('/katalog-kelas');
      setItems(res.data.data);
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({
      kodeSeri: '',
      namaSeri: '',
      kategoriKelas: 'Executive Class',
      jumlahSeat: 30,
      konfigurasiSeat: '2:2',
      fasilitasText: 'AC, USB Charging, Entertainment',
      deskripsi: '',
      warnaBadge: '#9A6B3F',
      isActive: true,
    });
    setFormOpen(true);
  };

  const openEdit = (k: KatalogKelas) => {
    setEditing(k);
    setForm({
      kodeSeri: k.kodeSeri,
      namaSeri: k.namaSeri,
      kategoriKelas: k.kategoriKelas,
      jumlahSeat: k.jumlahSeat,
      konfigurasiSeat: k.konfigurasiSeat,
      fasilitasText: (k.fasilitas || []).join(', '),
      deskripsi: k.deskripsi || '',
      warnaBadge: k.warnaBadge || '#9A6B3F',
      isActive: k.isActive,
    });
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        kodeSeri: form.kodeSeri.toUpperCase().trim(),
        namaSeri: form.namaSeri.trim() || form.kodeSeri.toUpperCase().trim(),
        kategoriKelas: form.kategoriKelas.trim(),
        jumlahSeat: Number(form.jumlahSeat),
        konfigurasiSeat: form.konfigurasiSeat.trim(),
        fasilitas: form.fasilitasText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        deskripsi: form.deskripsi || null,
        warnaBadge: form.warnaBadge,
        isActive: form.isActive,
      };
      if (editing) {
        await api.put(`/katalog-kelas/${editing.id}`, payload);
        toast.success(`Katalog ${payload.kodeSeri} berhasil diperbarui.`);
      } else {
        await api.post('/katalog-kelas', payload);
        toast.success(`Katalog ${payload.kodeSeri} berhasil ditambahkan.`);
      }
      setFormOpen(false);
      loadData();
      onChanged?.();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/katalog-kelas/${deleteTarget.id}`);
      toast.success(`Katalog ${deleteTarget.kodeSeri} dihapus.`);
      setDeleteTarget(null);
      loadData();
      onChanged?.();
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {embedded ? (
          <p className="text-xs text-tam-muted">
            Khusus pengelolaan seri &amp; konfigurasi kelas armada AKAP (tidak berlaku pada AKDP).
          </p>
        ) : (
          <div>
            <h2 className="text-lg font-extrabold text-tam-brown-900">Katalog Kelas Armada AKAP</h2>
            <p className="text-xs text-tam-muted">
              Khusus pengelolaan seri & konfigurasi kelas armada AKAP (tidak ditampilkan pada modul AKDP).
            </p>
          </div>
        )}
        {hasPermission('katalog_kelas.manage') && (
          <Button variant="gold" size="sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" /> Tambah Seri Kelas
          </Button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-56" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState icon={<Award className="h-6 w-6" />} title="Belum ada katalog kelas AKAP" />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {items.map((k) => (
            <Card key={k.id} className="p-5 flex flex-col justify-between gap-4 hover:shadow-elevated transition">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <SeriBadge kodeSeri={k.kodeSeri} warna={k.warnaBadge} />
                  <Badge variant={k.isActive ? 'success' : 'neutral'}>{k.isActive ? 'Aktif' : 'Nonaktif'}</Badge>
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-tam-brown-900">{k.kategoriKelas}</h3>
                  <p className="text-[11px] text-tam-muted mt-1 leading-relaxed">{k.deskripsi || 'Konfigurasi layanan AKAP PO TAM.'}</p>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs bg-tam-canvas rounded-xl p-3 border border-tam-sand">
                  <div>
                    <span className="text-[10px] text-tam-muted block">Jumlah Seat</span>
                    <strong className="text-tam-brown-900">{k.jumlahSeat} Seat</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-tam-muted block">Konfigurasi</span>
                    <strong className="text-tam-brown-900">{k.konfigurasiSeat}</strong>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase text-tam-bronze">Fasilitas</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(k.fasilitas || []).map((f) => (
                      <span key={f} className="inline-flex items-center gap-1 rounded-md bg-tam-gold-soft px-2 py-0.5 text-[10px] font-semibold text-tam-brown-800 border border-tam-gold/30">
                        <CheckCircle2 className="h-2.5 w-2.5 text-tam-bronze" /> {f}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-tam-sand">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-tam-muted">
                  <Users className="h-3.5 w-3.5" /> {k._count?.armadaKelas || 0} Armada
                </span>
                {hasPermission('katalog_kelas.manage') && (
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" onClick={() => openEdit(k)}>
                      <Pencil className="h-3.5 w-3.5 text-tam-bronze" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => setDeleteTarget(k)}>
                      <Trash2 className="h-3.5 w-3.5 text-red-600" />
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit ${editing.kodeSeri}` : 'Tambah Katalog Kelas AKAP'}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setFormOpen(false)}>Batal</Button>
            <Button variant="primary" onClick={handleSubmit} loading={saving}>Simpan Katalog</Button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="tam-label">Kode Seri *</label>
            <input required value={form.kodeSeri} onChange={(e) => setForm({ ...form, kodeSeri: e.target.value.toUpperCase() })} placeholder="SERI A" className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Nama Seri *</label>
            <input required value={form.namaSeri} onChange={(e) => setForm({ ...form, namaSeri: e.target.value })} placeholder="SERI A" className="tam-input" />
          </div>
          <div className="sm:col-span-2">
            <label className="tam-label">Kategori Kelas *</label>
            <input required value={form.kategoriKelas} onChange={(e) => setForm({ ...form, kategoriKelas: e.target.value })} placeholder="Executive Class" className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Jumlah Seat *</label>
            <input required type="number" min={1} max={100} value={form.jumlahSeat} onChange={(e) => setForm({ ...form, jumlahSeat: Number(e.target.value) })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Konfigurasi Seat *</label>
            <input required value={form.konfigurasiSeat} onChange={(e) => setForm({ ...form, konfigurasiSeat: e.target.value })} placeholder="2:2" className="tam-input" />
          </div>
          <div className="sm:col-span-2">
            <label className="tam-label">Fasilitas (pisahkan dengan koma)</label>
            <input value={form.fasilitasText} onChange={(e) => setForm({ ...form, fasilitasText: e.target.value })} placeholder="AC, USB Charging, Entertainment" className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Warna Badge</label>
            <input type="color" value={form.warnaBadge} onChange={(e) => setForm({ ...form, warnaBadge: e.target.value })} className="tam-input h-10 p-1" />
          </div>
          <div className="flex items-center gap-2 pt-5">
            <input id="kelasActive" type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} className="rounded border-tam-sand" />
            <label htmlFor="kelasActive" className="text-xs font-semibold text-tam-brown-900">Status Kelas Aktif</label>
          </div>
          <div className="sm:col-span-2">
            <label className="tam-label">Deskripsi</label>
            <textarea rows={2} value={form.deskripsi} onChange={(e) => setForm({ ...form, deskripsi: e.target.value })} className="tam-input" />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Katalog Kelas"
        description={`Yakin ingin menghapus katalog ${deleteTarget?.kodeSeri}? Katalog yang masih digunakan armada tidak dapat dihapus.`}
        confirmLabel="Hapus"
      />
    </div>
  );
};
