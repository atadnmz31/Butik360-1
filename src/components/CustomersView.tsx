import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { AdminMemberInfo, Order } from '../types/butikos';
import { buildCustomerSummaries } from '../utils/calculations';
import {
  formatDateTime,
  formatNumber,
  formatShortDate,
  formatTRY,
} from '../utils/formatters';
import { NewCustomerModal } from './NewCustomerModal';

interface CustomersViewProps {
  externalOpenCreate?: boolean;
  onConsumeExternalCreate?: () => void;
  onSelectOrder: (order: Order) => void;
}

type DirectoryTab = 'customers' | 'members' | 'cancellations';

const CANCELLATION_REASON_PRESETS = [
  'Müşteri talebi',
  'Mükerrer / yanlış kayıt',
  'Pasif / kullanılmayan hesap',
  'Mağaza kurallarına aykırı kullanım',
];

function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function CustomersView({
  externalOpenCreate,
  onConsumeExternalCreate,
  onSelectOrder,
}: CustomersViewProps) {
  const {
    customers,
    members,
    cancelledMembers,
    orders,
    returns,
    updateCustomer,
    terminateMember,
    reloadStore,
  } = useStore();
  const [activeTab, setActiveTab] = useState<DirectoryTab>('customers');
  const [search, setSearch] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Membership termination modal state
  const [memberToCancel, setMemberToCancel] = useState<AdminMemberInfo | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelFeedback, setCancelFeedback] = useState<string | null>(null);

  const summaries = useMemo(
    () =>
      buildCustomerSummaries(customers, orders, returns).sort(
        (a, b) => b.totalSpent - a.totalSpent
      ),
    [customers, orders, returns]
  );

  // Map members by customerId and normalized phone so customer directory & member directory stay linked
  const memberByCustomerId = useMemo(() => {
    const byId = new Map<string, AdminMemberInfo>();
    const byPhone = new Map<string, AdminMemberInfo>();
    for (const m of members) {
      if (m.customerId) byId.set(m.customerId, m);
      const norm = normalizePhoneDigits(m.phone);
      if (norm) byPhone.set(norm, m);
    }
    return { byId, byPhone };
  }, [members]);

  const findMemberForCustomer = (customerId: string, phone: string) => {
    return (
      memberByCustomerId.byId.get(customerId) ||
      memberByCustomerId.byPhone.get(normalizePhoneDigits(phone)) ||
      null
    );
  };

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    summaries[0]?.customer.id ?? ''
  );
  const [selectedMemberId, setSelectedMemberId] = useState<string>(
    members[0]?.id ?? ''
  );

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return summaries;
    return summaries.filter((s) => {
      const linkedMember = findMemberForCustomer(s.customer.id, s.customer.phone);
      return (
        s.customer.name.toLowerCase().includes(q) ||
        s.customer.phone.toLowerCase().includes(q) ||
        (s.customer.instagramHandle?.toLowerCase().includes(q) ?? false) ||
        (s.customer.city?.toLowerCase().includes(q) ?? false) ||
        (linkedMember?.username.toLowerCase().includes(q) ?? false)
      );
    });
  }, [summaries, search, memberByCustomerId]);

  const sortedMembers = useMemo(
    () =>
      [...members].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [members]
  );

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sortedMembers;
    return sortedMembers.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q) ||
        (m.city?.toLowerCase().includes(q) ?? false) ||
        (m.instagramHandle?.toLowerCase().includes(q) ?? false) ||
        m.id.toLowerCase().includes(q) ||
        m.customerId.toLowerCase().includes(q)
    );
  }, [sortedMembers, search]);

  const filteredCancelledMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = [...cancelledMembers].sort(
      (a, b) => new Date(b.cancelledAt).getTime() - new Date(a.cancelledAt).getTime()
    );
    if (!q) return list;
    return list.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q) ||
        (m.city?.toLowerCase().includes(q) ?? false) ||
        (m.reason?.toLowerCase().includes(q) ?? false)
    );
  }, [cancelledMembers, search]);

  const activeSummary =
    summaries.find((s) => s.customer.id === selectedCustomerId) ??
    filteredCustomers[0] ??
    null;

  const activeCustomerLinkedMember = activeSummary
    ? findMemberForCustomer(activeSummary.customer.id, activeSummary.customer.phone)
    : null;

  const activeMember =
    sortedMembers.find((m) => m.id === selectedMemberId) ??
    filteredMembers[0] ??
    null;

  const activeMemberSummary = useMemo(() => {
    if (!activeMember) return null;
    const normPhone = normalizePhoneDigits(activeMember.phone);
    return (
      summaries.find(
        (s) =>
          s.customer.id === activeMember.customerId ||
          normalizePhoneDigits(s.customer.phone) === normPhone
      ) ?? null
    );
  }, [activeMember, summaries]);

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
      registeredMembers: members.length,
      cancelledMembersCount: cancelledMembers.length,
      repeatCustomers,
      totalSpentAll,
      avgLtv,
    };
  }, [summaries, members.length, cancelledMembers.length]);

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

  const handleRefresh = async () => {
    setRefreshing(true);
    await reloadStore();
    setRefreshing(false);
  };

  const openTerminateDialog = (member: AdminMemberInfo) => {
    setMemberToCancel(member);
    setCancelReason('');
  };

  const handleConfirmTerminate = async () => {
    if (!memberToCancel || cancelling) return;
    setCancelling(true);
    const targetName = memberToCancel.fullName;
    const targetUsername = memberToCancel.username;
    const ok = await terminateMember(memberToCancel.id, cancelReason.trim() || undefined);
    setCancelling(false);
    if (ok) {
      setMemberToCancel(null);
      setCancelReason('');
      setCancelFeedback(
        `${targetName} (@${targetUsername}) kullanıcısının üyeliği sonlandırıldı.`
      );
      setTimeout(() => setCancelFeedback(null), 5000);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Müşteri ve Üyelik Yönetimi
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Üye olan müşterilerin tüm üyelik bilgilerini inceleyin, sipariş geçmişlerini görün veya üyelikleri sonlandırın.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Yenile</span>
          </button>
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Yeni Müşteri Ekle</span>
          </button>
        </div>
      </div>

      {cancelFeedback && (
        <div className="flex items-center justify-between gap-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-sm">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{cancelFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setCancelFeedback(null)}
            className="text-emerald-700 hover:text-emerald-900"
            aria-label="Bildirimi kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Overview bar */}
      <div className="grid grid-cols-2 lg:grid-cols-5 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Toplam Müşteri</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatNumber(stats.totalCustomers)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Aktif Kayıtlı Üye</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-teal-700">
            {formatNumber(stats.registeredMembers)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">İptal Edilen Üyelik</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-red-700">
            {formatNumber(stats.cancelledMembersCount)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-slate-500">Sadık Müşteri (2+ Sipariş)</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatNumber(stats.repeatCustomers)}
          </div>
        </div>
        <div className="p-4 sm:p-5 col-span-2 lg:col-span-1">
          <div className="text-xs text-slate-500">Toplam Net Müşteri Harcaması</div>
          <div className="mt-1 font-display text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatTRY(stats.totalSpentAll)}
          </div>
        </div>
      </div>

      {/* Directory Tabs & Search */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="inline-flex flex-wrap bg-white border border-slate-200 rounded-lg p-1 self-start gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('customers')}
            className={`px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors ${
              activeTab === 'customers'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tüm Müşteriler ({summaries.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('members')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors ${
              activeTab === 'members'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Kayıtlı Üyeler ({members.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cancellations')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors ${
              activeTab === 'cancellations'
                ? 'bg-red-700 text-white'
                : 'text-red-700 hover:bg-red-50'
            }`}
          >
            <UserX className="w-3.5 h-3.5" />
            <span>Üyelik İptali ({cancelledMembers.length})</span>
          </button>
        </div>

        <div className="relative w-full md:max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              activeTab === 'cancellations'
                ? 'Üye adı, @kullanıcı adı, iptal nedeni ara...'
                : activeTab === 'members'
                  ? 'Üye adı, @kullanıcı adı, telefon, şehir ara...'
                  : 'İsim, @kullanıcı adı, telefon, Instagram ara...'
            }
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
          />
        </div>
      </div>

      {activeTab === 'cancellations' ? (
        /* Dedicated Membership Termination & Cancellation History Section */
        <div className="space-y-6">
          {/* Active Members Termination Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                  <UserX className="w-4 h-4 text-red-700" />
                  <span>Aktif Üyeliği Sonlandır</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Üyeliği sonlandırılan kullanıcının oturumu ve sisteme giriş yetkisi anında iptal edilir; geçmiş sipariş kayıtları korunur.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500">
                {filteredMembers.length} aktif üye
              </span>
            </div>

            {filteredMembers.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                {members.length === 0
                  ? 'Şu anda aktif kayıtlı müşteri üye bulunmuyor.'
                  : 'Aramanıza uygun aktif üye bulunamadı.'}
              </div>
            ) : (
              <div className="w-full overflow-x-auto overscroll-x-contain">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Üye Adı &amp; Kullanıcı Adı</th>
                      <th className="py-3 px-4">Telefon &amp; Şehir</th>
                      <th className="py-3 px-4">Instagram</th>
                      <th className="py-3 px-4">Üyelik Tarihi</th>
                      <th className="py-3 px-4 text-right">İşlem</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredMembers.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">
                            {m.fullName}
                          </div>
                          <div className="font-mono text-xs text-teal-700 mt-0.5">
                            @{m.username}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono text-xs text-slate-700 tabular-nums">
                            {m.phone}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {m.city || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {m.instagramHandle || '—'}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                          {formatDateTime(m.createdAt)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openTerminateDialog(m)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            <span>Üyeliğe Son Ver</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Cancelled Members History */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  İptal Edilen Üyelikler Geçmişi
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Yönetici tarafından üyeliği sonlandırılmış eski üyelerin kayıt arşivi.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500">
                {filteredCancelledMembers.length} kayıt
              </span>
            </div>

            {filteredCancelledMembers.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Henüz iptal edilmiş bir üyelik kaydı bulunmuyor.
              </div>
            ) : (
              <div className="w-full overflow-x-auto overscroll-x-contain">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Eski Üye &amp; Kullanıcı Adı</th>
                      <th className="py-3 px-4">Telefon &amp; Şehir</th>
                      <th className="py-3 px-4">İptal Nedeni</th>
                      <th className="py-3 px-4">İlk Kayıt</th>
                      <th className="py-3 px-4 text-right">İptal Tarihi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredCancelledMembers.map((cm) => (
                      <tr key={`${cm.id}_${cm.cancelledAt}`}>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">
                            {cm.fullName}
                          </div>
                          <div className="font-mono text-xs text-slate-500 mt-0.5">
                            @{cm.username}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono text-xs text-slate-700 tabular-nums">
                            {cm.phone}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {cm.city || '—'} {cm.instagramHandle ? `· ${cm.instagramHandle}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 max-w-xs">
                          {cm.reason || 'Neden belirtilmedi'}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                          {formatShortDate(cm.registeredAt)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-red-700 whitespace-nowrap">
                          {formatDateTime(cm.cancelledAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : activeTab === 'members' ? (
        /* Registered Members Full Directory */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredMembers.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                {members.length === 0
                  ? 'Sisteme henüz kayıt olmuş bir müşteri üye bulunmuyor.'
                  : 'Aramanıza uygun kayıtlı üye bulunamadı.'}
              </div>
            ) : (
              <div className="w-full overflow-x-auto overscroll-x-contain">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Üye Adı &amp; Kullanıcı Adı</th>
                      <th className="py-3 px-4">Telefon &amp; Şehir</th>
                      <th className="py-3 px-4">Instagram</th>
                      <th className="py-3 px-4 text-right">Kayıt Tarihi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredMembers.map((m) => {
                      const isSelected = activeMember?.id === m.id;
                      return (
                        <tr
                          key={m.id}
                          onClick={() => setSelectedMemberId(m.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-slate-100/80' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900">
                              {m.fullName}
                            </div>
                            <div className="font-mono text-xs text-teal-700 mt-0.5">
                              @{m.username}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-mono text-xs text-slate-700 tabular-nums">
                              {m.phone}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {m.city || 'Şehir belirtilmedi'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                            {m.instagramHandle || '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                            {formatShortDate(m.createdAt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Selected Member Complete Information Card */}
          <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
            {activeMember ? (
              <>
                <div className="border-b border-slate-200 pb-4 flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      {activeMember.fullName}
                    </h3>
                    <div className="font-mono text-xs font-medium text-teal-700 mt-0.5">
                      @{activeMember.username}
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Aktif Üye</span>
                  </div>
                </div>

                {/* Complete Member Registration Details */}
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-slate-500">
                    Tüm Üyelik Bilgileri
                  </h4>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                    <div>
                      <dt className="text-[11px] text-slate-500">Ad Soyad</dt>
                      <dd className="font-medium text-slate-900 mt-0.5">
                        {activeMember.fullName}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Kullanıcı Adı</dt>
                      <dd className="font-mono text-slate-900 mt-0.5">
                        @{activeMember.username}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Telefon Numarası</dt>
                      <dd className="font-mono tabular-nums text-slate-900 mt-0.5">
                        {activeMember.phone}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Şehir</dt>
                      <dd className="text-slate-900 mt-0.5">
                        {activeMember.city || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Instagram Hesabı</dt>
                      <dd className="text-slate-900 mt-0.5">
                        {activeMember.instagramHandle || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Üyelik Tarihi</dt>
                      <dd className="font-mono text-xs text-slate-900 mt-0.5">
                        {formatDateTime(activeMember.createdAt)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Üye Kayıt ID</dt>
                      <dd className="font-mono text-xs text-slate-700 mt-0.5 break-all">
                        {activeMember.id}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Müşteri Kayıt ID</dt>
                      <dd className="font-mono text-xs text-slate-700 mt-0.5 break-all">
                        {activeMember.customerId}
                      </dd>
                    </div>
                    <div className="sm:col-span-2 pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
                      <span className="text-slate-500">Parola Güvenliği</span>
                      <span className="font-mono text-slate-700">
                        Şifreli Saklanıyor (scrypt)
                      </span>
                    </div>
                  </dl>
                </div>

                {/* Linked Order Stats */}
                <div className="grid grid-cols-3 gap-3 border-t border-slate-200 pt-4">
                  <div>
                    <div className="text-[11px] text-slate-500">Geçerli Sipariş</div>
                    <div className="mt-0.5 font-mono tabular-nums font-bold text-slate-900 text-sm sm:text-base">
                      {activeMemberSummary?.validOrderCount ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Toplam Harcama</div>
                    <div className="mt-0.5 font-mono tabular-nums font-bold text-slate-900 text-sm sm:text-base">
                      {formatTRY(activeMemberSummary?.totalSpent ?? 0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Son Sipariş</div>
                    <div className="mt-0.5 font-mono tabular-nums text-slate-700 text-xs sm:text-sm">
                      {activeMemberSummary?.lastOrderDate
                        ? formatShortDate(activeMemberSummary.lastOrderDate)
                        : '—'}
                    </div>
                  </div>
                </div>

                {/* Terminate Membership Action */}
                <div className="border-t border-slate-200 pt-4 flex items-center justify-between gap-3">
                  <div className="text-xs text-slate-500">
                    Giriş yetkisini kalıcı olarak kapatmak için üyeliği sonlandırın.
                  </div>
                  <button
                    type="button"
                    onClick={() => openTerminateDialog(activeMember)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <UserX className="w-3.5 h-3.5" />
                    <span>Üyeliğe Son Ver</span>
                  </button>
                </div>

                {/* Linked Orders */}
                <div className="border-t border-slate-200 pt-4">
                  <h4 className="text-xs font-semibold text-slate-500 mb-3">
                    Üyenin Sipariş Geçmişi ({activeMemberSummary?.orders.length ?? 0})
                  </h4>
                  {!activeMemberSummary || activeMemberSummary.orders.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Bu üyeye ait henüz sipariş kaydı bulunmuyor.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                      {activeMemberSummary.orders.map((order) => (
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
                              <span className="text-slate-400" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-slate-600">{order.status}</span>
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
                Üyelik detaylarını incelemek için listeden bir üye seçin.
              </div>
            )}
          </section>
        </div>
      ) : (
        /* Master-Detail Grid for All Customers */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Directory Table */}
          <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredCustomers.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Aramanıza uygun müşteri bulunamadı.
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
                    {filteredCustomers.map((s) => {
                      const isSelected = activeSummary?.customer.id === s.customer.id;
                      const linkedMember = findMemberForCustomer(
                        s.customer.id,
                        s.customer.phone
                      );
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
                            <div className="font-medium text-slate-900 flex items-center gap-2 flex-wrap">
                              <span>{s.customer.name}</span>
                              {linkedMember && (
                                <span className="font-mono text-[11px] font-medium text-teal-700 bg-teal-50 border border-teal-200 px-1.5 py-0.5 rounded">
                                  @{linkedMember.username}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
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

          {/* Selected Customer Profile & Membership Info & Order History */}
          <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
            {activeSummary ? (
              <>
                <div className="border-b border-slate-200 pb-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      {activeSummary.customer.name}
                    </h3>
                    {activeCustomerLinkedMember && (
                      <span className="font-mono text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded">
                        @{activeCustomerLinkedMember.username}
                      </span>
                    )}
                  </div>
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

                {/* Linked Membership Account Details */}
                {activeCustomerLinkedMember && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-teal-700" />
                        <span>Üyelik Hesap Bilgileri</span>
                      </h4>
                      <button
                        type="button"
                        onClick={() => openTerminateDialog(activeCustomerLinkedMember)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 hover:text-red-800 hover:underline"
                      >
                        <UserX className="w-3 h-3" />
                        <span>Üyeliğe Son Ver</span>
                      </button>
                    </div>
                    <dl className="grid grid-cols-2 gap-2.5 text-xs">
                      <div>
                        <dt className="text-slate-500">Kullanıcı Adı</dt>
                        <dd className="font-mono font-medium text-slate-900 mt-0.5">
                          @{activeCustomerLinkedMember.username}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Üyelik Tarihi</dt>
                        <dd className="font-mono text-slate-900 mt-0.5">
                          {formatDateTime(activeCustomerLinkedMember.createdAt)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Kayıtlı Şehir</dt>
                        <dd className="text-slate-900 mt-0.5">
                          {activeCustomerLinkedMember.city || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Instagram</dt>
                        <dd className="text-slate-900 mt-0.5">
                          {activeCustomerLinkedMember.instagramHandle || '—'}
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}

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
                              <span className="text-slate-400" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-slate-600">{order.channel}</span>
                              <span className="text-slate-400" aria-hidden="true">
                                ·
                              </span>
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
      )}

      {showModal && <NewCustomerModal onClose={closeModal} />}

      {/* Membership Termination Confirmation Modal */}
      {memberToCancel && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center text-red-700 shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Üyeliğe Son Ver
                  </h3>
                  <p className="text-xs text-slate-500">
                    {memberToCancel.fullName} (@{memberToCancel.username})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMemberToCancel(null)}
                disabled={cancelling}
                className="text-slate-400 hover:text-slate-600 p-1"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600 space-y-1">
              <div>
                <span className="text-slate-500">Telefon:</span>{' '}
                <span className="font-mono text-slate-900">{memberToCancel.phone}</span>
              </div>
              {memberToCancel.city && (
                <div>
                  <span className="text-slate-500">Şehir:</span>{' '}
                  <span className="text-slate-900">{memberToCancel.city}</span>
                </div>
              )}
              <p className="pt-1.5 text-red-700 font-medium">
                Onayladığınızda bu kullanıcının aktif oturumu ve giriş yetkisi anında sonlandırılır. Geçmiş sipariş kayıtları muhasebe bütünlüğü için korunur.
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Üyelik İptal Nedeni (İsteğe bağlı)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {CANCELLATION_REASON_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCancelReason(preset)}
                    className={`px-2 py-1 text-[11px] rounded border transition-colors ${
                      cancelReason === preset
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                maxLength={300}
                placeholder="Örn: Müşteri talebi üzerine üyelik sonlandırıldı"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setMemberToCancel(null)}
                disabled={cancelling}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmTerminate()}
                disabled={cancelling}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded-lg"
              >
                {cancelling ? 'Sonlandırılıyor...' : 'Üyeliğe Son Ver'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
