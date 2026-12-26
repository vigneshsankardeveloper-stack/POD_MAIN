// The artist block on the home page. Its words come from the admin (Content > Home Sections, "meet the artist") when set.
import SmartLink from "./SmartLink";

interface HomeStoryProps { title?: string; text?: string | null; link?: string | null }

export default function HomeStory({ title, text, link }: HomeStoryProps) {
  return (
    <section className="home-block artist">
      <img className="artist-photo" src="/home/room.webp" alt="The lotus print in a black frame on a sunlit wall" width={1800} height={1710} loading="lazy" />
      <div className="artist-card">
        <h2>{title || "One artist behind every design"}</h2>
        <p>{text || "Pick a design you love, then choose what you want it on."}</p>
        <SmartLink href={link || "/?sort=new#shop"} className="btn">{link ? "Read the story" : "See the newest pieces"}</SmartLink>
        <img className="artist-lotus" src="/home/lotus-flower.webp" alt="" width={900} height={590} loading="lazy" />
      </div>
    </section>
  );
}
