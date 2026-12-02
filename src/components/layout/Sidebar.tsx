import { NavLink } from 'react-router-dom';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Shirt, X } from 'lucide-react';
import { useErpState } from '@/context/ErpContext';
import { cn } from '@/utils/cn';
import { SIDEBAR_NAV_ITEMS } from './navConfig';

export interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const state = useErpState();
  const unreadCount = state.notifications.filter((n) => !n.isRead).length;

  const navContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col bg-[#172554] text-slate-200">
      {/* Brand header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#4355DB] text-white shadow-sm">
            <Shirt className="h-5 w-5" />
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-wider text-white">
                TEXTILE ERP
              </p>
              <p className="truncate text-[10px] font-medium uppercase tracking-widest text-indigo-200">
                Kids Retail Admin
              </p>
            </div>
          )}
        </div>

        {isMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white lg:inline-flex"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      {/* Exact 18 navigation items */}
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3" aria-label="ERP Modules">
        {SIDEBAR_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.key}
              to={item.path}
              onClick={isMobile ? onCloseMobile : undefined}
              title={collapsed && !isMobile ? item.label : undefined}
              className={({ isActive }) =>
                cn(
                  'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'text-white'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white',
                  collapsed && !isMobile && 'justify-center px-2'
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId={isMobile ? 'sidebar-pill-mobile' : 'sidebar-pill-desktop'}
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-[#4355DB] shadow-xs"
                    />
                  )}
                  <Icon className="relative z-10 h-4 w-4 shrink-0" />
                  {(!collapsed || isMobile) && (
                    <span className="relative z-10 flex-1 truncate">{item.label}</span>
                  )}
                  {item.key === 'notifications' && unreadCount > 0 && (!collapsed || isMobile) && (
                    <span className="relative z-10 rounded-full bg-[#7C3AED] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Footer Demo Pill */}
      {(!collapsed || isMobile) && (
        <div className="shrink-0 border-t border-white/10 p-3">
          <div className="rounded-lg bg-white/8 px-3 py-2 text-[11px] text-indigo-100">
            <p className="font-semibold text-white">Frontend Demo Mode</p>
            <p className="mt-0.5 text-indigo-200/80">INR • Online &amp; Warehouse ERP</p>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside
        className={cn(
          'no-print hidden shrink-0 border-r border-[#1e3270] transition-[width] duration-200 lg:block',
          collapsed ? 'w-[72px]' : 'w-64'
        )}
      >
        {navContent(false)}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0F172A]/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] shadow-2xl">
            {navContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
