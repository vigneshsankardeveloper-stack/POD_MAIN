"use client";
import { useState } from "react";
import { storeApi } from "@/lib/store";
import type { Order, OrderUnit } from "@/lib/types";

const REASONS: [string, string][] = [["wrong_size", "It doesn't fit, refund me"], ["size_exchange", "Swap for another size"], ["defect", "It is damaged or badly printed"], ["wrong_item", "I got the wrong item"]];
interface Line { reason: string; photoKeys: string[]; exchangeSkuId: string; sizes: { skuId: number; size: string }[] | null }
const START: Line = { reason: "", photoKeys: [], exchangeSkuId: "", sizes: null };

export default function ReturnForm({ items, path, onDone, onCancel }: { items: OrderUnit[]; path: string; onDone: (order: Order) => void; onCancel: () => void }) {
  const [lines, setLines] = useState<Record<number, Line>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (id: number, change: Partial<Line>) => setLines((cur) => ({ ...cur, [id]: { ...START, ...cur[id], ...change } }));
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await work(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const pick = (id: number, reason: string) => {
    set(id, { reason });
    if (reason === "size_exchange" && !lines[id]?.sizes) void run(async () => set(id, { sizes: await storeApi(`${path}/items/${id}/sizes`) }));
  };
  const addPhotos = (id: number, files: File[]) => run(async () => {
    const keys: string[] = [];
    for (const file of files.slice(0, 5)) keys.push((await storeApi<{ key: string }>("/returns/photos", { method: "POST", body: file })).key);
    set(id, { photoKeys: keys });
  });
  const chosen = Object.entries(lines).filter(([, l]) => l.reason);
  const send = () => run(async () => {
    onDone(await storeApi<Order>(`${path}/returns`, { method: "POST", body: { items: chosen.map(([id, l]) => ({ orderItemId: Number(id), reason: l.reason, photoKeys: l.photoKeys, exchangeSkuId: Number(l.exchangeSkuId) || null })) } }));
  });

  return (
    <form className="form return-form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <h2>Return or exchange</h2>
      {items.map((i) => {
        const line = lines[i.orderItemId] || START;
        return (
          <fieldset key={i.orderItemId}>
            <label>{i.title}, {[i.variant?.productType, i.variant?.colour, i.variant?.size].filter(Boolean).join(", ")}
              <select value={line.reason} onChange={(e) => pick(i.orderItemId, e.target.value)}><option value="">Keep this item</option>{REASONS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
            </label>
            {line.reason === "size_exchange" && line.sizes && (line.sizes.length ? (
              <label>New size<select value={line.exchangeSkuId} onChange={(e) => set(i.orderItemId, { exchangeSkuId: e.target.value })} required><option value="">Choose a size</option>{line.sizes.map((s) => <option key={s.skuId} value={s.skuId}>{s.size}</option>)}</select></label>
            ) : <p className="small warn">No other size is in stock at the same price. You can ask for a refund instead.</p>)}
            {["defect", "wrong_item"].includes(line.reason) && <label>Photos of the problem<input type="file" accept="image/png,image/jpeg,image/webp" multiple required={!line.photoKeys.length} onChange={(e) => addPhotos(i.orderItemId, [...(e.target.files || [])])} />{line.photoKeys.length > 0 && <span className="small ok">{line.photoKeys.length} added</span>}</label>}
          </fieldset>
        );
      })}
      {error && <p className="small error" role="alert">{error}</p>}
      <div className="form-links"><button className="btn" disabled={busy || !chosen.length}>{busy ? "Please wait…" : "Send request"}</button><button type="button" className="link" onClick={onCancel}>Not now</button></div>
    </form>
  );
}
