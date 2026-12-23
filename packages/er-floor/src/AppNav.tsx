export type AppView = "floor" | "map" | "directory" | "chat";

export const APP_VIEWS: Array<{ id: AppView; label: string; hint: string }> = [
  { id: "floor", label: "ER Floor", hint: "Hero map" },
  { id: "map", label: "Live Map", hint: "Ambulances" },
  { id: "directory", label: "Patients & Staff", hint: "Directory" },
  { id: "chat", label: "Chat & Notes", hint: "Team" },
];

export function AppNav({
  view,
  onView,
}: {
  view: AppView;
  onView: (view: AppView) => void;
}) {
  return (
    <nav className="ls-nav" aria-label="Hospital views">
      <div className="ls-nav__brand">
        <span className="ls-nav__mark" aria-hidden />
        <strong>LifeSOS</strong>
        <span>Hospital control</span>
      </div>
      {APP_VIEWS.map((item) => (
        <button
          key={item.id}
          type="button"
          className={view === item.id ? "ls-nav__item ls-nav__item--on" : "ls-nav__item"}
          aria-current={view === item.id ? "page" : undefined}
          onClick={() => onView(item.id)}
        >
          <strong>{item.label}</strong>
          <span>{item.hint}</span>
        </button>
      ))}
    </nav>
  );
}
