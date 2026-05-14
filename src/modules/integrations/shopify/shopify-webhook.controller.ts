import {
  Controller,
  Post,
  Headers,
  Body,
  Req,
  HttpCode,
  HttpStatus,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExcludeEndpoint } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { Request } from 'express';
import { ShopifyAdapter } from './shopify.adapter';
import { Public } from '../../../common/decorators/public.decorator';
import { PrismaService } from '../../../prisma/prisma.service';
import { SyncEntity, SyncStatus } from '@prisma/client';

// =============================================================================
// ShopifyWebhookController — handles real-time push events from Shopify.
//
// Architecture Decision (Webhook-First Real-Time Sync):
//   Manual sync (queue or immediate) is a pull model — you ask Shopify for data.
//   Webhooks are a push model — Shopify tells YOU when data changes.
//   Together they provide:
//     - Webhooks: low-latency for individual record changes (orders, products)
//     - Queue sync: batch reconciliation to catch anything webhooks missed
//
// Security:
//   Every Shopify webhook request is signed with HMAC-SHA256 using your
//   SHOPIFY_WEBHOOK_SECRET. We verify the signature before processing ANY data.
//   Using timingSafeEqual prevents timing attacks on the comparison.
//
// Shopify webhook topics handled:
//   - orders/create, orders/updated, orders/cancelled
//   - products/create, products/update, products/delete
//   - customers/create, customers/update
// =============================================================================
@ApiTags('Shopify Webhooks')
@Controller('webhooks/shopify')
export class ShopifyWebhookController {
  private readonly logger = new Logger(ShopifyWebhookController.name);
  private readonly webhookSecret: string;

  constructor(
    private readonly shopifyAdapter: ShopifyAdapter,
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.webhookSecret = config.get<string>('integrations.shopify.webhookSecret') ?? '';
  }

  // ── Product webhooks ────────────────────────────────────────────────────────

  @Public()
  @Post('products/create')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint() // hide from Swagger — Shopify-internal endpoint
  async onProductCreate(
    @Headers('x-shopify-hmac-sha256') hmac: string,
    @Req() req: RawBodyRequest<Request>,
    @Body() body: any,
  ) {
    this.verifyHmac(hmac, req.rawBody);
    await this.handleProductWebhook(body, 'create');
    return { ok: true };
  }

  @Public()
  @Post('products/update')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  async onProductUpdate(
    @Headers('x-shopify-hmac-sha256') hmac: string,
    @Req() req: RawBodyRequest<Request>,
    @Body() body: any,
  ) {
    this.verifyHmac(hmac, req.rawBody);
    await this.handleProductWebhook(body, 'update');
    return { ok: true };
  }

  @Public()
  @Post('products/delete')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  async onProductDelete(
    @Headers('x-shopify-hmac-sha256') hmac: string,
    @Req() req: RawBodyRequest<Request>,
    @Body() body: any,
  ) {
    this.verifyHmac(hmac, req.rawBody);
    // Soft-delete the internal product by externalId
    await this.prisma.product.updateMany({
      where: { externalId: String(body.id), externalSource: 'shopify' },
      data: { deletedAt: new Date() },
    });
    this.logger.log(`Shopify webhook: product deleted (externalId=${body.id})`);
    return { ok: true };
  }

  // ── Order webhooks ──────────────────────────────────────────────────────────

  @Public()
  @Post('orders/create')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  async onOrderCreate(
    @Headers('x-shopify-hmac-sha256') hmac: string,
    @Req() req: RawBodyRequest<Request>,
    @Body() body: any,
  ) {
    this.verifyHmac(hmac, req.rawBody);
    await this.handleOrderWebhook(body);
    return { ok: true };
  }

  @Public()
  @Post('orders/updated')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  async onOrderUpdated(
    @Headers('x-shopify-hmac-sha256') hmac: string,
    @Req() req: RawBodyRequest<Request>,
    @Body() body: any,
  ) {
    this.verifyHmac(hmac, req.rawBody);
    await this.handleOrderWebhook(body);
    return { ok: true };
  }

  @Public()
  @Post('orders/cancelled')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  async onOrderCancelled(
    @Headers('x-shopify-hmac-sha256') hmac: string,
    @Req() req: RawBodyRequest<Request>,
    @Body() body: any,
  ) {
    this.verifyHmac(hmac, req.rawBody);
    await this.prisma.order.updateMany({
      where: { externalId: String(body.id), externalSource: 'shopify' },
      data: { status: 'CANCELLED' },
    });
    this.logger.log(`Shopify webhook: order cancelled (externalId=${body.id})`);
    return { ok: true };
  }

  // ── Customer webhooks ───────────────────────────────────────────────────────

  @Public()
  @Post('customers/create')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  async onCustomerCreate(
    @Headers('x-shopify-hmac-sha256') hmac: string,
    @Req() req: RawBodyRequest<Request>,
    @Body() body: any,
  ) {
    this.verifyHmac(hmac, req.rawBody);
    await this.handleCustomerWebhook(body);
    return { ok: true };
  }

  @Public()
  @Post('customers/update')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  async onCustomerUpdate(
    @Headers('x-shopify-hmac-sha256') hmac: string,
    @Req() req: RawBodyRequest<Request>,
    @Body() body: any,
  ) {
    this.verifyHmac(hmac, req.rawBody);
    await this.handleCustomerWebhook(body);
    return { ok: true };
  }

  // ── Private handlers ────────────────────────────────────────────────────────

  private async handleProductWebhook(body: any, action: 'create' | 'update') {
    const log = await this.prisma.integrationSyncLog.create({
      data: {
        source: 'shopify',
        entity: SyncEntity.PRODUCTS,
        status: SyncStatus.RUNNING,
        triggeredBy: 'webhook',
      },
    });

    try {
      // Re-use ShopifyAdapter's normalise + upsert for single-record sync
      const products = await this.shopifyAdapter.fetchProducts();
      const matching = products.find((p) => p.externalId === String(body.id));
      if (matching) {
        await this.shopifyAdapter.syncProductsToInternal();
      }
      await this.prisma.integrationSyncLog.update({
        where: { id: log.id },
        data: { status: SyncStatus.COMPLETED, created: action === 'create' ? 1 : 0, updated: action === 'update' ? 1 : 0, completedAt: new Date() },
      });
      this.logger.log(`Shopify webhook: product ${action}d (externalId=${body.id})`);
    } catch (err) {
      await this.prisma.integrationSyncLog.update({
        where: { id: log.id },
        data: { status: SyncStatus.FAILED, errorDetail: [{ message: (err as Error).message }], completedAt: new Date() },
      });
      throw err;
    }
  }

  private async handleOrderWebhook(body: any) {
    const log = await this.prisma.integrationSyncLog.create({
      data: {
        source: 'shopify',
        entity: SyncEntity.ORDERS,
        status: SyncStatus.RUNNING,
        triggeredBy: 'webhook',
      },
    });

    try {
      await this.shopifyAdapter.syncOrdersToInternal(new Date(Date.now() - 60_000)); // last 1 min
      await this.prisma.integrationSyncLog.update({
        where: { id: log.id },
        data: { status: SyncStatus.COMPLETED, updated: 1, completedAt: new Date() },
      });
      this.logger.log(`Shopify webhook: order upserted (externalId=${body.id})`);
    } catch (err) {
      await this.prisma.integrationSyncLog.update({
        where: { id: log.id },
        data: { status: SyncStatus.FAILED, errorDetail: [{ message: (err as Error).message }], completedAt: new Date() },
      });
      throw err;
    }
  }

  private async handleCustomerWebhook(body: any) {
    await this.prisma.customer.upsert({
      where: { email: body.email },
      create: {
        email: body.email,
        firstName: body.first_name ?? '',
        lastName: body.last_name ?? '',
        phone: body.phone ?? undefined,
        externalId: String(body.id),
        externalSource: 'shopify',
      },
      update: {
        firstName: body.first_name ?? '',
        lastName: body.last_name ?? '',
        phone: body.phone ?? undefined,
      },
    });
    this.logger.log(`Shopify webhook: customer upserted (email=${body.email})`);
  }

  // ── HMAC verification ───────────────────────────────────────────────────────

  private verifyHmac(receivedHmac: string, rawBody: Buffer | undefined) {
    if (!rawBody) throw new UnauthorizedException('Missing raw body for HMAC verification');
    if (!this.webhookSecret) {
      this.logger.warn('SHOPIFY_WEBHOOK_SECRET not set — skipping HMAC verification (dev only)');
      return;
    }
    const digest = createHmac('sha256', this.webhookSecret)
      .update(rawBody)
      .digest('base64');
    const expected = Buffer.from(digest);
    const received = Buffer.from(receivedHmac ?? '');
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
      throw new UnauthorizedException('Invalid Shopify webhook signature');
    }
  }
}
