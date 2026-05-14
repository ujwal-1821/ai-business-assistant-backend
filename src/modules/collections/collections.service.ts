import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCollectionDto } from './dto/create-collection.dto';
import { UpdateCollectionDto } from './dto/update-collection.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { paginate } from '../../common/interfaces/pagination.interface';

@Injectable()
export class CollectionsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(pagination: PaginationDto) {
    const { skip, limit, page } = pagination;
    const [collections, total] = await this.prisma.$transaction([
      this.prisma.collection.findMany({
        skip,
        take: limit,
        include: { products: { include: { product: true }, orderBy: { position: 'asc' } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.collection.count(),
    ]);
    return paginate(collections, total, page ?? 1, limit ?? 20);
  }

  async findOne(id: string) {
    const collection = await this.prisma.collection.findUnique({
      where: { id },
      include: { products: { include: { product: true }, orderBy: { position: 'asc' } } },
    });
    if (!collection) throw new NotFoundException(`Collection ${id} not found`);
    return collection;
  }

  async create(dto: CreateCollectionDto) {
    const { productIds, ...data } = dto;
    const existing = await this.prisma.collection.findUnique({ where: { slug: data.slug } });
    if (existing) throw new ConflictException(`Slug "${data.slug}" already in use`);

    return this.prisma.collection.create({
      data: {
        ...data,
        products: productIds
          ? {
              create: productIds.map((productId, position) => ({ productId, position })),
            }
          : undefined,
      },
      include: { products: { include: { product: true } } },
    });
  }

  async update(id: string, dto: UpdateCollectionDto) {
    const { productIds, ...data } = dto;
    await this.findOne(id);

    // If productIds provided, replace the entire collection–product relationship
    if (productIds !== undefined) {
      await this.prisma.collectionProduct.deleteMany({ where: { collectionId: id } });
      await this.prisma.collectionProduct.createMany({
        data: productIds.map((productId, position) => ({ collectionId: id, productId, position })),
      });
    }

    return this.prisma.collection.update({
      where: { id },
      data,
      include: { products: { include: { product: true } } },
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    await this.prisma.collection.delete({ where: { id } });
    return { message: 'Collection deleted' };
  }
}
