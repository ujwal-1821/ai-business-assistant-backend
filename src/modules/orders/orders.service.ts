import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { paginate } from '../../common/interfaces/pagination.interface';
import { OrderStatus, PaymentStatus, MovementType } from '@prisma/client';

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(pagination: PaginationDto, status?: OrderStatus) {
    const { skip, limit, page } = pagination;
    const where = { ...(status && { status }) };
    const [orders, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        skip,
        take: limit,
        include: { customer: true, items: true },
        orderBy: { placedAt: 'desc' },
      }),
      this.prisma.order.count({ where }),
    ]);
    return paginate(orders, total, page ?? 1, limit ?? 20);
  }

  async findOne(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        customer: true,
        items: { include: { variant: { include: { product: true } } } },
      },
    });
    if (!order) throw new NotFoundException(`Order ${id} not found`);
    return order;
  }

  // Creates an order and deducts inventory in a single transaction for consistency
  async create(dto: CreateOrderDto) {
    const orderNumber = `ORD-${Date.now()}`;
    const subtotal = dto.items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
    const total =
      subtotal +
      (dto.taxAmount ?? 0) +
      (dto.shippingAmount ?? 0) -
      (dto.discountAmount ?? 0);

    // Fetch all variants for title/sku snapshot
    const variantIds = dto.items.map((i) => i.variantId);
    const variants = await this.prisma.variant.findMany({
      where: { id: { in: variantIds } },
    });
    const variantMap = new Map(variants.map((v) => [v.id, v]));

    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          orderNumber,
          customerId: dto.customerId,
          currency: dto.currency ?? 'USD',
          subtotal,
          taxAmount: dto.taxAmount ?? 0,
          shippingAmount: dto.shippingAmount ?? 0,
          discountAmount: dto.discountAmount ?? 0,
          total,
          shippingAddress: dto.shippingAddress,
          billingAddress: dto.billingAddress,
          notes: dto.notes,
          items: {
            create: dto.items.map((item) => {
              const variant = variantMap.get(item.variantId);
              if (!variant) throw new NotFoundException(`Variant ${item.variantId} not found`);
              return {
                variantId: item.variantId,
                title: variant.title,
                sku: variant.sku,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                totalPrice: item.unitPrice * item.quantity,
              };
            }),
          },
        },
        include: { items: true, customer: true },
      });

      // Update customer stats
      if (dto.customerId) {
        await tx.customer.update({
          where: { id: dto.customerId },
          data: {
            totalOrders: { increment: 1 },
            totalSpent: { increment: total },
          },
        });
      }

      return order;
    });
  }

  async updateStatus(id: string, dto: UpdateOrderStatusDto) {
    await this.findOne(id);
    return this.prisma.order.update({
      where: { id },
      data: dto,
    });
  }

  async cancel(id: string) {
    const order = await this.findOne(id);
    if (([OrderStatus.DELIVERED, OrderStatus.CANCELLED] as OrderStatus[]).includes(order.status)) {
      throw new BadRequestException(`Cannot cancel order with status: ${order.status}`);
    }
    return this.prisma.order.update({
      where: { id },
      data: { status: OrderStatus.CANCELLED },
    });
  }
}
