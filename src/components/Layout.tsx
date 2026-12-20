import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  CreditCard,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Plus,
  ShoppingBag,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import { canAccessSection, resolveEffectiveSubscription } from '../../shared/plans';
import { MemberSubscription, NavSection } from '../types/butikos';
import { ROUTES } from '../utils/routes';

interface LayoutProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  lowStockCount: number;
  preparingOrdersCount?: number;
  unreadMessagesCount?: number;
  pendingReturnsCount: number;
  primaryActionLabel: string;
  onPrimaryAction: () => void;
  storeName?: string;
  adminEmail?: string;
  subscription?: MemberSubscription;
  onLogout: () => void;
  children: React.ReactNode;
}

const SECTION_LABELS: Record<NavSection, string> = {
  dashboard: 'Ana Yönetim Paneli',
  products: 'Ürün ve Stok Yönetimi',
  orders: 'Sipariş Yönetimi',
  messages: 'WhatsApp & Instagram Mesajları',
  profitability: 'Maliyet ve Kâr / Zarar',
  returns: 'İade Yönetimi',
  customers: 'Müşteri Yönetimi',
  subscription: 'Üyelik ve Paketler',
};

export function Layout({
  activeSection,
  onNavigate,
  lowStockCount,
  preparingOrdersCount,
  unreadMessagesCount,
  pendingReturnsCount,
  primaryActionLabel,
  onPrimaryAction,
  storeName,
  adminEmail,
  subscription,
  onLogout,
  children,
}: LayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const effSub = resolveEffectiveSubscription(subscription);

  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileOpen]);

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'dashboard', label: 'Ana Panel', icon: LayoutDashboard },
    { id: 'products', label: 'Ürün ve Stok', icon: Package, count: lowStockCount },
    { id: 'orders', label: 'Siparişler', icon: ShoppingBag, count: preparingOrdersCount },
    { id: 'messages', label: 'Mesajlar', icon: MessageSquare, count: unreadMessagesCount },
    { id: 'profitability', label: 'Maliyet ve Kâr', icon: BarChart3 },
    { id: 'returns', label: 'İadeler', icon: Undo2, count: pendingReturnsCount },
    { id: 'customers', label: 'Müşteriler', icon: Users },
    { id: 'subscription', label: 'Üyelik ve Paket', icon: CreditCard },
  ];

  const handleNavClick = (section: NavSection) => {
    onNavigate(section);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-950 text-slate-200 select-none">
      {/* Brand mark */}
      <div className="h-16 px-6 flex items-center justify-between border-b border-slate-800/80 shrink-0">
        <button
          type="button"
          onClick={() => handleNavClick('dashboard')}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 rounded-md"
        >
          <svg
            viewBox="0 0 28 28"
            className="w-7 h-7 shrink-0"
            aria-hidden="true"
          >
            <rect width="28" height="28" rx="6" fill="#0F766E" />
            <path
              d="M9 8.5h5.2a3.3 3.3 0 0 1 0 6.6H9V8.5Zm0 6.6h6a3.4 3.4 0 0 1 0 6.8H9v-6.8Z"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            BUTIK360
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-2 -mr-2 text-slate-400 hover:text-white rounded-md"
          aria-label="Menüyü kapat"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary navigation */}
      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Ana menü">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const isLocked = !canAccessSection(effSub.plan, item.id);
          return (
            <a
              key={item.id}
              href={ROUTES[item.id].path}
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  handleNavClick(item.id);
                }
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[42px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
                isActive
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-teal-400' : isLocked ? 'text-slate-600' : 'text-slate-400'
                  }`}
                />
                <span className={`truncate ${isLocked ? 'opacity-75' : ''}`}>
                  {item.label}
                </span>
              </span>
              {isLocked ? (
                <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              ) : (
                typeof item.count === 'number' &&
                item.count > 0 && (
                  <span
                    className={`text-xs font-mono tabular-nums shrink-0 ${
                      item.id === 'products'
                        ? 'text-amber-400'
                        : item.id === 'orders' || item.id === 'messages'
                          ? 'text-teal-400'
                          : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                )
              )}
            </a>
          );
        })}
      </nav>

      {/* Bottom boutique account & logout controls */}
      <div className="p-4 border-t border-slate-800/80 space-y-2.5 shrink-0">
        <button
          type="button"
          onClick={() => handleNavClick('subscription')}
          className={`w-full text-left px-3 py-2 rounded-lg border transition-colors ${
            effSub.isExpired
              ? 'bg-red-950/60 border-red-800/80 text-red-200'
              : effSub.effectiveStatus === 'trial'
                ? 'bg-amber-950/50 border-amber-800/70 text-amber-200'
                : 'bg-slate-900 border-slate-800 text-slate-200 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
            <span>{effSub.planName} Paket</span>
            <span className="font-mono text-[10px]">
              {effSub.isExpired
                ? 'Süre Doldu'
                : effSub.remainingDays === null
                  ? 'Aktif'
                  : `${effSub.remainingDays}g kaldı`}
            </span>
          </div>
          <div className="text-[11px] opacity-80 mt-0.5 truncate">
            {effSub.effectiveStatus === 'trial'
              ? 'Deneme sürümü · Paket yükselt'
              : effSub.isExpired
                ? 'Devam etmek için yenileyin'
                : 'Paket ve limit detayları'}
          </div>
        </button>

        <div className="px-2 pb-1">
          <div className="text-sm font-medium text-white truncate">
            {storeName || 'Butik360 İşletmem'}
          </div>
          <div className="text-xs text-slate-400 truncate mt-0.5">
            {adminEmail ? `@${adminEmail} · İşletme Hesabı` : 'İşletme Hesabı'}
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-red-300 hover:text-red-200 hover:bg-slate-900 rounded-lg transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          <span>Çıkış Yap</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh flex bg-slate-50 text-slate-900">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200">
        <div className="sticky top-0 h-dvh">{sidebarContent}</div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-dvh z-10 shadow-xl pb-[env(safe-area-inset-bottom)]">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main workspace column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb left, 1 primary CTA right */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sm:gap-8">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg min-w-[44px] min-h-[44px] flex items-center justify-center"
              aria-label="Menüyü aç"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-display font-semibold text-slate-400 whitespace-nowrap shrink-0 hidden sm:inline">
                BUTIK360
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {SECTION_LABELS[activeSection]}
              </h1>
            </div>
          </div>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onPrimaryAction}
              className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[42px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{primaryActionLabel}</span>
            </button>
          </div>
        </header>

        {/* Main viewport */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          {children}
        </main>
      </div>
    </div>
  );
}
