import fs from 'node:fs';
import path from 'node:path';
import { createEmptyStoreData } from '../src/data/seedData.ts';
import {
  AUTHORIZED_ADMIN_USERNAME,
  hashPasswordScrypt,
  isWritableEnv,
  verifyScryptHash,
} from './auth.ts';
import type {
  AdminMemberWithUsage,
  ButikosStoreData,
  CancelledMemberInfo,
  Customer,
  MemberAccount,
  Order,
  OrderStatus,
  PaymentStatus,
  PlatformAdminData,
  Product,
  ProductCostBreakdown,
  ReturnRequest,
  ReturnStatus,
} from '../src/types/butikos.ts';

const SAFE_MEMBER_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;

function getDataDir(): string {
  return path.resolve(process.cwd(), '.butik360-data');
}

function getTenantsDir(): string {
  return path.join(getDataDir(), 'tenants');
}

function getMembersFilePath(): string {
  return path.join(getDataDir(), 'members.json');
}

function getCancelledMembersFilePath(): string {
  return path.join(getDataDir(), 'cancelled-members.json');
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

function generateServerId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

const tenantStores = new Map<string, ButikosStoreData>();
let memoryMembers: MemberAccount[] | null = null;
let memoryCancelledMembers: CancelledMemberInfo[] | null = null;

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

function saveMembers(members: MemberAccount[]): void {
  memoryMembers = members;
  if (!isWritableEnv()) return;
  try {
    const dir = getDataDir();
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

function saveCancelledMembers(records: CancelledMemberInfo[]): void {
  memoryCancelledMembers = records;
  if (!isWritableEnv()) return;
  try {
    const dir = getDataDir();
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
  saveTenantStore(memberId, fresh);
  return fresh;
}

function saveTenantStore(memberId: string, data: ButikosStoreData): void {
  tenantStores.set(memberId, data);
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

const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'yonetici',
  'root',
  'system',
  'butik360',
  AUTHORIZED_ADMIN_USERNAME,
]);

export function registerCustomerMember(input: {
  businessName?: string;
  fullName: string;
  phone: string;
  username: string;
  password: string;
  city?: string;
  instagramHandle?: string;
}):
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
      };
    }
  | { ok: false; status: number; error: string } {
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

  const newMember: MemberAccount = {
    id: generateServerId('mem'),
    username,
    businessName,
    fullName,
    phone,
    city: input.city?.trim() || undefined,
    instagramHandle: input.instagramHandle?.trim() || undefined,
    passwordHash: hashPasswordScrypt(password),
    createdAt: new Date().toISOString(),
  };

  saveMembers([newMember, ...members]);
  saveTenantStore(newMember.id, createEmptyStoreData());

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
    },
  };
}

export function authenticateCustomerMember(
  usernameInput: string,
  password: string
):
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
      };
    }
  | { ok: false; status: number; error: string } {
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
    },
  };
}

export function getCustomerMemberById(memberId: string) {
  const members = loadMembers();
  const found = members.find((m) => m.id === memberId);
  if (!found) return null;
  return {
    id: found.id,
    username: found.username,
    businessName: found.businessName,
    fullName: found.fullName,
    phone: found.phone,
    city: found.city,
    instagramHandle: found.instagramHandle,
  };
}

// ------------------ PLATFORM OWNER (SUPER ADMIN) OPERATIONS ------------------

export function getPlatformAdminData(): PlatformAdminData {
  const members: AdminMemberWithUsage[] = loadMembers().map((m) => {
    const tenant = loadTenantStore(m.id);
    return {
      id: m.id,
      username: m.username,
      businessName: m.businessName,
      fullName: m.fullName,
      phone: m.phone,
      city: m.city,
      instagramHandle: m.instagramHandle,
      createdAt: m.createdAt,
      usage: {
        productCount: tenant.products.length,
        orderCount: tenant.orders.length,
        customerCount: tenant.customers.length,
        returnCount: tenant.returns.length,
      },
    };
  });

  return {
    members,
    cancelledMembers: loadCancelledMembers(),
  };
}

export function terminateCustomerMember(
  memberId: string,
  reason?: string
): { ok: true; data: PlatformAdminData } | { ok: false; status: number; error: string } {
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

  saveMembers(members.filter((m) => m.id !== memberId));
  saveCancelledMembers([cancelledRecord, ...loadCancelledMembers()]);

  return {
    ok: true,
    data: getPlatformAdminData(),
  };
}

// ------------------ TENANT BOUTIQUE WORKSPACE OPERATIONS ------------------

export function getTenantStore(memberId: string): ButikosStoreData {
  return loadTenantStore(memberId);
}

export function addTenantProduct(
  memberId: string,
  input: Omit<Product, 'id' | 'createdAt'>
): ButikosStoreData {
  const store = loadTenantStore(memberId);
  const newProduct: Product = {
    ...input,
    id: generateServerId('prd'),
    createdAt: new Date().toISOString(),
  };
  const next = { ...store, products: [newProduct, ...store.products] };
  saveTenantStore(memberId, next);
  return next;
}

export function updateTenantProduct(
  memberId: string,
  updated: Product
): ButikosStoreData {
  const store = loadTenantStore(memberId);
  const next = {
    ...store,
    products: store.products.map((p) => (p.id === updated.id ? updated : p)),
  };
  saveTenantStore(memberId, next);
  return next;
}

export function deleteTenantProduct(
  memberId: string,
  productId: string
): ButikosStoreData {
  const store = loadTenantStore(memberId);
  const next = {
    ...store,
    products: store.products.filter((p) => p.id !== productId),
  };
  saveTenantStore(memberId, next);
  return next;
}

export function adjustTenantVariantStock(
  memberId: string,
  productId: string,
  variantId: string,
  delta: number
): ButikosStoreData {
  const store = loadTenantStore(memberId);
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
  saveTenantStore(memberId, next);
  return next;
}

export function updateTenantProductCosts(
  memberId: string,
  productId: string,
  purchasePrice: number,
  salePrice: number,
  costs: ProductCostBreakdown
): ButikosStoreData {
  const store = loadTenantStore(memberId);
  const next = {
    ...store,
    products: store.products.map((p) =>
      p.id === productId ? { ...p, purchasePrice, salePrice, costs } : p
    ),
  };
  saveTenantStore(memberId, next);
  return next;
}

export function createTenantOrder(
  memberId: string,
  input: Omit<Order, 'id' | 'orderNo' | 'createdAt' | 'customerId'> & {
    customerId?: string;
    instagramHandle?: string;
    city?: string;
  }
): { store: ButikosStoreData; order: Order } {
  const store = loadTenantStore(memberId);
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
  saveTenantStore(memberId, next);
  return { store: next, order: createdOrder };
}

export function updateTenantOrderStatus(
  memberId: string,
  orderId: string,
  nextStatus: OrderStatus
): ButikosStoreData {
  const store = loadTenantStore(memberId);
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
  saveTenantStore(memberId, next);
  return next;
}

export function updateTenantOrderPaymentStatus(
  memberId: string,
  orderId: string,
  paymentStatus: PaymentStatus
): ButikosStoreData {
  const store = loadTenantStore(memberId);
  const next: ButikosStoreData = {
    ...store,
    orders: store.orders.map((o) =>
      o.id === orderId ? { ...o, paymentStatus } : o
    ),
  };
  saveTenantStore(memberId, next);
  return next;
}

export function createTenantReturn(
  memberId: string,
  input: Omit<ReturnRequest, 'id' | 'returnNo' | 'createdAt'>
): ButikosStoreData {
  const store = loadTenantStore(memberId);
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
  saveTenantStore(memberId, next);
  return next;
}

export function updateTenantReturnStatus(
  memberId: string,
  returnId: string,
  nextStatus: ReturnStatus,
  restockOnApprove?: boolean
): ButikosStoreData {
  const store = loadTenantStore(memberId);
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
  saveTenantStore(memberId, next);
  return next;
}

export function addTenantCustomer(
  memberId: string,
  input: Omit<Customer, 'id' | 'createdAt'>
): { store: ButikosStoreData; customer: Customer } {
  const store = loadTenantStore(memberId);
  const customer: Customer = {
    ...input,
    id: generateServerId('cus'),
    createdAt: new Date().toISOString(),
  };
  const next: ButikosStoreData = { ...store, customers: [customer, ...store.customers] };
  saveTenantStore(memberId, next);
  return { store: next, customer };
}

export function updateTenantCustomer(
  memberId: string,
  updated: Customer
): ButikosStoreData {
  const store = loadTenantStore(memberId);
  const next: ButikosStoreData = {
    ...store,
    customers: store.customers.map((c) => (c.id === updated.id ? updated : c)),
  };
  saveTenantStore(memberId, next);
  return next;
}
