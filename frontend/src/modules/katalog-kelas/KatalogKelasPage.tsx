import React, { useEffect, useState } from 'react';
import { Award, Plus, Pencil, Trash2, Users, CheckCircle2, Route } from 'lucide-react';
import { api, getApiError } from '@/services/api';
import { AkapSeriCustomConfig, KatalogKelas } from '@/types';
import { Button, Card, Modal, Badge, ConfirmDialog, EmptyState, Skeleton } from '@/components/ui';
import { SeriBadge } from '@/components/common/Badges';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuth } from '@/hooks/useAuth';
import {
  AKAP_CHECKPOINT_PRESETS,
  AKAP_SERI_SECTIONS,
  normalizeSeriCode,
} from '@/modules/report-penumpang/akapConfig';

const DEFAULT_CP = [...AKAP_CHECKPOINT_PRESETS[0].checkpoints];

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
    // Pengaturan sinkronisasi Report Penumpang AKAP
    modeSeksi: 'NEW' as 'NEW' | 'MERGE',
    gabungKeSeri: '',
    kotaA: '',
    kotaB: '',
    jamBerangkat: '06.00',
    jamPulang: '06.00',
    checkpoints: [...DEFAULT_CP],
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

  const parentSeriOptions = React.useMemo(() => {
    const editingCode = editing ? normalizeSeriCode(editing.kodeSeri) : '';
    return items
      .filter((k) => k.isActive && normalizeSeriCode(k.kodeSeri) !== editingCode)
      .map((k) => k.kodeSeri);
  }, [items, editing]);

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
      modeSeksi: 'NEW',
      gabungKeSeri: parentSeriOptions[0] || '',
      kotaA: '',
      kotaB: '',
      jamBerangkat: '06.00',
      jamPulang: '06.00',
      checkpoints: [...DEFAULT_CP],
    });
    setFormOpen(true);
  };

  const openEdit = (k: KatalogKelas) => {
    const norm = normalizeSeriCode(k.kodeSeri);
    const builtInSec = AKAP_SERI_SECTIONS.find(
      (s) =>
        normalizeSeriCode(s.seriKode) === norm ||
        s.allowedSeriCodes.some((c) => normalizeSeriCode(c) === norm)
    );
    const isBuiltInSubVariant =
      builtInSec && normalizeSeriCode(builtInSec.seriKode) !== norm;

    const cfg = k.akapConfig;
    let modeSeksi: 'NEW' | 'MERGE' = 'NEW';
    let gabungKeSeri = '';
    if (cfg?.gabungKeSeri === '__NEW__') {
      modeSeksi = 'NEW';
    } else if (cfg?.gabungKeSeri) {
      modeSeksi = 'MERGE';
      gabungKeSeri = cfg.gabungKeSeri;
    } else if (isBuiltInSubVariant && builtInSec) {
      modeSeksi = 'MERGE';
      gabungKeSeri = builtInSec.seriKode;
    }

    const defaultDirA = builtInSec?.directions[0];
    const defaultDirB = builtInSec?.directions[1];
    const [defA, defB] = (defaultDirA?.arahRute || '').split(' - ').map((s) => s.trim());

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
      modeSeksi,
      gabungKeSeri,
      kotaA: cfg?.kotaA ?? (isBuiltInSubVariant ? '' : defA || ''),
      kotaB: cfg?.kotaB ?? (isBuiltInSubVariant ? '' : defB || ''),
      jamBerangkat: cfg?.jamBerangkat ?? (defaultDirA?.defaultTimes.join(', ') || '06.00'),
      jamPulang: cfg?.jamPulang ?? (defaultDirB?.defaultTimes.join(', ') || '06.00'),
      checkpoints:
        cfg?.checkpoints && cfg.checkpoints.length === 6
          ? [...cfg.checkpoints]
          : defaultDirA?.checkpoints.length === 6
          ? [...defaultDirA.checkpoints]
          : [...DEFAULT_CP],
    });
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanedCheckpoints = form.checkpoints.map(
        (c, i) => c.trim().toUpperCase() || DEFAULT_CP[i]
      );
      const akapConfig: AkapSeriCustomConfig =
        form.modeSeksi === 'MERGE' && form.gabungKeSeri.trim()
          ? { gabungKeSeri: form.gabungKeSeri.trim().toUpperCase() }
          : {
              gabungKeSeri: '__NEW__',
              kotaA: form.kotaA.trim().toUpperCase(),
              kotaB: form.kotaB.trim().toUpperCase(),
              jamBerangkat: form.jamBerangkat.trim() || '06.00',
              jamPulang: form.jamPulang.trim() || '06.00',
              checkpoints: cleanedCheckpoints,
            };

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
        akapConfig,
      };
      if (editing) {
        await api.put(`/katalog-kelas/${editing.id}`, payload);
        toast.success(`Katalog ${payload.kodeSeri} berhasil diperbarui & tersinkron ke Sheet AKAP.`);
      } else {
        await api.post('/katalog-kelas', payload);
        toast.success(`Katalog ${payload.kodeSeri} berhasil ditambahkan & langsung muncul di Sheet AKAP.`);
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

  const getSyncLabel = (k: KatalogKelas): string => {
    const norm = normalizeSeriCode(k.kodeSeri);
    if (k.akapConfig?.gabungKeSeri && k.akapConfig.gabungKeSeri !== '__NEW__') {
      return `Gabung ke ${k.akapConfig.gabungKeSeri}`;
    }
    if (k.akapConfig?.kotaA && k.akapConfig?.kotaB) {
      return `${k.akapConfig.kotaA} - ${k.akapConfig.kotaB}`;
    }
    const builtIn = AKAP_SERI_SECTIONS.find(
      (s) =>
        normalizeSeriCode(s.seriKode) === norm ||
        s.allowedSeriCodes.some((c) => normalizeSeriCode(c) === norm)
    );
    if (builtIn) {
      if (normalizeSeriCode(builtIn.seriKode) !== norm) {
        return `Gabung ke ${builtIn.seriKode}`;
      }
      return builtIn.directions[0].arahRute;
    }
    return 'Seksi baru otomatis';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {embedded ? (
          <p className="text-xs text-tam-muted">
            Khusus pengelolaan seri &amp; konfigurasi kelas armada AKAP — otomatis sinkron ke sheet Report Penumpang AKAP.
          </p>
        ) : (
          <div>
            <h2 className="text-lg font-extrabold text-tam-brown-900">Katalog Kelas Armada AKAP</h2>
            <p className="text-xs text-tam-muted">
              Khusus pengelolaan seri &amp; konfigurasi kelas armada AKAP — otomatis sinkron ke sheet Report Penumpang AKAP.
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
                  <p className="text-[11px] text-tam-muted mt-1 leading-relaxed">
                    {k.deskripsi || 'Konfigurasi layanan AKAP PO TAM.'}
                  </p>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-lg bg-stone-50 border border-stone-200 px-2.5 py-1 text-[10.5px] font-bold text-stone-700">
                  <Route className="h-3 w-3 text-tam-bronze shrink-0" />
                  <span className="truncate">AKAP: {getSyncLabel(k)}</span>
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
                      <span
                        key={f}
                        className="inline-flex items-center gap-1 rounded-md bg-tam-gold-soft px-2 py-0.5 text-[10px] font-semibold text-tam-brown-800 border border-tam-gold/30"
                      >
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
        size="lg"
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
            <input
              required
              value={form.kodeSeri}
              onChange={(e) => {
                const next = e.target.value.toUpperCase();
                setForm((prev) => ({
                  ...prev,
                  kodeSeri: next,
                  namaSeri: prev.namaSeri === prev.kodeSeri ? next : prev.namaSeri,
                }));
              }}
              placeholder="SERI C"
              className="tam-input"
            />
          </div>
          <div>
            <label className="tam-label">Nama Seri *</label>
            <input
              required
              value={form.namaSeri}
              onChange={(e) => setForm({ ...form, namaSeri: e.target.value })}
              placeholder="SERI C"
              className="tam-input"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="tam-label">Kategori Kelas *</label>
            <input
              required
              value={form.kategoriKelas}
              onChange={(e) => setForm({ ...form, kategoriKelas: e.target.value })}
              placeholder="Executive Class"
              className="tam-input"
            />
          </div>
          <div>
            <label className="tam-label">Jumlah Seat *</label>
            <input
              required
              type="number"
              min={1}
              max={100}
              value={form.jumlahSeat}
              onChange={(e) => setForm({ ...form, jumlahSeat: Number(e.target.value) })}
              className="tam-input"
            />
          </div>
          <div>
            <label className="tam-label">Konfigurasi Seat *</label>
            <input
              required
              value={form.konfigurasiSeat}
              onChange={(e) => setForm({ ...form, konfigurasiSeat: e.target.value })}
              placeholder="2:2"
              className="tam-input"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="tam-label">Fasilitas (pisahkan dengan koma)</label>
            <input
              value={form.fasilitasText}
              onChange={(e) => setForm({ ...form, fasilitasText: e.target.value })}
              placeholder="AC, USB Charging, Entertainment"
              className="tam-input"
            />
          </div>
          <div>
            <label className="tam-label">Warna Badge</label>
            <input
              type="color"
              value={form.warnaBadge}
              onChange={(e) => setForm({ ...form, warnaBadge: e.target.value })}
              className="tam-input h-10 p-1"
            />
          </div>
          <div className="flex items-center gap-2 pt-5">
            <input
              id="kelasActive"
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              className="rounded border-tam-sand"
            />
            <label htmlFor="kelasActive" className="text-xs font-semibold text-tam-brown-900">
              Status Kelas Aktif (tampil di Sheet AKAP)
            </label>
          </div>
          <div className="sm:col-span-2">
            <label className="tam-label">Deskripsi</label>
            <textarea
              rows={2}
              value={form.deskripsi}
              onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
              className="tam-input"
            />
          </div>

          {/* Pengaturan Sinkronisasi Sheet Report Penumpang AKAP */}
          <div className="sm:col-span-2 rounded-xl border border-tam-gold/45 bg-tam-gold-soft/30 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-tam-brown-900 flex items-center gap-1.5">
                <Route className="h-3.5 w-3.5 text-tam-bronze" />
                Sinkronisasi Sheet Report Penumpang AKAP
              </div>
              <div className="flex items-center gap-3 text-[11px] font-semibold">
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    name="modeSeksi"
                    checked={form.modeSeksi === 'NEW'}
                    onChange={() => setForm({ ...form, modeSeksi: 'NEW' })}
                  />
                  Seksi Baru
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    name="modeSeksi"
                    checked={form.modeSeksi === 'MERGE'}
                    onChange={() =>
                      setForm({
                        ...form,
                        modeSeksi: 'MERGE',
                        gabungKeSeri: form.gabungKeSeri || parentSeriOptions[0] || '',
                      })
                    }
                  />
                  Gabung ke Seri Induk
                </label>
              </div>
            </div>

            {form.modeSeksi === 'MERGE' ? (
              <div>
                <label className="tam-label">Gabungkan ke Seksi Seri Induk</label>
                <select
                  value={form.gabungKeSeri}
                  onChange={(e) => setForm({ ...form, gabungKeSeri: e.target.value })}
                  className="tam-input bg-white"
                >
                  {parentSeriOptions.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
                <p className="text-[10.5px] text-stone-600 mt-1">
                  Contoh: <strong>SERI A1</strong> digabung ke <strong>SERI A</strong> sehingga armada keduanya muncul bersama di dropdown seksi tersebut.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="tam-label">Kota A</label>
                    <input
                      value={form.kotaA}
                      onChange={(e) => setForm({ ...form, kotaA: e.target.value.toUpperCase() })}
                      placeholder="PKU"
                      className="tam-input bg-white"
                    />
                  </div>
                  <div>
                    <label className="tam-label">Kota B</label>
                    <input
                      value={form.kotaB}
                      onChange={(e) => setForm({ ...form, kotaB: e.target.value.toUpperCase() })}
                      placeholder="SOLO"
                      className="tam-input bg-white"
                    />
                  </div>
                  <div>
                    <label className="tam-label">Jam A → B</label>
                    <input
                      value={form.jamBerangkat}
                      onChange={(e) => setForm({ ...form, jamBerangkat: e.target.value })}
                      placeholder="06.00"
                      className="tam-input bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="tam-label">Jam B → A</label>
                    <input
                      value={form.jamPulang}
                      onChange={(e) => setForm({ ...form, jamPulang: e.target.value })}
                      placeholder="06.00"
                      className="tam-input bg-white font-mono"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <label className="tam-label mb-0">6 Titik Pengecekan CCTV (Arah Kota A → Kota B)</label>
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const preset = AKAP_CHECKPOINT_PRESETS.find((p) => p.id === e.target.value);
                        if (preset) setForm({ ...form, checkpoints: [...preset.checkpoints] });
                        e.target.value = '';
                      }}
                      className="rounded border border-tam-sand bg-white px-2 py-0.5 text-[10px] font-semibold text-tam-brown-900"
                    >
                      <option value="">Terapkan Preset Titik...</option>
                      {AKAP_CHECKPOINT_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {form.checkpoints.map((cp, idx) => (
                      <input
                        key={idx}
                        value={cp}
                        onChange={(e) => {
                          const next = [...form.checkpoints];
                          next[idx] = e.target.value.toUpperCase();
                          setForm({ ...form, checkpoints: next });
                        }}
                        placeholder={`T${idx + 1}`}
                        className="tam-input bg-white text-center font-mono text-[11px] px-1"
                      />
                    ))}
                  </div>
                  <p className="text-[10px] text-stone-600 mt-1">
                    Arah pulang ({form.kotaB || 'Kota B'} → {form.kotaA || 'Kota A'}) otomatis membalik urutan ke-6 titik CCTV.
                  </p>
                </div>
              </div>
            )}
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
