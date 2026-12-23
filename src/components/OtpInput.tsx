"use client";

import { useRef, type KeyboardEvent } from "react";

export const OTP_LENGTH = 6;

// Six boxes, one digit each. `value` is a string of 0–6 digits.
// Typing moves to the next box, Backspace goes back, and pasting a code fills every box.
export default function OtpInput({ value, onChange, autoFocus = false, disabled = false, hasError = false }: { value: string; onChange: (value: string) => void; autoFocus?: boolean; disabled?: boolean; hasError?: boolean }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  // Latest value, updated before focus moves: focus handlers can run before React re-renders.
  const valueRef = useRef(value);
  valueRef.current = value;

  const emit = (next: string) => {
    valueRef.current = next;
    onChange(next);
  };

  const focusBox = (index: number) => {
    const box = refs.current[Math.max(0, Math.min(OTP_LENGTH - 1, index))];
    if (box) {
      box.focus();
      box.select();
    }
  };

  // Writes digits starting at `index` (one typed digit, or several from paste/autofill).
  const writeDigits = (index: number, text: string) => {
    const digits = String(text).replace(/\D/g, "");
    if (!digits) return;
    const current = valueRef.current;
    const start = Math.min(index, current.length);
    const next = (current.slice(0, start) + digits + current.slice(start + digits.length)).slice(0, OTP_LENGTH);
    emit(next);
    focusBox(Math.min(start + digits.length, OTP_LENGTH - 1));
  };

  const handleKeyDown = (index: number) => (event: KeyboardEvent) => {
    if (event.key === "Backspace") {
      event.preventDefault();
      const current = valueRef.current;
      if (current[index]) {
        emit(current.slice(0, index) + current.slice(index + 1));
      } else if (index > 0) {
        emit(current.slice(0, index - 1) + current.slice(index));
        focusBox(index - 1);
      }
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusBox(index - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      focusBox(index + 1);
    } else if (event.key.length === 1 && !/\d/.test(event.key) && !event.metaKey && !event.ctrlKey) {
      event.preventDefault(); // digits only
    }
  };

  return (
    <div className={`otp-boxes${hasError ? " has-error" : ""}`} role="group" aria-label="6-digit code">
      {Array.from({ length: OTP_LENGTH }, (_, index) => (
        <input
          key={index}
          ref={(element) => {
            refs.current[index] = element;
          }}
          value={value[index] || ""}
          className={value[index] ? "filled" : undefined}
          onChange={(event) => writeDigits(index, event.target.value.replace(value[index] || "", "") || event.target.value)}
          onKeyDown={handleKeyDown(index)}
          onPaste={(event) => {
            event.preventDefault();
            writeDigits(index, event.clipboardData.getData("text"));
          }}
          onFocus={(event) => {
            // Don't leave gaps: jump to the first empty box.
            if (index > valueRef.current.length) focusBox(valueRef.current.length);
            else event.target.select();
          }}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          autoFocus={autoFocus && index === 0}
          disabled={disabled}
          aria-label={`Digit ${index + 1} of ${OTP_LENGTH}`}
        />
      ))}
    </div>
  );
}
