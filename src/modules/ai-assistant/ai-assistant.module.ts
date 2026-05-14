import { Module } from '@nestjs/common';
import { AiAssistantController } from './ai-assistant.controller';
import { AiAssistantService } from './ai-assistant.service';
import { AnalyticsModule } from '../analytics/analytics.module';
import { InventoryModule } from '../inventory/inventory.module';

// Architecture Decision:
//   AiAssistantModule depends on AnalyticsModule and InventoryModule but
//   NEVER on the raw Prisma client for business queries. All calculations
//   flow through the domain modules. This makes the AI layer replaceable
//   (swap GPT-4 for Claude, etc.) without touching business logic.
@Module({
  imports: [AnalyticsModule, InventoryModule],
  controllers: [AiAssistantController],
  providers: [AiAssistantService],
})
export class AiAssistantModule {}
