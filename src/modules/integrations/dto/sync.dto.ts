import { IsEnum, IsOptional, IsDateString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum IntegrationSource {
  SHOPIFY = 'shopify',
  MEDUSA = 'medusa',
}

export class SyncDto {
  @ApiProperty({ enum: IntegrationSource, description: 'Which platform to sync from' })
  @IsEnum(IntegrationSource)
  source: IntegrationSource;

  @ApiPropertyOptional({ example: '2025-01-01T00:00:00Z', description: 'Sync only records updated after this date' })
  @IsOptional()
  @IsDateString()
  since?: string;
}
