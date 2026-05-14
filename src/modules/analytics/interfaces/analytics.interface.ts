// Interfaces for the pre-computed analytics data structure.
// Analytics module calculates these; AI module reads them.

export interface SalesSummary {
  totalRevenue: number;
  totalOrders: number;
  averageOrderValue: number;
  currency: string;
  period: { from: string; to: string };
}

export interface TopProduct {
  productId: string;
  productTitle: string;
  variantSku: string;
  totalQuantitySold: number;
  totalRevenue: number;
}

export interface RevenueByDay {
  date: string;
  revenue: number;
  orderCount: number;
}

export interface CustomerStats {
  totalCustomers: number;
  newCustomers: number;
  returningCustomers: number;
  averageLifetimeValue: number;
}
