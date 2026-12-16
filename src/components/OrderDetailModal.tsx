import { Undo2, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Order, OrderStatus, PaymentStatus } from '../types/butikos';
import { calculateOrderFinancials } from '../utils/calculations';
import { formatDateTime, formatTRY } from '../utils/formatters';

interface OrderDetailModalProps {
  order: Order;
  onClose: () => void;
  onCreateReturnFromOrder: (order: Order) => void;
}

const ORDER_STATUSES: OrderStatus[] = [
  'Hazırlanıyor',
  'Kargolandı',
  'Teslim Edildi',
  'İptal Edildi',
];

const PAYMENT_STATUSES: PaymentStatus[] = [
  'Ödendi',
  'Kapıda Ödeme',
  'Bekliyor',
  'İade Edildi',
];

export function OrderDetailModal({
  order,
  onClose,
  onCreateReturnFromOrder,
}: OrderDetailModalProps) {
  const { orders, updateOrderStatus, updateOrderPaymentStatus } = useStore();
  const liveOrder = orders.find((o) => o.id === order.id) ?? order;
  const fin = calculateOrderFinancials(liveOrder);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-detail-title"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2
                id="order-detail-title"
                className="font-display text-lg font-bold text-slate-900 font-mono"
              >
                {liveOrder.orderNo}
              </h2>
              <span className="text-xs text-slate-500">
                · {liveOrder.channel} · {formatDateTime(liveOrder.createdAt)}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {liveOrder.customerName} · {liveOrder.customerPhone}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Status Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Sipariş Durumu
              </label>
              <select
                value={liveOrder.status}
                onChange={(e) =>
                  updateOrderStatus(liveOrder.id, e.target.value as OrderStatus)
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-medium"
              >
                {ORDER_STATUSES.map((s) => (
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
                value={liveOrder.paymentStatus}
                onChange={(e) =>
                  updateOrderPaymentStatus(liveOrder.id, e.target.value as PaymentStatus)
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-medium"
              >
                {PAYMENT_STATUSES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Items */}
          <div>
            <h3 className="text-xs font-semibold text-slate-500 mb-2">
              Satın Alınan Ürünler
            </h3>
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
              {liveOrder.items.map((it, idx) => (
                <div
                  key={`${it.productId}-${it.variantId}-${idx}`}
                  className="px-4 py-3 flex items-center justify-between gap-4 text-sm"
                >
                  <div>
                    <div className="font-medium text-slate-900">{it.productName}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {it.size} · {it.color} ·{' '}
                      <span className="font-mono tabular-nums">
                        {it.quantity} adet x {formatTRY(it.unitPrice)}
                      </span>
                    </div>
                  </div>
                  <div className="font-mono tabular-nums font-semibold text-slate-900">
                    {formatTRY(it.unitPrice * it.quantity)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Financial breakdown */}
          <div className="border-t border-slate-200 pt-4 space-y-2 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Tahsil Edilen Kargo</span>
              <span className="font-mono tabular-nums">
                {formatTRY(liveOrder.shippingFeeCharged)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Uygulanan İndirim</span>
              <span className="font-mono tabular-nums">
                -{formatTRY(liveOrder.discountAmount)}
              </span>
            </div>
            <div className="flex justify-between font-semibold text-slate-900 pt-1 border-t border-slate-100">
              <span>Sipariş Toplam Tutarı</span>
              <span className="font-mono tabular-nums">
                {formatTRY(liveOrder.totalAmount)}
              </span>
            </div>
            <div className="flex justify-between text-xs text-slate-500 pt-2">
              <span>Ürün Alış + Operasyonel Giderler</span>
              <span className="font-mono tabular-nums">-{formatTRY(fin.totalExpense)}</span>
            </div>
            <div className="flex justify-between text-sm font-semibold">
              <span>Gerçekleşen Net Kazanç</span>
              <span
                className={`font-mono tabular-nums ${
                  fin.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {formatTRY(fin.netProfit)}
              </span>
            </div>
          </div>

          {liveOrder.notes && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
              <span className="font-medium text-slate-800">Not: </span>
              {liveOrder.notes}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onCreateReturnFromOrder(liveOrder)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 bg-white hover:bg-slate-100 rounded-lg transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>İade Talebi Oluştur</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
}
