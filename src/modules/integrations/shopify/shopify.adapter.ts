import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  IIntegrationProvider,
  NormalizedProduct,
  NormalizedOrder,
  NormalizedCustomer,
  SyncResult,
} from '../interfaces/integration-provider.interface';
import { ShopifyProductDto } from './dto/shopify-product.dto';
import { ShopifyOrderDto } from './dto/shopify-order.dto';
import { PrismaService } from '../../../prisma/prisma.service';

// =============================================================================
// ShopifyAdapter — implements IIntegrationProvider for the Shopify platform.
//
// Architecture Decision:
//   This adapter is the ONLY place where Shopify-specific API knowledge lives.
//   The normalise*() methods translate Shopify's schema into the internal
//   NormalizedProduct / NormalizedOrder shapes, which are then persisted by
//   the shared upsert logic in syncProductsToInternal() / syncOrdersToInternal().
//
//   If you switch to Medusa, you replace this adapter with MedusaAdapter —
//   no changes required anywhere else.
// =============================================================================
@Injectable()
export class ShopifyAdapter implements IIntegrationProvider {
  readonly sourceName = 'shopify';
  private readonly logger = new Logger(ShopifyAdapter.name);
  private readonly baseUrl: string;
  private readonly headers: Record<string, string>;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const shopify = config.get<any>('integrations.shopify');
    this.baseUrl = `https://${shopify.storeDomain}/admin/api/${shopify.apiVersion}`;
    this.headers = {
      'X-Shopify-Access-Token': shopify.apiSecret,
      'Content-Type': 'application/json',
    };
  }

  // ─── Fetch from Shopify API ───────────────────────────────────────────────

  async fetchProducts(): Promise<NormalizedProduct[]> {
    const raw: ShopifyProductDto[] = await this.shopifyGet('/products.json?limit=250').then(
      (r) => r.products,
    );
    return raw.map((p) => this.normaliseProduct(p));
  }

  async fetchOrders(since?: Date): Promise<NormalizedOrder[]> {
    const sinceParam = since ? `&updated_at_min=${since.toISOString()}` : '';
    const raw: ShopifyOrderDto[] = await this.shopifyGet(
      `/orders.json?status=any&limit=250${sinceParam}`,
    ).then((r) => r.orders);
    return raw.map((o) => this.normaliseOrder(o));
  }

  // ─── Sync to internal DB ──────────────────────────────────────────────────

  async syncProductsToInternal(): Promise<SyncResult> {
    const products = await this.fetchProducts();
    const result = { created: 0, updated: 0, errors: 0 };

    for (const product of products) {
      try {
        await this.upsertProduct(product);
        const existing = await this.prisma.product.findFirst({
          where: { externalId: product.externalId, externalSource: 'shopify' },
        });
        existing ? result.updated++ : result.created++;
      } catch (err) {
        this.logger.error(`Failed to sync product ${product.externalId}: ${(err as Error).message}`);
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
        await this.upsertOrder(order);
        result.created++;
      } catch (err) {
        this.logger.error(`Failed to sync order ${order.orderNumber}: ${(err as Error).message}`);
        result.errors++;
      }
    }

    return { source: this.sourceName, orders: result, syncedAt: new Date().toISOString() };
  }

  // ─── Customers ────────────────────────────────────────────────────────────

  async fetchCustomers(): Promise<NormalizedCustomer[]> {
    const raw: any[] = await this.shopifyGet('/customers.json?limit=250').then(
      (r) => r.customers,
    );
    return raw.map((c) => this.normaliseCustomer(c));
  }

  async syncCustomersToInternal(): Promise<SyncResult> {
    const customers = await this.fetchCustomers();
    const result = { created: 0, updated: 0, errors: 0 };

    for (const customer of customers) {
      try {
        const existing = await this.prisma.customer.findFirst({
          where: { externalId: customer.externalId, externalSource: 'shopify' },
        });
        await this.prisma.customer.upsert({
          where: { email: customer.email },
          create: {
            email: customer.email,
            firstName: customer.firstName,
            lastName: customer.lastName,
            phone: customer.phone,
            externalId: customer.externalId,
            externalSource: 'shopify',
          },
          update: {
            firstName: customer.firstName,
            lastName: customer.lastName,
            phone: customer.phone,
          },
        });
        existing ? result.updated++ : result.created++;
      } catch (err) {
        this.logger.error(`Failed to sync customer ${customer.email}: ${(err as Error).message}`);
        result.errors++;
      }
    }

    return { source: this.sourceName, customers: result, syncedAt: new Date().toISOString() };
  }

  private normaliseProduct(p: ShopifyProductDto): NormalizedProduct {
    const statusMap: Record<string, NormalizedProduct['status']> = {
      active: 'ACTIVE',
      draft: 'DRAFT',
      archived: 'ARCHIVED',
    };
    return {
      title: p.title,
      description: p.body_html ?? undefined,
      slug: p.handle,
      tags: p.tags ? p.tags.split(',').map((t) => t.trim()) : [],
      status: statusMap[p.status] ?? 'DRAFT',
      externalId: String(p.id),
      externalSource: 'shopify',
      variants: p.variants.map((v) => ({
        title: v.title,
        sku: v.sku,
        barcode: v.barcode ?? undefined,
        price: parseFloat(v.price),
        comparePrice: v.compare_at_price ? parseFloat(v.compare_at_price) : undefined,
        weight: v.grams ? v.grams / 1000 : undefined, // grams → kg
        options: this.buildOptions(v),
        externalId: String(v.id),
        externalSource: 'shopify',
      })),
    };
  }

  private normaliseOrder(o: ShopifyOrderDto): NormalizedOrder {
    const orderStatusMap: Record<string, NormalizedOrder['status']> = {
      null: 'PENDING',
      fulfilled: 'DELIVERED',
      partial: 'PROCESSING',
    };
    const paymentStatusMap: Record<string, NormalizedOrder['paymentStatus']> = {
      paid: 'PAID',
      pending: 'PENDING',
      refunded: 'REFUNDED',
      partially_paid: 'PARTIALLY_PAID',
      voided: 'FAILED',
    };
    return {
      orderNumber: o.name,
      currency: o.currency,
      subtotal: parseFloat(o.subtotal_price),
      taxAmount: parseFloat(o.total_tax),
      shippingAmount: parseFloat(o.total_shipping_price_set?.shop_money.amount ?? '0'),
      discountAmount: parseFloat(o.total_discounts),
      total: parseFloat(o.total_price),
      status: orderStatusMap[o.fulfillment_status ?? 'null'] ?? 'PENDING',
      paymentStatus: paymentStatusMap[o.financial_status] ?? 'PENDING',
      shippingAddress: o.shipping_address,
      billingAddress: o.billing_address,
      externalId: String(o.id),
      externalSource: 'shopify',
      customer: o.customer
        ? {
            email: o.customer.email,
            firstName: o.customer.first_name,
            lastName: o.customer.last_name,
            phone: o.customer.phone ?? undefined,
            externalId: String(o.customer.id),
            externalSource: 'shopify',
          }
        : undefined,
      items: o.line_items.map((item) => ({
        externalVariantId: String(item.variant_id),
        title: item.title,
        sku: item.sku,
        quantity: item.quantity,
        unitPrice: parseFloat(item.price),
        totalPrice: parseFloat(item.price) * item.quantity,
      })),
    };
  }

  // ─── DB upsert helpers ────────────────────────────────────────────────────

  private async upsertProduct(product: NormalizedProduct) {
    const { variants, ...productData } = product;

    const existing = await this.prisma.product.findFirst({
      where: { externalId: product.externalId, externalSource: 'shopify' },
    });

    // Ensure slug uniqueness by appending external ID if needed
    let slug = productData.slug;
    const slugConflict = await this.prisma.product.findFirst({
      where: { slug, id: { not: existing?.id ?? '' } },
    });
    if (slugConflict) slug = `${slug}-${product.externalId}`;

    const upserted = await this.prisma.product.upsert({
      where: { slug: existing?.slug ?? slug },
      create: { ...productData, slug },
      update: { ...productData, slug },
    });

    for (const variant of variants) {
      await this.prisma.variant.upsert({
        where: { sku: variant.sku },
        create: { ...variant, productId: upserted.id },
        update: { ...variant, productId: upserted.id },
      });
    }
  }

  private async upsertOrder(order: NormalizedOrder) {
    let customerId: string | null = null;
    if (order.customer) {
      const customer = await this.prisma.customer.upsert({
        where: { email: order.customer.email },
        create: {
          email: order.customer.email,
          firstName: order.customer.firstName,
          lastName: order.customer.lastName,
          phone: order.customer.phone,
          externalId: order.customer.externalId,
          externalSource: 'shopify',
        },
        update: {
          firstName: order.customer.firstName,
          lastName: order.customer.lastName,
        },
      });
      customerId = customer.id;
    }

    // Map external variant IDs to internal IDs
    const variantItems = await Promise.all(
      order.items.map(async (item) => {
        const variant = await this.prisma.variant.findFirst({
          where: { externalId: item.externalVariantId, externalSource: 'shopify' },
        });
        return variant ? { ...item, internalVariantId: variant.id } : null;
      }),
    );
    const validItems = variantItems.filter(Boolean) as any[];

    await this.prisma.order.upsert({
      where: { orderNumber: order.orderNumber },
      create: {
        orderNumber: order.orderNumber,
        customerId,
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
        externalSource: 'shopify',
        items: {
          create: validItems.map((item) => ({
            variantId: item.internalVariantId,
            title: item.title,
            sku: item.sku,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            totalPrice: item.totalPrice,
          })),
        },
      },
      update: {
        status: order.status as any,
        paymentStatus: order.paymentStatus as any,
      },
    });
  }

  // ─── HTTP helper ──────────────────────────────────────────────────────────

  private normaliseCustomer(c: any): NormalizedCustomer {
    return {
      email: c.email,
      firstName: c.first_name ?? '',
      lastName: c.last_name ?? '',
      phone: c.phone ?? undefined,
      externalId: String(c.id),
      externalSource: 'shopify',
    };
  }

  private async shopifyGet(path: string): Promise<any> {
    const url = `${this.baseUrl}${path}`;
    const response = await fetch(url, { headers: this.headers });
    if (!response.ok) {
      throw new Error(`Shopify API error: ${response.status} ${response.statusText}`);
    }
    return response.json();
  }

  private buildOptions(variant: any): Record<string, string> {
    const opts: Record<string, string> = {};
    if (variant.option1) opts['Option1'] = variant.option1;
    if (variant.option2) opts['Option2'] = variant.option2;
    if (variant.option3) opts['Option3'] = variant.option3;
    return opts;
  }
}
