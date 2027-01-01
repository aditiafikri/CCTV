import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Bus,
  ClipboardCheck,
  Wrench,
  ShieldAlert,
  Video,
  BarChart3,
  Users,
  History,
  Settings,
  Menu,
  X,
  Search,
  Bell,
  LogOut,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  UserCircle2,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/services/api';
import { NotificationItem } from '@/types';
import { TamLogo } from '@/components/common/Badges';
import { GlobalSearchModal } from '@/components/common/DataTable';
import { cn, formatDateTime } from '@/utils/format';

interface NavItem {
  to: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  permission?: string;
  badgeKey?: 'report' | 'maintenance' | 'pelanggaran';
  badgeTone?: 'gold' | 'amber' | 'red';
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'utama',
    label: 'Utama',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, permission: 'dashboard.view' },
    ],
  },
  {
    id: 'operasional',
    label: 'Operasional',
    items: [
      { to: '/armada', label: 'Data Armada', icon: Bus, permission: 'armada.view' },
      {
        to: '/report-penumpang',
        label: 'Report Penumpang',
        icon: ClipboardCheck,
        permission: 'report.view',
        badgeKey: 'report',
        badgeTone: 'gold',
      },
      {
        to: '/maintenance-cctv',
        label: 'Maintenance CCTV',
        icon: Wrench,
        permission: 'maintenance.view',
        badgeKey: 'maintenance',
        badgeTone: 'amber',
      },
      {
        to: '/pelanggaran',
        label: 'Rekap Pelanggaran',
        icon: ShieldAlert,
        permission: 'pelanggaran.view',
        badgeKey: 'pelanggaran',
        badgeTone: 'red',
      },
    ],
  },
  {
    id: 'dokumentasi',
    label: 'Dokumentasi & Laporan',
    items: [
      { to: '/bukti-cctv', label: 'Bukti CCTV', icon: Video, permission: 'bukti.view' },
      { to: '/okupansi', label: 'Laporan Okupansi', icon: BarChart3, permission: 'okupansi.view' },
    ],
  },
  {
    id: 'administrasi',
    label: 'Administrasi',
    items: [
      { to: '/users', label: 'Manajemen Pengguna', icon: Users, permission: 'users.manage' },
      { to: '/activity-logs', label: 'Log Aktivitas', icon: History, permission: 'logs.view' },
      { to: '/settings', label: 'Pengaturan Sistem', icon: Settings, permission: 'settings.manage' },
    ],
  },
];

const SIDEBAR_STORAGE_KEY = 'tam_sidebar_collapsed';

interface SidebarCounts {
  reportBelumMonitor: number;
  cctvBermasalah: number;
  pelanggaranAktif: number;
}

interface HoveredNavTooltip {
  label: string;
  badge?: number;
  top: number;
  left: number;
}

function getIndoDateLabel(): string {
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(new Date());
}

const BADGE_STYLE: Record<'gold' | 'amber' | 'red', string> = {
  gold: 'bg-tam-gold text-white',
  amber: 'bg-amber-400 text-amber-950',
  red: 'bg-red-500 text-white',
};

export const DashboardLayout: React.FC = () => {
  const { user, logout, hasPermission } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [sidebarCounts, setSidebarCounts] = useState<SidebarCounts>({
    reportBelumMonitor: 0,
    cctvBermasalah: 0,
    pelanggaranAktif: 0,
  });
  const [todayLabel, setTodayLabel] = useState<string>(() => getIndoDateLabel());
  const [hoveredNav, setHoveredNav] = useState<HoveredNavTooltip | null>(null);

  const notifRef = useRef<HTMLDivElement>(null);
  const notifButtonRef = useRef<HTMLButtonElement>(null);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      setHoveredNav(null);
      return next;
    });
  };

  const loadNotifications = useCallback(async () => {
    try {
      const res = await api.get<{ data: NotificationItem[]; unreadCount: number }>('/notifications');
      setNotifications(res.data.data);
      setUnreadCount(res.data.unreadCount);
    } catch {
      // ignore
    }
  }, []);

  const loadSidebarCounts = useCallback(async () => {
    if (!hasPermission('dashboard.view')) return;
    try {
      const res = await api.get<{
        statistikReport?: { belumDimonitoring?: number };
        statistikMaintenance?: { cctvBermasalah?: number };
        statistikPelanggaran?: { belumSelesai?: number; dalamProses?: number };
      }>('/dashboard/summary', { params: { tahun: new Date().getFullYear() } });
      setSidebarCounts({
        reportBelumMonitor: res.data.statistikReport?.belumDimonitoring ?? 0,
        cctvBermasalah: res.data.statistikMaintenance?.cctvBermasalah ?? 0,
        pelanggaranAktif:
          (res.data.statistikPelanggaran?.belumSelesai ?? 0) +
          (res.data.statistikPelanggaran?.dalamProses ?? 0),
      });
    } catch {
      // ignore silently if user lacks permission or backend busy
    }
  }, [hasPermission]);

  // Refresh data & date label every 60s (no 1-second full-layout re-renders!)
  useEffect(() => {
    loadNotifications();
    loadSidebarCounts();
    const timer = setInterval(() => {
      loadNotifications();
      loadSidebarCounts();
      setTodayLabel(getIndoDateLabel());
    }, 60000);
    return () => clearInterval(timer);
  }, [loadNotifications, loadSidebarCounts]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Close notification popover on outside click (exclude bell button so toggle stays accurate)
  useEffect(() => {
    if (!notifOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notifRef.current?.contains(target)) return;
      if (notifButtonRef.current?.contains(target)) return;
      setNotifOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [notifOpen]);

  const handleMarkRead = async (n: NotificationItem) => {
    try {
      if (!n.isRead) {
        await api.post(`/notifications/${n.id}/read`);
        loadNotifications();
      }
    } catch {
      // ignore
    }
    setNotifOpen(false);
    if (n.linkPath) navigate(n.linkPath);
  };

  const handleMarkAllRead = async () => {
    try {
      await api.post('/notifications/read-all');
      loadNotifications();
    } catch {
      // ignore
    }
  };

  const getBadgeCount = (key?: NavItem['badgeKey']): number => {
    if (key === 'report') return sidebarCounts.reportBelumMonitor;
    if (key === 'maintenance') return sidebarCounts.cctvBermasalah;
    if (key === 'pelanggaran') return sidebarCounts.pelanggaranAktif;
    return 0;
  };

  const visibleGroups = useMemo(
    () =>
      NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => !item.permission || hasPermission(item.permission)),
      })).filter((group) => group.items.length > 0),
    [hasPermission]
  );

  const userInitials = useMemo(
    () =>
      (user?.fullName || 'U')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0])
        .join('')
        .toUpperCase(),
    [user?.fullName]
  );

  // Build pure uninterrupted running-text content
  const tickerSegments = useMemo(() => {
    const items: React.ReactNode[] = [
      <span key="sys" className="inline-flex items-center gap-2 font-extrabold tracking-wide text-tam-brown-900">
        <ShieldCheck className="h-4 w-4 text-tam-bronze shrink-0" />
        SISTEM MONITORING CCTV ARMADA PO TAM — PT. TUNAS ANTARNUSA MUDA (AKDP &amp; AKAP)
      </span>,
      <span key="user" className="inline-flex items-center gap-1.5 text-slate-700">
        <UserCircle2 className="h-4 w-4 text-tam-gold-dark shrink-0" />
        Selamat Datang,{' '}
        <strong className="text-tam-brown-900">{user?.fullName || '-'}</strong>
        <span className="rounded-md bg-tam-gold-soft border border-sky-200 px-1.5 py-0.5 text-[10px] font-bold text-tam-bronze-dark leading-none">
          {user?.roleName || '-'}
        </span>
      </span>,
      <span key="db" className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-700 leading-none">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
        Sistem Aktif &amp; Real-Time
      </span>,
      <span key="date" className="text-slate-600 font-medium">
        {todayLabel}
      </span>,
    ];

    if (unreadCount > 0) {
      items.push(
        <span key="notif" className="inline-flex items-center gap-1.5 text-amber-700 font-semibold">
          <Bell className="h-3.5 w-3.5 text-amber-500 shrink-0" />
          {unreadCount} Notifikasi aktif menunggu perhatian
        </span>
      );
    }
    if (sidebarCounts.cctvBermasalah > 0) {
      items.push(
        <span key="maint" className="inline-flex items-center gap-1.5 text-amber-700 font-semibold">
          <Wrench className="h-3.5 w-3.5 text-amber-600 shrink-0" />
          {sidebarCounts.cctvBermasalah} Unit CCTV dalam antrean maintenance
        </span>
      );
    }
    if (sidebarCounts.pelanggaranAktif > 0) {
      items.push(
        <span key="plg" className="inline-flex items-center gap-1.5 text-rose-700 font-semibold">
          <ShieldAlert className="h-3.5 w-3.5 text-rose-600 shrink-0" />
          {sidebarCounts.pelanggaranAktif} Kasus pelanggaran masih dalam penanganan
        </span>
      );
    }

    items.push(
      <span key="tip" className="text-slate-500">
        Perubahan sheet Report Penumpang tersimpan otomatis (
        <kbd className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[10px] font-mono font-bold text-tam-brown-900">
          Ctrl+S
        </kbd>{' '}
        untuk simpan instan)
      </span>
    );
    return items;
  }, [user?.fullName, user?.roleName, todayLabel, unreadCount, sidebarCounts]);

  const renderTickerContent = (prefix: string) => (
    <div className="flex items-center gap-8 pr-12 text-xs whitespace-nowrap">
      {tickerSegments.map((seg, idx) => (
        <React.Fragment key={`${prefix}-${idx}`}>
          {seg}
          <span className="text-sky-400/70 font-bold" aria-hidden="true">•</span>
        </React.Fragment>
      ))}
    </div>
  );

  const renderSidebarContent = (isMobile = false) => {
    const isCollapsed = collapsed && !isMobile;
    return (
      <div className="relative flex h-full flex-col bg-gradient-to-b from-tam-brown-900 via-tam-brown-900 to-tam-brown-950 text-stone-100 select-none">
        {/* Subtle decorative gold top glow */}
        <div className="pointer-events-none absolute -top-12 -left-12 h-36 w-36 rounded-full bg-tam-gold/10 blur-3xl" />

        {/* Logo Header */}
        <div className="relative flex h-16 shrink-0 items-center justify-between px-4 border-b border-white/10">
          <div className={cn('min-w-0', isCollapsed && 'mx-auto')}>
            <TamLogo compact={isCollapsed} light />
          </div>
          {isMobile && (
            <button
              onClick={() => setMobileOpen(false)}
              className="text-stone-300 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition"
              aria-label="Tutup menu"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Interactive Quick Search + Notification Bell inside Sidebar */}
        <div className={cn('px-3 pt-3 pb-1 shrink-0', isCollapsed ? 'px-2.5 flex flex-col gap-1.5' : 'flex items-center gap-1.5')}>
          <button
            type="button"
            onClick={() => {
              setSearchOpen(true);
              if (isMobile) setMobileOpen(false);
            }}
            onMouseEnter={(e) => {
              if (!isCollapsed) return;
              const r = e.currentTarget.getBoundingClientRect();
              setHoveredNav({ label: 'Pencarian Global (Ctrl+K)', top: r.top + r.height / 2, left: r.right + 12 });
            }}
            onMouseLeave={() => isCollapsed && setHoveredNav(null)}
            className={cn(
              'flex flex-1 min-w-0 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] text-stone-300 hover:border-tam-gold/40 hover:bg-white/[0.09] hover:text-white transition-all active:scale-[0.98]',
              isCollapsed ? 'justify-center h-9 px-0' : 'px-2.5 py-2 text-xs'
            )}
          >
            <Search className="h-3.5 w-3.5 text-tam-gold-light shrink-0" />
            {!isCollapsed && (
              <>
                <span className="flex-1 text-left truncate text-[11px]">Cari cepat...</span>
                <kbd className="rounded bg-black/25 border border-white/10 px-1 py-0.5 text-[9px] font-mono text-tam-gold-light/90">
                  Ctrl+K
                </kbd>
              </>
            )}
          </button>

          <button
            ref={notifButtonRef}
            type="button"
            onClick={() => setNotifOpen((o) => !o)}
            onMouseEnter={(e) => {
              if (!isCollapsed) return;
              const r = e.currentTarget.getBoundingClientRect();
              setHoveredNav({
                label: 'Notifikasi Sistem',
                badge: unreadCount > 0 ? unreadCount : undefined,
                top: r.top + r.height / 2,
                left: r.right + 12,
              });
            }}
            onMouseLeave={() => isCollapsed && setHoveredNav(null)}
            aria-label="Notifikasi"
            title={isCollapsed ? undefined : 'Notifikasi'}
            className={cn(
              'relative flex shrink-0 items-center justify-center rounded-xl border transition-all active:scale-[0.96]',
              isCollapsed ? 'h-9 w-full' : 'h-[34px] w-[34px]',
              notifOpen
                ? 'border-tam-gold bg-tam-gold text-white'
                : 'border-white/10 bg-white/[0.04] text-stone-200 hover:border-tam-gold/40 hover:bg-white/[0.1] hover:text-tam-gold-light'
            )}
          >
            <Bell className="h-3.5 w-3.5" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white shadow-sm ring-2 ring-tam-brown-900">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav className="tam-sidebar-scroll flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-3 space-y-4">
          {visibleGroups.map((group, gIdx) => (
            <div key={group.id} className="space-y-1">
              {isCollapsed ? (
                gIdx > 0 && <div className="mx-2 my-2 border-t border-white/10" />
              ) : (
                <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-tam-gold-light/60">
                  {group.label}
                </div>
              )}

              {group.items.map((item) => {
                const Icon = item.icon;
                const badgeCount = getBadgeCount(item.badgeKey);
                const badgeTone = item.badgeTone || 'gold';

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => isMobile && setMobileOpen(false)}
                    onMouseEnter={(e) => {
                      if (!isCollapsed) return;
                      const r = e.currentTarget.getBoundingClientRect();
                      setHoveredNav({
                        label: item.label,
                        badge: badgeCount > 0 ? badgeCount : undefined,
                        top: r.top + r.height / 2,
                        left: r.right + 12,
                      });
                    }}
                    onMouseLeave={() => isCollapsed && setHoveredNav(null)}
                    className={({ isActive }) =>
                      cn(
                        'group relative flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-xs font-medium transition-all duration-150',
                        isCollapsed && 'justify-center px-1.5',
                        isActive
                          ? 'bg-gradient-to-r from-tam-gold/25 via-tam-bronze/15 to-transparent text-tam-gold-light border border-tam-gold/30 shadow-sm'
                          : 'text-stone-300/90 hover:bg-white/[0.07] hover:text-white border border-transparent'
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          className={cn(
                            'absolute -left-2.5 top-1/2 -translate-y-1/2 w-1 rounded-r-full transition-all duration-200',
                            isActive
                              ? 'h-6 bg-sky-400 shadow-[0_0_8px_rgba(14,165,233,0.85)]'
                              : 'h-0 bg-sky-400/60 group-hover:h-3'
                          )}
                        />

                        <span
                          className={cn(
                            'relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-all duration-150 group-hover:scale-105',
                            isActive
                              ? 'bg-sky-500 text-white shadow-sm'
                              : 'bg-white/[0.06] text-slate-300 group-hover:bg-white/[0.12] group-hover:text-sky-200'
                          )}
                        >
                          <Icon className="h-4 w-4" />
                          {isCollapsed && badgeCount > 0 && (
                            <span
                              className={cn(
                                'absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-tam-brown-900',
                                badgeTone === 'red'
                                  ? 'bg-red-500'
                                  : badgeTone === 'amber'
                                  ? 'bg-amber-400'
                                  : 'bg-tam-gold'
                              )}
                            />
                          )}
                        </span>

                        {!isCollapsed && (
                          <>
                            <span className="flex-1 truncate transition-transform duration-150 group-hover:translate-x-0.5">
                              {item.label}
                            </span>
                            {badgeCount > 0 && (
                              <span
                                className={cn(
                                  'shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none tabular-nums shadow-sm',
                                  BADGE_STYLE[badgeTone]
                                )}
                              >
                                {badgeCount > 99 ? '99+' : badgeCount}
                              </span>
                            )}
                          </>
                        )}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom User Profile Card & Logout */}
        <div className="shrink-0 border-t border-white/10 bg-black/15 p-3 space-y-2.5">
          <div
            className={cn(
              'flex items-center gap-2.5 rounded-xl bg-white/[0.05] border border-white/[0.08] p-2',
              isCollapsed && 'justify-center p-1.5'
            )}
            onMouseEnter={(e) => {
              if (!isCollapsed) return;
              const r = e.currentTarget.getBoundingClientRect();
              setHoveredNav({
                label: `${user?.fullName || 'Pengguna'} · ${user?.roleName || ''}`,
                top: r.top + r.height / 2,
                left: r.right + 12,
              });
            }}
            onMouseLeave={() => isCollapsed && setHoveredNav(null)}
          >
            <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sky-500 to-blue-600 text-white text-xs font-extrabold shadow-sm">
              {userInitials}
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-tam-brown-950" />
            </div>
            {!isCollapsed && (
              <div className="min-w-0 flex-1 leading-tight">
                <div className="text-xs font-bold text-white truncate">{user?.fullName}</div>
                <div className="text-[10px] font-medium text-tam-gold-light/80 truncate">{user?.roleName}</div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={async () => {
              await logout();
              navigate('/login');
            }}
            onMouseEnter={(e) => {
              if (!isCollapsed) return;
              const r = e.currentTarget.getBoundingClientRect();
              setHoveredNav({ label: 'Keluar dari Sistem', top: r.top + r.height / 2, left: r.right + 12 });
            }}
            onMouseLeave={() => isCollapsed && setHoveredNav(null)}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-400/25 bg-white/[0.06] py-2 text-xs font-semibold text-sky-100 hover:bg-sky-500 hover:text-white hover:border-sky-500 transition-all active:scale-[0.98]"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            {!isCollapsed && <span>Keluar</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-screen overflow-hidden bg-tam-canvas">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'relative hidden lg:block shrink-0 transition-all duration-200 border-r border-tam-brown-800 shadow-lg z-30',
          collapsed ? 'w-[74px]' : 'w-64'
        )}
      >
        {renderSidebarContent(false)}

        {/* Floating Edge Collapse Toggle */}
        <button
          type="button"
          onClick={toggleCollapsed}
          title={collapsed ? 'Perluas sidebar' : 'Perkecil sidebar'}
          aria-label={collapsed ? 'Perluas sidebar' : 'Perkecil sidebar'}
          className="no-print absolute -right-3 top-2.5 z-40 flex h-6 w-6 items-center justify-center rounded-full border border-sky-400/50 bg-tam-brown-900 text-sky-200 shadow-md hover:bg-sky-500 hover:text-white hover:scale-110 transition-all"
        >
          {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
        </button>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen &&
        createPortal(
          <div className="fixed inset-0 z-[80] flex lg:hidden">
            <div
              className="tam-backdrop-enter fixed inset-0 bg-tam-brown-950/60 backdrop-blur-[1px]"
              onClick={() => setMobileOpen(false)}
            />
            <div className="tam-drawer-enter relative z-10 w-64 max-w-[82vw] h-full shadow-2xl">
              {renderSidebarContent(true)}
            </div>
          </div>,
          document.body
        )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {/* PURE FULL-WIDTH RUNNING TEXT TOP BAR (Frosted White) */}
        <header className="no-print flex h-11 shrink-0 items-center bg-white/95 backdrop-blur-md border-b border-tam-sand text-tam-brown-900 shadow-[0_1px_2px_rgba(13,30,54,0.04)] z-20">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="lg:hidden shrink-0 h-full px-3 flex items-center justify-center text-tam-brown-900 hover:bg-tam-canvas border-r border-tam-sand transition"
            aria-label="Menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div
            className="tam-marquee-wrapper flex-1 min-w-0 py-1.5 cursor-default"
            title="Arahkan kursor untuk menjeda teks berjalan"
          >
            <div className="tam-marquee-track">
              {renderTickerContent('full-a')}
              {renderTickerContent('full-b')}
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 bg-tam-canvas tam-dot-bg">
          <div key={location.pathname} className="tam-page-enter mx-auto max-w-[1480px]">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Relocated Notification Popover (anchored next to sidebar, portaled to body) */}
      {notifOpen &&
        createPortal(
          <div
            ref={notifRef}
            className={cn(
              'tam-pop-enter fixed z-[75] w-80 sm:w-96 max-w-[calc(100vw-24px)] rounded-2xl border border-tam-sand bg-white shadow-elevated overflow-hidden',
              'top-14 left-3',
              collapsed ? 'lg:left-[86px] lg:top-[76px]' : 'lg:left-[268px] lg:top-[76px]'
            )}
          >
            <div className="flex items-center justify-between border-b border-tam-sand px-4 py-2.5 bg-tam-canvas/70">
              <span className="text-xs font-bold text-tam-brown-900">Notifikasi ({unreadCount} baru)</span>
              <div className="flex items-center gap-2">
                <button onClick={handleMarkAllRead} className="text-[11px] font-semibold text-tam-bronze hover:underline">
                  Tandai dibaca
                </button>
                <button
                  onClick={() => setNotifOpen(false)}
                  className="rounded p-0.5 text-stone-400 hover:bg-tam-sand/60 hover:text-stone-700"
                  aria-label="Tutup notifikasi"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-tam-sand/60">
              {notifications.length === 0 ? (
                <p className="p-5 text-center text-xs text-tam-muted">Tidak ada notifikasi saat ini.</p>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => handleMarkRead(n)}
                    className={cn(
                      'w-full text-left px-4 py-3 hover:bg-tam-gold-soft/40 transition-colors',
                      !n.isRead && 'bg-tam-gold-soft/25'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          'text-xs font-bold',
                          n.type === 'DANGER'
                            ? 'text-red-700'
                            : n.type === 'WARNING'
                            ? 'text-amber-700'
                            : 'text-tam-brown-900'
                        )}
                      >
                        {n.title}
                      </span>
                      {!n.isRead && <span className="h-2 w-2 rounded-full bg-tam-gold shrink-0" />}
                    </div>
                    <p className="text-[11px] text-stone-600 mt-0.5 line-clamp-2">{n.message}</p>
                    <span className="text-[10px] text-tam-muted mt-1 block">{formatDateTime(n.createdAt)}</span>
                  </button>
                ))
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Floating Tooltip for Collapsed Sidebar (portaled to body) */}
      {collapsed &&
        hoveredNav &&
        createPortal(
          <div
            style={{ top: hoveredNav.top, left: hoveredNav.left }}
            className="tam-pop-enter pointer-events-none fixed z-[75] -translate-y-1/2 hidden lg:flex items-center gap-2 rounded-lg border border-tam-gold/40 bg-tam-brown-950 px-3 py-1.5 text-xs font-semibold text-tam-gold-light shadow-xl whitespace-nowrap"
          >
            <span>{hoveredNav.label}</span>
            {hoveredNav.badge !== undefined && (
              <span className="rounded-full bg-tam-gold px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-white">
                {hoveredNav.badge}
              </span>
            )}
          </div>,
          document.body
        )}

      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} onNavigate={navigate} />
    </div>
  );
};
