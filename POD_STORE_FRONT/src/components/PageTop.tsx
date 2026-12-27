// The rounded blush banner that opens a page, with a mandala turning in its corner. The last word of the title is in rose.
import type { ReactNode } from "react";

export default function PageTop({ title, text, crumb, children }: { title: string; text?: string | null; crumb?: ReactNode; children?: ReactNode }) {
  const name = title.trim();
  const at = name.lastIndexOf(" ") + 1;
  return (
    <header className="page-top">
      {crumb && <nav className="crumbs small" aria-label="Breadcrumb">{crumb}</nav>}
      <h1>{name.slice(0, at)}<em>{name.slice(at)}</em></h1>
      {text && <p>{text}</p>}
      {children}
    </header>
  );
}
