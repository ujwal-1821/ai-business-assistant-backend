import {
  Controller, Get, Post, Patch, Body, Param, Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { OrderStatus } from '@prisma/client';
import { OrdersService } from './orders.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { Roles } from '../../common/decorators/roles.decorator';

@ApiTags('Orders')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  @ApiOperation({ summary: 'List all orders (paginated)' })
  @ApiQuery({ name: 'status', enum: OrderStatus, required: false })
  findAll(@Query() pagination: PaginationDto, @Query('status') status?: OrderStatus) {
    return this.ordersService.findAll(pagination, status);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single order with full details' })
  findOne(@Param('id') id: string) { return this.ordersService.findOne(id); }

  @Post()
  @Roles('admin', 'manager')
  @ApiOperation({ summary: 'Create a new order' })
  create(@Body() dto: CreateOrderDto) { return this.ordersService.create(dto); }

  @Patch(':id/status')
  @Roles('admin', 'manager')
  @ApiOperation({ summary: 'Update order status or payment status' })
  updateStatus(@Param('id') id: string, @Body() dto: UpdateOrderStatusDto) {
    return this.ordersService.updateStatus(id, dto);
  }

  @Patch(':id/cancel')
  @Roles('admin', 'manager')
  @ApiOperation({ summary: 'Cancel an order' })
  cancel(@Param('id') id: string) { return this.ordersService.cancel(id); }
}
