// What the store API sends (POD_BACK_END/routes/store.ts). Money is in paise.

/** Print area on the product photo, as fractions (0-1) of the photo. */
export interface Box { x: number; y: number; w: number; h: number }

export interface ProductType { name: string; slug: string; category: string }

export interface Price { price: number; mrp: number; showMrp: boolean }

/** A product in the shop grid. */
export interface ProductSummary extends Partial<Price> {
  listingId: number;
  title: string;
  productType: ProductType;
  image: string | null;
  baseImage: string | null;
  printBox: Box | null;
  mockupImage: string | null;
}

export interface Colour { styleColourId: number; name: string; hex: string; image: string | null; mockup: string | null }

export interface Sku extends Price {
  skuId: number;
  styleColourId: number;
  size: string;
  stockStatus: "in_stock" | "low" | "out";
  restockEta: string | null;
}

export type ChartRow = Record<string, string | undefined>;
/** Measurements by size; older rows arrive as JSON text. */
export type SizeChart = Record<string, ChartRow>;

export interface Style extends Price {
  productStyleId: number;
  name: string;
  sizeChart: SizeChart | string | null;
  image: string | null;
  printBox: Box | null;
  colours: Colour[];
  skus: Sku[];
}

/** A product page. */
export interface Product {
  listingId: number;
  title: string;
  story: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  productType: ProductType;
  image: string | null;
  defaultProductStyleId: number;
  defaultStyleColourId: number | null;
  styles: Style[];
}

export interface Banner { bannerId: number; title: string; link: string | null; desktop: string | null; mobile: string | null }

/** One cart line per product and SKU. */
export interface CartLine {
  skuId: number;
  listingId: number;
  title: string;
  productType: string;
  style: string;
  colour?: string;
  size: string;
  price: number;
  image: string | null;
  qty: number;
}
