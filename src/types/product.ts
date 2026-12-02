export type SizeCode = 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'XXXL';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  subcategories: string[];
  status: 'Active' | 'Inactive';
  createdAt: string;
  updatedAt: string;
}

export interface ProductVariant {
  id: string;
  productId: string;
  sku: string;
  size: SizeCode;
  colour: string;
  costPrice: number;
  sellingPrice: number;
  discountPrice?: number;
  image?: string;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  categoryId: string;
  subcategory: string;
  fabricType: string;
  brand: string;
  images: string[];
  costPrice: number;
  sellingPrice: number;
  discountPrice?: number;
  status: 'Active' | 'Inactive' | 'Draft';
  variants: ProductVariant[];
  createdAt: string;
  updatedAt: string;
}
