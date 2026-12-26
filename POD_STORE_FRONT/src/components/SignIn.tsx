"use client";
// Phone number, then the 6-digit code sent to it. No password and no separate sign-up.
import { useState, type FormEvent } from "react";
import { storeApi } from "@/lib/store";
import type { Shopper } from "@/lib/types";
import { useAccount } from "./AccountProvider";

export default function SignIn({ onDone }: { onDone?: () => void }) {
  const { setShopper } = useAccount();
  const [phone, setPhone] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [testCode, setTestCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await work(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const send = (e?: FormEvent) => {
    e?.preventDefault();
    void run(async () => {
      const answer = await storeApi<{ testCode?: string }>("/auth/code", { method: "POST", body: { phone } });
      setTestCode(answer.testCode || "");
      setCode("");
      setSent(true);
    });
  };
  const verify = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      setShopper(await storeApi<Shopper>("/auth/verify", { method: "POST", body: { phone, code } }));
      onDone?.();
    });
  };

  return sent ? (
    <form className="form" onSubmit={verify}>
      <label>Code sent to {phone}
        <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" spellCheck={false} pattern="\d{6}" required autoFocus />
      </label>
      {testCode && <p className="small muted">Test mode, no message is sent. Your code is <strong>{testCode}</strong></p>}
      {error && <p className="small error" role="alert">{error}</p>}
      <button className="btn" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Continue"}</button>
      <div className="form-links">
        <button type="button" className="link small" disabled={busy} onClick={() => send()}>Send a new code</button>
        <button type="button" className="link small" onClick={() => { setSent(false); setError(""); }}>Change number</button>
      </div>
    </form>
  ) : (
    <form className="form" onSubmit={send}>
      <label>Mobile number
        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel-national" inputMode="tel" placeholder="10-digit number" required />
      </label>
      {error && <p className="small error" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? "Sending…" : "Send code"}</button>
    </form>
  );
}
