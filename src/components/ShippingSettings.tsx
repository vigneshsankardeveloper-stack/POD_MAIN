"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { Row } from "@/lib/types";
import { api } from "@/lib/api";
import { rupees, toPaise } from "@/lib/format";
import Icon from "@/components/Icon";
import { useToast } from "@/components/ToastProvider";

// Shipping Rules page: what each order value pays, the gaps no rule covers, and the default fee for those gaps.
// Rules cover order values (after discounts) from minOrder (included) to below maxOrder (null: and above). Paise.
// The order totals use these in the backend: services/money.ts orderTotals.

// Settings rows the Settings page leaves out: the default fee lives here, and the other two are no longer used.
export const SHIPPING_KEYS = ["shipping.freeEnabled", "shipping.freeThreshold", "shipping.flatFee"];

const short = (paise: number) => rupees(paise).replace(/\.00$/, "");
export const rangeText = (min: number, max: number | null) => (max === null ? `${short(min)} and above` : `${short(min)} to below ${short(max)}`);
export const feeText = (fee: number) => (Number(fee) === 0 ? "Free" : short(Number(fee)));

// Active rules in order, and the order value ranges between them that no rule covers.
const coverage = (rules: Row[]) => {
  const active: Row[] = rules.filter((r) => r.isActive).map((r) => ({ ...r, min: Number(r.minOrder), max: r.maxOrder === null || r.maxOrder === undefined ? null : Number(r.maxOrder) })).sort((a, b) => a.min - b.min);
  const gaps: { min: number; max: number | null }[] = [];
  let from = 0;
  for (const r of active) {
    if (r.min > from) gaps.push({ min: from, max: r.min });
    from = r.max === null ? Infinity : Math.max(from, r.max);
  }
  if (from !== Infinity) gaps.push({ min: from, max: null });
  return { active, gaps };
};

export default function ShippingCoverage({ rules, canEdit }: { rules: Row[]; canEdit: boolean }) {
  const toast = useToast();
  const [saved, setSaved] = useState<number | null>(null);
  const [feeTextValue, setFeeTextValue] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api("/admin/shipping-default-fee")
      .then((r) => { setSaved(Number(r.data.fee)); setFeeTextValue(String(Number(r.data.fee) / 100)); })
      .catch((err) => toast.error("Could not load the default fee", err.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fee = toPaise(feeTextValue);
  const error = fee === null ? "Enter an amount" : !Number.isFinite(fee) || fee < 0 ? "Enter ₹0 or more" : "";
  const { active, gaps } = coverage(rules);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (error || fee === saved || saving) return;
    setSaving(true);
    try {
      await api("/admin/shipping-default-fee", { method: "PUT", body: { fee } });
      setSaved(fee);
      toast.success("Default shipping fee saved", `Orders no rule covers pay ${feeText(fee as number)}.`);
    } catch (err) {
      toast.error("Could not save the default fee", err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="form-section ship-card" onSubmit={save} noValidate>
      <h3 className="section-title"><Icon name="truck" size={19} strokeWidth={1.6} /><span>What customers pay</span></h3>
      <ul className="ship-coverage">
        {active.map((r) => <li key={r.shippingRuleId}><span>{rangeText(r.min, r.max)}</span><strong>{feeText(r.fee)}</strong><span className="muted">{r.name}</span></li>)}
        {gaps.map((g) => <li key={`gap-${g.min}`} className="ship-gap"><span>{rangeText(g.min, g.max)}</span><strong>{saved === null ? "…" : feeText(saved)}</strong><span className="muted">No rule: default fee</span></li>)}
      </ul>
      <p className="muted">Order value is counted after discounts. Free-shipping coupons make any order free.</p>
      <div className="ship-fields">
        <div className="ship-field">
          <label htmlFor="ship-default">Default fee (when no rule matches)</label>
          <span className="surcharge-input">
            <span>₹</span>
            <input id="ship-default" type="number" min={0} step="any" inputMode="decimal" value={feeTextValue} disabled={!canEdit || saved === null} aria-invalid={Boolean(error)} aria-describedby={error ? "ship-default-error" : undefined} onChange={(e) => setFeeTextValue(e.target.value)} />
          </span>
          {error && saved !== null && <span id="ship-default-error" className="ship-error">{error}</span>}
        </div>
      </div>
      <div className="ship-foot">
        <p aria-live="polite">{gaps.length ? `${gaps.length === 1 ? "One order value range has" : `${gaps.length} order value ranges have`} no rule and pay the default fee.` : "Every order value is covered by a rule."}</p>
        <button type="submit" className="btn btn-primary btn-pill" disabled={!canEdit || Boolean(error) || fee === saved || saving} title={canEdit ? undefined : "You cannot edit this"}>
          {saving ? "Saving…" : "Save default fee"}
        </button>
      </div>
    </form>
  );
}
