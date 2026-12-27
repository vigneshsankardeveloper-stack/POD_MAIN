import Link from "next/link";
import Icon from "@/components/Icon";

export default function NotFound() {
  return (
    <section className="empty">
      <Icon name="search" size={140} />
      <h1>We can&apos;t find that page</h1>
      <p className="muted">The link may be old, or the product is no longer on sale.</p>
      <Link href="/?all=1#shop" className="btn">See all products</Link>
    </section>
  );
}
