import LotusMark from "@/components/LotusMark";

// Small loading indicator: the lotus breathing inside a turning rose ring.
// size is the ring's diameter in px; label is read out to screen readers (and shown unless hideLabel).
export default function Loader({ size = 44, label = "Loading…", hideLabel = false, className = "" }) {
  return (
    <span className={`loader ${className}`.trim()} role="status" aria-live="polite">
      <span className="loader-ring" style={{ width: size, height: size }}>
        <LotusMark size={Math.round(size * 0.68)} className="loader-lotus" />
      </span>
      <span className={hideLabel ? "sr-only" : "loader-label"}>{label}</span>
    </span>
  );
}
