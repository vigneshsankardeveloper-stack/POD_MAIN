// The Shunya lotus mark (public/brand/shunya-mark.svg). Decorative: the name beside it carries the meaning.
export default function LotusMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return <img className={`lotus-mark ${className}`.trim()} src="/brand/shunya-mark.svg" width={size} height={size} alt="" aria-hidden="true" draggable={false} />;
}
