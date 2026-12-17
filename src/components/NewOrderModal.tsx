import React, { useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  OrderItem,
  OrderStatus,
  PaymentStatus,
  SalesChannel,
} from '../types/butikos';
import { getProductUnitExtraCosts } from '../utils/calculations';
import { formatTRY } from '../utils/formatters';

export interface OrderPrefill {
  customerName?: string;
  customerPhone?: string;
  instagramHandle?: string;
  channel?: SalesChannel;
  notes?: string;
}

interface NewOrderModalProps {
  onClose: () => void;
  prefill?: OrderPrefill | null;
}

const CHANNELS: SalesChannel[] = ['Instagram', 'WhatsApp', 'Web Sitesi', 'Manuel Satış'];
const STATUSES: OrderStatus[] = ['Hazırlanıyor', 'Kargolandı', 'Teslim Edildi', 'İptal Edildi'];
const PAYMENT_STATUSES: PaymentStatus[] = ['Ödendi', 'Kapıda Ödeme', 'Bekliyor'];

export function NewOrderModal({ onClose, prefill }: NewOrderModalProps) {
  const { products, customers, createOrder } = useStore();

  const [customerMode, setCustomerMode] = useState<'existing' | 'new'>('new');
  const [selectedCustomerId, setSelectedCustomerId] = useState(customers[0]?.id ?? '');
  const [customerName, setCustomerName] = useState(prefill?.customerName ?? '');
  const [customerPhone, setCustomerPhone] = useState(prefill?.customerPhone ?? '');
  const [instagramHandle, setInstagramHandle] = useState(prefill?.instagramHandle ?? '');
  const [city, setCity] = useState('İstanbul');

  const [channel, setChannel] = useState<SalesChannel>(prefill?.channel ?? 'Instagram');
  const [status, setStatus] = useState<OrderStatus>('Hazırlanıyor');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Ödendi');
  const [shippingFeeCharged, setShippingFeeCharged] = useState('0');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [notes, setNotes] = useState(prefill?.notes ?? '');

  // Line item builder
  const [pickProductId, setPickProductId] = useState(products[0]?.id ?? '');
  const pickedProduct = products.find((p) => p.id === pickProductId) ?? products[0];
  const [pickVariantId, setPickVariantId] = useState(
    pickedProduct?.variants[0]?.id ?? ''
  );
  const [pickQty, setPickQty] = useState(1);

  const [items, setItems] = useState<OrderItem[]>([]);
  const [error, setError] = useState('');

  const handleProductChange = (prodId: string) => {
    setPickProductId(prodId);
    const nextProd = products.find((p) => p.id === prodId);
    if (nextProd && nextProd.variants.length > 0) {
      setPickVariantId(nextProd.variants[0].id);
    }
  };

  const handleAddItem = () => {
    if (!pickedProduct) return;
    const variant =
      pickedProduct.variants.find((v) => v.id === pickVariantId) ??
      pickedProduct.variants[0];
    if (!variant) return;

    if (pickQty <= 0) return;

    setItems((prev) => {
      const existingIdx = prev.findIndex(
        (i) => i.productId === pickedProduct.id && i.variantId === variant.id
      );
      if (existingIdx >= 0) {
        return prev.map((it, idx) =>
          idx === existingIdx ? { ...it, quantity: it.quantity + pickQty } : it
        );
      }
      return [
        ...prev,
        {
          productId: pickedProduct.id,
          productName: pickedProduct.name,
          variantId: variant.id,
          size: variant.size,
          color: variant.color,
          quantity: pickQty,
          unitPrice: pickedProduct.salePrice,
          unitPurchaseCost: pickedProduct.purchasePrice,
          unitExtraCosts: getProductUnitExtraCosts(pickedProduct),
        },
      ];
    });
    setPickQty(1);
    setError('');
  };

  const removeItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const subtotal = useMemo(
    () => items.reduce((s, it) => s + it.unitPrice * it.quantity, 0),
    [items]
  );

  const totalAmount = Math.max(
    0,
    subtotal + (Number(shippingFeeCharged) || 0) - (Number(discountAmount) || 0)
  );

  const estimatedCosts = useMemo(
    () =>
      items.reduce(
        (s, it) => s + (it.unitPurchaseCost + it.unitExtraCosts) * it.quantity,
        0
      ),
    [items]
  );

  const estimatedNetProfit = totalAmount - estimatedCosts;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let finalName = customerName.trim();
    let finalPhone = customerPhone.trim();
    let custId: string | undefined;

    if (customerMode === 'existing') {
      const found = customers.find((c) => c.id === selectedCustomerId);
      if (!found) {
        setError('Lütfen kayıtlı bir müşteri seçin.');
        return;
      }
      custId = found.id;
      finalName = found.name;
      finalPhone = found.phone;
    } else {
      if (!finalName || !finalPhone) {
        setError('Müşteri adı ve telefon numarası zorunludur.');
        return;
      }
    }

    if (items.length === 0) {
      setError('Siparişe en az bir ürün eklemelisiniz.');
      return;
    }

    createOrder({
      customerId: custId,
      customerName: finalName,
      customerPhone: finalPhone,
      instagramHandle: instagramHandle.trim() || undefined,
      city: city.trim() || undefined,
      channel,
      status,
      paymentStatus,
      items,
      shippingFeeCharged: Math.max(0, Number(shippingFeeCharged) || 0),
      discountAmount: Math.max(0, Number(discountAmount) || 0),
      totalAmount,
      notes: notes.trim() || undefined,
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-order-title"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <h2 id="new-order-title" className="font-display text-lg font-bold text-slate-900">
            Yeni Sipariş Oluştur
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg">
              {error}
            </div>
          )}

          {/* Customer Selection */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-sm font-semibold text-slate-900">Müşteri Bilgileri</h3>
              <div className="inline-flex p-0.5 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setCustomerMode('new')}
                  className={`px-3 py-1 text-xs font-medium rounded-md ${
                    customerMode === 'new'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Yeni Müşteri
                </button>
                <button
                  type="button"
                  onClick={() => setCustomerMode('existing')}
                  className={`px-3 py-1 text-xs font-medium rounded-md ${
                    customerMode === 'existing'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Kayıtlı Müşteri
                </button>
              </div>
            </div>

            {customerMode === 'existing' ? (
              <select
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {c.phone} {c.city ? `(${c.city})` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Ad Soyad *"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Telefon (05XX XXX XX XX) *"
                  className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={instagramHandle}
                  onChange={(e) => setInstagramHandle(e.target.value)}
                  placeholder="Instagram Kullanıcı Adı (isteğe bağlı)"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Şehir"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            )}
          </div>

          {/* Order Channel & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-200 pt-5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Satış Kanalı
              </label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as SalesChannel)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Sipariş Durumu
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as OrderStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ödeme Durumu
              </label>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {PAYMENT_STATUSES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Product Picker */}
          <div className="border-t border-slate-200 pt-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Sipariş Ürünleri</h3>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-5">
                <label className="block text-xs text-slate-600 mb-1">Ürün</label>
                <select
                  value={pickProductId}
                  onChange={(e) => handleProductChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatTRY(p.salePrice)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-4">
                <label className="block text-xs text-slate-600 mb-1">Beden / Renk</label>
                <select
                  value={pickVariantId}
                  onChange={(e) => setPickVariantId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {pickedProduct?.variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.size} · {v.color} (Stok: {v.stock})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-1">
                <label className="block text-xs text-slate-600 mb-1">Adet</label>
                <input
                  type="number"
                  min="1"
                  value={pickQty}
                  onChange={(e) => setPickQty(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Ekle</span>
                </button>
              </div>
            </div>

            {items.length > 0 && (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                {items.map((it, idx) => (
                  <div
                    key={`${it.productId}-${it.variantId}`}
                    className="px-3 py-2.5 flex items-center justify-between gap-4 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{it.productName}</div>
                      <div className="text-xs text-slate-500">
                        {it.size} · {it.color} ·{' '}
                        <span className="font-mono tabular-nums">
                          {it.quantity} x {formatTRY(it.unitPrice)}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatTRY(it.unitPrice * it.quantity)}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        className="p-1 text-slate-400 hover:text-red-600"
                        aria-label="Ürünü çıkar"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Shipping, discount, notes & summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-200 pt-5">
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                Tahsil Edilen Kargo (TL)
              </label>
              <input
                type="number"
                min="0"
                value={shippingFeeCharged}
                onChange={(e) => setShippingFeeCharged(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">İndirim Tutarı (TL)</label>
              <input
                type="number"
                min="0"
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Sipariş Notu</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Örn: Hediye paketi..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </form>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-6 text-sm font-mono tabular-nums">
            <div>
              <span className="text-slate-500 font-sans text-xs">Toplam Tutar: </span>
              <span className="font-bold text-slate-900">{formatTRY(totalAmount)}</span>
            </div>
            <div>
              <span className="text-slate-500 font-sans text-xs">Tahmini Net Kâr: </span>
              <span
                className={`font-semibold ${
                  estimatedNetProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {formatTRY(estimatedNetProfit)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200 rounded-lg transition-colors"
            >
              İptal
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className="px-5 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
            >
              Siparişi Kaydet
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
