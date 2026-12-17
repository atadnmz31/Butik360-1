import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  ButikosStoreData,
  ConversationStatus,
  Customer,
  MessageChannel,
  MessageDirection,
  Order,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductCostBreakdown,
  ReturnRequest,
  ReturnStatus,
  TenantChannelStatus,
} from '../types/butikos';
import { useAuth } from './AuthContext';

const EMPTY_STORE: ButikosStoreData = {
  products: [],
  orders: [],
  returns: [],
  customers: [],
  messages: [],
};

export interface WebhookConnectionInfo {
  tenantId: string;
  webhookToken: string;
  webhookPath: string;
  channelStatus?: TenantChannelStatus;
}

interface StoreContextValue extends ButikosStoreData {
  storeLoading: boolean;
  storeError: string | null;
  reloadStore: () => Promise<void>;
  addProduct: (product: Omit<Product, 'id' | 'createdAt'>) => void;
  updateProduct: (product: Product) => void;
  deleteProduct: (productId: string) => void;
  adjustVariantStock: (productId: string, variantId: string, delta: number) => void;
  updateProductCosts: (
    productId: string,
    purchasePrice: number,
    salePrice: number,
    costs: ProductCostBreakdown
  ) => void;
  createOrder: (
    input: Omit<Order, 'id' | 'orderNo' | 'createdAt' | 'customerId'> & {
      customerId?: string;
      instagramHandle?: string;
      city?: string;
    }
  ) => void;
  updateOrderStatus: (orderId: string, status: OrderStatus) => void;
  updateOrderPaymentStatus: (orderId: string, paymentStatus: PaymentStatus) => void;
  createReturn: (
    input: Omit<ReturnRequest, 'id' | 'returnNo' | 'createdAt'>
  ) => void;
  updateReturnStatus: (returnId: string, status: ReturnStatus, restockOnApprove?: boolean) => void;
  addCustomer: (input: Omit<Customer, 'id' | 'createdAt'>) => void;
  updateCustomer: (customer: Customer) => void;
  recordMessage: (input: {
    channel: MessageChannel;
    senderName: string;
    senderContact: string;
    text: string;
    direction?: MessageDirection;
  }) => Promise<boolean>;
  importMessagesBatch: (input: {
    channel: MessageChannel;
    senderName: string;
    senderContact: string;
    items: Array<{ direction: MessageDirection; text: string; createdAt?: string }>;
  }) => Promise<boolean>;
  replyToThread: (threadId: string, text: string) => Promise<boolean>;
  markThreadRead: (threadId: string) => void;
  updateThreadStatus: (
    threadId: string,
    status: ConversationStatus,
    linkedOrderNo?: string
  ) => void;
  fetchWebhookInfo: () => Promise<WebhookConnectionInfo | null>;
  saveChannelConfig: (input: {
    whatsappPhoneNumberId?: string;
    whatsappAccessToken?: string;
    instagramAccountId?: string;
    instagramAccessToken?: string;
    clearWhatsapp?: boolean;
    clearInstagram?: boolean;
  }) => Promise<TenantChannelStatus | null>;
  syncInstagramMessages: () => Promise<{
    ok: boolean;
    syncedThreads?: number;
    error?: string;
  }>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

function normalizeStorePayload(raw: Partial<ButikosStoreData>): ButikosStoreData {
  return {
    products: Array.isArray(raw.products) ? raw.products : [],
    orders: Array.isArray(raw.orders) ? raw.orders : [],
    returns: Array.isArray(raw.returns) ? raw.returns : [],
    customers: Array.isArray(raw.customers) ? raw.customers : [],
    messages: Array.isArray(raw.messages) ? raw.messages : [],
  };
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { authenticated, role, refreshStatus } = useAuth();
  const [data, setData] = useState<ButikosStoreData>(EMPTY_STORE);
  const [storeLoading, setStoreLoading] = useState(false);
  const [storeError, setStoreError] = useState<string | null>(null);

  const fetchWorkspaceStore = useCallback(async () => {
    if (!authenticated || role !== 'customer') {
      setData(EMPTY_STORE);
      setStoreLoading(false);
      setStoreError(null);
      return;
    }

    setStoreLoading(true);
    setStoreError(null);
    try {
      const res = await fetch('/api/workspace/store', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.status === 401 || res.status === 403) {
        setData(EMPTY_STORE);
        await refreshStatus();
        return;
      }
      if (!res.ok) {
        setStoreError('İşletme verileri yüklenemedi.');
        return;
      }
      const next = (await res.json()) as Partial<ButikosStoreData>;
      setData(normalizeStorePayload(next));
    } catch {
      setStoreError('Sunucu bağlantısı kurulamadı.');
    } finally {
      setStoreLoading(false);
    }
  }, [authenticated, role, refreshStatus]);

  useEffect(() => {
    void fetchWorkspaceStore();
  }, [fetchWorkspaceStore]);

  const mutateWorkspace = useCallback(
    async (
      url: string,
      method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
      body?: unknown
    ) => {
      try {
        const res = await fetch(url, {
          method,
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'Butik360',
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        if (res.status === 401 || res.status === 403) {
          setData(EMPTY_STORE);
          await refreshStatus();
          return false;
        }
        if (!res.ok) {
          return false;
        }
        const json = (await res.json()) as
          | Partial<ButikosStoreData>
          | { store: Partial<ButikosStoreData> };
        if ('store' in json && json.store) {
          setData(normalizeStorePayload(json.store));
        } else {
          setData(normalizeStorePayload(json as Partial<ButikosStoreData>));
        }
        return true;
      } catch {
        return false;
      }
    },
    [refreshStatus]
  );

  const addProduct = (product: Omit<Product, 'id' | 'createdAt'>) => {
    void mutateWorkspace('/api/workspace/products', 'POST', product);
  };

  const updateProduct = (updated: Product) => {
    void mutateWorkspace(
      `/api/workspace/products/${encodeURIComponent(updated.id)}`,
      'PUT',
      updated
    );
  };

  const deleteProduct = (productId: string) => {
    void mutateWorkspace(
      `/api/workspace/products/${encodeURIComponent(productId)}`,
      'DELETE'
    );
  };

  const adjustVariantStock = (productId: string, variantId: string, delta: number) => {
    void mutateWorkspace(
      `/api/workspace/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/stock`,
      'PATCH',
      { delta }
    );
  };

  const updateProductCosts = (
    productId: string,
    purchasePrice: number,
    salePrice: number,
    costs: ProductCostBreakdown
  ) => {
    void mutateWorkspace(
      `/api/workspace/products/${encodeURIComponent(productId)}/costs`,
      'PATCH',
      { purchasePrice, salePrice, costs }
    );
  };

  const createOrder: StoreContextValue['createOrder'] = (input) => {
    void mutateWorkspace('/api/workspace/orders', 'POST', input);
  };

  const updateOrderStatus = (orderId: string, status: OrderStatus) => {
    void mutateWorkspace(
      `/api/workspace/orders/${encodeURIComponent(orderId)}/status`,
      'PATCH',
      { status }
    );
  };

  const updateOrderPaymentStatus = (orderId: string, paymentStatus: PaymentStatus) => {
    void mutateWorkspace(
      `/api/workspace/orders/${encodeURIComponent(orderId)}/payment`,
      'PATCH',
      { paymentStatus }
    );
  };

  const createReturn = (input: Omit<ReturnRequest, 'id' | 'returnNo' | 'createdAt'>) => {
    void mutateWorkspace('/api/workspace/returns', 'POST', input);
  };

  const updateReturnStatus = (
    returnId: string,
    status: ReturnStatus,
    restockOnApprove?: boolean
  ) => {
    void mutateWorkspace(
      `/api/workspace/returns/${encodeURIComponent(returnId)}/status`,
      'PATCH',
      { status, restockOnApprove }
    );
  };

  const addCustomer = (input: Omit<Customer, 'id' | 'createdAt'>) => {
    void mutateWorkspace('/api/workspace/customers', 'POST', input);
  };

  const updateCustomer = (updated: Customer) => {
    void mutateWorkspace(
      `/api/workspace/customers/${encodeURIComponent(updated.id)}`,
      'PUT',
      updated
    );
  };

  const recordMessage: StoreContextValue['recordMessage'] = (input) => {
    return mutateWorkspace('/api/workspace/messages', 'POST', input);
  };

  const importMessagesBatch: StoreContextValue['importMessagesBatch'] = (input) => {
    return mutateWorkspace('/api/workspace/messages/import', 'POST', input);
  };

  const replyToThread: StoreContextValue['replyToThread'] = (threadId, text) => {
    return mutateWorkspace(
      `/api/workspace/messages/${encodeURIComponent(threadId)}/reply`,
      'POST',
      { text }
    );
  };

  const markThreadRead = (threadId: string) => {
    void mutateWorkspace(
      `/api/workspace/messages/${encodeURIComponent(threadId)}/read`,
      'PATCH'
    );
  };

  const updateThreadStatus = (
    threadId: string,
    status: ConversationStatus,
    linkedOrderNo?: string
  ) => {
    void mutateWorkspace(
      `/api/workspace/messages/${encodeURIComponent(threadId)}/status`,
      'PATCH',
      { status, linkedOrderNo }
    );
  };

  const fetchWebhookInfo = useCallback(async () => {
    try {
      const res = await fetch('/api/workspace/messages/webhook-info', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) return null;
      return (await res.json()) as WebhookConnectionInfo;
    } catch {
      return null;
    }
  }, []);

  const saveChannelConfig: StoreContextValue['saveChannelConfig'] = useCallback(
    async (input) => {
      try {
        const res = await fetch('/api/workspace/messages/channel-config', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'Butik360',
          },
          body: JSON.stringify(input),
        });
        if (!res.ok) return null;
        const json = (await res.json()) as { channelStatus?: TenantChannelStatus };
        return json.channelStatus ?? null;
      } catch {
        return null;
      }
    },
    []
  );

  const syncInstagramMessages: StoreContextValue['syncInstagramMessages'] =
    useCallback(async () => {
      try {
        const res = await fetch('/api/workspace/messages/sync-instagram', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'Butik360',
          },
        });
        const json = (await res.json()) as {
          syncedThreads?: number;
          store?: Partial<ButikosStoreData>;
          error?: string;
        };
        if (!res.ok) {
          return {
            ok: false,
            error: json.error || 'Instagram mesajları senkronize edilemedi.',
          };
        }
        if (json.store) {
          setData(normalizeStorePayload(json.store));
        }
        return { ok: true, syncedThreads: json.syncedThreads ?? 0 };
      } catch {
        return { ok: false, error: 'Sunucu bağlantısı kurulamadı.' };
      }
    }, []);

  return (
    <StoreContext.Provider
      value={{
        ...data,
        storeLoading,
        storeError,
        reloadStore: fetchWorkspaceStore,
        addProduct,
        updateProduct,
        deleteProduct,
        adjustVariantStock,
        updateProductCosts,
        createOrder,
        updateOrderStatus,
        updateOrderPaymentStatus,
        createReturn,
        updateReturnStatus,
        addCustomer,
        updateCustomer,
        recordMessage,
        importMessagesBatch,
        replyToThread,
        markThreadRead,
        updateThreadStatus,
        fetchWebhookInfo,
        saveChannelConfig,
        syncInstagramMessages,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
