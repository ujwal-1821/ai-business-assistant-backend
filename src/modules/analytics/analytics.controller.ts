import { Controller, Get, Post, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AnalyticsService } from './analytics.service';
import { AnalyticsQueryDto } from './dto/analytics-query.dto';
import { Roles } from '../../common/decorators/roles.decorator';

@ApiTags('Analytics')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('sales-summary')
  @ApiOperation({ summary: 'Get sales summary for a date range' })
  getSalesSummary(@Query() query: AnalyticsQueryDto) {
    return this.analyticsService.getSalesSummary(query);
  }

  @Get('revenue-by-day')
  @ApiOperation({ summary: 'Get daily revenue breakdown' })
  getRevenueByDay(@Query() query: AnalyticsQueryDto) {
    return this.analyticsService.getRevenueByDay(query);
  }

  @Get('top-products')
  @ApiOperation({ summary: 'Get top-selling products by revenue' })
  getTopProducts(@Query() query: AnalyticsQueryDto) {
    return this.analyticsService.getTopProducts(query);
  }

  @Get('customer-stats')
  @ApiOperation({ summary: 'Get customer acquisition and lifetime value stats' })
  getCustomerStats(@Query() query: AnalyticsQueryDto) {
    return this.analyticsService.getCustomerStats(query);
  }

  @Post('snapshot')
  @Roles('admin')
  @ApiOperation({ summary: 'Manually trigger daily analytics snapshot computation' })
  computeSnapshot() {
    return this.analyticsService.computeAndStoreSnapshot();
  }
}
