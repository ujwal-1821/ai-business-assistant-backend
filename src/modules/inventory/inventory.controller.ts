import {
  Controller, Get, Post, Body, Param, Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { InventoryService } from './inventory.service';
import { AdjustInventoryDto } from './dto/adjust-inventory.dto';
import { MovementFilterDto } from './dto/movement-filter.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@ApiTags('Inventory')
@ApiBearerAuth()
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('variant/:variantId')
  @ApiOperation({ summary: 'Get inventory levels for a variant across all warehouses' })
  getInventoryForVariant(@Param('variantId') variantId: string) {
    return this.inventoryService.getInventoryForVariant(variantId);
  }

  @Get('low-stock')
  @ApiOperation({ summary: 'Get all items at or below their reorder level' })
  getLowStockItems(@Query() pagination: PaginationDto) {
    return this.inventoryService.getLowStockItems(pagination);
  }

  @Get('expiring-batches')
  @ApiOperation({ summary: 'Get batches expiring within N days' })
  @ApiQuery({ name: 'days', required: false, type: Number })
  getExpiringBatches(@Query('days') days?: string) {
    return this.inventoryService.getExpiringBatches(days ? parseInt(days, 10) : 30);
  }

  @Post('adjust')
  @Roles('admin', 'manager')
  @ApiOperation({ summary: 'Adjust stock — creates movement log entry' })
  adjustStock(@Body() dto: AdjustInventoryDto, @CurrentUser('id') userId: string) {
    return this.inventoryService.adjustStock(dto, userId);
  }

  @Get(':inventoryId/movements')
  @ApiOperation({ summary: 'Get stock movement history for an inventory record' })
  getMovements(
    @Param('inventoryId') inventoryId: string,
    @Query() filter: MovementFilterDto,
    @Query() pagination: PaginationDto,
  ) {
    return this.inventoryService.getMovements(inventoryId, filter, pagination);
  }
}
