import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { NotificationsService } from '../notifications.service';
import { NOTIFICATIONS_QUEUE } from '../notifications.constants';

export { NOTIFICATIONS_QUEUE };

// BullMQ processor for sending notifications asynchronously.
// Extend the process() method to integrate with email/push providers
// (e.g. SendGrid, Firebase, AWS SNS) without blocking the main thread.
@Processor(NOTIFICATIONS_QUEUE)
export class NotificationProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationProcessor.name);

  constructor(private readonly notificationsService: NotificationsService) {
    super();
  }

  async process(job: Job) {
    this.logger.log(`Processing notification job: ${job.id} (type: ${job.data.type})`);
    try {
      await this.notificationsService.send(job.data);
      this.logger.log(`Notification ${job.id} sent`);
    } catch (error) {
      this.logger.error(`Notification ${job.id} failed: ${(error as Error).message}`);
      throw error;
    }
  }
}
