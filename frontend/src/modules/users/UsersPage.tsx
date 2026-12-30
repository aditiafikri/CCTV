import React, { useEffect, useState } from 'react';
import { Users, Plus, Pencil, ShieldCheck, Trash2 } from 'lucide-react';
import { api, getApiError } from '@/services/api';
import { Button, Card, Modal, Badge, ConfirmDialog } from '@/components/ui';
import { useToast } from '@/components/ui/ToastProvider';
import { formatDateTime } from '@/utils/format';

interface UserRow {
  id: number;
  username: string;
  email: string;
  fullName: string;
  phone?: string | null;
  jabatan?: string | null;
  isActive: boolean;
  lastLoginAt?: string | null;
  roleId: number;
  role: { id: number; code: string; name: string };
}

interface RoleRow {
  id: number;
  code: string;
  name: string;
  description?: string | null;
  permissionIds: number[];
}

interface PermissionRow {
  id: number;
  code: string;
  name: string;
  module: string;
}

export const UsersPage: React.FC = () => {
  const toast = useToast();
  const [tab, setTab] = useState<'users' | 'roles'>('users');
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [permissions, setPermissions] = useState<PermissionRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);

  const [form, setForm] = useState({
    username: '',
    email: '',
    fullName: '',
    password: '',
    phone: '',
    jabatan: '',
    roleId: '',
    isActive: true,
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [uRes, rRes] = await Promise.all([
        api.get<{ data: UserRow[] }>('/users'),
        api.get<{ roles: RoleRow[]; permissions: PermissionRow[] }>('/users/roles'),
      ]);
      setUsers(uRes.data.data);
      setRoles(rRes.data.roles);
      setPermissions(rRes.data.permissions);
      if (!selectedRoleId && rRes.data.roles.length > 0) {
        const nonSuper = rRes.data.roles.find((r) => r.code !== 'SUPER_ADMIN') || rRes.data.roles[0];
        setSelectedRoleId(nonSuper.id);
      }
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({
      username: '',
      email: '',
      fullName: '',
      password: '',
      phone: '',
      jabatan: '',
      roleId: roles[0] ? String(roles[0].id) : '',
      isActive: true,
    });
    setFormOpen(true);
  };

  const openEdit = (u: UserRow) => {
    setEditing(u);
    setForm({
      username: u.username,
      email: u.email,
      fullName: u.fullName,
      password: '',
      phone: u.phone || '',
      jabatan: u.jabatan || '',
      roleId: String(u.roleId),
      isActive: u.isActive,
    });
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form, roleId: Number(form.roleId) };
      if (editing) {
        await api.put(`/users/${editing.id}`, payload);
        toast.success('Data pengguna diperbarui.');
      } else {
        await api.post('/users', payload);
        toast.success('Pengguna baru ditambahkan.');
      }
      setFormOpen(false);
      loadAll();
    } catch (err) {
      toast.error(getApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/users/${deleteTarget.id}`);
      toast.success(`Pengguna ${deleteTarget.username} dinonaktifkan.`);
      setDeleteTarget(null);
      loadAll();
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  const activeRole = roles.find((r) => r.id === selectedRoleId);

  const togglePermission = (permId: number) => {
    if (!activeRole || activeRole.code === 'SUPER_ADMIN') return;
    setRoles((prev) =>
      prev.map((r) => {
        if (r.id !== activeRole.id) return r;
        const set = new Set(r.permissionIds);
        if (set.has(permId)) set.delete(permId);
        else set.add(permId);
        return { ...r, permissionIds: Array.from(set) };
      })
    );
  };

  const savePermissions = async () => {
    if (!activeRole) return;
    try {
      await api.put(`/users/roles/${activeRole.id}/permissions`, { permissionIds: activeRole.permissionIds });
      toast.success(`Hak akses role ${activeRole.name} berhasil disimpan.`);
    } catch (err) {
      toast.error(getApiError(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-tam-brown-900">Manajemen Pengguna & Hak Akses</h2>
          <p className="text-xs text-tam-muted">Kelola akun operasional dan konfigurasi permission RBAC per role.</p>
        </div>
        {tab === 'users' && (
          <Button variant="gold" size="sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" /> Tambah Pengguna
          </Button>
        )}
      </div>

      <div className="flex gap-2 border-b border-tam-sand">
        <button onClick={() => setTab('users')} className={`px-4 py-2.5 text-xs font-bold border-b-2 transition ${tab === 'users' ? 'border-tam-gold text-tam-brown-900 bg-tam-gold-soft/40 rounded-t-lg' : 'border-transparent text-tam-muted'}`}>
          <Users className="inline h-3.5 w-3.5 mr-1.5" /> Daftar Pengguna ({users.length})
        </button>
        <button onClick={() => setTab('roles')} className={`px-4 py-2.5 text-xs font-bold border-b-2 transition ${tab === 'roles' ? 'border-tam-gold text-tam-brown-900 bg-tam-gold-soft/40 rounded-t-lg' : 'border-transparent text-tam-muted'}`}>
          <ShieldCheck className="inline h-3.5 w-3.5 mr-1.5" /> Matriks Hak Akses (Role)
        </button>
      </div>

      {tab === 'users' ? (
        <Card className="p-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-tam-canvas text-tam-brown-800">
              <tr>
                <th className="px-3 py-2 text-left">Pengguna</th>
                <th className="px-3 py-2 text-left">Email</th>
                <th className="px-3 py-2 text-left">Role</th>
                <th className="px-3 py-2 text-left">Status</th>
                <th className="px-3 py-2 text-left">Login Terakhir</th>
                <th className="px-3 py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-tam-sand/70">
              {loading ? (
                <tr><td colSpan={6} className="py-6 text-center text-tam-muted">Memuat...</td></tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-3 py-2.5">
                      <div className="font-bold text-tam-brown-900">{u.fullName}</div>
                      <div className="text-[11px] text-tam-muted">@{u.username} {u.jabatan ? `• ${u.jabatan}` : ''}</div>
                    </td>
                    <td className="px-3 py-2.5">{u.email}</td>
                    <td className="px-3 py-2.5"><Badge variant="brown">{u.role.name}</Badge></td>
                    <td className="px-3 py-2.5"><Badge variant={u.isActive ? 'success' : 'neutral'}>{u.isActive ? 'Aktif' : 'Nonaktif'}</Badge></td>
                    <td className="px-3 py-2.5 text-tam-muted">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Belum pernah'}</td>
                    <td className="px-3 py-2.5 text-right">
                      <Button variant="ghost" size="icon" onClick={() => openEdit(u)}><Pencil className="h-3.5 w-3.5 text-tam-bronze" /></Button>
                      <Button variant="ghost" size="icon" onClick={() => setDeleteTarget(u)}><Trash2 className="h-3.5 w-3.5 text-red-600" /></Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>
      ) : (
        <Card className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {roles.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setSelectedRoleId(r.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                    selectedRoleId === r.id ? 'bg-tam-brown-800 text-tam-gold-light border-tam-brown-800' : 'bg-white border-tam-sand text-tam-brown-800'
                  }`}
                >
                  {r.name}
                </button>
              ))}
            </div>
            {activeRole && activeRole.code !== 'SUPER_ADMIN' && (
              <Button variant="gold" size="sm" onClick={savePermissions}>Simpan Hak Akses</Button>
            )}
          </div>
          {activeRole && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              {permissions.map((p) => {
                const checked = activeRole.code === 'SUPER_ADMIN' || activeRole.permissionIds.includes(p.id);
                return (
                  <label key={p.id} className="flex items-start gap-2 rounded-lg border border-tam-sand p-2.5 bg-tam-canvas/50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={activeRole.code === 'SUPER_ADMIN'}
                      onChange={() => togglePermission(p.id)}
                      className="mt-0.5"
                    />
                    <div>
                      <div className="font-semibold text-tam-brown-900">{p.name}</div>
                      <div className="text-[10px] font-mono text-tam-muted">{p.code}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </Card>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Pengguna @${editing.username}` : 'Tambah Pengguna Baru'}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setFormOpen(false)}>Batal</Button>
            <Button variant="primary" onClick={handleSubmit} loading={saving}>Simpan</Button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="tam-label">Username *</label>
            <input required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Email *</label>
            <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="tam-input" />
          </div>
          <div className="sm:col-span-2">
            <label className="tam-label">Nama Lengkap *</label>
            <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Role *</label>
            <select required value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })} className="tam-input">
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>
          <div>
            <label className="tam-label">{editing ? 'Password Baru (opsional)' : 'Password *'}</label>
            <input required={!editing} type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Min. 8 karakter" className="tam-input" />
          </div>
          <div>
            <label className="tam-label">Jabatan</label>
            <input value={form.jabatan} onChange={(e) => setForm({ ...form, jabatan: e.target.value })} className="tam-input" />
          </div>
          <div>
            <label className="tam-label">No. HP</label>
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="tam-input" />
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-tam-brown-900 sm:col-span-2">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
            Akun Aktif
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Nonaktifkan Pengguna"
        description={`Yakin ingin menonaktifkan akun @${deleteTarget?.username}?`}
        confirmLabel="Nonaktifkan"
      />
    </div>
  );
};
