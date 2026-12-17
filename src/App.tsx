import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { AdminLoginView } from './components/AdminLoginView';
import { CustomerStorefront } from './components/CustomerStorefront';
import { Layout } from './components/Layout';
import { NewOrderModal } from './components/NewOrderModal';
import { OrderDetailModal } from './components/OrderDetailModal';
import { PageSkeleton } from './components/PageSkeleton';
import { AuthProvider, useAuth } from './context/AuthContext';
import { StoreProvider, useStore } from './context/StoreContext';
import { NavSection, Order } from './types/butikos';
import {
  AppViewMode,
  PUBLIC_ROUTES,
  ROUTES,
  resolveRouteFromPath,
} from './utils/routes';

const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const ProductsView = lazy(() =>
  import('./components/ProductsView').then((m) => ({ default: m.ProductsView }))
);
const OrdersView = lazy(() =>
  import('./components/OrdersView').then((m) => ({ default: m.OrdersView }))
);
const ProfitabilityView = lazy(() =>
  import('./components/ProfitabilityView').then((m) => ({
    default: m.ProfitabilityView,
  }))
);
const ReturnsView = lazy(() =>
  import('./components/ReturnsView').then((m) => ({ default: m.ReturnsView }))
);
const CustomersView = lazy(() =>
  import('./components/CustomersView').then((m) => ({ default: m.CustomersView }))
);

function setMetaTag(
  selector: string,
  attrName: 'name' | 'property',
  key: string,
  content: string
) {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function AdminWorkspace({
  activeSection,
  onNavigateAdmin,
  onOpenStorefront,
  onLogoutSuccess,
}: {
  activeSection: NavSection;
  onNavigateAdmin: (section: NavSection) => void;
  onOpenStorefront: () => void;
  onLogoutSuccess: () => void;
}) {
  const { username, logout } = useAuth();
  const { products, returns, storeLoading, storeError, reloadStore, resetDemoData } =
    useStore();
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  const [quickNewOrderModal, setQuickNewOrderModal] = useState(false);
  const [triggerCreateProduct, setTriggerCreateProduct] = useState(false);
  const [triggerCreateReturn, setTriggerCreateReturn] = useState(false);
  const [triggerCreateCustomer, setTriggerCreateCustomer] = useState(false);
  const [returnSourceOrder, setReturnSourceOrder] = useState<Order | null>(null);

  const lowStockCount = useMemo(
    () =>
      products.reduce(
        (acc, p) =>
          acc + p.variants.filter((v) => v.stock <= v.criticalThreshold).length,
        0
      ),
    [products]
  );

  const pendingReturnsCount = useMemo(
    () =>
      returns.filter(
        (r) => r.status === 'Talep Alındı' || r.status === 'İnceleniyor'
      ).length,
    [returns]
  );

  const primaryActionLabel =
    activeSection === 'products'
      ? 'Yeni Ürün'
      : activeSection === 'returns'
        ? 'İade Talebi'
        : activeSection === 'customers'
          ? 'Yeni Müşteri'
          : 'Yeni Sipariş';

  const handlePrimaryAction = () => {
    if (activeSection === 'products') {
      setTriggerCreateProduct(true);
    } else if (activeSection === 'returns') {
      setReturnSourceOrder(null);
      setTriggerCreateReturn(true);
    } else if (activeSection === 'customers') {
      setTriggerCreateCustomer(true);
    } else {
      setQuickNewOrderModal(true);
    }
  };

  const handleLogout = async () => {
    await logout();
    onLogoutSuccess();
  };

  return (
    <Layout
      activeSection={activeSection}
      onNavigate={onNavigateAdmin}
      lowStockCount={lowStockCount}
      pendingReturnsCount={pendingReturnsCount}
      primaryActionLabel={primaryActionLabel}
      onPrimaryAction={handlePrimaryAction}
      onResetDemo={resetDemoData}
      adminEmail={username}
      onLogout={handleLogout}
      onOpenStorefront={onOpenStorefront}
    >
      {storeError ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
          <p className="text-sm font-medium text-red-700">{storeError}</p>
          <button
            type="button"
            onClick={() => void reloadStore()}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
          >
            Tekrar Dene
          </button>
        </div>
      ) : storeLoading && products.length === 0 ? (
        <PageSkeleton />
      ) : (
        <Suspense fallback={<PageSkeleton />}>
          {activeSection === 'dashboard' && (
            <DashboardView
              onNavigate={onNavigateAdmin}
              onSelectOrder={setSelectedOrder}
            />
          )}

          {activeSection === 'products' && (
            <ProductsView
              externalOpenCreate={triggerCreateProduct}
              onConsumeExternalCreate={() => setTriggerCreateProduct(false)}
            />
          )}

          {activeSection === 'orders' && (
            <OrdersView onSelectOrder={setSelectedOrder} />
          )}

          {activeSection === 'profitability' && <ProfitabilityView />}

          {activeSection === 'returns' && (
            <ReturnsView
              externalOpenCreate={triggerCreateReturn}
              preselectedOrder={returnSourceOrder}
              onConsumeExternalCreate={() => {
                setTriggerCreateReturn(false);
                setReturnSourceOrder(null);
              }}
            />
          )}

          {activeSection === 'customers' && (
            <CustomersView
              externalOpenCreate={triggerCreateCustomer}
              onConsumeExternalCreate={() => setTriggerCreateCustomer(false)}
              onSelectOrder={setSelectedOrder}
            />
          )}
        </Suspense>
      )}

      {quickNewOrderModal && (
        <NewOrderModal onClose={() => setQuickNewOrderModal(false)} />
      )}

      {selectedOrder && (
        <OrderDetailModal
          order={selectedOrder}
          onClose={() => setSelectedOrder(null)}
          onCreateReturnFromOrder={(ord) => {
            setSelectedOrder(null);
            setReturnSourceOrder(ord);
            onNavigateAdmin('returns');
            setTriggerCreateReturn(true);
          }}
        />
      )}
    </Layout>
  );
}

function Butik360Router() {
  const { loading, authenticated, role } = useAuth();
  const [routeMode, setRouteMode] = useState<AppViewMode>(() =>
    typeof window !== 'undefined'
      ? resolveRouteFromPath(window.location.pathname)
      : { kind: 'storefront', tab: 'catalog' }
  );
  const [postLoginSection, setPostLoginSection] = useState<NavSection>('dashboard');

  const navigateToPath = useCallback((mode: AppViewMode, targetPath: string) => {
    setRouteMode(mode);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setRouteMode(resolveRouteFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Remember which admin section was requested before redirecting unauthenticated visitors to login
  useEffect(() => {
    if (!loading && (!authenticated || role !== 'admin') && routeMode.kind === 'admin') {
      setPostLoginSection(routeMode.section);
    }
  }, [loading, authenticated, role, routeMode]);

  // Strict role enforcement on routes:
  // - Admin routes require authenticated === true && role === 'admin'
  // - Logged-in customers attempting to open /yonetici directly are returned to storefront
  // - Unauthenticated visitors attempting /yonetici see the unified login view
  const effectiveMode: AppViewMode = useMemo(() => {
    if (routeMode.kind === 'admin') {
      if (!authenticated) {
        return { kind: 'login', initialMode: 'login' };
      }
      if (role !== 'admin') {
        return { kind: 'storefront', tab: 'catalog' };
      }
    }
    if (routeMode.kind === 'login' && authenticated) {
      if (role === 'admin') {
        return { kind: 'admin', section: postLoginSection };
      }
      return { kind: 'storefront', tab: 'catalog' };
    }
    return routeMode;
  }, [routeMode, authenticated, role, postLoginSection]);

  // Sync per-route SEO title, description, OG tags, and canonical URL
  useEffect(() => {
    const meta =
      effectiveMode.kind === 'admin'
        ? ROUTES[effectiveMode.section]
        : effectiveMode.kind === 'login'
          ? PUBLIC_ROUTES.login
          : PUBLIC_ROUTES[effectiveMode.tab];

    document.title = meta.title;
    const currentUrl = window.location.origin + meta.path;
    setMetaTag('meta[name="description"]', 'name', 'description', meta.description);
    setMetaTag('meta[property="og:title"]', 'property', 'og:title', meta.title);
    setMetaTag(
      'meta[property="og:description"]',
      'property',
      'og:description',
      meta.description
    );
    setMetaTag('meta[property="og:url"]', 'property', 'og:url', currentUrl);
    setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', meta.title);
    setMetaTag(
      'meta[name="twitter:description"]',
      'name',
      'twitter:description',
      meta.description
    );

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', currentUrl);
  }, [effectiveMode]);

  if (loading && routeMode.kind !== 'storefront') {
    return (
      <div className="min-h-dvh bg-slate-50 p-6 max-w-[1200px] mx-auto">
        <PageSkeleton />
      </div>
    );
  }

  if (effectiveMode.kind === 'login') {
    return (
      <AdminLoginView
        initialMode={effectiveMode.initialMode}
        onBackToStorefront={() =>
          navigateToPath({ kind: 'storefront', tab: 'catalog' }, '/')
        }
        onLoginSuccess={(loggedInRole) => {
          if (loggedInRole === 'admin') {
            const target = postLoginSection || 'dashboard';
            navigateToPath({ kind: 'admin', section: target }, ROUTES[target].path);
          } else {
            navigateToPath({ kind: 'storefront', tab: 'catalog' }, '/');
          }
        }}
      />
    );
  }

  if (effectiveMode.kind === 'admin' && authenticated && role === 'admin') {
    return (
      <StoreProvider>
        <AdminWorkspace
          activeSection={effectiveMode.section}
          onNavigateAdmin={(sec) =>
            navigateToPath({ kind: 'admin', section: sec }, ROUTES[sec].path)
          }
          onOpenStorefront={() =>
            navigateToPath({ kind: 'storefront', tab: 'catalog' }, '/')
          }
          onLogoutSuccess={() => {
            setPostLoginSection('dashboard');
            navigateToPath({ kind: 'login', initialMode: 'login' }, PUBLIC_ROUTES.login.path);
          }}
        />
      </StoreProvider>
    );
  }

  const storefrontTab =
    effectiveMode.kind === 'storefront' ? effectiveMode.tab : 'catalog';

  return (
    <CustomerStorefront
      initialTab={storefrontTab}
      onTabChange={(tab) => {
        const nextPath =
          tab === 'tracking'
            ? '/siparis-takip'
            : tab === 'account'
              ? '/hesabim'
              : '/';
        navigateToPath({ kind: 'storefront', tab }, nextPath);
      }}
      onNavigateLogin={(initialMode = 'login') =>
        navigateToPath(
          { kind: 'login', initialMode },
          initialMode === 'register' ? '/uye-ol' : '/giris'
        )
      }
      onNavigateAdminPanel={() =>
        navigateToPath({ kind: 'admin', section: 'dashboard' }, ROUTES.dashboard.path)
      }
    />
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Butik360Router />
    </AuthProvider>
  );
}
