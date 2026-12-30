import { useEffect, useRef, useState } from "react";
import { lockPower, powerMs, timeoutMs } from "./swing";

type Props = {
  recap: string;
  onLock: (locked: boolean) => void;
  onShot: (power: number) => void;
};
export function Swing({ recap, onLock, onShot }: Props) {
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState(0);
  const [message, setMessage] = useState("");
  const started = useRef(-Infinity);
  const button = useRef<HTMLButtonElement>(null);
  function reset(text: string) {
    onLock(false);
    setBusy(false);
    setMessage(text);
  }
  function click() {
    const now = performance.now();
    const elapsed = now - started.current;
    if (elapsed < 100) return;
    started.current = now;
    setValue(0);
    if (!busy) {
      setMessage("");
      onLock(true);
      setBusy(true);
    } else if (elapsed > timeoutMs) {
      reset("Swing timed out · Try again");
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
      if (elapsed > timeoutMs) {
        setBusy(false);
        onLock(false);
        setMessage("Swing timed out · Try again");
        return;
      }
      setValue(elapsed);
      id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [busy, onLock]);
  const percent = busy ? Math.min(100, (value * 100) / powerMs) : 0;
  return (
    <>
      <p aria-live="polite">
        {busy
          ? "Click or press Space to hit"
          : message || recap || "Drag to aim · Tap terrain to measure"}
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
