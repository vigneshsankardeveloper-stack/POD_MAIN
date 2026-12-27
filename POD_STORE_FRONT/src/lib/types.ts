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
  /** slug of the design */
  design: string;
  tags: Tag[];
  /** colours and sizes that can be bought now */
  colours: { name: string; hex: string }[];
  sizes: string[];
  inStock: boolean;
  story: string | null;
  /** what the card itself can add: colours of the style in the picture, with the sizes on sale and their prices */
  picks: CardPick[];
}
export interface CardPick { styleColourId: number; name: string; hex: string; isDefault: boolean; baseImage: string | null; mockupImage: string | null; sizes: (Price & { size: string })[] }
export interface Tag { slug: string; name: string }

export interface Colour { styleColourId: number; name: string; hex: string; image: string | null; mockup: string | null }

export interface Sku extends Price {
  skuId: number;
  styleColourId: number;
  size: string;
  stockStatus: "in_stock" | "low" | "out";
  restockEta: string | null;
  /** print area in millimetres, when known */
  printMm?: { w: number; h: number } | null;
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
  wrap?: boolean;
  colours: Colour[];
  skus: Sku[];
}

/** A product page. */
export interface Product {
  listingId: number;
  title: string;
  story: string | null;
  design: string;
  tags: Tag[];
  seoTitle: string | null;
  seoDescription: string | null;
  productType: ProductType;
  image: string | null;
  defaultProductStyleId: number;
  defaultStyleColourId: number | null;
  styles: Style[];
}

export interface Banner { bannerId: number; title: string; link: string | null; desktop: string | null; mobile: string | null }

/** Position of a shopper's own picture: x, y = its centre inside the print area (0-1), scale = its width / the area's width. */
export interface Place { x: number; y: number; scale: number }
/** The position with the print area it belongs to, in millimetres. wrap: the area goes around the product (a mug). */
export interface Spot extends Place { w: number; h: number; wrap: boolean }

/** One cart line per product, SKU and position of an own picture. */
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
  /** blank product photo and where the design goes on it; carts saved before these existed have none */
  photo?: string | null;
  printBox?: Box | null;
  qty: number;
  /** the secret key of the shopper's own design; none for a Shunya design */
  own?: string;
  spot?: Spot | null;
}

/** A picture the shopper uploaded (POD_BACK_END/services/artwork.ts). Whoever has the key can see and order it. */
export interface OwnDesign {
  key: string;
  image: string;
  width: number;
  height: number;
  seeThrough: boolean;
  /** listing id by product type slug */
  listings: Record<string, number>;
}

// ---- Content the admin manages (POD_BACK_END/routes/store-content.ts) ----

export interface NavLink { navItemId: number; label: string; link: string }
export interface Site {
  announcement: { text: string; couponCode: string | null } | null;
  nav: (NavLink & { children: NavLink[] })[];
  pages: { slug: string; title: string }[];
  hasFaqs: boolean;
  hasCollections: boolean;
  /** paise; null when no order ships free */
  freeShippingFrom: number | null;
  returnDays: number;
  cod: boolean;
  /** digits with the country code; null hides the chat button */
  whatsapp: string | null;
  maintenance: boolean;
}
export interface ContentPage { slug: string; title: string; body: string | null; seoTitle: string | null; seoDescription: string | null }
export interface Faq { faqId: number; question: string; answer: string; groupName: string | null }
export interface Collection { collectionId: number; slug: string; title: string; intro: string | null; banner: string | null; listingIds: number[] }
export interface HomeSection {
  homeSectionId: number;
  type: "new_drops" | "featured" | "collections" | "categories" | "meet_artist";
  title: string;
  limit: number;
  collections?: Collection[];
  /** featured: null means the most popular products */
  listingIds?: number[] | null;
  text?: string | null;
  link?: string | null;
}
export interface Design { slug: string; title: string; story: string | null; seoTitle: string | null; seoDescription: string | null; image: string | null; tags: Tag[] }

// ---- Buying (POD_BACK_END/routes/store-customer.ts). Money in paise. ----

export interface Shopper { phone: string; name: string; email: string; photo: string | null }
export interface AddressFields { name: string; phone: string; line1: string; line2: string | null; landmark: string | null; city: string; stateCode: string; pincode: string }
export interface SavedAddress extends AddressFields { addressId: number; isDefault: boolean }
export interface Quote {
  lines: { listingId: number; skuId: number; qty: number; price: number | null; error: string | null }[];
  online: boolean;
  totals: { subtotal: number; discount: number; shippingFee: number; codFee: number; grandTotal: number } | null;
  coupon: { code: string; discount: number; freeShipping: boolean } | null;
  couponError: string | null;
  /** order value that ships free, when this one does not yet */
  freeShippingFrom: number | null;
  cod: { fee: number; allowed: boolean; message: string | null } | null;
}
export interface OrderUnit {
  orderItemId: number; listingId: number; title: string; status: string; price: number; image: string | null; baseImage: string | null; printBox: Box | null;
  /** own pictures only */
  spot?: Spot | null;
  variant: { productType: string; style: string; colour: string; size: string } | null;
  canCancel: boolean; canReturn: boolean;
}
export interface Parcel { shipmentId: number; status: string; courier: string | null; awb: string | null; eta: string | null; deliveredAt?: string | null; trackingUrl: string | null; history: { status: string; location: string | null; at: string }[] }
export interface Order {
  number: string; placedAt: string; status: string; paymentMethod: string; paymentStatus: string;
  subtotal: number; discount: number; shippingFee: number; codFee: number; total: number; dueOnDelivery: number;
  address: AddressFields | null; items: OrderUnit[]; shipments: (Parcel & { itemIds: number[] })[];
  invoices: { number: string; total: number; issuedAt: string }[];
  returnDays: number;
}
export interface TrackedOrder { number: string; placedAt: string; status: string; city: string | null; items: { title: string; productType?: string; status: string }[]; shipments: Parcel[] }
