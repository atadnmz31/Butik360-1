import {
  AUTHORIZED_ADMIN_USERNAME,
  SESSION_COOKIE_NAME,
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  checkLoginRateLimit,
  claimFirstRunAdminPassword,
  clearLoginFailures,
  createSessionToken,
  generateTenantWebhookToken,
  getAuthConfigurationState,
  parseCookieHeader,
  recordLoginFailure,
  revokeSessionToken,
  verifyAdminCredentials,
  verifySessionToken,
  verifyTenantWebhookToken,
} from './auth.ts';
import {
  addTenantCustomer,
  addTenantProduct,
  adjustTenantVariantStock,
  authenticateCustomerMember,
  createTenantOrder,
  createTenantReturn,
  deleteTenantProduct,
  exportPlatformBackup,
  freezeCustomerMember,
  getCustomerMemberById,
  getPlatformAdminData,
  getTenantChannelStatus,
  getTenantStore,
  getTenantUsageSummary,
  importPlatformBackup,
  importTenantMessagesBatch,
  markTenantThreadRead,
  recordTenantMessage,
  registerCustomerMember,
  replyTenantMessage,
  submitMemberUpgradeRequest,
  syncInstagramConversations,
  terminateCustomerMember,
  unfreezeCustomerMember,
  updateMemberSubscription,
  updateTenantChannelConfig,
  updateTenantCustomer,
  updateTenantOrderPaymentStatus,
  updateTenantOrderStatus,
  updateTenantProduct,
  updateTenantProductCosts,
  updateTenantReturnStatus,
  updateTenantThreadStatus,
} from './store.ts';
import {
  PLAN_DEFINITIONS,
  hasPlanFeature,
  resolveEffectiveSubscription,
} from '../shared/plans.ts';
import type {
  ConversationStatus,
  Customer,
  MessageChannel,
  MessageDirection,
  Order,
  OrderStatus,
  PaymentStatus,
  PlatformBackupPayload,
  Product,
  ProductCostBreakdown,
  ReturnRequest,
  ReturnStatus,
  SubscriptionPlanId,
  SubscriptionStatus,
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

  const requestedWith = getHeader(req.headers, 'x-requested-with');
  if (requestedWith !== 'Butik360') {
    return { ok: false, error: 'Geçersiz istek başlığı.' };
  }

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

function extractQueryParam(rawPathname: string, key: string): string | undefined {
  const qIndex = rawPathname.indexOf('?');
  if (qIndex === -1) return undefined;
  const params = new URLSearchParams(rawPathname.slice(qIndex + 1));
  return params.get(key) ?? undefined;
}

export async function handleApiRequest(req: ApiRequest): Promise<ApiResponse> {
  const method = req.method.toUpperCase();
  const pathname = normalizePathname(req.pathname);
  const cookies = parseCookieHeader(getHeader(req.headers, 'cookie'));
  const sessionToken = cookies[SESSION_COOKIE_NAME];
  const session = verifySessionToken(sessionToken);

  if (!pathname.startsWith('/api/webhooks/')) {
    const csrf = verifyMutationSecurity(req);
    if (!csrf.ok) {
      return { status: 403, body: { error: csrf.error } };
    }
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
      ? await getCustomerMemberById(session.memberId)
      : null;

    if (!member || member.accountStatus === 'frozen') {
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
        subscription: member.subscription,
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

    const result = await registerCustomerMember({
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
        subscription: result.member.subscription,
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

    const memberRes = await authenticateCustomerMember(username, password);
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
        subscription: memberRes.member.subscription,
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

    const activeMember = await getCustomerMemberById(session.memberId);
    if (!activeMember) {
      return {
        status: 401,
        headers: { 'Set-Cookie': buildClearSessionCookieHeader(req.isHttps) },
        body: { error: 'Üyeliğiniz sonlandırılmıştır.' },
      };
    }
    if (activeMember.accountStatus === 'frozen') {
      return {
        status: 403,
        headers: { 'Set-Cookie': buildClearSessionCookieHeader(req.isHttps) },
        body: { error: 'Hesabınız geçici olarak dondurulmuştur.' },
      };
    }

    const tenantId = activeMember.id;
    const effSub = resolveEffectiveSubscription(activeMember.subscription);
    const planDef = PLAN_DEFINITIONS[effSub.plan];

    // Subscription status & upgrade request routes remain accessible even when expired
    if (pathname === '/api/workspace/subscription' && method === 'GET') {
      const usage = await getTenantUsageSummary(tenantId);
      return {
        status: 200,
        body: {
          subscription: activeMember.subscription,
          effective: effSub,
          usage,
        },
      };
    }

    if (pathname === '/api/workspace/subscription/request' && method === 'POST') {
      const body = (req.body ?? {}) as { requestedPlan?: string; note?: string };
      const reqPlan: SubscriptionPlanId | null =
        body.requestedPlan === 'standart' ||
        body.requestedPlan === 'pro' ||
        body.requestedPlan === 'premium'
          ? body.requestedPlan
          : null;
      if (!reqPlan) {
        return { status: 400, body: { error: 'Geçersiz paket seçimi.' } };
      }
      const res = await submitMemberUpgradeRequest(tenantId, reqPlan, body.note);
      if (!res.ok) {
        return { status: res.status, body: { error: res.error } };
      }
      const usage = await getTenantUsageSummary(tenantId);
      return {
        status: 200,
        body: {
          subscription: res.subscription,
          effective: resolveEffectiveSubscription(res.subscription),
          usage,
        },
      };
    }

    if (pathname === '/api/workspace/store' && method === 'GET') {
      return { status: 200, body: await getTenantStore(tenantId) };
    }

    if (pathname === '/api/workspace/messages/webhook-info' && method === 'GET') {
      return {
        status: 200,
        body: {
          tenantId,
          webhookToken: generateTenantWebhookToken(tenantId),
          webhookPath: `/api/webhooks/messages/${encodeURIComponent(tenantId)}`,
          channelStatus: await getTenantChannelStatus(tenantId),
        },
      };
    }

    // Block all write/sync actions if trial or active subscription period expired
    if (effSub.isExpired && method !== 'GET') {
      return {
        status: 402,
        body: {
          error:
            'Deneme veya paket süreniz sona erdi. Kayıtlarınız güvende; yeni işlem yapmak için Üyelik ve Paket ekranından paketinizi yenileyin veya yükseltin.',
        },
      };
    }

    if (pathname === '/api/workspace/products' && method === 'POST') {
      const payload = req.body as Omit<Product, 'id' | 'createdAt'>;
      if (!payload || !payload.name || typeof payload.salePrice !== 'number') {
        return { status: 400, body: { error: 'Geçersiz ürün verisi.' } };
      }
      if (planDef.maxProducts !== null) {
        const usage = await getTenantUsageSummary(tenantId);
        if (usage.productCount >= planDef.maxProducts) {
          return {
            status: 403,
            body: {
              error: `${planDef.name} paketinizde en fazla ${planDef.maxProducts} ürün ekleyebilirsiniz. Daha fazla ürün için paketinizi yükseltin.`,
            },
          };
        }
      }
      return { status: 201, body: await addTenantProduct(tenantId, payload) };
    }

    const prodMatch = pathname.match(/^\/api\/workspace\/products\/([^/]+)$/);
    if (prodMatch) {
      const productId = decodeURIComponent(prodMatch[1]);
      if (method === 'PUT') {
        const payload = req.body as Product;
        if (!payload || payload.id !== productId) {
          return { status: 400, body: { error: 'Geçersiz ürün güncelleme isteği.' } };
        }
        return { status: 200, body: await updateTenantProduct(tenantId, payload) };
      }
      if (method === 'DELETE') {
        return { status: 200, body: await deleteTenantProduct(tenantId, productId) };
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
        body: await adjustTenantVariantStock(tenantId, productId, variantId, delta),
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
        body: await updateTenantProductCosts(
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
      if (planDef.maxMonthlyOrders !== null) {
        const usage = await getTenantUsageSummary(tenantId);
        if (usage.monthlyOrderCount >= planDef.maxMonthlyOrders) {
          return {
            status: 403,
            body: {
              error: `${planDef.name} paketinizde aylık en fazla ${planDef.maxMonthlyOrders} sipariş oluşturabilirsiniz. Devam etmek için paketinizi yükseltin.`,
            },
          };
        }
      }
      return { status: 201, body: await createTenantOrder(tenantId, body) };
    }

    const orderStatusMatch = pathname.match(/^\/api\/workspace\/orders\/([^/]+)\/status$/);
    if (orderStatusMatch && method === 'PATCH') {
      const orderId = decodeURIComponent(orderStatusMatch[1]);
      const body = (req.body ?? {}) as { status?: OrderStatus };
      if (!body.status) {
        return { status: 400, body: { error: 'Geçersiz sipariş durumu.' } };
      }
      return {
        status: 200,
        body: await updateTenantOrderStatus(tenantId, orderId, body.status),
      };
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
        body: await updateTenantOrderPaymentStatus(
          tenantId,
          orderId,
          body.paymentStatus
        ),
      };
    }

    if (pathname === '/api/workspace/returns' && method === 'POST') {
      if (!hasPlanFeature(effSub.plan, 'returns')) {
        return {
          status: 403,
          body: {
            error:
              'İade yönetimi özelliği Gold ve Platinium paketlerde kullanılabilir. Lütfen Üyelik ve Paket ekranından paketinizi yükseltin.',
          },
        };
      }
      const body = req.body as Omit<ReturnRequest, 'id' | 'returnNo' | 'createdAt'>;
      if (!body || !body.orderId || !body.productId) {
        return { status: 400, body: { error: 'Geçersiz iade talebi verisi.' } };
      }
      return { status: 201, body: await createTenantReturn(tenantId, body) };
    }

    const returnStatusMatch = pathname.match(
      /^\/api\/workspace\/returns\/([^/]+)\/status$/
    );
    if (returnStatusMatch && method === 'PATCH') {
      if (!hasPlanFeature(effSub.plan, 'returns')) {
        return {
          status: 403,
          body: {
            error:
              'İade yönetimi özelliği Gold ve Platinium paketlerde kullanılabilir.',
          },
        };
      }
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
        body: await updateTenantReturnStatus(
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
      if (planDef.maxCustomers !== null) {
        const usage = await getTenantUsageSummary(tenantId);
        if (usage.customerCount >= planDef.maxCustomers) {
          return {
            status: 403,
            body: {
              error: `${planDef.name} paketinizde en fazla ${planDef.maxCustomers} müşteri kaydedebilirsiniz. Daha fazlası için paketinizi yükseltin.`,
            },
          };
        }
      }
      return { status: 201, body: await addTenantCustomer(tenantId, body) };
    }

    const custMatch = pathname.match(/^\/api\/workspace\/customers\/([^/]+)$/);
    if (custMatch && method === 'PUT') {
      const customerId = decodeURIComponent(custMatch[1]);
      const body = req.body as Customer;
      if (!body || body.id !== customerId) {
        return { status: 400, body: { error: 'Geçersiz müşteri verisi.' } };
      }
      return { status: 200, body: await updateTenantCustomer(tenantId, body) };
    }

    if (pathname === '/api/workspace/messages/channel-config' && method === 'POST') {
      if (!hasPlanFeature(effSub.plan, 'messagesApi')) {
        return {
          status: 403,
          body: {
            error:
              'Meta Cloud API ve Instagram Graph API bağlantısı Platinium pakete özeldir.',
          },
        };
      }
      const body = (req.body ?? {}) as {
        whatsappPhoneNumberId?: string;
        whatsappAccessToken?: string;
        instagramAccountId?: string;
        instagramAccessToken?: string;
        clearWhatsapp?: boolean;
        clearInstagram?: boolean;
      };
      const status = await updateTenantChannelConfig(tenantId, body);
      return { status: 200, body: { channelStatus: status } };
    }

    if (pathname === '/api/workspace/messages/sync-instagram' && method === 'POST') {
      if (!hasPlanFeature(effSub.plan, 'messagesApi')) {
        return {
          status: 403,
          body: {
            error:
              'Instagram DM otomatik çekme özelliği Platinium pakete özeldir.',
          },
        };
      }
      const syncRes = await syncInstagramConversations(tenantId);
      if (!syncRes.ok) {
        return { status: syncRes.status, body: { error: syncRes.error } };
      }
      return {
        status: 200,
        body: {
          syncedThreads: syncRes.syncedThreads,
          store: syncRes.store,
        },
      };
    }

    if (pathname === '/api/workspace/messages/import' && method === 'POST') {
      if (!hasPlanFeature(effSub.plan, 'messagesImport')) {
        return {
          status: 403,
          body: {
            error:
              'Toplu WhatsApp / Instagram sohbet aktarımı Platinium pakete özeldir.',
          },
        };
      }
      const body = (req.body ?? {}) as {
        channel?: string;
        senderName?: string;
        senderContact?: string;
        items?: Array<{ direction?: string; text?: string; createdAt?: string }>;
      };
      const channel: MessageChannel | null =
        body.channel === 'WhatsApp' || body.channel === 'Instagram'
          ? body.channel
          : null;
      if (
        !channel ||
        !body.senderName?.trim() ||
        !body.senderContact?.trim() ||
        !Array.isArray(body.items) ||
        body.items.length === 0
      ) {
        return {
          status: 400,
          body: { error: 'Aktarım için kanal, müşteri bilgisi ve en az bir mesaj gereklidir.' },
        };
      }
      const cleanItems = body.items
        .filter((it) => typeof it.text === 'string' && it.text.trim())
        .map((it) => ({
          direction: (it.direction === 'outgoing' ? 'outgoing' : 'incoming') as MessageDirection,
          text: String(it.text),
          createdAt: typeof it.createdAt === 'string' ? it.createdAt : undefined,
        }));

      return {
        status: 201,
        body: await importTenantMessagesBatch(tenantId, {
          channel,
          senderName: body.senderName,
          senderContact: body.senderContact,
          items: cleanItems,
        }),
      };
    }

    if (pathname === '/api/workspace/messages' && method === 'POST') {
      if (!hasPlanFeature(effSub.plan, 'messages')) {
        return {
          status: 403,
          body: {
            error:
              'WhatsApp ve Instagram mesaj yönetimi Gold ve Platinium paketlerde kullanılabilir.',
          },
        };
      }
      const body = (req.body ?? {}) as {
        channel?: string;
        senderName?: string;
        senderContact?: string;
        text?: string;
        direction?: string;
      };
      const channel: MessageChannel | null =
        body.channel === 'WhatsApp' || body.channel === 'Instagram'
          ? body.channel
          : null;
      if (
        !channel ||
        !body.senderName?.trim() ||
        !body.senderContact?.trim() ||
        !body.text?.trim()
      ) {
        return {
          status: 400,
          body: { error: 'Kanal, gönderen adı, iletişim ve mesaj metni zorunludur.' },
        };
      }
      const direction = body.direction === 'outgoing' ? 'outgoing' : 'incoming';
      return {
        status: 201,
        body: await recordTenantMessage(tenantId, {
          channel,
          senderName: body.senderName,
          senderContact: body.senderContact,
          text: body.text,
          direction,
        }),
      };
    }

    const msgReplyMatch = pathname.match(
      /^\/api\/workspace\/messages\/([^/]+)\/reply$/
    );
    if (msgReplyMatch && method === 'POST') {
      if (!hasPlanFeature(effSub.plan, 'messages')) {
        return {
          status: 403,
          body: {
            error:
              'Mesaj yanıtlama özelliği Gold ve Platinium paketlerde kullanılabilir.',
          },
        };
      }
      const threadId = decodeURIComponent(msgReplyMatch[1]);
      const body = (req.body ?? {}) as { text?: string };
      if (!body.text?.trim()) {
        return { status: 400, body: { error: 'Yanıt metni boş olamaz.' } };
      }
      return {
        status: 200,
        body: await replyTenantMessage(tenantId, threadId, body.text),
      };
    }

    const msgReadMatch = pathname.match(
      /^\/api\/workspace\/messages\/([^/]+)\/read$/
    );
    if (msgReadMatch && method === 'PATCH') {
      const threadId = decodeURIComponent(msgReadMatch[1]);
      return { status: 200, body: await markTenantThreadRead(tenantId, threadId) };
    }

    const msgStatusMatch = pathname.match(
      /^\/api\/workspace\/messages\/([^/]+)\/status$/
    );
    if (msgStatusMatch && method === 'PATCH') {
      const threadId = decodeURIComponent(msgStatusMatch[1]);
      const body = (req.body ?? {}) as {
        status?: ConversationStatus;
        linkedOrderNo?: string;
      };
      if (
        body.status !== 'Açık' &&
        body.status !== 'Siparişe Dönüştü' &&
        body.status !== 'Arşivlendi'
      ) {
        return { status: 400, body: { error: 'Geçersiz konuşma durumu.' } };
      }
      return {
        status: 200,
        body: await updateTenantThreadStatus(
          tenantId,
          threadId,
          body.status,
          body.linkedOrderNo
        ),
      };
    }

    return { status: 404, body: { error: 'İşletme API uç noktası bulunamadı.' } };
  }

  // ------------------ EXTERNAL WHATSAPP & INSTAGRAM WEBHOOK ------------------
  const webhookMatch = pathname.match(/^\/api\/webhooks\/messages\/([^/]+)$/);
  if (webhookMatch) {
    const targetMemberId = decodeURIComponent(webhookMatch[1]);
    const targetMember = await getCustomerMemberById(targetMemberId);
    if (!targetMember) {
      return { status: 404, body: { error: 'Hedef işletme bulunamadı.' } };
    }
    if (targetMember.accountStatus === 'frozen') {
      return { status: 403, body: { error: 'İşletme hesabı dondurulmuş.' } };
    }

    if (method === 'GET') {
      const mode = extractQueryParam(req.pathname, 'hub.mode');
      const verifyToken =
        extractQueryParam(req.pathname, 'hub.verify_token') ||
        getHeader(req.headers, 'x-webhook-token');
      const challenge = extractQueryParam(req.pathname, 'hub.challenge') || 'ok';
      if (
        mode === 'subscribe' &&
        verifyTenantWebhookToken(targetMemberId, verifyToken)
      ) {
        return { status: 200, body: challenge };
      }
      return { status: 403, body: { error: 'Webhook doğrulama başarısız.' } };
    }

    if (method === 'POST') {
      const token =
        getHeader(req.headers, 'x-webhook-token') ||
        extractQueryParam(req.pathname, 'token');
      if (!verifyTenantWebhookToken(targetMemberId, token)) {
        return { status: 401, body: { error: 'Geçersiz webhook anahtarı.' } };
      }

      const payload = (req.body ?? {}) as Record<string, unknown>;
      const entriesToRecord: Array<{
        channel: MessageChannel;
        senderName: string;
        senderContact: string;
        text: string;
      }> = [];

      if (
        (payload.channel === 'WhatsApp' || payload.channel === 'Instagram') &&
        typeof payload.text === 'string' &&
        payload.text.trim()
      ) {
        entriesToRecord.push({
          channel: payload.channel,
          senderName:
            typeof payload.senderName === 'string' && payload.senderName.trim()
              ? payload.senderName
              : 'Müşteri',
          senderContact:
            typeof payload.senderContact === 'string' && payload.senderContact.trim()
              ? payload.senderContact
              : 'Bilinmiyor',
          text: payload.text,
        });
      } else if (Array.isArray(payload.entry)) {
        const objectType = String(payload.object ?? '');
        for (const entry of payload.entry as Array<Record<string, unknown>>) {
          if (Array.isArray(entry.messaging)) {
            for (const item of entry.messaging as Array<Record<string, unknown>>) {
              const sender = item.sender as { id?: string } | undefined;
              const message = item.message as { text?: string } | undefined;
              if (message?.text) {
                entriesToRecord.push({
                  channel: 'Instagram',
                  senderName: sender?.id
                    ? `IG Kullanıcı (${sender.id.slice(-4)})`
                    : 'Instagram Müşterisi',
                  senderContact: sender?.id ? `@ig_${sender.id}` : '@instagram_dm',
                  text: message.text,
                });
              }
            }
          }
          if (Array.isArray(entry.changes)) {
            for (const ch of entry.changes as Array<Record<string, unknown>>) {
              const value = (ch.value ?? {}) as Record<string, unknown>;
              const contacts = Array.isArray(value.contacts)
                ? (value.contacts as Array<Record<string, unknown>>)
                : [];
              const firstProfile = contacts[0]?.profile as { name?: string } | undefined;
              if (Array.isArray(value.messages)) {
                for (const m of value.messages as Array<Record<string, unknown>>) {
                  const textObj = m.text as { body?: string } | undefined;
                  const from = typeof m.from === 'string' ? m.from : '';
                  const bodyText = textObj?.body;
                  if (bodyText) {
                    entriesToRecord.push({
                      channel: objectType === 'instagram' ? 'Instagram' : 'WhatsApp',
                      senderName: firstProfile?.name || from || 'WhatsApp Müşterisi',
                      senderContact: from || 'WhatsApp',
                      text: bodyText,
                    });
                  }
                }
              }
            }
          }
        }
      }

      if (entriesToRecord.length === 0) {
        return {
          status: 400,
          body: { error: 'Geçerli mesaj içeriği bulunamadı.' },
        };
      }

      for (const item of entriesToRecord) {
        await recordTenantMessage(targetMemberId, {
          ...item,
          direction: 'incoming',
        });
      }

      return { status: 200, body: { received: entriesToRecord.length } };
    }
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
      return { status: 200, body: await getPlatformAdminData() };
    }

    if (pathname === '/api/admin/backup' && method === 'GET') {
      return { status: 200, body: await exportPlatformBackup() };
    }

    if (pathname === '/api/admin/restore' && method === 'POST') {
      const body = (req.body ?? {}) as {
        backup?: Partial<PlatformBackupPayload>;
        mode?: 'merge' | 'replace';
      };
      const payload = body.backup ?? (body as unknown as Partial<PlatformBackupPayload>);
      const mode = body.mode === 'replace' ? 'replace' : 'merge';
      const res = await importPlatformBackup(payload, mode);
      if (!res.ok) {
        return { status: res.status, body: { error: res.error } };
      }
      return {
        status: 200,
        body: { importedMembers: res.importedMembers, data: res.data },
      };
    }

    const subscriptionMatch = pathname.match(
      /^\/api\/admin\/members\/([^/]+)\/subscription$/
    );
    if (subscriptionMatch && method === 'PATCH') {
      const memberId = decodeURIComponent(subscriptionMatch[1]);
      const body = (req.body ?? {}) as {
        plan?: string;
        status?: string;
        durationDays?: number | null;
        extendFromCurrent?: boolean;
        adminNote?: string;
        clearPendingRequest?: boolean;
      };
      const plan: SubscriptionPlanId | null =
        body.plan === 'standart' || body.plan === 'pro' || body.plan === 'premium'
          ? body.plan
          : null;
      const status: SubscriptionStatus | null =
        body.status === 'trial' || body.status === 'active' || body.status === 'expired'
          ? body.status
          : null;
      if (!plan || !status) {
        return {
          status: 400,
          body: { error: 'Geçerli bir paket ve abonelik durumu seçin.' },
        };
      }
      const durationDays =
        body.durationDays === null
          ? null
          : typeof body.durationDays === 'number' && Number.isFinite(body.durationDays)
            ? body.durationDays
            : undefined;
      const res = await updateMemberSubscription(memberId, {
        plan,
        status,
        durationDays,
        extendFromCurrent: Boolean(body.extendFromCurrent),
        adminNote: typeof body.adminNote === 'string' ? body.adminNote : undefined,
        clearPendingRequest: Boolean(body.clearPendingRequest),
      });
      if (!res.ok) {
        return { status: res.status, body: { error: res.error } };
      }
      return { status: 200, body: res.data };
    }

    const freezeMatch = pathname.match(
      /^\/api\/admin\/members\/([^/]+)\/freeze$/
    );
    if (freezeMatch && method === 'POST') {
      const memberId = decodeURIComponent(freezeMatch[1]);
      const body = (req.body ?? {}) as { reason?: string };
      const reason = typeof body.reason === 'string' ? body.reason : undefined;
      const res = await freezeCustomerMember(memberId, reason);
      if (!res.ok) {
        return { status: res.status, body: { error: res.error } };
      }
      return { status: 200, body: res.data };
    }

    const unfreezeMatch = pathname.match(
      /^\/api\/admin\/members\/([^/]+)\/unfreeze$/
    );
    if (unfreezeMatch && method === 'POST') {
      const memberId = decodeURIComponent(unfreezeMatch[1]);
      const res = await unfreezeCustomerMember(memberId);
      if (!res.ok) {
        return { status: res.status, body: { error: res.error } };
      }
      return { status: 200, body: res.data };
    }

    const memberMatch = pathname.match(/^\/api\/admin\/members\/([^/]+)$/);
    if (memberMatch && method === 'DELETE') {
      const memberId = decodeURIComponent(memberMatch[1]);
      const body = (req.body ?? {}) as { reason?: string };
      const reason = typeof body.reason === 'string' ? body.reason : undefined;
      const res = await terminateCustomerMember(memberId, reason);
      if (!res.ok) {
        return { status: res.status, body: { error: res.error } };
      }
      return { status: 200, body: res.data };
    }

    return { status: 404, body: { error: 'Yönetici API uç noktası bulunamadı.' } };
  }

  return { status: 404, body: { error: 'API uç noktası bulunamadı.' } };
}
