// The small part of Markdown that admin pages use: headings, lists, paragraphs, **bold**, *italic* and [links](/x).
// It returns plain data that <Markdown> turns into elements, so HTML in a page body is always shown as text.
export type Inline = { kind: "text" | "bold" | "italic"; text: string } | { kind: "link"; text: string; href: string };
export type Block = { kind: "h2" | "h3" | "p"; lines: Inline[][] } | { kind: "ul" | "ol"; lines: Inline[][] };

/** A link the store may show: a path on this site, or http(s), mailto and tel. Anything else (javascript: ...) is null. */
export const safeHref = (link?: string | null) => {
  const href = String(link || "").trim();
  return /^\/(?![/\\])/.test(href) || /^#/.test(href) || /^(https?:\/\/|mailto:|tel:)/i.test(href) ? href : null;
};

export const inline = (text: string): Inline[] => {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(/\*\*(.+?)\*\*|\*([^*\s][^*]*)\*|\[([^\]]+)\]\(([^()\s]+)\)/g)) {
    const href = safeHref(m[4]);
    if (m[3] && !href) continue; // unsafe link: leave it as typed
    if (m.index > last) out.push({ kind: "text", text: text.slice(last, m.index) });
    out.push(m[1] ? { kind: "bold", text: m[1] } : m[2] ? { kind: "italic", text: m[2] } : { kind: "link", text: m[3], href: href as string });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
};

export const parseMarkdown = (source?: string | null): Block[] => {
  const blocks: Block[] = [];
  let open: Block | null = null; // the paragraph or list the next line may continue
  const add = (kind: Block["kind"], line: string) => {
    if (open?.kind === kind) open.lines.push(inline(line));
    else blocks.push((open = { kind, lines: [inline(line)] } as Block));
  };
  for (const raw of String(source || "").replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    const bullet = line.match(/^[-*]\s+(.+)$/);
    const numbered = line.match(/^\d+[.)]\s+(.+)$/);
    if (!line) open = null;
    else if (heading) { open = null; add(heading[1].length > 2 ? "h3" : "h2", heading[2]); open = null; }
    else if (bullet) add("ul", bullet[1]);
    else if (numbered) add("ol", numbered[1]);
    else add("p", line);
  }
  return blocks;
};
