import { useEffect, useState } from "react";
import { useEr } from "../state/ErSession";
import { staffHeadline } from "../staff/identity";
import { RfidCards } from "./RfidCards";

export function LockScreen() {
  const {
    pendingStaff,
    emergencies,
    rfidError,
    rfidBusy,
    lastUid,
    unknownUid,
    usingBackend,
    bindTargets,
    bindRfid,
  } = useEr();
  const [clock, setClock] = useState(() => new Date());
  const waiting = emergencies.filter(
    (item) => item.status === "CREATED" || item.status === "EN_ROUTE",
  ).length;

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const phase = pendingStaff ? "ok" : rfidError ? "err" : rfidBusy ? "scan" : "idle";

  return (
    <div className={`lock lock--${phase}`}>
      <div className="lock__panel">
        <p className="eyebrow">LifeSOS · ER Terminal</p>
        <p className="lock__clock">{clock.toLocaleTimeString()}</p>

        <div className="scan" aria-hidden={phase === "ok"}>
          <span className={`scan__ring ${phase === "scan" ? "scan__ring--live" : ""}`} />
          <span className="scan__card">RFID</span>
        </div>

        {pendingStaff ? (
          <>
            <p className="lock__kicker lock__kicker--ok">Signed in</p>
            <h1>{staffHeadline(pendingStaff)}</h1>
            <p className="lede">Opening {pendingStaff.zoneName ?? "the ER desk"}…</p>
          </>
        ) : rfidError ? (
          <>
            <p className="lock__kicker lock__kicker--err">Access denied</p>
            <h1>Card not accepted</h1>
            <p className="error lock__error">{rfidError}</p>
            <p className="lede">Nobody was signed in. Scan a doctor card for this terminal.</p>
          </>
        ) : (
          <>
            <h1>Scan your card</h1>
            <p className="lede">
              Hold the RFID card to the reader. Critical cases stay hidden until a doctor unlocks
              this desk.
            </p>
            <p className="lock__wait">
              {waiting === 0
                ? "Desk clear"
                : `${waiting} incoming case${waiting === 1 ? "" : "s"} — scan to view`}
            </p>
          </>
        )}

        <p className="hint">
          USB reader types the UID
          {lastUid ? ` · last ${lastUid.toUpperCase()}` : ""}
          {rfidBusy ? " · verifying…" : ""}
          {usingBackend ? " · Spring Boot" : " · mock cards"}
        </p>

        {unknownUid && bindTargets.length > 0 ? (
          <div className="lock__bind">
            <p className="hint">Unknown card {unknownUid}. Bind it to an ER doctor:</p>
            <div className="rfid__cards">
              {bindTargets.map((target) => (
                <button
                  key={target.username}
                  type="button"
                  className="chip"
                  disabled={rfidBusy}
                  onClick={() => void bindRfid(target.username)}
                >
                  {target.name}
                  <span>{target.role}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <details className="lock__demo">
          <summary>Demo cards (no reader)</summary>
          <RfidCards />
        </details>
      </div>
    </div>
  );
}
