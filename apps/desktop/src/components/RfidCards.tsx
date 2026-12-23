import type { ReactNode } from "react";
import { useEr } from "../state/ErSession";

export function RfidCards({ extra }: { extra?: ReactNode }) {
  const { verifyRfid, demoCards } = useEr();

  return (
    <div className="rfid__cards">
      {demoCards.map((card) => (
        <button
          key={card.uid}
          type="button"
          className="chip"
          onClick={() => void verifyRfid(card.uid)}
        >
          {card.uid}
          <span>
            {card.name.split(" ").slice(-1)[0]} · {card.role}
          </span>
        </button>
      ))}
      {extra}
    </div>
  );
}
