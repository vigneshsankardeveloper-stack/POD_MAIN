// Our Story (/pages/about): the name, how a mandala grows, the designs on sale, and how a piece is made.
// The text written in the admin (Content > Pages, "about") has its own card; the designs and their words come from the products.
import Link from "next/link";
import type { ContentPage, ProductSummary } from "@/lib/types";
import LineIcon from "./LineIcon";
import Markdown from "./Markdown";
import Process from "./Process";
import Ruled from "./Ruled";

export default function StoryPage({ page, products }: { page: ContentPage; products: ProductSummary[] }) {
  const designs = [...new Map(products.filter((p) => p.image).map((p) => [p.design, p])).values()].slice(0, 4);
  return (
    <div className="saga">
      <section className="saga-hero">
        <div className="saga-art" aria-hidden="true">
          <img className="saga-gold" src="/home/mandala-gold.webp" alt="" width={1000} height={1000} />
          <img className="saga-lotus" src="/home/lotus-flower.webp" alt="" width={900} height={590} />
        </div>
        <div className="saga-words">
          <p className="eyebrow">Our Story</p>
          <h1>Every mandala <br />begins at <em>zero.</em></h1>
          <p>In Sanskrit, <i lang="sa-Latn">shunya</i> means zero: the open, empty space. It is also where a mandala starts. One small point, and the circle grows around it.</p>
        </div>
      </section>

      <section className="saga-grow" aria-labelledby="grow-title">
        <div className="saga-bloom" aria-hidden="true"><i /></div>
        <div>
          <h2 id="grow-title">From one point, <em>outward</em></h2>
          <ol>
            <li><h3>One point</h3><p>A mandala starts with a single dot in the middle of an empty page.</p></li>
            <li><h3>Ring by ring</h3><p>Petals, leaves and fine lines repeat around it, each ring resting on the last.</p></li>
            <li><h3>A full circle</h3><p>The eye travels out to the edge, then comes back to rest in the middle.</p></li>
          </ol>
        </div>
      </section>

      {page.body && <section className="saga-note"><Markdown text={page.body} /></section>}

      {designs.length > 0 && (
        <section className="home-block" aria-labelledby="designs-title">
          <Ruled id="designs-title" title="The designs" text="Each one can go on a T-shirt, a mug or your wall" />
          <ul className="saga-designs">
            {designs.map((p) => <li key={p.design}><Link href={`/art/${p.design}`}><img src={p.image!} alt="" loading="lazy" /><strong>{p.title}</strong>{p.story && <span>{p.story}</span>}</Link></li>)}
          </ul>
        </section>
      )}

      <section className="home-block" aria-labelledby="how-title">
        <Ruled id="how-title" title="Our Process" text="From our drawing table to your door" lotus />
        <Process />
      </section>

      <section className="tale saga-end" aria-labelledby="end-title">
        <img className="tale-mandala" src="/home/mandala.webp" alt="" width={640} height={640} loading="lazy" />
        <img className="tale-pond" src="/home/pond.webp" alt="" width={1000} height={618} loading="lazy" />
        <div className="tale-words">
          <h2 id="end-title">Now it is your turn to begin</h2>
          <p>Choose a design, put it on something you use every day, and turn it round in 3D before you order.</p>
          <Link href="/#customize" className="tale-more"><span>Customize yours</span> <LineIcon name="right" size={18} /></Link>
        </div>
      </section>
    </div>
  );
}
