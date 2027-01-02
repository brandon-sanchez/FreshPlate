/** An Open Food Facts product. `categories` holds its category tags. */
export type BarcodeProduct = {
  barcode: string;
  name: string | null;
  brand: string | null;
  quantity: string | null;
  categories: string[];
  image_url: string | null;
};

/**
 * Body of `POST /api/barcode/lookup`. `data` is `null` when Open Food Facts
 * has no product for the barcode.
 */
export type BarcodeLookupResponse = {
  data: BarcodeProduct | null;
};
