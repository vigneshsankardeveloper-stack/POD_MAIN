import type { Metadata } from "next";
import Markdown from "@/components/Markdown";
import PageTop from "@/components/PageTop";
import { serverApi } from "@/lib/server";
import type { Faq } from "@/lib/types";

export const metadata: Metadata = { title: "Questions and answers · Shunya" };

export default async function FaqPage() {
  const faqs = await serverApi<Faq[]>("/faqs");
  const groups = [...new Set(faqs.map((f) => f.groupName || "General"))];
  return (
    <article className="faqs">
      <PageTop title="Questions and answers" />
      {!faqs.length && <p className="muted">No questions here yet.</p>}
      {groups.map((group) => (
        <section key={group}>
          <h2>{group}</h2>
          {faqs.filter((f) => (f.groupName || "General") === group).map((f) => (
            <details key={f.faqId} className="faq">
              <summary>{f.question}</summary>
              <Markdown text={f.answer} />
            </details>
          ))}
        </section>
      ))}
    </article>
  );
}
