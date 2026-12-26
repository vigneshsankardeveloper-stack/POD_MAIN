"use client";
import { useState, type ChangeEvent } from "react";
import { storeApi } from "@/lib/store";
import type { Shopper } from "@/lib/types";
import { useAccount } from "./AccountProvider";

const MAX_MB = 8; // the most the shop accepts

// Only the shopper can see their photo: the shop sends it to nobody else.
export default function ProfilePhoto({ photo, onRemoved, children }: { photo: string | null; onRemoved: (text: string, undo: () => void) => void; children: React.ReactNode }) {
  const { setShopper } = useAccount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await work(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const send = (file: File) => run(async () => {
    if (file.size > MAX_MB * 1048576) throw new Error(`Choose a photo smaller than ${MAX_MB} MB`);
    setShopper(await storeApi<Shopper>("/profile/photo", { method: "POST", body: file }));
  });
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // so the same file can be chosen again
    if (file) void send(file);
  };
  const remove = () => run(async () => {
    const copy = await fetch(photo!).then((r) => (r.ok ? r.blob() : null), () => null);
    setShopper(await storeApi<Shopper>("/profile/photo", { method: "DELETE" }));
    if (copy) onRemoved("Photo removed", () => void send(new File([copy], "photo", { type: copy.type })));
  });

  return (
    <div className="who">
      {photo ? <img className="avatar" src={photo} alt="Your profile photo" width={150} height={150} /> : (
        <svg className="avatar" viewBox="0 0 240 240" role="img" aria-label="No profile photo yet"><path fill="#f0cfc6" d="M0 0h240v240H0z" /><circle cx="120" cy="96" r="40" fill="#fffaf6" /><path d="M42 240c0-54 34-82 78-82s78 28 78 82z" fill="#fffaf6" /></svg>
      )}
      <div>
        {children}
        <div className="form-links">
          <label className="link photo-pick">{busy ? "Please wait…" : photo ? "Change photo" : "Add a photo"}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={pick} /></label>
          {photo && <button type="button" className="link" disabled={busy} onClick={remove}>Remove photo</button>}
        </div>
        {error && <p className="small error" role="alert">{error}</p>}
      </div>
    </div>
  );
}
