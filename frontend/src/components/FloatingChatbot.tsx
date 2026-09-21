import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { MessageCircle, X } from "lucide-react";
import { ChatPanel } from "./ChatPanel";

const STORAGE_KEY = "ebayad-chatbot-pos";
const BUTTON_SIZE = 56;
const MARGIN = 12;
const PANEL_GAP = 12;
const PANEL_APPROX_HEIGHT = 420;

type Position = { x: number; y: number };

function defaultPosition(): Position {
  if (typeof window === "undefined") return { x: 24, y: 24 };
  return {
    x: Math.max(MARGIN, window.innerWidth - BUTTON_SIZE - 24),
    y: Math.max(MARGIN, window.innerHeight - BUTTON_SIZE - 24),
  };
}

function clampPosition(pos: Position): Position {
  const maxX = Math.max(MARGIN, window.innerWidth - BUTTON_SIZE - MARGIN);
  const maxY = Math.max(MARGIN, window.innerHeight - BUTTON_SIZE - MARGIN);
  return {
    x: Math.min(Math.max(MARGIN, pos.x), maxX),
    y: Math.min(Math.max(MARGIN, pos.y), maxY),
  };
}

function loadPosition(): Position {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultPosition();
    const parsed = JSON.parse(raw) as Position;
    if (typeof parsed.x !== "number" || typeof parsed.y !== "number") {
      return defaultPosition();
    }
    return clampPosition(parsed);
  } catch {
    return defaultPosition();
  }
}

/**
 * Draggable floating boarding-house chatbot for public pages.
 * Hidden on the dedicated AI Assistant page (full chat lives there).
 */
export function FloatingChatbot() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<Position>(() =>
    typeof window === "undefined" ? { x: 24, y: 24 } : loadPosition(),
  );
  const [dragging, setDragging] = useState(false);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const hidden =
    pathname === "/ai-assistant" ||
    pathname === "/login" ||
    pathname === "/change-password";

  useEffect(() => {
    if (hidden) setOpen(false);
  }, [hidden]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    function onResize() {
      setPos((current) => clampPosition(current));
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const persist = useCallback((next: Position) => {
    const clamped = clampPosition(next);
    setPos(clamped);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clamped));
    } catch {
      /* ignore */
    }
  }, []);

  function onPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: pos.x,
      originY: pos.y,
      moved: false,
    };
    setDragging(true);
  }

  function onPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 6) {
      drag.moved = true;
    }
    if (!drag.moved) return;

    persist({
      x: drag.originX + dx,
      y: drag.originY + dy,
    });
  }

  function endDrag(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* already released */
    }

    const wasDrag = drag.moved;
    dragRef.current = null;
    setDragging(false);

    if (!wasDrag) {
      setOpen((v) => !v);
    }
  }

  if (hidden) return null;

  const viewportW = typeof window !== "undefined" ? window.innerWidth : 400;
  const openUp = pos.y > PANEL_APPROX_HEIGHT + PANEL_GAP + MARGIN;
  const panelWidth = Math.min(viewportW - MARGIN * 2, 360);
  // Align panel to the button's right edge, clamped into the viewport.
  const panelOffsetX = Math.min(
    0,
    Math.max(-(panelWidth - BUTTON_SIZE), MARGIN - pos.x),
  );
  // If near the right edge, shift left more.
  const rightOverflow = pos.x + panelOffsetX + panelWidth - (viewportW - MARGIN);
  const panelLeft = panelOffsetX - Math.max(0, rightOverflow);

  return (
    <div
      className="pointer-events-none fixed z-[90]"
      style={{ left: pos.x, top: pos.y, width: BUTTON_SIZE, height: BUTTON_SIZE }}
    >
      {open && (
        <div
          className="pointer-events-auto absolute w-[min(100vw-1.5rem,22.5rem)] shadow-2xl animate-[modal-panel-in_0.28s_cubic-bezier(0.22,1,0.36,1)_both]"
          style={{
            left: panelLeft,
            ...(openUp
              ? { bottom: BUTTON_SIZE + PANEL_GAP }
              : { top: BUTTON_SIZE + PANEL_GAP }),
          }}
        >
          <ChatPanel compact />
        </div>
      )}

      <button
        type="button"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        aria-expanded={open}
        aria-label={open ? "Close chat assistant" : "Open chat assistant. Drag to move."}
        title="Drag to move · click to open"
        className={`pointer-events-auto absolute inset-0 inline-flex touch-none items-center justify-center rounded-full bg-brand-600 text-white shadow-lg shadow-brand-700/25 transition-colors hover:bg-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
          dragging ? "cursor-grabbing scale-105 ring-2 ring-brand-200" : "cursor-grab"
        }`}
      >
        {!dragging && !open && (
          <span className="absolute inset-0 animate-ping rounded-full bg-brand-400/40 [animation-duration:2.5s]" />
        )}
        {open ? <X size={22} strokeWidth={2.25} /> : <MessageCircle size={24} strokeWidth={1.75} />}
      </button>
    </div>
  );
}
