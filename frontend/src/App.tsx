import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { DashboardLayout } from '@/layouts/DashboardLayout';

// Lazy-loaded route pages for faster initial load & clean code-splitting
const LoginPage = lazy(() => import('@/pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const DashboardPage = lazy(() => import('@/modules/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ArmadaPage = lazy(() => import('@/modules/armada/ArmadaPage').then((m) => ({ default: m.ArmadaPage })));
const ReportPenumpangPage = lazy(() => import('@/modules/report-penumpang/ReportPenumpangPage').then((m) => ({ default: m.ReportPenumpangPage })));
const MaintenanceCctvPage = lazy(() => import('@/modules/maintenance-cctv/MaintenanceCctvPage').then((m) => ({ default: m.MaintenanceCctvPage })));
const PelanggaranPage = lazy(() => import('@/modules/pelanggaran/PelanggaranPage').then((m) => ({ default: m.PelanggaranPage })));
const BuktiCctvPage = lazy(() => import('@/modules/bukti-cctv/BuktiCctvPage').then((m) => ({ default: m.BuktiCctvPage })));
const PublicBuktiPage = lazy(() => import('@/modules/bukti-cctv/PublicBuktiPage').then((m) => ({ default: m.PublicBuktiPage })));
const PublicOkupansiPage = lazy(() => import('@/modules/okupansi/PublicOkupansiPage').then((m) => ({ default: m.PublicOkupansiPage })));
const OkupansiPage = lazy(() => import('@/modules/okupansi/OkupansiPage').then((m) => ({ default: m.OkupansiPage })));
const UsersPage = lazy(() => import('@/modules/users/UsersPage').then((m) => ({ default: m.UsersPage })));
const ActivityLogsPage = lazy(() => import('@/modules/activity-logs/ActivityLogsPage').then((m) => ({ default: m.ActivityLogsPage })));
const SettingsPage = lazy(() => import('@/modules/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));

const PageLoader: React.FC = () => (
  <div className="flex flex-col items-center justify-center min-h-[240px] gap-3 text-tam-brown-800">
    <div className="h-8 w-8 rounded-full border-2 border-tam-gold/30 border-t-tam-gold animate-spin" />
    <span className="text-xs font-semibold text-tam-muted">Memuat panel...</span>
  </div>
);

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-tam-canvas text-tam-brown-900">
        <div className="h-9 w-9 rounded-full border-2 border-tam-gold/30 border-t-tam-gold animate-spin" />
        <div className="font-bold text-sm">Memuat Sistem Monitoring CCTV PO TAM...</div>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

export const App: React.FC = () => (
  <ToastProvider>
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-tam-canvas"><PageLoader /></div>}>
          <Routes>
            {/* Halaman Publik Bukti CCTV & Laporan Okupansi — TANPA login, terpisah penuh */}
            <Route path="/bukti/:token" element={<PublicBuktiPage />} />
            <Route path="/laporan/okupansi/:token" element={<PublicOkupansiPage />} />

            {/* Login Internal */}
            <Route path="/login" element={<LoginPage />} />

            {/* Panel Internal */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="/dashboard" replace />} />
              <Route path="dashboard" element={<Suspense fallback={<PageLoader />}><DashboardPage /></Suspense>} />
              <Route path="armada" element={<Suspense fallback={<PageLoader />}><ArmadaPage /></Suspense>} />
              <Route path="katalog-kelas" element={<Navigate to="/armada?tab=KATALOG" replace />} />
              <Route path="report-penumpang" element={<Suspense fallback={<PageLoader />}><ReportPenumpangPage /></Suspense>} />
              <Route path="maintenance-cctv" element={<Suspense fallback={<PageLoader />}><MaintenanceCctvPage /></Suspense>} />
              <Route path="pelanggaran" element={<Suspense fallback={<PageLoader />}><PelanggaranPage /></Suspense>} />
              <Route path="bukti-cctv" element={<Suspense fallback={<PageLoader />}><BuktiCctvPage /></Suspense>} />
              <Route path="okupansi" element={<Suspense fallback={<PageLoader />}><OkupansiPage /></Suspense>} />
              <Route path="users" element={<Suspense fallback={<PageLoader />}><UsersPage /></Suspense>} />
              <Route path="activity-logs" element={<Suspense fallback={<PageLoader />}><ActivityLogsPage /></Suspense>} />
              <Route path="settings" element={<Suspense fallback={<PageLoader />}><SettingsPage /></Suspense>} />
            </Route>

            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  </ToastProvider>
);

export default App;
