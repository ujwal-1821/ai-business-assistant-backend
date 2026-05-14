import { IsString, IsNotEmpty, IsOptional, IsEnum, IsDateString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum ReportType {
  SALES_SUMMARY = 'sales_summary',
  INVENTORY_STATUS = 'inventory_status',
  TOP_PRODUCTS = 'top_products',
  CUSTOMER_OVERVIEW = 'customer_overview',
  LOW_STOCK = 'low_stock',
}

export class GenerateReportDto {
  @ApiProperty({ enum: ReportType })
  @IsEnum(ReportType)
  type: ReportType;

  @ApiPropertyOptional({ example: '2025-01-01' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ example: '2025-12-31' })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({ description: 'Report title override' })
  @IsOptional()
  @IsString()
  title?: string;
}
