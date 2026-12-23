export function StatusLegend() {
  return (
    <p className="ls-legend">
      <span>
        <i style={{ background: "var(--ls-available)" }} /> Available
      </span>
      <span>
        <i style={{ background: "var(--ls-critical)" }} /> Occupied · critical
      </span>
      <span>
        <i style={{ background: "var(--ls-urgent)" }} /> Occupied · urgent
      </span>
      <span>
        <i style={{ background: "var(--ls-stable)" }} /> Occupied · stable
      </span>
      <span>
        <i style={{ background: "repeating-linear-gradient(45deg,#f0b429 0 4px,#7a5a10 4px 8px)" }} /> Needs
        cleaning
      </span>
    </p>
  );
}
