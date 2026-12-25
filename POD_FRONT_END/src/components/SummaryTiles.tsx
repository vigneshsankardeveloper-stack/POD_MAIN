import Icon from "@/components/Icon";

export interface SummaryTile { label: string; value: string | number; icon: string; tone: "green" | "rose" | "blush" | "sage" }

// Row of figures above a table (same tiles as the dashboard).
export default function SummaryTiles({ tiles }: { tiles: SummaryTile[] }) {
  return (
    <section className="form-section">
      <div className="card-tiles">
        {tiles.map((tile) => (
          <div key={tile.label} className="card-tile">
            <span className={`tile-icon tone-${tile.tone}`}><Icon name={tile.icon} size={16} strokeWidth={1.8} /></span>
            <div className="tile-text">
              <small>{tile.label}</small>
              <strong title={String(tile.value)}>{tile.value}</strong>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
