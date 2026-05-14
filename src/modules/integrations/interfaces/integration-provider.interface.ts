// =============================================================================
// Integration Provider Interface — the contract every integration must satisfy.
//
// Architecture Decision (Adapter Pattern):
//   Every integration (Shopify, Medusa, custom ERP, etc.) MUST implement
//   this interface. The IntegrationsService calls these methods without
//   knowing which platform is behind them. Switching platforms requires only
//   swapping the registered adapter — zero changes to core business logic.
//
//   Data flow:
//   External API → Adapter.fetch*() → normalize() → internal DB entity
// =============================================================================

export interface NormalizedProduct {
  title: string;
  description?: string;
  slug: string;
  tags?: string[];
  externalId: string;
  externalSource: string;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  variants: NormalizedVariant[];
}

export interface NormalizedVariant {
  title: string;
  sku: string;
  barcode?: string;
  price: number;
  comparePrice?: number;
  costPrice?: number;
  weight?: number;
  options?: Record<string, string>;
  externalId: string;
  externalSource: string;
}

export interface NormalizedOrder {
  orderNumber: string;
  currency: string;
  subtotal: number;
  taxAmount: number;
  shippingAmount: number;
  discountAmount: number;
  total: number;
  status: 'PENDING' | 'CONFIRMED' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED' | 'REFUNDED';
  paymentStatus: 'PENDING' | 'PAID' | 'PARTIALLY_PAID' | 'REFUNDED' | 'FAILED';
  shippingAddress?: any;
  billingAddress?: any;
  externalId: string;
  externalSource: string;
  customer?: {
    email: string;
    firstName: string;
    lastName: string;
    phone?: string;
    externalId: string;
    externalSource: string;
  };
  items: Array<{
    externalVariantId: string;
    title: string;
    sku: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
  }>;
}

// Normalised customer shape — platform-agnostic
export interface NormalizedCustomer {
  email: string;
  firstName: string;
  lastName: string;
  phone?: string;
  externalId: string;
  externalSource: string;
}

export interface SyncResult {
  source: string;
  products?: { created: number; updated: number; errors: number };
  orders?: { created: number; updated: number; errors: number };
  customers?: { created: number; updated: number; errors: number };
  syncedAt: string;
}

// =============================================================================
// Every integration adapter MUST implement this contract.
//
// Architecture Decision (Interface Segregation):
//   All sync methods are on one interface so IntegrationsService can call any
//   adapter uniformly. Adding fetchCustomers / syncCustomersToInternal ensures
//   that when we add WooCommerce, it must also implement customer sync —
//   enforced at compile time, not discovered at runtime.
// =============================================================================
export interface IIntegrationProvider {
  readonly sourceName: string;

  // ── Fetch (read from external platform) ──────────────────────────────────
  fetchProducts(): Promise<NormalizedProduct[]>;
  fetchOrders(since?: Date): Promise<NormalizedOrder[]>;
  fetchCustomers(): Promise<NormalizedCustomer[]>;

  // ── Sync (fetch + upsert into internal DB) ────────────────────────────────
  syncProductsToInternal(): Promise<SyncResult>;
  syncOrdersToInternal(since?: Date): Promise<SyncResult>;
  syncCustomersToInternal(): Promise<SyncResult>;
}
