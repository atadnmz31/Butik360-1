import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Crown,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  PLAN_DEFINITIONS,
  PLAN_ORDER,
  resolveEffectiveSubscription,
} from '../../shared/plans';
import { useAuth } from '../context/AuthContext';
import {
  MemberSubscription,
  SubscriptionPlanId,
  SubscriptionUsageSummary,
} from '../types/butikos';
import { formatDateTime, formatNumber, formatShortDate } from '../utils/formatters';

interface UsageMeterProps {
  label: string;
  used: number;
  limit: number | null;
}

function UsageMeter({ label, used, limit }: UsageMeterProps) {
  const ratio = limit && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const nearLimit = limit !== null && used >= limit * 0.85;
  const overLimit = limit !== null && used >= limit;

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-slate-600 font-medium">{label}</span>
        <span className="font-mono font-semibold tabular-nums text-slate-900">
          {formatNumber(used)} / {limit === null ? 'Sınırsız' : formatNumber(limit)}
        </span>
      </div>
      <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
        <div
          className={`h-full transition-all rounded-full ${
            limit === null
              ? 'bg-teal-600 w-1/4'
              : overLimit
                ? 'bg-red-600'
                : nearLimit
                  ? 'bg-amber-500'
                  : 'bg-teal-600'
          }`}
          style={limit === null ? undefined : { width: `${Math.max(used > 0 ? 4 : 0, ratio)}%` }}
        />
      </div>
      <div className="text-[11px] text-slate-500">
        {limit === null
          ? 'Paketinizde bu kaynak sınırsızdır.'
          : overLimit
            ? 'Paket limitine ulaştınız. Yeni kayıt eklemek için üst pakete geçebilirsiniz.'
            : `${formatNumber(Math.max(0, limit - used))} adet kalan kullanım hakkı`}
      </div>
    </div>
  );
}

export function SubscriptionView() {
  const { subscription: authSub, setSubscription } = useAuth();
  const [usage, setUsage] = useState<SubscriptionUsageSummary>({
    productCount: 0,
    monthlyOrderCount: 0,
    customerCount: 0,
  });
  const [localSub, setLocalSub] = useState<MemberSubscription | undefined>(authSub);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Upgrade request dialog
  const [requestPlan, setRequestPlan] = useState<SubscriptionPlanId | null>(null);
  const [requestNote, setRequestNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadSubscription = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/workspace/subscription', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) {
        setError('Üyelik bilgileri yüklenemedi.');
        return;
      }
      const json = (await res.json()) as {
        subscription?: MemberSubscription;
        usage?: SubscriptionUsageSummary;
      };
      if (json.subscription) {
        setLocalSub(json.subscription);
        setSubscription(json.subscription);
      }
      if (json.usage) {
        setUsage(json.usage);
      }
    } catch {
      setError('Sunucu bağlantısı kurulamadı.');
    } finally {
      setLoading(false);
    }
  }, [setSubscription]);

  useEffect(() => {
    void loadSubscription();
  }, [loadSubscription]);

  const effective = resolveEffectiveSubscription(localSub ?? authSub);
  const currentDef = PLAN_DEFINITIONS[effective.plan];

  const handleSubmitRequest = async () => {
    if (!requestPlan || submitting) return;
    setSubmitting(true);
    setError('');
    setFeedback('');

    try {
      const res = await fetch('/api/workspace/subscription/request', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Butik360',
        },
        body: JSON.stringify({
          requestedPlan: requestPlan,
          note: requestNote.trim() || undefined,
        }),
      });
      const json = (await res.json()) as {
        subscription?: MemberSubscription;
        usage?: SubscriptionUsageSummary;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || 'Yükseltme talebi gönderilemedi.');
        return;
      }
      if (json.subscription) {
        setLocalSub(json.subscription);
        setSubscription(json.subscription);
      }
      if (json.usage) {
        setUsage(json.usage);
      }
      const targetName = PLAN_DEFINITIONS[requestPlan].name;
      setRequestPlan(null);
      setRequestNote('');
      setFeedback(
        `${targetName} paket geçiş talebiniz platform yöneticisine iletildi. Onaylandığında paketiniz otomatik olarak güncellenir.`
      );
    } catch {
      setError('Sunucu bağlantısı kurulamadı.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {feedback && (
        <div className="flex items-center justify-between gap-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-sm">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback('')}
            className="text-emerald-700 hover:text-emerald-900"
            aria-label="Kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Active Subscription Summary Card */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                effective.isExpired
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : effective.plan === 'premium'
                    ? 'bg-slate-900 border-slate-900 text-amber-300'
                    : effective.plan === 'pro'
                      ? 'bg-teal-50 border-teal-200 text-teal-700'
                      : 'bg-slate-100 border-slate-200 text-slate-700'
              }`}
            >
              {effective.isExpired ? (
                <AlertTriangle className="w-5 h-5" />
              ) : effective.plan === 'premium' ? (
                <Crown className="w-5 h-5" />
              ) : effective.plan === 'pro' ? (
                <Sparkles className="w-5 h-5" />
              ) : (
                <ShieldCheck className="w-5 h-5" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl font-bold text-slate-900">
                  {currentDef.name} Paket
                </h2>
                <span
                  className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                    effective.isExpired
                      ? 'bg-red-50 text-red-700 border-red-200'
                      : effective.effectiveStatus === 'trial'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {effective.isExpired
                    ? 'Süresi Doldu'
                    : effective.effectiveStatus === 'trial'
                      ? 'Ücretsiz Deneme Sürümü'
                      : 'Aktif Abonelik'}
                </span>
              </div>
              <p className="text-sm text-slate-500 mt-1">{currentDef.tagline}</p>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-left md:text-right shrink-0">
            <div className="flex items-center md:justify-end gap-1.5 text-xs text-slate-500">
              <Clock className="w-3.5 h-3.5" />
              <span>
                {effective.effectiveStatus === 'trial'
                  ? 'Deneme Süresi'
                  : effective.isExpired
                    ? 'Durum'
                    : 'Abonelik Süresi'}
              </span>
            </div>
            <div
              className={`font-display text-lg font-bold tabular-nums mt-0.5 ${
                effective.isExpired
                  ? 'text-red-700'
                  : effective.remainingDays !== null && effective.remainingDays <= 3
                    ? 'text-amber-700'
                    : 'text-slate-900'
              }`}
            >
              {effective.isExpired
                ? 'Sona Erdi'
                : effective.remainingDays === null
                  ? 'Süresiz Aktif'
                  : `${effective.remainingDays} Gün Kaldı`}
            </div>
            {(effective.trialEndsAt || effective.periodEndsAt) && (
              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                Bitiş: {formatShortDate(effective.trialEndsAt || effective.periodEndsAt!)}
              </div>
            )}
          </div>
        </div>

        {effective.isExpired && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-xs sm:text-sm text-red-800 leading-relaxed">
            <strong>Deneme veya paket süreniz tamamlandı.</strong> Mevcut ürün, sipariş ve müşteri kayıtlarınız silinmeden korunmaktadır. Yeni kayıt eklemek ve tüm araçları kullanmaya devam etmek için aşağıdan paket talebinizi iletebilirsiniz.
          </div>
        )}

        {effective.pendingUpgradeRequest && (
          <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 text-xs sm:text-sm text-sky-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <strong>Bekleyen Paket Talebiniz:</strong>{' '}
              {PLAN_DEFINITIONS[effective.pendingUpgradeRequest.requestedPlan].name} Paket
              {effective.pendingUpgradeRequest.note
                ? ` — "${effective.pendingUpgradeRequest.note}"`
                : ''}
            </div>
            <span className="font-mono text-[11px] text-sky-700 shrink-0">
              {formatDateTime(effective.pendingUpgradeRequest.requestedAt)}
            </span>
          </div>
        )}

        {effective.adminNote && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-700">
            <span className="font-semibold text-slate-900">Yönetici Notu:</span>{' '}
            {effective.adminNote}
          </div>
        )}

        {/* Usage Meters */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold text-slate-500">
            Mevcut Paket Kullanımınız {loading ? '(Güncelleniyor...)' : ''}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <UsageMeter
              label="Kayıtlı Ürün Sayısı"
              used={usage.productCount}
              limit={currentDef.maxProducts}
            />
            <UsageMeter
              label="Bu Ayki Sipariş Sayısı"
              used={usage.monthlyOrderCount}
              limit={currentDef.maxMonthlyOrders}
            />
            <UsageMeter
              label="Kayıtlı Müşteri Sayısı"
              used={usage.customerCount}
              limit={currentDef.maxCustomers}
            />
          </div>
        </div>
      </section>

      {/* 3-Tier Plan Comparison */}
      <section className="space-y-4">
        <div>
          <h3 className="font-display text-lg font-bold text-slate-900">
            Üyelik Paketleri ve Özellikler
          </h3>
          <p className="text-sm text-slate-500 mt-0.5">
            Tüm yeni üyeler Standart paketi 7 gün ücretsiz dener. İşletmeniz büyüdükçe tek tıkla Gold (499 TL) veya Platinium (799 TL) pakete geçiş talep edebilirsiniz.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
          {PLAN_ORDER.map((planId) => {
            const def = PLAN_DEFINITIONS[planId];
            const isCurrent = effective.plan === planId;
            const isPremium = planId === 'premium';
            const isPendingThis =
              effective.pendingUpgradeRequest?.requestedPlan === planId;

            return (
              <div
                key={planId}
                className={`rounded-2xl border p-6 flex flex-col justify-between gap-6 ${
                  isPremium
                    ? 'bg-slate-950 text-white border-slate-800'
                    : isCurrent
                      ? 'bg-white border-teal-600 ring-1 ring-teal-600'
                      : 'bg-white border-slate-200'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div
                        className={`text-xs font-medium ${
                          isPremium ? 'text-teal-400' : 'text-slate-500'
                        }`}
                      >
                        {def.tierLabel}
                      </div>
                      <h4 className="font-display text-xl font-bold mt-0.5 flex items-center gap-2">
                        {isPremium && <Crown className="w-4 h-4 text-amber-300" />}
                        <span>{def.name}</span>
                      </h4>
                    </div>
                    {isCurrent && (
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded border shrink-0 ${
                          isPremium
                            ? 'bg-teal-950 text-teal-300 border-teal-800'
                            : 'bg-teal-50 text-teal-800 border-teal-200'
                        }`}
                      >
                        Mevcut
                      </span>
                    )}
                  </div>

                  {/* Monthly Price */}
                  <div className="flex items-baseline gap-1.5 pt-1">
                    <span
                      className={`font-display text-3xl font-bold font-mono tabular-nums tracking-tight ${
                        isPremium ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      {def.monthlyPriceTL} TL
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        isPremium ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      / ay
                    </span>
                  </div>

                  <p
                    className={`text-xs sm:text-sm leading-relaxed ${
                      isPremium ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    {def.tagline}
                  </p>

                  <div
                    className={`grid grid-cols-3 gap-2 rounded-xl p-3 text-center border ${
                      isPremium
                        ? 'bg-slate-900 border-slate-800'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div>
                      <div
                        className={`text-[10px] ${
                          isPremium ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        Ürün
                      </div>
                      <div className="font-mono text-xs font-bold mt-0.5">
                        {def.maxProducts === null ? 'Sınırsız' : def.maxProducts}
                      </div>
                    </div>
                    <div>
                      <div
                        className={`text-[10px] ${
                          isPremium ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        Sipariş/Ay
                      </div>
                      <div className="font-mono text-xs font-bold mt-0.5">
                        {def.maxMonthlyOrders === null
                          ? 'Sınırsız'
                          : def.maxMonthlyOrders}
                      </div>
                    </div>
                    <div>
                      <div
                        className={`text-[10px] ${
                          isPremium ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        Müşteri
                      </div>
                      <div className="font-mono text-xs font-bold mt-0.5">
                        {def.maxCustomers === null ? 'Sınırsız' : def.maxCustomers}
                      </div>
                    </div>
                  </div>

                  <ul className="space-y-2.5 pt-1">
                    {def.highlights.map((item) => (
                      <li
                        key={item}
                        className={`flex items-start gap-2 text-xs sm:text-sm ${
                          isPremium ? 'text-slate-200' : 'text-slate-700'
                        }`}
                      >
                        <Check
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            isPremium ? 'text-teal-400' : 'text-teal-700'
                          }`}
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setRequestPlan(planId);
                    setRequestNote('');
                  }}
                  disabled={isCurrent && !effective.isExpired && effective.effectiveStatus !== 'trial'}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 ${
                    isPremium
                      ? 'bg-teal-500 hover:bg-teal-400 text-slate-950'
                      : isCurrent && !effective.isExpired && effective.effectiveStatus !== 'trial'
                        ? 'bg-slate-100 text-slate-500 cursor-default'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {isPendingThis
                      ? 'Talebi Güncelle'
                      : isCurrent && effective.isExpired
                        ? `${def.name} Paketi Yenile`
                        : isCurrent && effective.effectiveStatus === 'trial'
                          ? `${def.name} Pakete Geç`
                          : isCurrent
                            ? 'Aktif Paketiniz'
                            : `${def.name} Paketi Talep Et`}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Upgrade Request Modal */}
      {requestPlan && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-md w-full p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {PLAN_DEFINITIONS[requestPlan].name} Paket Talebi{' '}
                  <span className="font-mono text-teal-700 text-base">
                    ({PLAN_DEFINITIONS[requestPlan].monthlyPriceLabel})
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Talebiniz Butik360 yöneticisine iletilir ve onay sonrası paketiniz tanımlanır.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRequestPlan(null)}
                disabled={submitting}
                className="text-slate-400 hover:text-slate-600 p-1"
                aria-label="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Not veya Talep Mesajı (İsteğe bağlı)
              </label>
              <textarea
                rows={3}
                value={requestNote}
                onChange={(e) => setRequestNote(e.target.value)}
                maxLength={300}
                placeholder="Örn: Aylık geçiş yapmak istiyorum veya 14 gün deneme rica edebilir miyim?"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setRequestPlan(null)}
                disabled={submitting}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={() => void handleSubmitRequest()}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Gönderiliyor...' : 'Talebi Gönder'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
