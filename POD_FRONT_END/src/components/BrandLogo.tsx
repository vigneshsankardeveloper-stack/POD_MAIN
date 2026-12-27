// The full Shunya logo: lotus + wordmark. "cream" sits on dark panels. "dark" is for the menu and page backgrounds:
// it shows the dark wordmark on the light theme and swaps to the cream one on the dark theme.
export default function BrandLogo({ tone = "dark", height = 40, className = "" }: { tone?: "dark" | "cream"; height?: number; className?: string }) {
  const style = { height, width: "auto" };
  if (tone === "cream") return <img className={`brand-logo ${className}`.trim()} src="/brand/shunya-logo-cream.svg" height={height} style={style} alt="Shunya" draggable={false} />;
  return (
    <span className={`brand-logo-auto ${className}`.trim()}>
      <img className="brand-logo logo-on-light" src="/brand/shunya-logo-dark.svg" height={height} style={style} alt="Shunya" draggable={false} />
      <img className="brand-logo logo-on-dark" src="/brand/shunya-logo-cream.svg" height={height} style={style} alt="" aria-hidden="true" draggable={false} />
    </span>
  );
}
