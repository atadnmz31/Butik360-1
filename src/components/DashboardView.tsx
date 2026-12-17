import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  MessageSquare,
  Plus,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { NavSection, Order, TimePeriod } from '../types/butikos';
import { computeDashboardMetrics } from '../utils/calculations';
import { formatDateTime, formatNumber, formatPercent, formatTRY } from '../utils/formatters';
import { ProductThumbnail } from './ProductThumbnail';
import { SalesProfitChart } from './SalesProfitChart';

interface DashboardViewProps {
  onNavigate: (section: NavSection) => void;
  onSelectOrder: (order: Order) => void;
}

export function DashboardView({ onNavigate, onSelectOrder }: DashboardViewProps) {
  const { products, orders, returns, messages, adjustVariantStock } = useStore();
  const [period, setPeriod] = useState<TimePeriod>('monthly');

  const metrics = useMemo(
    () => computeDashboardMetrics(products, orders, returns, period),
    [products, orders, returns, period]
  );

  const unreadMessages = useMemo(() => {
    let whatsapp = 0;
    let instagram = 0;
    for (const t of messages) {
      if (t.channel === 'WhatsApp') whatsapp += t.unreadCount;
      else instagram += t.unreadCount;
    }
    return {
      total: whatsapp + instagram,
      whatsapp,
      instagram,
      latest: [...messages]
        .sort(
          (a, b) =>
            new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
        )
        .slice(0, 3),
    };
  }, [messages]);

  const periodLabel =
    period === 'daily'
      ? 'Bugün'
      : period === 'weekly'
        ? 'Son 7 Gün'
        : 'Son 30 Gün';

  const recentOrders = useMemo(
    () =>
      [...orders]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 6),
    [orders]
  );

  return (
    <div className="space-y-6">
      {/* Top header & time filter */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            İşletme Özeti
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Tüm kanallardaki satış, stok ve kârlılık performansınız canlı hesaplanır.
          </p>
        </div>

        {/* Interactive segmented filter control */}
        <div
          className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg self-start sm:self-auto"
          role="group"
          aria-label="Zaman aralığı filtresi"
        >
          {(
            [
              { id: 'daily', label: 'Günlük' },
              { id: 'weekly', label: 'Haftalık' },
              { id: 'monthly', label: 'Aylık' },
            ] as const
          ).map((opt) => {
            const active = period === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Row 1: Daily / Weekly / Monthly Always-Visible Sales Strip */}
      <section
        aria-label="Dönemsel satış özeti"
        className="grid grid-cols-1 md:grid-cols-3 bg-white border border-slate-200 rounded-xl divide-y md:divide-y-0 md:divide-x divide-slate-200"
      >
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Günlük Toplam Satış · Bugün</div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatTRY(metrics.dailyTotalSales)}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Haftalık Toplam Satış · Son 7 Gün</div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatTRY(metrics.weeklyTotalSales)}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Aylık Toplam Satış · Son 30 Gün</div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatTRY(metrics.monthlyTotalSales)}
          </div>
        </div>
      </section>

      {/* Row 2: 4-Column Period KPI Grid */}
      <section
        aria-label="Seçili dönem metrikleri"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            Net Kazanç · {periodLabel}
          </div>
          <div
            className={`mt-2 font-display text-2xl font-bold font-mono tabular-nums ${
              metrics.periodNetProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {formatTRY(metrics.periodNetProfit)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            Kâr marjı: {formatPercent(metrics.periodMarginPercent)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            Toplam Gider · {periodLabel}
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatTRY(metrics.periodTotalExpenses + metrics.periodRefunds)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            Maliyet + kargo + reklam + iade
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            Toplam Sipariş Sayısı · {periodLabel}
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatNumber(metrics.periodOrdersCount)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            İptal edilmeyen geçerli siparişler
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            Satılan Ürün Sayısı · {periodLabel}
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatNumber(metrics.periodUnitsSold)} adet
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            Tüm varyant ve kategoriler toplamı
          </div>
        </div>
      </section>

      {/* Row 3: Focal Chart + Channel Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Satış ve Kazanç Grafiği
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {periodLabel} dönemi ciro, toplam gider ve net kazanç dağılımı
              </p>
            </div>
          </div>
          <SalesProfitChart data={metrics.chartSeries} />
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Kanal Performansı
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {periodLabel} sipariş kaynakları
            </p>

            <div className="mt-5 space-y-4">
              {metrics.channelBreakdown.map((ch) => (
                <div key={ch.channel} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800">{ch.channel}</span>
                    <span className="font-mono tabular-nums text-slate-900 font-medium">
                      {formatTRY(ch.revenue)}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-slate-900 transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(0, ch.share))}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
                    <span>{ch.orders} sipariş</span>
                    <span>{formatPercent(ch.share)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <span>Tüm Siparişleri Görüntüle</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      </div>

      {/* Row 4: Top Selling Products + Low Stock Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Selling Products */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                En Çok Satan Ürünler
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">{periodLabel} satış sıralaması</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('profitability')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
            >
              Kâr Analizi
            </button>
          </div>

          {metrics.topProducts.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Seçili dönemde henüz ürün satışı bulunmuyor.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {metrics.topProducts.map((item, index) => (
                <div
                  key={item.productId}
                  className="py-3 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-mono tabular-nums text-slate-400 w-4 shrink-0">
                      0{index + 1}
                    </span>
                    <ProductThumbnail src={item.imageUrl} alt={item.name} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {item.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {item.category} ·{' '}
                        <span className="font-mono tabular-nums">{item.unitsSold} adet</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                      {formatTRY(item.revenue)}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-emerald-700">
                      +{formatTRY(item.netProfit)} net
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Low Stock Alerts */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Azalan Stok Uyarıları
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Kritik eşik altındaki beden ve renk seçenekleri
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
            >
              Stok Yönetimi
            </button>
          </div>

          {metrics.lowStockAlerts.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Tüm ürün varyantlarının stok seviyeleri güvenli aralıkta.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {metrics.lowStockAlerts.slice(0, 6).map((alert) => {
                const isOut = alert.stock === 0;
                return (
                  <div
                    key={alert.variantId}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ProductThumbnail
                        src={alert.imageUrl}
                        alt={alert.productName}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {alert.productName}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                          <span>{alert.size}</span>
                          <span aria-hidden="true">·</span>
                          <span>{alert.color}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              isOut ? 'text-red-600' : 'text-amber-700'
                            }`}
                          >
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>
                              {isOut
                                ? 'Stok Tükendi'
                                : `Son ${alert.stock} adet`}
                            </span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        adjustVariantStock(alert.productId, alert.variantId, 5)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                      title="Hızlı 5 adet stok ekle"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>5 Ekle</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Row 4.5: WhatsApp & Instagram Incoming Messages Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-display text-base font-semibold text-slate-900">
                WhatsApp &amp; Instagram Gelen Mesajlar
              </h3>
              {unreadMessages.total > 0 && (
                <span className="px-2 py-0.5 text-[11px] font-mono font-bold text-white bg-teal-700 rounded-full">
                  {unreadMessages.total} okunmamış
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {unreadMessages.latest.length > 0
                ? `WhatsApp (${unreadMessages.whatsapp} okunmamış) ve Instagram DM (${unreadMessages.instagram} okunmamış) — son mesaj: ${unreadMessages.latest[0].senderName}`
                : 'WhatsApp ve Instagram DM kanallarından gelen müşteri mesajlarını burada görüp siparişe dönüştürebilirsiniz.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('messages')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors whitespace-nowrap self-start md:self-auto"
        >
          <span>Mesaj Kutusu</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </section>

      {/* Row 5: Recent Orders Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Son Siparişler
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tüm satış kanallarından gelen en güncel sipariş hareketleri
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
          >
            Tümünü Gör
          </button>
        </div>

        <div className="w-full overflow-x-auto overscroll-x-contain">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 px-5">Sipariş No</th>
                <th className="py-3 px-4">Müşteri</th>
                <th className="py-3 px-4">Kanal</th>
                <th className="py-3 px-4">Ürün Özeti</th>
                <th className="py-3 px-4">Tarih</th>
                <th className="py-3 px-4">Durum</th>
                <th className="py-3 px-5 text-right">Tutar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {recentOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-5 text-center text-sm text-slate-500">
                    Henüz sipariş kaydı bulunmuyor. İlk siparişiniz geldiğinde burada görüntülenecektir.
                  </td>
                </tr>
              ) : (
                recentOrders.map((order) => {
                  const totalItems = order.items.reduce((s, i) => s + i.quantity, 0);
                  const statusColor =
                    order.status === 'Teslim Edildi'
                      ? 'text-emerald-700'
                      : order.status === 'Kargolandı'
                        ? 'text-sky-700'
                        : order.status === 'İptal Edildi'
                          ? 'text-red-600'
                          : 'text-amber-700';
                  return (
                    <tr
                      key={order.id}
                      onClick={() => onSelectOrder(order)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-5 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {order.orderNo}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-900">{order.customerName}</div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          {order.customerPhone}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {order.channel}
                      </td>
                      <td className="py-3 px-4 text-slate-700 max-w-[240px] truncate">
                        {order.items[0]?.productName}
                        {order.items.length > 1 ? ` +${order.items.length - 1} ürün` : ''} (
                        {totalItems} adet)
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                        {formatDateTime(order.createdAt)}
                      </td>
                      <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${statusColor}`}>
                        {order.status}
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatTRY(order.totalAmount)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
