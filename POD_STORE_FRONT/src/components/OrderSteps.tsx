// How far an order has got, as five steps with their dates. Nothing for an order that is cancelled or sent back.
import { dayShort, statusText, STEPS, stepOf } from "@/lib/orders";
import type { TrackedOrder } from "@/lib/types";
import Icon from "./Icon";

const DELIVERED = new Set(["delivered", "completed"]);

export default function OrderSteps({ order }: { order: Pick<TrackedOrder, "status" | "placedAt" | "shipments"> }) {
  const at = DELIVERED.has(order.status) ? STEPS.length : stepOf(order.status);
  if (at < 0) return null;
  const eta = order.shipments.find((s) => s.eta && s.status !== "delivered")?.eta;
  const sent = order.shipments.flatMap((s) => s.history).find((h) => h.status === "shipped")?.at;
  const arrived = at === STEPS.length && order.shipments.findLast((s) => s.deliveredAt)?.deliveredAt;
  const dates = [dayShort(order.placedAt), "", "", sent ? `${at === 3 ? "Since " : ""}${dayShort(sent)}` : "", arrived ? dayShort(arrived) : eta ? `By ${dayShort(eta)}` : ""];
  return (
    <ol className="now-steps" aria-label="Order progress">
      {STEPS.map((step, i) => (
        <li key={step} className={i > at ? "todo" : ""} aria-current={i === at ? "step" : undefined}>
          <span>{i === at ? <Icon name="package-location" size={32} /> : i < at && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}</span>
          <strong>{i === at && i > 0 && order.status !== "shipped" ? statusText(order.status.split("+")[0]) : step}</strong>
          {dates[i] && <small>{dates[i]}</small>}
        </li>
      ))}
    </ol>
  );
}
