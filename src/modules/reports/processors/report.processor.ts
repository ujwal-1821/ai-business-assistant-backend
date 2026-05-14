import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { ReportsService } from '../reports.service';
import { REPORTS_QUEUE } from '../reports.constants';

export { REPORTS_QUEUE };

// BullMQ worker — processes report generation jobs asynchronously.
// Architecture Decision:
//   Reports can be slow (large date ranges, many products). Offloading them
//   to a background queue prevents HTTP timeouts and keeps the API responsive.
@Processor(REPORTS_QUEUE)
export class ReportProcessor extends WorkerHost {
  private readonly logger = new Logger(ReportProcessor.name);

  constructor(private readonly reportsService: ReportsService) {
    super();
  }

  async process(job: Job) {
    this.logger.log(`Processing report job: ${job.id} (type: ${job.data.type})`);
    try {
      const result = await this.reportsService.generateReport(job.data);
      this.logger.log(`Report job ${job.id} completed`);
      return result;
    } catch (error) {
      this.logger.error(`Report job ${job.id} failed: ${(error as Error).message}`);
      throw error;
    }
  }
}
