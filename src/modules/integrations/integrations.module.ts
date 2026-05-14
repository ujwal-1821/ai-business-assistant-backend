import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { IntegrationsController } from './integrations.controller';
import { IntegrationsService } from './integrations.service';
import { ShopifyModule } from './shopify/shopify.module';
import { MedusaModule } from './medusa/medusa.module';
import { IntegrationSyncProcessor } from './processors/integration-sync.processor';
import { ShopifyWebhookController } from './shopify/shopify-webhook.controller';
import { INTEGRATION_SYNC_QUEUE } from './integrations.constants';

// Architecture Decision:
//   IntegrationsModule owns the sync queue and its processor.
//   ShopifyWebhookController is registered here (not in ShopifyModule) because
//   it needs both ShopifyAdapter (from ShopifyModule) and PrismaService — it
//   is a cross-cutting concern at the integrations layer, not a Shopify-only concern.
@Module({
  imports: [
    ShopifyModule,
    MedusaModule,
    BullModule.registerQueue({ name: INTEGRATION_SYNC_QUEUE }),
  ],
  controllers: [IntegrationsController, ShopifyWebhookController],
  providers: [IntegrationsService, IntegrationSyncProcessor],
  exports: [IntegrationsService],
})
export class IntegrationsModule {}
