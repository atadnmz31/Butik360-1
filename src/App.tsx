import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { AdminLoginView } from './components/AdminLoginView';
import { FeatureLockedCard } from './components/FeatureLockedCard';
import { Layout } from './components/Layout';
import { NewOrderModal, OrderPrefill } from './components/NewOrderModal';
import { OrderDetailModal } from './components/OrderDetailModal';
import { PageSkeleton } from './components/PageSkeleton';
import { PlatformAdminView } from './components/PlatformAdminView';
import { AuthProvider, useAuth } from './context/AuthContext';
import { StoreProvider, useStore } from './context/StoreContext';
import {
  canAccessSection,
  getRequiredPlanForSection,
  resolveEffectiveSubscription,
} from '../shared/plans';
import { NavSection, Order } from './types/butikos';
import {
  ADMIN_ROUTE,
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
const MessagesView = lazy(() =>
  import('./components/MessagesView').then((m) => ({ default: m.MessagesView }))
);
const SubscriptionView = lazy(() =>
  import('./components/SubscriptionView').then((m) => ({
    default: m.SubscriptionView,
  }))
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

function BoutiqueWorkspace({
  activeSection,
  onNavigateWorkspace,
  onLogoutSuccess,
}: {
  activeSection: NavSection;
  onNavigateWorkspace: (section: NavSection) => void;
  onLogoutSuccess: () => void;
}) {
  const { username, businessName, fullName, subscription, logout } = useAuth();
  const effSub = useMemo(
    () => resolveEffectiveSubscription(subscription),
    [subscription]
  );
  const {
    products,
    orders,
    returns,
    messages,
    storeLoading,
    storeError,
    reloadStore,
  } = useStore();
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  const [quickNewOrderModal, setQuickNewOrderModal] = useState(false);
  const [orderPrefill, setOrderPrefill] = useState<OrderPrefill | null>(null);
  const [triggerCreateProduct, setTriggerCreateProduct] = useState(false);
  const [triggerCreateReturn, setTriggerCreateReturn] = useState(false);
  const [triggerCreateCustomer, setTriggerCreateCustomer] = useState(false);
  const [triggerCreateMessage, setTriggerCreateMessage] = useState(false);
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

  const preparingOrdersCount = useMemo(
    () => orders.filter((o) => o.status === 'Hazırlanıyor').length,
    [orders]
  );

  const unreadMessagesCount = useMemo(
    () => messages.reduce((acc, t) => acc + t.unreadCount, 0),
    [messages]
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
      : activeSection === 'messages'
        ? 'Yeni Mesaj'
        : activeSection === 'returns'
          ? 'İade Talebi'
          : activeSection === 'customers'
            ? 'Yeni Müşteri'
            : 'Yeni Sipariş';

  const handlePrimaryAction = () => {
    if (activeSection === 'products') {
      setTriggerCreateProduct(true);
    } else if (activeSection === 'messages') {
      setTriggerCreateMessage(true);
    } else if (activeSection === 'returns') {
      setReturnSourceOrder(null);
      setTriggerCreateReturn(true);
    } else if (activeSection === 'customers') {
      setTriggerCreateCustomer(true);
    } else {
      setOrderPrefill(null);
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
      onNavigate={onNavigateWorkspace}
      lowStockCount={lowStockCount}
      preparingOrdersCount={preparingOrdersCount}
      unreadMessagesCount={unreadMessagesCount}
      pendingReturnsCount={pendingReturnsCount}
      primaryActionLabel={primaryActionLabel}
      onPrimaryAction={handlePrimaryAction}
      storeName={businessName || fullName}
      adminEmail={username}
      subscription={subscription}
      onLogout={handleLogout}
    >
      {effSub.isExpired && activeSection !== 'subscription' && (
        <div className="mb-5 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs sm:text-sm text-red-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span>
            <strong>{effSub.planName} paket deneme/abonelik süreniz doldu.</strong>{' '}
            Verileriniz korunuyor; yeni kayıt eklemek için paketinizi yenileyin veya yükseltin.
          </span>
          <button
            type="button"
            onClick={() => onNavigateWorkspace('subscription')}
            className="px-3 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg shrink-0 self-start sm:self-auto"
          >
            Üyelik ve Paketler
          </button>
        </div>
      )}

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
      ) : activeSection === 'subscription' ? (
        <Suspense fallback={<PageSkeleton />}>
          <SubscriptionView />
        </Suspense>
      ) : !canAccessSection(effSub.plan, activeSection) ? (
        <FeatureLockedCard
          title={
            activeSection === 'messages'
              ? 'WhatsApp & Instagram Mesaj Merkezi'
              : activeSection === 'returns'
                ? 'İade ve Stoka Geri Alma Yönetimi'
                : 'Detaylı Maliyet ve Kâr / Zarar Analizi'
          }
          description={
            activeSection === 'messages'
              ? 'WhatsApp ve Instagram bildirimlerini takip etmek ve müşterileri tek tıkla telefonunuzdaki açık hesaplara yönlendirmek için Gold (499 TL) veya Platinium (799 TL) pakete geçiş yapabilirsiniz.'
              : activeSection === 'returns'
                ? 'İade taleplerini takip etmek, iade nedenlerini raporlamak ve ürünleri otomatik stoka geri almak için Gold (499 TL) veya Platinium (799 TL) paket gereklidir.'
                : 'Alış maliyeti, kargo, paketleme, komisyon ve reklam giderleriyle ürün bazlı net kâr marjınızı görmek için Platinium (799 TL) pakete geçebilirsiniz.'
          }
          requiredPlan={getRequiredPlanForSection(activeSection)}
          currentPlan={effSub.plan}
          onOpenSubscription={() => onNavigateWorkspace('subscription')}
        />
      ) : storeLoading && products.length === 0 ? (
        <PageSkeleton />
      ) : (
        <Suspense fallback={<PageSkeleton />}>
          {activeSection === 'dashboard' && (
            <DashboardView
              onNavigate={onNavigateWorkspace}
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

          {activeSection === 'messages' && (
            <MessagesView
              externalOpenCreate={triggerCreateMessage}
              onConsumeExternalCreate={() => setTriggerCreateMessage(false)}
              onCreateOrderFromMessage={(prefill) => {
                setOrderPrefill(prefill);
                setQuickNewOrderModal(true);
              }}
            />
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
        <NewOrderModal
          prefill={orderPrefill}
          onClose={() => {
            setQuickNewOrderModal(false);
            setOrderPrefill(null);
          }}
        />
      )}

      {selectedOrder && (
        <OrderDetailModal
          order={selectedOrder}
          onClose={() => setSelectedOrder(null)}
          onCreateReturnFromOrder={(ord) => {
            setSelectedOrder(null);
            setReturnSourceOrder(ord);
            onNavigateWorkspace('returns');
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
      : { kind: 'login', initialMode: 'login' }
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

  // Remember requested boutique workspace section if visitor lands on /panel* before logging in
  useEffect(() => {
    if (!loading && (!authenticated || role !== 'customer') && routeMode.kind === 'workspace') {
      setPostLoginSection(routeMode.section);
    }
  }, [loading, authenticated, role, routeMode]);

  // Strict SaaS role enforcement on routes:
  // - /yonetici requires authenticated === true && role === 'admin' (platform owner atadnmz)
  // - /panel* requires authenticated === true && role === 'customer' (registered boutique businesses)
  // - Unauthenticated visitors land on unified login / register screen
  const effectiveMode: AppViewMode = useMemo(() => {
    if (routeMode.kind === 'admin') {
      if (!authenticated) {
        return { kind: 'login', initialMode: 'login' };
      }
      if (role !== 'admin') {
        return { kind: 'workspace', section: postLoginSection };
      }
      return { kind: 'admin' };
    }

    if (routeMode.kind === 'workspace') {
      if (!authenticated) {
        return { kind: 'login', initialMode: 'login' };
      }
      if (role === 'admin') {
        return { kind: 'admin' };
      }
      return routeMode;
    }

    if (routeMode.kind === 'login' && authenticated) {
      if (role === 'admin') {
        return { kind: 'admin' };
      }
      return { kind: 'workspace', section: postLoginSection };
    }

    return routeMode;
  }, [routeMode, authenticated, role, postLoginSection]);

  // Sync per-route SEO title, description, OG tags, and canonical URL
  useEffect(() => {
    const meta =
      effectiveMode.kind === 'admin'
        ? ADMIN_ROUTE
        : effectiveMode.kind === 'workspace'
          ? ROUTES[effectiveMode.section]
          : effectiveMode.initialMode === 'register'
            ? PUBLIC_ROUTES.register
            : PUBLIC_ROUTES.login;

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

  if (loading) {
    return (
      <div className="min-h-dvh bg-slate-50 p-6 max-w-[1200px] mx-auto">
        <PageSkeleton />
      </div>
    );
  }

  if (effectiveMode.kind === 'admin' && authenticated && role === 'admin') {
    return (
      <PlatformAdminView
        onLogoutSuccess={() => {
          navigateToPath({ kind: 'login', initialMode: 'login' }, '/');
        }}
      />
    );
  }

  if (effectiveMode.kind === 'workspace' && authenticated && role === 'customer') {
    return (
      <StoreProvider>
        <BoutiqueWorkspace
          activeSection={effectiveMode.section}
          onNavigateWorkspace={(sec) =>
            navigateToPath({ kind: 'workspace', section: sec }, ROUTES[sec].path)
          }
          onLogoutSuccess={() => {
            setPostLoginSection('dashboard');
            navigateToPath({ kind: 'login', initialMode: 'login' }, '/');
          }}
        />
      </StoreProvider>
    );
  }

  const initialLoginMode =
    effectiveMode.kind === 'login' ? effectiveMode.initialMode : 'login';

  return (
    <AdminLoginView
      initialMode={initialLoginMode}
      onLoginSuccess={(loggedInRole) => {
        if (loggedInRole === 'admin') {
          navigateToPath({ kind: 'admin' }, ADMIN_ROUTE.path);
        } else {
          const target = postLoginSection || 'dashboard';
          navigateToPath({ kind: 'workspace', section: target }, ROUTES[target].path);
        }
      }}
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
