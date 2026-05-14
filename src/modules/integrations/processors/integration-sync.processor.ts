import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { ShopifyAdapter } from '../shopify/shopify.adapter';
import { MedusaAdapter } from '../medusa/medusa.adapter';
import { PrismaService } from '../../../prisma/prisma.service';
import { INTEGRATION_SYNC_QUEUE, SYNC_JOB } from '../integrations.constants';
import { SyncEntity, SyncStatus } from '@prisma/client';

// =============================================================================
// IntegrationSyncProcessor — BullMQ worker for all background sync jobs.
//
// Architecture Decision (Queue-First Sync):
//   Sync jobs from large Shopify/Medusa stores can take 30-120 seconds.
//   Running them synchronously on an HTTP request would timeout.
//   All sync operations are enqueued as BullMQ jobs and processed here:
//     - HTTP endpoint enqueues the job and immediately returns a job ID
//     - Client polls GET /integrations/job/:jobId for status
//     - This processor writes start/complete/error logs to IntegrationSyncLog
//
//   Retry strategy: 3 attempts with exponential backoff (5s, 25s, 125s)
// =============================================================================
@Processor(INTEGRATION_SYNC_QUEUE)
export class IntegrationSyncProcessor extends WorkerHost {
  private readonly logger = new Logger(IntegrationSyncProcessor.name);

  constructor(
    private readonly shopifyAdapter: ShopifyAdapter,
    private readonly medusaAdapter: MedusaAdapter,
    private readonly prisma: PrismaService,
  ) {
    super();
  }

  async process(job: Job) {
    const { source, entity, since, triggeredBy = 'queue' } = job.data as {
      source: 'shopify' | 'medusa';
      entity: SyncEntity;
      since?: string;
      triggeredBy?: string;
    };

    const adapter = source === 'shopify' ? this.shopifyAdapter : this.medusaAdapter;

    // Create a log entry for this sync run
    const log = await this.prisma.integrationSyncLog.create({
      data: { source, entity, status: SyncStatus.RUNNING, triggeredBy },
    });

    this.logger.log(`[${source}] Starting ${entity} sync (job ${job.id}, log ${log.id})`);

    try {
      let result: any;
      const sinceDate = since ? new Date(since) : undefined;

      switch (entity) {
        case SyncEntity.PRODUCTS:
          result = await adapter.syncProductsToInternal();
          break;
        case SyncEntity.ORDERS:
          result = await adapter.syncOrdersToInternal(sinceDate);
          break;
        case SyncEntity.CUSTOMERS:
          result = await adapter.syncCustomersToInternal();
          break;
        case SyncEntity.ALL:
          const [p, o, c] = await Promise.all([
            adapter.syncProductsToInternal(),
            adapter.syncOrdersToInternal(sinceDate),
            adapter.syncCustomersToInternal(),
          ]);
          result = {
            products: p.products,
            orders: o.orders,
            customers: c.customers,
          };
          break;
        default:
          throw new Error(`Unknown sync entity: ${entity}`);
      }

      const hasErrors =
        (result?.products?.errors ?? 0) +
        (result?.orders?.errors ?? 0) +
        (result?.customers?.errors ?? 0) > 0;

      await this.prisma.integrationSyncLog.update({
        where: { id: log.id },
        data: {
          status: hasErrors ? SyncStatus.PARTIAL : SyncStatus.COMPLETED,
          created: (result?.products?.created ?? 0) + (result?.orders?.created ?? 0) + (result?.customers?.created ?? 0),
          updated: (result?.products?.updated ?? 0) + (result?.orders?.updated ?? 0) + (result?.customers?.updated ?? 0),
          errors: (result?.products?.errors ?? 0) + (result?.orders?.errors ?? 0) + (result?.customers?.errors ?? 0),
          completedAt: new Date(),
        },
      });

      this.logger.log(`[${source}] ${entity} sync completed (log ${log.id})`);
      return result;
    } catch (err) {
      await this.prisma.integrationSyncLog.update({
        where: { id: log.id },
        data: {
          status: SyncStatus.FAILED,
          errorDetail: [{ message: (err as Error).message }],
          completedAt: new Date(),
        },
      });
      this.logger.error(`[${source}] ${entity} sync FAILED: ${(err as Error).message}`);
      throw err; // re-throw so BullMQ can retry
    }
  }
}
