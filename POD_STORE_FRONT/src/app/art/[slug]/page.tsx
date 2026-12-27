import type { Metadata } from "next";
import Link from "next/link";
import ProductCard from "@/components/ProductCard";
import Ruled from "@/components/Ruled";
import { serverApi } from "@/lib/server";
import type { Design, ProductSummary } from "@/lib/types";

type Props = { params: Promise<{ slug: string }> };
const load = async ({ params }: Props) => serverApi<Design>(`/designs/${encodeURIComponent((await params).slug)}`);

export async function generateMetadata(props: Props): Promise<Metadata> {
  const d = await load(props);
  return { title: `${d.title} · Shunya`, description: d.seoDescription || d.story || undefined };
}

// One artwork and everything it can be bought on.
export default async function DesignPage(props: Props) {
  const design = await load(props);
  const products = (await serverApi<ProductSummary[]>("/products")).filter((p) => p.design === design.slug);
  return (
    <>
      <section className="design">
        <div className="design-art">{design.image && <img src={design.image} alt={design.title} />}</div>
        <div className="design-words">
          <p className="eyebrow">The design</p>
          <h1>{design.title}</h1>
          {design.story && <p className="intro">{design.story}</p>}
          {design.tags.length > 0 && <div className="chips">{design.tags.map((t) => <Link key={t.slug} className="chip" href={`/?tag=${t.slug}#shop`}>{t.name}</Link>)}</div>}
        </div>
      </section>
      <section className="home-block"><Ruled title="Choose what you want it on" /><div className="grid spaced">{products.map((p) => <ProductCard key={p.listingId} product={p} />)}</div></section>
    </>
  );
}
