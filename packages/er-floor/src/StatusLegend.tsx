export function StatusLegend() {
  return (
    <p className="ls-legend">
      <span>
        <i className="ls-swatch ls-swatch--available" /> Available
      </span>
      <span>
        <i className="ls-swatch ls-swatch--critical" /> Occupied · critical
      </span>
      <span>
        <i className="ls-swatch ls-swatch--urgent" /> Occupied · urgent
      </span>
      <span>
        <i className="ls-swatch ls-swatch--stable" /> Occupied · stable
      </span>
      <span>
        <i className="ls-swatch ls-swatch--cleaning" /> Needs cleaning
      </span>
      <span>
        <i className="ls-swatch ls-swatch--reserved" /> Reserved
      </span>
    </p>
  );
}
