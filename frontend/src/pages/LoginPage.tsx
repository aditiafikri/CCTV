import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, User } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { getApiError } from '@/services/api';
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
      setError('Username/email dan kata sandi wajib diisi.');
      return;
    }
    setLoading(true);
    try {
      await login(username.trim(), password);
      toast.success('Selamat datang di Sistem Monitoring CCTV Armada PO TAM.');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(getApiError(err, 'Username atau kata sandi salah.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 bg-tam-canvas tam-dot-bg relative overflow-hidden">
      {/* Subtle decorative radial glows */}
      <div className="pointer-events-none absolute -top-32 -left-24 h-80 w-80 rounded-full bg-sky-400/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-24 h-96 w-96 rounded-full bg-blue-600/10 blur-3xl" />

      {/* Faint background watermark logo */}
      <img
        src="/tam-logo.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none select-none fixed -bottom-16 -right-12 h-72 w-72 object-contain opacity-[0.04]"
      />

      <div className="relative z-10 w-full max-w-[400px] space-y-4">
        <div className="rounded-3xl bg-white shadow-elevated border border-tam-sand/80 overflow-hidden tam-modal-enter">
          {/* Branded Command Navy + Sapphire Header */}
          <div className="relative bg-gradient-to-br from-[#0B192C] via-[#153564] to-[#1D4ED8] px-6 py-7 text-center text-white overflow-hidden">
            <img
              src="/tam-logo.png"
              alt=""
              aria-hidden="true"
              className="pointer-events-none select-none absolute -top-6 -right-8 h-36 w-36 object-contain opacity-[0.12] brightness-0 invert"
            />
            <div className="pointer-events-none absolute -bottom-10 -left-10 h-32 w-32 rounded-full bg-sky-400/20 blur-2xl" />

            <div className="relative space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white p-2 shadow-lg ring-4 ring-white/15 overflow-hidden">
                <img src="/tam-logo.png" alt="Logo PO TAM" className="h-full w-full object-contain" />
              </div>

              <div className="space-y-1">
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight leading-snug">
                  PT Tunas Antarnusa Muda (TAM)
                </h1>
                <p className="text-xs text-sky-100/90 font-medium">
                  Sistem Monitoring CCTV Armada
                </p>
              </div>

              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[10px] font-semibold text-sky-100 backdrop-blur-sm">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                </span>
                <span>Monitoring Operasional AKDP &amp; AKAP</span>
              </div>
            </div>
          </div>

          {/* Login Form Body */}
          <form onSubmit={handleSubmit} className="p-6 sm:p-7 space-y-4">
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
                {error}
              </div>
            )}

            <div>
              <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Username
              </label>
              <div className="relative">
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan username atau email"
                  className="tam-input pl-10 py-2.5"
                  autoComplete="username"
                  autoFocus
                />
              </div>
            </div>

            <div>
              <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="tam-input pl-10 pr-10 py-2.5"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  aria-label={showPass ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-tam-brown-900 hover:bg-slate-100 transition"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0D1E36] via-[#153564] to-[#1D4ED8] hover:from-[#0B192C] hover:to-[#1E40AF] py-2.5 px-4 text-sm font-bold text-white shadow-md hover:shadow-lg transition-all active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            >
              {loading && (
                <span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
              )}
              <span>{loading ? 'Memproses...' : 'Masuk'}</span>
            </button>
          </form>
        </div>

        <p className="text-center text-[11px] font-medium text-slate-500">
          © {new Date().getFullYear()} PT Tunas Antarnusa Muda (TAM) • Akurat, Real-Time, Profesional
        </p>
      </div>
    </div>
  );
};
