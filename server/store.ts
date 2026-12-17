import fs from 'node:fs';
import path from 'node:path';
import { createInitialSeedData } from '../src/data/seedData.ts';
import {
  AUTHORIZED_ADMIN_USERNAME,
  hashPasswordScrypt,
  isWritableEnv,
  verifyScryptHash,
} from './auth.ts';
import type {
  ButikosStoreData,
  Customer,
  CustomerOrderSummary,
  MemberAccount,
  Order,
  OrderItem,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductCostBreakdown,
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

function generateServerId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

let memoryStore: ButikosStoreData | null = null;
let memoryMembers: MemberAccount[] | null = null;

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

  memoryStore = createInitialSeedData();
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
    .map((o) => ({
      orderNo: o.orderNo,
      status: o.status,
      paymentStatus: o.paymentStatus,
      channel: o.channel,
      totalAmount: o.totalAmount,
      createdAt: o.createdAt,
      items: o.items.map((it) => ({
        productName: it.productName,
        size: it.size,
        color: it.color,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
      })),
    }));
}

export function getAdminStore(): ButikosStoreData {
  return loadStore();
}

export function resetAdminStore(): ButikosStoreData {
  const fresh = createInitialSeedData();
  saveStore(fresh);
  return fresh;
}

// Public-safe catalog (strips purchasePrice, costs, criticalThreshold)
export function getPublicCatalog() {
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

export function createPublicCustomerOrder(input: {
  memberId?: string;
  customerName: string;
  customerPhone: string;
  city?: string;
  instagramHandle?: string;
  notes?: string;
  items: Array<{ productId: string; variantId: string; quantity: number }>;
}):
  | {
      ok: true;
      order: {
        orderNo: string;
        totalAmount: number;
        status: OrderStatus;
        createdAt: string;
      };
    }
  | { ok: false; status: number; error: string } {
  const name = input.customerName?.trim();
  const phone = input.customerPhone?.trim();
  if (!name || !phone || !Array.isArray(input.items) || input.items.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Ad soyad, telefon numarası ve en az bir ürün seçimi zorunludur.',
    };
  }

  const store = loadStore();
  const builtItems: OrderItem[] = [];

  for (const reqItem of input.items) {
    const qty = Math.floor(Number(reqItem.quantity) || 0);
    if (qty <= 0 || qty > 50) {
      return { ok: false, status: 400, error: 'Geçersiz ürün adedi.' };
    }
    const product = store.products.find((p) => p.id === reqItem.productId);
    if (!product) {
      return { ok: false, status: 404, error: 'Seçilen ürün bulunamadı.' };
    }
    const variant = product.variants.find((v) => v.id === reqItem.variantId);
    if (!variant) {
      return { ok: false, status: 404, error: 'Seçilen beden/renk bulunamadı.' };
    }
    if (variant.stock < qty) {
      return {
        ok: false,
        status: 409,
        error: `${product.name} (${variant.size} · ${variant.color}) için yeterli stok yok.`,
      };
    }

    const extraCost =
      product.costs.shippingCost +
      product.costs.packagingCost +
      product.costs.commissionCost +
      product.costs.adCost +
      product.costs.otherCost;

    builtItems.push({
      productId: product.id,
      productName: product.name,
      variantId: variant.id,
      size: variant.size,
      color: variant.color,
      quantity: qty,
      unitPrice: product.salePrice,
      unitPurchaseCost: product.purchasePrice,
      unitExtraCosts: extraCost,
    });
  }

  const normPhone = phone.replace(/\s+/g, '');
  let customer = store.customers.find(
    (c) => c.phone.replace(/\s+/g, '') === normPhone
  );
  let nextCustomers = store.customers;
  if (!customer) {
    customer = {
      id: generateServerId('cus'),
      name,
      phone,
      instagramHandle: input.instagramHandle?.trim() || undefined,
      city: input.city?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    nextCustomers = [customer, ...store.customers];
  }

  const maxNum = store.orders.reduce((max, o) => {
    const match = o.orderNo.match(/(\d+)$/);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 1000);

  const totalAmount = builtItems.reduce(
    (sum, it) => sum + it.unitPrice * it.quantity,
    0
  );

  const newOrder: Order = {
    id: generateServerId('ord'),
    orderNo: `B360-${maxNum + 1}`,
    customerId: customer.id,
    memberId: input.memberId,
    customerName: customer.name,
    customerPhone: customer.phone,
    channel: 'Web Sitesi',
    status: 'Hazırlanıyor',
    paymentStatus: 'Kapıda Ödeme',
    items: builtItems,
    shippingFeeCharged: 0,
    discountAmount: 0,
    totalAmount,
    notes: input.notes?.trim() || undefined,
    createdAt: new Date().toISOString(),
  };

  const nextProducts = store.products.map((p) => {
    const matching = builtItems.filter((i) => i.productId === p.id);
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

  saveStore({
    ...store,
    customers: nextCustomers,
    products: nextProducts,
    orders: [newOrder, ...store.orders],
  });

  return {
    ok: true,
    order: {
      orderNo: newOrder.orderNo,
      totalAmount: newOrder.totalAmount,
      status: newOrder.status,
      createdAt: newOrder.createdAt,
    },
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

  return {
    orderNo: found.orderNo,
    status: found.status,
    paymentStatus: found.paymentStatus,
    channel: found.channel,
    totalAmount: found.totalAmount,
    createdAt: found.createdAt,
    items: found.items.map((it) => ({
      productName: it.productName,
      size: it.size,
      color: it.color,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
    })),
  };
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
  return next;
}

export function updateAdminProduct(updated: Product): ButikosStoreData {
  const store = loadStore();
  const next = {
    ...store,
    products: store.products.map((p) => (p.id === updated.id ? updated : p)),
  };
  saveStore(next);
  return next;
}

export function deleteAdminProduct(productId: string): ButikosStoreData {
  const store = loadStore();
  const next = {
    ...store,
    products: store.products.filter((p) => p.id !== productId),
  };
  saveStore(next);
  return next;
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
  return next;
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
  return next;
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
  return { store: next, order: createdOrder };
}

export function updateAdminOrderStatus(
  orderId: string,
  nextStatus: OrderStatus
): ButikosStoreData {
  const store = loadStore();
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
  return next;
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
  return next;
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
  return next;
}

export function updateAdminReturnStatus(
  returnId: string,
  nextStatus: ReturnStatus,
  restockOnApprove?: boolean
): ButikosStoreData {
  const store = loadStore();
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

  const next = {
    ...store,
    products: nextProducts,
    returns: store.returns.map((r) =>
      r.id === returnId ? { ...r, status: nextStatus, restocked: nextRestocked } : r
    ),
  };
  saveStore(next);
  return next;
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
  return { store: next, customer };
}

export function updateAdminCustomer(updated: Customer): ButikosStoreData {
  const store = loadStore();
  const next = {
    ...store,
    customers: store.customers.map((c) => (c.id === updated.id ? updated : c)),
  };
  saveStore(next);
  return next;
}
