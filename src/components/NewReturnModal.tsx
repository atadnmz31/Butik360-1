import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Order, ReturnStatus } from '../types/butikos';
import { formatTRY } from '../utils/formatters';

interface NewReturnModalProps {
  preselectedOrder?: Order | null;
  onClose: () => void;
}

const RETURN_REASONS = [
  'Beden büyük geldi',
  'Beden küçük geldi',
  'Renk beklentiden farklı',
  'Kumaş / model beklentiyi karşılamadı',
  'Kargo gecikmesi',
  'Hasarlı / kusurlu ürün',
  'Diğer',
];

const RETURN_STATUSES: ReturnStatus[] = [
  'Talep Alındı',
  'İnceleniyor',
  'Onaylandı',
  'Tamamlandı',
  'Reddedildi',
];

export function NewReturnModal({ preselectedOrder, onClose }: NewReturnModalProps) {
  const { orders, createReturn } = useStore();
  const eligibleOrders = orders.filter((o) => o.status !== 'İptal Edildi');

  const [orderId, setOrderId] = useState(
    preselectedOrder?.id ?? eligibleOrders[0]?.id ?? ''
  );
  const selectedOrder = eligibleOrders.find((o) => o.id === orderId) ?? eligibleOrders[0];

  const [itemIndex, setItemIndex] = useState(0);
  const selectedItem = selectedOrder?.items[itemIndex] ?? selectedOrder?.items[0];

  const [quantity, setQuantity] = useState(1);
  const [reasonChoice, setReasonChoice] = useState(RETURN_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [refundAmount, setRefundAmount] = useState(
    String(selectedItem?.unitPrice ?? 0)
  );
  const [status, setStatus] = useState<ReturnStatus>('Talep Alındı');
  const [restocked, setRestocked] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (selectedItem) {
      setRefundAmount(String(selectedItem.unitPrice * quantity));
    }
  }, [selectedItem, quantity]);

  const handleOrderChange = (nextOrderId: string) => {
    setOrderId(nextOrderId);
    setItemIndex(0);
    setQuantity(1);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder || !selectedItem) {
      setError('Lütfen geçerli bir sipariş ve ürün seçin.');
      return;
    }

    const finalReason =
      reasonChoice === 'Diğer' ? customReason.trim() || 'Diğer' : reasonChoice;

    createReturn({
      orderId: selectedOrder.id,
      orderNo: selectedOrder.orderNo,
      customerId: selectedOrder.customerId,
      customerName: selectedOrder.customerName,
      productId: selectedItem.productId,
      productName: selectedItem.productName,
      variantId: selectedItem.variantId,
      variantLabel: `${selectedItem.size} · ${selectedItem.color}`,
      quantity: Math.max(1, Math.min(selectedItem.quantity, quantity)),
      reason: finalReason,
      refundAmount: Math.max(0, Number(refundAmount) || 0),
      status,
      restocked:
        restocked && (status === 'Onaylandı' || status === 'Tamamlandı'),
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-return-title"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 id="new-return-title" className="font-display text-lg font-bold text-slate-900">
            Yeni İade Talebi Oluştur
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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              İlgili Sipariş
            </label>
            <select
              value={orderId}
              onChange={(e) => handleOrderChange(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {eligibleOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.orderNo} — {o.customerName} ({formatTRY(o.totalAmount)})
                </option>
              ))}
            </select>
          </div>

          {selectedOrder && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  İade Edilecek Ürün
                </label>
                <select
                  value={itemIndex}
                  onChange={(e) => setItemIndex(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {selectedOrder.items.map((it, idx) => (
                    <option key={`${it.variantId}-${idx}`} value={idx}>
                      {it.productName} ({it.size} · {it.color}) — {it.quantity} adet
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Adet</label>
                <input
                  type="number"
                  min="1"
                  max={selectedItem?.quantity ?? 1}
                  value={quantity}
                  onChange={(e) =>
                    setQuantity(
                      Math.max(
                        1,
                        Math.min(selectedItem?.quantity ?? 1, Number(e.target.value) || 1)
                      )
                    )
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              İade Nedeni
            </label>
            <select
              value={reasonChoice}
              onChange={(e) => setReasonChoice(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {RETURN_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          {reasonChoice === 'Diğer' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Açıklama
              </label>
              <input
                type="text"
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder="İade nedenini yazın..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                İade Tutarı (TL)
              </label>
              <input
                type="number"
                min="0"
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                İade Durumu
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ReturnStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {RETURN_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={restocked}
              onChange={(e) => setRestocked(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-slate-900"
            />
            <span>İade onaylandığında / tamamlandığında ürünü stoka geri ekle</span>
          </label>
        </form>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200 rounded-lg"
          >
            İptal
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="px-5 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
          >
            İade Talebini Kaydet
          </button>
        </div>
      </div>
    </div>
  );
}
