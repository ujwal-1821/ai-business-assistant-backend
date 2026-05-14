import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AnalyticsQueryDto } from './dto/analytics-query.dto';
import { SalesSummary, TopProduct, RevenueByDay, CustomerStats } from './interfaces/analytics.interface';

// Architecture Decision:
//   This service is the SINGLE source of truth for business metrics.
//   It queries raw transactional tables (orders, customers, inventory)
//   and computes aggregated metrics. The AI module READS from the pre-
//   computed analytics snapshots — it does not perform aggregations.
//
//   The computeAndStoreSnapshot() method should be called on a schedule
//   (e.g. nightly via a BullMQ cron job) to persist daily summaries.
@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSalesSummary(query: AnalyticsQueryDto): Promise<SalesSummary> {
    const where = this.buildOrderWhere(query);
    const result = await this.prisma.order.aggregate({
      where: { ...where, status: { notIn: ['CANCELLED', 'REFUNDED'] } },
      _sum: { total: true },
      _count: { id: true },
      _avg: { total: true },
    });
    return {
      totalRevenue: Number(result._sum.total ?? 0),
      totalOrders: result._count.id,
      averageOrderValue: Number(result._avg.total ?? 0),
      currency: 'USD',
      period: {
        from: query.from ?? 'all time',
        to: query.to ?? new Date().toISOString(),
      },
    };
  }

  async getRevenueByDay(query: AnalyticsQueryDto): Promise<RevenueByDay[]> {
    const where = this.buildOrderWhere(query);
    const orders = await this.prisma.order.findMany({
      where: { ...where, status: { notIn: ['CANCELLED', 'REFUNDED'] } },
      select: { placedAt: true, total: true },
      orderBy: { placedAt: 'asc' },
    });

    const dayMap = new Map<string, { revenue: number; orderCount: number }>();
    for (const order of orders) {
      const day = order.placedAt.toISOString().split('T')[0];
      const existing = dayMap.get(day) ?? { revenue: 0, orderCount: 0 };
      dayMap.set(day, {
        revenue: existing.revenue + Number(order.total),
        orderCount: existing.orderCount + 1,
      });
    }

    return Array.from(dayMap.entries()).map(([date, data]) => ({ date, ...data }));
  }

  async getTopProducts(query: AnalyticsQueryDto, limit = 10): Promise<TopProduct[]> {
    const where = this.buildOrderWhere(query);
    const results = await this.prisma.orderItem.groupBy({
      by: ['variantId'],
      where: { order: { ...where, status: { notIn: ['CANCELLED', 'REFUNDED'] } } },
      _sum: { quantity: true, totalPrice: true },
      orderBy: { _sum: { totalPrice: 'desc' } },
      take: limit,
    });

    const variantIds = results.map((r) => r.variantId);
    const variants = await this.prisma.variant.findMany({
      where: { id: { in: variantIds } },
      include: { product: { select: { title: true } } },
    });
    const variantMap = new Map(variants.map((v) => [v.id, v]));

    return results.map((r) => {
      const v = variantMap.get(r.variantId);
      return {
        productId: v?.productId ?? '',
        productTitle: v?.product?.title ?? '',
        variantSku: v?.sku ?? '',
        totalQuantitySold: r._sum.quantity ?? 0,
        totalRevenue: Number(r._sum.totalPrice ?? 0),
      };
    });
  }

  async getCustomerStats(query: AnalyticsQueryDto): Promise<CustomerStats> {
    const dateWhere = this.buildDateWhere(query, 'createdAt');
    const [total, newCustomers] = await this.prisma.$transaction([
      this.prisma.customer.count({ where: { deletedAt: null } }),
      this.prisma.customer.count({ where: { deletedAt: null, ...dateWhere } }),
    ]);
    const ltv = await this.prisma.customer.aggregate({
      _avg: { totalSpent: true },
    });
    return {
      totalCustomers: total,
      newCustomers,
      returningCustomers: total - newCustomers,
      averageLifetimeValue: Number(ltv._avg.totalSpent ?? 0),
    };
  }

  // Persists pre-computed daily snapshot — called by cron job
  async computeAndStoreSnapshot(date: Date = new Date()) {
    const dateStr = date.toISOString().split('T')[0];
    const from = `${dateStr}T00:00:00.000Z`;
    const to = `${dateStr}T23:59:59.999Z`;

    const summary = await this.getSalesSummary({ from, to });

    const upsert = (metricType: string, metricKey: string, value: number) =>
      this.prisma.analytics.upsert({
        where: {
          date_metricType_metricKey_dimensionKey_dimensionValue: {
            date: new Date(dateStr),
            metricType,
            metricKey,
            dimensionKey: null as any,
            dimensionValue: null as any,
          },
        },
        create: { date: new Date(dateStr), metricType, metricKey, value },
        update: { value },
      });

    await Promise.all([
      upsert('sales', 'total_revenue', summary.totalRevenue),
      upsert('orders', 'order_count', summary.totalOrders),
      upsert('orders', 'avg_order_value', summary.averageOrderValue),
    ]);

    return { snapshotDate: dateStr, ...summary };
  }

  // ─── private helpers ─────────────────────────────────────────────────────

  private buildOrderWhere(query: AnalyticsQueryDto) {
    const where: any = {};
    if (query.from || query.to) {
      where.placedAt = {};
      if (query.from) where.placedAt.gte = new Date(query.from);
      if (query.to) where.placedAt.lte = new Date(query.to);
    }
    return where;
  }

  private buildDateWhere(query: AnalyticsQueryDto, field: string) {
    if (!query.from && !query.to) return {};
    const where: any = { [field]: {} };
    if (query.from) where[field].gte = new Date(query.from);
    if (query.to) where[field].lte = new Date(query.to);
    return where;
  }
}
