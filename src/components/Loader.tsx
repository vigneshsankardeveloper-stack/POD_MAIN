import LotusMark from "@/components/LotusMark";

// Small loading indicator: the lotus breathing inside a turning rose ring. Icon only, no visible text.
// size is the ring's diameter in px; label is read out to screen readers only.
export default function Loader({ size = 44, label = "Loading…", className = "" }: { size?: number; label?: string; className?: string }) {
  return (
    <span className={`loader ${className}`.trim()} role="status" aria-live="polite">
      <span className="loader-ring" style={{ width: size, height: size }}>
        <LotusMark size={Math.round(size * 0.68)} className="loader-lotus" />
      </span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
