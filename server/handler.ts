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
  addTenantCustomer,
  addTenantProduct,
  adjustTenantVariantStock,
  authenticateCustomerMember,
  createTenantOrder,
  createTenantReturn,
  deleteTenantProduct,
  getCustomerMemberById,
  getPlatformAdminData,
  getTenantStore,
  registerCustomerMember,
  terminateCustomerMember,
  updateTenantCustomer,
  updateTenantOrderPaymentStatus,
  updateTenantOrderStatus,
  updateTenantProduct,
  updateTenantProductCosts,
  updateTenantReturnStatus,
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
          fullName: 'Butik360 Platform Yöneticisi',
          setupRequired: false,
          envMissing: false,
        },
      };
    }

    const member = session.memberId
      ? getCustomerMemberById(session.memberId)
      : null;

    if (!member) {
      return {
        status: 200,
        headers: {
          'Set-Cookie': buildClearSessionCookieHeader(req.isHttps),
        },
        body: {
          authenticated: false,
          setupRequired: cfg.canSetupFirstRun,
          envMissing: cfg.envMissing,
        },
      };
    }

    return {
      status: 200,
      body: {
        authenticated: true,
        role: 'customer',
        username: member.username,
        businessName: member.businessName,
        fullName: member.fullName,
        phone: member.phone,
        city: member.city,
        instagramHandle: member.instagramHandle,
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
      fullName: 'Butik360 Platform Yöneticisi',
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
        fullName: 'Butik360 Platform Yöneticisi',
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
      businessName?: string;
      fullName?: string;
      phone?: string;
      username?: string;
      password?: string;
      city?: string;
      instagramHandle?: string;
    };

    const result = registerCustomerMember({
      businessName: body.businessName ? String(body.businessName) : undefined,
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
        businessName: result.member.businessName,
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
        fullName: 'Butik360 Platform Yöneticisi',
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
          fullName: 'Butik360 Platform Yöneticisi',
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
        businessName: memberRes.member.businessName,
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

  // ------------------ SUBSCRIBED BOUTIQUE WORKSPACE ROUTES ------------------
  if (pathname.startsWith('/api/workspace/')) {
    if (!session) {
      return {
        status: 401,
        body: { error: 'Yetkisiz erişim. Lütfen oturum açın.' },
      };
    }
    if (session.role !== 'customer' || !session.memberId) {
      return {
        status: 403,
        body: { error: 'Bu alan üye işletme hesaplarına özeldir.' },
      };
    }

    const activeMember = getCustomerMemberById(session.memberId);
    if (!activeMember) {
      return {
        status: 401,
        headers: { 'Set-Cookie': buildClearSessionCookieHeader(req.isHttps) },
        body: { error: 'Üyeliğiniz sonlandırılmıştır.' },
      };
    }

    const tenantId = activeMember.id;

    if (pathname === '/api/workspace/store' && method === 'GET') {
      return { status: 200, body: getTenantStore(tenantId) };
    }

    if (pathname === '/api/workspace/products' && method === 'POST') {
      const payload = req.body as Omit<Product, 'id' | 'createdAt'>;
      if (!payload || !payload.name || typeof payload.salePrice !== 'number') {
        return { status: 400, body: { error: 'Geçersiz ürün verisi.' } };
      }
      return { status: 201, body: addTenantProduct(tenantId, payload) };
    }

    const prodMatch = pathname.match(/^\/api\/workspace\/products\/([^/]+)$/);
    if (prodMatch) {
      const productId = decodeURIComponent(prodMatch[1]);
      if (method === 'PUT') {
        const payload = req.body as Product;
        if (!payload || payload.id !== productId) {
          return { status: 400, body: { error: 'Geçersiz ürün güncelleme isteği.' } };
        }
        return { status: 200, body: updateTenantProduct(tenantId, payload) };
      }
      if (method === 'DELETE') {
        return { status: 200, body: deleteTenantProduct(tenantId, productId) };
      }
    }

    const stockMatch = pathname.match(
      /^\/api\/workspace\/products\/([^/]+)\/variants\/([^/]+)\/stock$/
    );
    if (stockMatch && method === 'PATCH') {
      const productId = decodeURIComponent(stockMatch[1]);
      const variantId = decodeURIComponent(stockMatch[2]);
      const body = (req.body ?? {}) as { delta?: number };
      const delta = Number(body.delta);
      if (!Number.isFinite(delta)) {
        return { status: 400, body: { error: 'Geçersiz stok değişim miktarı.' } };
      }
      return {
        status: 200,
        body: adjustTenantVariantStock(tenantId, productId, variantId, delta),
      };
    }

    const costMatch = pathname.match(/^\/api\/workspace\/products\/([^/]+)\/costs$/);
    if (costMatch && method === 'PATCH') {
      const productId = decodeURIComponent(costMatch[1]);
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
        body: updateTenantProductCosts(
          tenantId,
          productId,
          body.purchasePrice,
          body.salePrice,
          body.costs
        ),
      };
    }

    if (pathname === '/api/workspace/orders' && method === 'POST') {
      const body = req.body as Omit<Order, 'id' | 'orderNo' | 'createdAt' | 'customerId'> & {
        customerId?: string;
        instagramHandle?: string;
        city?: string;
      };
      if (!body || !body.customerName || !body.customerPhone || !Array.isArray(body.items)) {
        return { status: 400, body: { error: 'Geçersiz sipariş verisi.' } };
      }
      return { status: 201, body: createTenantOrder(tenantId, body) };
    }

    const orderStatusMatch = pathname.match(/^\/api\/workspace\/orders\/([^/]+)\/status$/);
    if (orderStatusMatch && method === 'PATCH') {
      const orderId = decodeURIComponent(orderStatusMatch[1]);
      const body = (req.body ?? {}) as { status?: OrderStatus };
      if (!body.status) {
        return { status: 400, body: { error: 'Geçersiz sipariş durumu.' } };
      }
      return { status: 200, body: updateTenantOrderStatus(tenantId, orderId, body.status) };
    }

    const orderPayMatch = pathname.match(/^\/api\/workspace\/orders\/([^/]+)\/payment$/);
    if (orderPayMatch && method === 'PATCH') {
      const orderId = decodeURIComponent(orderPayMatch[1]);
      const body = (req.body ?? {}) as { paymentStatus?: PaymentStatus };
      if (!body.paymentStatus) {
        return { status: 400, body: { error: 'Geçersiz ödeme durumu.' } };
      }
      return {
        status: 200,
        body: updateTenantOrderPaymentStatus(tenantId, orderId, body.paymentStatus),
      };
    }

    if (pathname === '/api/workspace/returns' && method === 'POST') {
      const body = req.body as Omit<ReturnRequest, 'id' | 'returnNo' | 'createdAt'>;
      if (!body || !body.orderId || !body.productId) {
        return { status: 400, body: { error: 'Geçersiz iade talebi verisi.' } };
      }
      return { status: 201, body: createTenantReturn(tenantId, body) };
    }

    const returnStatusMatch = pathname.match(
      /^\/api\/workspace\/returns\/([^/]+)\/status$/
    );
    if (returnStatusMatch && method === 'PATCH') {
      const returnId = decodeURIComponent(returnStatusMatch[1]);
      const body = (req.body ?? {}) as {
        status?: ReturnStatus;
        restockOnApprove?: boolean;
      };
      if (!body.status) {
        return { status: 400, body: { error: 'Geçersiz iade durumu.' } };
      }
      return {
        status: 200,
        body: updateTenantReturnStatus(
          tenantId,
          returnId,
          body.status,
          body.restockOnApprove
        ),
      };
    }

    if (pathname === '/api/workspace/customers' && method === 'POST') {
      const body = req.body as Omit<Customer, 'id' | 'createdAt'>;
      if (!body || !body.name || !body.phone) {
        return { status: 400, body: { error: 'Müşteri adı ve telefonu zorunludur.' } };
      }
      return { status: 201, body: addTenantCustomer(tenantId, body) };
    }

    const custMatch = pathname.match(/^\/api\/workspace\/customers\/([^/]+)$/);
    if (custMatch && method === 'PUT') {
      const customerId = decodeURIComponent(custMatch[1]);
      const body = req.body as Customer;
      if (!body || body.id !== customerId) {
        return { status: 400, body: { error: 'Geçersiz müşteri verisi.' } };
      }
      return { status: 200, body: updateTenantCustomer(tenantId, body) };
    }

    return { status: 404, body: { error: 'İşletme API uç noktası bulunamadı.' } };
  }

  // ------------------ PLATFORM OWNER (SUPER ADMIN) ROUTES ------------------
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
        body: { error: 'Bu alana yalnızca platform yöneticisi erişebilir.' },
      };
    }

    if (pathname === '/api/admin/overview' && method === 'GET') {
      return { status: 200, body: getPlatformAdminData() };
    }

    const memberMatch = pathname.match(/^\/api\/admin\/members\/([^/]+)$/);
    if (memberMatch && method === 'DELETE') {
      const memberId = decodeURIComponent(memberMatch[1]);
      const body = (req.body ?? {}) as { reason?: string };
      const reason = typeof body.reason === 'string' ? body.reason : undefined;
      const res = terminateCustomerMember(memberId, reason);
      if (!res.ok) {
        return { status: res.status, body: { error: res.error } };
      }
      return { status: 200, body: res.data };
    }

    return { status: 404, body: { error: 'Yönetici API uç noktası bulunamadı.' } };
  }

  return { status: 404, body: { error: 'API uç noktası bulunamadı.' } };
}
