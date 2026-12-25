// API and money helpers for the storefront. Prices come from the API in integer paise.
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
export const rupees = (paise?: number | string | null) => money.format(Number(paise || 0) / 100);

export async function storeApi<T>(path: string): Promise<T> {
  let res;
  try {
    res = await fetch(`/api/store${path}`, { signal: AbortSignal.timeout(20000) });
  } catch {
    throw new Error("We can't reach the shop right now. Please try again in a moment.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || "Something went wrong"), { status: res.status });
  return data.data;
}

export const CATEGORIES = [
  { value: "", label: "All" },
  { value: "clothing", label: "Clothing" },
  { value: "accessories", label: "Accessories" },
  { value: "prints", label: "Prints" },
];
