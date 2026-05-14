import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  IIntegrationProvider,
  NormalizedProduct,
  NormalizedOrder,
  NormalizedCustomer,
  SyncResult,
} from '../interfaces/integration-provider.interface';
import { MedusaProductDto } from './dto/medusa-product.dto';
import { MedusaOrderDto } from './dto/medusa-order.dto';
import { PrismaService } from '../../../prisma/prisma.service';

// =============================================================================
// MedusaAdapter — implements IIntegrationProvider for the Medusa platform.
//
// Medusa uses integer amounts (smallest unit, e.g. cents) — we divide by 100
// to get decimal values. This is the ONLY place this Medusa-specific knowledge
// lives; the rest of the codebase always works with decimal prices.
// =============================================================================
@Injectable()
export class MedusaAdapter implements IIntegrationProvider {
  readonly sourceName = 'medusa';
  private readonly logger = new Logger(MedusaAdapter.name);
  private readonly baseUrl: string;
  private readonly headers: Record<string, string>;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const medusa = config.get<any>('integrations.medusa');
    this.baseUrl = medusa.backendUrl;
    this.headers = {
      Authorization: `Bearer ${medusa.apiKey}`,
      'Content-Type': 'application/json',
    };
  }

  async fetchProducts(): Promise<NormalizedProduct[]> {
    const raw: MedusaProductDto[] = await this.medusaGet('/admin/products').then((r) => r.products);
    return raw.map((p) => this.normaliseProduct(p));
  }

  async fetchOrders(since?: Date): Promise<NormalizedOrder[]> {
    const sinceParam = since ? `?updated_at[gte]=${since.toISOString()}` : '';
    const raw: MedusaOrderDto[] = await this.medusaGet(`/admin/orders${sinceParam}`).then(
      (r) => r.orders,
    );
    return raw.map((o) => this.normaliseOrder(o));
  }

  async syncProductsToInternal(): Promise<SyncResult> {
    const products = await this.fetchProducts();
    const result = { created: 0, updated: 0, errors: 0 };

    for (const product of products) {
      try {
        const existing = await this.prisma.product.findFirst({
          where: { externalId: product.externalId, externalSource: 'medusa' },
        });

        let slug = product.slug;
        const slugConflict = await this.prisma.product.findFirst({
          where: { slug, id: { not: existing?.id ?? '' } },
        });
        if (slugConflict) slug = `${slug}-${product.externalId}`;

        const { variants, ...productData } = product;
        const upserted = await this.prisma.product.upsert({
          where: { slug: existing?.slug ?? slug },
          create: { ...productData, slug },
          update: { ...productData, slug },
        });

        for (const variant of variants) {
          if (!variant.sku) continue; // skip variants without SKU
          await this.prisma.variant.upsert({
            where: { sku: variant.sku },
            create: { ...variant, productId: upserted.id },
            update: { ...variant, productId: upserted.id },
          });
        }
        existing ? result.updated++ : result.created++;
      } catch (err) {
        this.logger.error(`Failed to sync Medusa product ${product.externalId}: ${(err as Error).message}`);
        result.errors++;
      }
    }

    return { source: this.sourceName, products: result, syncedAt: new Date().toISOString() };
  }

  async syncOrdersToInternal(since?: Date): Promise<SyncResult> {
    const orders = await this.fetchOrders(since);
    const result = { created: 0, updated: 0, errors: 0 };

    for (const order of orders) {
      try {
        await this.prisma.order.upsert({
          where: { orderNumber: order.orderNumber },
          create: {
            orderNumber: order.orderNumber,
            status: order.status as any,
            paymentStatus: order.paymentStatus as any,
            currency: order.currency,
            subtotal: order.subtotal,
            taxAmount: order.taxAmount,
            shippingAmount: order.shippingAmount,
            discountAmount: order.discountAmount,
            total: order.total,
            shippingAddress: order.shippingAddress,
            billingAddress: order.billingAddress,
            externalId: order.externalId,
            externalSource: 'medusa',
          },
          update: { status: order.status as any, paymentStatus: order.paymentStatus as any },
        });
        result.created++;
      } catch (err) {
        this.logger.error(`Failed to sync Medusa order ${order.orderNumber}: ${(err as Error).message}`);
        result.errors++;
      }
    }

    return { source: this.sourceName, orders: result, syncedAt: new Date().toISOString() };
  }

  // ─── Customers ────────────────────────────────────────────────────────────

  async fetchCustomers(): Promise<NormalizedCustomer[]> {
    const raw: any[] = await this.medusaGet('/admin/customers').then((r) => r.customers);
    return raw.map((c) => this.normaliseCustomer(c));
  }

  async syncCustomersToInternal(): Promise<SyncResult> {
    const customers = await this.fetchCustomers();
    const result = { created: 0, updated: 0, errors: 0 };

    for (const customer of customers) {
      try {
        const existing = await this.prisma.customer.findFirst({
          where: { externalId: customer.externalId, externalSource: 'medusa' },
        });
        await this.prisma.customer.upsert({
          where: { email: customer.email },
          create: {
            email: customer.email,
            firstName: customer.firstName,
            lastName: customer.lastName,
            phone: customer.phone,
            externalId: customer.externalId,
            externalSource: 'medusa',
          },
          update: {
            firstName: customer.firstName,
            lastName: customer.lastName,
            phone: customer.phone,
          },
        });
        existing ? result.updated++ : result.created++;
      } catch (err) {
        this.logger.error(`Failed to sync Medusa customer ${customer.email}: ${(err as Error).message}`);
        result.errors++;
      }
    }

    return { source: this.sourceName, customers: result, syncedAt: new Date().toISOString() };
  }

  // ─── Normalisation (Medusa → Internal) ───────────────────────────────────

  private normaliseProduct(p: MedusaProductDto): NormalizedProduct {
    const statusMap: Record<string, NormalizedProduct['status']> = {
      published: 'ACTIVE',
      draft: 'DRAFT',
      rejected: 'ARCHIVED',
      proposed: 'DRAFT',
    };
    return {
      title: p.title,
      description: p.description,
      slug: p.handle,
      tags: p.tags?.map((t) => t.value) ?? [],
      status: statusMap[p.status] ?? 'DRAFT',
      externalId: p.id,
      externalSource: 'medusa',
      variants: p.variants.map((v) => {
        const price = v.prices?.find((pr) => pr.currency_code === 'usd')?.amount ?? 0;
        return {
          title: v.title,
          sku: v.sku ?? `MEDUSA-${v.id}`,
          barcode: v.barcode ?? undefined,
          price: price / 100, // Medusa amounts are in cents
          weight: v.weight ? v.weight / 1000 : undefined,
          externalId: v.id,
          externalSource: 'medusa',
        };
      }),
    };
  }

  private normaliseOrder(o: MedusaOrderDto): NormalizedOrder {
    const paymentStatusMap: Record<string, NormalizedOrder['paymentStatus']> = {
      captured: 'PAID',
      awaiting: 'PENDING',
      refunded: 'REFUNDED',
      partially_refunded: 'PARTIALLY_PAID',
      canceled: 'FAILED',
    };
    const orderStatusMap: Record<string, NormalizedOrder['status']> = {
      pending: 'PENDING',
      processing: 'PROCESSING',
      shipped: 'SHIPPED',
      completed: 'DELIVERED',
      canceled: 'CANCELLED',
      archived: 'DELIVERED',
    };
    return {
      orderNumber: `MEDUSA-${o.display_id}`,
      currency: o.currency_code,
      subtotal: o.subtotal / 100,
      taxAmount: o.tax_total / 100,
      shippingAmount: o.shipping_total / 100,
      discountAmount: o.discount_total / 100,
      total: o.total / 100,
      status: orderStatusMap[o.fulfillment_status] ?? 'PENDING',
      paymentStatus: paymentStatusMap[o.payment_status] ?? 'PENDING',
      shippingAddress: o.shipping_address,
      billingAddress: o.billing_address,
      externalId: o.id,
      externalSource: 'medusa',
      customer: o.customer
        ? {
            email: o.customer.email,
            firstName: o.customer.first_name,
            lastName: o.customer.last_name,
            phone: o.customer.phone ?? undefined,
            externalId: o.customer.id,
            externalSource: 'medusa',
          }
        : undefined,
      items: o.items.map((item) => ({
        externalVariantId: item.variant_id,
        title: item.title,
        sku: item.variant?.sku ?? '',
        quantity: item.quantity,
        unitPrice: item.unit_price / 100,
        totalPrice: (item.unit_price * item.quantity) / 100,
      })),
    };
  }

  private normaliseCustomer(c: any): NormalizedCustomer {
    return {
      email: c.email,
      firstName: c.first_name ?? '',
      lastName: c.last_name ?? '',
      phone: c.phone ?? undefined,
      externalId: c.id,
      externalSource: 'medusa',
    };
  }

  private async medusaGet(path: string): Promise<any> {
    const url = `${this.baseUrl}${path}`;
    const response = await fetch(url, { headers: this.headers });
    if (!response.ok) {
      throw new Error(`Medusa API error: ${response.status} ${response.statusText}`);
    }
    return response.json();
  }
}
