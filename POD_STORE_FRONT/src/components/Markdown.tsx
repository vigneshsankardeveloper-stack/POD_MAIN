import { Fragment } from "react";
import { parseMarkdown, type Inline } from "@/lib/markdown";
import SmartLink from "./SmartLink";

const show = (parts: Inline[]) => parts.map((part, i) => {
  if (part.kind === "bold") return <strong key={i}>{part.text}</strong>;
  if (part.kind === "italic") return <em key={i}>{part.text}</em>;
  if (part.kind === "link") return <SmartLink key={i} href={part.href}>{part.text}</SmartLink>;
  return part.text;
});

export default function Markdown({ text }: { text?: string | null }) {
  return parseMarkdown(text).map((block, i) => {
    if (block.kind === "ul" || block.kind === "ol") {
      const List = block.kind;
      return <List key={i}>{block.lines.map((line, j) => <li key={j}>{show(line)}</li>)}</List>;
    }
    const Tag = block.kind;
    return <Tag key={i}>{block.lines.map((line, j) => <Fragment key={j}>{j > 0 && <br />}{show(line)}</Fragment>)}</Tag>;
  });
}
