import { useCallback, useEffect, useState } from "react";

export type TextSize = "default" | "large" | "xlarge";

const STORAGE_KEY = "ebayad:text-size";
const EVENT = "ebayad:text-size-change";

export const TEXT_SIZE_OPTIONS: { value: TextSize; label: string; hint: string }[] = [
  { value: "default", label: "Standard", hint: "Comfortable for most screens" },
  { value: "large", label: "Large", hint: "12% bigger text and controls" },
  { value: "xlarge", label: "Extra large", hint: "25% bigger, easiest to read" },
];

function readStored(): TextSize {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    if (value === "large" || value === "xlarge") return value;
  } catch {
    // Storage can be unavailable (private mode, blocked site data).
  }
  return "default";
}

function apply(size: TextSize) {
  if (size === "default") {
    document.documentElement.removeAttribute("data-text-size");
  } else {
    document.documentElement.setAttribute("data-text-size", size);
  }
}

/** Call once at startup so the saved preference applies before first paint. */
export function applyStoredTextSize() {
  apply(readStored());
}

/** Per-viewer text size preference (this device only). */
export function useTextSize(): [TextSize, (size: TextSize) => void] {
  const [size, setSizeState] = useState<TextSize>(() => readStored());

  useEffect(() => {
    const sync = () => setSizeState(readStored());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const setSize = useCallback((next: TextSize) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Still applies for this visit even if it can't be remembered.
    }
    apply(next);
    setSizeState(next);
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return [size, setSize];
}
