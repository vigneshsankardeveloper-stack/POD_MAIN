import type { Metadata } from "next";
import Markdown from "@/components/Markdown";
import StoryPage from "@/components/StoryPage";
import { serverApi } from "@/lib/server";
import type { ContentPage, ProductSummary } from "@/lib/types";

type Props = { params: Promise<{ slug: string }> };
const load = async ({ params }: Props) => serverApi<ContentPage>(`/pages/${encodeURIComponent((await params).slug)}`);

export async function generateMetadata(props: Props): Promise<Metadata> {
  const page = await load(props);
  return { title: `${page.seoTitle || page.title} · Shunya`, description: page.seoDescription || undefined };
}

export default async function ContentPageView(props: Props) {
  const page = await load(props);
  if (page.slug === "about") return <StoryPage page={page} products={await serverApi<ProductSummary[]>("/products").catch(() => [])} />;
  return (
    <article className="article">
      <h1>{page.title}</h1>
      {page.body ? <Markdown text={page.body} /> : <p className="muted">This page is being written. Please check back soon.</p>}
    </article>
  );
}
