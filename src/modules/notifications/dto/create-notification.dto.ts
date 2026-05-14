import { IsString, IsNotEmpty, IsEnum, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationChannel } from '@prisma/client';

export class CreateNotificationDto {
  @ApiProperty({ description: 'Target user ID' })
  @IsString()
  @IsNotEmpty()
  userId: string;

  @ApiProperty({ example: 'low_stock', description: 'Notification type identifier' })
  @IsString()
  @IsNotEmpty()
  type: string;

  @ApiProperty({ enum: NotificationChannel })
  @IsEnum(NotificationChannel)
  channel: NotificationChannel;

  @ApiProperty({ example: 'Low Stock Alert' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({ example: 'Product XYZ has only 5 units remaining.' })
  @IsString()
  @IsNotEmpty()
  body: string;

  @ApiPropertyOptional({ description: 'Additional context data' })
  @IsOptional()
  data?: Record<string, any>;
}
