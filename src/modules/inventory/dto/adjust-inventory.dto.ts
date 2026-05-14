import {
  IsString, IsNotEmpty, IsOptional, IsInt, Min, IsEnum,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MovementType } from '@prisma/client';

export class AdjustInventoryDto {
  @ApiProperty({ description: 'Variant ID to adjust stock for' })
  @IsString()
  @IsNotEmpty()
  variantId: string;

  @ApiProperty({ description: 'Warehouse ID' })
  @IsString()
  @IsNotEmpty()
  warehouseId: string;

  @ApiProperty({ description: 'Quantity change (positive=in, negative=out)', example: 50 })
  @Type(() => Number)
  @IsInt()
  quantity: number;

  @ApiProperty({ enum: MovementType })
  @IsEnum(MovementType)
  type: MovementType;

  @ApiPropertyOptional({ description: 'Reference document (order ID, PO number, etc.)' })
  @IsOptional()
  @IsString()
  reference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ description: 'Batch ID for batch/lot tracking' })
  @IsOptional()
  @IsString()
  batchId?: string;
}
