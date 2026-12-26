"use client";
import Link from "next/link";
import { offerParts } from "@/lib/looks";
import { rupees } from "@/lib/store";
import type { Site } from "@/lib/types";
import { useCart } from "./CartProvider";

// The running offer (Content > Announcements) as a coupon, else free shipping when there is a rule for it.
export default function Offer({ site }: { site: Site }) {
  const { coupon, setCoupon } = useCart();
  const { announcement: offer, freeShippingFrom: from } = site;
  if (!offer && !from) return null;
  const { big, rest } = offer ? offerParts(offer.text) : { big: "Free shipping", rest: `on orders of ${rupees(from)} or more` };
  const code = offer?.couponCode;
  const used = Boolean(code) && coupon.toUpperCase() === code!.toUpperCase();
  return (
    <section className="home-block ticket">
      <div className="ticket-offer">
        <div>{big ? <><h2 className={big.length > 9 ? "long" : ""}>{big}</h2><p>{rest}</p></> : <h2 className="long">{rest}</h2>}</div>
        <img src="/home/gift.webp" alt="" width={502} height={480} loading="lazy" />
      </div>
      <div className="ticket-code">
        {code ? (
          <>
            <div><p>Your code</p><strong>{code}</strong></div>
            {used ? <Link href="/cart" className="btn">Code added. View cart</Link> : <button type="button" className="btn" onClick={() => setCoupon(code)}>Add the code to my cart</button>}
          </>
        ) : <><p>Added for you at checkout</p><a href="#shop" className="btn">Shop now</a></>}
      </div>
    </section>
  );
}
