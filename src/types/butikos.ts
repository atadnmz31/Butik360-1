export type NavSection =
  | 'dashboard'
  | 'products'
  | 'orders'
  | 'messages'
  | 'profitability'
  | 'returns'
  | 'customers'
  | 'subscription';

export type SubscriptionPlanId = 'standart' | 'pro' | 'premium';
export type SubscriptionStatus = 'trial' | 'active' | 'expired';

export interface UpgradeRequest {
  requestedPlan: SubscriptionPlanId;
  note?: string;
  requestedAt: string;
}

export interface MemberSubscription {
  plan: SubscriptionPlanId;
  status: SubscriptionStatus;
  startedAt: string;
  trialEndsAt?: string;
  periodEndsAt?: string;
  adminNote?: string;
  updatedAt: string;
  pendingUpgradeRequest?: UpgradeRequest;
}

export interface SubscriptionUsageSummary {
  productCount: number;
  monthlyOrderCount: number;
  customerCount: number;
}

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

export type MessageChannel = 'WhatsApp' | 'Instagram';
export type MessageDirection = 'incoming' | 'outgoing';
export type ConversationStatus = 'Açık' | 'Siparişe Dönüştü' | 'Arşivlendi';
export type MessageDeliveryStatus = 'saved' | 'sent_api' | 'manual_bridge' | 'failed';

export interface InboxMessageItem {
  id: string;
  direction: MessageDirection;
  text: string;
  deliveryStatus?: MessageDeliveryStatus;
  deliveryError?: string;
  createdAt: string;
}

export interface TenantChannelStatus {
  whatsappConfigured: boolean;
  whatsappPhoneNumberId?: string;
  instagramConfigured: boolean;
  instagramAccountId?: string;
}

export interface ConversationThread {
  id: string;
  channel: MessageChannel;
  senderName: string;
  senderContact: string;
  unreadCount: number;
  status: ConversationStatus;
  linkedOrderNo?: string;
  lastMessageAt: string;
  messages: InboxMessageItem[];
}

export type AccountStatus = 'active' | 'frozen';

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
  businessName?: string;
  fullName: string;
  phone: string;
  city?: string;
  instagramHandle?: string;
  passwordHash: string;
  accountStatus?: AccountStatus;
  frozenAt?: string;
  frozenReason?: string;
  subscription?: MemberSubscription;
  createdAt: string;
}

export interface AdminMemberInfo {
  id: string;
  username: string;
  businessName?: string;
  fullName: string;
  phone: string;
  city?: string;
  instagramHandle?: string;
  accountStatus?: AccountStatus;
  frozenAt?: string;
  frozenReason?: string;
  subscription?: MemberSubscription;
  effectiveSubscriptionStatus?: SubscriptionStatus;
  remainingDays?: number | null;
  createdAt: string;
}

export interface AdminMemberWithUsage extends AdminMemberInfo {
  usage: {
    productCount: number;
    orderCount: number;
    monthlyOrderCount?: number;
    customerCount: number;
    returnCount: number;
    messageCount?: number;
  };
}

export interface CancelledMemberInfo {
  id: string;
  username: string;
  businessName?: string;
  fullName: string;
  phone: string;
  city?: string;
  instagramHandle?: string;
  registeredAt: string;
  cancelledAt: string;
  reason?: string;
}

export interface PlatformAdminData {
  members: AdminMemberWithUsage[];
  cancelledMembers: CancelledMemberInfo[];
  storageInfo?: {
    mode: 'cloud-kv' | 'persistent-disk' | 'memory-only';
    locationLabel: string;
  };
}

export interface PlatformBackupPayload {
  version: 1;
  exportedAt: string;
  members: MemberAccount[];
  cancelledMembers: CancelledMemberInfo[];
  tenants: Record<string, ButikosStoreData>;
}

export interface ButikosStoreData {
  products: Product[];
  orders: Order[];
  returns: ReturnRequest[];
  customers: Customer[];
  messages: ConversationThread[];
}

export type UserRole = 'admin' | 'customer';

export interface AuthStatus {
  loading: boolean;
  authenticated: boolean;
  role?: UserRole;
  username?: string;
  businessName?: string;
  fullName?: string;
  phone?: string;
  city?: string;
  instagramHandle?: string;
  subscription?: MemberSubscription;
  setupRequired: boolean;
  envMissing: boolean;
}
