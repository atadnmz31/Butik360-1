export type NavSection =
  | 'dashboard'
  | 'products'
  | 'orders'
  | 'profitability'
  | 'returns'
  | 'customers';

export type TimePeriod = 'daily' | 'weekly' | 'monthly';

export type SalesChannel = 'Instagram' | 'WhatsApp' | 'Web Sitesi' | 'Manuel Satış';

export type OrderStatus = 'Hazırlanıyor' | 'Kargolandı' | 'Teslim Edildi' | 'İptal Edildi';

export type PaymentStatus = 'Ödendi' | 'Kapıda Ödeme' | 'Bekliyor' | 'İade Edildi';

export type ReturnStatus =
  | 'Talep Alındı'
  | 'İnceleniyor'
  | 'Onaylandı'
  | 'Tamamlandı'
  | 'Reddedildi';

export interface ProductVariant {
  id: string;
  size: string;
  color: string;
  stock: number;
  criticalThreshold: number;
  sku: string;
}

export interface ProductCostBreakdown {
  shippingCost: number;
  packagingCost: number;
  commissionCost: number;
  adCost: number;
  otherCost: number;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  category: string;
  imageUrl: string;
  purchasePrice: number;
  salePrice: number;
  costs: ProductCostBreakdown;
  variants: ProductVariant[];
  createdAt: string;
}

export interface OrderItem {
  productId: string;
  productName: string;
  variantId: string;
  size: string;
  color: string;
  quantity: number;
  unitPrice: number;
  unitPurchaseCost: number;
  unitExtraCosts: number;
}

export interface Order {
  id: string;
  orderNo: string;
  customerId: string;
  memberId?: string;
  customerName: string;
  customerPhone: string;
  channel: SalesChannel;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  items: OrderItem[];
  shippingFeeCharged: number;
  discountAmount: number;
  totalAmount: number;
  notes?: string;
  createdAt: string;
}

export interface ReturnRequest {
  id: string;
  returnNo: string;
  orderId: string;
  orderNo: string;
  customerId: string;
  customerName: string;
  productId: string;
  productName: string;
  variantId: string;
  variantLabel: string;
  quantity: number;
  reason: string;
  refundAmount: number;
  status: ReturnStatus;
  restocked: boolean;
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  instagramHandle?: string;
  city?: string;
  notes?: string;
  createdAt: string;
}

export interface MemberAccount {
  id: string;
  username: string;
  fullName: string;
  phone: string;
  city?: string;
  instagramHandle?: string;
  passwordHash: string;
  customerId: string;
  createdAt: string;
}

export interface AdminMemberInfo {
  id: string;
  username: string;
  fullName: string;
  phone: string;
  city?: string;
  instagramHandle?: string;
  customerId: string;
  createdAt: string;
}

export interface CancelledMemberInfo {
  id: string;
  username: string;
  fullName: string;
  phone: string;
  city?: string;
  instagramHandle?: string;
  customerId: string;
  registeredAt: string;
  cancelledAt: string;
  reason?: string;
}

export interface ButikosStoreData {
  products: Product[];
  orders: Order[];
  returns: ReturnRequest[];
  customers: Customer[];
  members: AdminMemberInfo[];
  cancelledMembers: CancelledMemberInfo[];
}

export interface PublicProductVariant {
  id: string;
  size: string;
  color: string;
  stock: number;
}

export interface PublicProduct {
  id: string;
  name: string;
  description: string;
  category: string;
  imageUrl: string;
  salePrice: number;
  variants: PublicProductVariant[];
}

export interface CustomerOrderSummary {
  id: string;
  orderNo: string;
  status: string;
  paymentStatus: string;
  channel: string;
  totalAmount: number;
  notes?: string;
  createdAt: string;
  items: Array<{
    productId: string;
    variantId: string;
    productName: string;
    size: string;
    color: string;
    quantity: number;
    unitPrice: number;
  }>;
}

export type UserRole = 'admin' | 'customer';

export interface AuthStatus {
  loading: boolean;
  authenticated: boolean;
  role?: UserRole;
  username?: string;
  fullName?: string;
  phone?: string;
  city?: string;
  instagramHandle?: string;
  setupRequired: boolean;
  envMissing: boolean;
}
