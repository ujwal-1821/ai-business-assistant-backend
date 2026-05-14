// Shopify raw API shapes — only what we need for normalisation.
// Extend as you consume more Shopify fields.

export interface ShopifyProductDto {
  id: number;
  title: string;
  body_html?: string;
  handle: string;          // becomes slug
  status: 'active' | 'draft' | 'archived';
  tags: string;            // Shopify returns tags as a comma-separated string
  variants: ShopifyVariantDto[];
}

export interface ShopifyVariantDto {
  id: number;
  title: string;
  sku: string;
  barcode?: string;
  price: string;           // Shopify returns prices as strings
  compare_at_price?: string;
  grams?: number;
  option1?: string;
  option2?: string;
  option3?: string;
}
