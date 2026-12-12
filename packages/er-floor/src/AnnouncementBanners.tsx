export interface AnnouncementBanner {
  id: string;
  severity: "INFO" | "WARNING" | "CRITICAL" | string;
  body: string;
  target?: string;
}

export function AnnouncementBanners({
  items,
  onAck,
}: {
  items: AnnouncementBanner[];
  onAck: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="ls-banner-stack" aria-live="polite">
      {items.map((item) => (
        <div key={item.id} className={`ls-banner ls-banner--${item.severity}`}>
          <span>
            <strong>{item.severity}</strong>
            {item.target && item.target !== "ALL" ? ` · ${item.target}` : ""} — {item.body}
          </span>
          {item.severity === "CRITICAL" ? (
            <button type="button" onClick={() => onAck(item.id)}>
              Acknowledge
            </button>
          ) : (
            <button type="button" onClick={() => onAck(item.id)}>
              Dismiss
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
