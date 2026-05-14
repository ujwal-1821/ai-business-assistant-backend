import {
  Controller, Get, Post, Patch, Delete, Body, Param, Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { VariantsService } from './variants.service';
import { CreateVariantDto } from './dto/create-variant.dto';
import { UpdateVariantDto } from './dto/update-variant.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { Roles } from '../../common/decorators/roles.decorator';

@ApiTags('Variants')
@ApiBearerAuth()
@Controller('variants')
export class VariantsController {
  constructor(private readonly variantsService: VariantsService) {}

  @Get('product/:productId')
  @ApiOperation({ summary: 'List all variants for a product' })
  findByProduct(@Param('productId') productId: string, @Query() pagination: PaginationDto) {
    return this.variantsService.findByProduct(productId, pagination);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single variant' })
  findOne(@Param('id') id: string) {
    return this.variantsService.findOne(id);
  }

  @Post()
  @Roles('admin', 'manager')
  @ApiOperation({ summary: 'Create a variant for a product' })
  create(@Body() dto: CreateVariantDto) {
    return this.variantsService.create(dto);
  }

  @Patch(':id')
  @Roles('admin', 'manager')
  @ApiOperation({ summary: 'Update a variant' })
  update(@Param('id') id: string, @Body() dto: UpdateVariantDto) {
    return this.variantsService.update(id, dto);
  }

  @Delete(':id')
  @Roles('admin')
  @ApiOperation({ summary: 'Soft-delete a variant' })
  remove(@Param('id') id: string) {
    return this.variantsService.remove(id);
  }
}
