// A centred heading between two thin lines, each ending in a small dot.
export default function Ruled({ id, title, text, lotus }: { id?: string; title: string; text?: string; lotus?: boolean }) {
  return (
    <div className="ruled">
      <h2 id={id}>{lotus && <img src="/brand/lotus-small.webp" alt="" />}{title}</h2>
      {text && <p>{text}</p>}
    </div>
  );
}
