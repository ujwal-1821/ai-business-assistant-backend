import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import { AnalyticsService } from '../analytics/analytics.service';
import { InventoryService } from '../inventory/inventory.service';
import { ChatDto } from './dto/chat.dto';
import { SYSTEM_PROMPT } from './prompts/system.prompt';
import { AnalyticsQueryDto } from '../analytics/dto/analytics-query.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../prisma/prisma.service';

// Architecture Decision:
//   The AI module is a THIN LAYER on top of business data.
//   It fetches pre-computed analytics from AnalyticsService,
//   formats them into a context string, and passes it to the LLM.
//   The LLM then generates human-readable insights — it never runs
//   raw database queries or calculates metrics itself.
@Injectable()
export class AiAssistantService {
  private readonly logger = new Logger(AiAssistantService.name);
  private readonly openai: OpenAI;
  private readonly model: string;
  private readonly maxTokens: number;

  constructor(
    private readonly config: ConfigService,
    private readonly analyticsService: AnalyticsService,
    private readonly inventoryService: InventoryService,
    private readonly prisma: PrismaService,
  ) {
    this.openai = new OpenAI({ apiKey: config.get<string>('openai.apiKey') });
    this.model = config.get<string>('openai.model') ?? 'gpt-4o';
    this.maxTokens = config.get<number>('openai.maxTokens') ?? 2048;
  }

  async chat(dto: ChatDto): Promise<{ reply: string; usage?: any }> {
    const context = await this.buildContext();
    const systemWithContext = `${SYSTEM_PROMPT}\n\n--- CURRENT BUSINESS DATA ---\n${context}`;

    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemWithContext },
      ...dto.messages.map((m) => ({ role: m.role, content: m.content })),
    ];

    const response = await this.openai.chat.completions.create({
      model: this.model,
      messages,
      max_tokens: this.maxTokens,
      temperature: 0.4, // lower temp for more factual, consistent responses
    });

    const reply = response.choices[0]?.message?.content ?? 'I could not generate a response.';
    return { reply, usage: response.usage };
  }

  async generateInsights(): Promise<string> {
    const context = await this.buildContext();
    const prompt = `Based on the following business data, generate 5 actionable insights for the business owner. Focus on areas needing immediate attention.\n\n${context}`;

    const response = await this.openai.chat.completions.create({
      model: this.model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: prompt },
      ],
      max_tokens: this.maxTokens,
      temperature: 0.5,
    });

    const insights = response.choices[0]?.message?.content ?? '';

    // Store as a prediction for later retrieval
    await this.prisma.prediction.create({
      data: {
        type: 'business_insights',
        prediction: { insights, generatedAt: new Date().toISOString() },
      },
    });

    return insights;
  }

  // ─── private helpers ─────────────────────────────────────────────────────

  // Assembles a structured text context block from live analytics data.
  // Kept plain-text (not JSON) for better LLM comprehension.
  private async buildContext(): Promise<string> {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const query: AnalyticsQueryDto = { from: thirtyDaysAgo.toISOString() };
    const pagination: PaginationDto = Object.assign(new PaginationDto(), { page: 1, limit: 10 });

    const [sales, topProducts, customerStats, lowStock] = await Promise.all([
      this.analyticsService.getSalesSummary(query),
      this.analyticsService.getTopProducts(query, 5),
      this.analyticsService.getCustomerStats(query),
      this.inventoryService.getLowStockItems(pagination),
    ]);

    const topProductLines = topProducts
      .map((p, i) => `  ${i + 1}. ${p.productTitle} (SKU: ${p.variantSku}) — ${p.totalQuantitySold} units, $${p.totalRevenue.toFixed(2)} revenue`)
      .join('\n');

    const lowStockLines = (lowStock.data as any[])
      .slice(0, 5)
      .map((item: any) => `  - ${item.product_title} / ${item.variant_title} (SKU: ${item.sku}): ${item.quantity} remaining, reorder level: ${item.reorderlevel ?? item.reorderLevel}`)
      .join('\n');

    return `
Sales Summary (last 30 days):
  Total Revenue: $${sales.totalRevenue.toFixed(2)}
  Total Orders: ${sales.totalOrders}
  Average Order Value: $${sales.averageOrderValue.toFixed(2)}

Top 5 Products by Revenue:
${topProductLines || '  No sales data available'}

Customer Stats:
  Total Customers: ${customerStats.totalCustomers}
  New Customers (last 30 days): ${customerStats.newCustomers}
  Avg Lifetime Value: $${customerStats.averageLifetimeValue.toFixed(2)}

Low Stock Items (top 5):
${lowStockLines || '  No items below reorder level'}
`.trim();
  }
}
