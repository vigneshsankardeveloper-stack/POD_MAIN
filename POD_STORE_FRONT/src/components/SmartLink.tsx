import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { safeHref } from "@/lib/markdown";

type Props = Omit<ComponentProps<"a">, "href"> & { href?: string | null; children: ReactNode };

// A link typed in the admin: a page of this store, or an outside address in a new tab. An unusable link is plain text.
export default function SmartLink({ href, children, ...rest }: Props) {
  const to = safeHref(href);
  if (!to) return <span className={rest.className}>{children}</span>;
  if (to.startsWith("/")) return <Link href={to} {...rest}>{children}</Link>;
  const outside = /^https?:/i.test(to);
  return <a href={to} {...rest} {...(outside ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{children}</a>;
}
