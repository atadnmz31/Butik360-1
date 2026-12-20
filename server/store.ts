import fs from 'node:fs';
import path from 'node:path';
import { createEmptyStoreData } from '../src/data/seedData.ts';
import {
  AUTHORIZED_ADMIN_USERNAME,
  hashPasswordScrypt,
  verifyScryptHash,
} from './auth.ts';
import {
  getPersistentDataDir,
  getStorageModeInfo,
  isCloudKvConfigured,
  isWritableEnv,
  kvGetJson,
  kvSetJson,
} from './storage.ts';
import {
  createInitialTrialSubscription,
  resolveEffectiveSubscription,
} from '../shared/plans.ts';
import type {
  AdminMemberWithUsage,
  ButikosStoreData,
  CancelledMemberInfo,
  ConversationStatus,
  ConversationThread,
  Customer,
  InboxMessageItem,
  MemberAccount,
  MemberSubscription,
  MessageChannel,
  MessageDeliveryStatus,
  MessageDirection,
  Order,
  OrderStatus,
  PaymentStatus,
  PlatformAdminData,
  PlatformBackupPayload,
  Product,
  ProductCostBreakdown,
  ReturnRequest,
  ReturnStatus,
  SubscriptionPlanId,
  SubscriptionStatus,
  SubscriptionUsageSummary,
  TenantChannelStatus,
} from '../src/types/butikos.ts';

const SAFE_MEMBER_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;

interface TenantChannelSecrets {
  whatsappPhoneNumberId?: string;
  whatsappAccessToken?: string;
  instagramAccountId?: string;
  instagramAccessToken?: string;
}

function getTenantsDir(): string {
  return path.join(getPersistentDataDir(), 'tenants');
}

function getChannelsDir(): string {
  return path.join(getPersistentDataDir(), 'tenant-channels');
}

function getMembersFilePath(): string {
  return path.join(getPersistentDataDir(), 'members.json');
}

function getCancelledMembersFilePath(): string {
  return path.join(getPersistentDataDir(), 'cancelled-members.json');
}

function getTenantFilePath(memberId: string): string {
  if (!SAFE_MEMBER_ID_RE.test(memberId)) {
    throw new Error('Geçersiz işletme kimliği.');
  }
  const dir = getTenantsDir();
  const resolved = path.resolve(dir, `${memberId}.json`);
  if (!resolved.startsWith(dir + path.sep)) {
    throw new Error('Yetkisiz dosya yolu.');
  }
  return resolved;
}

function getChannelFilePath(memberId: string): string {
  if (!SAFE_MEMBER_ID_RE.test(memberId)) {
    throw new Error('Geçersiz işletme kimliği.');
  }
  const dir = getChannelsDir();
  const resolved = path.resolve(dir, `${memberId}.json`);
  if (!resolved.startsWith(dir + path.sep)) {
    throw new Error('Yetkisiz dosya yolu.');
  }
  return resolved;
}

function generateServerId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

const tenantStores = new Map<string, ButikosStoreData>();
const tenantChannels = new Map<string, TenantChannelSecrets>();
let memoryMembers: MemberAccount[] | null = null;
let memoryCancelledMembers: CancelledMemberInfo[] | null = null;
let kvHydratedMembers = false;

export async function ensureMembersHydrated(): Promise<void> {
  if (kvHydratedMembers && memoryMembers !== null && memoryCancelledMembers !== null) {
    return;
  }

  if (isCloudKvConfigured()) {
    const [kvMem, kvCan] = await Promise.all([
      kvGetJson<MemberAccount[]>('butik360:members'),
      kvGetJson<CancelledMemberInfo[]>('butik360:cancelled'),
    ]);
    if (Array.isArray(kvMem)) {
      memoryMembers = kvMem;
    }
    if (Array.isArray(kvCan)) {
      memoryCancelledMembers = kvCan;
    }
    kvHydratedMembers = true;
  }

  loadMembers();
  loadCancelledMembers();
}

export async function ensureTenantHydrated(memberId: string): Promise<ButikosStoreData> {
  const existing = tenantStores.get(memberId);
  if (existing) return existing;

  if (isCloudKvConfigured()) {
    const kvTenant = await kvGetJson<Partial<ButikosStoreData>>(
      `butik360:tenant:${memberId}`
    );
    if (kvTenant && Array.isArray(kvTenant.products)) {
      const normalized: ButikosStoreData = {
        products: kvTenant.products,
        orders: Array.isArray(kvTenant.orders) ? kvTenant.orders : [],
        returns: Array.isArray(kvTenant.returns) ? kvTenant.returns : [],
        customers: Array.isArray(kvTenant.customers) ? kvTenant.customers : [],
        messages: Array.isArray(kvTenant.messages) ? kvTenant.messages : [],
      };
      tenantStores.set(memberId, normalized);
      return normalized;
    }
  }

  return loadTenantStore(memberId);
}

async function ensureChannelHydrated(memberId: string): Promise<TenantChannelSecrets> {
  const existing = tenantChannels.get(memberId);
  if (existing) return existing;

  if (isCloudKvConfigured()) {
    const kvCh = await kvGetJson<TenantChannelSecrets>(
      `butik360:channel:${memberId}`
    );
    if (kvCh && typeof kvCh === 'object') {
      tenantChannels.set(memberId, kvCh);
      return kvCh;
    }
  }

  return loadTenantChannels(memberId);
}

function loadMembers(): MemberAccount[] {
  if (memoryMembers) return memoryMembers;

  if (isWritableEnv()) {
    try {
      const filePath = getMembersFilePath();
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw) as MemberAccount[];
        if (Array.isArray(parsed)) {
          memoryMembers = parsed;
          return memoryMembers;
        }
      }
    } catch {
      // ignore parse failure
    }
  }

  memoryMembers = [];
  return memoryMembers;
}

async function saveMembers(members: MemberAccount[]): Promise<void> {
  memoryMembers = members;
  if (isCloudKvConfigured()) {
    await kvSetJson('butik360:members', members);
  }
  if (!isWritableEnv()) return;
  try {
    const dir = getPersistentDataDir();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(getMembersFilePath(), JSON.stringify(members, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch {
    // ignore read-only error
  }
}

function loadCancelledMembers(): CancelledMemberInfo[] {
  if (memoryCancelledMembers) return memoryCancelledMembers;

  if (isWritableEnv()) {
    try {
      const filePath = getCancelledMembersFilePath();
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw) as CancelledMemberInfo[];
        if (Array.isArray(parsed)) {
          memoryCancelledMembers = parsed;
          return memoryCancelledMembers;
        }
      }
    } catch {
      // ignore parse failure
    }
  }

  memoryCancelledMembers = [];
  return memoryCancelledMembers;
}

async function saveCancelledMembers(records: CancelledMemberInfo[]): Promise<void> {
  memoryCancelledMembers = records;
  if (isCloudKvConfigured()) {
    await kvSetJson('butik360:cancelled', records);
  }
  if (!isWritableEnv()) return;
  try {
    const dir = getPersistentDataDir();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(getCancelledMembersFilePath(), JSON.stringify(records, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch {
    // ignore read-only error
  }
}

function loadTenantStore(memberId: string): ButikosStoreData {
  const cached = tenantStores.get(memberId);
  if (cached) return cached;

  if (isWritableEnv()) {
    try {
      const filePath = getTenantFilePath(memberId);
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<ButikosStoreData>;
        if (
          Array.isArray(parsed.products) &&
          Array.isArray(parsed.orders) &&
          Array.isArray(parsed.returns) &&
          Array.isArray(parsed.customers)
        ) {
          const data: ButikosStoreData = {
            products: parsed.products,
            orders: parsed.orders,
            returns: parsed.returns,
            customers: parsed.customers,
            messages: Array.isArray(parsed.messages) ? parsed.messages : [],
          };
          tenantStores.set(memberId, data);
          return data;
        }
      }
    } catch {
      // fall through to clean store
    }
  }

  const fresh = createEmptyStoreData();
  tenantStores.set(memberId, fresh);
  return fresh;
}

async function saveTenantStore(memberId: string, data: ButikosStoreData): Promise<void> {
  tenantStores.set(memberId, data);
  if (isCloudKvConfigured()) {
    await kvSetJson(`butik360:tenant:${memberId}`, data);
  }
  if (!isWritableEnv()) return;
  try {
    const dir = getTenantsDir();
    fs.mkdirSync(dir, { recursive: true });
    const filePath = getTenantFilePath(memberId);
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch {
    // ignore read-only error
  }
}

function loadTenantChannels(memberId: string): TenantChannelSecrets {
  const cached = tenantChannels.get(memberId);
  if (cached) return cached;

  if (isWritableEnv()) {
    try {
      const filePath = getChannelFilePath(memberId);
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw) as TenantChannelSecrets;
        if (parsed && typeof parsed === 'object') {
          tenantChannels.set(memberId, parsed);
          return parsed;
        }
      }
    } catch {
      // ignore
    }
  }

  const empty: TenantChannelSecrets = {};
  tenantChannels.set(memberId, empty);
  return empty;
}

async function saveTenantChannels(
  memberId: string,
  secrets: TenantChannelSecrets
): Promise<void> {
  tenantChannels.set(memberId, secrets);
  if (isCloudKvConfigured()) {
    await kvSetJson(`butik360:channel:${memberId}`, secrets);
  }
  if (!isWritableEnv()) return;
  try {
    const dir = getChannelsDir();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(getChannelFilePath(memberId), JSON.stringify(secrets, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch {
    // ignore
  }
}

const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'yonetici',
  'root',
  'system',
  'butik360',
  AUTHORIZED_ADMIN_USERNAME,
]);

export async function registerCustomerMember(input: {
  businessName?: string;
  fullName: string;
  phone: string;
  username: string;
  password: string;
  city?: string;
  instagramHandle?: string;
}): Promise<
  | {
      ok: true;
      member: {
        id: string;
        username: string;
        businessName?: string;
        fullName: string;
        phone: string;
        city?: string;
        instagramHandle?: string;
        subscription: MemberSubscription;
      };
    }
  | { ok: false; status: number; error: string }
> {
  await ensureMembersHydrated();

  const businessName = input.businessName?.trim() || undefined;
  const fullName = input.fullName?.trim();
  const phone = input.phone?.trim();
  const username = input.username?.trim().toLowerCase();
  const password = input.password ?? '';

  if (!fullName || fullName.length < 2) {
    return { ok: false, status: 400, error: 'Lütfen ad soyad bilginizi girin.' };
  }
  const phoneDigits = phone.replace(/\D/g, '');
  if (phoneDigits.length < 10) {
    return {
      ok: false,
      status: 400,
      error: 'Lütfen geçerli bir telefon numarası girin (ör. 05XX XXX XX XX).',
    };
  }
  if (!/^[a-z0-9._-]{3,24}$/.test(username)) {
    return {
      ok: false,
      status: 400,
      error:
        'Kullanıcı adı 3-24 karakter arasında olmalı ve yalnızca küçük harf, rakam, nokta, alt çizgi veya tire içermelidir.',
    };
  }
  if (RESERVED_USERNAMES.has(username)) {
    return {
      ok: false,
      status: 403,
      error: 'Bu kullanıcı adı rezerve edilmiştir. Lütfen farklı bir kullanıcı adı seçin.',
    };
  }
  if (password.length < 6) {
    return {
      ok: false,
      status: 400,
      error: 'Parola en az 6 karakter olmalıdır.',
    };
  }

  const members = loadMembers();
  if (members.some((m) => m.username === username)) {
    return {
      ok: false,
      status: 409,
      error: 'Bu kullanıcı adı zaten kayıtlı. Lütfen giriş yapın veya başka bir ad deneyin.',
    };
  }

  const nowIso = new Date().toISOString();
  const initialSubscription = createInitialTrialSubscription(nowIso);

  const newMember: MemberAccount = {
    id: generateServerId('mem'),
    username,
    businessName,
    fullName,
    phone,
    city: input.city?.trim() || undefined,
    instagramHandle: input.instagramHandle?.trim() || undefined,
    passwordHash: hashPasswordScrypt(password),
    accountStatus: 'active',
    subscription: initialSubscription,
    createdAt: nowIso,
  };

  await saveMembers([newMember, ...members]);
  await saveTenantStore(newMember.id, createEmptyStoreData());

  return {
    ok: true,
    member: {
      id: newMember.id,
      username: newMember.username,
      businessName: newMember.businessName,
      fullName: newMember.fullName,
      phone: newMember.phone,
      city: newMember.city,
      instagramHandle: newMember.instagramHandle,
      subscription: initialSubscription,
    },
  };
}

export async function authenticateCustomerMember(
  usernameInput: string,
  password: string
): Promise<
  | {
      ok: true;
      member: {
        id: string;
        username: string;
        businessName?: string;
        fullName: string;
        phone: string;
        city?: string;
        instagramHandle?: string;
        subscription: MemberSubscription;
      };
    }
  | { ok: false; status: number; error: string }
> {
  await ensureMembersHydrated();

  const username = usernameInput.trim().toLowerCase();
  if (!username || !password) {
    return {
      ok: false,
      status: 400,
      error: 'Kullanıcı adı ve parola zorunludur.',
    };
  }

  const members = loadMembers();
  const found = members.find((m) => m.username === username);
  if (!found || !verifyScryptHash(password, found.passwordHash)) {
    return {
      ok: false,
      status: 401,
      error: 'Kullanıcı adı veya parola hatalı.',
    };
  }

  if (found.accountStatus === 'frozen') {
    return {
      ok: false,
      status: 403,
      error:
        'Hesabınız platform yöneticisi tarafından geçici olarak dondurulmuştur. Yeniden açtırmak için yönetici ile iletişime geçin.',
    };
  }

  let sub = found.subscription;
  if (!sub) {
    sub = createInitialTrialSubscription();
    await saveMembers(
      members.map((m) => (m.id === found.id ? { ...m, subscription: sub } : m))
    );
  }

  return {
    ok: true,
    member: {
      id: found.id,
      username: found.username,
      businessName: found.businessName,
      fullName: found.fullName,
      phone: found.phone,
      city: found.city,
      instagramHandle: found.instagramHandle,
      subscription: sub,
    },
  };
}

function countOrdersThisMonth(orders: Order[]): number {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  return orders.filter((o) => {
    const d = new Date(o.createdAt);
    return d.getFullYear() === year && d.getMonth() === month;
  }).length;
}

export async function getTenantUsageSummary(
  memberId: string
): Promise<SubscriptionUsageSummary> {
  const tenant = await ensureTenantHydrated(memberId);
  return {
    productCount: tenant.products.length,
    monthlyOrderCount: countOrdersThisMonth(tenant.orders),
    customerCount: tenant.customers.length,
  };
}

export async function getCustomerMemberById(memberId: string) {
  await ensureMembersHydrated();
  const members = loadMembers();
  const found = members.find((m) => m.id === memberId);
  if (!found) return null;

  let sub = found.subscription;
  if (!sub) {
    sub = createInitialTrialSubscription();
    await saveMembers(
      members.map((m) => (m.id === found.id ? { ...m, subscription: sub } : m))
    );
  }

  return {
    id: found.id,
    username: found.username,
    businessName: found.businessName,
    fullName: found.fullName,
    phone: found.phone,
    city: found.city,
    instagramHandle: found.instagramHandle,
    accountStatus: found.accountStatus ?? ('active' as const),
    frozenAt: found.frozenAt,
    frozenReason: found.frozenReason,
    subscription: sub,
  };
}

export async function submitMemberUpgradeRequest(
  memberId: string,
  requestedPlan: SubscriptionPlanId,
  note?: string
): Promise<
  | { ok: true; subscription: MemberSubscription }
  | { ok: false; status: number; error: string }
> {
  await ensureMembersHydrated();
  const members = loadMembers();
  const target = members.find((m) => m.id === memberId);
  if (!target) {
    return { ok: false, status: 404, error: 'Üye işletme kaydı bulunamadı.' };
  }

  const baseSub = target.subscription ?? createInitialTrialSubscription();
  const nowIso = new Date().toISOString();
  const updatedSub: MemberSubscription = {
    ...baseSub,
    updatedAt: nowIso,
    pendingUpgradeRequest: {
      requestedPlan,
      note: note?.trim().slice(0, 300) || undefined,
      requestedAt: nowIso,
    },
  };

  await saveMembers(
    members.map((m) =>
      m.id === memberId ? { ...m, subscription: updatedSub } : m
    )
  );

  return { ok: true, subscription: updatedSub };
}

// ------------------ PLATFORM OWNER (SUPER ADMIN) OPERATIONS ------------------

export async function getPlatformAdminData(): Promise<PlatformAdminData> {
  await ensureMembersHydrated();
  const rawMembers = loadMembers();
  await Promise.all(rawMembers.map((m) => ensureTenantHydrated(m.id)));

  let backfilled = false;
  const membersWithSub = rawMembers.map((m) => {
    if (!m.subscription) {
      backfilled = true;
      return { ...m, subscription: createInitialTrialSubscription() };
    }
    return m;
  });
  if (backfilled) {
    await saveMembers(membersWithSub);
  }

  const members: AdminMemberWithUsage[] = membersWithSub.map((m) => {
    const tenant = loadTenantStore(m.id);
    const totalMessages = (tenant.messages ?? []).reduce(
      (sum, thread) => sum + thread.messages.length,
      0
    );
    const eff = resolveEffectiveSubscription(m.subscription, m.createdAt);
    return {
      id: m.id,
      username: m.username,
      businessName: m.businessName,
      fullName: m.fullName,
      phone: m.phone,
      city: m.city,
      instagramHandle: m.instagramHandle,
      accountStatus: m.accountStatus ?? 'active',
      frozenAt: m.frozenAt,
      frozenReason: m.frozenReason,
      subscription: m.subscription,
      effectiveSubscriptionStatus: eff.effectiveStatus,
      remainingDays: eff.remainingDays,
      createdAt: m.createdAt,
      usage: {
        productCount: tenant.products.length,
        orderCount: tenant.orders.length,
        monthlyOrderCount: countOrdersThisMonth(tenant.orders),
        customerCount: tenant.customers.length,
        returnCount: tenant.returns.length,
        messageCount: totalMessages,
      },
    };
  });

  return {
    members,
    cancelledMembers: loadCancelledMembers(),
    storageInfo: getStorageModeInfo(),
  };
}

export async function updateMemberSubscription(
  memberId: string,
  input: {
    plan: SubscriptionPlanId;
    status: SubscriptionStatus;
    durationDays?: number | null;
    extendFromCurrent?: boolean;
    adminNote?: string;
    clearPendingRequest?: boolean;
  }
): Promise<
  { ok: true; data: PlatformAdminData } | { ok: false; status: number; error: string }
> {
  await ensureMembersHydrated();
  const members = loadMembers();
  const target = members.find((m) => m.id === memberId);
  if (!target) {
    return {
      ok: false,
      status: 404,
      error: 'Paket güncellenecek üye işletme kaydı bulunamadı.',
    };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const currentSub = target.subscription ?? createInitialTrialSubscription();

  const durationDays =
    typeof input.durationDays === 'number' && Number.isFinite(input.durationDays)
      ? Math.max(1, Math.min(3650, Math.round(input.durationDays)))
      : input.durationDays === null
        ? null
        : undefined;

  let trialEndsAt: string | undefined;
  let periodEndsAt: string | undefined;

  if (input.status === 'trial') {
    const days = durationDays ?? 7;
    let baseTime = now.getTime();
    if (input.extendFromCurrent && currentSub.trialEndsAt) {
      const existingEnd = new Date(currentSub.trialEndsAt).getTime();
      if (Number.isFinite(existingEnd) && existingEnd > baseTime) {
        baseTime = existingEnd;
      }
    }
    trialEndsAt = new Date(baseTime + days * 24 * 60 * 60 * 1000).toISOString();
    periodEndsAt = undefined;
  } else if (input.status === 'active') {
    if (durationDays && durationDays > 0) {
      let baseTime = now.getTime();
      if (input.extendFromCurrent && currentSub.periodEndsAt) {
        const existingEnd = new Date(currentSub.periodEndsAt).getTime();
        if (Number.isFinite(existingEnd) && existingEnd > baseTime) {
          baseTime = existingEnd;
        }
      }
      periodEndsAt = new Date(baseTime + durationDays * 24 * 60 * 60 * 1000).toISOString();
    } else if (durationDays === null) {
      // Unlimited / perpetual active subscription
      periodEndsAt = undefined;
    } else {
      periodEndsAt = currentSub.periodEndsAt;
    }
    trialEndsAt = undefined;
  } else {
    // Explicitly mark expired
    const pastIso = new Date(now.getTime() - 60_000).toISOString();
    trialEndsAt = pastIso;
    periodEndsAt = undefined;
  }

  const nextSub: MemberSubscription = {
    plan: input.plan,
    status: input.status,
    startedAt: currentSub.startedAt || nowIso,
    trialEndsAt,
    periodEndsAt,
    adminNote:
      input.adminNote !== undefined
        ? input.adminNote.trim().slice(0, 300) || undefined
        : currentSub.adminNote,
    updatedAt: nowIso,
    pendingUpgradeRequest: input.clearPendingRequest
      ? undefined
      : currentSub.pendingUpgradeRequest,
  };

  await saveMembers(
    members.map((m) => (m.id === memberId ? { ...m, subscription: nextSub } : m))
  );

  return {
    ok: true,
    data: await getPlatformAdminData(),
  };
}

export async function freezeCustomerMember(
  memberId: string,
  reason?: string
): Promise<
  { ok: true; data: PlatformAdminData } | { ok: false; status: number; error: string }
> {
  await ensureMembersHydrated();
  const members = loadMembers();
  const target = members.find((m) => m.id === memberId);
  if (!target) {
    return {
      ok: false,
      status: 404,
      error: 'Dondurulacak üye işletme kaydı bulunamadı.',
    };
  }

  const trimmedReason = reason?.trim().slice(0, 300) || undefined;
  const updated = members.map((m) =>
    m.id === memberId
      ? {
          ...m,
          accountStatus: 'frozen' as const,
          frozenAt: new Date().toISOString(),
          frozenReason: trimmedReason,
        }
      : m
  );
  await saveMembers(updated);

  return {
    ok: true,
    data: await getPlatformAdminData(),
  };
}

export async function unfreezeCustomerMember(
  memberId: string
): Promise<
  { ok: true; data: PlatformAdminData } | { ok: false; status: number; error: string }
> {
  await ensureMembersHydrated();
  const members = loadMembers();
  const target = members.find((m) => m.id === memberId);
  if (!target) {
    return {
      ok: false,
      status: 404,
      error: 'Aktifleştirilecek üye işletme kaydı bulunamadı.',
    };
  }

  const updated = members.map((m) =>
    m.id === memberId
      ? {
          ...m,
          accountStatus: 'active' as const,
          frozenAt: undefined,
          frozenReason: undefined,
        }
      : m
  );
  await saveMembers(updated);

  return {
    ok: true,
    data: await getPlatformAdminData(),
  };
}

export async function terminateCustomerMember(
  memberId: string,
  reason?: string
): Promise<
  { ok: true; data: PlatformAdminData } | { ok: false; status: number; error: string }
> {
  await ensureMembersHydrated();
  const members = loadMembers();
  const target = members.find((m) => m.id === memberId);
  if (!target) {
    return {
      ok: false,
      status: 404,
      error: 'Sonlandırılacak aktif üye kaydı bulunamadı.',
    };
  }

  const trimmedReason = reason?.trim().slice(0, 300) || undefined;
  const cancelledRecord: CancelledMemberInfo = {
    id: target.id,
    username: target.username,
    businessName: target.businessName,
    fullName: target.fullName,
    phone: target.phone,
    city: target.city,
    instagramHandle: target.instagramHandle,
    registeredAt: target.createdAt,
    cancelledAt: new Date().toISOString(),
    reason: trimmedReason,
  };

  await saveMembers(members.filter((m) => m.id !== memberId));
  await saveCancelledMembers([cancelledRecord, ...loadCancelledMembers()]);

  return {
    ok: true,
    data: await getPlatformAdminData(),
  };
}

export async function exportPlatformBackup(): Promise<PlatformBackupPayload> {
  await ensureMembersHydrated();
  const members = loadMembers();
  const cancelledMembers = loadCancelledMembers();
  const tenants: Record<string, ButikosStoreData> = {};

  for (const m of members) {
    tenants[m.id] = await ensureTenantHydrated(m.id);
  }

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    members,
    cancelledMembers,
    tenants,
  };
}

export async function importPlatformBackup(
  payload: Partial<PlatformBackupPayload>,
  mode: 'merge' | 'replace' = 'merge'
): Promise<{
  ok: true;
  importedMembers: number;
  data: PlatformAdminData;
} | { ok: false; status: number; error: string }> {
  await ensureMembersHydrated();
  if (!payload || !Array.isArray(payload.members)) {
    return {
      ok: false,
      status: 400,
      error: 'Geçersiz yedek dosyası biçimi.',
    };
  }

  const validMembers = payload.members.filter(
    (m): m is MemberAccount =>
      Boolean(
        m &&
          typeof m.id === 'string' &&
          SAFE_MEMBER_ID_RE.test(m.id) &&
          typeof m.username === 'string' &&
          typeof m.fullName === 'string' &&
          typeof m.phone === 'string' &&
          typeof m.passwordHash === 'string' &&
          m.passwordHash.startsWith('scrypt$')
      )
  );

  const validCancelled = Array.isArray(payload.cancelledMembers)
    ? payload.cancelledMembers
    : [];

  let nextMembers: MemberAccount[];
  let nextCancelled: CancelledMemberInfo[];
  let importedCount = 0;

  if (mode === 'replace') {
    nextMembers = validMembers;
    nextCancelled = validCancelled;
    importedCount = validMembers.length;
  } else {
    const existing = loadMembers();
    const byUsername = new Map(existing.map((m) => [m.username, m]));
    for (const m of validMembers) {
      if (!byUsername.has(m.username)) {
        byUsername.set(m.username, m);
        importedCount += 1;
      }
    }
    nextMembers = Array.from(byUsername.values());

    const existingCancelled = loadCancelledMembers();
    const seenCancelled = new Set(
      existingCancelled.map((c) => `${c.id}:${c.cancelledAt}`)
    );
    const mergedCancelled = [...existingCancelled];
    for (const c of validCancelled) {
      if (c && c.id && !seenCancelled.has(`${c.id}:${c.cancelledAt}`)) {
        mergedCancelled.push(c);
      }
    }
    nextCancelled = mergedCancelled;
  }

  await saveMembers(nextMembers);
  await saveCancelledMembers(nextCancelled);

  if (payload.tenants && typeof payload.tenants === 'object') {
    for (const [tid, tdata] of Object.entries(payload.tenants)) {
      if (!SAFE_MEMBER_ID_RE.test(tid) || !tdata) continue;
      if (mode === 'merge' && tenantStores.has(tid)) continue;
      await saveTenantStore(tid, {
        products: Array.isArray(tdata.products) ? tdata.products : [],
        orders: Array.isArray(tdata.orders) ? tdata.orders : [],
        returns: Array.isArray(tdata.returns) ? tdata.returns : [],
        customers: Array.isArray(tdata.customers) ? tdata.customers : [],
        messages: Array.isArray(tdata.messages) ? tdata.messages : [],
      });
    }
  }

  return {
    ok: true,
    importedMembers: importedCount,
    data: await getPlatformAdminData(),
  };
}

// ------------------ TENANT BOUTIQUE WORKSPACE OPERATIONS ------------------

export async function getTenantStore(memberId: string): Promise<ButikosStoreData> {
  return ensureTenantHydrated(memberId);
}

export async function addTenantProduct(
  memberId: string,
  input: Omit<Product, 'id' | 'createdAt'>
): Promise<ButikosStoreData> {
  const store = await ensureTenantHydrated(memberId);
  const newProduct: Product = {
    ...input,
    id: generateServerId('prd'),
    createdAt: new Date().toISOString(),
  };
  const next = { ...store, products: [newProduct, ...store.products] };
  await saveTenantStore(memberId, next);
  return next;
}

export async function updateTenantProduct(
  memberId: string,
  updated: Product
): Promise<ButikosStoreData> {
  const store = await ensureTenantHydrated(memberId);
  const next = {
    ...store,
    products: store.products.map((p) => (p.id === updated.id ? updated : p)),
  };
  await saveTenantStore(memberId, next);
  return next;
}

export async function deleteTenantProduct(
  memberId: string,
  productId: string
): Promise<ButikosStoreData> {
  const store = await ensureTenantHydrated(memberId);
  const next = {
    ...store,
    products: store.products.filter((p) => p.id !== productId),
  };
  await saveTenantStore(memberId, next);
  return next;
}

export async function adjustTenantVariantStock(
  memberId: string,
  productId: string,
  variantId: string,
  delta: number
): Promise<ButikosStoreData> {
  const store = await ensureTenantHydrated(memberId);
  const next = {
    ...store,
    products: store.products.map((p) =>
      p.id !== productId
        ? p
        : {
            ...p,
            variants: p.variants.map((v) =>
              v.id === variantId ? { ...v, stock: Math.max(0, v.stock + delta) } : v
            ),
          }
    ),
  };
  await saveTenantStore(memberId, next);
  return next;
}

export async function updateTenantProductCosts(
  memberId: string,
  productId: string,
  purchasePrice: number,
  salePrice: number,
  costs: ProductCostBreakdown
): Promise<ButikosStoreData> {
  const store = await ensureTenantHydrated(memberId);
  const next = {
    ...store,
    products: store.products.map((p) =>
      p.id === productId ? { ...p, purchasePrice, salePrice, costs } : p
    ),
  };
  await saveTenantStore(memberId, next);
  return next;
}

export async function createTenantOrder(
  memberId: string,
  input: Omit<Order, 'id' | 'orderNo' | 'createdAt' | 'customerId'> & {
    customerId?: string;
    instagramHandle?: string;
    city?: string;
  }
): Promise<{ store: ButikosStoreData; order: Order }> {
  const store = await ensureTenantHydrated(memberId);
  const normPhone = input.customerPhone.replace(/\s+/g, '');
  let existingCustomer = store.customers.find(
    (c) =>
      (input.customerId && c.id === input.customerId) ||
      c.phone.replace(/\s+/g, '') === normPhone
  );

  let nextCustomers = store.customers;
  if (!existingCustomer) {
    existingCustomer = {
      id: generateServerId('cus'),
      name: input.customerName.trim(),
      phone: input.customerPhone.trim(),
      instagramHandle: input.instagramHandle?.trim() || undefined,
      city: input.city?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    nextCustomers = [existingCustomer, ...store.customers];
  }

  const maxNum = store.orders.reduce((max, o) => {
    const match = o.orderNo.match(/(\d+)$/);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 1000);

  const createdOrder: Order = {
    id: generateServerId('ord'),
    orderNo: `B360-${maxNum + 1}`,
    customerId: existingCustomer.id,
    customerName: existingCustomer.name,
    customerPhone: existingCustomer.phone,
    channel: input.channel,
    status: input.status,
    paymentStatus: input.paymentStatus,
    items: input.items,
    shippingFeeCharged: input.shippingFeeCharged,
    discountAmount: input.discountAmount,
    totalAmount: input.totalAmount,
    notes: input.notes,
    createdAt: new Date().toISOString(),
  };

  const shouldDeduct = createdOrder.status !== 'İptal Edildi';
  const nextProducts = shouldDeduct
    ? store.products.map((p) => {
        const matchingItems = createdOrder.items.filter((i) => i.productId === p.id);
        if (matchingItems.length === 0) return p;
        return {
          ...p,
          variants: p.variants.map((v) => {
            const qty = matchingItems
              .filter((i) => i.variantId === v.id)
              .reduce((s, i) => s + i.quantity, 0);
            return qty > 0 ? { ...v, stock: Math.max(0, v.stock - qty) } : v;
          }),
        };
      })
    : store.products;

  const next: ButikosStoreData = {
    ...store,
    customers: nextCustomers,
    products: nextProducts,
    orders: [createdOrder, ...store.orders],
  };
  await saveTenantStore(memberId, next);
  return { store: next, order: createdOrder };
}

export async function updateTenantOrderStatus(
  memberId: string,
  orderId: string,
  nextStatus: OrderStatus
): Promise<ButikosStoreData> {
  const store = await ensureTenantHydrated(memberId);
  const target = store.orders.find((o) => o.id === orderId);
  if (!target || target.status === nextStatus) return store;

  const wasCancelled = target.status === 'İptal Edildi';
  const willBeCancelled = nextStatus === 'İptal Edildi';

  let nextProducts = store.products;
  if (!wasCancelled && willBeCancelled) {
    nextProducts = store.products.map((p) => {
      const matching = target.items.filter((i) => i.productId === p.id);
      if (matching.length === 0) return p;
      return {
        ...p,
        variants: p.variants.map((v) => {
          const qty = matching
            .filter((i) => i.variantId === v.id)
            .reduce((s, i) => s + i.quantity, 0);
          return qty > 0 ? { ...v, stock: v.stock + qty } : v;
        }),
      };
    });
  } else if (wasCancelled && !willBeCancelled) {
    nextProducts = store.products.map((p) => {
      const matching = target.items.filter((i) => i.productId === p.id);
      if (matching.length === 0) return p;
      return {
        ...p,
        variants: p.variants.map((v) => {
          const qty = matching
            .filter((i) => i.variantId === v.id)
            .reduce((s, i) => s + i.quantity, 0);
          return qty > 0 ? { ...v, stock: Math.max(0, v.stock - qty) } : v;
        }),
      };
    });
  }

  const next: ButikosStoreData = {
    ...store,
    products: nextProducts,
    orders: store.orders.map((o) =>
      o.id === orderId
        ? {
            ...o,
            status: nextStatus,
            paymentStatus: willBeCancelled
              ? ('İade Edildi' as PaymentStatus)
              : o.paymentStatus,
          }
        : o
    ),
  };
  await saveTenantStore(memberId, next);
  return next;
}

export async function updateTenantOrderPaymentStatus(
  memberId: string,
  orderId: string,
  paymentStatus: PaymentStatus
): Promise<ButikosStoreData> {
  const store = await ensureTenantHydrated(memberId);
  const next: ButikosStoreData = {
    ...store,
    orders: store.orders.map((o) =>
      o.id === orderId ? { ...o, paymentStatus } : o
    ),
  };
  await saveTenantStore(memberId, next);
  return next;
}

export async function createTenantReturn(
  memberId: string,
  input: Omit<ReturnRequest, 'id' | 'returnNo' | 'createdAt'>
): Promise<ButikosStoreData> {
  const store = await ensureTenantHydrated(memberId);
  const maxNum = store.returns.reduce((max, r) => {
    const match = r.returnNo.match(/(\d+)$/);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 300);

  const newReturn: ReturnRequest = {
    ...input,
    id: generateServerId('ret'),
    returnNo: `IAD-${maxNum + 1}`,
    createdAt: new Date().toISOString(),
  };

  const shouldRestockNow =
    newReturn.restocked &&
    (newReturn.status === 'Onaylandı' || newReturn.status === 'Tamamlandı');

  const nextProducts = shouldRestockNow
    ? store.products.map((p) =>
        p.id !== newReturn.productId
          ? p
          : {
              ...p,
              variants: p.variants.map((v) =>
                v.id === newReturn.variantId
                  ? { ...v, stock: v.stock + newReturn.quantity }
                  : v
              ),
            }
      )
    : store.products;

  const next: ButikosStoreData = {
    ...store,
    products: nextProducts,
    returns: [newReturn, ...store.returns],
  };
  await saveTenantStore(memberId, next);
  return next;
}

export async function updateTenantReturnStatus(
  memberId: string,
  returnId: string,
  nextStatus: ReturnStatus,
  restockOnApprove?: boolean
): Promise<ButikosStoreData> {
  const store = await ensureTenantHydrated(memberId);
  const target = store.returns.find((r) => r.id === returnId);
  if (!target) return store;

  const isFinalApproved = nextStatus === 'Onaylandı' || nextStatus === 'Tamamlandı';
  let nextProducts = store.products;
  let nextRestocked = target.restocked;

  if (isFinalApproved && restockOnApprove && !target.restocked) {
    nextRestocked = true;
    nextProducts = store.products.map((p) =>
      p.id !== target.productId
        ? p
        : {
            ...p,
            variants: p.variants.map((v) =>
              v.id === target.variantId ? { ...v, stock: v.stock + target.quantity } : v
            ),
          }
    );
  }

  const next: ButikosStoreData = {
    ...store,
    products: nextProducts,
    returns: store.returns.map((r) =>
      r.id === returnId ? { ...r, status: nextStatus, restocked: nextRestocked } : r
    ),
  };
  await saveTenantStore(memberId, next);
  return next;
}

export async function addTenantCustomer(
  memberId: string,
  input: Omit<Customer, 'id' | 'createdAt'>
): Promise<{ store: ButikosStoreData; customer: Customer }> {
  const store = await ensureTenantHydrated(memberId);
  const customer: Customer = {
    ...input,
    id: generateServerId('cus'),
    createdAt: new Date().toISOString(),
  };
  const next: ButikosStoreData = { ...store, customers: [customer, ...store.customers] };
  await saveTenantStore(memberId, next);
  return { store: next, customer };
}

export async function updateTenantCustomer(
  memberId: string,
  updated: Customer
): Promise<ButikosStoreData> {
  const store = await ensureTenantHydrated(memberId);
  const next: ButikosStoreData = {
    ...store,
    customers: store.customers.map((c) => (c.id === updated.id ? updated : c)),
  };
  await saveTenantStore(memberId, next);
  return next;
}

// ------------------ CHANNEL API CONFIG & MESSAGING ------------------

export async function getTenantChannelStatus(
  memberId: string
): Promise<TenantChannelStatus> {
  const secrets = await ensureChannelHydrated(memberId);
  return {
    whatsappConfigured: Boolean(
      secrets.whatsappPhoneNumberId && secrets.whatsappAccessToken
    ),
    whatsappPhoneNumberId: secrets.whatsappPhoneNumberId || undefined,
    instagramConfigured: Boolean(
      secrets.instagramAccountId && secrets.instagramAccessToken
    ),
    instagramAccountId: secrets.instagramAccountId || undefined,
  };
}

export async function updateTenantChannelConfig(
  memberId: string,
  input: {
    whatsappPhoneNumberId?: string;
    whatsappAccessToken?: string;
    instagramAccountId?: string;
    instagramAccessToken?: string;
    clearWhatsapp?: boolean;
    clearInstagram?: boolean;
  }
): Promise<TenantChannelStatus> {
  const current = await ensureChannelHydrated(memberId);
  const next: TenantChannelSecrets = { ...current };

  if (input.clearWhatsapp) {
    delete next.whatsappPhoneNumberId;
    delete next.whatsappAccessToken;
  } else {
    if (typeof input.whatsappPhoneNumberId === 'string' && input.whatsappPhoneNumberId.trim()) {
      next.whatsappPhoneNumberId = input.whatsappPhoneNumberId.trim();
    }
    if (typeof input.whatsappAccessToken === 'string' && input.whatsappAccessToken.trim()) {
      next.whatsappAccessToken = input.whatsappAccessToken.trim();
    }
  }

  if (input.clearInstagram) {
    delete next.instagramAccountId;
    delete next.instagramAccessToken;
  } else {
    if (typeof input.instagramAccountId === 'string' && input.instagramAccountId.trim()) {
      next.instagramAccountId = input.instagramAccountId.trim();
    }
    if (typeof input.instagramAccessToken === 'string' && input.instagramAccessToken.trim()) {
      next.instagramAccessToken = input.instagramAccessToken.trim();
    }
  }

  await saveTenantChannels(memberId, next);
  return getTenantChannelStatus(memberId);
}

function normalizeContactKey(contact: string): string {
  return contact.trim().toLowerCase().replace(/\s+/g, '');
}

function formatWhatsAppE164(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length === 11) {
    digits = `90${digits.slice(1)}`;
  } else if (digits.length === 10 && digits.startsWith('5')) {
    digits = `90${digits}`;
  }
  return digits;
}

export async function recordTenantMessage(
  memberId: string,
  input: {
    channel: MessageChannel;
    senderName: string;
    senderContact: string;
    text: string;
    direction?: MessageDirection;
    createdAt?: string;
  }
): Promise<ButikosStoreData> {
  const store = await ensureTenantHydrated(memberId);
  const now = input.createdAt || new Date().toISOString();
  const direction: MessageDirection = input.direction ?? 'incoming';
  const cleanName = input.senderName.trim().slice(0, 120) || 'Müşteri';
  const cleanContact = input.senderContact.trim().slice(0, 120);
  const cleanText = input.text.trim().slice(0, 2000);
  const contactKey = normalizeContactKey(cleanContact);

  const newMessage: InboxMessageItem = {
    id: generateServerId('msg'),
    direction,
    text: cleanText,
    deliveryStatus: 'saved',
    createdAt: now,
  };

  const existingList = store.messages ?? [];
  const existingIdx = existingList.findIndex(
    (t) =>
      t.channel === input.channel &&
      normalizeContactKey(t.senderContact) === contactKey
  );

  let updatedThread: ConversationThread;
  let remaining: ConversationThread[];

  if (existingIdx >= 0) {
    const existing = existingList[existingIdx];
    updatedThread = {
      ...existing,
      senderName: cleanName || existing.senderName,
      unreadCount:
        direction === 'incoming' ? existing.unreadCount + 1 : existing.unreadCount,
      status:
        direction === 'incoming' && existing.status === 'Arşivlendi'
          ? 'Açık'
          : existing.status,
      lastMessageAt: now,
      messages: [...existing.messages, newMessage],
    };
    remaining = existingList.filter((_, i) => i !== existingIdx);
  } else {
    updatedThread = {
      id: generateServerId('thr'),
      channel: input.channel,
      senderName: cleanName,
      senderContact: cleanContact,
      unreadCount: direction === 'incoming' ? 1 : 0,
      status: 'Açık',
      lastMessageAt: now,
      messages: [newMessage],
    };
    remaining = existingList;
  }

  const next: ButikosStoreData = {
    ...store,
    messages: [updatedThread, ...remaining],
  };
  await saveTenantStore(memberId, next);
  return next;
}

export async function importTenantMessagesBatch(
  memberId: string,
  input: {
    channel: MessageChannel;
    senderName: string;
    senderContact: string;
    items: Array<{ direction: MessageDirection; text: string; createdAt?: string }>;
  }
): Promise<ButikosStoreData> {
  const store = await ensureTenantHydrated(memberId);
  const now = new Date().toISOString();
  const cleanName = input.senderName.trim().slice(0, 120) || 'Müşteri';
  const cleanContact = input.senderContact.trim().slice(0, 120);
  const contactKey = normalizeContactKey(cleanContact);

  const existingList = store.messages ?? [];
  const existingIdx = existingList.findIndex(
    (t) =>
      t.channel === input.channel &&
      normalizeContactKey(t.senderContact) === contactKey
  );

  const existingMessages = existingIdx >= 0 ? existingList[existingIdx].messages : [];
  const existingKeys = new Set(
    existingMessages.map((m) => `${m.direction}:${m.text.trim()}`)
  );

  const newItems: InboxMessageItem[] = [];
  let incomingAdded = 0;

  for (const item of input.items.slice(0, 200)) {
    const cleanText = item.text.trim().slice(0, 2000);
    if (!cleanText) continue;
    const dedupKey = `${item.direction}:${cleanText}`;
    if (existingKeys.has(dedupKey)) continue;
    existingKeys.add(dedupKey);
    if (item.direction === 'incoming') incomingAdded += 1;
    newItems.push({
      id: generateServerId('msg'),
      direction: item.direction,
      text: cleanText,
      deliveryStatus: 'saved',
      createdAt: item.createdAt || now,
    });
  }

  if (newItems.length === 0) return store;

  let updatedThread: ConversationThread;
  let remaining: ConversationThread[];
  const lastAt = newItems[newItems.length - 1].createdAt;

  if (existingIdx >= 0) {
    const existing = existingList[existingIdx];
    updatedThread = {
      ...existing,
      senderName: cleanName || existing.senderName,
      unreadCount: existing.unreadCount + incomingAdded,
      status: incomingAdded > 0 && existing.status === 'Arşivlendi' ? 'Açık' : existing.status,
      lastMessageAt: lastAt,
      messages: [...existing.messages, ...newItems],
    };
    remaining = existingList.filter((_, i) => i !== existingIdx);
  } else {
    updatedThread = {
      id: generateServerId('thr'),
      channel: input.channel,
      senderName: cleanName,
      senderContact: cleanContact,
      unreadCount: incomingAdded,
      status: 'Açık',
      lastMessageAt: lastAt,
      messages: newItems,
    };
    remaining = existingList;
  }

  const next: ButikosStoreData = {
    ...store,
    messages: [updatedThread, ...remaining],
  };
  await saveTenantStore(memberId, next);
  return next;
}

export async function replyTenantMessage(
  memberId: string,
  threadId: string,
  text: string
): Promise<ButikosStoreData> {
  const store = await ensureTenantHydrated(memberId);
  const existingList = store.messages ?? [];
  const target = existingList.find((t) => t.id === threadId);
  if (!target) return store;

  const now = new Date().toISOString();
  const cleanText = text.trim().slice(0, 2000);
  if (!cleanText) return store;

  const secrets = await ensureChannelHydrated(memberId);
  let deliveryStatus: MessageDeliveryStatus = 'manual_bridge';
  let deliveryError: string | undefined;

  if (
    target.channel === 'WhatsApp' &&
    secrets.whatsappPhoneNumberId &&
    secrets.whatsappAccessToken
  ) {
    const recipientDigits = formatWhatsAppE164(target.senderContact);
    if (recipientDigits.length >= 10) {
      try {
        const res = await fetch(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(secrets.whatsappPhoneNumberId)}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${secrets.whatsappAccessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              to: recipientDigits,
              type: 'text',
              text: { body: cleanText },
            }),
          }
        );
        if (res.ok) {
          deliveryStatus = 'sent_api';
        } else {
          deliveryStatus = 'failed';
          deliveryError = `WhatsApp API yanıtı (${res.status})`;
        }
      } catch {
        deliveryStatus = 'failed';
        deliveryError = 'WhatsApp API sunucusuna erişilemedi.';
      }
    }
  } else if (
    target.channel === 'Instagram' &&
    secrets.instagramAccountId &&
    secrets.instagramAccessToken
  ) {
    const igRecipientId = target.senderContact.startsWith('@ig_')
      ? target.senderContact.slice(4)
      : '';
    if (igRecipientId) {
      try {
        const res = await fetch(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(secrets.instagramAccountId)}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${secrets.instagramAccessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              recipient: { id: igRecipientId },
              message: { text: cleanText },
            }),
          }
        );
        if (res.ok) {
          deliveryStatus = 'sent_api';
        } else {
          deliveryStatus = 'failed';
          deliveryError = `Instagram API yanıtı (${res.status})`;
        }
      } catch {
        deliveryStatus = 'failed';
        deliveryError = 'Instagram API sunucusuna erişilemedi.';
      }
    }
  }

  const replyItem: InboxMessageItem = {
    id: generateServerId('msg'),
    direction: 'outgoing',
    text: cleanText,
    deliveryStatus,
    deliveryError,
    createdAt: now,
  };

  const updatedThread: ConversationThread = {
    ...target,
    unreadCount: 0,
    lastMessageAt: now,
    messages: [...target.messages, replyItem],
  };

  const next: ButikosStoreData = {
    ...store,
    messages: [updatedThread, ...existingList.filter((t) => t.id !== threadId)],
  };
  await saveTenantStore(memberId, next);
  return next;
}

export async function syncInstagramConversations(
  memberId: string
): Promise<
  | { ok: true; syncedThreads: number; store: ButikosStoreData }
  | { ok: false; status: number; error: string }
> {
  const secrets = await ensureChannelHydrated(memberId);
  if (!secrets.instagramAccountId || !secrets.instagramAccessToken) {
    return {
      ok: false,
      status: 400,
      error: 'Önce Kanal API Ayarlarından Instagram Hesap ID ve Erişim Anahtarı (Access Token) tanımlayın.',
    };
  }

  try {
    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(secrets.instagramAccountId)}/conversations?platform=instagram&fields=participants,messages.limit(10){message,from,created_time}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${secrets.instagramAccessToken}`,
      },
    });
    if (!res.ok) {
      return {
        ok: false,
        status: 502,
        error: `Instagram API mesajları çekemedi (HTTP ${res.status}). Token ve izinleri kontrol edin.`,
      };
    }

    const json = (await res.json()) as {
      data?: Array<{
        participants?: { data?: Array<{ id?: string; username?: string; name?: string }> };
        messages?: {
          data?: Array<{
            message?: string;
            from?: { id?: string; username?: string; name?: string };
            created_time?: string;
          }>;
        };
      }>;
    };

    const convs = Array.isArray(json.data) ? json.data : [];
    let synced = 0;

    for (const conv of convs) {
      const participants = conv.participants?.data ?? [];
      const customer =
        participants.find((p) => p.id && p.id !== secrets.instagramAccountId) ??
        participants[0];
      const senderName =
        customer?.name || customer?.username || 'Instagram Müşterisi';
      const senderContact = customer?.username
        ? `@${customer.username.replace(/^@/, '')}`
        : customer?.id
          ? `@ig_${customer.id}`
          : '@instagram_dm';

      const rawMsgs = [...(conv.messages?.data ?? [])].reverse();
      const items: Array<{
        direction: MessageDirection;
        text: string;
        createdAt?: string;
      }> = [];

      for (const m of rawMsgs) {
        if (!m.message?.trim()) continue;
        const isOutgoing = m.from?.id === secrets.instagramAccountId;
        items.push({
          direction: isOutgoing ? 'outgoing' : 'incoming',
          text: m.message,
          createdAt: m.created_time,
        });
      }

      if (items.length > 0) {
        await importTenantMessagesBatch(memberId, {
          channel: 'Instagram',
          senderName,
          senderContact,
          items,
        });
        synced += 1;
      }
    }

    const store = await ensureTenantHydrated(memberId);
    return { ok: true, syncedThreads: synced, store };
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Instagram API sunucusu ile bağlantı kurulamadı.',
    };
  }
}

export async function markTenantThreadRead(
  memberId: string,
  threadId: string
): Promise<ButikosStoreData> {
  const store = await ensureTenantHydrated(memberId);
  const existingList = store.messages ?? [];
  const next: ButikosStoreData = {
    ...store,
    messages: existingList.map((t) =>
      t.id === threadId ? { ...t, unreadCount: 0 } : t
    ),
  };
  await saveTenantStore(memberId, next);
  return next;
}

export async function updateTenantThreadStatus(
  memberId: string,
  threadId: string,
  status: ConversationStatus,
  linkedOrderNo?: string
): Promise<ButikosStoreData> {
  const store = await ensureTenantHydrated(memberId);
  const existingList = store.messages ?? [];
  const next: ButikosStoreData = {
    ...store,
    messages: existingList.map((t) =>
      t.id === threadId
        ? {
            ...t,
            status,
            unreadCount: 0,
            linkedOrderNo: linkedOrderNo ?? t.linkedOrderNo,
          }
        : t
    ),
  };
  await saveTenantStore(memberId, next);
  return next;
}
