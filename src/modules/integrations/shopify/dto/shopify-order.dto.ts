// Shopify raw order shapes

export interface ShopifyOrderDto {
  id: number;
  name: string;            // e.g. "#1001"
  currency: string;
  subtotal_price: string;
  total_tax: string;
  total_shipping_price_set?: { shop_money: { amount: string } };
  total_discounts: string;
  total_price: string;
  financial_status: string;
  fulfillment_status: string | null;
  shipping_address?: any;
  billing_address?: any;
  customer?: {
    id: number;
    email: string;
    first_name: string;
    last_name: string;
    phone?: string;
  };
  line_items: Array<{
    id: number;
    variant_id: number;
    title: string;
    sku: string;
    quantity: number;
    price: string;
  }>;
}
