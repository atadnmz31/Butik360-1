import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  ButikosStoreData,
  Customer,
  Order,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductCostBreakdown,
  ReturnRequest,
  ReturnStatus,
} from '../types/butikos';
import { useAuth } from './AuthContext';

const EMPTY_STORE: ButikosStoreData = {
  products: [],
  orders: [],
  returns: [],
  customers: [],
  members: [],
  cancelledMembers: [],
};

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
  terminateMember: (memberId: string, reason?: string) => Promise<boolean>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { authenticated, role, refreshStatus } = useAuth();
  const [data, setData] = useState<ButikosStoreData>(EMPTY_STORE);
  const [storeLoading, setStoreLoading] = useState(false);
  const [storeError, setStoreError] = useState<string | null>(null);

  const fetchAdminStore = useCallback(async () => {
    if (!authenticated || role !== 'admin') {
      setData(EMPTY_STORE);
      setStoreLoading(false);
      setStoreError(null);
      return;
    }

    setStoreLoading(true);
    setStoreError(null);
    try {
      const res = await fetch('/api/admin/store', {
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
        setStoreError('Yönetici verileri yüklenemedi.');
        return;
      }
      const next = (await res.json()) as ButikosStoreData;
      setData(next);
    } catch {
      setStoreError('Sunucu bağlantısı kurulamadı.');
    } finally {
      setStoreLoading(false);
    }
  }, [authenticated, role, refreshStatus]);

  useEffect(() => {
    void fetchAdminStore();
  }, [fetchAdminStore]);

  const mutateAdmin = useCallback(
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
          return;
        }
        if (!res.ok) {
          return false;
        }
        const json = (await res.json()) as
          | ButikosStoreData
          | { store: ButikosStoreData };
        if ('store' in json && json.store) {
          setData(json.store);
        } else {
          setData(json as ButikosStoreData);
        }
        return true;
      } catch {
        // Keep current view state on transient network failure
        return false;
      }
    },
    [refreshStatus]
  );

  const addProduct = (product: Omit<Product, 'id' | 'createdAt'>) => {
    void mutateAdmin('/api/admin/products', 'POST', product);
  };

  const updateProduct = (updated: Product) => {
    void mutateAdmin(
      `/api/admin/products/${encodeURIComponent(updated.id)}`,
      'PUT',
      updated
    );
  };

  const deleteProduct = (productId: string) => {
    void mutateAdmin(
      `/api/admin/products/${encodeURIComponent(productId)}`,
      'DELETE'
    );
  };

  const adjustVariantStock = (productId: string, variantId: string, delta: number) => {
    void mutateAdmin(
      `/api/admin/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/stock`,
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
    void mutateAdmin(
      `/api/admin/products/${encodeURIComponent(productId)}/costs`,
      'PATCH',
      { purchasePrice, salePrice, costs }
    );
  };

  const createOrder: StoreContextValue['createOrder'] = (input) => {
    void mutateAdmin('/api/admin/orders', 'POST', input);
  };

  const updateOrderStatus = (orderId: string, status: OrderStatus) => {
    void mutateAdmin(
      `/api/admin/orders/${encodeURIComponent(orderId)}/status`,
      'PATCH',
      { status }
    );
  };

  const updateOrderPaymentStatus = (orderId: string, paymentStatus: PaymentStatus) => {
    void mutateAdmin(
      `/api/admin/orders/${encodeURIComponent(orderId)}/payment`,
      'PATCH',
      { paymentStatus }
    );
  };

  const createReturn = (input: Omit<ReturnRequest, 'id' | 'returnNo' | 'createdAt'>) => {
    void mutateAdmin('/api/admin/returns', 'POST', input);
  };

  const updateReturnStatus = (
    returnId: string,
    status: ReturnStatus,
    restockOnApprove?: boolean
  ) => {
    void mutateAdmin(
      `/api/admin/returns/${encodeURIComponent(returnId)}/status`,
      'PATCH',
      { status, restockOnApprove }
    );
  };

  const addCustomer = (input: Omit<Customer, 'id' | 'createdAt'>) => {
    void mutateAdmin('/api/admin/customers', 'POST', input);
  };

  const updateCustomer = (updated: Customer) => {
    void mutateAdmin(
      `/api/admin/customers/${encodeURIComponent(updated.id)}`,
      'PUT',
      updated
    );
  };

  const terminateMember = async (memberId: string, reason?: string): Promise<boolean> => {
    const ok = await mutateAdmin(
      `/api/admin/members/${encodeURIComponent(memberId)}`,
      'DELETE',
      { reason }
    );
    return Boolean(ok);
  };

  return (
    <StoreContext.Provider
      value={{
        ...data,
        storeLoading,
        storeError,
        reloadStore: fetchAdminStore,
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
        terminateMember,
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
