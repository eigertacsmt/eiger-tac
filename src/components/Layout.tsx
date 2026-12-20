import React, { useState } from 'react';
import {
  LayoutDashboard,
  ClipboardList,
  Store,
  Boxes,
  Settings,
  Menu,
  X,
  Plus,
  Download,
  MessageSquare,
  History,
  Lock,
  LogOut,
} from 'lucide-react';
import { NavSection } from '../types';
import { useAuth } from '../context/AuthContext';
import { useWarehouse } from '../context/WarehouseContext';
import { exportInventoryCsv } from '../utils/spreadsheet';

interface LayoutProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  onAdminSignOut: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'orders', label: 'Orders & Fulfillment', icon: ClipboardList },
  { id: 'portal', label: 'Store Order Portal', icon: Store },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'alerts', label: 'WhatsApp Alerts', icon: MessageSquare },
  { id: 'erased', label: 'History Erased', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const SECTION_TITLES: Record<NavSection, string> = {
  overview: 'Overview',
  orders: 'Orders & Fulfillment',
  portal: 'Store Order Portal',
  inventory: 'Inventory (XLS / CSV)',
  alerts: 'WhatsApp Alerts',
  erased: 'History Erased',
  settings: 'Settings',
};

export function Layout({ activeSection, onNavigate, onAdminSignOut, children }: LayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { isAdmin } = useAuth();
  const { settings, orders, erasedOrders, inventory, notifications, recordExportLog, notify } =
    useWarehouse();

  const openOrdersCount = orders.filter(
    (o) => o.status !== 'Delivered' && o.status !== 'Cancelled' && o.status !== 'Declined'
  ).length;
  const pendingAlertsCount = notifications.filter((n) => n.status === 'Pending').length;

  const handleQuickCsvExport = () => {
    const { filename, csv } = exportInventoryCsv(inventory);
    recordExportLog('Manual CSV Export', filename, inventory.length, csv);
    notify('Inventory exported', filename, 'success');
  };

  const handleNavClick = (id: NavSection) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-200 select-none">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
        <button
          type="button"
          onClick={() => handleNavClick(isAdmin ? 'overview' : 'portal')}
          className="flex items-center gap-2.5 text-white font-semibold text-[13px] leading-tight tracking-tight min-w-0 cursor-pointer text-left"
        >
          <img
            src={`${import.meta.env.BASE_URL}assets/favicon.jpeg`}
            alt="Eigertac monitoring STO logo"
            className="w-7 h-7 rounded object-cover shrink-0 border border-slate-700"
          />
          <span className="truncate">Eigertac monitoring STO</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden text-slate-400 hover:text-white p-1.5 cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Main navigation">
        {NAV_ITEMS.filter((item) => item.id === 'portal').map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`relative w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1/2 h-5 w-0.5 bg-blue-400 rounded-full animate-nav-indicator"
                />
              )}
              <span className="flex items-center gap-3 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 transition-colors duration-150 ${isActive ? 'text-blue-400' : 'text-slate-500'}`} />
                <span className="truncate">{item.label}</span>
              </span>
            </button>
          );
        })}

        {isAdmin && (
          <>
            <div className="pt-5 pb-1.5 px-3 flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-500">
                Admin Workspace
              </span>
            </div>

            {NAV_ITEMS.filter((item) => item.id !== 'portal').map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`relative w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1/2 h-5 w-0.5 bg-blue-400 rounded-full animate-nav-indicator"
                    />
                  )}
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 transition-colors duration-150 ${isActive ? 'text-blue-400' : 'text-slate-500'}`} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'orders' && openOrdersCount > 0 ? (
                    <span className="font-mono text-xs tabular-nums text-slate-300 shrink-0">
                      {openOrdersCount}
                    </span>
                  ) : item.id === 'alerts' && pendingAlertsCount > 0 ? (
                    <span className="font-mono text-xs tabular-nums text-emerald-400 shrink-0">
                      {pendingAlertsCount}
                    </span>
                  ) : item.id === 'erased' && erasedOrders.length > 0 ? (
                    <span className="font-mono text-xs tabular-nums text-slate-400 shrink-0">
                      {erasedOrders.length}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </>
        )}
      </nav>

      <div className="px-4 py-4 border-t border-slate-800 space-y-3">
        {isAdmin ? (
          <button
            type="button"
            onClick={() => {
              onAdminSignOut();
              setMobileOpen(false);
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Lock Admin / Sign Out
          </button>
        ) : (
          <button
            type="button"
            onClick={() => handleNavClick('overview')}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            Admin Sign In
          </button>
        )}
        <div className="px-1">
          <p className="text-xs font-medium text-slate-200 truncate">{settings.warehouseName}</p>
          <p className="text-xs text-slate-500 mt-0.5 font-mono truncate">{settings.warehouseCode}</p>
        </div>
        <div className="px-1 pt-2.5 border-t border-slate-800/80">
          <p className="text-[11px] leading-snug text-slate-400">
            owner, published, and monitoring by Nadhif
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f7f8fa] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden no-print">
          <div
            className="fixed inset-0 bg-slate-950/50 animate-backdrop-enter"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-64 z-50 shadow-xl animate-drawer-enter">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap shrink-0">
                Warehouse
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1
                key={activeSection}
                className="font-semibold text-slate-900 truncate animate-title-enter"
              >
                {SECTION_TITLES[activeSection]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={handleQuickCsvExport}
                className="hidden sm:inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('portal')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
            >
              <Plus className="w-3.5 h-3.5" />
              New Order
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
