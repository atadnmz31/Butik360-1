import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  LayoutDashboard,
  LogIn,
  LogOut,
  Package,
  Search,
  ShoppingBag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CustomerOrderSummary, PublicProduct } from '../types/butikos';
import { formatDateTime, formatTRY } from '../utils/formatters';
import { StorefrontTab } from '../utils/routes';

interface CustomerStorefrontProps {
  initialTab: StorefrontTab;
  onTabChange: (tab: StorefrontTab) => void;
  onNavigateLogin: (initialMode?: 'login' | 'register') => void;
  onNavigateAdminPanel: () => void;
}

interface CartItem {
  productId: string;
  productName: string;
  imageUrl: string;
  variantId: string;
  size: string;
  color: string;
  unitPrice: number;
  maxStock: number;
  quantity: number;
}

export function CustomerStorefront({
  initialTab,
  onTabChange,
  onNavigateLogin,
  onNavigateAdminPanel,
}: CustomerStorefrontProps) {
  const {
    authenticated,
    role,
    username,
    fullName,
    phone,
    city: memberCity,
    instagramHandle: memberInstagram,
    logout,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<StorefrontTab>(initialTab);
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Tümü');
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});

  // Cart & checkout drawer
  const [cartOpen, setCartOpen] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [city, setCity] = useState('İstanbul');
  const [instagramHandle, setInstagramHandle] = useState('');
  const [notes, setNotes] = useState('');
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [createdOrderNo, setCreatedOrderNo] = useState<string | null>(null);

  // Order tracking state
  const [trackOrderNo, setTrackOrderNo] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState('');
  const [trackedOrder, setTrackedOrder] = useState<CustomerOrderSummary | null>(null);

  // Logged-in customer's own orders
  const [memberOrders, setMemberOrders] = useState<CustomerOrderSummary[]>([]);
  const [memberOrdersLoading, setMemberOrdersLoading] = useState(false);
  const [memberOrdersError, setMemberOrdersError] = useState('');

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Pre-fill checkout fields when a customer is logged in
  useEffect(() => {
    if (authenticated && role === 'customer') {
      if (fullName && !customerName) setCustomerName(fullName);
      if (phone && !customerPhone) setCustomerPhone(phone);
      if (memberCity && city === 'İstanbul') setCity(memberCity);
      if (memberInstagram && !instagramHandle) setInstagramHandle(memberInstagram);
    }
  }, [
    authenticated,
    role,
    fullName,
    phone,
    memberCity,
    memberInstagram,
    customerName,
    customerPhone,
    city,
    instagramHandle,
  ]);

  const loadCatalog = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch('/api/public/catalog', { cache: 'no-store' });
      if (!res.ok) {
        setLoadError('Ürün kataloğu şu anda yüklenemiyor.');
        return;
      }
      const json = (await res.json()) as { products: PublicProduct[] };
      const list = Array.isArray(json.products) ? json.products : [];
      setProducts(list);

      const defaults: Record<string, string> = {};
      for (const p of list) {
        const available = p.variants.find((v) => v.stock > 0) ?? p.variants[0];
        if (available) defaults[p.id] = available.id;
      }
      setSelectedVariants(defaults);
    } catch {
      setLoadError('Bağlantı kurulamadı. Lütfen sayfayı yenileyin.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCatalog();
  }, []);

  const loadMemberOrders = async () => {
    if (!authenticated || role !== 'customer') {
      setMemberOrders([]);
      return;
    }
    setMemberOrdersLoading(true);
    setMemberOrdersError('');
    try {
      const res = await fetch('/api/customer/orders', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) {
        setMemberOrdersError('Sipariş geçmişi yüklenemedi.');
        return;
      }
      const json = (await res.json()) as { orders?: CustomerOrderSummary[] };
      setMemberOrders(Array.isArray(json.orders) ? json.orders : []);
    } catch {
      setMemberOrdersError('Bağlantı hatası oluştu.');
    } finally {
      setMemberOrdersLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'account') {
      void loadMemberOrders();
    }
  }, [activeTab, authenticated, role]);

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return ['Tümü', ...Array.from(set)];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'Tümü' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [products, search, selectedCategory]);

  const cartCount = useMemo(
    () => cart.reduce((s, item) => s + item.quantity, 0),
    [cart]
  );

  const cartTotal = useMemo(
    () => cart.reduce((s, item) => s + item.unitPrice * item.quantity, 0),
    [cart]
  );

  const handleAddToCart = (product: PublicProduct) => {
    const varId = selectedVariants[product.id] ?? product.variants[0]?.id;
    const variant = product.variants.find((v) => v.id === varId);
    if (!variant || variant.stock <= 0) return;

    setCart((prev) => {
      const idx = prev.findIndex(
        (i) => i.productId === product.id && i.variantId === variant.id
      );
      if (idx >= 0) {
        return prev.map((it, i) =>
          i === idx
            ? { ...it, quantity: Math.min(variant.stock, it.quantity + 1) }
            : it
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          productName: product.name,
          imageUrl: product.imageUrl,
          variantId: variant.id,
          size: variant.size,
          color: variant.color,
          unitPrice: product.salePrice,
          maxStock: variant.stock,
          quantity: 1,
        },
      ];
    });
    setCreatedOrderNo(null);
    setCartOpen(true);
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError('');
    if (!customerName.trim() || !customerPhone.trim()) {
      setCheckoutError('Lütfen ad soyad ve telefon numaranızı girin.');
      return;
    }
    if (cart.length === 0) {
      setCheckoutError('Sepetinizde ürün bulunmuyor.');
      return;
    }

    setCheckoutSubmitting(true);
    try {
      const res = await fetch('/api/public/orders', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Butik360',
        },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          city: city.trim() || undefined,
          instagramHandle: instagramHandle.trim() || undefined,
          notes: notes.trim() || undefined,
          items: cart.map((c) => ({
            productId: c.productId,
            variantId: c.variantId,
            quantity: c.quantity,
          })),
        }),
      });
      const json = (await res.json()) as {
        order?: { orderNo: string };
        error?: string;
      };
      if (!res.ok || !json.order) {
        setCheckoutError(json.error || 'Sipariş oluşturulamadı.');
        return;
      }

      setCreatedOrderNo(json.order.orderNo);
      setCart([]);
      setNotes('');
      await loadCatalog();
      if (authenticated && role === 'customer') {
        await loadMemberOrders();
      }
    } catch {
      setCheckoutError('Sunucuya bağlanılamadı. Lütfen tekrar deneyin.');
    } finally {
      setCheckoutSubmitting(false);
    }
  };

  const handleTrackOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackingError('');
    setTrackedOrder(null);
    if (!trackOrderNo.trim() || !trackPhone.trim()) {
      setTrackingError('Sipariş numarası ve telefon numarası zorunludur.');
      return;
    }

    setTrackingLoading(true);
    try {
      const res = await fetch('/api/public/track-order', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Butik360',
        },
        body: JSON.stringify({
          orderNo: trackOrderNo.trim(),
          phone: trackPhone.trim(),
        }),
      });
      const json = (await res.json()) as {
        order?: CustomerOrderSummary;
        error?: string;
      };
      if (!res.ok || !json.order) {
        setTrackingError(json.error || 'Sipariş bulunamadı.');
        return;
      }
      setTrackedOrder(json.order);
    } catch {
      setTrackingError('Sorgulama sırasında bir bağlantı hatası oluştu.');
    } finally {
      setTrackingLoading(false);
    }
  };

  const switchTab = (tab: StorefrontTab) => {
    setActiveTab(tab);
    onTabChange(tab);
  };

  const handleMemberLogout = async () => {
    await logout();
    setMemberOrders([]);
    if (activeTab === 'account') {
      switchTab('catalog');
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: Brand left, nav links center, account + cart right */}
      <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sm:gap-6">
        <a
          href="/magaza"
          onClick={(e) => {
            e.preventDefault();
            switchTab('catalog');
          }}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
        >
          <svg viewBox="0 0 28 28" className="w-7 h-7 shrink-0" aria-hidden="true">
            <rect width="28" height="28" rx="6" fill="#0F766E" />
            <path
              d="M9 8.5h5.2a3.3 3.3 0 0 1 0 6.6H9V8.5Zm0 6.6h6a3.4 3.4 0 0 1 0 6.8H9v-6.8Z"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
          <div className="leading-tight">
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap block">
              BUTIK360
            </span>
          </div>
        </a>

        <nav className="flex items-center gap-4 sm:gap-6 text-xs sm:text-sm font-medium overflow-x-auto">
          <button
            type="button"
            onClick={() => switchTab('catalog')}
            className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
              activeTab === 'catalog'
                ? 'text-slate-900 border-b-2 border-slate-900'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Koleksiyon
          </button>
          <button
            type="button"
            onClick={() => switchTab('tracking')}
            className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
              activeTab === 'tracking'
                ? 'text-slate-900 border-b-2 border-slate-900'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Sipariş Takibi
          </button>
          {authenticated && role === 'customer' && (
            <button
              type="button"
              onClick={() => switchTab('account')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                activeTab === 'account'
                  ? 'text-slate-900 border-b-2 border-slate-900'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Siparişlerim
            </button>
          )}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {authenticated && role === 'admin' ? (
            <button
              type="button"
              onClick={onNavigateAdminPanel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Yönetici Paneli</span>
              <span className="sm:hidden">Panel</span>
            </button>
          ) : authenticated && role === 'customer' ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => switchTab('account')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap min-h-[40px]"
              >
                <User className="w-3.5 h-3.5 shrink-0" />
                <span>@{username}</span>
              </button>
              <button
                type="button"
                onClick={handleMemberLogout}
                title="Çıkış Yap"
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-red-600 border border-slate-200 rounded-lg transition-colors whitespace-nowrap min-h-[40px]"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden md:inline">Çıkış</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onNavigateLogin('login')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <LogIn className="w-4 h-4 shrink-0" />
              <span>Giriş Yap</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span>Sepetim ({cartCount})</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {activeTab === 'catalog' ? (
          <div className="space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-teal-700 mb-1">
                  Atölye Moda Butik · Butik360
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                  Yeni Sezon Koleksiyonu
                </h1>
                <p className="text-sm text-slate-500 mt-1 max-w-xl">
                  Seçili parçaları beden ve renk seçenekleriyle inceleyin, kapıda ödeme veya hızlı sipariş ile hemen ayırtın.
                </p>
              </div>

              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Ürün veya kategori ara..."
                  className="w-full pl-9 pr-3 py-2 text-base sm:text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto w-fit max-w-full">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selectedCategory === cat
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 animate-pulse"
                  >
                    <div className="aspect-square bg-slate-100 rounded-lg" />
                    <div className="h-5 w-3/4 bg-slate-200 rounded" />
                    <div className="h-4 w-1/2 bg-slate-100 rounded" />
                  </div>
                ))}
              </div>
            ) : loadError ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
                {loadError}
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                Aramanıza uygun ürün bulunamadı.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredProducts.map((product) => {
                  const chosenId =
                    selectedVariants[product.id] ?? product.variants[0]?.id;
                  const chosenVariant = product.variants.find(
                    (v) => v.id === chosenId
                  );
                  const outOfStock = !chosenVariant || chosenVariant.stock <= 0;

                  return (
                    <article
                      key={product.id}
                      className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
                    >
                      <div className="aspect-square bg-slate-100 overflow-hidden">
                        {product.imageUrl ? (
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400">
                            <Package className="w-8 h-8" />
                          </div>
                        )}
                      </div>

                      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                        <div>
                          <div className="text-xs text-slate-500">{product.category}</div>
                          <h2 className="font-display text-base font-semibold text-slate-900 mt-1">
                            {product.name}
                          </h2>
                          {product.description && (
                            <p className="text-xs text-slate-500 mt-1.5 line-clamp-2">
                              {product.description}
                            </p>
                          )}
                        </div>

                        <div className="space-y-3 pt-2 border-t border-slate-100">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-lg font-bold font-mono tabular-nums text-slate-900">
                              {formatTRY(product.salePrice)}
                            </span>
                            <span className="text-xs text-slate-500 font-mono tabular-nums">
                              {chosenVariant
                                ? chosenVariant.stock > 0
                                  ? `${chosenVariant.stock} adet stokta`
                                  : 'Tükendi'
                                : ''}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <select
                              value={chosenId}
                              onChange={(e) =>
                                setSelectedVariants((prev) => ({
                                  ...prev,
                                  [product.id]: e.target.value,
                                }))
                              }
                              aria-label={`${product.name} beden ve renk seçimi`}
                              className="flex-1 px-2.5 py-2 text-base sm:text-xs border border-slate-300 rounded-lg bg-white"
                            >
                              {product.variants.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.size} · {v.color}
                                  {v.stock === 0 ? ' (Tükendi)' : ''}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              disabled={outOfStock}
                              onClick={() => handleAddToCart(product)}
                              className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
                            >
                              Sepete Ekle
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === 'tracking' ? (
          <div className="max-w-lg mx-auto space-y-6">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
                Sipariş Takibi
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                Sipariş numaranız ve sipariş sırasında kullandığınız telefon numarasıyla güncel durumu görüntüleyin.
              </p>
            </div>

            <form
              onSubmit={handleTrackOrder}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              {trackingError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg">
                  {trackingError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Sipariş Numarası
                </label>
                <input
                  type="text"
                  value={trackOrderNo}
                  onChange={(e) => setTrackOrderNo(e.target.value)}
                  placeholder="Örn: B360-1018"
                  className="w-full px-3 py-2 text-base sm:text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Telefon Numarası
                </label>
                <input
                  type="text"
                  value={trackPhone}
                  onChange={(e) => setTrackPhone(e.target.value)}
                  placeholder="05XX XXX XX XX"
                  className="w-full px-3 py-2 text-base sm:text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={trackingLoading}
                className="w-full px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors"
              >
                {trackingLoading ? 'Sorgulanıyor...' : 'Siparişi Sorgula'}
              </button>
            </form>

            {trackedOrder && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div>
                    <div className="font-mono font-bold text-slate-900">
                      {trackedOrder.orderNo}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {trackedOrder.channel} · {trackedOrder.paymentStatus}
                    </div>
                  </div>
                  <div className="text-sm font-semibold text-teal-700">
                    {trackedOrder.status}
                  </div>
                </div>

                <div className="divide-y divide-slate-100 text-sm">
                  {trackedOrder.items.map((it, idx) => (
                    <div key={idx} className="py-2 flex justify-between gap-3">
                      <div>
                        <div className="font-medium text-slate-900">{it.productName}</div>
                        <div className="text-xs text-slate-500">
                          {it.size} · {it.color} · {it.quantity} adet
                        </div>
                      </div>
                      <div className="font-mono tabular-nums font-medium text-slate-900">
                        {formatTRY(it.unitPrice * it.quantity)}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-slate-200 flex justify-between font-semibold text-slate-900">
                  <span>Toplam Tutar</span>
                  <span className="font-mono tabular-nums">
                    {formatTRY(trackedOrder.totalAmount)}
                  </span>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
                  Siparişlerim
                </h1>
                <p className="text-sm text-slate-500 mt-1">
                  {fullName ? `${fullName} (@${username})` : `@${username}`} hesabınıza ait siparişler.
                </p>
              </div>
              <button
                type="button"
                onClick={() => switchTab('catalog')}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg self-start sm:self-auto"
              >
                Alışverişe Dön
              </button>
            </div>

            {!authenticated || role !== 'customer' ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
                <p className="text-sm text-slate-600">
                  Sipariş geçmişinizi görmek için üye hesabınızla giriş yapın.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateLogin('login')}
                  className="px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg"
                >
                  Giriş Yap / Üye Ol
                </button>
              </div>
            ) : memberOrdersLoading ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                Siparişleriniz yükleniyor...
              </div>
            ) : memberOrdersError ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-red-700">
                {memberOrdersError}
              </div>
            ) : memberOrders.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                <p className="text-sm text-slate-500">
                  Henüz hesabınıza bağlı bir sipariş bulunmuyor.
                </p>
                <button
                  type="button"
                  onClick={() => switchTab('catalog')}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
                >
                  Koleksiyonu İncele
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {memberOrders.map((ord) => (
                  <div
                    key={ord.orderNo}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <div>
                        <div className="font-mono font-bold text-slate-900">
                          {ord.orderNo}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {formatDateTime(ord.createdAt)} · {ord.paymentStatus}
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-teal-700">
                        {ord.status}
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100 text-sm">
                      {ord.items.map((it, i) => (
                        <div key={i} className="py-2 flex justify-between gap-3">
                          <div>
                            <div className="font-medium text-slate-900">
                              {it.productName}
                            </div>
                            <div className="text-xs text-slate-500">
                              {it.size} · {it.color} · {it.quantity} adet
                            </div>
                          </div>
                          <div className="font-mono tabular-nums font-medium text-slate-900">
                            {formatTRY(it.unitPrice * it.quantity)}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex justify-between text-sm font-semibold text-slate-900">
                      <span>Toplam</span>
                      <span className="font-mono tabular-nums">
                        {formatTRY(ord.totalAmount)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-5">
        <div className="max-w-[1200px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>© {new Date().getFullYear()} Atölye Moda Butik · Butik360</span>
          <div className="flex items-center gap-4">
            <a
              href="/uye-ol"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  onNavigateLogin('register');
                }
              }}
              className="text-slate-500 hover:text-slate-900 transition-colors"
            >
              Üye Ol
            </a>
            <a
              href="/"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  onNavigateLogin('login');
                }
              }}
              className="text-slate-500 hover:text-slate-900 transition-colors"
            >
              Giriş Yap / Yönetici Paneli
            </a>
          </div>
        </div>
      </footer>

      {/* Checkout / Cart Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setCartOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md bg-white h-dvh flex flex-col shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Sepetim ({cartCount})
              </h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-lg"
                aria-label="Sepeti kapat"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {createdOrderNo ? (
                <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2 text-sm text-emerald-900">
                  <div className="flex items-center gap-2 font-semibold">
                    <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                    <span>Siparişiniz Alındı</span>
                  </div>
                  <p>
                    Sipariş numaranız:{' '}
                    <span className="font-mono font-bold">{createdOrderNo}</span>
                  </p>
                  <p className="text-xs text-emerald-800">
                    Sipariş Takibi sayfasından veya üye hesabınızdaki Siparişlerim sekmesinden durumunu takip edebilirsiniz.
                  </p>
                </div>
              ) : cart.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Sepetiniz şu anda boş. Koleksiyondan ürün seçebilirsiniz.
                </div>
              ) : (
                <>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {cart.map((item) => (
                      <div
                        key={`${item.productId}-${item.variantId}`}
                        className="p-3 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">
                            {item.productName}
                          </div>
                          <div className="text-xs text-slate-500">
                            {item.size} · {item.color} · {item.quantity} adet
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono tabular-nums font-semibold">
                            {formatTRY(item.unitPrice * item.quantity)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setCart((prev) =>
                                prev.filter(
                                  (c) =>
                                    !(
                                      c.productId === item.productId &&
                                      c.variantId === item.variantId
                                    )
                                )
                              )
                            }
                            className="p-1 text-slate-400 hover:text-red-600"
                            aria-label="Ürünü kaldır"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <form id="checkout-form" onSubmit={handlePlaceOrder} className="space-y-3 pt-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Teslimat & İletişim Bilgileri
                    </h3>
                    {checkoutError && (
                      <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">
                        {checkoutError}
                      </div>
                    )}
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Ad Soyad *"
                      className="w-full px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="Telefon (05XX XXX XX XX) *"
                      className="w-full px-3 py-2 text-base sm:text-sm font-mono border border-slate-300 rounded-lg"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Şehir"
                        className="w-full px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg"
                      />
                      <input
                        type="text"
                        value={instagramHandle}
                        onChange={(e) => setInstagramHandle(e.target.value)}
                        placeholder="Instagram (isteğe bağlı)"
                        className="w-full px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Sipariş / adres notu"
                      className="w-full px-3 py-2 text-base sm:text-sm border border-slate-300 rounded-lg"
                    />
                  </form>
                </>
              )}
            </div>

            {cart.length > 0 && !createdOrderNo && (
              <div className="p-6 border-t border-slate-200 bg-slate-50 space-y-3">
                <div className="flex justify-between text-sm font-semibold text-slate-900">
                  <span>Toplam Tutar (Kapıda Ödeme)</span>
                  <span className="font-mono tabular-nums">{formatTRY(cartTotal)}</span>
                </div>
                <button
                  type="submit"
                  form="checkout-form"
                  disabled={checkoutSubmitting}
                  className="w-full px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors"
                >
                  {checkoutSubmitting ? 'Sipariş Oluşturuluyor...' : 'Siparişi Onayla'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
