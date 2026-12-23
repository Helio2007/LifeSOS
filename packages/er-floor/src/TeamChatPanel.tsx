import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { initialsOf } from "./types";
import type { DirectoryStaff } from "./DirectoryPanel";

export type TeamMessage = {
  id: string;
  body: string;
  target?: string;
  kind?: string;
  channelId?: string;
  author?: string;
  authorId?: string;
  authorRole?: string;
  createdAt?: string;
};

export type ChatChannel = {
  id: string;
  kind: string;
  code?: string | null;
  title: string;
  peerId?: string | null;
  peerRole?: string | null;
};

async function readJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!text) return {} as T;
  return JSON.parse(text) as T;
}

function groupKey(row: TeamMessage, prev: TeamMessage | null): boolean {
  if (!prev) return true;
  if ((prev.authorId || prev.author) !== (row.authorId || row.author)) return true;
  const a = prev.createdAt ? Date.parse(prev.createdAt) : 0;
  const b = row.createdAt ? Date.parse(row.createdAt) : 0;
  return !a || !b || b - a > 5 * 60 * 1000;
}

function stamp(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function TeamChatPanel({
  apiBase,
  token,
  selfId,
  staff,
  incoming,
  dmUserId,
  onDmOpened,
}: {
  apiBase: string;
  token: string;
  selfId?: string | null;
  staff: DirectoryStaff[];
  incoming?: TeamMessage | null;
  dmUserId?: string | null;
  onDmOpened?: () => void;
}) {
  const [channels, setChannels] = useState<ChatChannel[]>([]);
  const [online, setOnline] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<TeamMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);
  const active = channels.find((item) => item.id === activeId) ?? null;

  const auth = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

  const loadChannels = useCallback(async () => {
    const res = await fetch(`${apiBase}/api/er/chat/channels`, { headers: auth });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = (await readJson<ChatChannel[]>(res)) ?? [];
    setChannels(rows);
    return rows;
  }, [apiBase, auth]);

  const loadMessages = useCallback(
    async (channelId: string) => {
      const res = await fetch(`${apiBase}/api/er/chat/channels/${channelId}/messages`, { headers: auth });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setMessages((await readJson<TeamMessage[]>(res)) ?? []);
    },
    [apiBase, auth],
  );

  useEffect(() => {
    let cancel = false;
    void loadChannels()
      .then((rows) => {
        if (cancel) return;
        setActiveId((prev) => prev ?? rows.find((item) => item.code === "ALL")?.id ?? rows[0]?.id ?? null);
      })
      .catch((err: unknown) => {
        if (!cancel) setError(err instanceof Error ? err.message : "Chat failed");
      });
    const tick = window.setInterval(() => {
      void fetch(`${apiBase}/api/er/presence`, { headers: auth })
        .then((res) => (res.ok ? readJson<{ userIds?: string[] }>(res) : { userIds: [] }))
        .then((body) => {
          if (!cancel) setOnline(body.userIds ?? []);
        })
        .catch(() => undefined);
    }, 8000);
    void fetch(`${apiBase}/api/er/presence`, { headers: auth })
      .then((res) => (res.ok ? readJson<{ userIds?: string[] }>(res) : { userIds: [] }))
      .then((body) => {
        if (!cancel) setOnline(body.userIds ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
      window.clearInterval(tick);
    };
  }, [apiBase, auth, loadChannels]);

  useEffect(() => {
    if (!activeId) return;
    void loadMessages(activeId).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Chat failed");
    });
  }, [activeId, loadMessages]);

  useEffect(() => {
    if (!incoming?.id || !incoming.channelId || incoming.channelId !== activeId) return;
    setMessages((prev) => (prev.some((row) => row.id === incoming.id) ? prev : [...prev, incoming]));
  }, [activeId, incoming]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [messages.length, activeId]);

  useEffect(() => {
    if (!dmUserId) return;
    let cancel = false;
    void (async () => {
      const res = await fetch(`${apiBase}/api/er/chat/dm`, {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ userId: dmUserId }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const row = await readJson<ChatChannel>(res);
      const next = await loadChannels();
      if (cancel) return;
      setActiveId(row.id ?? next.find((item) => item.peerId === dmUserId)?.id ?? null);
      onDmOpened?.();
    })().catch((err: unknown) => {
      if (!cancel) setError(err instanceof Error ? err.message : "DM failed");
    });
    return () => {
      cancel = true;
    };
  }, [apiBase, auth, dmUserId, loadChannels, onDmOpened]);

  const rooms = channels.filter((item) => item.kind === "ROOM");
  const dms = channels.filter((item) => item.kind === "DM");
  const coworkers = staff.filter((person) => person.id !== selfId && person.role !== "PARAMEDIC");

  async function send() {
    if (!activeId || !draft.trim()) return;
    const res = await fetch(`${apiBase}/api/er/chat/channels/${activeId}/messages`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ body: draft.trim() }),
    });
    if (!res.ok) {
      setError(`HTTP ${res.status}`);
      return;
    }
    const row = await readJson<TeamMessage>(res);
    setMessages((prev) => (prev.some((item) => item.id === row.id) ? prev : [...prev, row]));
    setDraft("");
  }

  return (
    <div className="ls-team">
      <aside className="ls-team__side">
        <h3>Channels</h3>
        <ul>
          {rooms.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={item.id === activeId ? "ls-team__ch ls-team__ch--on" : "ls-team__ch"}
                onClick={() => setActiveId(item.id)}
              >
                {item.title || `# ${item.code}`}
              </button>
            </li>
          ))}
        </ul>
        <h3>Direct messages</h3>
        <ul>
          {coworkers.map((person) => {
            const open = dms.find((item) => item.peerId === person.id);
            const live = online.includes(person.id);
            return (
              <li key={person.id}>
                <button
                  type="button"
                  className={open?.id === activeId ? "ls-team__ch ls-team__ch--on" : "ls-team__ch"}
                  onClick={() => {
                    if (open) {
                      setActiveId(open.id);
                      return;
                    }
                    void fetch(`${apiBase}/api/er/chat/dm`, {
                      method: "POST",
                      headers: { ...auth, "Content-Type": "application/json" },
                      body: JSON.stringify({ userId: person.id }),
                    })
                      .then(async (res) => {
                        if (!res.ok) throw new Error(`HTTP ${res.status}`);
                        const row = await readJson<ChatChannel>(res);
                        const next = await loadChannels();
                        setActiveId(row.id ?? next.find((item) => item.peerId === person.id)?.id ?? null);
                      })
                      .catch((err: unknown) => setError(err instanceof Error ? err.message : "DM failed"));
                  }}
                >
                  <span className={live ? "ls-dot ls-dot--on" : "ls-dot"} />
                  {person.name}
                </button>
              </li>
            );
          })}
        </ul>
      </aside>
      <section className="ls-team__main">
        <header>
          <strong>{active?.title || "# All Staff"}</strong>
          <span>
            {active?.kind === "DM"
              ? "Direct message · persists in Postgres"
              : "Room channel · Enter to send, Shift+Enter for a new line"}
          </span>
        </header>
        <div className="ls-team__log" ref={logRef}>
          {messages.map((row, index) => {
            const prev = index > 0 ? messages[index - 1] : null;
            const start = groupKey(row, prev);
            if (!start) {
              return (
                <p key={row.id} className="ls-team__cont">
                  {row.body}
                </p>
              );
            }
            return (
              <article key={row.id} className="ls-team__msg">
                <span className="ls-who__av">{initialsOf(row.author || "?")}</span>
                <div>
                  <header>
                    <strong>{row.author || "Staff"}</strong>
                    <em>{row.authorRole}</em>
                    <time>{stamp(row.createdAt)}</time>
                  </header>
                  <p>{row.body}</p>
                </div>
              </article>
            );
          })}
        </div>
        {error ? <p className="ls-empty">{error}</p> : null}
        <form
          className="ls-team__composer"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <textarea
            value={draft}
            rows={2}
            placeholder={active ? `Message ${active.title}` : "Select a channel"}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
          />
          <button type="submit" disabled={!draft.trim() || !activeId}>
            Send
          </button>
        </form>
      </section>
    </div>
  );
}
