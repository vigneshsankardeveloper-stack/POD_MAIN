// Picture panel beside the login and password reset forms: the gold mandala and lotus of the store's sign-in page.
export default function AuthHero() {
  return (
    <aside className="login-hero" aria-hidden="true">
      <img className="hero-mandala" src="/brand/mandala-gold.webp" alt="" draggable={false} />
      <img className="hero-lotus" src="/brand/lotus-flower.webp" alt="" draggable={false} />
    </aside>
  );
}
