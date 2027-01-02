import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { BarcodeLookupResponse } from "@/types/barcode";

const BARCODE_PATTERN = /^\d{8,14}$/;

/** Returns whether `barcode` is a string of 8 to 14 digits. */
export function isValidBarcode(barcode: string | null | undefined): barcode is string {
  return typeof barcode === "string" && BARCODE_PATTERN.test(barcode);
}

/**
 * Looks up a product by barcode with `POST /api/barcode/lookup` under the
 * query key `['barcode', barcode]`. Runs only for a barcode that passes
 * {@link isValidBarcode}, never goes stale, and retries once. The response's
 * `data` is `null` when Open Food Facts has no product for the barcode.
 */
export function useBarcodeLookup(barcode: string | null | undefined) {
  const enabled = isValidBarcode(barcode);

  return useQuery<BarcodeLookupResponse>({
    queryKey: ["barcode", barcode],
    queryFn: () =>
      apiFetch<BarcodeLookupResponse>("/api/barcode/lookup", {
        method: "POST",
        body: JSON.stringify({ barcode }),
      }),
    // Backend caches OFF lookups (positive + negative) for 7 days; no point re-fetching.
    staleTime: Infinity,
    gcTime: 1000 * 60 * 30,
    enabled,
    retry: 1,
  });
}
