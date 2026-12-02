import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronRight,
  LogOut,
  Menu,
  RotateCcw,
  Search,
  Settings,
  User,
} from 'lucide-react';
import { AnimatedList } from '@/components/ui/unlumen/AnimatedList';
import { SkiperToggleButton } from '@/components/ui/skiper/SkiperToggle';
import { ConfirmDialog, DropdownMenu } from '@/components/common';
import { useAuth } from '@/context/AuthContext';
import { useErp } from '@/context/ErpContext';
import { useToast } from '@/context/ToastContext';
import { formatINR } from '@/utils/formatters';
import { SIDEBAR_NAV_ITEMS } from './navConfig';

export interface TopbarProps {
  onOpenMobileMenu: () => void;
  compactMode: boolean;
  onToggleCompactMode: (next: boolean) => void;
}

interface SearchHit {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  path: string;
}

export function Topbar({
  onOpenMobileMenu,
  compactMode,
  onToggleCompactMode,
}: TopbarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { session, logout } = useAuth();
  const { state, actions } = useErp();
  const { showToast } = useToast();

  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const activeNav = SIDEBAR_NAV_ITEMS.find((item) =>
    location.pathname.startsWith(item.path)
  );
  const pageTitle = activeNav?.label ?? 'Workspace';
  const unreadNotifications = state.notifications.filter((n) => !n.isRead);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const searchHits = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];

    const hits: SearchHit[] = [];

    for (const nav of SIDEBAR_NAV_ITEMS) {
      if (nav.label.toLowerCase().includes(q)) {
        hits.push({
          id: `nav-${nav.key}`,
          category: 'Module',
          title: nav.label,
          subtitle: nav.path,
          path: nav.path,
        });
      }
    }

    for (const prod of state.products) {
      if (
        prod.name.toLowerCase().includes(q) ||
        prod.variants.some((v) => v.sku.toLowerCase().includes(q))
      ) {
        hits.push({
          id: `prd-${prod.id}`,
          category: 'Product',
          title: prod.name,
          subtitle: `${prod.id} • ${formatINR(prod.discountPrice ?? prod.sellingPrice)}`,
          path: '/products',
        });
      }
    }

    for (const ord of state.orders) {
      if (ord.id.toLowerCase().includes(q)) {
        hits.push({
          id: `ord-${ord.id}`,
          category: 'Order',
          title: ord.id,
          subtitle: `${ord.orderStatus} • ${formatINR(ord.totalAmount)}`,
          path: '/orders',
        });
      }
    }

    for (const cus of state.customers) {
      if (cus.name.toLowerCase().includes(q) || cus.email.toLowerCase().includes(q)) {
        hits.push({
          id: `cus-${cus.id}`,
          category: 'Customer',
          title: cus.name,
          subtitle: cus.email,
          path: '/customers',
        });
      }
    }

    return hits.slice(0, 7);
  }, [query, state.products, state.orders, state.customers]);

  const handleLogout = () => {
    logout();
    showToast({ type: 'info', title: 'Signed out of Demo ERP' });
    navigate('/login', { replace: true });
  };

  const handleConfirmReset = () => {
    actions.resetDemoData();
    setResetConfirmOpen(false);
    showToast({
      type: 'success',
      title: 'Demo Data Reset',
      description: 'Restored initial seed dataset in LocalStorage.',
    });
  };

  return (
    <>
      <header className="no-print sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-4 lg:px-6">
        {/* Left: mobile drawer trigger + breadcrumbs */}
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="inline-flex rounded-lg border border-[#E2E8F0] p-2 text-[#1E293B] hover:bg-[#F8FAFC] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
            <Link
              to="/dashboard"
              className="hidden whitespace-nowrap font-semibold text-[#64748B] hover:text-[#172554] sm:inline"
            >
              TEXTILE ERP
            </Link>
            <ChevronRight className="hidden h-4 w-4 shrink-0 text-[#94A3B8] sm:inline" />
            <span className="truncate font-semibold text-[#172554]">{pageTitle}</span>
            <span className="ml-1.5 hidden shrink-0 whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 md:inline-flex">
              Demo Only
            </span>
          </nav>
        </div>

        {/* Center/Right: Global Search + UI Density Toggle + Notifications + Admin Profile */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          {/* Global Search */}
          <div ref={searchRef} className="relative hidden w-56 lg:block xl:w-72">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#64748B]" />
              <input
                type="search"
                value={query}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder="Search modules, SKUs, orders..."
                aria-label="Global ERP search"
                className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] pl-9 pr-3 text-sm text-[#1E293B] placeholder:text-[#94A3B8] focus:border-[#4355DB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4355DB]/15"
              />
            </div>

            {searchFocused && query.trim().length > 0 && (
              <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-xl">
                {searchHits.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-[#64748B]">
                    No matches for &ldquo;{query}&rdquo;.
                  </p>
                ) : (
                  <div className="divide-y divide-[#F1F5F9]">
                    {searchHits.map((hit) => (
                      <button
                        key={hit.id}
                        type="button"
                        onClick={() => {
                          setSearchFocused(false);
                          setQuery('');
                          navigate(hit.path);
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-[#F8FAFC]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#1E293B]">
                            {hit.title}
                          </p>
                          <p className="truncate text-xs text-[#64748B]">{hit.subtitle}</p>
                        </div>
                        <span className="shrink-0 rounded bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#4355DB]">
                          {hit.category}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Skiper UI Density Toggle */}
          <div
            className="hidden items-center gap-1.5 sm:flex"
            title={`Layout density: ${compactMode ? 'Compact' : 'Comfortable'}`}
          >
            <SkiperToggleButton
              active={compactMode}
              onToggle={onToggleCompactMode}
              label="Toggle compact layout density"
            />
          </div>

          {/* Notification Bell & Quick Feed */}
          <div ref={notifRef} className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label="Notifications"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#1E293B] hover:bg-[#F8FAFC]"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifications.length > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#7C3AED] px-1 text-[10px] font-bold text-white">
                  {unreadNotifications.length}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-xl sm:w-96">
                <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-[#1E293B]">Notifications</p>
                    <p className="text-xs text-[#64748B]">
                      {unreadNotifications.length} unread alerts
                    </p>
                  </div>
                  {unreadNotifications.length > 0 && (
                    <button
                      type="button"
                      onClick={() => actions.markAllNotificationsRead()}
                      className="text-xs font-medium text-[#4355DB] hover:underline"
                    >
                      Mark all read
                    </button>
                  )}
                </div>

                <div className="max-h-72 overflow-y-auto p-3">
                  <AnimatedList
                    items={state.notifications}
                    maxVisible={4}
                    gap={8}
                    animation="fade"
                    renderItem={(item) => (
                      <button
                        type="button"
                        onClick={() => {
                          actions.markNotificationRead(item.id);
                          setNotifOpen(false);
                          navigate('/notifications');
                        }}
                        className={`w-full rounded-lg border p-2.5 text-left transition-colors ${
                          item.isRead
                            ? 'border-[#E2E8F0] bg-white'
                            : 'border-[#4355DB]/30 bg-[#4355DB]/5'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase text-[#4355DB]">
                            {item.category}
                          </span>
                          {!item.isRead && (
                            <span className="h-2 w-2 rounded-full bg-[#7C3AED]" />
                          )}
                        </div>
                        <p className="mt-1 text-xs font-semibold text-[#1E293B]">
                          {item.title}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-xs text-[#64748B]">
                          {item.message}
                        </p>
                      </button>
                    )}
                  />
                </div>

                <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen(false);
                      navigate('/notifications');
                    }}
                    className="text-xs font-semibold text-[#4355DB] hover:underline"
                  >
                    View all notifications
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Admin Profile Menu */}
          <DropdownMenu
            align="right"
            trigger={
              <button
                type="button"
                className="flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-left hover:bg-[#F8FAFC]"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#172554] text-xs font-bold text-white">
                  {(session?.displayName ?? 'A').charAt(0)}
                </div>
                <div className="hidden text-left sm:block">
                  <p className="whitespace-nowrap text-xs font-semibold leading-tight text-[#1E293B]">
                    {session?.displayName ?? 'Aarav Menon'}
                  </p>
                  <p className="whitespace-nowrap text-[10px] text-[#64748B]">
                    {session?.role ?? 'Super Admin'} (Demo)
                  </p>
                </div>
              </button>
            }
            header={
              <div>
                <p className="text-xs font-semibold text-[#1E293B]">
                  {session?.displayName ?? 'Aarav Menon'} (@{session?.username ?? 'admin'})
                </p>
                <p className="text-[11px] text-[#64748B]">Demo Session • LocalStorage Active</p>
              </div>
            }
            items={[
              {
                id: 'profile-settings',
                label: 'Business Settings',
                icon: <Settings className="h-4 w-4" />,
                onClick: () => navigate('/settings'),
              },
              {
                id: 'staff-roles',
                label: 'Staff & Role Demo',
                icon: <User className="h-4 w-4" />,
                onClick: () => navigate('/staff'),
              },
              {
                id: 'reset-demo',
                label: 'Reset Demo Data',
                icon: <RotateCcw className="h-4 w-4" />,
                onClick: () => setResetConfirmOpen(true),
              },
              {
                id: 'logout',
                label: 'Logout',
                icon: <LogOut className="h-4 w-4" />,
                danger: true,
                onClick: handleLogout,
              },
            ]}
          />
        </div>
      </header>

      <ConfirmDialog
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={handleConfirmReset}
        title="Reset Demo ERP Data?"
        message="This will clear any local changes in LocalStorage (textile_erp_admin_v1) and restore the clean initial Textile ERP sample dataset."
        confirmLabel="Reset Demo Data"
        variant="primary"
      />
    </>
  );
}
