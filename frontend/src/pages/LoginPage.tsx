import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, User, ShieldCheck, Bus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { getApiError } from '@/services/api';
import { Button } from '@/components/ui';
import { useToast } from '@/components/ui/ToastProvider';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Username/email dan password wajib diisi.');
      return;
    }
    setLoading(true);
    try {
      await login(username.trim(), password);
      toast.success('Selamat datang di Sistem Monitoring CCTV Armada PO TAM.');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(getApiError(err, 'Login gagal. Periksa kembali kredensial Anda.'));
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (u: string) => {
    setUsername(u);
    setPassword('Tam@2026!');
    setError('');
  };

  return (
    <div className="min-h-screen flex bg-tam-canvas">
      {/* Left Branded Panel */}
      <div className="hidden lg:flex lg:w-1/2 relative flex-col justify-between p-12 bg-gradient-to-br from-tam-brown-950 via-tam-brown-900 to-tam-brown-700 text-white overflow-hidden">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-tam-gold/10 blur-3xl" />
        <div className="absolute -left-24 bottom-12 h-80 w-80 rounded-full bg-tam-bronze/20 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-tam-gold to-tam-bronze text-tam-brown-950 font-extrabold text-sm shadow-lg border border-tam-gold-light/50">
            TAM
          </div>
          <div>
            <div className="text-lg font-extrabold tracking-tight">PT. TUNAS ANTARNUSA MUDA</div>
            <div className="text-xs text-tam-gold-light/85">Sistem Monitoring CCTV Armada AKDP & AKAP</div>
          </div>
        </div>

        <div className="relative z-10 space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-tam-gold/30 bg-white/5 px-3.5 py-1.5 text-xs text-tam-gold-light">
            <ShieldCheck className="h-4 w-4" />
            <span>Pengawasan Operasional Terintegrasi</span>
          </div>
          <h1 className="text-3xl xl:text-4xl font-extrabold leading-tight tracking-tight">
            Monitoring Penumpang, <br />
            <span className="text-tam-gold">CCTV & Kepatuhan</span> <br />
            Armada PO TAM
          </h1>
          <p className="text-sm text-stone-300 max-w-md leading-relaxed">
            Pastikan akurasi data loket, manifest, dan hasil pemantauan CCTV secara real-time. Kelola
            maintenance perangkat, rekap pelanggaran, bukti rekaman dengan tautan publik aman, dan
            laporan okupansi bulanan dalam satu platform.
          </p>
          <div className="grid grid-cols-3 gap-3 pt-2 max-w-md">
            <div className="rounded-xl bg-white/5 border border-white/10 p-3">
              <Bus className="h-5 w-5 text-tam-gold mb-1.5" />
              <div className="text-xs font-bold">AKDP & AKAP</div>
              <div className="text-[10px] text-stone-400">Terpisah rapi</div>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-3">
              <ShieldCheck className="h-5 w-5 text-tam-gold mb-1.5" />
              <div className="text-xs font-bold">Audit Trail</div>
              <div className="text-[10px] text-stone-400">Log lengkap</div>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-3">
              <Lock className="h-5 w-5 text-tam-gold mb-1.5" />
              <div className="text-xs font-bold">Public Share</div>
              <div className="text-[10px] text-stone-400">Token aman</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-stone-400">
          © {new Date().getFullYear()} PT. Tunas Antarnusa Muda (PO TAM). Hak cipta dilindungi.
        </div>
      </div>

      {/* Right Login Form */}
      <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden text-center space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-tam-brown-900 text-tam-gold font-extrabold text-sm shadow">
              TAM
            </div>
            <h2 className="text-lg font-extrabold text-tam-brown-900">PO TAM CCTV Monitoring</h2>
          </div>

          <div className="tam-card p-6 sm:p-8 space-y-5">
            <div>
              <h2 className="text-xl font-extrabold text-tam-brown-900">Masuk ke Panel Internal</h2>
              <p className="text-xs text-tam-muted mt-1">
                Masukkan akun operasional Anda untuk mengakses dashboard monitoring CCTV.
              </p>
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="tam-label">Username atau Email</label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-tam-muted" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Contoh: superadmin"
                    className="tam-input pl-9"
                    autoComplete="username"
                  />
                </div>
              </div>

              <div>
                <label className="tam-label">Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-tam-muted" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password"
                    className="tam-input pl-9 pr-10"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-tam-muted hover:text-tam-brown-800"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button type="submit" variant="primary" size="lg" loading={loading} className="w-full">
                Masuk ke Sistem
              </Button>
            </form>

            <div className="pt-4 border-t border-tam-sand">
              <div className="text-[11px] font-semibold text-tam-muted mb-2">
                Akun Simulasi (setelah seed database):
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {['superadmin', 'admin', 'operator', 'supervisor'].map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => quickFill(u)}
                    className="rounded-lg border border-tam-sand bg-tam-canvas px-2.5 py-1.5 text-[11px] font-semibold text-tam-brown-800 hover:border-tam-gold hover:bg-tam-gold-soft/50 transition text-left"
                  >
                    {u} <span className="text-tam-muted font-normal">/ Tam@2026!</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
