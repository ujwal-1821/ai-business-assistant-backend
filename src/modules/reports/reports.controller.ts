import { Controller, Post, Get, Body, Param } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ReportsService } from './reports.service';
import { GenerateReportDto } from './dto/generate-report.dto';

@ApiTags('Reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Post('generate')
  @ApiOperation({ summary: 'Queue a report for async generation, returns job ID' })
  queueReport(@Body() dto: GenerateReportDto) {
    return this.reportsService.queueReport(dto);
  }

  @Post('generate/sync')
  @ApiOperation({ summary: 'Generate a report synchronously (smaller datasets)' })
  generateSync(@Body() dto: GenerateReportDto) {
    return this.reportsService.generateReport(dto);
  }

  @Get('jobs/:jobId')
  @ApiOperation({ summary: 'Poll report job status and retrieve result when ready' })
  getJobStatus(@Param('jobId') jobId: string) {
    return this.reportsService.getJobStatus(jobId);
  }
}
