import { useRfidWedge } from "./rfid/useRfidWedge";

export function RfidCatcher({ onUid }: { onUid: (uid: string) => void }) {
  const { inputRef } = useRfidWedge(onUid);
  return (
    <input
      ref={inputRef}
      className="rfid-hidden"
      aria-label="RFID keyboard-wedge input"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
    />
  );
}
