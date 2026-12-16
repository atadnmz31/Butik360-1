import {
  Customer,
  Order,
  Product,
  ReturnRequest,
  SalesChannel,
  TimePeriod,
} from '../types/butikos';

export function getPeriodBounds(period: TimePeriod, now = new Date()): { start: Date; end: Date } {
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);

  if (period === 'daily') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    return { start, end };
  }

  if (period === 'weekly') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
    return { start, end };
  }

  // monthly = last 30 days inclusive
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0);
  return { start, end };
}

export function isWithinPeriod(isoDate: string, period: TimePeriod, now = new Date()): boolean {
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return false;
  const { start, end } = getPeriodBounds(period, now);
  return ts >= start.getTime() && ts <= end.getTime();
}

export function getProductUnitExtraCosts(product: Product): number {
  const c = product.costs;
  return (
    (c.shippingCost || 0) +
    (c.packagingCost || 0) +
    (c.commissionCost || 0) +
    (c.adCost || 0) +
    (c.otherCost || 0)
  );
}

export function getProductUnitTotalCost(product: Product): number {
  return (product.purchasePrice || 0) + getProductUnitExtraCosts(product);
}

export function getProductUnitNetProfit(product: Product): number {
  return (product.salePrice || 0) - getProductUnitTotalCost(product);
}

export function getProductProfitMargin(product: Product): number {
  if (!product.salePrice || product.salePrice <= 0) return 0;
  return (getProductUnitNetProfit(product) / product.salePrice) * 100;
}

export function calculateOrderFinancials(order: Order) {
  if (order.status === 'İptal Edildi') {
    return {
      revenue: 0,
      purchaseCost: 0,
      extraCost: 0,
      totalExpense: 0,
      netProfit: 0,
      units: 0,
    };
  }

  const revenue = order.totalAmount;
  let purchaseCost = 0;
  let extraCost = 0;
  let units = 0;

  for (const item of order.items) {
    purchaseCost += item.unitPurchaseCost * item.quantity;
    extraCost += item.unitExtraCosts * item.quantity;
    units += item.quantity;
  }

  const totalExpense = purchaseCost + extraCost;
  const netProfit = revenue - totalExpense;

  return { revenue, purchaseCost, extraCost, totalExpense, netProfit, units };
}

export interface DashboardMetrics {
  dailyTotalSales: number;
  weeklyTotalSales: number;
  monthlyTotalSales: number;
  periodRevenue: number;
  periodOrdersCount: number;
  periodNetProfit: number;
  periodTotalExpenses: number;
  periodUnitsSold: number;
  periodRefunds: number;
  periodMarginPercent: number;
  channelBreakdown: Array<{
    channel: SalesChannel;
    revenue: number;
    orders: number;
    share: number;
  }>;
  topProducts: Array<{
    productId: string;
    name: string;
    category: string;
    imageUrl: string;
    unitsSold: number;
    revenue: number;
    netProfit: number;
  }>;
  chartSeries: Array<{
    label: string;
    revenue: number;
    expense: number;
    netProfit: number;
    orders: number;
  }>;
  lowStockAlerts: Array<{
    productId: string;
    productName: string;
    imageUrl: string;
    variantId: string;
    size: string;
    color: string;
    sku: string;
    stock: number;
    criticalThreshold: number;
  }>;
}

export function computeDashboardMetrics(
  products: Product[],
  orders: Order[],
  returns: ReturnRequest[],
  period: TimePeriod
): DashboardMetrics {
  const now = new Date();
  const validOrders = orders.filter((o) => o.status !== 'İptal Edildi');

  const dailyTotalSales = validOrders
    .filter((o) => isWithinPeriod(o.createdAt, 'daily', now))
    .reduce((acc, o) => acc + o.totalAmount, 0);

  const weeklyTotalSales = validOrders
    .filter((o) => isWithinPeriod(o.createdAt, 'weekly', now))
    .reduce((acc, o) => acc + o.totalAmount, 0);

  const monthlyTotalSales = validOrders
    .filter((o) => isWithinPeriod(o.createdAt, 'monthly', now))
    .reduce((acc, o) => acc + o.totalAmount, 0);

  const periodOrders = validOrders.filter((o) => isWithinPeriod(o.createdAt, period, now));
  const periodApprovedReturns = returns.filter(
    (r) =>
      (r.status === 'Onaylandı' || r.status === 'Tamamlandı') &&
      isWithinPeriod(r.createdAt, period, now)
  );

  let periodRevenue = 0;
  let periodTotalExpenses = 0;
  let periodUnitsSold = 0;

  for (const order of periodOrders) {
    const fin = calculateOrderFinancials(order);
    periodRevenue += fin.revenue;
    periodTotalExpenses += fin.totalExpense;
    periodUnitsSold += fin.units;
  }

  const periodRefunds = periodApprovedReturns.reduce((acc, r) => acc + r.refundAmount, 0);
  const periodNetProfit = periodRevenue - periodTotalExpenses - periodRefunds;
  const periodMarginPercent = periodRevenue > 0 ? (periodNetProfit / periodRevenue) * 100 : 0;

  // Channel breakdown
  const channels: SalesChannel[] = ['Instagram', 'WhatsApp', 'Web Sitesi', 'Manuel Satış'];
  const channelMap = new Map<SalesChannel, { revenue: number; orders: number }>();
  channels.forEach((c) => channelMap.set(c, { revenue: 0, orders: 0 }));

  for (const order of periodOrders) {
    const cur = channelMap.get(order.channel) ?? { revenue: 0, orders: 0 };
    cur.revenue += order.totalAmount;
    cur.orders += 1;
    channelMap.set(order.channel, cur);
  }

  const channelBreakdown = channels.map((channel) => {
    const entry = channelMap.get(channel)!;
    return {
      channel,
      revenue: entry.revenue,
      orders: entry.orders,
      share: periodRevenue > 0 ? (entry.revenue / periodRevenue) * 100 : 0,
    };
  });

  // Top products in period
  const productSalesMap = new Map<
    string,
    { unitsSold: number; revenue: number; netProfit: number }
  >();

  for (const order of periodOrders) {
    const orderNetScale =
      order.items.reduce((s, it) => s + it.unitPrice * it.quantity, 0) > 0
        ? (order.totalAmount /
            order.items.reduce((s, it) => s + it.unitPrice * it.quantity, 0))
        : 1;

    for (const item of order.items) {
      const prev = productSalesMap.get(item.productId) ?? {
        unitsSold: 0,
        revenue: 0,
        netProfit: 0,
      };
      const lineRev = item.unitPrice * item.quantity * orderNetScale;
      const lineCost = (item.unitPurchaseCost + item.unitExtraCosts) * item.quantity;
      prev.unitsSold += item.quantity;
      prev.revenue += lineRev;
      prev.netProfit += lineRev - lineCost;
      productSalesMap.set(item.productId, prev);
    }
  }

  const topProducts = products
    .map((p) => {
      const stats = productSalesMap.get(p.id) ?? { unitsSold: 0, revenue: 0, netProfit: 0 };
      return {
        productId: p.id,
        name: p.name,
        category: p.category,
        imageUrl: p.imageUrl,
        unitsSold: stats.unitsSold,
        revenue: stats.revenue,
        netProfit: stats.netProfit,
      };
    })
    .filter((x) => x.unitsSold > 0)
    .sort((a, b) => b.unitsSold - a.unitsSold || b.revenue - a.revenue)
    .slice(0, 5);

  // Chart Series
  const chartSeries = buildChartSeries(periodOrders, periodApprovedReturns, period, now);

  // Low stock alerts across all products
  const lowStockAlerts = products
    .flatMap((p) =>
      p.variants
        .filter((v) => v.stock <= v.criticalThreshold)
        .map((v) => ({
          productId: p.id,
          productName: p.name,
          imageUrl: p.imageUrl,
          variantId: v.id,
          size: v.size,
          color: v.color,
          sku: v.sku,
          stock: v.stock,
          criticalThreshold: v.criticalThreshold,
        }))
    )
    .sort((a, b) => a.stock - b.stock);

  return {
    dailyTotalSales,
    weeklyTotalSales,
    monthlyTotalSales,
    periodRevenue,
    periodOrdersCount: periodOrders.length,
    periodNetProfit,
    periodTotalExpenses,
    periodUnitsSold,
    periodRefunds,
    periodMarginPercent,
    channelBreakdown,
    topProducts,
    chartSeries,
    lowStockAlerts,
  };
}

function buildChartSeries(
  periodOrders: Order[],
  periodReturns: ReturnRequest[],
  period: TimePeriod,
  now: Date
) {
  if (period === 'daily') {
    const slots = [
      { label: '00-04', startHour: 0, endHour: 4 },
      { label: '04-08', startHour: 4, endHour: 8 },
      { label: '08-12', startHour: 8, endHour: 12 },
      { label: '12-16', startHour: 12, endHour: 16 },
      { label: '16-20', startHour: 16, endHour: 20 },
      { label: '20-24', startHour: 20, endHour: 24 },
    ];

    return slots.map((slot) => {
      const slotOrders = periodOrders.filter((o) => {
        const h = new Date(o.createdAt).getHours();
        return h >= slot.startHour && h < slot.endHour;
      });
      const slotReturns = periodReturns.filter((r) => {
        const h = new Date(r.createdAt).getHours();
        return h >= slot.startHour && h < slot.endHour;
      });

      const revenue = slotOrders.reduce((s, o) => s + o.totalAmount, 0);
      const expense = slotOrders.reduce(
        (s, o) => s + calculateOrderFinancials(o).totalExpense,
        0
      );
      const refunds = slotReturns.reduce((s, r) => s + r.refundAmount, 0);
      return {
        label: slot.label,
        revenue,
        expense: expense + refunds,
        netProfit: revenue - expense - refunds,
        orders: slotOrders.length,
      };
    });
  }

  if (period === 'weekly') {
    const days: Array<{ label: string; key: string }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const label = new Intl.DateTimeFormat('tr-TR', {
        day: '2-digit',
        month: 'short',
      }).format(d);
      days.push({ label, key });
    }

    return days.map(({ label, key }) => {
      const dayOrders = periodOrders.filter((o) => {
        const d = new Date(o.createdAt);
        return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` === key;
      });
      const dayReturns = periodReturns.filter((r) => {
        const d = new Date(r.createdAt);
        return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` === key;
      });
      const revenue = dayOrders.reduce((s, o) => s + o.totalAmount, 0);
      const expense = dayOrders.reduce(
        (s, o) => s + calculateOrderFinancials(o).totalExpense,
        0
      );
      const refunds = dayReturns.reduce((s, r) => s + r.refundAmount, 0);
      return {
        label,
        revenue,
        expense: expense + refunds,
        netProfit: revenue - expense - refunds,
        orders: dayOrders.length,
      };
    });
  }

  // monthly: 10 buckets of 3 days each covering last 30 days
  const buckets: Array<{ label: string; startTs: number; endTs: number }> = [];
  for (let b = 9; b >= 0; b--) {
    const startOffset = b * 3 + 2;
    const endOffset = b * 3;
    const startDate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - startOffset,
      0,
      0,
      0,
      0
    );
    const endDate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - endOffset,
      23,
      59,
      59,
      999
    );
    const label = new Intl.DateTimeFormat('tr-TR', {
      day: '2-digit',
      month: 'short',
    }).format(endDate);
    buckets.push({ label, startTs: startDate.getTime(), endTs: endDate.getTime() });
  }

  return buckets.map((b) => {
    const bOrders = periodOrders.filter((o) => {
      const t = new Date(o.createdAt).getTime();
      return t >= b.startTs && t <= b.endTs;
    });
    const bReturns = periodReturns.filter((r) => {
      const t = new Date(r.createdAt).getTime();
      return t >= b.startTs && t <= b.endTs;
    });
    const revenue = bOrders.reduce((s, o) => s + o.totalAmount, 0);
    const expense = bOrders.reduce(
      (s, o) => s + calculateOrderFinancials(o).totalExpense,
      0
    );
    const refunds = bReturns.reduce((s, r) => s + r.refundAmount, 0);
    return {
      label: b.label,
      revenue,
      expense: expense + refunds,
      netProfit: revenue - expense - refunds,
      orders: bOrders.length,
    };
  });
}

export interface CustomerSummary {
  customer: Customer;
  orders: Order[];
  returns: ReturnRequest[];
  validOrderCount: number;
  totalSpent: number;
  averageOrderValue: number;
  lastOrderDate: string | null;
}

export function buildCustomerSummaries(
  customers: Customer[],
  orders: Order[],
  returns: ReturnRequest[]
): CustomerSummary[] {
  return customers.map((customer) => {
    const custOrders = orders
      .filter((o) => o.customerId === customer.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const validOrders = custOrders.filter((o) => o.status !== 'İptal Edildi');
    const custReturns = returns.filter((r) => r.customerId === customer.id);
    const approvedRefunds = custReturns
      .filter((r) => r.status === 'Onaylandı' || r.status === 'Tamamlandı')
      .reduce((sum, r) => sum + r.refundAmount, 0);

    const grossSpent = validOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    const totalSpent = Math.max(0, grossSpent - approvedRefunds);
    const averageOrderValue = validOrders.length > 0 ? totalSpent / validOrders.length : 0;

    return {
      customer,
      orders: custOrders,
      returns: custReturns,
      validOrderCount: validOrders.length,
      totalSpent,
      averageOrderValue,
      lastOrderDate: custOrders[0]?.createdAt ?? null,
    };
  });
}
