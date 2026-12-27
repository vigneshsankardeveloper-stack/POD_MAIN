// The artist block on the home page: a room photo beside a few words. The words come from the admin (Content > Home Sections, "meet the artist") when set.
import SmartLink from "./SmartLink";

interface HomeStoryProps { title?: string; text?: string | null; link?: string | null }

export default function HomeStory({ title, text, link }: HomeStoryProps) {
  return (
    <section className="home-block story-split">
      <div className="story-photo"><img src="/home/room.webp" alt="The lotus print in a black frame on a sunlit wall" width={1800} height={1710} loading="lazy" /></div>
      <div className="story-words">
        <h2>{title || "One artist behind every design"}</h2>
        <p>{text || "Pick a design you love, then choose what you want it on."}</p>
        <SmartLink href={link || "/?sort=new#shop"} className="btn btn-line">{link ? "Read the story" : "See the newest pieces"}</SmartLink>
      </div>
    </section>
  );
}
