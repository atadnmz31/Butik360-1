import { useMemo, useState } from 'react';
import { PackageCheck, Plus, Search } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Order, ReturnStatus } from '../types/butikos';
import { formatNumber, formatShortDate, formatTRY } from '../utils/formatters';
import { NewReturnModal } from './NewReturnModal';

interface ReturnsViewProps {
  externalOpenCreate?: boolean;
  preselectedOrder?: Order | null;
  onConsumeExternalCreate?: () => void;
}

const STATUS_FILTERS: Array<'Tümü' | ReturnStatus> = [
  'Tümü',
  'Talep Alındı',
  'İnceleniyor',
  'Onaylandı',
  'Tamamlandı',
  'Reddedildi',
];

export function ReturnsView({
  externalOpenCreate,
  preselectedOrder,
  onConsumeExternalCreate,
}: ReturnsViewProps) {
  const { returns, updateReturnStatus } = useStore();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Tümü' | ReturnStatus>('Tümü');
  const [isCreating, setIsCreating] = useState(false);

  const showModal = isCreating || Boolean(externalOpenCreate);

  const closeModal = () => {
    setIsCreating(false);
    onConsumeExternalCreate?.();
  };

  const stats = useMemo(() => {
    const pending = returns.filter(
      (r) => r.status === 'Talep Alındı' || r.status === 'İnceleniyor'
    ).length;
    const approvedAmount = returns
      .filter((r) => r.status === 'Onaylandı' || r.status === 'Tamamlandı')
      .reduce((s, r) => s + r.refundAmount, 0);
    const restockedCount = returns.filter((r) => r.restocked).length;
    return { total: returns.length, pending, approvedAmount, restockedCount };
  }, [returns]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...returns]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .filter((r) => {
        if (statusFilter !== 'Tümü' && r.status !== statusFilter) return false;
        if (!q) return true;
        return (
          r.returnNo.toLowerCase().includes(q) ||
          r.orderNo.toLowerCase().includes(q) ||
          r.customerName.toLowerCase().includes(q) ||
          r.productName.toLowerCase().includes(q) ||
          r.reason.toLowerCase().includes(q)
        );
      });
  }, [returns, search, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            İade Yönetimi
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Müşteri iade taleplerini, iade nedenlerini ve geri stok girişlerini takip edin.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreating(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Yeni İade Talebi</span>
        </button>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Toplam İade Kaydı</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatNumber(stats.total)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Bekleyen / İncelemede</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-amber-700">
            {formatNumber(stats.pending)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Onaylı İade Tutarı</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-red-600">
            {formatTRY(stats.approvedAmount)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Stoka Geri Alınan</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-emerald-700">
            {formatNumber(stats.restockedCount)} işlem
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="İade no, sipariş no, müşteri veya neden ara..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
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

      {/* Returns Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            Seçili filtrelere uygun iade kaydı bulunamadı.
          </div>
        ) : (
          <div className="w-full overflow-x-auto overscroll-x-contain">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">İade / Sipariş</th>
                  <th className="py-3 px-4">Müşteri</th>
                  <th className="py-3 px-4">Ürün & Varyant</th>
                  <th className="py-3 px-4">İade Nedeni</th>
                  <th className="py-3 px-4 text-right">İade Tutarı</th>
                  <th className="py-3 px-4">Stok İşlemi</th>
                  <th className="py-3 px-4">İade Durumu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((ret) => (
                  <tr key={ret.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono text-xs font-semibold text-slate-900">
                        {ret.returnNo} · {ret.orderNo}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                        {formatShortDate(ret.createdAt)}
                      </div>
                    </td>

                    <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {ret.customerName}
                    </td>

                    <td className="py-3 px-4 max-w-[220px]">
                      <div className="text-slate-900 truncate">{ret.productName}</div>
                      <div className="text-xs text-slate-500">
                        {ret.variantLabel} · {ret.quantity} adet
                      </div>
                    </td>

                    <td className="py-3 px-4 text-slate-600 max-w-[220px]">
                      <span className="line-clamp-2">{ret.reason}</span>
                    </td>

                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatTRY(ret.refundAmount)}
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap text-xs">
                      {ret.restocked ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <PackageCheck className="w-3.5 h-3.5" />
                          <span>Stoka Eklendi</span>
                        </span>
                      ) : ret.status === 'Reddedildi' ? (
                        <span className="text-slate-400">İade Reddedildi</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => updateReturnStatus(ret.id, 'Onaylandı', true)}
                          className="text-teal-700 hover:text-teal-800 font-medium underline underline-offset-2"
                        >
                          Onayla ve Stoka Ekle
                        </button>
                      )}
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap">
                      <select
                        value={ret.status}
                        onChange={(e) =>
                          updateReturnStatus(
                            ret.id,
                            e.target.value as ReturnStatus,
                            e.target.value === 'Onaylandı' || e.target.value === 'Tamamlandı'
                          )
                        }
                        aria-label={`${ret.returnNo} iade durumu`}
                        className={`text-xs font-medium border rounded-md px-2 py-1 ${
                          ret.status === 'Tamamlandı' || ret.status === 'Onaylandı'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : ret.status === 'Reddedildi'
                              ? 'bg-red-50 border-red-200 text-red-700'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                        }`}
                      >
                        <option value="Talep Alındı">Talep Alındı</option>
                        <option value="İnceleniyor">İnceleniyor</option>
                        <option value="Onaylandı">Onaylandı</option>
                        <option value="Tamamlandı">Tamamlandı</option>
                        <option value="Reddedildi">Reddedildi</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <NewReturnModal
          preselectedOrder={preselectedOrder}
          onClose={closeModal}
        />
      )}
    </div>
  );
}
