import { useEffect, useRef, useState } from "react";
import { lockPower, meterPower } from "./swing";

type Props = {
  recap: string;
  onLock: (locked: boolean) => void;
  onShot: (power: number) => void;
};
export function Swing({ recap, onLock, onShot }: Props) {
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState(0);
  const started = useRef(-Infinity);
  const button = useRef<HTMLButtonElement>(null);
  function cancel() {
    onLock(false);
    setBusy(false);
    setValue(0);
  }
  function click() {
    const now = performance.now();
    const elapsed = now - started.current;
    if (elapsed < 100) return;
    started.current = now;
    setValue(0);
    if (!busy) {
      onLock(true);
      setBusy(true);
    } else {
      onShot(lockPower(elapsed));
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      // Leave Chronicle navigation, search and chat shortcuts alone.
      if (
        e.target instanceof Element &&
        e.target !== document.body &&
        !e.target.closest(".golf")
      )
        return;
      if (
        e.target instanceof Element &&
        e.target.closest('.sound-toggle, [aria-haspopup="dialog"]')
      )
        return;
      if (e.code === "Space" && !(e.target instanceof HTMLSelectElement)) {
        e.preventDefault();
        if (!e.repeat) button.current?.click();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (!busy) return;
    let id: number;
    function tick() {
      const elapsed = performance.now() - started.current;
      setValue(elapsed);
      id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [busy]);
  const percent = busy ? meterPower(value) : 0;
  return (
    <>
      <p aria-live="polite">
        {busy ? (
          <>
            Tap<span className="key-hint"> or press Space</span> to hit ·{" "}
            <button className="cancel-swing" onClick={cancel}>
              Cancel
            </button>
          </>
        ) : (
          recap || "Drag to aim · Tap terrain to measure"
        )}
      </p>
      <div className="controls">
        <div className="swing-track">
          <small>
            POWER
            <b>{Math.round(percent)}%</b>
          </small>
          <div className="rail">
            <span className="fill" style={{ width: percent + "%" }} />
            {busy && <strong style={{ left: percent + "%" }} />}
          </div>
        </div>
        <button
          title="Click, tap or press Space"
          ref={button}
          className="swing"
          onClick={click}
        >
          {busy ? "Hit" : "Swing"}
        </button>
      </div>
    </>
  );
}
