import { Controller, Post, Get, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { IntegrationsService } from './integrations.service';
import { SyncDto } from './dto/sync.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { SyncEntity } from '@prisma/client';

@ApiTags('Integrations')
@ApiBearerAuth()
@Controller('integrations')
export class IntegrationsController {
  constructor(private readonly integrationsService: IntegrationsService) {}

  // ── Async (queue-based) sync — recommended for production ──────────────────

  @Post('queue/products')
  @Roles('admin')
  @ApiOperation({
    summary: 'Queue a background product sync (recommended for production)',
    description: 'Enqueues a BullMQ job. Returns a jobId to poll for status. Handles 10,000+ products without HTTP timeout.',
  })
  queueProducts(@Body() dto: SyncDto) {
    return this.integrationsService.queueSync(dto, SyncEntity.PRODUCTS);
  }

  @Post('queue/orders')
  @Roles('admin')
  @ApiOperation({ summary: 'Queue a background order sync' })
  queueOrders(@Body() dto: SyncDto) {
    return this.integrationsService.queueSync(dto, SyncEntity.ORDERS);
  }

  @Post('queue/customers')
  @Roles('admin')
  @ApiOperation({ summary: 'Queue a background customer sync' })
  queueCustomers(@Body() dto: SyncDto) {
    return this.integrationsService.queueSync(dto, SyncEntity.CUSTOMERS);
  }

  @Post('queue/all')
  @Roles('admin')
  @ApiOperation({ summary: 'Queue a full sync (products + orders + customers)' })
  queueAll(@Body() dto: SyncDto) {
    return this.integrationsService.queueSync(dto, SyncEntity.ALL);
  }

  @Get('job/:jobId')
  @Roles('admin')
  @ApiOperation({ summary: 'Poll sync job status' })
  getJobStatus(@Param('jobId') jobId: string) {
    return this.integrationsService.getJobStatus(jobId);
  }

  // ── Sync logs (audit trail) ─────────────────────────────────────────────────

  @Get('logs')
  @Roles('admin')
  @ApiOperation({ summary: 'Get sync history / audit logs' })
  @ApiQuery({ name: 'source', required: false, example: 'shopify' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  getSyncLogs(@Query('source') source?: string, @Query('limit') limit?: string) {
    return this.integrationsService.getSyncLogs(source, limit ? parseInt(limit, 10) : 20);
  }

  // ── Immediate (synchronous) sync — use only for small/test datasets ────────

  @Post('sync/products')
  @Roles('admin')
  @ApiOperation({
    summary: '[Immediate] Sync products — use queue/products for production',
    description: 'Synchronous. Will timeout on large stores. Use POST /integrations/queue/products for production.',
  })
  syncProducts(@Body() dto: SyncDto) {
    return this.integrationsService.syncProducts(dto);
  }

  @Post('sync/orders')
  @Roles('admin')
  @ApiOperation({ summary: '[Immediate] Sync orders — use queue/orders for production' })
  syncOrders(@Body() dto: SyncDto) {
    return this.integrationsService.syncOrders(dto);
  }

  @Post('sync/customers')
  @Roles('admin')
  @ApiOperation({ summary: '[Immediate] Sync customers — use queue/customers for production' })
  syncCustomers(@Body() dto: SyncDto) {
    return this.integrationsService.syncCustomers(dto);
  }

  @Post('sync/all')
  @Roles('admin')
  @ApiOperation({ summary: '[Immediate] Full sync — use queue/all for production' })
  syncAll(@Body() dto: SyncDto) {
    return this.integrationsService.syncAll(dto);
  }
}
