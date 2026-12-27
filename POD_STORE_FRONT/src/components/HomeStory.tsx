// The store's story on the home page, beside a lotus. The words come from the admin (Content > Home Sections, "meet the artist") when set.
import LineIcon from "./LineIcon";
import SmartLink from "./SmartLink";

interface HomeStoryProps { title?: string; text?: string | null; link?: string | null }

export default function HomeStory({ title, text, link }: HomeStoryProps) {
  return (
    <section className="home-block tale" aria-labelledby="tale-title">
      <img className="tale-mandala" src="/home/mandala.webp" alt="" width={640} height={640} loading="lazy" />
      <span className="tale-big" aria-hidden="true">Shunya</span>
      <img className="tale-pond" src="/home/pond.webp" alt="" width={1000} height={642} loading="lazy" />
      <div className="tale-words">
        <h2 id="tale-title">{title || "The Shunya Story"}</h2>
        <p>{text || "Rooted in tradition. Designed for today. Shunya brings the elegance of Mandala art into your everyday life."}</p>
        <SmartLink href={link || "/?sort=new#shop"} className="tale-more"><span>Know More</span> <LineIcon name="right" size={18} /></SmartLink>
      </div>
    </section>
  );
}
