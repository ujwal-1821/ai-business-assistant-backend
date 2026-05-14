import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AdjustInventoryDto } from './dto/adjust-inventory.dto';
import { MovementFilterDto } from './dto/movement-filter.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { paginate } from '../../common/interfaces/pagination.interface';
import { MovementType } from '@prisma/client';

// Architecture Decision:
//   All stock changes go through adjustStock(). Direct DB updates to the
//   inventory.quantity field are prohibited so every change has a movement log.
@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  // Get inventory levels across all warehouses for a variant
  async getInventoryForVariant(variantId: string) {
    const inventory = await this.prisma.inventory.findMany({
      where: { variantId },
      include: { warehouse: true },
    });
    return inventory;
  }

  // Get low stock items (available quantity <= reorderLevel)
  async getLowStockItems(pagination: PaginationDto) {
    const { skip, limit, page } = pagination;
    const where = {
      quantity: { lte: this.prisma.inventory.fields.reorderLevel as any },
    };
    // Use raw query for quantity <= reorderLevel comparison
    const [items, total] = await this.prisma.$transaction([
      this.prisma.$queryRaw<any[]>`
        SELECT i.*, v.sku, v.title as variant_title, p.title as product_title, w.name as warehouse_name
        FROM inventory i
        JOIN variants v ON v.id = i."variantId"
        JOIN products p ON p.id = v."productId"
        JOIN warehouses w ON w.id = i."warehouseId"
        WHERE i.quantity <= i."reorderLevel"
        AND v."deletedAt" IS NULL
        AND p."deletedAt" IS NULL
        ORDER BY i.quantity ASC
        LIMIT ${limit} OFFSET ${skip}
      `,
      this.prisma.$queryRaw<any[]>`
        SELECT COUNT(*)::int as count FROM inventory i
        JOIN variants v ON v.id = i."variantId"
        JOIN products p ON p.id = v."productId"
        WHERE i.quantity <= i."reorderLevel"
        AND v."deletedAt" IS NULL AND p."deletedAt" IS NULL
      `,
    ]);
    const totalCount = total[0]?.count ?? 0;
    return paginate(items, totalCount, page ?? 1, limit ?? 20);
  }

  // Atomic stock adjustment — updates quantity and creates movement record in a transaction
  async adjustStock(dto: AdjustInventoryDto, performedBy?: string) {
    let inventory = await this.prisma.inventory.findUnique({
      where: { variantId_warehouseId: { variantId: dto.variantId, warehouseId: dto.warehouseId } },
    });

    // Auto-create inventory record if it doesn't exist yet (first stock-in)
    if (!inventory) {
      if (dto.quantity < 0) {
        throw new BadRequestException('Cannot reduce stock for a non-existent inventory record');
      }
      inventory = await this.prisma.inventory.create({
        data: { variantId: dto.variantId, warehouseId: dto.warehouseId, quantity: 0 },
      });
    }

    const newQuantity = inventory.quantity + dto.quantity;
    if (newQuantity < 0) {
      throw new BadRequestException(
        `Insufficient stock. Available: ${inventory.quantity}, Requested: ${Math.abs(dto.quantity)}`,
      );
    }

    // Transaction: update quantity + create movement atomically
    const [updated] = await this.prisma.$transaction([
      this.prisma.inventory.update({
        where: { id: inventory.id },
        data: { quantity: newQuantity },
      }),
      this.prisma.inventoryMovement.create({
        data: {
          inventoryId: inventory.id,
          type: dto.type,
          quantity: dto.quantity,
          reference: dto.reference,
          notes: dto.notes,
          performedBy,
          batchId: dto.batchId,
        },
      }),
    ]);

    return updated;
  }

  async getMovements(inventoryId: string, filter: MovementFilterDto, pagination: PaginationDto) {
    const { skip, limit, page } = pagination;
    const where: any = { inventoryId };
    if (filter.type) where.type = filter.type;
    if (filter.from || filter.to) {
      where.createdAt = {};
      if (filter.from) where.createdAt.gte = new Date(filter.from);
      if (filter.to) where.createdAt.lte = new Date(filter.to);
    }
    const [movements, total] = await this.prisma.$transaction([
      this.prisma.inventoryMovement.findMany({
        where,
        skip,
        take: limit,
        include: { batch: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.inventoryMovement.count({ where }),
    ]);
    return paginate(movements, total, page ?? 1, limit ?? 20);
  }

  async getExpiringBatches(daysAhead = 30) {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() + daysAhead);
    return this.prisma.batch.findMany({
      where: {
        expiryDate: { lte: cutoff, gte: new Date() },
        quantity: { gt: 0 },
      },
      include: { variant: { include: { product: true } } },
      orderBy: { expiryDate: 'asc' },
    });
  }
}
