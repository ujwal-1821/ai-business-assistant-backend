import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateVariantDto } from './dto/create-variant.dto';
import { UpdateVariantDto } from './dto/update-variant.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { paginate } from '../../common/interfaces/pagination.interface';

@Injectable()
export class VariantsService {
  constructor(private readonly prisma: PrismaService) {}

  async findByProduct(productId: string, pagination: PaginationDto) {
    const { skip, limit, page } = pagination;
    const where = { productId, deletedAt: null };
    const [variants, total] = await this.prisma.$transaction([
      this.prisma.variant.findMany({ where, skip, take: limit, orderBy: { createdAt: 'asc' } }),
      this.prisma.variant.count({ where }),
    ]);
    return paginate(variants, total, page ?? 1, limit ?? 20);
  }

  async findOne(id: string) {
    const variant = await this.prisma.variant.findFirst({
      where: { id, deletedAt: null },
      include: { product: true },
    });
    if (!variant) throw new NotFoundException(`Variant ${id} not found`);
    return variant;
  }

  async create(dto: CreateVariantDto) {
    const existing = await this.prisma.variant.findUnique({ where: { sku: dto.sku } });
    if (existing) throw new ConflictException(`SKU "${dto.sku}" already exists`);
    return this.prisma.variant.create({ data: dto as any });
  }

  async update(id: string, dto: UpdateVariantDto) {
    await this.findOne(id);
    if (dto.sku) {
      const existing = await this.prisma.variant.findFirst({
        where: { sku: dto.sku, id: { not: id } },
      });
      if (existing) throw new ConflictException(`SKU "${dto.sku}" already in use`);
    }
    return this.prisma.variant.update({ where: { id }, data: dto as any });
  }

  async remove(id: string) {
    await this.findOne(id);
    await this.prisma.variant.update({ where: { id }, data: { deletedAt: new Date() } });
    return { message: 'Variant deleted' };
  }
}
