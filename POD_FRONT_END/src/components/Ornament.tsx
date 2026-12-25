// Decorative artwork from public/decor (lotus dividers, arches, corners, badges). Always hidden from screen readers.
export default function Ornament({ name, className = "", width, height }: { name: string; className?: string; width?: number; height?: number }) {
  return <img className={`ornament ${className}`.trim()} src={`/decor/${name}.webp`} width={width} height={height} alt="" aria-hidden="true" draggable={false} loading="lazy" />;
}
