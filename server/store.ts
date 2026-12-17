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
  AdminMemberInfo,
  ButikosStoreData,
  CancelledMemberInfo,
  Customer,
  CustomerOrderSummary,
  MemberAccount,
  Order,
  OrderItem,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductCostBreakdown,
  PublicProduct,
  ReturnRequest,
  ReturnStatus,
} from '../src/types/butikos.ts';

function getDataDir(): string {
  return path.resolve(process.cwd(), '.butik360-data');
}

function getStoreFilePath(): string {
  return path.join(getDataDir(), 'store.json');
}

function getMembersFilePath(): string {
  return path.join(getDataDir(), 'members.json');
}

function getCancelledMembersFilePath(): string {
  return path.join(getDataDir(), 'cancelled-members.json');
}

function generateServerId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

let memoryStore: ButikosStoreData | null = null;
let memoryMembers: MemberAccount[] | null = null;
let memoryCancelledMembers: CancelledMemberInfo[] | null = null;

function loadStore(): ButikosStoreData {
  if (memoryStore) return memoryStore;

  if (isWritableEnv()) {
    try {
      const filePath = getStoreFilePath();
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<ButikosStoreData>;
        if (
          Array.isArray(parsed.products) &&
          Array.isArray(parsed.orders) &&
          Array.isArray(parsed.returns) &&
          Array.isArray(parsed.customers)
        ) {
          memoryStore = parsed as ButikosStoreData;
          return memoryStore;
        }
      }
    } catch {
      // fall through to seed
    }
  }

  memoryStore = createEmptyStoreData();
  saveStore(memoryStore);
  return memoryStore;
}

function saveStore(data: ButikosStoreData): void {
  memoryStore = data;
  if (!isWritableEnv()) return;
  try {
    const dir = getDataDir();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(getStoreFilePath(), JSON.stringify(data, null, 2), 'utf8');
  } catch {
    // ignore read-only error
  }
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
        fullName: string;
        phone: string;
        city?: string;
        instagramHandle?: string;
      };
    }
  | { ok: false; status: number; error: string } {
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

  const store = loadStore();
  const normPhone = phone.replace(/\s+/g, '');
  let existingCustomer = store.customers.find(
    (c) => c.phone.replace(/\s+/g, '') === normPhone
  );
  if (!existingCustomer) {
    existingCustomer = {
      id: generateServerId('cus'),
      name: fullName,
      phone,
      city: input.city?.trim() || undefined,
      instagramHandle: input.instagramHandle?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    saveStore({
      ...store,
      customers: [existingCustomer, ...store.customers],
    });
  } else {
    const updatedCustomer: Customer = {
      ...existingCustomer,
      name: fullName || existingCustomer.name,
      city: input.city?.trim() || existingCustomer.city,
      instagramHandle:
        input.instagramHandle?.trim() || existingCustomer.instagramHandle,
    };
    existingCustomer = updatedCustomer;
    saveStore({
      ...store,
      customers: store.customers.map((c) =>
        c.id === updatedCustomer.id ? updatedCustomer : c
      ),
    });
  }

  const newMember: MemberAccount = {
    id: generateServerId('mem'),
    username,
    fullName,
    phone,
    city: input.city?.trim() || existingCustomer.city,
    instagramHandle:
      input.instagramHandle?.trim() || existingCustomer.instagramHandle,
    passwordHash: hashPasswordScrypt(password),
    customerId: existingCustomer.id,
    createdAt: new Date().toISOString(),
  };

  saveMembers([newMember, ...members]);

  return {
    ok: true,
    member: {
      id: newMember.id,
      username: newMember.username,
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
    fullName: found.fullName,
    phone: found.phone,
    city: found.city,
    instagramHandle: found.instagramHandle,
  };
}

function toCustomerOrderSummary(o: Order): CustomerOrderSummary {
  return {
    id: o.id,
    orderNo: o.orderNo,
    status: o.status,
    paymentStatus: o.paymentStatus,
    channel: o.channel,
    totalAmount: o.totalAmount,
    notes: o.notes,
    createdAt: o.createdAt,
    items: o.items.map((it) => ({
      productId: it.productId,
      variantId: it.variantId,
      productName: it.productName,
      size: it.size,
      color: it.color,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
    })),
  };
}

export function getOrdersForMember(memberId: string): CustomerOrderSummary[] {
  const members = loadMembers();
  const member = members.find((m) => m.id === memberId);
  if (!member) return [];

  const normMemberPhone = member.phone.replace(/\s+/g, '').replace(/\D/g, '');
  const store = loadStore();

  return store.orders
    .filter((o) => {
      if (o.memberId === member.id) return true;
      const ordPhone = o.customerPhone.replace(/\s+/g, '').replace(/\D/g, '');
      return Boolean(normMemberPhone && ordPhone === normMemberPhone);
    })
    .map(toCustomerOrderSummary);
}

export function getCustomerProducts(): PublicProduct[] {
  const store = loadStore();
  return store.products.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    category: p.category,
    imageUrl: p.imageUrl,
    salePrice: p.salePrice,
    variants: p.variants.map((v) => ({
      id: v.id,
      size: v.size,
      color: v.color,
      stock: v.stock,
    })),
  }));
}

export function updateCustomerProfile(
  memberId: string,
  input: {
    fullName: string;
    phone: string;
    city?: string;
    instagramHandle?: string;
  }
):
  | {
      ok: true;
      member: {
        id: string;
        username: string;
        fullName: string;
        phone: string;
        city?: string;
        instagramHandle?: string;
      };
    }
  | { ok: false; status: number; error: string } {
  const fullName = input.fullName?.trim();
  const phone = input.phone?.trim();
  const city = input.city?.trim() || undefined;
  const instagramHandle = input.instagramHandle?.trim() || undefined;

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

  const members = loadMembers();
  const target = members.find((m) => m.id === memberId);
  if (!target) {
    return { ok: false, status: 404, error: 'Üye hesabı bulunamadı.' };
  }

  const updatedMember: MemberAccount = {
    ...target,
    fullName,
    phone,
    city,
    instagramHandle,
  };
  saveMembers(members.map((m) => (m.id === memberId ? updatedMember : m)));

  const store = loadStore();
  const nextCustomers = store.customers.map((c) =>
    c.id === target.customerId
      ? { ...c, name: fullName, phone, city, instagramHandle }
      : c
  );
  saveStore({ ...store, customers: nextCustomers });

  return {
    ok: true,
    member: {
      id: updatedMember.id,
      username: updatedMember.username,
      fullName: updatedMember.fullName,
      phone: updatedMember.phone,
      city: updatedMember.city,
      instagramHandle: updatedMember.instagramHandle,
    },
  };
}

export function createCustomerOrder(
  memberId: string,
  input: {
    items: Array<{ productId: string; variantId: string; quantity: number }>;
    paymentMethod?: 'Kapıda Ödeme' | 'Havale / EFT';
    notes?: string;
  }
):
  | { ok: true; order: CustomerOrderSummary }
  | { ok: false; status: number; error: string } {
  const members = loadMembers();
  const member = members.find((m) => m.id === memberId);
  if (!member) {
    return { ok: false, status: 401, error: 'Aktif üye oturumu bulunamadı.' };
  }

  if (!Array.isArray(input.items) || input.items.length === 0 || input.items.length > 25) {
    return { ok: false, status: 400, error: 'Sipariş oluşturmak için en az bir ürün seçin.' };
  }

  const store = loadStore();

  // Merge duplicate (productId, variantId) lines and validate integer quantities
  const mergedQty = new Map<string, { productId: string; variantId: string; quantity: number }>();
  for (const row of input.items) {
    const productId = String(row?.productId ?? '').trim();
    const variantId = String(row?.variantId ?? '').trim();
    const qty = Math.floor(Number(row?.quantity));
    if (!productId || !variantId || !Number.isFinite(qty) || qty < 1 || qty > 50) {
      return { ok: false, status: 400, error: 'Geçersiz ürün veya adet bilgisi.' };
    }
    const key = `${productId}::${variantId}`;
    const existing = mergedQty.get(key);
    if (existing) {
      existing.quantity += qty;
    } else {
      mergedQty.set(key, { productId, variantId, quantity: qty });
    }
  }

  const orderItems: OrderItem[] = [];
  for (const reqItem of mergedQty.values()) {
    const product = store.products.find((p) => p.id === reqItem.productId);
    if (!product) {
      return { ok: false, status: 404, error: 'Seçilen ürünlerden biri artık mevcut değil.' };
    }
    const variant = product.variants.find((v) => v.id === reqItem.variantId);
    if (!variant) {
      return { ok: false, status: 404, error: `${product.name} için seçilen varyant bulunamadı.` };
    }
    if (variant.stock < reqItem.quantity) {
      return {
        ok: false,
        status: 400,
        error: `${product.name} (${variant.size} · ${variant.color}) için yeterli stok yok. Mevcut stok: ${variant.stock} adet.`,
      };
    }

    const unitExtraCosts =
      (product.costs.shippingCost || 0) +
      (product.costs.packagingCost || 0) +
      (product.costs.commissionCost || 0) +
      (product.costs.adCost || 0) +
      (product.costs.otherCost || 0);

    orderItems.push({
      productId: product.id,
      productName: product.name,
      variantId: variant.id,
      size: variant.size,
      color: variant.color,
      quantity: reqItem.quantity,
      unitPrice: product.salePrice,
      unitPurchaseCost: product.purchasePrice,
      unitExtraCosts,
    });
  }

  const totalAmount = orderItems.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );

  // Ensure Customer record exists in store.customers
  let customerRecord = store.customers.find((c) => c.id === member.customerId);
  let nextCustomers = store.customers;
  if (!customerRecord) {
    customerRecord = {
      id: member.customerId || generateServerId('cus'),
      name: member.fullName,
      phone: member.phone,
      city: member.city,
      instagramHandle: member.instagramHandle,
      createdAt: member.createdAt,
    };
    nextCustomers = [customerRecord, ...store.customers];
  }

  const maxNum = store.orders.reduce((max, o) => {
    const match = o.orderNo.match(/(\d+)$/);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 1000);

  const paymentStatus: PaymentStatus =
    input.paymentMethod === 'Havale / EFT' ? 'Bekliyor' : 'Kapıda Ödeme';

  const cleanNotes = input.notes?.trim().slice(0, 400) || undefined;

  const newOrder: Order = {
    id: generateServerId('ord'),
    orderNo: `B360-${maxNum + 1}`,
    customerId: customerRecord.id,
    memberId: member.id,
    customerName: member.fullName,
    customerPhone: member.phone,
    channel: 'Web Sitesi',
    status: 'Hazırlanıyor',
    paymentStatus,
    items: orderItems,
    shippingFeeCharged: 0,
    discountAmount: 0,
    totalAmount,
    notes: cleanNotes,
    createdAt: new Date().toISOString(),
  };

  const nextProducts = store.products.map((p) => {
    const matched = orderItems.filter((it) => it.productId === p.id);
    if (matched.length === 0) return p;
    return {
      ...p,
      variants: p.variants.map((v) => {
        const qty = matched
          .filter((it) => it.variantId === v.id)
          .reduce((s, it) => s + it.quantity, 0);
        return qty > 0 ? { ...v, stock: Math.max(0, v.stock - qty) } : v;
      }),
    };
  });

  saveStore({
    ...store,
    customers: nextCustomers,
    products: nextProducts,
    orders: [newOrder, ...store.orders],
  });

  return { ok: true, order: toCustomerOrderSummary(newOrder) };
}

export function createCustomerReturn(
  memberId: string,
  input: {
    orderId: string;
    productId: string;
    variantId: string;
    quantity: number;
    reason: string;
  }
): { ok: true; returnNo: string } | { ok: false; status: number; error: string } {
  const members = loadMembers();
  const member = members.find((m) => m.id === memberId);
  if (!member) {
    return { ok: false, status: 401, error: 'Aktif üye oturumu bulunamadı.' };
  }

  const reason = input.reason?.trim().slice(0, 300);
  if (!reason || reason.length < 3) {
    return { ok: false, status: 400, error: 'Lütfen iade nedeninizi kısaca belirtin.' };
  }

  const store = loadStore();
  const normMemberPhone = member.phone.replace(/\s+/g, '').replace(/\D/g, '');
  const order = store.orders.find((o) => {
    if (o.id !== input.orderId) return false;
    if (o.memberId === member.id) return true;
    const ordPhone = o.customerPhone.replace(/\s+/g, '').replace(/\D/g, '');
    return Boolean(normMemberPhone && ordPhone === normMemberPhone);
  });

  if (!order) {
    return { ok: false, status: 404, error: 'Size ait böyle bir sipariş bulunamadı.' };
  }
  if (order.status === 'İptal Edildi') {
    return { ok: false, status: 400, error: 'İptal edilmiş siparişler için iade talebi açılamaz.' };
  }

  const orderItem = order.items.find(
    (it) => it.productId === input.productId && it.variantId === input.variantId
  );
  if (!orderItem) {
    return { ok: false, status: 404, error: 'Siparişte seçilen ürün bulunamadı.' };
  }

  const qty = Math.floor(Number(input.quantity));
  if (!Number.isFinite(qty) || qty < 1) {
    return { ok: false, status: 400, error: 'Geçersiz iade adedi.' };
  }

  const alreadyRequestedQty = store.returns
    .filter(
      (r) =>
        r.orderId === order.id &&
        r.productId === orderItem.productId &&
        r.variantId === orderItem.variantId &&
        r.status !== 'Reddedildi'
    )
    .reduce((sum, r) => sum + r.quantity, 0);

  if (alreadyRequestedQty + qty > orderItem.quantity) {
    return {
      ok: false,
      status: 400,
      error: `Bu ürün için talep edilebilecek maksimum iade adedi aşıldı (Sipariş: ${orderItem.quantity} adet).`,
    };
  }

  const maxNum = store.returns.reduce((max, r) => {
    const match = r.returnNo.match(/(\d+)$/);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 300);

  const newReturn: ReturnRequest = {
    id: generateServerId('ret'),
    returnNo: `IAD-${maxNum + 1}`,
    orderId: order.id,
    orderNo: order.orderNo,
    customerId: order.customerId,
    customerName: member.fullName,
    productId: orderItem.productId,
    productName: orderItem.productName,
    variantId: orderItem.variantId,
    variantLabel: `${orderItem.size} · ${orderItem.color}`,
    quantity: qty,
    reason,
    refundAmount: orderItem.unitPrice * qty,
    status: 'Talep Alındı',
    restocked: false,
    createdAt: new Date().toISOString(),
  };

  saveStore({
    ...store,
    returns: [newReturn, ...store.returns],
  });

  return { ok: true, returnNo: newReturn.returnNo };
}

function getSafeAdminMembers(): AdminMemberInfo[] {
  return loadMembers().map((m) => ({
    id: m.id,
    username: m.username,
    fullName: m.fullName,
    phone: m.phone,
    city: m.city,
    instagramHandle: m.instagramHandle,
    customerId: m.customerId,
    createdAt: m.createdAt,
  }));
}

function withMembers(store: ButikosStoreData): ButikosStoreData {
  return {
    ...store,
    members: getSafeAdminMembers(),
    cancelledMembers: loadCancelledMembers(),
  };
}

export function getAdminStore(): ButikosStoreData {
  return withMembers(loadStore());
}

export function terminateCustomerMember(
  memberId: string,
  reason?: string
): { ok: true; store: ButikosStoreData } | { ok: false; status: number; error: string } {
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
    fullName: target.fullName,
    phone: target.phone,
    city: target.city,
    instagramHandle: target.instagramHandle,
    customerId: target.customerId,
    registeredAt: target.createdAt,
    cancelledAt: new Date().toISOString(),
    reason: trimmedReason,
  };

  saveMembers(members.filter((m) => m.id !== memberId));
  saveCancelledMembers([cancelledRecord, ...loadCancelledMembers()]);

  return {
    ok: true,
    store: withMembers(loadStore()),
  };
}

export function trackPublicOrder(orderNo: string, phone: string) {
  const normOrder = orderNo.trim().toUpperCase();
  const normPhone = phone.replace(/\s+/g, '').replace(/\D/g, '');
  if (!normOrder || normPhone.length < 7) {
    return null;
  }

  const store = loadStore();
  const found = store.orders.find(
    (o) =>
      o.orderNo.toUpperCase() === normOrder &&
      o.customerPhone.replace(/\s+/g, '').replace(/\D/g, '') === normPhone
  );

  if (!found) return null;

  return toCustomerOrderSummary(found);
}

// Admin mutations
export function addAdminProduct(input: Omit<Product, 'id' | 'createdAt'>): ButikosStoreData {
  const store = loadStore();
  const newProduct: Product = {
    ...input,
    id: generateServerId('prd'),
    createdAt: new Date().toISOString(),
  };
  const next = { ...store, products: [newProduct, ...store.products] };
  saveStore(next);
  return withMembers(next);
}

export function updateAdminProduct(updated: Product): ButikosStoreData {
  const store = loadStore();
  const next = {
    ...store,
    products: store.products.map((p) => (p.id === updated.id ? updated : p)),
  };
  saveStore(next);
  return withMembers(next);
}

export function deleteAdminProduct(productId: string): ButikosStoreData {
  const store = loadStore();
  const next = {
    ...store,
    products: store.products.filter((p) => p.id !== productId),
  };
  saveStore(next);
  return withMembers(next);
}

export function adjustAdminVariantStock(
  productId: string,
  variantId: string,
  delta: number
): ButikosStoreData {
  const store = loadStore();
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
  saveStore(next);
  return withMembers(next);
}

export function updateAdminProductCosts(
  productId: string,
  purchasePrice: number,
  salePrice: number,
  costs: ProductCostBreakdown
): ButikosStoreData {
  const store = loadStore();
  const next = {
    ...store,
    products: store.products.map((p) =>
      p.id === productId ? { ...p, purchasePrice, salePrice, costs } : p
    ),
  };
  saveStore(next);
  return withMembers(next);
}

export function createAdminOrder(
  input: Omit<Order, 'id' | 'orderNo' | 'createdAt' | 'customerId'> & {
    customerId?: string;
    instagramHandle?: string;
    city?: string;
  }
): { store: ButikosStoreData; order: Order } {
  const store = loadStore();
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

  const next = {
    ...store,
    customers: nextCustomers,
    products: nextProducts,
    orders: [createdOrder, ...store.orders],
  };
  saveStore(next);
  return { store: withMembers(next), order: createdOrder };
}

export function updateAdminOrderStatus(
  orderId: string,
  nextStatus: OrderStatus
): ButikosStoreData {
  const store = loadStore();
  const target = store.orders.find((o) => o.id === orderId);
  if (!target || target.status === nextStatus) return withMembers(store);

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

  const next = {
    ...store,
    products: nextProducts,
    orders: store.orders.map((o) =>
      o.id === orderId
        ? {
            ...o,
            status: nextStatus,
            paymentStatus: willBeCancelled ? ('İade Edildi' as PaymentStatus) : o.paymentStatus,
          }
        : o
    ),
  };
  saveStore(next);
  return withMembers(next);
}

export function updateAdminOrderPaymentStatus(
  orderId: string,
  paymentStatus: PaymentStatus
): ButikosStoreData {
  const store = loadStore();
  const next = {
    ...store,
    orders: store.orders.map((o) =>
      o.id === orderId ? { ...o, paymentStatus } : o
    ),
  };
  saveStore(next);
  return withMembers(next);
}

export function createAdminReturn(
  input: Omit<ReturnRequest, 'id' | 'returnNo' | 'createdAt'>
): ButikosStoreData {
  const store = loadStore();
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

  const next = {
    ...store,
    products: nextProducts,
    returns: [newReturn, ...store.returns],
  };
  saveStore(next);
  return withMembers(next);
}

export function updateAdminReturnStatus(
  returnId: string,
  nextStatus: ReturnStatus,
  restockOnApprove?: boolean
): ButikosStoreData {
  const store = loadStore();
  const target = store.returns.find((r) => r.id === returnId);
  if (!target) return withMembers(store);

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

  const next = {
    ...store,
    products: nextProducts,
    returns: store.returns.map((r) =>
      r.id === returnId ? { ...r, status: nextStatus, restocked: nextRestocked } : r
    ),
  };
  saveStore(next);
  return withMembers(next);
}

export function addAdminCustomer(
  input: Omit<Customer, 'id' | 'createdAt'>
): { store: ButikosStoreData; customer: Customer } {
  const store = loadStore();
  const customer: Customer = {
    ...input,
    id: generateServerId('cus'),
    createdAt: new Date().toISOString(),
  };
  const next = { ...store, customers: [customer, ...store.customers] };
  saveStore(next);
  return { store: withMembers(next), customer };
}

export function updateAdminCustomer(updated: Customer): ButikosStoreData {
  const store = loadStore();
  const next = {
    ...store,
    customers: store.customers.map((c) => (c.id === updated.id ? updated : c)),
  };
  saveStore(next);
  return withMembers(next);
}
