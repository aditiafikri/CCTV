import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { TamLogo } from '@/components/common/Badges';

export const PublicLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="min-h-screen bg-tam-canvas flex flex-col">
    <header className="bg-tam-brown-900 text-white border-b border-tam-gold/30 shadow-md">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <TamLogo light />
        <div className="inline-flex items-center gap-1.5 rounded-full border border-tam-gold/40 bg-tam-brown-800 px-3 py-1 text-[11px] font-semibold text-tam-gold-light">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Halaman Bukti Resmi</span>
        </div>
      </div>
    </header>
    <main className="flex-1 mx-auto w-full max-w-5xl px-4 sm:px-6 py-8">{children}</main>
    <footer className="border-t border-tam-sand bg-white py-4 text-center text-[11px] text-tam-muted">
      © {new Date().getFullYear()} PT. Tunas Antarnusa Muda (PO TAM) — Portal Tautan Bukti Monitoring CCTV Terverifikasi.
    </footer>
  </div>
);
