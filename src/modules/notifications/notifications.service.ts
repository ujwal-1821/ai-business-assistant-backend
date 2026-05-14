import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { NotificationStatus } from '@prisma/client';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { paginate } from '../../common/interfaces/pagination.interface';
import { NOTIFICATIONS_QUEUE } from './notifications.constants';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectQueue(NOTIFICATIONS_QUEUE) private readonly notificationsQueue: Queue,
    private readonly prisma: PrismaService,
  ) {}

  // Enqueue a notification for async delivery
  async enqueue(dto: CreateNotificationDto) {
    const notification = await this.prisma.notification.create({ data: dto });
    await this.notificationsQueue.add('send', { ...dto, notificationId: notification.id });
    return notification;
  }

  // Called by the processor to actually deliver the notification
  async send(payload: CreateNotificationDto & { notificationId: string }) {
    // TODO: Integrate with email (SendGrid/SES), push (FCM/APNS), or webhook providers here.
    // For now, we mark it as sent and log it.
    this.logger.log(
      `[${payload.channel}] Sending "${payload.type}" notification to user ${payload.userId}: ${payload.title}`,
    );

    await this.prisma.notification.update({
      where: { id: payload.notificationId },
      data: { status: NotificationStatus.SENT, sentAt: new Date() },
    });
  }

  async findForUser(userId: string, pagination: PaginationDto) {
    const { skip, limit, page } = pagination;
    const where = { userId };
    const [notifications, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.notification.count({ where }),
    ]);
    return paginate(notifications, total, page ?? 1, limit ?? 20);
  }

  async markRead(id: string) {
    return this.prisma.notification.update({
      where: { id },
      data: { status: NotificationStatus.READ, readAt: new Date() },
    });
  }
}
