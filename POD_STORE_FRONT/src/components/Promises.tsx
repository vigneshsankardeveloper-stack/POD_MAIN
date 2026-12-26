import Link from "next/link";
import { rupees } from "@/lib/store";
import type { Site } from "@/lib/types";
import Icon from "./Icon";

// What a shopper can count on. Amounts and days are the admin's own (Shipping Rules, Settings).
export default function Promises({ site }: { site: Site }) {
  return (
    <ul className="wrap promises">
      {site.freeShippingFrom != null && <li><Icon name="delivery-truck" size={72} /><p><strong>Free shipping</strong>{site.freeShippingFrom ? `On orders of ${rupees(site.freeShippingFrom)} or more` : "On every order"}</p></li>}
      {site.cod && <li><Icon name="coins" size={72} /><p><strong>Cash on delivery</strong>Pay when it reaches you</p></li>}
      {site.returnDays > 0 && <li><Icon name="package-return" size={72} /><p><strong>Easy returns</strong>Within {site.returnDays} days of delivery</p></li>}
      <li><Icon name="map-pin" size={72} /><p><strong>Track your order</strong><Link href="/track" className="link">See where it is</Link></p></li>
    </ul>
  );
}
