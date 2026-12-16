import { useMemo, useState } from 'react';
import { Eye, Plus, Search } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  Order,
  OrderStatus,
  PaymentStatus,
  SalesChannel,
} from '../types/butikos';
import { formatDateTime, formatNumber, formatTRY } from '../utils/formatters';
import { NewOrderModal } from './NewOrderModal';

interface OrdersViewProps {
  externalOpenCreate?: boolean;
  onConsumeExternalCreate?: () => void;
  onSelectOrder: (order: Order) => void;
}

const CHANNEL_FILTERS: Array<'Tümü' | SalesChannel> = [
  'Tümü',
  'Instagram',
  'WhatsApp',
  'Web Sitesi',
  'Manuel Satış',
];

const STATUS_FILTERS: Array<'Tümü' | OrderStatus> = [
  'Tümü',
  'Hazırlanıyor',
  'Kargolandı',
  'Teslim Edildi',
  'İptal Edildi',
];

export function OrdersView({
  externalOpenCreate,
  onConsumeExternalCreate,
  onSelectOrder,
}: OrdersViewProps) {
  const { orders, updateOrderStatus, updateOrderPaymentStatus } = useStore();

  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<'Tümü' | SalesChannel>('Tümü');
  const [statusFilter, setStatusFilter] = useState<'Tümü' | OrderStatus>('Tümü');
  const [isCreating, setIsCreating] = useState(false);

  const showNewModal = isCreating || Boolean(externalOpenCreate);

  const closeNewModal = () => {
    setIsCreating(false);
    onConsumeExternalCreate?.();
  };

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...orders]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .filter((o) => {
        if (channelFilter !== 'Tümü' && o.channel !== channelFilter) return false;
        if (statusFilter !== 'Tümü' && o.status !== statusFilter) return false;
        if (!q) return true;
        return (
          o.orderNo.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.toLowerCase().includes(q) ||
          o.items.some((i) => i.productName.toLowerCase().includes(q))
        );
      });
  }, [orders, search, channelFilter, statusFilter]);

  const summary = useMemo(() => {
    const valid = filteredOrders.filter((o) => o.status !== 'İptal Edildi');
    const preparing = filteredOrders.filter((o) => o.status === 'Hazırlanıyor').length;
    const shipped = filteredOrders.filter((o) => o.status === 'Kargolandı').length;
    const revenue = valid.reduce((s, o) => s + o.totalAmount, 0);
    return { count: filteredOrders.length, preparing, shipped, revenue };
  }, [filteredOrders]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Sipariş Yönetimi
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Instagram, WhatsApp, web sitesi ve mağaza içi siparişlerinizi tek ekrandan yönetin.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreating(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Yeni Sipariş Ekle</span>
        </button>
      </div>

      {/* Summary Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Listelenen Sipariş</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatNumber(summary.count)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Hazırlanan Sipariş</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-amber-700">
            {formatNumber(summary.preparing)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Kargodaki Sipariş</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-sky-700">
            {formatNumber(summary.shipped)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Geçerli Sipariş Cirosu</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatTRY(summary.revenue)}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Sipariş no, müşteri adı, telefon veya ürün ara..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
              {CHANNEL_FILTERS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannelFilter(ch)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    channelFilter === ch
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto w-fit max-w-full">
          {STATUS_FILTERS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredOrders.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            Seçili filtrelere uygun sipariş bulunamadı.
          </div>
        ) : (
          <div className="w-full overflow-x-auto overscroll-x-contain">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Sipariş</th>
                  <th className="py-3 px-4">Müşteri</th>
                  <th className="py-3 px-4">Kanal</th>
                  <th className="py-3 px-4">Ürünler</th>
                  <th className="py-3 px-4 text-right">Tutar</th>
                  <th className="py-3 px-4">Ödeme</th>
                  <th className="py-3 px-4">Sipariş Durumu</th>
                  <th className="py-3 px-4 text-right">Detay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredOrders.map((order) => {
                  const totalUnits = order.items.reduce((s, i) => s + i.quantity, 0);
                  return (
                    <tr key={order.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold text-slate-900">
                          {order.orderNo}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                          {formatDateTime(order.createdAt)}
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-900">{order.customerName}</div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          {order.customerPhone}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {order.channel}
                      </td>

                      <td className="py-3 px-4 max-w-[230px]">
                        <div className="truncate text-slate-900">
                          {order.items[0]?.productName}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          {totalUnits} adet
                          {order.items.length > 1 ? ` · ${order.items.length} kalem` : ''}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatTRY(order.totalAmount)}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <select
                          value={order.paymentStatus}
                          onChange={(e) =>
                            updateOrderPaymentStatus(
                              order.id,
                              e.target.value as PaymentStatus
                            )
                          }
                          aria-label={`${order.orderNo} ödeme durumu`}
                          className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-slate-700"
                        >
                          <option value="Ödendi">Ödendi</option>
                          <option value="Kapıda Ödeme">Kapıda Ödeme</option>
                          <option value="Bekliyor">Bekliyor</option>
                          <option value="İade Edildi">İade Edildi</option>
                        </select>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <select
                          value={order.status}
                          onChange={(e) =>
                            updateOrderStatus(order.id, e.target.value as OrderStatus)
                          }
                          aria-label={`${order.orderNo} sipariş durumu`}
                          className={`text-xs font-medium border rounded-md px-2 py-1 ${
                            order.status === 'Teslim Edildi'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : order.status === 'Kargolandı'
                                ? 'bg-sky-50 border-sky-200 text-sky-800'
                                : order.status === 'İptal Edildi'
                                  ? 'bg-red-50 border-red-200 text-red-700'
                                  : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}
                        >
                          <option value="Hazırlanıyor">Hazırlanıyor</option>
                          <option value="Kargolandı">Kargolandı</option>
                          <option value="Teslim Edildi">Teslim Edildi</option>
                          <option value="İptal Edildi">İptal Edildi</option>
                        </select>
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectOrder(order)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>İncele</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showNewModal && <NewOrderModal onClose={closeNewModal} />}
    </div>
  );
}
