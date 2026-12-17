import {
  AUTHORIZED_ADMIN_USERNAME,
  SESSION_COOKIE_NAME,
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  checkLoginRateLimit,
  claimFirstRunAdminPassword,
  clearLoginFailures,
  createSessionToken,
  getAuthConfigurationState,
  parseCookieHeader,
  recordLoginFailure,
  revokeSessionToken,
  verifyAdminCredentials,
  verifySessionToken,
} from './auth.ts';
import {
  addAdminCustomer,
  addAdminProduct,
  adjustAdminVariantStock,
  authenticateCustomerMember,
  createAdminOrder,
  createAdminReturn,
  createPublicCustomerOrder,
  deleteAdminProduct,
  getAdminStore,
  getCustomerMemberById,
  getOrdersForMember,
  getPublicCatalog,
  registerCustomerMember,
  resetAdminStore,
  trackPublicOrder,
  updateAdminCustomer,
  updateAdminOrderPaymentStatus,
  updateAdminOrderStatus,
  updateAdminProduct,
  updateAdminProductCosts,
  updateAdminReturnStatus,
} from './store.ts';
import type {
  Customer,
  Order,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductCostBreakdown,
  ReturnRequest,
  ReturnStatus,
} from '../src/types/butikos.ts';

export interface ApiRequest {
  method: string;
  pathname: string;
  headers: Record<string, string | undefined>;
  body: unknown;
  clientIp: string;
  isHttps: boolean;
}

export interface ApiResponse {
  status: number;
  headers?: Record<string, string>;
  body: unknown;
}

function getHeader(
  headers: Record<string, string | undefined>,
  name: string
): string | undefined {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

function verifyMutationSecurity(req: ApiRequest): { ok: boolean; error?: string } {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { ok: true };
  }

  // Require custom header on mutating API calls to block cross-site HTML form CSRF
  const requestedWith = getHeader(req.headers, 'x-requested-with');
  if (requestedWith !== 'Butik360') {
    return { ok: false, error: 'Geçersiz istek başlığı.' };
  }

  // Verify Origin against Host / X-Forwarded-Host when Origin is sent by a browser
  const origin = getHeader(req.headers, 'origin');
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      const expectedHost =
        getHeader(req.headers, 'x-forwarded-host')?.split(',')[0]?.trim() ||
        getHeader(req.headers, 'host');
      if (expectedHost && originHost !== expectedHost) {
        return { ok: false, error: 'Yetkisiz kaynak (Origin) isteği.' };
      }
    } catch {
      return { ok: false, error: 'Geçersiz Origin başlığı.' };
    }
  }

  return { ok: true };
}

function normalizePathname(rawPathname: string): string {
  // Support /api/..., /.netlify/functions/api/..., and Vercel rewrites
  let clean = rawPathname.split('?')[0] || '/';
  if (clean.startsWith('/.netlify/functions/api')) {
    clean = '/api' + clean.slice('/.netlify/functions/api'.length);
  }
  return clean.replace(/\/+$/, '') || '/';
}

export async function handleApiRequest(req: ApiRequest): Promise<ApiResponse> {
  const method = req.method.toUpperCase();
  const pathname = normalizePathname(req.pathname);
  const cookies = parseCookieHeader(getHeader(req.headers, 'cookie'));
  const sessionToken = cookies[SESSION_COOKIE_NAME];
  const session = verifySessionToken(sessionToken);

  const csrf = verifyMutationSecurity(req);
  if (!csrf.ok) {
    return { status: 403, body: { error: csrf.error } };
  }

  // ------------------ AUTH ROUTES ------------------
  if (pathname === '/api/auth/status' && method === 'GET') {
    const cfg = getAuthConfigurationState();
    if (!session) {
      return {
        status: 200,
        body: {
          authenticated: false,
          setupRequired: cfg.canSetupFirstRun,
          envMissing: cfg.envMissing,
        },
      };
    }

    if (session.role === 'admin') {
      return {
        status: 200,
        body: {
          authenticated: true,
          role: 'admin',
          username: session.sub,
          fullName: 'Atölye Moda Yöneticisi',
          setupRequired: false,
          envMissing: false,
        },
      };
    }

    const member = session.memberId
      ? getCustomerMemberById(session.memberId)
      : null;

    return {
      status: 200,
      body: {
        authenticated: true,
        role: 'customer',
        username: member?.username ?? session.sub,
        fullName: member?.fullName ?? session.fullName,
        phone: member?.phone,
        city: member?.city,
        instagramHandle: member?.instagramHandle,
        setupRequired: cfg.canSetupFirstRun,
        envMissing: cfg.envMissing,
      },
    };
  }

  if (pathname === '/api/auth/setup' && method === 'POST') {
    const rate = checkLoginRateLimit(req.clientIp);
    if (!rate.allowed) {
      return {
        status: 429,
        body: { error: 'Çok fazla deneme yapıldı. Lütfen biraz sonra tekrar deneyin.' },
      };
    }

    const body = (req.body ?? {}) as { username?: string; password?: string };
    const result = claimFirstRunAdminPassword(
      String(body.username ?? ''),
      String(body.password ?? '')
    );

    if (!result.ok) {
      recordLoginFailure(req.clientIp);
      return { status: result.status, body: { error: result.error } };
    }

    clearLoginFailures(req.clientIp);
    const token = createSessionToken({
      username: AUTHORIZED_ADMIN_USERNAME,
      role: 'admin',
      fullName: 'Atölye Moda Yöneticisi',
    });
    return {
      status: 200,
      headers: {
        'Set-Cookie': buildSessionCookieHeader(token, req.isHttps),
      },
      body: {
        authenticated: true,
        role: 'admin',
        username: AUTHORIZED_ADMIN_USERNAME,
        fullName: 'Atölye Moda Yöneticisi',
      },
    };
  }

  if (pathname === '/api/auth/register' && method === 'POST') {
    const rate = checkLoginRateLimit(req.clientIp);
    if (!rate.allowed) {
      return {
        status: 429,
        body: { error: 'Çok fazla işlem denemesi. Lütfen biraz sonra tekrar deneyin.' },
      };
    }

    const body = (req.body ?? {}) as {
      fullName?: string;
      phone?: string;
      username?: string;
      password?: string;
      city?: string;
      instagramHandle?: string;
    };

    const result = registerCustomerMember({
      fullName: String(body.fullName ?? ''),
      phone: String(body.phone ?? ''),
      username: String(body.username ?? ''),
      password: String(body.password ?? ''),
      city: body.city ? String(body.city) : undefined,
      instagramHandle: body.instagramHandle ? String(body.instagramHandle) : undefined,
    });

    if (!result.ok) {
      return { status: result.status, body: { error: result.error } };
    }

    const token = createSessionToken({
      username: result.member.username,
      role: 'customer',
      memberId: result.member.id,
      fullName: result.member.fullName,
    });

    return {
      status: 201,
      headers: {
        'Set-Cookie': buildSessionCookieHeader(token, req.isHttps),
      },
      body: {
        authenticated: true,
        role: 'customer',
        username: result.member.username,
        fullName: result.member.fullName,
        phone: result.member.phone,
        city: result.member.city,
        instagramHandle: result.member.instagramHandle,
      },
    };
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const rate = checkLoginRateLimit(req.clientIp);
    if (!rate.allowed) {
      return {
        status: 429,
        body: {
          error: 'Çok fazla başarısız giriş denemesi. Lütfen 10 dakika sonra tekrar deneyin.',
        },
      };
    }

    const body = (req.body ?? {}) as { username?: string; password?: string };
    const username = String(body.username ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');

    if (!username || !password) {
      return {
        status: 400,
        body: { error: 'Kullanıcı adı ve parola alanlarını doldurun.' },
      };
    }

    // Unified login: route authorized admin username to admin verification,
    // all other usernames to registered customer member verification.
    if (username === AUTHORIZED_ADMIN_USERNAME) {
      const adminRes = verifyAdminCredentials(username, password);
      if (!adminRes.ok) {
        recordLoginFailure(req.clientIp);
        return { status: adminRes.status, body: { error: adminRes.error } };
      }

      clearLoginFailures(req.clientIp);
      const token = createSessionToken({
        username: AUTHORIZED_ADMIN_USERNAME,
        role: 'admin',
        fullName: 'Atölye Moda Yöneticisi',
      });
      return {
        status: 200,
        headers: {
          'Set-Cookie': buildSessionCookieHeader(token, req.isHttps),
        },
        body: {
          authenticated: true,
          role: 'admin',
          username: AUTHORIZED_ADMIN_USERNAME,
          fullName: 'Atölye Moda Yöneticisi',
        },
      };
    }

    const memberRes = authenticateCustomerMember(username, password);
    if (!memberRes.ok) {
      recordLoginFailure(req.clientIp);
      return { status: memberRes.status, body: { error: memberRes.error } };
    }

    clearLoginFailures(req.clientIp);
    const token = createSessionToken({
      username: memberRes.member.username,
      role: 'customer',
      memberId: memberRes.member.id,
      fullName: memberRes.member.fullName,
    });
    return {
      status: 200,
      headers: {
        'Set-Cookie': buildSessionCookieHeader(token, req.isHttps),
      },
      body: {
        authenticated: true,
        role: 'customer',
        username: memberRes.member.username,
        fullName: memberRes.member.fullName,
        phone: memberRes.member.phone,
        city: memberRes.member.city,
        instagramHandle: memberRes.member.instagramHandle,
      },
    };
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    revokeSessionToken(sessionToken);
    return {
      status: 200,
      headers: {
        'Set-Cookie': buildClearSessionCookieHeader(req.isHttps),
      },
      body: { authenticated: false },
    };
  }

  // ------------------ PUBLIC & MEMBER CUSTOMER ROUTES ------------------
  if (pathname === '/api/public/catalog' && method === 'GET') {
    return {
      status: 200,
      body: { products: getPublicCatalog() },
    };
  }

  if (pathname === '/api/public/orders' && method === 'POST') {
    const body = (req.body ?? {}) as {
      customerName?: string;
      customerPhone?: string;
      city?: string;
      instagramHandle?: string;
      notes?: string;
      items?: Array<{ productId: string; variantId: string; quantity: number }>;
    };
    const result = createPublicCustomerOrder({
      memberId: session?.role === 'customer' ? session.memberId : undefined,
      customerName: String(body.customerName ?? ''),
      customerPhone: String(body.customerPhone ?? ''),
      city: body.city ? String(body.city) : undefined,
      instagramHandle: body.instagramHandle ? String(body.instagramHandle) : undefined,
      notes: body.notes ? String(body.notes) : undefined,
      items: Array.isArray(body.items) ? body.items : [],
    });

    if (!result.ok) {
      return { status: result.status, body: { error: result.error } };
    }
    return { status: 201, body: { order: result.order } };
  }

  if (pathname === '/api/public/track-order' && method === 'POST') {
    const body = (req.body ?? {}) as { orderNo?: string; phone?: string };
    const tracked = trackPublicOrder(
      String(body.orderNo ?? ''),
      String(body.phone ?? '')
    );
    if (!tracked) {
      return {
        status: 404,
        body: {
          error: 'Sipariş numarası ve telefon numarası ile eşleşen sipariş bulunamadı.',
        },
      };
    }
    return { status: 200, body: { order: tracked } };
  }

  if (pathname === '/api/customer/orders' && method === 'GET') {
    if (!session || session.role !== 'customer' || !session.memberId) {
      return {
        status: 401,
        body: { error: 'Sipariş geçmişinizi görmek için üye girişi yapın.' },
      };
    }
    return {
      status: 200,
      body: { orders: getOrdersForMember(session.memberId) },
    };
  }

  // ------------------ PROTECTED ADMIN ROUTES ------------------
  if (pathname.startsWith('/api/admin/')) {
    if (!session) {
      return {
        status: 401,
        body: { error: 'Yetkisiz erişim. Yönetici oturumu gerekli.' },
      };
    }
    if (session.role !== 'admin' || session.sub !== AUTHORIZED_ADMIN_USERNAME) {
      return {
        status: 403,
        body: { error: 'Bu alana yalnızca yetkili yönetici erişebilir.' },
      };
    }

    if (pathname === '/api/admin/store' && method === 'GET') {
      return { status: 200, body: getAdminStore() };
    }

    if (pathname === '/api/admin/reset-demo' && method === 'POST') {
      return { status: 200, body: resetAdminStore() };
    }

    if (pathname === '/api/admin/products' && method === 'POST') {
      const payload = req.body as Omit<Product, 'id' | 'createdAt'>;
      if (!payload || !payload.name || typeof payload.salePrice !== 'number') {
        return { status: 400, body: { error: 'Geçersiz ürün verisi.' } };
      }
      return { status: 201, body: addAdminProduct(payload) };
    }

    const prodMatch = pathname.match(/^\/api\/admin\/products\/([^/]+)$/);
    if (prodMatch) {
      const productId = prodMatch[1];
      if (method === 'PUT') {
        const payload = req.body as Product;
        if (!payload || payload.id !== productId) {
          return { status: 400, body: { error: 'Geçersiz ürün güncelleme isteği.' } };
        }
        return { status: 200, body: updateAdminProduct(payload) };
      }
      if (method === 'DELETE') {
        return { status: 200, body: deleteAdminProduct(productId) };
      }
    }

    const stockMatch = pathname.match(
      /^\/api\/admin\/products\/([^/]+)\/variants\/([^/]+)\/stock$/
    );
    if (stockMatch && method === 'PATCH') {
      const [, productId, variantId] = stockMatch;
      const body = (req.body ?? {}) as { delta?: number };
      const delta = Number(body.delta);
      if (!Number.isFinite(delta)) {
        return { status: 400, body: { error: 'Geçersiz stok değişim miktarı.' } };
      }
      return {
        status: 200,
        body: adjustAdminVariantStock(productId, variantId, delta),
      };
    }

    const costMatch = pathname.match(/^\/api\/admin\/products\/([^/]+)\/costs$/);
    if (costMatch && method === 'PATCH') {
      const productId = costMatch[1];
      const body = (req.body ?? {}) as {
        purchasePrice?: number;
        salePrice?: number;
        costs?: ProductCostBreakdown;
      };
      if (
        typeof body.purchasePrice !== 'number' ||
        typeof body.salePrice !== 'number' ||
        !body.costs
      ) {
        return { status: 400, body: { error: 'Geçersiz maliyet verisi.' } };
      }
      return {
        status: 200,
        body: updateAdminProductCosts(
          productId,
          body.purchasePrice,
          body.salePrice,
          body.costs
        ),
      };
    }

    if (pathname === '/api/admin/orders' && method === 'POST') {
      const body = req.body as Omit<Order, 'id' | 'orderNo' | 'createdAt' | 'customerId'> & {
        customerId?: string;
        instagramHandle?: string;
        city?: string;
      };
      if (!body || !body.customerName || !body.customerPhone || !Array.isArray(body.items)) {
        return { status: 400, body: { error: 'Geçersiz sipariş verisi.' } };
      }
      return { status: 201, body: createAdminOrder(body) };
    }

    const orderStatusMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)\/status$/);
    if (orderStatusMatch && method === 'PATCH') {
      const orderId = orderStatusMatch[1];
      const body = (req.body ?? {}) as { status?: OrderStatus };
      if (!body.status) {
        return { status: 400, body: { error: 'Geçersiz sipariş durumu.' } };
      }
      return { status: 200, body: updateAdminOrderStatus(orderId, body.status) };
    }

    const orderPayMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)\/payment$/);
    if (orderPayMatch && method === 'PATCH') {
      const orderId = orderPayMatch[1];
      const body = (req.body ?? {}) as { paymentStatus?: PaymentStatus };
      if (!body.paymentStatus) {
        return { status: 400, body: { error: 'Geçersiz ödeme durumu.' } };
      }
      return {
        status: 200,
        body: updateAdminOrderPaymentStatus(orderId, body.paymentStatus),
      };
    }

    if (pathname === '/api/admin/returns' && method === 'POST') {
      const body = req.body as Omit<ReturnRequest, 'id' | 'returnNo' | 'createdAt'>;
      if (!body || !body.orderId || !body.productId) {
        return { status: 400, body: { error: 'Geçersiz iade talebi verisi.' } };
      }
      return { status: 201, body: createAdminReturn(body) };
    }

    const returnStatusMatch = pathname.match(/^\/api\/admin\/returns\/([^/]+)\/status$/);
    if (returnStatusMatch && method === 'PATCH') {
      const returnId = returnStatusMatch[1];
      const body = (req.body ?? {}) as {
        status?: ReturnStatus;
        restockOnApprove?: boolean;
      };
      if (!body.status) {
        return { status: 400, body: { error: 'Geçersiz iade durumu.' } };
      }
      return {
        status: 200,
        body: updateAdminReturnStatus(returnId, body.status, body.restockOnApprove),
      };
    }

    if (pathname === '/api/admin/customers' && method === 'POST') {
      const body = req.body as Omit<Customer, 'id' | 'createdAt'>;
      if (!body || !body.name || !body.phone) {
        return { status: 400, body: { error: 'Müşteri adı ve telefonu zorunludur.' } };
      }
      return { status: 201, body: addAdminCustomer(body) };
    }

    const custMatch = pathname.match(/^\/api\/admin\/customers\/([^/]+)$/);
    if (custMatch && method === 'PUT') {
      const customerId = custMatch[1];
      const body = req.body as Customer;
      if (!body || body.id !== customerId) {
        return { status: 400, body: { error: 'Geçersiz müşteri verisi.' } };
      }
      return { status: 200, body: updateAdminCustomer(body) };
    }

    return { status: 404, body: { error: 'Yönetici API uç noktası bulunamadı.' } };
  }

  return { status: 404, body: { error: 'API uç noktası bulunamadı.' } };
}
