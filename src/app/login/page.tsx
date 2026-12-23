"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import PasswordInput from "@/components/PasswordInput";
import OtpInput, { OTP_LENGTH } from "@/components/OtpInput";
import LotusMark from "@/components/LotusMark";
import AuthHero from "@/components/AuthHero";
import LotusBackdrop from "@/components/LotusBackdrop";
import Link from "next/link";
import Icon from "@/components/Icon";

// Step 1: username + password -> code emailed. Step 2: 6-digit code (valid 5 minutes).
export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState("password");
  const [userName, setUserName] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!expiresAt) return undefined;
    const tick = () => setSecondsLeft(Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  const requestCode = async (event: any) => {
    event?.preventDefault();
    setError("");
    if (!userName.trim() || !password) {
      setError("Enter your username and password");
      return;
    }
    setBusy(true);
    try {
      const result = await api("/auth/login", { method: "POST", body: { userName: userName.trim(), password } });
      setSentTo(result.message || "");
      setExpiresAt(result.expiresAt);
      setOtp("");
      setStep("otp");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async (event: any) => {
    event.preventDefault();
    setError("");
    if (!/^\d{6}$/.test(otp)) {
      setError(`Enter all ${OTP_LENGTH} digits`);
      return;
    }
    setBusy(true);
    try {
      const result = await api("/auth/verify-otp", { method: "POST", body: { userName: userName.trim(), otp } });
      setPassword("");
      router.replace(result.initialRoute && result.initialRoute !== "/" ? result.initialRoute : "/dashboard");
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="login-page">
      <LotusBackdrop />
      <div className="auth-frame">
      <AuthHero />
      <div className="login-card">
        <div className="brand brand-lg">
          <LotusMark size={40} />
          <span>SHUNYA</span>
        </div>

        {/* Two steps: password, then the emailed code */}
        <ol className="auth-steps" aria-label="Login steps">
          <li className={step === "password" ? "current" : "done"}>
            <span>{step === "password" ? "1" : <Icon name="check" size={11} strokeWidth={3} />}</span>Password
          </li>
          <li className={step === "password" ? "" : "current"}><span>2</span>Email code</li>
        </ol>

        {step === "password" ? (
          <form onSubmit={requestCode} noValidate>
            <h1>Welcome back</h1>
            <p className="muted">Log in to SHUNYA. We'll email you a code to finish.</p>
            <label className="field">
              <span>Username</span>
              <div className="input-wrap has-icon">
                <span className="input-icon"><Icon name="user" size={16} strokeWidth={1.7} /></span>
                <input autoFocus autoComplete="username" placeholder="Enter your username" value={userName} onChange={(e) => setUserName(e.target.value)} />
              </div>
            </label>
            <label className="field">
              <span>Password</span>
              <div className="input-wrap has-icon">
                <span className="input-icon"><Icon name="lock" size={16} strokeWidth={1.7} /></span>
                <PasswordInput autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(e: any) => setPassword(e.target.value)} />
              </div>
            </label>
            <div className="field-link">
              <Link className="link" href={`/forgot-password${userName.trim() ? `?userName=${encodeURIComponent(userName.trim())}` : ""}`}>
                Forgot password?
              </Link>
            </div>
            {error && <div className="alert alert-error">{error}</div>}
            <button className="btn btn-primary btn-block btn-auth" disabled={busy}>
              {busy ? <span className="spinner" aria-hidden="true" /> : null}
              {busy ? "Sending code…" : "Continue"}
              {!busy && <Icon name="chevronRight" size={16} strokeWidth={2.2} />}
            </button>
          </form>
        ) : (
          <form onSubmit={verifyCode} noValidate>
            <span className="form-badge"><Icon name="mail" size={20} strokeWidth={1.7} /></span>
            <h1>Check your email</h1>
            <p className="muted">{sentTo}</p>
            <div className="field">
              <span>6-digit code</span>
              <OtpInput value={otp} onChange={(next) => { setOtp(next); setError(""); }} autoFocus hasError={Boolean(error)} />
            </div>
            <p className={`timer${secondsLeft === 0 ? " expired" : ""}`}>
              {secondsLeft > 0 ? `Code expires in ${minutes}:${seconds}` : "Code expired. Send a new one."}
            </p>
            {error && <div className="alert alert-error">{error}</div>}
            <button className="btn btn-primary btn-block btn-auth" disabled={busy || secondsLeft === 0 || otp.length !== OTP_LENGTH}>
              {busy ? <span className="spinner" aria-hidden="true" /> : null}
              {busy ? "Checking…" : "Verify & log in"}
              {!busy && <Icon name="chevronRight" size={16} strokeWidth={2.2} />}
            </button>
            <div className="login-links">
              <button type="button" className="link" onClick={requestCode} disabled={busy}>Send a new code</button>
              <button type="button" className="link" onClick={() => { setStep("password"); setError(""); }}>Back</button>
            </div>
          </form>
        )}
        <p className="auth-note"><Icon name="shieldCheck" size={14} strokeWidth={1.8} />Protected by two-step email verification</p>
      </div>
      </div>
    </div>
  );
}
