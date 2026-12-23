import { useState, type FormEvent } from "react";
import type { FloorCase } from "./types";
import { patientNameOf } from "./names";

export type TeamMessage = {
  id: string;
  body: string;
  target?: string;
  author?: string;
  authorRole?: string;
  createdAt?: string;
};

export function ChatNotesPanel({
  cases,
  selectedId,
  onSelect,
  messages,
  onSendChat,
  onAddNote,
}: {
  cases: FloorCase[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  messages: TeamMessage[];
  onSendChat: (body: string, target: string) => Promise<void> | void;
  onAddNote: (emergencyId: string, text: string) => Promise<void> | void;
}) {
  const selected = cases.find((item) => item.id === selectedId) ?? null;
  const [chat, setChat] = useState("");
  const [target, setTarget] = useState("ALL");
  const [note, setNote] = useState("");
  const sendChat = async (event: FormEvent) => {
    event.preventDefault();
    const text = chat.trim();
    if (!text) return;
    await onSendChat(text, target);
    setChat("");
  };
  const sendNote = async (event: FormEvent) => {
    event.preventDefault();
    const text = note.trim();
    if (!text || !selected) return;
    await onAddNote(selected.id, text);
    setNote("");
  };
  return (
    <div className="ls-chat">
      <section className="ls-chat__notes">
        <h3>Clinical notes</h3>
        <div className="ls-chat__split">
          <ul>
            {cases.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={item.id === selectedId ? "ls-chat__hit ls-chat__hit--on" : "ls-chat__hit"}
                  onClick={() => onSelect(item.id)}
                >
                  <strong>{patientNameOf(item) || item.caseNumber || "Patient"}</strong>
                  <em>{item.bedNumber ? `${item.zoneCode ?? ""} ${item.bedNumber}` : "Incoming"}</em>
                </button>
              </li>
            ))}
          </ul>
          <div>
            {selected ? (
              <>
                <p className="ls-legend">{patientNameOf(selected)}</p>
                {(selected.notes ?? []).length === 0 ? (
                  <p className="ls-empty">No notes yet</p>
                ) : (
                  <ol className="ls-chat__log">
                    {(selected.notes ?? []).map((row) => (
                      <li key={row.id}>
                        <strong>{row.authorName}</strong>
                        <span>{row.text}</span>
                      </li>
                    ))}
                  </ol>
                )}
                <form onSubmit={(event) => void sendNote(event)}>
                  <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} placeholder="Add a clinical note" />
                  <button type="submit">Save note</button>
                </form>
              </>
            ) : (
              <p className="ls-empty">Select a patient to read or add notes.</p>
            )}
          </div>
        </div>
      </section>
      <section className="ls-chat__team">
        <h3>Team chat</h3>
        <ol className="ls-chat__log">
          {messages.map((row) => (
            <li key={row.id}>
              <strong>
                {row.author ?? "Staff"}
                {row.target && row.target !== "ALL" ? ` → ${row.target}` : ""}
              </strong>
              <span>{row.body}</span>
            </li>
          ))}
        </ol>
        <form onSubmit={(event) => void sendChat(event)}>
          <select value={target} onChange={(event) => setTarget(event.target.value)}>
            <option value="ALL">ALL</option>
            <option value="ER-A">ER-A</option>
            <option value="ER-B">ER-B</option>
            <option value="TRAUMA">TRAUMA</option>
            <option value="ICU">ICU</option>
            <option value="TRIAGE">TRIAGE</option>
          </select>
          <input value={chat} onChange={(event) => setChat(event.target.value)} placeholder="Broadcast to the floor" />
          <button type="submit">Send</button>
        </form>
      </section>
    </div>
  );
}
