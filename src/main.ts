import { NestFactory, Reflector } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import compression from 'compression';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
    rawBody: true, // required for Shopify webhook HMAC verification
  });

  const config = app.get(ConfigService);
  const port = config.get<number>('app.port') ?? 3000;
  const apiPrefix = config.get<string>('app.apiPrefix') ?? 'api/v1';
  const isProduction = config.get<string>('app.nodeEnv') === 'production';

  // ── Security headers ───────────────────────────────────────────────────────
  app.use(helmet());

  // ── CORS ───────────────────────────────────────────────────────────────────
  app.enableCors({
    origin: isProduction ? process.env.ALLOWED_ORIGINS?.split(',') : '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // ── Response compression ───────────────────────────────────────────────────
  app.use(compression());

  // ── Global route prefix ────────────────────────────────────────────────────
  app.setGlobalPrefix(apiPrefix);

  // ── Global validation pipe ─────────────────────────────────────────────────
  // whitelist: strips properties not in the DTO
  // forbidNonWhitelisted: throws 400 if extra properties are sent
  // transform: auto-transforms payloads to DTO class instances
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // ── Swagger documentation ──────────────────────────────────────────────────
  if (!isProduction) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('AI Business Assistant API')
      .setDescription(
        `Production-level REST API for an AI-powered business assistant platform.
        
**Architecture Highlights:**
- Modular NestJS with 14 independent feature modules
- Platform-agnostic integration layer (Shopify, Medusa, custom ERP)
- JWT authentication with refresh token rotation
- BullMQ async job queues for reports & notifications
- AI insights powered by OpenAI GPT-4o, grounded in live analytics data

All authenticated endpoints require \`Authorization: Bearer <access_token>\`.`,
      )
      .setVersion('1.0')
      .addBearerAuth()
      .addTag('Auth', 'Authentication — register, login, refresh, logout')
      .addTag('Users', 'User management (admin only)')
      .addTag('Products', 'Product catalogue')
      .addTag('Variants', 'Product variants (SKUs, pricing, options)')
      .addTag('Categories', 'Product categories with tree structure')
      .addTag('Collections', 'Curated product collections')
      .addTag('Inventory', 'Stock levels, adjustments, movement logs, batch/expiry tracking')
      .addTag('Orders', 'Order lifecycle management')
      .addTag('Customers', 'Customer CRM')
      .addTag('Analytics', 'Pre-computed business metrics')
      .addTag('AI Assistant', 'GPT-4o powered business insights (reads analytics, does not compute)')
      .addTag('Reports', 'Async report generation via BullMQ')
      .addTag('Notifications', 'Multi-channel notifications via BullMQ')
      .addTag('Integrations', 'Platform sync — Shopify, Medusa (adapter pattern)')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  await app.listen(port);
  console.log(`\n🚀 AI Business Assistant API running on: http://localhost:${port}/${apiPrefix}`);
  if (!isProduction) {
    console.log(`📚 Swagger docs: http://localhost:${port}/docs`);
  }
}

bootstrap();

