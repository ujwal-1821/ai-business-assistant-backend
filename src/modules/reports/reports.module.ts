import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { ReportProcessor } from './processors/report.processor';
import { REPORTS_QUEUE } from './reports.constants';
import { AnalyticsModule } from '../analytics/analytics.module';
import { InventoryModule } from '../inventory/inventory.module';

@Module({
  imports: [
    BullModule.registerQueue({ name: REPORTS_QUEUE }),
    AnalyticsModule,
    InventoryModule,
  ],
  controllers: [ReportsController],
  providers: [ReportsService, ReportProcessor],
  exports: [ReportsService],
})
export class ReportsModule {}
