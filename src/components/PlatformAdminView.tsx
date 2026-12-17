import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Database,
  Download,
  LogOut,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Snowflake,
  Upload,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  AdminMemberWithUsage,
  PlatformAdminData,
  PlatformBackupPayload,
} from '../types/butikos';
import { formatDateTime, formatNumber, formatShortDate } from '../utils/formatters';

interface PlatformAdminViewProps {
  onLogoutSuccess: () => void;
}

type AdminTab = 'clients' | 'cancellations';
type StatusFilter = 'all' | 'active' | 'frozen';

const CANCELLATION_REASON_PRESETS = [
  'Abonelik süresi doldu / yenilenmedi',
  'Müşteri talebi ile üyelik iptali',
  'Mükerrer / test hesap temizliği',
  'Kullanım koşullarına aykırı işlem',
];

const FREEZE_REASON_PRESETS = [
  'Ödeme bekleniyor / geçici askıya alma',
  'İşletme talebi ile geçici hesap dondurma',
  'Hesap doğrulama / güvenlik incelemesi',
];

export function PlatformAdminView({ onLogoutSuccess }: PlatformAdminViewProps) {
  const { username, logout, refreshStatus } = useAuth();
  const [data, setData] = useState<PlatformAdminData>({
    members: [],
    cancelledMembers: [],
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [activeTab, setActiveTab] = useState<AdminTab>('clients');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');

  // Freeze modal state
  const [memberToFreeze, setMemberToFreeze] = useState<AdminMemberWithUsage | null>(null);
  const [freezeReason, setFreezeReason] = useState('');
  const [freezing, setFreezing] = useState(false);

  // Termination modal state
  const [memberToCancel, setMemberToCancel] = useState<AdminMemberWithUsage | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelFeedback, setCancelFeedback] = useState<string | null>(null);

  // Backup & restore state
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const loadAdminOverview = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);
      setError('');

      try {
        const res = await fetch('/api/admin/overview', {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
        });
        if (res.status === 401 || res.status === 403) {
          await refreshStatus();
          return;
        }
        if (!res.ok) {
          setError('Platform verileri yüklenemedi.');
          return;
        }
        const json = (await res.json()) as PlatformAdminData;
        setData({
          members: Array.isArray(json.members) ? json.members : [],
          cancelledMembers: Array.isArray(json.cancelledMembers)
            ? json.cancelledMembers
            : [],
          storageInfo: json.storageInfo,
        });
      } catch {
        setError('Sunucu bağlantısı kurulamadı.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [refreshStatus]
  );

  useEffect(() => {
    void loadAdminOverview();
  }, [loadAdminOverview]);

  const sortedMembers = useMemo(
    () =>
      [...data.members].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [data.members]
  );

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedMembers.filter((m) => {
      const isFrozen = m.accountStatus === 'frozen';
      if (activeTab === 'clients') {
        if (statusFilter === 'active' && isFrozen) return false;
        if (statusFilter === 'frozen' && !isFrozen) return false;
      }
      if (!q) return true;
      return (
        (m.businessName?.toLowerCase().includes(q) ?? false) ||
        m.fullName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q) ||
        (m.city?.toLowerCase().includes(q) ?? false) ||
        (m.instagramHandle?.toLowerCase().includes(q) ?? false) ||
        m.id.toLowerCase().includes(q)
      );
    });
  }, [sortedMembers, search, activeTab, statusFilter]);

  const filteredCancelled = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...data.cancelledMembers].sort(
      (a, b) => new Date(b.cancelledAt).getTime() - new Date(a.cancelledAt).getTime()
    );
    if (!q) return sorted;
    return sorted.filter(
      (m) =>
        (m.businessName?.toLowerCase().includes(q) ?? false) ||
        m.fullName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q) ||
        (m.reason?.toLowerCase().includes(q) ?? false)
    );
  }, [data.cancelledMembers, search]);

  const activeMember =
    sortedMembers.find((m) => m.id === selectedId) ?? filteredMembers[0] ?? null;

  const platformStats = useMemo(() => {
    let activeBusinesses = 0;
    let frozenBusinesses = 0;
    let totalOrders = 0;
    for (const m of data.members) {
      if (m.accountStatus === 'frozen') frozenBusinesses += 1;
      else activeBusinesses += 1;
      totalOrders += m.usage.orderCount;
    }
    return {
      activeBusinesses,
      frozenBusinesses,
      cancelledCount: data.cancelledMembers.length,
      totalOrders,
    };
  }, [data]);

  const openFreezeDialog = (member: AdminMemberWithUsage) => {
    setMemberToFreeze(member);
    setFreezeReason('');
  };

  const handleConfirmFreeze = async () => {
    if (!memberToFreeze || freezing) return;
    setFreezing(true);
    setError('');

    try {
      const res = await fetch(
        `/api/admin/members/${encodeURIComponent(memberToFreeze.id)}/freeze`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'Butik360',
          },
          body: JSON.stringify({ reason: freezeReason.trim() || undefined }),
        }
      );
      if (res.status === 401 || res.status === 403) {
        await refreshStatus();
        return;
      }
      if (!res.ok) {
        const errJson = (await res.json()) as { error?: string };
        setError(errJson.error || 'Hesap dondurulamadı.');
        return;
      }

      const next = (await res.json()) as PlatformAdminData;
      const label = memberToFreeze.businessName || memberToFreeze.fullName;
      const uname = memberToFreeze.username;

      setData((prev) => ({
        members: Array.isArray(next.members) ? next.members : [],
        cancelledMembers: Array.isArray(next.cancelledMembers)
          ? next.cancelledMembers
          : [],
        storageInfo: next.storageInfo ?? prev.storageInfo,
      }));
      setMemberToFreeze(null);
      setFreezeReason('');
      setCancelFeedback(
        `${label} (@${uname}) hesabı geçici olarak donduruldu. Verileri korundu ancak panel erişimi durduruldu.`
      );
      setTimeout(() => setCancelFeedback(null), 5000);
    } catch {
      setError('Sunucu bağlantısı kurulamadı.');
    } finally {
      setFreezing(false);
    }
  };

  const handleUnfreezeMember = async (member: AdminMemberWithUsage) => {
    if (freezing) return;
    setFreezing(true);
    setError('');

    try {
      const res = await fetch(
        `/api/admin/members/${encodeURIComponent(member.id)}/unfreeze`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'Butik360',
          },
        }
      );
      if (res.status === 401 || res.status === 403) {
        await refreshStatus();
        return;
      }
      if (!res.ok) {
        const errJson = (await res.json()) as { error?: string };
        setError(errJson.error || 'Hesap aktifleştirilemedi.');
        return;
      }

      const next = (await res.json()) as PlatformAdminData;
      setData((prev) => ({
        members: Array.isArray(next.members) ? next.members : [],
        cancelledMembers: Array.isArray(next.cancelledMembers)
          ? next.cancelledMembers
          : [],
        storageInfo: next.storageInfo ?? prev.storageInfo,
      }));
      setCancelFeedback(
        `${member.businessName || member.fullName} (@${member.username}) hesabı tekrar aktifleştirildi.`
      );
      setTimeout(() => setCancelFeedback(null), 5000);
    } catch {
      setError('Sunucu bağlantısı kurulamadı.');
    } finally {
      setFreezing(false);
    }
  };

  const openTerminateDialog = (member: AdminMemberWithUsage) => {
    setMemberToCancel(member);
    setCancelReason('');
  };

  const handleConfirmTerminate = async () => {
    if (!memberToCancel || cancelling) return;
    setCancelling(true);
    setError('');

    try {
      const res = await fetch(
        `/api/admin/members/${encodeURIComponent(memberToCancel.id)}`,
        {
          method: 'DELETE',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'Butik360',
          },
          body: JSON.stringify({ reason: cancelReason.trim() || undefined }),
        }
      );
      if (res.status === 401 || res.status === 403) {
        await refreshStatus();
        return;
      }
      if (!res.ok) {
        const errJson = (await res.json()) as { error?: string };
        setError(errJson.error || 'Üyelik sonlandırılamadı.');
        return;
      }

      const next = (await res.json()) as PlatformAdminData;
      const cancelledLabel = memberToCancel.businessName || memberToCancel.fullName;
      const cancelledUsername = memberToCancel.username;

      setData((prev) => ({
        members: Array.isArray(next.members) ? next.members : [],
        cancelledMembers: Array.isArray(next.cancelledMembers)
          ? next.cancelledMembers
          : [],
        storageInfo: next.storageInfo ?? prev.storageInfo,
      }));
      setMemberToCancel(null);
      setCancelReason('');
      setCancelFeedback(
        `${cancelledLabel} (@${cancelledUsername}) işletmesinin Butik360 üyeliği sonlandırıldı.`
      );
      setTimeout(() => setCancelFeedback(null), 5000);
    } catch {
      setError('Sunucu bağlantısı kurulamadı.');
    } finally {
      setCancelling(false);
    }
  };

  const handleDownloadBackup = async () => {
    if (downloadingBackup) return;
    setDownloadingBackup(true);
    setError('');
    try {
      const res = await fetch('/api/admin/backup', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.status === 401 || res.status === 403) {
        await refreshStatus();
        return;
      }
      if (!res.ok) {
        setError('Platform yedeği oluşturulamadı.');
        return;
      }
      const payload = (await res.json()) as PlatformBackupPayload;
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const dateStr = new Date().toISOString().slice(0, 10);
      const link = document.createElement('a');
      link.href = url;
      link.download = `butik360-yedek-${dateStr}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setCancelFeedback(
        `${payload.members.length} üye işletme ve tüm mağaza verileri yedek dosyasına indirildi.`
      );
      setTimeout(() => setCancelFeedback(null), 5000);
    } catch {
      setError('Yedek indirilirken sunucu bağlantısı kurulamadı.');
    } finally {
      setDownloadingBackup(false);
    }
  };

  const handleRestoreFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || restoring) return;

    setRestoring(true);
    setError('');

    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText) as PlatformBackupPayload;
      if (!parsed || !Array.isArray(parsed.members)) {
        setError('Seçilen dosya geçerli bir Butik360 yedek dosyası değil.');
        return;
      }

      const res = await fetch('/api/admin/restore', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Butik360',
        },
        body: JSON.stringify({ backup: parsed, mode: 'merge' }),
      });

      if (res.status === 401 || res.status === 403) {
        await refreshStatus();
        return;
      }
      if (!res.ok) {
        const errJson = (await res.json()) as { error?: string };
        setError(errJson.error || 'Yedek geri yüklenemedi.');
        return;
      }

      const json = (await res.json()) as {
        importedMembers?: number;
        data?: PlatformAdminData;
      };
      if (json.data) {
        setData({
          members: Array.isArray(json.data.members) ? json.data.members : [],
          cancelledMembers: Array.isArray(json.data.cancelledMembers)
            ? json.data.cancelledMembers
            : [],
          storageInfo: json.data.storageInfo,
        });
      }
      setCancelFeedback(
        `${json.importedMembers ?? parsed.members.length} üye işletme ve mağaza verileri mevcut üyeliklerle birleştirilerek geri yüklendi.`
      );
      setTimeout(() => setCancelFeedback(null), 6000);
    } catch {
      setError('Yedek dosyası okunamadı. Lütfen geçerli bir .json yedek dosyası seçin.');
    } finally {
      setRestoring(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    onLogoutSuccess();
  };

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 h-16 bg-slate-950 text-white border-b border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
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
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-white">
              BUTIK360
            </span>
            <span className="hidden sm:inline-block ml-2.5 text-xs text-teal-400 font-medium">
              Platform Yönetici Paneli
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 px-3 py-1.5 rounded-lg">
            <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
            <span>@{username} · Özel Yönetici</span>
          </span>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-200 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg transition-colors min-h-[38px]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Çıkış Yap</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-6">
        {/* Title & Actions */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Üye İşletmeler ve Abonelik Yönetimi
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Butik360 platformuna üye olan tüm işletmelerin bilgilerini görüntüleyin, üyelikleri yönetin ve yedek alın.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
            <input
              ref={restoreInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleRestoreFileChange(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => void handleDownloadBackup()}
              disabled={downloadingBackup}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{downloadingBackup ? 'Hazırlanıyor...' : 'Yedek İndir (.json)'}</span>
            </button>
            <button
              type="button"
              onClick={() => restoreInputRef.current?.click()}
              disabled={restoring}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              <span>{restoring ? 'Yükleniyor...' : 'Yedekten Geri Yükle'}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadAdminOverview(true)}
              disabled={refreshing}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Listeyi Yenile</span>
            </button>
          </div>
        </div>

        {/* Persistence / Cloud Storage Status Banner */}
        {data.storageInfo && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
              data.storageInfo.mode === 'memory-only'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-slate-900 border-slate-800 text-slate-100'
            }`}
          >
            <div className="flex items-start sm:items-center gap-2.5">
              <Database
                className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${
                  data.storageInfo.mode === 'memory-only' ? 'text-amber-700' : 'text-teal-400'
                }`}
              />
              <div>
                <span className="font-semibold">
                  {data.storageInfo.mode === 'cloud-kv'
                    ? 'Bulut Kalıcı Depolama Aktif'
                    : data.storageInfo.mode === 'persistent-disk'
                      ? 'Kod Dışı Kalıcı Disk Depolaması Aktif'
                      : 'Geçici Sunucu Belleği Modu'}
                </span>
                <span className="mx-1.5 opacity-60">·</span>
                <span className="opacity-90">
                  {data.storageInfo.mode === 'cloud-kv'
                    ? 'Üyelikler ve mağaza verileri bulut veritabanında saklanır; kod güncellemelerinde ve yeni dağıtımlarda silinmez.'
                    : data.storageInfo.mode === 'persistent-disk'
                      ? 'Üyelikler kod klasörü dışında (~/.butik360-storage) saklanır; uygulama kodları güncellendiğinde mevcut üyelikler korunur.'
                      : 'Bulut veritabanı bağlanmadığı için Vercel/Netlify üzerinde yeniden dağıtımda bellek sıfırlanabilir. Vercel/Netlify ayarlarına UPSTASH_REDIS_REST_URL veya KV_REST_API_URL ekleyerek tam kalıcılık sağlayabilirsiniz.'}
                </span>
              </div>
            </div>
            <span
              className={`font-mono text-[11px] px-2 py-0.5 rounded shrink-0 self-start sm:self-auto ${
                data.storageInfo.mode === 'memory-only'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-slate-800 text-teal-300'
              }`}
            >
              {data.storageInfo.locationLabel}
            </span>
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">
            {error}
          </div>
        )}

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

        {/* Platform KPI Bar */}
        <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-4 sm:p-5">
            <div className="text-xs text-slate-500">Aktif Üye İşletme</div>
            <div className="mt-1 font-display text-2xl font-bold font-mono tabular-nums text-teal-700">
              {formatNumber(platformStats.activeBusinesses)}
            </div>
          </div>
          <div className="p-4 sm:p-5">
            <div className="text-xs text-slate-500">Dondurulan Hesaplar</div>
            <div className="mt-1 font-display text-2xl font-bold font-mono tabular-nums text-sky-700">
              {formatNumber(platformStats.frozenBusinesses)}
            </div>
          </div>
          <div className="p-4 sm:p-5">
            <div className="text-xs text-slate-500">İptal Edilen Üyelikler</div>
            <div className="mt-1 font-display text-2xl font-bold font-mono tabular-nums text-red-700">
              {formatNumber(platformStats.cancelledCount)}
            </div>
          </div>
          <div className="p-4 sm:p-5">
            <div className="text-xs text-slate-500">İşletmelerdeki Toplam Sipariş</div>
            <div className="mt-1 font-display text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatNumber(platformStats.totalOrders)}
            </div>
          </div>
        </div>

        {/* Tabs & Search */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap bg-white border border-slate-200 rounded-lg p-1 gap-1 self-start">
              <button
                type="button"
                onClick={() => setActiveTab('clients')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors ${
                  activeTab === 'clients'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-4 h-4" />
                <span>Üye İşletmeler ({data.members.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('cancellations')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors ${
                  activeTab === 'cancellations'
                    ? 'bg-red-700 text-white'
                    : 'text-red-700 hover:bg-red-50'
                }`}
              >
                <UserX className="w-4 h-4" />
                <span>Üyelik İptali ({data.cancelledMembers.length})</span>
              </button>
            </div>

            {activeTab === 'clients' && (
              <div className="inline-flex bg-white border border-slate-200 rounded-lg p-1 gap-1">
                {(
                  [
                    { id: 'all', label: 'Tümü' },
                    { id: 'active', label: 'Aktif' },
                    { id: 'frozen', label: 'Dondurulanlar' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusFilter(st.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      statusFilter === st.id
                        ? 'bg-slate-100 text-slate-900'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative w-full md:max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="İşletme adı, yetkili, @kullanıcı adı, telefon ara..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            />
          </div>
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
            Üye işletme kayıtları yükleniyor...
          </div>
        ) : activeTab === 'clients' ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Active Businesses Table */}
            <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              {filteredMembers.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  {data.members.length === 0
                    ? 'Platforma henüz kayıt olmuş bir işletme bulunmuyor.'
                    : 'Aramanıza uygun üye işletme bulunamadı.'}
                </div>
              ) : (
                <div className="w-full overflow-x-auto overscroll-x-contain">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                        <th className="py-3 px-4">İşletme &amp; Yetkili</th>
                        <th className="py-3 px-4">İletişim</th>
                        <th className="py-3 px-4 text-right">Ürün / Sipariş</th>
                        <th className="py-3 px-4 text-right">Üyelik Tarihi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredMembers.map((m) => {
                        const isSelected = activeMember?.id === m.id;
                        return (
                          <tr
                            key={m.id}
                            onClick={() => setSelectedId(m.id)}
                            className={`cursor-pointer transition-colors ${
                              isSelected ? 'bg-slate-100/80' : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-slate-900">
                                  {m.businessName || m.fullName}
                                </span>
                                {m.accountStatus === 'frozen' && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium bg-sky-50 text-sky-700 border border-sky-200 rounded">
                                    <Snowflake className="w-3 h-3" />
                                    Donduruldu
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5">
                                {m.businessName ? `${m.fullName} · ` : ''}
                                <span className="font-mono text-teal-700">
                                  @{m.username}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="font-mono text-xs text-slate-700 tabular-nums">
                                {m.phone}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {m.city || '—'}
                                {m.instagramHandle ? ` · ${m.instagramHandle}` : ''}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                              {m.usage.productCount} ürün · {m.usage.orderCount} sip.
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

            {/* Selected Business Complete Profile Card */}
            <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
              {activeMember ? (
                <>
                  <div className="border-b border-slate-200 pb-4 flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-bold text-slate-900">
                        {activeMember.businessName || activeMember.fullName}
                      </h2>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Yetkili: <span className="font-medium text-slate-800">{activeMember.fullName}</span>{' '}
                        ·{' '}
                        <span className="font-mono font-medium text-teal-700">
                          @{activeMember.username}
                        </span>
                      </div>
                    </div>
                    {activeMember.accountStatus === 'frozen' ? (
                      <div className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 bg-sky-50 border border-sky-200 px-2.5 py-1 rounded-md shrink-0">
                        <Snowflake className="w-3.5 h-3.5" />
                        <span>Hesap Donduruldu</span>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md shrink-0">
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Aktif Üye</span>
                      </div>
                    )}
                  </div>

                  {activeMember.accountStatus === 'frozen' && (
                    <div className="bg-sky-50 border border-sky-200 rounded-lg p-3 text-xs text-sky-900 space-y-1">
                      <div className="font-semibold flex items-center gap-1.5">
                        <Snowflake className="w-3.5 h-3.5" />
                        <span>Bu işletme hesabı geçici olarak dondurulmuştur</span>
                      </div>
                      {activeMember.frozenAt && (
                        <div>Dondurma Tarihi: {formatDateTime(activeMember.frozenAt)}</div>
                      )}
                      {activeMember.frozenReason && (
                        <div>Gerekçe: {activeMember.frozenReason}</div>
                      )}
                    </div>
                  )}

                  {/* Full Membership Details */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-500">
                      İşletme ve Üyelik Bilgileri
                    </h3>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                      <div>
                        <dt className="text-[11px] text-slate-500">İşletme / Butik Adı</dt>
                        <dd className="font-medium text-slate-900 mt-0.5">
                          {activeMember.businessName || 'Belirtilmedi'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-slate-500">Yetkili Ad Soyad</dt>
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
                        <dt className="text-[11px] text-slate-500">Telefon</dt>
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
                        <dt className="text-[11px] text-slate-500">Instagram</dt>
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
                        <dt className="text-[11px] text-slate-500">İşletme Kayıt ID</dt>
                        <dd className="font-mono text-xs text-slate-700 mt-0.5 break-all">
                          {activeMember.id}
                        </dd>
                      </div>
                      <div className="sm:col-span-2 pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
                        <span className="text-slate-500">Hesap Güvenliği</span>
                        <span className="font-mono text-slate-700">
                          Parola Şifreli (scrypt)
                        </span>
                      </div>
                    </dl>
                  </div>

                  {/* Workspace Usage Summary */}
                  <div className="space-y-2.5 border-t border-slate-200 pt-4">
                    <h3 className="text-xs font-semibold text-slate-500">
                      Panel Kullanım Özeti
                    </h3>
                    <div className="grid grid-cols-4 gap-2 text-center bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <div>
                        <div className="text-[11px] text-slate-500">Ürün</div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5">
                          {activeMember.usage.productCount}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Sipariş</div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5">
                          {activeMember.usage.orderCount}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Müşteri</div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5">
                          {activeMember.usage.customerCount}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">İade</div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5">
                          {activeMember.usage.returnCount}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Freeze & Terminate Actions */}
                  <div className="border-t border-slate-200 pt-4 space-y-3">
                    <div className="text-xs text-slate-500">
                      Hesabı dondurarak verileri koruyup girişi geçici durdurabilir veya üyeliği tamamen sonlandırabilirsiniz.
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {activeMember.accountStatus === 'frozen' ? (
                        <button
                          type="button"
                          onClick={() => void handleUnfreezeMember(activeMember)}
                          disabled={freezing}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Dondurmayı Kaldır</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openFreezeDialog(activeMember)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Snowflake className="w-3.5 h-3.5" />
                          <span>Hesabı Dondur</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openTerminateDialog(activeMember)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        <span>Üyeliğe Son Ver</span>
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="text-sm text-slate-500">
                  Detaylarını görüntülemek için listeden bir işletme seçin.
                </div>
              )}
            </section>
          </div>
        ) : (
          /* Dedicated Membership Cancellation Section */
          <div className="space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                    <UserX className="w-4 h-4 text-red-700" />
                    <span>Üyelik İptali — Aktif İşletmeyi Sonlandır</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Üyeliğine son verilen işletmenin aktif oturumu ve yönetim paneline giriş yetkisi anında kapatılır.
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500">
                  {filteredMembers.length} aktif işletme
                </span>
              </div>

              {filteredMembers.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  {data.members.length === 0
                    ? 'Şu anda aktif kayıtlı üye işletme bulunmuyor.'
                    : 'Aramanıza uygun aktif işletme bulunamadı.'}
                </div>
              ) : (
                <div className="w-full overflow-x-auto overscroll-x-contain">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                        <th className="py-3 px-4">İşletme &amp; Yetkili</th>
                        <th className="py-3 px-4">Telefon &amp; Şehir</th>
                        <th className="py-3 px-4">Kullanım</th>
                        <th className="py-3 px-4">Üyelik Tarihi</th>
                        <th className="py-3 px-4 text-right">İşlem</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredMembers.map((m) => (
                        <tr key={m.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">
                              {m.businessName || m.fullName}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {m.fullName} ·{' '}
                              <span className="font-mono text-teal-700">
                                @{m.username}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-mono text-xs text-slate-700 tabular-nums">
                              {m.phone}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {m.city || '—'}
                              {m.instagramHandle ? ` · ${m.instagramHandle}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                            {m.usage.productCount} ürün · {m.usage.orderCount} sipariş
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

            {/* Cancelled Businesses Audit Log */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    İptal Edilen Üyelikler Geçmişi
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Üyeliği sonlandırılmış işletmelerin kayıt arşivi.
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500">
                  {filteredCancelled.length} kayıt
                </span>
              </div>

              {filteredCancelled.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Henüz iptal edilmiş bir işletme üyeliği bulunmuyor.
                </div>
              ) : (
                <div className="w-full overflow-x-auto overscroll-x-contain">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                        <th className="py-3 px-4">İşletme &amp; Yetkili</th>
                        <th className="py-3 px-4">İletişim</th>
                        <th className="py-3 px-4">İptal Nedeni</th>
                        <th className="py-3 px-4">İlk Kayıt</th>
                        <th className="py-3 px-4 text-right">İptal Tarihi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredCancelled.map((cm) => (
                        <tr key={`${cm.id}_${cm.cancelledAt}`}>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900">
                              {cm.businessName || cm.fullName}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {cm.fullName} ·{' '}
                              <span className="font-mono">@{cm.username}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-mono text-xs text-slate-700 tabular-nums">
                              {cm.phone}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {cm.city || '—'}
                              {cm.instagramHandle ? ` · ${cm.instagramHandle}` : ''}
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
        )}
      </main>

      {/* Freeze Account Confirmation Modal */}
      {memberToFreeze && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-700 shrink-0">
                  <Snowflake className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    İşletme Hesabını Dondur
                  </h3>
                  <p className="text-xs text-slate-500">
                    {memberToFreeze.businessName || memberToFreeze.fullName} (@
                    {memberToFreeze.username})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMemberToFreeze(null)}
                disabled={freezing}
                className="text-slate-400 hover:text-slate-600 p-1"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-sky-50 border border-sky-200 rounded-lg p-3 text-xs text-sky-900 leading-relaxed">
              Hesap dondurulduğunda işletmenin tüm ürün, sipariş, mesaj ve müşteri verileri silinmeden korunur; ancak hesabı tekrar aktifleştirinceye kadar panele girişi durdurulur.
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Dondurma Gerekçesi (İsteğe bağlı)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {FREEZE_REASON_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setFreezeReason(preset)}
                    className={`px-2 py-1 text-[11px] rounded border transition-colors ${
                      freezeReason === preset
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
                value={freezeReason}
                onChange={(e) => setFreezeReason(e.target.value)}
                maxLength={300}
                placeholder="Dondurma nedeni yazın..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setMemberToFreeze(null)}
                disabled={freezing}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmFreeze()}
                disabled={freezing}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-sky-700 hover:bg-sky-800 disabled:opacity-50 rounded-lg"
              >
                {freezing ? 'Donduruluyor...' : 'Hesabı Dondur'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Termination Confirmation Modal */}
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
                    İşletme Üyeliğine Son Ver
                  </h3>
                  <p className="text-xs text-slate-500">
                    {memberToCancel.businessName || memberToCancel.fullName} (@
                    {memberToCancel.username})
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
                <span className="text-slate-500">Yetkili:</span>{' '}
                <span className="font-medium text-slate-900">{memberToCancel.fullName}</span>
              </div>
              <div>
                <span className="text-slate-500">Telefon:</span>{' '}
                <span className="font-mono text-slate-900">{memberToCancel.phone}</span>
              </div>
              <p className="pt-1.5 text-red-700 font-medium">
                Onayladığınızda bu işletmenin aktif oturumu ve Butik360 yönetim paneli erişimi anında kapatılır.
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
                placeholder="İptal gerekçesi yazın..."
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

      <footer className="border-t border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-4 text-center text-xs text-slate-400">
        © {new Date().getFullYear()} Butik360 Platform Yönetimi
      </footer>
    </div>
  );
}
