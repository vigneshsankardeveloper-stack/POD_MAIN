"use client";
// The round buttons in the corner: chat with the shop on WhatsApp (its number is a setting in the admin), and back to top after a screen of scrolling.
import { useEffect, useState } from "react";
import { whatsappLink } from "@/lib/store";
import WhatsAppMark from "./WhatsAppMark";

export default function FloatingButtons({ whatsapp }: { whatsapp: string | null }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const check = () => setScrolled(window.scrollY > window.innerHeight * 0.9);
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, []);
  // Smooth or instant follows the page's own scroll-behavior (globals.css), which respects reduced motion.
  return (
    <div className={`floats ${scrolled ? "scrolled" : ""}`}>
      {whatsapp && (
        <a className="float-chat" href={whatsappLink(whatsapp, "Hi Shunya, I have a question.")} target="_blank" rel="noopener noreferrer" aria-label="Chat with us on WhatsApp (opens in a new tab)" title="Chat on WhatsApp">
          <WhatsAppMark />
        </a>
      )}
      <button type="button" className="float-top" aria-label="Back to top" title="Back to top" onClick={() => window.scrollTo({ top: 0 })}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 14.5 12 8.5l6 6" /></svg>
        <img src="/brand/lotus-small.webp" alt="" />
      </button>
    </div>
  );
}
