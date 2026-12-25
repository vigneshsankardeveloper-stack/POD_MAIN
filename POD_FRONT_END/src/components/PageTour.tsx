"use client";

import { usePathname } from "next/navigation";
import { driver, type DriveStep } from "driver.js";
import "driver.js/dist/driver.css";
import Icon from "@/components/Icon";
import { FALLBACK, OUTRO, TOURS, type Target, type TourStep } from "@/lib/tours";
import { useSession } from "@/components/SessionProvider";
import { isDeepa } from "@/components/DeepaSmile";

// "Take a tour": a round button floating at the bottom right of every admin page. Clicking it walks through the
// page you are on with driver.js, using that page's steps from lib/tours.ts. Parts not on screen are skipped.
// On Deepa's tours (same check as DeepaSmile), her doodle (public/fun/deepa-guide.png) explains each step.

const shown = (node: Element | null): node is HTMLElement =>
  Boolean(node && ((node as HTMLElement).offsetWidth || (node as HTMLElement).offsetHeight || node.getClientRects().length));

// A selector (the first match that is on screen), or a form section found by the words in its title.
const find = (target: Target): HTMLElement | null => {
  if (typeof target === "string") return [...document.querySelectorAll(target)].find(shown) || null;
  const want = target.section.toLowerCase();
  const section = [...document.querySelectorAll(".form-section")].find((s) => s.querySelector(".section-title")?.textContent?.toLowerCase().includes(want));
  return shown(section || null) ? (section as HTMLElement) : null;
};

const toDriver = (steps: TourStep[]): DriveStep[] =>
  steps.flatMap((s) => {
    const popover = { title: s.title, description: s.text, side: s.side, align: "start" as const };
    if (!s.el) return [{ popover }]; // centred introduction
    const node = find(s.el);
    return node ? [{ element: node, popover }] : [];
  });

export const startTour = (pathname: string, withGuide = false) => {
  const page = TOURS.find((t) => t.path.test(pathname));
  const steps = toDriver([...(page ? page.steps : FALLBACK), OUTRO]);
  if (!steps.length) return;
  driver({
    steps,
    showProgress: true,
    progressText: "{{current}} of {{total}}",
    nextBtnText: "Next →",
    prevBtnText: "← Back",
    doneBtnText: "Done",
    popoverClass: "pod-tour",
    stagePadding: 6,
    stageRadius: 14,
    overlayOpacity: 0.55, // everything else dims, so the part being explained stands out
    smoothScroll: true,
    // Deepa's doodle explains each step on her tours: she sits at the left of the tour card, like she is talking.
    onPopoverRender: (popover) => {
      if (!withGuide) return; // only on Deepa's own tours
      // Her sticker (transparent background) with two cheek spots that keep blushing while she explains.
      const guide = document.createElement("span");
      guide.className = "tour-guide";
      guide.setAttribute("aria-hidden", "true");
      guide.innerHTML = '<img src="/fun/deepa-guide.png" alt="" /><i class="tour-blush left"></i><i class="tour-blush right"></i>';
      popover.wrapper.classList.add("with-guide");
      popover.wrapper.prepend(guide);
    },
  }).drive();
};

export default function TourButton() {
  const pathname = usePathname();
  const { user } = useSession();
  return (
    <button type="button" className="tour-fab" onClick={() => startTour(pathname, isDeepa(user))} aria-label="Take a tour of this page">
      <Icon name="info" size={22} strokeWidth={1.8} />
      <span className="tour-fab-label" aria-hidden="true">Take a tour</span>
    </button>
  );
}
