// The first questions published in the admin (Content > FAQs). Shows nothing when there are none.
import Link from "next/link";
import type { Faq } from "@/lib/types";
import Markdown from "./Markdown";

const SHOWN = 4;

export default function HomeHelp({ faqs }: { faqs: Faq[] }) {
  if (!faqs.length) return null;
  return (
    <section className="home-block questions">
      <div>
        <div className="questions-title"><img src="/home/support.webp" alt="" width={88} height={88} loading="lazy" /><h2>Before you order</h2></div>
        <p>Not here? <Link href="/faq" className="link">See all questions</Link></p>
      </div>
      <div>
        {faqs.slice(0, SHOWN).map((f, i) => (
          <details key={f.faqId} open={i === 0}>
            <summary>{f.question}<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></summary>
            <Markdown text={f.answer} />
          </details>
        ))}
      </div>
    </section>
  );
}
