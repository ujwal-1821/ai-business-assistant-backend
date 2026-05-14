import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CollectionsService } from './collections.service';
import { CreateCollectionDto } from './dto/create-collection.dto';
import { UpdateCollectionDto } from './dto/update-collection.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { Roles } from '../../common/decorators/roles.decorator';

@ApiTags('Collections')
@ApiBearerAuth()
@Controller('collections')
export class CollectionsController {
  constructor(private readonly collectionsService: CollectionsService) {}

  @Get()
  @ApiOperation({ summary: 'List all collections' })
  findAll(@Query() pagination: PaginationDto) { return this.collectionsService.findAll(pagination); }

  @Get(':id')
  @ApiOperation({ summary: 'Get a collection with its products' })
  findOne(@Param('id') id: string) { return this.collectionsService.findOne(id); }

  @Post()
  @Roles('admin', 'manager')
  @ApiOperation({ summary: 'Create a collection' })
  create(@Body() dto: CreateCollectionDto) { return this.collectionsService.create(dto); }

  @Patch(':id')
  @Roles('admin', 'manager')
  @ApiOperation({ summary: 'Update a collection (replaces products if productIds provided)' })
  update(@Param('id') id: string, @Body() dto: UpdateCollectionDto) {
    return this.collectionsService.update(id, dto);
  }

  @Delete(':id')
  @Roles('admin')
  @ApiOperation({ summary: 'Delete a collection' })
  remove(@Param('id') id: string) { return this.collectionsService.remove(id); }
}
