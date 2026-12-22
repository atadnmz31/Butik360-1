import type {
  MemberSubscription,
  NavSection,
  SubscriptionPlanId,
  SubscriptionStatus,
} from '../src/types/butikos.ts';

export type PlanFeatureKey =
  | 'messages'
  | 'returns'
  | 'profitability'
  | 'messagesImport'
  | 'messagesApi';

export interface PlanDefinition {
  id: SubscriptionPlanId;
  name: string;
  tagline: string;
  monthlyPriceTL: number;
  monthlyPriceLabel: string;
  tierLabel: string;
  maxProducts: number | null;
  maxMonthlyOrders: number | null;
  maxCustomers: number | null;
  allowedSections: NavSection[];
  features: PlanFeatureKey[];
  highlights: string[];
}

export const DEFAULT_TRIAL_DAYS = 7;

export const PLAN_ORDER: SubscriptionPlanId[] = ['standart', 'pro', 'premium'];

export const PLAN_DEFINITIONS: Record<SubscriptionPlanId, PlanDefinition> = {
  standart: {
    id: 'standart',
    name: 'Standart',
    tagline: 'Yeni başlayan butikler için temel stok, sipariş ve müşteri takibi.',
    monthlyPriceTL: 299,
    monthlyPriceLabel: '299 TL / ay',
    tierLabel: 'Başlangıç Paketi',
    maxProducts: 50,
    maxMonthlyOrders: 150,
    maxCustomers: 200,
    allowedSections: ['dashboard', 'products', 'orders', 'customers', 'subscription'],
    features: [],
    highlights: [
      'Yeni üyelere 7 gün ücretsiz deneme süresi',
      '50 ürün ve varyant (beden/renk) stok takibi',
      'Aylık 150 sipariş ve 200 müşteri kaydı',
      'Ana yönetim paneli ve temel sipariş takibi',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Gold',
    tagline: 'Büyüyen işletmeler için WhatsApp/Instagram yönlendirme, bildirim takibi ve iade yönetimi.',
    monthlyPriceTL: 499,
    monthlyPriceLabel: '499 TL / ay',
    tierLabel: 'Büyüme Paketi',
    maxProducts: 300,
    maxMonthlyOrders: 1500,
    maxCustomers: 2500,
    allowedSections: [
      'dashboard',
      'products',
      'orders',
      'messages',
      'returns',
      'customers',
      'subscription',
    ],
    features: ['messages', 'returns'],
    highlights: [
      'Standart paketteki tüm özellikler',
      '300 ürün, aylık 1.500 sipariş, 2.500 müşteri',
      'WhatsApp & Instagram mesaj bildirimi ve tek tıkla uygulama yönlendirme',
      'İade talebi ve stoka geri alma yönetimi',
    ],
  },
  premium: {
    id: 'premium',
    name: 'Platinium',
    tagline: 'Tüm modüller, kâr analizi ve sınırsız işletme kullanımı.',
    monthlyPriceTL: 799,
    monthlyPriceLabel: '799 TL / ay',
    tierLabel: 'Tam Kapsamlı Paket',
    maxProducts: null,
    maxMonthlyOrders: null,
    maxCustomers: null,
    allowedSections: [
      'dashboard',
      'products',
      'orders',
      'messages',
      'profitability',
      'returns',
      'customers',
      'subscription',
    ],
    features: [
      'messages',
      'returns',
      'profitability',
      'messagesImport',
      'messagesApi',
    ],
    highlights: [
      'Sınırsız ürün, aylık sipariş ve müşteri kaydı',
      'Detaylı maliyet, komisyon, reklam ve net kâr / zarar analizi',
      'Öncelikli WhatsApp & Instagram yönlendirme ve tüm mesaj bildirim araçları',
      'Tüm gelecek özelliklere ve raporlara tam erişim',
    ],
  },
};

export interface EffectiveSubscriptionInfo {
  plan: SubscriptionPlanId;
  planName: string;
  status: SubscriptionStatus;
  effectiveStatus: SubscriptionStatus;
  isExpired: boolean;
  startedAt: string;
  trialEndsAt?: string;
  periodEndsAt?: string;
  remainingDays: number | null;
  adminNote?: string;
  updatedAt: string;
  pendingUpgradeRequest?: {
    requestedPlan: SubscriptionPlanId;
    note?: string;
    requestedAt: string;
  };
}

export function createInitialTrialSubscription(nowIso?: string): MemberSubscription {
  const start = nowIso ? new Date(nowIso) : new Date();
  const trialEnd = new Date(start.getTime() + DEFAULT_TRIAL_DAYS * 24 * 60 * 60 * 1000);
  return {
    plan: 'standart',
    status: 'trial',
    startedAt: start.toISOString(),
    trialEndsAt: trialEnd.toISOString(),
    updatedAt: start.toISOString(),
  };
}

export function resolveEffectiveSubscription(
  raw: MemberSubscription | undefined,
  fallbackCreatedAt?: string,
  nowMs: number = Date.now()
): EffectiveSubscriptionInfo {
  const sub: MemberSubscription =
    raw && PLAN_DEFINITIONS[raw.plan]
      ? raw
      : createInitialTrialSubscription(fallbackCreatedAt);

  const def = PLAN_DEFINITIONS[sub.plan];
  let effectiveStatus: SubscriptionStatus = sub.status;
  let expiresIso: string | undefined;

  if (sub.status === 'trial') {
    expiresIso = sub.trialEndsAt;
  } else if (sub.status === 'active') {
    expiresIso = sub.periodEndsAt;
  }

  let remainingDays: number | null = null;
  if (expiresIso) {
    const expMs = new Date(expiresIso).getTime();
    if (Number.isFinite(expMs)) {
      const diffMs = expMs - nowMs;
      if (diffMs <= 0) {
        effectiveStatus = 'expired';
        remainingDays = 0;
      } else {
        remainingDays = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
      }
    }
  }

  const isExpired = effectiveStatus === 'expired';

  return {
    plan: sub.plan,
    planName: def.name,
    status: sub.status,
    effectiveStatus,
    isExpired,
    startedAt: sub.startedAt,
    trialEndsAt: sub.trialEndsAt,
    periodEndsAt: sub.periodEndsAt,
    remainingDays,
    adminNote: sub.adminNote,
    updatedAt: sub.updatedAt,
    pendingUpgradeRequest: sub.pendingUpgradeRequest,
  };
}

export function canAccessSection(
  plan: SubscriptionPlanId,
  section: NavSection
): boolean {
  return PLAN_DEFINITIONS[plan].allowedSections.includes(section);
}

export function hasPlanFeature(
  plan: SubscriptionPlanId,
  feature: PlanFeatureKey
): boolean {
  return PLAN_DEFINITIONS[plan].features.includes(feature);
}

export function getRequiredPlanForSection(
  section: NavSection
): SubscriptionPlanId {
  for (const id of PLAN_ORDER) {
    if (PLAN_DEFINITIONS[id].allowedSections.includes(section)) {
      return id;
    }
  }
  return 'premium';
}

export function getRequiredPlanForFeature(
  feature: PlanFeatureKey
): SubscriptionPlanId {
  for (const id of PLAN_ORDER) {
    if (PLAN_DEFINITIONS[id].features.includes(feature)) {
      return id;
    }
  }
  return 'premium';
}
