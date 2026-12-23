export type AppView = "floor" | "map" | "directory" | "chat" | "notes";

export const APP_VIEWS: Array<{ id: AppView; label: string; hint: string }> = [
  { id: "floor", label: "ER Floor", hint: "Beds" },
  { id: "map", label: "Live Map", hint: "Fleet" },
  { id: "directory", label: "Patients & Staff", hint: "Board" },
  { id: "chat", label: "Team Chat", hint: "Channels" },
  { id: "notes", label: "Patient Notes", hint: "Case room" },
];

export type NavStaff = {
  name: string;
  role?: string | null;
  displayRole?: string | null;
  rfidUid?: string | null;
  initials?: string | null;
};

export function AppNav({
  view,
  onView,
  chatUnread = 0,
  notesUnread = 0,
  staff,
  onLogout,
}: {
  view: AppView;
  onView: (view: AppView) => void;
  chatUnread?: number;
  notesUnread?: number;
  staff?: NavStaff | null;
  onLogout?: () => void;
}) {
  return (
    <nav className="ls-nav" aria-label="ER views">
      <div className="ls-nav__brand">
        <div className="ls-nav__mark" aria-hidden />
        <strong>LifeSOS</strong>
        <span>ER Terminal</span>
      </div>
      {APP_VIEWS.map((item) => {
        const unread = item.id === "chat" ? chatUnread : item.id === "notes" ? notesUnread : 0;
        return (
          <button
            key={item.id}
            type="button"
            className={view === item.id ? "ls-nav__item ls-nav__item--on" : "ls-nav__item"}
            onClick={() => onView(item.id)}
          >
            <strong>
              {item.label}
              {unread > 0 ? (
                <em className="ls-nav__badge" aria-label={`${unread} unread`}>
                  {unread > 99 ? "99+" : unread}
                </em>
              ) : null}
            </strong>
            <span>{item.hint}</span>
          </button>
        );
      })}
      <div className="ls-nav__foot">
        {staff ? (
          <div className="ls-nav__rfid">
            <strong>{staff.initials || staff.name.slice(0, 2)}</strong>
            <span>
              {staff.name}
              <em>{staff.displayRole || staff.role || "On duty"}</em>
              <em className="ls-nav__uid">{staff.rfidUid ? `RFID ${staff.rfidUid}` : "RFID scanned"}</em>
            </span>
          </div>
        ) : null}
        {onLogout ? (
          <button type="button" className="ls-nav__logout" onClick={onLogout}>
            Logout
          </button>
        ) : null}
      </div>
    </nav>
  );
}
