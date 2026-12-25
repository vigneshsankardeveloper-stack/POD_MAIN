"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import AuthHero from "@/components/AuthHero";
import LotusBackdrop from "@/components/LotusBackdrop";
import LotusMark from "@/components/LotusMark";
import PasswordInput from "@/components/PasswordInput";
import OtpInput, { OTP_LENGTH } from "@/components/OtpInput";

const MIN_PASSWORD_LENGTH = 10;
const STEPS = [
  { key: "request", label: "Username" },
  { key: "verify", label: "Verify code" },
  { key: "password", label: "New password" },
];

// Counts down to `until` (a Date or ISO string). Returns seconds left.
function useCountdown(until: Date | string | null) {
  const [secondsLeft, setSecondsLeft] = useState(0);
  useEffect(() => {
    if (!until) return undefined;
    const tick = () => setSecondsLeft(Math.max(0, Math.round((new Date(until).getTime() - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);
  return secondsLeft;
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

// 1. username -> code emailed. 2. code verified on its own. 3. only then: new password. 4. done.
export default function ForgotPasswordPage() {
  const [step, setStep] = useState("request");
  const [userName, setUserName] = useState("");
  const [otp, setOtp] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [codeExpiresAt, setCodeExpiresAt] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState("");
  const [ticketExpiresAt, setTicketExpiresAt] = useState<Date | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const codeSecondsLeft = useCountdown(codeExpiresAt);
  const ticketSecondsLeft = useCountdown(ticketExpiresAt);

  // Username typed on the login page comes in as ?userName=
  useEffect(() => {
    const fromLogin = new URLSearchParams(window.location.search).get("userName");
    if (fromLogin) setUserName(fromLogin);
  }, []);

  const goTo = (next: any) => {
    setError("");
    setErrors({});
    setStep(next);
  };

  const requestCode = async (event: any) => {
    event?.preventDefault();
    setError("");
    if (!userName.trim()) {
      setError("Enter your username");
      return;
    }
    setBusy(true);
    try {
      const result = await api("/auth/forgot-password", { method: "POST", body: { userName: userName.trim() } });
      setSentTo(result.message || "");
      setCodeExpiresAt(result.expiresAt);
      setOtp("");
      goTo("verify");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async (event: any) => {
    event.preventDefault();
    setError("");
    if (otp.length !== OTP_LENGTH) {
      setError(`Enter all ${OTP_LENGTH} digits`);
      return;
    }
    setBusy(true);
    try {
      const result = await api("/auth/verify-reset-code", { method: "POST", body: { userName: userName.trim(), otp } });
      setResetToken(result.resetToken);
      setTicketExpiresAt(new Date(Date.now() + result.expiresInSeconds * 1000));
      goTo("password");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const savePassword = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const found: Record<string, string> = {};
    if (!password) found.password = "Enter a new password";
    else if (password.length < MIN_PASSWORD_LENGTH) found.password = `At least ${MIN_PASSWORD_LENGTH} characters`;
    if (password && confirmPassword !== password) found.confirmPassword = "Passwords do not match";
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      await api("/auth/reset-password", { method: "POST", body: { resetToken, password } });
      setPassword("");
      setConfirmPassword("");
      setResetToken("");
      goTo("done");
    } catch (err) {
      // Expired or already-used ticket: the message tells the user to start again.
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const restart = () => {
    setOtp("");
    setResetToken("");
    setPassword("");
    setConfirmPassword("");
    goTo("request");
  };

  const fieldClass = (name: string) => `field${errors[name] ? " has-error" : ""}`;
  const clearError = (name: string) => errors[name] && setErrors((prev) => ({ ...prev, [name]: undefined }));
  const stepIndex = STEPS.findIndex((s) => s.key === step);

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

        {step !== "done" && (
          <ol className="stepper" aria-label="Password reset steps">
            {STEPS.map((s, index) => (
              <li key={s.key} className={index < stepIndex ? "done" : index === stepIndex ? "current" : ""} aria-current={index === stepIndex ? "step" : undefined}>
                <span className="step-dot">{index < stepIndex ? "✓" : index + 1}</span>
                <span className="step-label">{s.label}</span>
              </li>
            ))}
          </ol>
        )}

        {step === "request" && (
          <form onSubmit={requestCode} noValidate>
            <h1>Reset password</h1>
            <p className="muted">Enter your username. We'll email you a 6-digit code.</p>
            <label className="field">
              <span>Username</span>
              <input autoFocus autoComplete="username" value={userName} onChange={(e) => setUserName(e.target.value)} />
            </label>
            {error && <div className="alert alert-error">{error}</div>}
            <button className="btn btn-primary btn-block" disabled={busy}>
              {busy ? "Sending code…" : "Send code"}
            </button>
            <div className="login-links">
              <Link className="link" href="/login">Back to log in</Link>
            </div>
          </form>
        )}

        {step === "verify" && (
          <form onSubmit={verifyCode} noValidate>
            <h1>Verify code</h1>
            <p className="muted">{sentTo}</p>
            <div className="field">
              <span>6-digit code</span>
              <OtpInput value={otp} onChange={(next) => { setOtp(next); setError(""); }} autoFocus hasError={Boolean(error)} />
            </div>
            <p className={`timer${codeSecondsLeft === 0 ? " expired" : ""}`}>
              {codeSecondsLeft > 0 ? `Code expires in ${clock(codeSecondsLeft)}` : "Code expired. Send a new one."}
            </p>
            {error && <div className="alert alert-error">{error}</div>}
            <button className="btn btn-primary btn-block" disabled={busy || codeSecondsLeft === 0 || otp.length !== OTP_LENGTH}>
              {busy ? "Checking…" : "Verify code"}
            </button>
            <div className="login-links">
              <button type="button" className="link" onClick={requestCode} disabled={busy}>Send a new code</button>
              <button type="button" className="link" onClick={restart}>Change username</button>
            </div>
          </form>
        )}

        {step === "password" && (
          <form onSubmit={savePassword} noValidate>
            <div className="verified-chip">✓ Code verified for <strong>{userName.trim()}</strong></div>
            <h1>New password</h1>
            <p className="muted">
              {ticketSecondsLeft > 0
                ? `Set your new password within ${clock(ticketSecondsLeft)}.`
                : "Time is up. Start again to get a new code."}
            </p>
            <label className={fieldClass("password")}>
              <span>New password</span>
              <PasswordInput autoFocus autoComplete="new-password" value={password} onChange={(e: any) => { setPassword(e.target.value); clearError("password"); }} />
              {errors.password ? <small className="error-text">{errors.password}</small> : <small className="muted">At least {MIN_PASSWORD_LENGTH} characters</small>}
            </label>
            <label className={fieldClass("confirmPassword")}>
              <span>Confirm new password</span>
              <PasswordInput autoComplete="new-password" value={confirmPassword} onChange={(e: any) => { setConfirmPassword(e.target.value); clearError("confirmPassword"); }} />
              {errors.confirmPassword && <small className="error-text">{errors.confirmPassword}</small>}
            </label>
            {error && <div className="alert alert-error">{error}</div>}
            <button className="btn btn-primary btn-block" disabled={busy || ticketSecondsLeft === 0}>
              {busy ? "Saving…" : "Change password"}
            </button>
            <div className="login-links">
              <button type="button" className="link" onClick={restart}>Start again</button>
              <Link className="link" href="/login">Back to log in</Link>
            </div>
          </form>
        )}

        {step === "done" && (
          <div className="done-card">
            <h1>Password changed</h1>
            <p className="muted">You can now log in as <strong>{userName.trim()}</strong> with your new password.</p>
            <Link className="btn btn-primary btn-block" href="/login">Go to log in</Link>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
