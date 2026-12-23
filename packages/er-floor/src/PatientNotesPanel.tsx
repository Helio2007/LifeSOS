import { useMemo, useState } from "react";
import type { FloorCase } from "./types";
import { initialsOf, priorityTone } from "./types";
import { patientNameOf } from "./names";

export const NOTE_CATEGORIES = ["OBSERVATION", "TREATMENT", "HANDOFF", "URGENT"] as const;
export type NoteCategory = (typeof NOTE_CATEGORIES)[number];

function categoryOf(raw?: string | null): NoteCategory | "OTHER" {
  const value = (raw ?? "").toUpperCase();
  if (value === "DOCTOR") return "TREATMENT";
  if (value === "SYMPTOMS") return "OBSERVATION";
  if (value === "TRANSPORT") return "HANDOFF";
  if ((NOTE_CATEGORIES as readonly string[]).includes(value)) return value as NoteCategory;
  return "OTHER";
}

function stamp(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function PatientNotesPanel({
  cases,
  selectedId,
  onSelect,
  onAddNote,
}: {
  cases: FloorCase[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAddNote: (id: string, text: string, category: NoteCategory) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<NoteCategory | "ALL">("ALL");
  const [category, setCategory] = useState<NoteCategory>("TREATMENT");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const list = useMemo(() => {
    return cases.filter((item) => {
      if (String(item.status) === "COMPLETED") return false;
      const name = patientNameOf(item);
      return !query || `${name} ${item.zoneCode ?? ""} ${item.bedNumber ?? ""}`.toLowerCase().includes(query.toLowerCase());
    });
  }, [cases, query]);

  const selected = cases.find((item) => item.id === selectedId) ?? list[0] ?? null;
  const notes = (selected?.notes ?? []).filter((note) => {
    if (filter === "ALL") return true;
    return categoryOf(note.category) === filter;
  });

  return (
    <div className="ls-notes">
      <aside>
        <h3>Patients</h3>
        <input
          className="ls-board__search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find a case"
        />
        <ul>
          {list.map((item) => {
            const name = patientNameOf(item) || "Unknown patient";
            const recent = (item.notes ?? []).some((note) => categoryOf(note.category) === "URGENT");
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={item.id === selected?.id ? "ls-chat__hit ls-chat__hit--on" : "ls-chat__hit"}
                  onClick={() => onSelect(item.id)}
                >
                  <strong>
                    {name}
                    {recent ? <em className="ls-nav__badge">!</em> : null}
                  </strong>
                  <em>
                    {item.zoneCode ?? "—"} {item.bedNumber ?? ""} · {item.priority}
                  </em>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>
      <section>
        {selected ? (
          <>
            <header className="ls-notes__head">
              <span className="ls-who__av">{initialsOf(patientNameOf(selected) || "?")}</span>
              <div>
                <strong>{patientNameOf(selected)}</strong>
                <em>
                  {[
                    selected.incidentType,
                    `${selected.zoneCode ?? "Unassigned"} ${selected.bedNumber ?? ""}`.trim(),
                    selected.assignedDoctor ?? "No doctor",
                    selected.vitals
                      ? `HR ${selected.vitals.heartRateBpm} BP ${selected.vitals.systolicMmhg}/${selected.vitals.diastolicMmhg} SpO2 ${selected.vitals.spo2Percent}%`
                      : null,
                    selected.vitals?.consciousness ? `AVPU ${selected.vitals.consciousness}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </em>
              </div>
              <span className={`ls-pri ls-pri--${priorityTone(String(selected.priority))}`}>{selected.priority}</span>
            </header>
            <div className="ls-pills">
              <button
                type="button"
                className={filter === "ALL" ? "ls-pill ls-pill--on" : "ls-pill"}
                onClick={() => setFilter("ALL")}
              >
                All
              </button>
              {NOTE_CATEGORIES.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={filter === item ? "ls-pill ls-pill--on" : "ls-pill"}
                  onClick={() => setFilter(item)}
                >
                  {item}
                </button>
              ))}
            </div>
            <ol className="ls-notes__log">
              {notes.map((note) => (
                <li key={note.id} className={`ls-notes__item ls-notes__item--${categoryOf(note.category).toLowerCase()}`}>
                  <header>
                    <strong>{note.authorName || "Staff"}</strong>
                    <em>{categoryOf(note.category)}</em>
                    <time>{stamp(note.createdAt)}</time>
                  </header>
                  <p>{note.text}</p>
                </li>
              ))}
            </ol>
            <form
              className="ls-team__composer"
              onSubmit={(event) => {
                event.preventDefault();
                if (!draft.trim() || busy) return;
                setBusy(true);
                void onAddNote(selected.id, draft.trim(), category)
                  .then(() => setDraft(""))
                  .finally(() => setBusy(false));
              }}
            >
              <div className="ls-pills">
                {NOTE_CATEGORIES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={category === item ? "ls-pill ls-pill--on" : "ls-pill"}
                    onClick={() => setCategory(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
              <textarea
                value={draft}
                rows={3}
                placeholder="Add an observation, treatment, handoff, or urgent note"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              <button type="submit" disabled={!draft.trim() || busy}>
                Save note
              </button>
            </form>
          </>
        ) : (
          <p className="ls-empty">No open cases.</p>
        )}
      </section>
    </div>
  );
}
