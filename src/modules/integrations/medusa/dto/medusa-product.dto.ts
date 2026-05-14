// Medusa raw API shapes

export interface MedusaProductDto {
  id: string;
  title: string;
  description?: string;
  handle: string;
  status: 'draft' | 'published' | 'rejected' | 'proposed';
  tags?: Array<{ value: string }>;
  variants: MedusaVariantDto[];
}

export interface MedusaVariantDto {
  id: string;
  title: string;
  sku?: string;
  barcode?: string;
  prices: Array<{ amount: number; currency_code: string }>;
  weight?: number;
  options?: Array<{ option_id: string; value: string }>;
}
