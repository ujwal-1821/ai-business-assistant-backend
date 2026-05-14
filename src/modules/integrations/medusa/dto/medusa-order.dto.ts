// Medusa raw order shapes

export interface MedusaOrderDto {
  id: string;
  display_id: number;
  currency_code: string;
  subtotal: number;           // Medusa uses integer amounts (smallest currency unit)
  tax_total: number;
  shipping_total: number;
  discount_total: number;
  total: number;
  payment_status: string;
  fulfillment_status: string;
  shipping_address?: any;
  billing_address?: any;
  customer?: {
    id: string;
    email: string;
    first_name: string;
    last_name: string;
    phone?: string;
  };
  items: Array<{
    id: string;
    variant_id: string;
    title: string;
    variant: { sku: string };
    quantity: number;
    unit_price: number;
  }>;
}
