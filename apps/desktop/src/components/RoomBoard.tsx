import type { ErRoomView } from "../api/rooms";

function bedTone(status: string, priority: string | null): string {
  if (status === "OCCUPIED" && priority === "CRITICAL") return "bed--critical";
  if (status === "OCCUPIED") return "bed--busy";
  if (status === "NEEDS_CLEANING") return "bed--warn";
  return "bed--ok";
}

export function RoomBoard({
  rooms,
  onSelectCase,
}: {
  rooms: ErRoomView[];
  onSelectCase: (id: string) => void;
}) {
  if (rooms.length === 0) {
    return null;
  }

  return (
    <section className="rooms" aria-label="ER rooms">
      {rooms.map((room) => (
        <article key={room.id} className="room-card">
          <header className="room-card__head">
            <div>
              <p className="eyebrow">{room.code}</p>
              <h2>{room.name}</h2>
            </div>
            {room.headDoctor ? (
              <p className="room-card__head-doc">
                <span className="avatar">{room.headDoctor.initials}</span>
                {room.headDoctor.name}
                <em>Head doctor</em>
              </p>
            ) : (
              <p className="hint">No head doctor assigned</p>
            )}
          </header>

          <div className="room-card__staff">
            <StaffList label="Doctors" people={room.doctors} />
            <StaffList label="Paramedics" people={room.paramedics} />
          </div>

          <ul className="beds">
            {room.beds.map((bed) => (
              <li key={bed.id} className={`bed ${bedTone(bed.status, bed.priority)}`}>
                <strong>{bed.bedNumber}</strong>
                <span>{bed.status.replaceAll("_", " ")}</span>
                {bed.patientName ? <em>{bed.patientName}</em> : <em>Empty</em>}
              </li>
            ))}
          </ul>

          {room.patients.length > 0 ? (
            <ul className="room-patients">
              {room.patients.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => onSelectCase(item.id)}>
                    <strong>{item.patient?.fullName ?? "Unknown patient"}</strong>
                    <span>
                      {item.status.replaceAll("_", " ")}
                      {item.bedNumber ? ` · ${item.bedNumber}` : ""}
                      {item.priority === "CRITICAL" ? " · CRITICAL" : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint">No patients in this room</p>
          )}
        </article>
      ))}
    </section>
  );
}

function StaffList({
  label,
  people,
}: {
  label: string;
  people: ErRoomView["doctors"];
}) {
  return (
    <div>
      <p className="eyebrow">{label}</p>
      {people.length === 0 ? (
        <p className="hint">—</p>
      ) : (
        <ul>
          {people.map((person) => (
            <li key={person.id}>
              <span className="avatar avatar--sm">{person.initials}</span>
              {person.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
