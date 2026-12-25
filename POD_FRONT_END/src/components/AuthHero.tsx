import LotusMark from "@/components/LotusMark";
import Icon from "@/components/Icon";
import Ornament from "@/components/Ornament";

const POINTS = [
  "Track stock across every product",
  "Follow each order from print to delivery",
  "Control who can view, edit or delete",
];

// Brand panel beside the login and password reset forms: lotus + wordmark centred, three value points at the foot.
export default function AuthHero() {
  return (
    <aside className="login-hero" aria-hidden="true">
      <span className="hero-glow" />
      <Ornament name="vine-hanging" className="hero-vine" />
      <Ornament name="blossom-branch" className="hero-blossom" />
      <div className="hero-brand">
        <LotusMark size={260} className="hero-lotus" />
        <strong>SHUNYA</strong>
        <em>Print on demand</em>
        <img className="hero-border" src="/decor/border-lotus-trio.png" width={1340} height={148} alt="" draggable={false} />
      </div>
      <ul className="hero-points">
        {POINTS.map((point) => (
          <li key={point}><Icon name="checkCircle" size={15} strokeWidth={1.8} />{point}</li>
        ))}
      </ul>
    </aside>
  );
}
