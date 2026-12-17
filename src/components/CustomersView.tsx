import { useMemo, useState } from 'react';
import { Check, Plus, Search } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Order } from '../types/butikos';
import { buildCustomerSummaries } from '../utils/calculations';
import { formatNumber, formatShortDate, formatTRY } from '../utils/formatters';
import { NewCustomerModal } from './NewCustomerModal';

interface CustomersViewProps {
  externalOpenCreate?: boolean;
  onConsumeExternalCreate?: () => void;
  onSelectOrder: (order: Order) => void;
}

export function CustomersView({
  externalOpenCreate,
  onConsumeExternalCreate,
  onSelectOrder,
}: CustomersViewProps) {
  const { customers, orders, returns, updateCustomer } = useStore();
  const [search, setSearch] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const summaries = useMemo(
    () =>
      buildCustomerSummaries(customers, orders, returns).sort(
        (a, b) => b.totalSpent - a.totalSpent
      ),
    [customers, orders, returns]
  );

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    summaries[0]?.customer.id ?? ''
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return summaries;
    return summaries.filter(
      (s) =>
        s.customer.name.toLowerCase().includes(q) ||
        s.customer.phone.toLowerCase().includes(q) ||
        (s.customer.instagramHandle?.toLowerCase().includes(q) ?? false) ||
        (s.customer.city?.toLowerCase().includes(q) ?? false)
    );
  }, [summaries, search]);

  const activeSummary =
    summaries.find((s) => s.customer.id === selectedCustomerId) ??
    filtered[0] ??
    null;

  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [noteSaved, setNoteSaved] = useState(false);

  const currentNote =
    noteDraft !== null ? noteDraft : activeSummary?.customer.notes ?? '';

  const showModal = isCreating || Boolean(externalOpenCreate);

  const closeModal = () => {
    setIsCreating(false);
    onConsumeExternalCreate?.();
  };

  const stats = useMemo(() => {
    const repeatCustomers = summaries.filter((s) => s.validOrderCount >= 2).length;
    const totalSpentAll = summaries.reduce((acc, s) => acc + s.totalSpent, 0);
    const avgLtv = summaries.length > 0 ? totalSpentAll / summaries.length : 0;
    return {
      totalCustomers: summaries.length,
      repeatCustomers,
      totalSpentAll,
      avgLtv,
    };
  }, [summaries]);

  const handleSaveNote = () => {
    if (!activeSummary) return;
    updateCustomer({
      ...activeSummary.customer,
      notes: currentNote.trim() || undefined,
    });
    setNoteDraft(null);
    setNoteSaved(true);
    setTimeout(() => setNoteSaved(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Müşteri Yönetimi
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Mağazanızdan alışveriş yapan müşterilerin iletişim bilgilerini, sipariş geçmişlerini ve toplam harcamalarını inceleyin.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreating(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Yeni Müşteri Ekle</span>
        </button>
      </div>

      {/* Overview bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Toplam Müşteri</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatNumber(stats.totalCustomers)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Sadık Müşteri (2+ Sipariş)</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-teal-700">
            {formatNumber(stats.repeatCustomers)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Toplam Net Müşteri Harcaması</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatTRY(stats.totalSpentAll)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Ortalama Müşteri Değeri</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatTRY(stats.avgLtv)}
          </div>
        </div>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="İsim, telefon, Instagram veya şehir ara..."
          className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
        />
      </div>

      {/* Master-Detail Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Directory Table */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              {customers.length === 0
                ? 'Henüz müşteri kaydı bulunmuyor. Sipariş eklediğinizde müşteriler burada otomatik listelenir.'
                : 'Aramanıza uygun müşteri bulunamadı.'}
            </div>
          ) : (
            <div className="w-full overflow-x-auto overscroll-x-contain">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Müşteri</th>
                    <th className="py-3 px-4">İletişim</th>
                    <th className="py-3 px-4 text-right">Sipariş</th>
                    <th className="py-3 px-4 text-right">Toplam Harcama</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((s) => {
                    const isSelected = activeSummary?.customer.id === s.customer.id;
                    return (
                      <tr
                        key={s.customer.id}
                        onClick={() => {
                          setSelectedCustomerId(s.customer.id);
                          setNoteDraft(null);
                          setNoteSaved(false);
                        }}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-slate-100/80' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">
                            {s.customer.name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {s.customer.instagramHandle || s.customer.city || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono text-xs text-slate-700 tabular-nums">
                            {s.customer.phone}
                          </div>
                          {s.customer.city && (
                            <div className="text-[11px] text-slate-500">
                              {s.customer.city}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {s.validOrderCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatTRY(s.totalSpent)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Selected Customer Profile & Order History */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
          {activeSummary ? (
            <>
              <div className="border-b border-slate-200 pb-4">
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {activeSummary.customer.name}
                </h3>
                <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                  <span className="font-mono tabular-nums">
                    {activeSummary.customer.phone}
                  </span>
                  {activeSummary.customer.instagramHandle && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{activeSummary.customer.instagramHandle}</span>
                    </>
                  )}
                  {activeSummary.customer.city && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{activeSummary.customer.city}</span>
                    </>
                  )}
                </div>
              </div>

              {/* Customer Spend Metrics */}
              <div className="grid grid-cols-3 gap-3 text-left">
                <div>
                  <div className="text-[11px] text-slate-500">Toplam Harcama</div>
                  <div className="mt-0.5 font-mono tabular-nums font-bold text-slate-900 text-sm sm:text-base">
                    {formatTRY(activeSummary.totalSpent)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Ort. Sepet</div>
                  <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900 text-sm sm:text-base">
                    {formatTRY(activeSummary.averageOrderValue)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Son Sipariş</div>
                  <div className="mt-0.5 font-mono tabular-nums text-slate-700 text-xs sm:text-sm">
                    {activeSummary.lastOrderDate
                      ? formatShortDate(activeSummary.lastOrderDate)
                      : '-'}
                  </div>
                </div>
              </div>

              {/* Editable Customer Note */}
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <label className="block text-xs font-medium text-slate-700">
                  Müşteri Notu
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={currentNote}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Beden tercihi, özel not ekleyin..."
                    className="flex-1 px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={handleSaveNote}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                  >
                    {noteSaved ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Kaydedildi</span>
                      </>
                    ) : (
                      <span>Kaydet</span>
                    )}
                  </button>
                </div>
              </div>

              {/* Order History */}
              <div className="border-t border-slate-200 pt-4">
                <h4 className="text-xs font-semibold text-slate-500 mb-3">
                  Sipariş Geçmişi ({activeSummary.orders.length})
                </h4>

                {activeSummary.orders.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Bu müşteriye ait henüz sipariş kaydı yok.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                    {activeSummary.orders.map((order) => (
                      <button
                        key={order.id}
                        type="button"
                        onClick={() => onSelectOrder(order)}
                        className="w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-slate-900">
                              {order.orderNo}
                            </span>
                            <span className="text-slate-400" aria-hidden="true">·</span>
                            <span className="text-slate-600">{order.channel}</span>
                            <span className="text-slate-400" aria-hidden="true">·</span>
                            <span
                              className={
                                order.status === 'İptal Edildi'
                                  ? 'text-red-600'
                                  : order.status === 'Teslim Edildi'
                                    ? 'text-emerald-700'
                                    : 'text-amber-700'
                              }
                            >
                              {order.status}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {order.items.map((i) => i.productName).join(', ')}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                            {formatTRY(order.totalAmount)}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-400">
                            {formatShortDate(order.createdAt)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="text-sm text-slate-500">
              Detaylarını görmek için listeden bir müşteri seçin.
            </div>
          )}
        </section>
      </div>

      {showModal && <NewCustomerModal onClose={closeModal} />}
    </div>
  );
}
