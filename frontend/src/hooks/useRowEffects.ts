import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

const LEAVE_MS = 240;
const FLASH_MS = 1900;

/**
 * Small motion helpers for lists and tables:
 * - rows rise in one after another when they first appear (`rowProps(id, i)`)
 * - `await leave(id)` slides a row away before you reload after deleting it
 * - `flash(id)` makes a row glow after it was created/changed
 */
export function useRowEffects<K extends string | number>() {
  const [leaving, setLeaving] = useState<Set<K>>(() => new Set());
  const [flashing, setFlashing] = useState<K | null>(null);
  const flashTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(flashTimer.current), []);

  const leave = useCallback(async (id: K) => {
    setLeaving((current) => new Set(current).add(id));
    await new Promise((resolve) => window.setTimeout(resolve, LEAVE_MS));
  }, []);

  const settle = useCallback(() => setLeaving(new Set()), []);

  const flash = useCallback((id: K) => {
    window.clearTimeout(flashTimer.current);
    setFlashing(null);
    // Next frame, so flashing the same row twice restarts the glow.
    window.requestAnimationFrame(() => setFlashing(id));
    flashTimer.current = window.setTimeout(() => setFlashing(null), FLASH_MS);
  }, []);

  const rowProps = useCallback(
    (id: K, index: number): { className: string; style: CSSProperties } => ({
      className: leaving.has(id) ? "row-out" : `row-in${flashing === id ? " row-flash" : ""}`,
      style: { "--i": index } as CSSProperties,
    }),
    [leaving, flashing],
  );

  return { leave, settle, flash, rowProps };
}
