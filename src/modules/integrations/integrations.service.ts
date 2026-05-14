import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ShopifyAdapter } from './shopify/shopify.adapter';
import { MedusaAdapter } from './medusa/medusa.adapter';
import { IIntegrationProvider } from './interfaces/integration-provider.interface';
import { SyncDto, IntegrationSource } from './dto/sync.dto';
import { INTEGRATION_SYNC_QUEUE } from './integrations.constants';
import { PrismaService } from '../../prisma/prisma.service';
import { SyncEntity } from '@prisma/client';

// =============================================================================
// Architecture Decision (Strategy Pattern + Queue):
//   IntegrationsService routes to the right adapter AND offers two sync modes:
//     1. syncImmediate* — small datasets, synchronous, returns result directly
//     2. queueSync — large datasets, async via BullMQ, returns a job ID to poll
//
//   The queue approach is the recommended path for production because:
//     - Shopify can have 10,000+ products/orders
//     - HTTP requests timeout after 30s (or proxy timeout)
//     - Queue jobs have retry logic, backoff, and audit logging
// =============================================================================
@Injectable()
export class IntegrationsService {
  private readonly adapters: Map<string, IIntegrationProvider>;

  constructor(
    private readonly shopifyAdapter: ShopifyAdapter,
    private readonly medusaAdapter: MedusaAdapter,
    private readonly prisma: PrismaService,
    @InjectQueue(INTEGRATION_SYNC_QUEUE) private readonly syncQueue: Queue,
  ) {
    this.adapters = new Map<string, IIntegrationProvider>([
      [IntegrationSource.SHOPIFY, shopifyAdapter],
      [IntegrationSource.MEDUSA, medusaAdapter],
    ]);
  }

  private getAdapter(source: IntegrationSource): IIntegrationProvider {
    const adapter = this.adapters.get(source);
    if (!adapter) throw new BadRequestException(`Unknown integration source: ${source}`);
    return adapter;
  }

  // ── Synchronous (immediate) sync — use only for small test datasets ────────

  async syncProducts(dto: SyncDto) {
    return this.getAdapter(dto.source).syncProductsToInternal();
  }

  async syncOrders(dto: SyncDto) {
    const since = dto.since ? new Date(dto.since) : undefined;
    return this.getAdapter(dto.source).syncOrdersToInternal(since);
  }

  async syncCustomers(dto: SyncDto) {
    return this.getAdapter(dto.source).syncCustomersToInternal();
  }

  async syncAll(dto: SyncDto) {
    const adapter = this.getAdapter(dto.source);
    const since = dto.since ? new Date(dto.since) : undefined;
    const [products, orders, customers] = await Promise.all([
      adapter.syncProductsToInternal(),
      adapter.syncOrdersToInternal(since),
      adapter.syncCustomersToInternal(),
    ]);
    return {
      source: dto.source,
      products: products.products,
      orders: orders.orders,
      customers: customers.customers,
      syncedAt: new Date().toISOString(),
    };
  }

  // ── Queue-based async sync — recommended for production ────────────────────

  async queueSync(dto: SyncDto, entity: SyncEntity) {
    const job = await this.syncQueue.add(
      `sync-${entity.toLowerCase()}`,
      { source: dto.source, entity, since: dto.since, triggeredBy: 'manual' },
      { attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
    );
    return {
      jobId: job.id,
      message: `${entity} sync from ${dto.source} queued. Poll GET /integrations/job/${job.id} for status.`,
    };
  }

  // ── Job status / sync logs ─────────────────────────────────────────────────

  async getJobStatus(jobId: string) {
    const job = await this.syncQueue.getJob(jobId);
    if (!job) throw new BadRequestException(`Job ${jobId} not found`);
    const state = await job.getState();
    return { jobId, state, data: job.data, returnvalue: job.returnvalue };
  }

  async getSyncLogs(source?: string, limit = 20) {
    return this.prisma.integrationSyncLog.findMany({
      where: source ? { source } : {},
      orderBy: { startedAt: 'desc' },
      take: limit,
    });
  }
}
