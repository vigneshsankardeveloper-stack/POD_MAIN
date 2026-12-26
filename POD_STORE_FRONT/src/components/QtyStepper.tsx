"use client";

const MAX = 10; // the back end accepts 1 to 10 per line

export default function QtyStepper({ value, onChange, label }: { value: number; onChange: (qty: number) => void; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= 1} aria-label="One fewer">−</button>
      <span aria-live="polite">{value}</span>
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= MAX} aria-label="One more">+</button>
    </div>
  );
}
