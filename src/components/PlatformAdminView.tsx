import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Clock,
  Crown,
  Database,
  Download,
  LogOut,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Upload,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  PLAN_DEFINITIONS,
  PLAN_ORDER,
  resolveEffectiveSubscription,
} from '../../shared/plans';
import { useAuth } from '../context/AuthContext';
import {
  AdminMemberWithUsage,
  PlatformAdminData,
  PlatformBackupPayload,
  SubscriptionPlanId,
  SubscriptionStatus,
} from '../types/butikos';
import { formatDateTime, formatNumber, formatShortDate } from '../utils/formatters';

interface PlatformAdminViewProps {
  onLogoutSuccess: () => void;
}

type AdminTab = 'clients' | 'plans' | 'cancellations';
type StatusFilter = 'all' | 'active' | 'frozen';
type PlanFilter = 'all' | 'standart' | 'pro' | 'premium' | 'trial' | 'expired' | 'requests';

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

  // Plan & trial management modal state
  const [planFilter, setPlanFilter] = useState<PlanFilter>('all');
  const [memberToManagePlan, setMemberToManagePlan] =
    useState<AdminMemberWithUsage | null>(null);
  const [editPlan, setEditPlan] = useState<SubscriptionPlanId>('standart');
  const [editStatus, setEditStatus] = useState<SubscriptionStatus>('trial');
  const [editDurationMode, setEditDurationMode] = useState<'days' | 'unlimited'>('days');
  const [editDays, setEditDays] = useState('7');
  const [editExtendFromCurrent, setEditExtendFromCurrent] = useState(true);
  const [editAdminNote, setEditAdminNote] = useState('');
  const [clearPendingReq, setClearPendingReq] = useState(true);
  const [savingPlan, setSavingPlan] = useState(false);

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

  const planMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedMembers.filter((m) => {
      const eff = resolveEffectiveSubscription(m.subscription, m.createdAt);
      if (planFilter === 'standart' && eff.plan !== 'standart') return false;
      if (planFilter === 'pro' && eff.plan !== 'pro') return false;
      if (planFilter === 'premium' && eff.plan !== 'premium') return false;
      if (planFilter === 'trial' && eff.effectiveStatus !== 'trial') return false;
      if (planFilter === 'expired' && !eff.isExpired) return false;
      if (planFilter === 'requests' && !m.subscription?.pendingUpgradeRequest) {
        return false;
      }
      if (!q) return true;
      return (
        (m.businessName?.toLowerCase().includes(q) ?? false) ||
        m.fullName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q)
      );
    });
  }, [sortedMembers, search, planFilter]);

  const pendingUpgradeMembers = useMemo(
    () => sortedMembers.filter((m) => Boolean(m.subscription?.pendingUpgradeRequest)),
    [sortedMembers]
  );

  const platformStats = useMemo(() => {
    let activeBusinesses = 0;
    let frozenBusinesses = 0;
    let totalOrders = 0;
    let trialCount = 0;
    let expiredCount = 0;
    for (const m of data.members) {
      if (m.accountStatus === 'frozen') frozenBusinesses += 1;
      else activeBusinesses += 1;
      totalOrders += m.usage.orderCount;
      const eff = resolveEffectiveSubscription(m.subscription, m.createdAt);
      if (eff.effectiveStatus === 'trial') trialCount += 1;
      if (eff.isExpired) expiredCount += 1;
    }
    return {
      activeBusinesses,
      frozenBusinesses,
      cancelledCount: data.cancelledMembers.length,
      totalOrders,
      trialCount,
      expiredCount,
    };
  }, [data]);

  const openPlanDialog = (
    member: AdminMemberWithUsage,
    presetPlan?: SubscriptionPlanId,
    presetStatus?: SubscriptionStatus,
    presetDays?: number
  ) => {
    const eff = resolveEffectiveSubscription(member.subscription, member.createdAt);
    const nextPlan =
      presetPlan ?? member.subscription?.pendingUpgradeRequest?.requestedPlan ?? eff.plan;
    const nextStatus =
      presetStatus ??
      (member.subscription?.pendingUpgradeRequest ? 'active' : eff.effectiveStatus);
    setMemberToManagePlan(member);
    setEditPlan(nextPlan);
    setEditStatus(nextStatus);
    setEditDurationMode(
      nextStatus === 'active' && !presetDays && !eff.periodEndsAt
        ? 'unlimited'
        : 'days'
    );
    setEditDays(String(presetDays ?? (nextStatus === 'trial' ? 7 : 30)));
    setEditExtendFromCurrent(true);
    setEditAdminNote(member.subscription?.adminNote ?? '');
    setClearPendingReq(Boolean(member.subscription?.pendingUpgradeRequest));
  };

  const handleSaveSubscription = async () => {
    if (!memberToManagePlan || savingPlan) return;
    setSavingPlan(true);
    setError('');

    const numericDays = Math.max(1, Math.min(3650, parseInt(editDays, 10) || 7));
    const durationDays =
      editStatus === 'expired'
        ? undefined
        : editStatus === 'active' && editDurationMode === 'unlimited'
          ? null
          : numericDays;

    try {
      const res = await fetch(
        `/api/admin/members/${encodeURIComponent(memberToManagePlan.id)}/subscription`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'Butik360',
          },
          body: JSON.stringify({
            plan: editPlan,
            status: editStatus,
            durationDays,
            extendFromCurrent: editExtendFromCurrent,
            adminNote: editAdminNote.trim(),
            clearPendingRequest: clearPendingReq,
          }),
        }
      );
      if (res.status === 401 || res.status === 403) {
        await refreshStatus();
        return;
      }
      if (!res.ok) {
        const errJson = (await res.json()) as { error?: string };
        setError(errJson.error || 'Paket bilgileri güncellenemedi.');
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
      const label = memberToManagePlan.businessName || memberToManagePlan.fullName;
      const planLabel = PLAN_DEFINITIONS[editPlan].name;
      setMemberToManagePlan(null);
      setCancelFeedback(
        `${label} işletmesinin paketi ${planLabel} (${
          editStatus === 'trial'
            ? `${numericDays} günlük deneme`
            : editStatus === 'active'
              ? editDurationMode === 'unlimited'
                ? 'süresiz aktif'
                : `${numericDays} gün aktif`
              : 'süresi doldu'
        }) olarak güncellendi.`
      );
      setTimeout(() => setCancelFeedback(null), 5000);
    } catch {
      setError('Sunucu bağlantısı kurulamadı.');
    } finally {
      setSavingPlan(false);
    }
  };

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
                onClick={() => setActiveTab('plans')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors ${
                  activeTab === 'plans'
                    ? 'bg-teal-700 text-white'
                    : 'text-teal-800 hover:bg-teal-50'
                }`}
              >
                <Crown className="w-4 h-4" />
                <span>
                  Paket &amp; Deneme
                  {pendingUpgradeMembers.length > 0
                    ? ` (${pendingUpgradeMembers.length} talep)`
                    : ''}
                </span>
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

            {activeTab === 'plans' && (
              <div className="inline-flex flex-wrap bg-white border border-slate-200 rounded-lg p-1 gap-1">
                {(
                  [
                    { id: 'all', label: 'Tümü' },
                    { id: 'requests', label: `Talepler (${pendingUpgradeMembers.length})` },
                    { id: 'trial', label: `Deneme (${platformStats.trialCount})` },
                    { id: 'expired', label: `Süresi Doldu (${platformStats.expiredCount})` },
                    { id: 'standart', label: 'Standart' },
                    { id: 'pro', label: 'Gold' },
                    { id: 'premium', label: 'Platinium' },
                  ] as const
                ).map((pf) => (
                  <button
                    key={pf.id}
                    type="button"
                    onClick={() => setPlanFilter(pf.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      planFilter === pf.id
                        ? 'bg-slate-100 text-slate-900'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {pf.label}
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

                  {/* Member Plan & Trial Summary */}
                  {(() => {
                    const eff = resolveEffectiveSubscription(
                      activeMember.subscription,
                      activeMember.createdAt
                    );
                    return (
                      <div className="border-t border-slate-200 pt-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs font-semibold text-slate-500">
                            Paket ve Deneme Durumu
                          </h3>
                          <button
                            type="button"
                            onClick={() => openPlanDialog(activeMember)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md"
                          >
                            <Crown className="w-3 h-3" />
                            <span>Paket / Deneme Düzenle</span>
                          </button>
                        </div>
                        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900">
                              {eff.planName} Paket
                            </span>
                            <span
                              className={`px-1.5 py-0.5 text-[10px] font-medium rounded border ${
                                eff.isExpired
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : eff.effectiveStatus === 'trial'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {eff.isExpired
                                ? 'Süresi Doldu'
                                : eff.effectiveStatus === 'trial'
                                  ? 'Deneme'
                                  : 'Aktif'}
                            </span>
                          </div>
                          <span className="font-mono text-slate-600">
                            {eff.isExpired
                              ? 'Sona erdi'
                              : eff.remainingDays === null
                                ? 'Süresiz'
                                : `${eff.remainingDays} gün kaldı`}
                          </span>
                        </div>
                        {activeMember.subscription?.pendingUpgradeRequest && (
                          <div className="bg-sky-50 border border-sky-200 rounded-lg px-3 py-2 text-[11px] text-sky-900">
                            Bekleyen Talep:{' '}
                            <strong>
                              {
                                PLAN_DEFINITIONS[
                                  activeMember.subscription.pendingUpgradeRequest
                                    .requestedPlan
                                ].name
                              }{' '}
                              Paket
                            </strong>
                            {activeMember.subscription.pendingUpgradeRequest.note
                              ? ` · "${activeMember.subscription.pendingUpgradeRequest.note}"`
                              : ''}
                          </div>
                        )}
                      </div>
                    );
                  })()}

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
        ) : activeTab === 'plans' ? (
          /* Dedicated Plans, Trials & Upgrade Requests Panel */
          <div className="space-y-6">
            {pendingUpgradeMembers.length > 0 && (
              <section className="bg-sky-50 border border-sky-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-sky-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-sky-950">
                    <Sparkles className="w-4 h-4 text-sky-700" />
                    <span>Bekleyen Paket Yükseltme Talepleri ({pendingUpgradeMembers.length})</span>
                  </div>
                </div>
                <div className="divide-y divide-sky-200/70">
                  {pendingUpgradeMembers.map((m) => {
                    const req = m.subscription!.pendingUpgradeRequest!;
                    return (
                      <div
                        key={m.id}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white/80"
                      >
                        <div className="space-y-0.5 text-sm">
                          <div className="font-semibold text-slate-900">
                            {m.businessName || m.fullName}{' '}
                            <span className="font-mono text-xs font-normal text-teal-700">
                              @{m.username}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600">
                            Talep edilen paket:{' '}
                            <strong className="text-slate-900">
                              {PLAN_DEFINITIONS[req.requestedPlan].name}
                            </strong>
                            {req.note ? ` · Not: "${req.note}"` : ''} ·{' '}
                            <span className="font-mono">{formatDateTime(req.requestedAt)}</span>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => openPlanDialog(m, req.requestedPlan, 'trial', 7)}
                            className="px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
                          >
                            7g Deneme Ver
                          </button>
                          <button
                            type="button"
                            onClick={() => openPlanDialog(m, req.requestedPlan, 'active', 30)}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                          >
                            Onayla &amp; Yükselt
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                    <Crown className="w-4 h-4 text-teal-700" />
                    <span>Müşteriye Özel Paket ve Deneme Sürümü Yönetimi</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    İstediğiniz üyeye özel Standart (299 TL), Gold (499 TL) veya Platinium (799 TL) paketi tanımlayın, ücretsiz deneme süresi ekleyin veya mevcut süreyi uzatın.
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500">
                  {planMembers.length} işletme listeleniyor
                </span>
              </div>

              {planMembers.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Seçili filtreye uygun işletme bulunamadı.
                </div>
              ) : (
                <div className="w-full overflow-x-auto overscroll-x-contain">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                        <th className="py-3 px-4">İşletme &amp; Yetkili</th>
                        <th className="py-3 px-4">Mevcut Paket</th>
                        <th className="py-3 px-4">Durum</th>
                        <th className="py-3 px-4">Kalan Süre / Bitiş</th>
                        <th className="py-3 px-4">Kullanım</th>
                        <th className="py-3 px-4 text-right">Hızlı İşlem</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {planMembers.map((m) => {
                        const eff = resolveEffectiveSubscription(
                          m.subscription,
                          m.createdAt
                        );
                        const endIso = eff.trialEndsAt || eff.periodEndsAt;
                        return (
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
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded border ${
                                  eff.plan === 'premium'
                                    ? 'bg-slate-900 text-amber-300 border-slate-800'
                                    : eff.plan === 'pro'
                                      ? 'bg-teal-50 text-teal-800 border-teal-200'
                                      : 'bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                              >
                                {eff.plan === 'premium' && <Crown className="w-3 h-3" />}
                                {eff.planName}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded border ${
                                  eff.isExpired
                                    ? 'bg-red-50 text-red-700 border-red-200'
                                    : eff.effectiveStatus === 'trial'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                <Clock className="w-3 h-3" />
                                {eff.isExpired
                                  ? 'Süresi Doldu'
                                  : eff.effectiveStatus === 'trial'
                                    ? 'Deneme'
                                    : 'Aktif'}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="font-mono text-xs font-medium text-slate-800">
                                {eff.isExpired
                                  ? 'Sona erdi'
                                  : eff.remainingDays === null
                                    ? 'Süresiz Aktif'
                                    : `${eff.remainingDays} gün kaldı`}
                              </div>
                              {endIso && (
                                <div className="text-[11px] font-mono text-slate-500">
                                  {formatShortDate(endIso)}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                              {m.usage.productCount} ür. · {m.usage.monthlyOrderCount ?? m.usage.orderCount} sip./ay · {m.usage.customerCount} müş.
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openPlanDialog(m, 'pro', 'trial', 7)}
                                  className="px-2.5 py-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md"
                                >
                                  +7g Gold Deneme
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openPlanDialog(m)}
                                  className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
                                >
                                  Düzenle
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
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

      {/* Custom Plan & Trial Management Modal */}
      {memberToManagePlan && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-lg w-full p-5 sm:p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700 shrink-0">
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Paket ve Deneme Sürümü Ayarları
                  </h3>
                  <p className="text-xs text-slate-500">
                    {memberToManagePlan.businessName || memberToManagePlan.fullName} (@
                    {memberToManagePlan.username})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMemberToManagePlan(null)}
                disabled={savingPlan}
                className="text-slate-400 hover:text-slate-600 p-1"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Plan Selection */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Tanımlanacak Paket
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {PLAN_ORDER.map((planId) => {
                    const def = PLAN_DEFINITIONS[planId];
                    const selected = editPlan === planId;
                    return (
                      <button
                        key={planId}
                        type="button"
                        onClick={() => setEditPlan(planId)}
                        className={`p-3 rounded-xl border text-left transition-colors ${
                          selected
                            ? planId === 'premium'
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-teal-50 text-teal-950 border-teal-600 ring-1 ring-teal-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="text-xs font-bold">{def.name}</div>
                        <div
                          className={`text-[10px] font-mono font-semibold mt-0.5 ${
                            selected && planId === 'premium'
                              ? 'text-teal-300'
                              : 'text-teal-700'
                          }`}
                        >
                          {def.monthlyPriceLabel}
                        </div>
                        <div
                          className={`text-[10px] mt-0.5 ${
                            selected && planId === 'premium'
                              ? 'text-slate-300'
                              : 'text-slate-500'
                          }`}
                        >
                          {def.maxProducts === null
                            ? 'Sınırsız özellik'
                            : `${def.maxProducts} ürün`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Status Mode */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Abonelik Durumu
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'trial', label: 'Deneme Sürümü' },
                      { id: 'active', label: 'Aktif Paket' },
                      { id: 'expired', label: 'Süresi Doldu' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setEditStatus(opt.id);
                        if (opt.id === 'trial') {
                          setEditDurationMode('days');
                          if (!editDays || editDays === '30') setEditDays('7');
                        }
                      }}
                      className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                        editStatus === opt.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Duration Control */}
              {editStatus !== 'expired' && (
                <div className="space-y-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-700">
                      {editStatus === 'trial' ? 'Deneme Süresi (Gün)' : 'Paket Süresi'}
                    </label>
                    {editStatus === 'active' && (
                      <div className="inline-flex bg-white border border-slate-200 rounded-md p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setEditDurationMode('days')}
                          className={`px-2 py-0.5 rounded ${
                            editDurationMode === 'days'
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600'
                          }`}
                        >
                          Süreli
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditDurationMode('unlimited')}
                          className={`px-2 py-0.5 rounded ${
                            editDurationMode === 'unlimited'
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600'
                          }`}
                        >
                          Süresiz
                        </button>
                      </div>
                    )}
                  </div>

                  {(editStatus === 'trial' || editDurationMode === 'days') && (
                    <>
                      <div className="flex flex-wrap gap-1.5">
                        {[7, 14, 30, 90, 365].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setEditDays(String(d))}
                            className={`px-2.5 py-1 text-xs font-mono rounded border transition-colors ${
                              editDays === String(d)
                                ? 'bg-teal-700 text-white border-teal-700'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            +{d} gün
                          </button>
                        ))}
                      </div>
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        value={editDays}
                        onChange={(e) => setEditDays(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                      />
                      <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editExtendFromCurrent}
                          onChange={(e) => setEditExtendFromCurrent(e.target.checked)}
                          className="rounded border-slate-300 text-teal-700"
                        />
                        <span>Mevcut kalan sürenin üzerine ekle</span>
                      </label>
                    </>
                  )}
                </div>
              )}

              {/* Admin Note */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Müşteriye Görünecek Paket Notu (İsteğe bağlı)
                </label>
                <input
                  type="text"
                  value={editAdminNote}
                  onChange={(e) => setEditAdminNote(e.target.value)}
                  maxLength={300}
                  placeholder="Örn: Havale onaylandı · Özel 14 gün Gold deneme tanımlandı"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
              </div>

              {memberToManagePlan.subscription?.pendingUpgradeRequest && (
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer bg-sky-50 border border-sky-200 rounded-lg px-3 py-2">
                  <input
                    type="checkbox"
                    checked={clearPendingReq}
                    onChange={(e) => setClearPendingReq(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700"
                  />
                  <span>Bekleyen paket yükseltme talebini tamamlandı olarak kapat</span>
                </label>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setMemberToManagePlan(null)}
                disabled={savingPlan}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={() => void handleSaveSubscription()}
                disabled={savingPlan}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg"
              >
                {savingPlan ? 'Kaydediliyor...' : 'Paketi Kaydet'}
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
