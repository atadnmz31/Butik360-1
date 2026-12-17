import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  LogOut,
  MapPin,
  Minus,
  PackageCheck,
  Phone,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  Undo2,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CustomerOrderSummary, PublicProduct } from '../types/butikos';
import { formatDateTime, formatTRY } from '../utils/formatters';
import { ProductThumbnail } from './ProductThumbnail';

interface CustomerPortalViewProps {
  onLogoutSuccess: () => void;
}

type PortalTab = 'shop' | 'orders' | 'account';

interface CartEntry {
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

export function CustomerPortalView({ onLogoutSuccess }: CustomerPortalViewProps) {
  const {
    username,
    fullName,
    phone,
    city,
    instagramHandle,
    logout,
    refreshStatus,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<PortalTab>('shop');

  // Store catalog & orders
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [orders, setOrders] = useState<CustomerOrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Catalog filters & selected variant per product
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Tümü');
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});

  // Cart & checkout state
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<'Kapıda Ödeme' | 'Havale / EFT'>(
    'Kapıda Ödeme'
  );
  const [orderNotes, setOrderNotes] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [orderSuccessNo, setOrderSuccessNo] = useState<string | null>(null);

  // Order lookup state
  const [trackOrderNo, setTrackOrderNo] = useState('');
  const [trackPhone, setTrackPhone] = useState(phone || '');
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState('');
  const [trackedOrder, setTrackedOrder] = useState<CustomerOrderSummary | null>(null);

  // Customer return request state
  const [returnTargetOrder, setReturnTargetOrder] =
    useState<CustomerOrderSummary | null>(null);
  const [returnItemKey, setReturnItemKey] = useState('');
  const [returnQty, setReturnQty] = useState(1);
  const [returnReason, setReturnReason] = useState('');
  const [submittingReturn, setSubmittingReturn] = useState(false);
  const [returnError, setReturnError] = useState('');
  const [returnSuccessNo, setReturnSuccessNo] = useState<string | null>(null);

  // Editable profile state
  const [profileFullName, setProfileFullName] = useState(fullName || '');
  const [profilePhone, setProfilePhone] = useState(phone || '');
  const [profileCity, setProfileCity] = useState(city || '');
  const [profileInstagram, setProfileInstagram] = useState(instagramHandle || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSaved, setProfileSaved] = useState(false);

  useEffect(() => {
    setProfileFullName(fullName || '');
    setProfilePhone(phone || '');
    setProfileCity(city || '');
    setProfileInstagram(instagramHandle || '');
    if (phone && !trackPhone) {
      setTrackPhone(phone);
    }
  }, [fullName, phone, city, instagramHandle, trackPhone]);

  const loadPortalData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [prodRes, ordRes] = await Promise.all([
        fetch('/api/customer/products', {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
        }),
        fetch('/api/customer/orders', {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
        }),
      ]);

      if (prodRes.status === 401 || ordRes.status === 401) {
        await refreshStatus();
        return;
      }

      if (!prodRes.ok || !ordRes.ok) {
        setError('Mağaza bilgileri yüklenemedi.');
        return;
      }

      const prodJson = (await prodRes.json()) as { products?: PublicProduct[] };
      const ordJson = (await ordRes.json()) as { orders?: CustomerOrderSummary[] };
      setProducts(Array.isArray(prodJson.products) ? prodJson.products : []);
      setOrders(Array.isArray(ordJson.orders) ? ordJson.orders : []);
    } catch {
      setError('Sunucu bağlantısı kurulamadı.');
    } finally {
      setLoading(false);
    }
  }, [refreshStatus]);

  useEffect(() => {
    void loadPortalData();
  }, [loadPortalData]);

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
        p.description.toLowerCase().includes(q) ||
        p.variants.some(
          (v) => v.color.toLowerCase().includes(q) || v.size.toLowerCase().includes(q)
        )
      );
    });
  }, [products, search, selectedCategory]);

  const getChosenVariant = (product: PublicProduct) => {
    const chosenId = selectedVariants[product.id];
    const exact = product.variants.find((v) => v.id === chosenId);
    if (exact) return exact;
    return product.variants.find((v) => v.stock > 0) ?? product.variants[0] ?? null;
  };

  const handleAddToCart = (product: PublicProduct) => {
    const variant = getChosenVariant(product);
    if (!variant || variant.stock <= 0) return;

    setOrderError('');
    setOrderSuccessNo(null);

    setCart((prev) => {
      const idx = prev.findIndex(
        (c) => c.productId === product.id && c.variantId === variant.id
      );
      if (idx >= 0) {
        const current = prev[idx];
        if (current.quantity >= variant.stock) return prev;
        return prev.map((c, i) =>
          i === idx ? { ...c, quantity: c.quantity + 1, maxStock: variant.stock } : c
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
  };

  const updateCartQty = (productId: string, variantId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.productId !== productId || c.variantId !== variantId) return c;
          const nextQty = Math.min(c.maxStock, c.quantity + delta);
          return nextQty <= 0 ? null : { ...c, quantity: nextQty };
        })
        .filter((x): x is CartEntry => x !== null)
    );
  };

  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [cart]
  );

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0 || placingOrder) return;

    setOrderError('');
    setOrderSuccessNo(null);
    setPlacingOrder(true);

    try {
      const res = await fetch('/api/customer/orders', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Butik360',
        },
        body: JSON.stringify({
          items: cart.map((c) => ({
            productId: c.productId,
            variantId: c.variantId,
            quantity: c.quantity,
          })),
          paymentMethod,
          notes: orderNotes.trim() || undefined,
        }),
      });
      const json = (await res.json()) as {
        order?: CustomerOrderSummary;
        error?: string;
      };
      if (!res.ok || !json.order) {
        setOrderError(json.error || 'Sipariş oluşturulamadı.');
        return;
      }

      setCart([]);
      setOrderNotes('');
      setOrderSuccessNo(json.order.orderNo);
      await loadPortalData();
    } catch {
      setOrderError('Sipariş gönderilirken bağlantı hatası oluştu.');
    } finally {
      setPlacingOrder(false);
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
      const res = await fetch('/api/customer/track-order', {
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

  const openReturnModal = (order: CustomerOrderSummary) => {
    setReturnTargetOrder(order);
    const first = order.items[0];
    setReturnItemKey(first ? `${first.productId}::${first.variantId}` : '');
    setReturnQty(1);
    setReturnReason('');
    setReturnError('');
  };

  const selectedReturnItem = useMemo(() => {
    if (!returnTargetOrder) return null;
    return (
      returnTargetOrder.items.find(
        (it) => `${it.productId}::${it.variantId}` === returnItemKey
      ) ??
      returnTargetOrder.items[0] ??
      null
    );
  }, [returnTargetOrder, returnItemKey]);

  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTargetOrder || !selectedReturnItem || submittingReturn) return;

    setReturnError('');
    if (returnReason.trim().length < 3) {
      setReturnError('Lütfen iade nedeninizi kısaca yazın.');
      return;
    }

    setSubmittingReturn(true);
    try {
      const res = await fetch('/api/customer/returns', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Butik360',
        },
        body: JSON.stringify({
          orderId: returnTargetOrder.id,
          productId: selectedReturnItem.productId,
          variantId: selectedReturnItem.variantId,
          quantity: returnQty,
          reason: returnReason.trim(),
        }),
      });
      const json = (await res.json()) as { returnNo?: string; error?: string };
      if (!res.ok || !json.returnNo) {
        setReturnError(json.error || 'İade talebi gönderilemedi.');
        return;
      }
      setReturnTargetOrder(null);
      setReturnSuccessNo(json.returnNo);
      setTimeout(() => setReturnSuccessNo(null), 6000);
    } catch {
      setReturnError('Sunucu bağlantısı kurulamadı.');
    } finally {
      setSubmittingReturn(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError('');
    setProfileSaved(false);
    setSavingProfile(true);
    try {
      const res = await fetch('/api/customer/profile', {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Butik360',
        },
        body: JSON.stringify({
          fullName: profileFullName.trim(),
          phone: profilePhone.trim(),
          city: profileCity.trim() || undefined,
          instagramHandle: profileInstagram.trim() || undefined,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setProfileError(json.error || 'Profil güncellenemedi.');
        return;
      }
      await refreshStatus();
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 3000);
    } catch {
      setProfileError('Sunucu bağlantısı kurulamadı.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    onLogoutSuccess();
  };

  const totalCartUnits = cart.reduce((s, c) => s + c.quantity, 0);

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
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
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 block">
              BUTIK360
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 bg-slate-100 px-3 py-1.5 rounded-lg">
            <User className="w-3.5 h-3.5 text-teal-700" />
            <span>@{username}</span>
          </span>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors min-h-[38px]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Çıkış Yap</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Hoş Geldiniz, {fullName || `@${username}`}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Mağaza ürünlerini inceleyip sipariş verebilir, sipariş ve iade süreçlerinizi yönetebilirsiniz.
            </p>
          </div>

          <div className="inline-flex flex-wrap bg-white border border-slate-200 rounded-lg p-1 gap-1 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setActiveTab('shop')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors ${
                activeTab === 'shop'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Ürünler &amp; Sipariş</span>
              {totalCartUnits > 0 && (
                <span className="font-mono text-xs bg-teal-600 text-white px-1.5 py-0.5 rounded">
                  {totalCartUnits}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors ${
                activeTab === 'orders'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PackageCheck className="w-4 h-4" />
              <span>Siparişlerim ({orders.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('account')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors ${
                activeTab === 'account'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <User className="w-4 h-4" />
              <span>Üyelik Bilgilerim</span>
            </button>
          </div>
        </div>

        {orderSuccessNo && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-sm flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>
                Siparişiniz alındı (<strong className="font-mono">{orderSuccessNo}</strong>).
                Durumunu <strong>Siparişlerim</strong> sekmesinden takip edebilirsiniz.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className="text-xs font-semibold underline whitespace-nowrap"
            >
              Siparişlere Git
            </button>
          </div>
        )}

        {returnSuccessNo && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-sm flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>
                İade talebiniz oluşturuldu (
                <strong className="font-mono">{returnSuccessNo}</strong>). Mağaza
                yöneticisi inceledikten sonra bilgilendirileceksiniz.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setReturnSuccessNo(null)}
              className="text-emerald-700 hover:text-emerald-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">
            {error}
          </div>
        )}

        {activeTab === 'shop' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Store Products List */}
            <div className="lg:col-span-8 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Ürün adı, beden veya renk ara..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                {categories.length > 1 && (
                  <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg overflow-x-auto max-w-full">
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          selectedCategory === cat
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {loading ? (
                <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
                  Ürünler yükleniyor...
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
                  <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-medium text-slate-700">
                    {products.length === 0
                      ? 'Mağaza vitrini şu anda hazırlanıyor.'
                      : 'Aramanıza uygun ürün bulunamadı.'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {products.length === 0
                      ? 'Mağaza yöneticisi yeni ürünleri eklediğinde buradan hemen sipariş verebilirsiniz.'
                      : 'Farklı bir arama terimi veya kategori deneyebilirsiniz.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {filteredProducts.map((product) => {
                    const chosen = getChosenVariant(product);
                    const totalStock = product.variants.reduce((s, v) => s + v.stock, 0);
                    return (
                      <div
                        key={product.id}
                        className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
                      >
                        <div>
                          <div className="p-4 flex gap-3.5 items-start border-b border-slate-100">
                            <ProductThumbnail
                              src={product.imageUrl}
                              alt={product.name}
                              size="lg"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-medium text-teal-700">
                                {product.category}
                              </div>
                              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 mt-0.5 leading-snug">
                                {product.name}
                              </h3>
                              <div className="font-mono tabular-nums text-base font-bold text-slate-900 mt-1.5">
                                {formatTRY(product.salePrice)}
                              </div>
                            </div>
                          </div>

                          <div className="p-4 space-y-3">
                            {product.description && (
                              <p className="text-xs text-slate-500 line-clamp-2">
                                {product.description}
                              </p>
                            )}

                            <div>
                              <div className="text-[11px] font-medium text-slate-500 mb-1.5">
                                Beden &amp; Renk Seçimi
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {product.variants.map((v) => {
                                  const isSelected = chosen?.id === v.id;
                                  const outOfStock = v.stock <= 0;
                                  return (
                                    <button
                                      key={v.id}
                                      type="button"
                                      disabled={outOfStock}
                                      onClick={() =>
                                        setSelectedVariants((prev) => ({
                                          ...prev,
                                          [product.id]: v.id,
                                        }))
                                      }
                                      className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                                        outOfStock
                                          ? 'bg-slate-50 text-slate-300 border-slate-200 line-through cursor-not-allowed'
                                          : isSelected
                                            ? 'bg-slate-900 text-white border-slate-900'
                                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                                      }`}
                                    >
                                      {v.size} · {v.color}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="px-4 pb-4 pt-1 flex items-center justify-between gap-3">
                          <span className="text-xs font-mono text-slate-500">
                            {totalStock > 0 && chosen
                              ? `Stok: ${chosen.stock} adet`
                              : 'Stok tükendi'}
                          </span>
                          <button
                            type="button"
                            disabled={!chosen || chosen.stock <= 0}
                            onClick={() => handleAddToCart(product)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Sepete Ekle</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Cart & Checkout Panel */}
            <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 lg:sticky lg:top-22">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-teal-700" />
                  <span>Sipariş Sepetim ({totalCartUnits})</span>
                </h2>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="text-xs text-slate-500 hover:text-red-600"
                  >
                    Temizle
                  </button>
                )}
              </div>

              {cart.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  Sepetinizde henüz ürün bulunmuyor. Soldaki ürünlerden beden ve renk seçerek sepete ekleyebilirsiniz.
                </p>
              ) : (
                <form onSubmit={handleCheckoutSubmit} className="space-y-4">
                  <div className="divide-y divide-slate-100">
                    {cart.map((item) => (
                      <div
                        key={`${item.productId}_${item.variantId}`}
                        className="py-3 flex items-start justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {item.productName}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {item.size} · {item.color} · {formatTRY(item.unitPrice)}
                          </div>
                          <div className="flex items-center gap-1.5 mt-2">
                            <button
                              type="button"
                              onClick={() =>
                                updateCartQty(item.productId, item.variantId, -1)
                              }
                              className="w-6 h-6 border border-slate-200 rounded flex items-center justify-center text-slate-600 hover:bg-slate-50"
                              aria-label="Adet azalt"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="font-mono text-xs w-6 text-center">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateCartQty(item.productId, item.variantId, 1)
                              }
                              disabled={item.quantity >= item.maxStock}
                              className="w-6 h-6 border border-slate-200 rounded flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                              aria-label="Adet artır"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        <div className="text-right shrink-0 space-y-2">
                          <div className="font-mono tabular-nums text-xs font-semibold text-slate-900">
                            {formatTRY(item.unitPrice * item.quantity)}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              updateCartQty(
                                item.productId,
                                item.variantId,
                                -item.quantity
                              )
                            }
                            className="text-slate-400 hover:text-red-600 p-1"
                            aria-label="Sepetten çıkar"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-3 border-t border-slate-100 pt-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Ödeme Tercihi
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {(['Kapıda Ödeme', 'Havale / EFT'] as const).map((method) => (
                          <button
                            key={method}
                            type="button"
                            onClick={() => setPaymentMethod(method)}
                            className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                              paymentMethod === method
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            {method}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Teslimat Adresi / Notunuz
                      </label>
                      <textarea
                        rows={2}
                        value={orderNotes}
                        onChange={(e) => setOrderNotes(e.target.value)}
                        maxLength={400}
                        placeholder="Açık adresiniz veya sipariş notunuz..."
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                      />
                    </div>
                  </div>

                  {orderError && (
                    <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">
                      {orderError}
                    </div>
                  )}

                  <div className="border-t border-slate-200 pt-3 flex items-center justify-between text-sm font-bold text-slate-900">
                    <span>Toplam Tutar</span>
                    <span className="font-mono tabular-nums text-base">
                      {formatTRY(cartTotal)}
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={placingOrder}
                    className="w-full py-2.5 px-4 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors"
                  >
                    {placingOrder ? 'Sipariş Gönderiliyor...' : 'Siparişi Tamamla'}
                  </button>
                </form>
              )}
            </aside>
          </div>
        )}

        {activeTab === 'orders' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Member Orders */}
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                  <PackageCheck className="w-4 h-4 text-teal-700" />
                  <span>Siparişlerim ({orders.length})</span>
                </h2>
              </div>

              {loading ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  Siparişleriniz yükleniyor...
                </div>
              ) : orders.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500 space-y-2">
                  <p>Hesabınıza tanımlı sipariş kaydı henüz bulunmuyor.</p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('shop')}
                    className="text-xs font-semibold text-teal-700 hover:underline"
                  >
                    Mağaza ürünlerini incele
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="border border-slate-200 rounded-lg p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                        <div>
                          <div className="font-mono font-bold text-slate-900">
                            {ord.orderNo}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {formatDateTime(ord.createdAt)} · {ord.paymentStatus}
                          </div>
                        </div>
                        <span
                          className={`text-xs font-semibold ${
                            ord.status === 'İptal Edildi'
                              ? 'text-red-600'
                              : ord.status === 'Teslim Edildi'
                                ? 'text-emerald-700'
                                : 'text-teal-700'
                          }`}
                        >
                          {ord.status}
                        </span>
                      </div>

                      <div className="divide-y divide-slate-100 text-sm">
                        {ord.items.map((it, i) => (
                          <div key={i} className="py-1.5 flex justify-between gap-3">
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

                      {ord.notes && (
                        <div className="text-xs text-slate-500 bg-slate-50 rounded px-2.5 py-1.5">
                          Not: {ord.notes}
                        </div>
                      )}

                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                        <div className="text-sm font-semibold text-slate-900">
                          Toplam:{' '}
                          <span className="font-mono tabular-nums">
                            {formatTRY(ord.totalAmount)}
                          </span>
                        </div>

                        {ord.status !== 'İptal Edildi' && (
                          <button
                            type="button"
                            onClick={() => openReturnModal(ord)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-md transition-colors"
                          >
                            <Undo2 className="w-3.5 h-3.5" />
                            <span>İade Talebi Oluştur</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Order Tracking Box */}
            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                <Search className="w-4 h-4 text-teal-700" />
                <span>Sipariş Kodu Sorgula</span>
              </h2>

              <form onSubmit={handleTrackOrder} className="space-y-3">
                {trackingError && (
                  <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">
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
                    placeholder="Örn: B360-1001"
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
                <div className="pt-4 border-t border-slate-200 space-y-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-slate-900">
                      {trackedOrder.orderNo}
                    </span>
                    <span className="text-xs font-semibold text-teal-700">
                      {trackedOrder.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {trackedOrder.channel} · {trackedOrder.paymentStatus}
                  </div>
                  <div className="flex justify-between font-semibold text-slate-900 pt-1">
                    <span>Tutar</span>
                    <span className="font-mono tabular-nums">
                      {formatTRY(trackedOrder.totalAmount)}
                    </span>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'account' && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Üyelik Bilgilerim
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                İletişim ve teslimat bilgilerinizi buradan güncelleyebilirsiniz.
              </p>
            </div>

            {profileError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">
                {profileError}
              </div>
            )}

            {profileSaved && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs rounded-lg flex items-center gap-2">
                <Check className="w-4 h-4" />
                <span>Üyelik bilgileriniz güncellendi.</span>
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kullanıcı Adı
                  </label>
                  <input
                    type="text"
                    disabled
                    value={`@${username || ''}`}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-100 text-slate-500 border border-slate-200 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Ad Soyad
                  </label>
                  <input
                    type="text"
                    required
                    value={profileFullName}
                    onChange={(e) => setProfileFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1 flex items-center gap-1">
                    <Phone className="w-3 h-3" />
                    <span>Telefon</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1 flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    <span>Şehir</span>
                  </label>
                  <input
                    type="text"
                    value={profileCity}
                    onChange={(e) => setProfileCity(e.target.value)}
                    placeholder="Örn: İstanbul"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Instagram Kullanıcı Adı (İsteğe bağlı)
                  </label>
                  <input
                    type="text"
                    value={profileInstagram}
                    onChange={(e) => setProfileInstagram(e.target.value)}
                    placeholder="@kullaniciadi"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors"
                >
                  {savingProfile ? 'Kaydediliyor...' : 'Bilgileri Güncelle'}
                </button>
              </div>
            </form>
          </section>
        )}
      </main>

      {/* Customer Return Request Modal */}
      {returnTargetOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  İade Talebi Oluştur
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sipariş No:{' '}
                  <span className="font-mono font-semibold text-slate-800">
                    {returnTargetOrder.orderNo}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReturnTargetOrder(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {returnError && (
              <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">
                {returnError}
              </div>
            )}

            <form onSubmit={handleSubmitReturn} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  İade Edilecek Ürün
                </label>
                <select
                  value={returnItemKey}
                  onChange={(e) => {
                    setReturnItemKey(e.target.value);
                    setReturnQty(1);
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {returnTargetOrder.items.map((it) => (
                    <option
                      key={`${it.productId}::${it.variantId}`}
                      value={`${it.productId}::${it.variantId}`}
                    >
                      {it.productName} ({it.size} · {it.color}) — {it.quantity} adet
                    </option>
                  ))}
                </select>
              </div>

              {selectedReturnItem && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    İade Adedi (Maks. {selectedReturnItem.quantity})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={selectedReturnItem.quantity}
                    value={returnQty}
                    onChange={(e) =>
                      setReturnQty(
                        Math.max(
                          1,
                          Math.min(
                            selectedReturnItem.quantity,
                            Number(e.target.value) || 1
                          )
                        )
                      )
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  İade Nedeni
                </label>
                <textarea
                  rows={3}
                  required
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  maxLength={300}
                  placeholder="Örn: Beden uyumsuzluğu, ürün beklentimden farklı..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setReturnTargetOrder(null)}
                  className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  disabled={submittingReturn}
                  className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg"
                >
                  {submittingReturn ? 'Gönderiliyor...' : 'Talebi Gönder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <footer className="border-t border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-4 text-center text-xs text-slate-400">
        © {new Date().getFullYear()} Butik360
      </footer>
    </div>
  );
}
