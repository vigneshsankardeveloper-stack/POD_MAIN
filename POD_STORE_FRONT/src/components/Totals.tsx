import { rupees } from "@/lib/store";
import type { Quote } from "@/lib/types";

// What an order costs, line by line. cod: the cash on delivery fee, when that is how it is paid.
export default function Totals({ totals, cod = 0 }: { totals: NonNullable<Quote["totals"]>; cod?: number }) {
  return (
    <dl className="totals">
      <div><dt>Subtotal</dt><dd>{rupees(totals.subtotal)}</dd></div>
      {totals.discount > 0 && <div className="ok"><dt>Discount</dt><dd>−{rupees(totals.discount)}</dd></div>}
      <div><dt>Shipping</dt><dd>{totals.shippingFee ? rupees(totals.shippingFee) : "Free"}</dd></div>
      {cod > 0 && <div><dt>Cash on delivery fee</dt><dd>{rupees(cod)}</dd></div>}
      <div className="grand"><dt>Total</dt><dd>{rupees(totals.grandTotal - totals.codFee + cod)}</dd></div>
    </dl>
  );
}
