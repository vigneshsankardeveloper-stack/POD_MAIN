import type { Metadata } from "next";
import Customizer from "@/components/Customizer";
import PageTop from "@/components/PageTop";
import { serverApi } from "@/lib/server";
import type { Product, ProductSummary } from "@/lib/types";

export const metadata: Metadata = { title: "Customize · Shunya", description: "Choose a Shunya design or upload your own picture, then pick the products to print it on." };

const list = <T,>(path: string) => serverApi<T[]>(path).catch((error): T[] => { console.error(error); return []; });

// ?design=<slug> opens with that design; ?design=own with the shopper's last upload.
export default async function CustomizePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ design }, products, blanks] = await Promise.all([searchParams, list<ProductSummary>("/products"), list<Product>("/blanks")]);
  const start = typeof design === "string" ? design : null;
  return (
    <>
      <PageTop title="Customize your art" text="Pick a design, or bring your own. Then choose the products." />
      <Customizer key={start} products={products} blanks={blanks} start={start} />
    </>
  );
}
