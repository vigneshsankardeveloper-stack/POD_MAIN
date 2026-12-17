import LotusMark from "@/components/LotusMark";
import Icon from "@/components/Icon";

const FEATURES = [
  { icon: "box", label: "Inventory" },
  { icon: "cart", label: "Orders" },
  { icon: "shirt", label: "Products" },
  { icon: "truck", label: "Shipping" },
];

const POINTS = [
  "Track stock levels across every product",
  "Follow each order from print to delivery",
  "Control who can view, edit or delete",
];

// Visual panel beside the login and password reset forms: brand word, floating lotus, soft gradient.
export default function AuthHero() {
  return (
    <aside className="login-hero" aria-hidden="true">
      <span className="hero-blob blob-rose" />
      <span className="hero-blob blob-blush" />
      <span className="hero-blob blob-sage" />
      <div className="hero-word">
        <LotusMark size={260} className="hero-lotus" />
        <strong>SHUNYA</strong>
        <em>PRINT ON DEMAND</em>
          <ul className="hero-icons">
            {FEATURES.map((f) => (
              <li key={f.icon}><span><Icon name={f.icon} size={17} strokeWidth={1.7} /></span>{f.label}</li>
            ))}
          </ul>
        <ul className="hero-points">
          {POINTS.map((point) => (
            <li key={point}><Icon name="checkCircle" size={15} strokeWidth={1.8} />{point}</li>
          ))}
        </ul>
      </div>
      <div className="hero-caption">
        <p>Manage the orders and inventory smoothly.</p>
      </div>
    </aside>
  );
}
