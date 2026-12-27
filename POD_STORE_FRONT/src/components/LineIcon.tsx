// Arrows and menu marks, which the brand artwork does not have.
const PATHS = {
  menu: "M5 9.5h14M5 14.5h14",
  close: "M6 6l12 12M18 6L6 18",
  right: "M4 12h15M13 6l6 6-6 6",
  pause: "M9.5 7v10M14.5 7v10",
  play: "M9 6.5l8.5 5.5L9 17.5z",
} as const;

export default function LineIcon({ name, size = 24 }: { name: keyof typeof PATHS; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}
