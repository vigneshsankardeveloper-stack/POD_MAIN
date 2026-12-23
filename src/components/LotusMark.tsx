// The POD lotus logo (public/brand: transparent PNG cut from the brand artwork).
// Decorative: the "POD Admin" text next to it carries the name.
export default function LotusMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  const src = size <= 64 ? "/brand/lotus-128.png" : "/brand/lotus.png";
  return <img className={`lotus-mark ${className}`.trim()} src={src} width={size} height={size} alt="" aria-hidden="true" draggable={false} />;
}
