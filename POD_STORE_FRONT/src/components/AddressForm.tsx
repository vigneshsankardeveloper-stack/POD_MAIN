"use client";
import { useState, type FormEvent } from "react";
import { STATES } from "@/lib/orders";
import type { AddressFields } from "@/lib/types";

const EMPTY: AddressFields = { name: "", phone: "", line1: "", line2: "", landmark: "", city: "", stateCode: "", pincode: "" };

export default function AddressForm({ start, submitLabel, onSubmit, onCancel }: { start?: Partial<AddressFields>; submitLabel: string; onSubmit: (address: AddressFields) => Promise<void>; onCancel?: () => void }) {
  const [a, setA] = useState<AddressFields>({ ...EMPTY, ...start });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = (key: keyof AddressFields, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className={props.className}>{label}<input {...props} className={undefined} value={a[key] || ""} onChange={(e) => setA({ ...a, [key]: e.target.value })} /></label>
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try { await onSubmit(a); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <form className="form form-grid" onSubmit={submit}>
      {input("name", "Full name", { autoComplete: "name", required: true, maxLength: 150 })}
      {input("phone", "Phone for delivery", { type: "tel", autoComplete: "tel", required: true })}
      {input("line1", "House number and street", { className: "wide", autoComplete: "address-line1", required: true, maxLength: 200 })}
      {input("line2", "Area (optional)", { autoComplete: "address-line2", maxLength: 200 })}
      {input("landmark", "Landmark (optional)", { maxLength: 150 })}
      {input("pincode", "Pincode", { inputMode: "numeric", autoComplete: "postal-code", pattern: "\\d{6}", title: "6 digits", required: true, maxLength: 6 })}
      {input("city", "City", { autoComplete: "address-level2", required: true, maxLength: 100 })}
      <label className="wide">State
        <select value={a.stateCode} onChange={(e) => setA({ ...a, stateCode: e.target.value })} required autoComplete="address-level1">
          <option value="">Choose your state</option>
          {STATES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </label>
      {error && <p className="small error wide" role="alert">{error}</p>}
      <div className="form-links wide">
        <button className="btn" disabled={busy}>{busy ? "Saving…" : submitLabel}</button>
        {onCancel && <button type="button" className="link" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
