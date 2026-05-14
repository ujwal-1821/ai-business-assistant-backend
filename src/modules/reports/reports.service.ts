import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { AnalyticsService } from '../analytics/analytics.service';
import { InventoryService } from '../inventory/inventory.service';
import { GenerateReportDto, ReportType } from './dto/generate-report.dto';
import { AnalyticsQueryDto } from '../analytics/dto/analytics-query.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { REPORTS_QUEUE } from './reports.constants';

@Injectable()
export class ReportsService {
  constructor(
    @InjectQueue(REPORTS_QUEUE) private readonly reportsQueue: Queue,
    private readonly analyticsService: AnalyticsService,
    private readonly inventoryService: InventoryService,
  ) {}

  // Queues a report job and returns a job ID for status polling
  async queueReport(dto: GenerateReportDto) {
    const job = await this.reportsQueue.add('generate', dto, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
    });
    return { jobId: job.id, message: 'Report queued for generation' };
  }

  // Synchronously generates a report — used by the BullMQ processor
  async generateReport(dto: GenerateReportDto): Promise<any> {
    const query: AnalyticsQueryDto = { from: dto.from, to: dto.to };
    const pagination = Object.assign(new PaginationDto(), { page: 1, limit: 100 });

    switch (dto.type) {
      case ReportType.SALES_SUMMARY:
        return {
          title: dto.title ?? 'Sales Summary Report',
          data: await this.analyticsService.getSalesSummary(query),
          revenueByDay: await this.analyticsService.getRevenueByDay(query),
        };

      case ReportType.TOP_PRODUCTS:
        return {
          title: dto.title ?? 'Top Products Report',
          data: await this.analyticsService.getTopProducts(query, 20),
        };

      case ReportType.INVENTORY_STATUS:
        return {
          title: dto.title ?? 'Inventory Status Report',
          lowStock: await this.inventoryService.getLowStockItems(pagination),
          expiringBatches: await this.inventoryService.getExpiringBatches(30),
        };

      case ReportType.CUSTOMER_OVERVIEW:
        return {
          title: dto.title ?? 'Customer Overview Report',
          data: await this.analyticsService.getCustomerStats(query),
        };

      case ReportType.LOW_STOCK:
        return {
          title: dto.title ?? 'Low Stock Report',
          data: await this.inventoryService.getLowStockItems(pagination),
        };

      default:
        throw new Error(`Unknown report type: ${dto.type}`);
    }
  }

  async getJobStatus(jobId: string) {
    const job = await this.reportsQueue.getJob(jobId);
    if (!job) return { error: 'Job not found' };
    const state = await job.getState();
    const result = state === 'completed' ? await job.returnvalue : null;
    return { jobId, state, result };
  }
}
