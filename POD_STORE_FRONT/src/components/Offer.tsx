"use client";
import Link from "next/link";
import { offerParts } from "@/lib/looks";
import { rupees } from "@/lib/store";
import type { Site } from "@/lib/types";
import { useCart } from "./CartProvider";

// The running offer (Content > Announcements) with its code, else free shipping when there is a rule for it.
export default function Offer({ site }: { site: Site }) {
  const { coupon, setCoupon } = useCart();
  const { announcement: offer, freeShippingFrom: from } = site;
  if (!offer && !from) return null;
  const { big, rest } = offer ? offerParts(offer.text) : { big: "Free shipping", rest: `on orders of ${rupees(from)} or more` };
  const code = offer?.couponCode;
  const used = Boolean(code) && coupon.toUpperCase() === code!.toUpperCase();
  return (
    <section className="home-block offer">
      {big ? <><h2>{big}</h2><p>{rest}{code && <>. Use code <strong>{code}</strong></>}</p></> : <><h2>{rest}</h2>{code && <p>Use code <strong>{code}</strong></p>}</>}
      {code
        ? used ? <Link href="/cart" className="btn">Code added. View cart</Link> : <button type="button" className="btn" onClick={() => setCoupon(code)}>Add the code to my cart</button>
        : <Link href="/?all=1#shop" className="btn">Shop now</Link>}
    </section>
  );
}
